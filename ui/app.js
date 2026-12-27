(function () {
  "use strict";

  const invoke = window.__TAURI__?.core?.invoke;
  const listen = window.__TAURI__?.event?.listen;

  const MOODS = [
    "All", "Podcasts", "Energize", "Relax", "Workout",
    "Feel good", "Commute", "Sleep", "Romance", "Party", "Focus", "Sad"
  ];

  let state = null;
  let activeTab = "home";
  let selectedMood = "All";
  let statsInterval = "week";
  let stageOpen = false;
  let stageDrawer = null; // "options" | "history" | "upnext" | null
  let launcherOpen = false;
  let launcherResolved = false;
  let launcherStep = "platform";
  let updateDismissed = false;
  let lastSeenTrackVid = "";
  let nowPlayingGlow = false;
  let isDraggingVolume = false;
  let releaseNotesShown = false;
  let importPreviewData = null;
  let importInFlight = false;
  let newlyCreatedPlaylistIds = new Set();
  let commentsCache = {};
  let searchTimer = null;
  let lastSearchResult = null;
  const STARTER_GENRES = ["Metalcore", "Hip-Hop", "Synthwave", "Indie Rock", "Electronic", "Lo-Fi", "Hard Rock", "Pop", "Jazz", "R&B", "Classic Rock", "Ambient"];
  let lastActiveLyricIdx = -1;
  let toastTimer = null;
  let lastStageFrameMs = 0; // Hard 60 FPS cap (>= 16.6ms)
  let lastTickPerfMs = 0;
  let lyricSyncOffsetSec = 0.0;
  let lyricSyncTimer = null;
  let lastAutoLyricCheckMs = 0;
  let activeSearchContext = "";

  const $ = (id) => document.getElementById(id);

  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtTime(sec) {
    const total = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s < 10 ? "0" : ""}${s}`;
  }

  function cleanArtist(artist) {
    return String(artist || "")
      .replace(/\s*-\s*Topic$/i, "")
      .trim();
  }

  function formatTrackSub(t) {
    if (!t) return "";
    const artist = cleanArtist(t.artist);
    const rawAlbum = String(t.album || "").trim();
    const isSyntheticAlbum =
      !rawAlbum ||
      /^Suggested\s*•/i.test(rawAlbum) ||
      /^Channel\s*•/i.test(rawAlbum) ||
      /^YouTube Music/i.test(rawAlbum) ||
      /^Liked Music$/i.test(rawAlbum) ||
      /official audio/i.test(rawAlbum);
    if (isSyntheticAlbum) {
      return artist || "YouTube Music";
    }
    return artist ? `${artist} • ${rawAlbum}` : rawAlbum;
  }

  function currentTrack() {
    if (!state || !state.tracks || state.tracks.length === 0) return null;
    return state.tracks[state.current_idx % state.tracks.length];
  }

  function showToast(msg, isError = false) {
    const el = $("toast");
    el.textContent = msg;
    el.className = "toast" + (isError ? " error" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), isError ? 6000 : 3800);
  }

  function artHtml(url, title, circular = false) {
    if (url && url.trim()) {
      return `<img src="${esc(url)}" alt="${esc(title)}" loading="lazy" onerror="this.style.display='none'" />`;
    }
    const initials = (title || "♪")
      .split(/\s+/)
      .map((w) => w[0] || "")
      .join("")
      .slice(0, 2)
      .toUpperCase();
    return `<div class="card-fallback">${circular ? esc(initials) : `<div style="font-size:10px;opacity:.65;margin-bottom:4px">FREQ MIX</div><div style="font-size:15px;font-weight:700">${esc(title)}</div>`}</div>`;
  }

  function renderUpdateBanner() {
    const banner = $("update-banner");
    const info = state?.update_info;
    if (!info || !info.available || updateDismissed) {
      banner.classList.add("hidden");
      return;
    }
    $("update-banner-text").textContent = `An update is available (v${info.latest_version}).`;
    banner.classList.remove("hidden");
  }

  function openTasteModal() {
    const selected = new Set((state?.taste_seeds || []).map((s) => s.toLowerCase()));
    const chipsEl = $("taste-genre-chips");
    chipsEl.innerHTML = STARTER_GENRES.map((g) => `
      <button type="button" class="mood-chip ${selected.has(g.toLowerCase()) ? "active" : ""}" data-taste-chip="${esc(g)}">${esc(g)}</button>
    `).join("");
    chipsEl.querySelectorAll("[data-taste-chip]").forEach((btn) => {
      btn.onclick = () => btn.classList.toggle("active");
    });
    $("modal-taste").classList.remove("hidden");
  }

  function openLauncher() {
    launcherOpen = true;
    launcherStep = "platform";
    const grid = $("launcher-grid");
    if (grid) grid.style.gridTemplateColumns = "";
    $("launcher-screen").classList.remove("hidden");
    renderLauncher();
  }

  function closeLauncher() {
    setTimeout(() => {
      if (state?.release_notes?.should_prompt && !releaseNotesShown && $("modal-backdrop").classList.contains("hidden")) {
        openReleaseNotesModal(true);
      }
    }, 350);
    launcherOpen = false;
    launcherResolved = true;
    launcherStep = "platform";
    const grid = $("launcher-grid");
    if (grid) grid.style.gridTemplateColumns = "";
    $("launcher-screen").classList.add("hidden");
  }

  function renderLauncher() {
    if (!state) return;
    $("launcher-version").textContent = `v${state.version}`;
    const chk = $("chk-remember-platform");
    if (chk) chk.checked = !!state.remember_platform;
    if (launcherStep === "import") {
      renderLauncherImportPrompt();
      return;
    }
    const gridReset = $("launcher-grid");
    if (gridReset) gridReset.style.gridTemplateColumns = "";

    const platforms = [
      {
        id: "YouTubeMusic",
        name: "YouTube Music",
        desc: state.signed_in
          ? `Signed in as ${state.connected_account || "YouTube Account"} — Click to launch`
          : "Sign in with Google OAuth & YouTube Premium audio session",
        accent: "#ff0033",
        active: true,
        icon: `<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><polygon points="9,6 19,12 9,18"/></svg>`
      },
      {
        id: "Spotify",
        name: "Spotify",
        desc: "Web API library sync & native Connect playback",
        accent: "#1db954",
        active: false,
        icon: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M5 9.5c4.5-1.5 10.5-1.2 14.5 1"/><path d="M6.5 13.5c3.5-1.1 8.2-.9 11.5.8"/><path d="M8 17.2c2.6-.7 6.1-.6 8.5.6"/></svg>`
      },
      {
        id: "AppleMusic",
        name: "Apple Music",
        desc: "MusicKit library sync, playlists & lossless audio",
        accent: "#fa243c",
        active: false,
        icon: `<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>`
      },
      {
        id: "AmazonMusic",
        name: "Amazon Music",
        desc: "Amazon Music HD catalog & personal library",
        accent: "#00a8e1",
        active: false,
        icon: `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 16c4.5 3 11.5 3 16 0"/><path d="M17 14.5l3 1.5-1.5 3"/><path d="M9 12V7l6-1.5V11"/></svg>`
      }
    ];

    const grid = $("launcher-grid");
    grid.innerHTML = platforms.map((p) => `
      <button class="platform-card ${p.active ? "active-platform" : "coming-soon"}" style="--plat-accent:${p.accent}" data-launch-plat="${p.id}">
        <div class="platform-icon">${p.icon}</div>
        <div class="platform-body">
          <div class="platform-name">
            <span>${esc(p.name)}</span>
            <span class="platform-badge ${p.active ? "live" : "soon"}">${p.active ? (state.signed_in ? "Ready" : "Active") : "Coming Soon"}</span>
          </div>
          <div class="platform-desc">${esc(p.desc)}</div>
        </div>
      </button>
    `).join("");

    grid.querySelectorAll("[data-launch-plat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pid = btn.dataset.launchPlat;
        const remember = !!$("chk-remember-platform")?.checked;
        if (pid === "YouTubeMusic") {
          if (!state.playlist_import_onboarding_done) {
            launcherStep = "import";
            invoke("update_settings", { patch: { remember_platform: remember } });
            renderLauncherImportPrompt();
            return;
          }
          invoke("update_settings", { patch: { remember_platform: remember } });
          closeLauncher();
          if (state.signed_in) {
            invoke("bootstrap_profile");
          } else {
            openAccountModal();
          }
        } else {
          showToast(`${pid.replace(/([A-Z])/g, " $1").trim()} integration is coming soon!`, false);
        }
      });
    });
  }

  function renderLauncherImportPrompt() {
    const grid = $("launcher-grid");
    if (!grid) return;
    grid.style.gridTemplateColumns = "1fr";
    grid.innerHTML = `
      <div class="launcher-import-step">
        <h2>Import Your Playlists?</h2>
        <p>Moving from another music app? FREQ can match your songs on YouTube and save your playlists directly to your connected YouTube Google account for free.</p>
        <div class="import-source-pills">
          <span class="import-source-pill"><span class="import-source-dot" style="background:#1db954"></span>Spotify</span>
          <span class="import-source-pill"><span class="import-source-dot" style="background:#fa243c"></span>Apple Music</span>
          <span class="import-source-pill"><span class="import-source-dot" style="background:#d51007"></span>Last.fm</span>
        </div>
        <div class="launcher-import-actions">
          <button id="btn-onboard-import-yes" class="btn-primary">Yes, Import Playlists</button>
          <button id="btn-onboard-import-no" class="btn-secondary">No, Skip for Now</button>
        </div>
      </div>
    `;
    $("btn-onboard-import-yes").onclick = () => {
      launcherStep = "platform";
      grid.style.gridTemplateColumns = "";
      closeLauncher();
      if (state.signed_in) {
        invoke("bootstrap_profile");
        openPlaylistImportModal("Csv");
      } else {
        openPlaylistImportModal("Csv");
        showToast("Tip: Connect your YouTube Google account in Settings when you're ready to save playlists to YouTube.", false);
      }
    };
    $("btn-onboard-import-no").onclick = () => {
      grid.style.gridTemplateColumns = "";
      invoke("dismiss_import_onboarding");
      closeLauncher();
      if (state.signed_in) {
        invoke("bootstrap_profile");
      } else {
        openAccountModal();
      }
    };
  }

  function renderTopAndSidebar() {
    if (!state) return;
    const activeTheme = state.theme_mode || "Ambient";
    document.body.dataset.theme = activeTheme;
    window.FreqWinterSnow?.syncTheme(activeTheme);
    $("app-version").textContent = `v${state.version}`;
    const curT = currentTrack();
    const curVidNow = curT?.video_id || "";
    if (curVidNow && curVidNow !== lastSeenTrackVid) {
      if (lastSeenTrackVid !== "" && activeTab !== "nowplaying") {
        nowPlayingGlow = true;
      }
      lastSeenTrackVid = curVidNow;
    }
    if (activeTab === "nowplaying") {
      nowPlayingGlow = false;
    }
    const npNavBtn = document.querySelector('.nav-item[data-tab="nowplaying"]');
    if (npNavBtn) {
      npNavBtn.classList.toggle("np-glow", nowPlayingGlow && activeTab !== "nowplaying");
    }

    const fullyConnected = state.signed_in && state.yt_session_connected;
    const dot = $("status-dot");
    const accBtn = $("btn-account");
    dot.className = "status-dot " + (fullyConnected ? "connected" : state.signed_in ? "partial" : "");
    accBtn.className = "account-pill" + (state.signed_in ? "" : " disconnected");
    $("account-label").textContent = fullyConnected
      ? (state.connected_account || "Connected")
      : state.signed_in
        ? "Finish Setup"
        : "Connect Account";

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === activeTab);
    });

    // Sidebar playlists
    const plWrap = $("sidebar-playlists");
    let html = `
      <button class="pl-row" id="sb-liked">
        <div class="pl-title">Liked Music</div>
        <div class="pl-sub">Auto playlist • ${state.liked_tracks.length} tracks</div>
      </button>
      <button class="pl-row" id="sb-suggested">
        <div class="pl-title">Suggested Mix</div>
        <div class="pl-sub">Auto playlist</div>
      </button>
    `;
    for (const pl of state.playlists) {
      const isAct = state.selected_playlist_id === pl.id;
      const isFresh = newlyCreatedPlaylistIds.has(pl.id);
      html += `
        <button class="pl-row ${isAct ? "active" : ""} ${isFresh ? "pl-new-glow" : ""}" data-pl-id="${esc(pl.id)}" data-pl-title="${esc(pl.title)}" title="Right-click to rename">
          <div class="pl-title">${esc(pl.title)}</div>
          <div class="pl-sub">Playlist • ${pl.item_count} items</div>
        </button>
      `;
    }
    plWrap.innerHTML = html;

    $("sb-liked")?.addEventListener("click", () => {
      invoke("load_liked_queue");
      activeTab = "library";
      renderAll();
    });
    $("sb-suggested")?.addEventListener("click", () => {
      const t = currentTrack();
      const seed = t?.artist || "Synthwave";
      invoke("search_and_play", { query: `${seed} mix official audio`, label: `Suggested (${seed})` });
      activeTab = "library";
      renderAll();
    });
    plWrap.querySelectorAll("[data-pl-id]").forEach((btn) => {
      btn.addEventListener("click", () => {
        hidePlaylistContextMenu();
        if (newlyCreatedPlaylistIds.has(btn.dataset.plId)) {
          newlyCreatedPlaylistIds.delete(btn.dataset.plId);
        }
        invoke("load_playlist_tracks", {
          playlistId: btn.dataset.plId,
          playlistTitle: btn.dataset.plTitle
        });
        activeTab = "library";
        renderAll();
      });
      btn.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPlaylistContextMenu(e.clientX, e.clientY, btn.dataset.plId, btn.dataset.plTitle);
      });
    });
  }

  function renderTransport() {
    if (!state) return;
    const t = currentTrack();
    const dur = Math.max(1, t?.duration_sec || 1);
    const pct = Math.min(100, Math.max(0, (state.position_sec / dur) * 100));
    $("scrub-fill").style.width = `${pct}%`;
    $("time-display").textContent = `${fmtTime(state.position_sec)} / ${fmtTime(dur)}`;
    $("play-icon").innerHTML = state.is_playing
      ? `<rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/>`
      : `<polygon points="7,5 19,12 7,19"/>`;

    if (t) {
      $("mini-art").innerHTML = artHtml(t.thumbnail_url, t.title, false);
      $("mini-title").textContent = t.title;
      $("mini-sub").textContent = formatTrackSub(t);
    }

    const volVal = state.volume ?? 0.75;
    if (!isDraggingVolume) {
      $("vol-slider").value = String(volVal);
    }
    const volPctEl = $("vol-pct");
    if (volPctEl) {
      volPctEl.textContent = `${Math.round(volVal * 100)}%`;
    }
    const muteBtn = $("btn-mute");
    const volIcon = $("vol-icon");
    if (muteBtn && volIcon) {
      const isMuted = volVal <= 0.005;
      muteBtn.classList.toggle("muted", isMuted);
      volIcon.innerHTML = isMuted
        ? `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>`
        : `<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>`;
    }
    $("btn-shuffle").classList.toggle("active", !!state.shuffle);
    $("btn-repeat").classList.toggle("active", !!state.repeat_one);
    $("btn-lyrics-stage").classList.toggle("active", stageOpen);
  }

  function renderCard(item, opts = {}) {
    const circular = !!opts.circular;
    const active = !!opts.active;
    const badge = opts.badge ? `<span class="card-badge">${esc(opts.badge)}</span>` : "";
    const collage = !circular && Array.isArray(item.collage) && item.collage.length >= 4
      ? `<div class="card-collage">${item.collage.slice(0, 4).map((u) => `<img src="${esc(u)}" alt="" loading="lazy" />`).join("")}</div>`
      : null;
    const mixStrip = !circular && item.mixTag
      ? `<div class="card-mix-strip"><span class="card-mix-label">${esc(item.mixTag)}</span></div>`
      : "";
    return `
      <div class="media-card ${circular ? "circular" : ""} ${active ? "active" : ""}" ${opts.attrs || ""}>
        <div class="card-art-wrap">
          ${collage || artHtml(item.thumb, item.title, circular)}
          ${mixStrip}
          ${badge}
          <div class="card-play-overlay">
            <div class="card-play-circle">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><polygon points="8,5 19,12 8,19"/></svg>
            </div>
          </div>
        </div>
        <div class="card-title">${esc(item.title)}</div>
        <div class="card-sub">${esc(item.sub)}</div>
      </div>
    `;
  }

  function renderHome() {
    const main = $("main-view");
    const h = state.home;
    const cur = currentTrack();
    const curVid = cur?.video_id || "";
    const acctName = (state.connected_account || "YOUR LIBRARY").toUpperCase();
    const acctInitial = acctName.replace(/[^A-Z0-9]/g, "")[0] || "F";

    const renderDynShelf = (kicker, title, items, circular = false) => {
      if (!items || !items.length) return "";
      return `
        <section class="shelf">
          <div class="shelf-header">
            <div>
              <div class="shelf-kicker">${esc(kicker)}</div>
              <h2 class="shelf-title sm">${esc(title)}</h2>
            </div>
          </div>
          <div class="card-row">
            ${items.map((c) => renderCard(
              { thumb: c.thumb_url, collage: c.collage_urls, mixTag: c.mix_tag, title: c.title, sub: c.subtitle },
              { circular, attrs: `data-q="${esc(c.query)}" data-label="${esc(c.label)}"` }
            )).join("")}
          </div>
        </section>
      `;
    };

    let html = `
      <div class="mood-bar" role="tablist" aria-label="Moods and genres">
        ${MOODS.map((m) => `<button class="mood-chip ${selectedMood === m ? "active" : ""}" data-mood="${esc(m)}">${esc(m)}</button>`).join("")}
      </div>

      <section class="shelf">
        <div class="shelf-header">
          <div class="shelf-header-left">
            <div class="avatar-badge" aria-hidden="true">${esc(acctInitial)}</div>
            <div>
              <div class="shelf-kicker">${esc(acctName)}</div>
              <h1 class="shelf-title">Listen again</h1>
            </div>
          </div>
          <button class="more-btn" id="btn-home-more">More</button>
        </div>
        <div class="card-row">
          ${h.listen_again.map((t, i) => renderCard(
            { thumb: t.thumbnail_url, title: t.title, sub: `Song • ${cleanArtist(t.artist)}` },
            { active: curVid && t.video_id === curVid, attrs: `data-play-la="${i}"` }
          )).join("")}
        </div>
      </section>
    `;

    // Quick Picks
    if (h.quick_picks.length) {
      const likedIds = new Set((state.liked_tracks || []).map((lt) => lt.video_id).filter(Boolean));
      html += `
        <section class="shelf">
          <div class="shelf-header">
            <div>
              <div class="shelf-kicker">JUMP BACK IN</div>
              <h2 class="shelf-title sm">Quick picks</h2>
            </div>
          </div>
          <div class="quick-picks-grid">
            ${h.quick_picks.map((t, i) => {
              const artistLabel = cleanArtist(t.artist);
              const ctxLabel = (t.album && t.album.trim() && t.album.trim().toLowerCase() !== t.title.trim().toLowerCase())
                ? t.album.trim()
                : "";
              const subText = ctxLabel ? `${artistLabel} · ${ctxLabel}` : artistLabel;
              const isLiked = Boolean(t.video_id && likedIds.has(t.video_id));
              const durText = t.duration_sec && t.duration_sec > 0 ? fmtTime(t.duration_sec) : "";
              return `
              <div class="qp-row ${curVid && t.video_id === curVid ? "active" : ""}" data-play-qp="${i}">
                <div class="qp-art">
                  ${artHtml(t.thumbnail_url, t.title, false)}
                  <div class="qp-play-overlay" aria-hidden="true">
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><polygon points="6,4 20,12 6,20"></polygon></svg>
                  </div>
                </div>
                <div class="qp-meta">
                  <div class="qp-title">${esc(t.title)}</div>
                  <div class="qp-sub">${esc(subText)}</div>
                </div>
                <div class="qp-right">
                  <div class="qp-actions">
                    <button type="button" class="qp-icon-btn ${isLiked ? "liked" : ""}" data-like-qp="${i}" title="${isLiked ? "Liked" : "Like song"}" aria-label="Like ${esc(t.title)}">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="${isLiked ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"></path><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>
                    </button>
                    <button type="button" class="qp-icon-btn" data-mix-qp="${i}" title="Start similar mix" aria-label="Similar mix for ${esc(t.title)}">
                      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="2"></circle><path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14"></path></svg>
                    </button>
                  </div>
                  ${durText ? `<span class="qp-dur">${esc(durText)}</span>` : ""}
                </div>
              </div>
              `;
            }).join("")}
          </div>
        </section>
      `;
    }

    // Discovered for You (Live similar-genre tracks seeded by recent listening history)
    if (h.discovered_for_you && h.discovered_for_you.length) {
      html += `
        <section class="shelf">
          <div class="shelf-header">
            <div>
              <div class="shelf-kicker">SIMILAR TO YOUR RECENT LISTENING</div>
              <h2 class="shelf-title sm">Discovered for You</h2>
            </div>
          </div>
          <div class="card-row">
            ${h.discovered_for_you.map((t, i) => renderCard(
              { thumb: t.thumbnail_url, title: t.title, sub: `Song • ${cleanArtist(t.artist)}` },
              { active: curVid && t.video_id === curVid, attrs: `data-play-disc="${i}"` }
            )).join("")}
          </div>
        </section>
      `;
    }

    // Mixed for You (promoted right under Discovered for You)
    html += renderDynShelf("GENRE MIXES", "Mixed for You", h.mixed_for_you, false);

    // Live Community Playlists (seeded by your searches, history & taste profile)
    if (h.community_playlists_live && h.community_playlists_live.length) {
      html += `
        <section class="shelf">
          <div class="shelf-header">
            <div>
              <div class="shelf-kicker">CURATED FROM YOUTUBE COMMUNITY</div>
              <h2 class="shelf-title sm">Community Playlists for You</h2>
            </div>
          </div>
          <div class="card-row">
            ${h.community_playlists_live.map((pl) => renderCard(
              { thumb: pl.thumbnail_url, title: pl.title, sub: `${pl.channel} • Seeded by ${pl.seed_label}` },
              { attrs: `data-open-pl="${esc(pl.id)}" data-open-pl-title="${esc(pl.title)}"` }
            )).join("")}
          </div>
        </section>
      `;
    }

    // Your Playlists
    if (state.playlists.length) {
      html += `
        <section class="shelf">
          <div class="shelf-header">
            <div>
              <div class="shelf-kicker">FROM YOUR YOUTUBE ACCOUNT</div>
              <h2 class="shelf-title sm">Your Playlists</h2>
            </div>
          </div>
          <div class="card-row">
            ${state.playlists.slice(0, 16).map((pl) => renderCard(
              { thumb: "", title: pl.title, sub: `Playlist • ${pl.item_count} tracks` },
              { active: state.selected_playlist_id === pl.id, attrs: `data-home-pl-id="${esc(pl.id)}" data-home-pl-title="${esc(pl.title)}"` }
            )).join("")}
          </div>
        </section>
      `;
    }

    // Subscribed Artists
    if (state.subscribed_artists.length) {
      html += `
        <section class="shelf">
          <div class="shelf-header">
            <div>
              <div class="shelf-kicker">SUBSCRIBED CHANNELS</div>
              <h2 class="shelf-title sm">Your Artists &amp; Mixes</h2>
            </div>
            <button class="more-btn" id="btn-home-explore">Explore</button>
          </div>
          <div class="card-row">
            ${state.subscribed_artists.slice(0, 16).map((a) => renderCard(
              { thumb: a.thumbnail_url, title: a.name, sub: "Subscribed Channel" },
              { circular: true, attrs: `data-ch-id="${esc(a.channel_id)}" data-ch-name="${esc(a.name)}"` }
            )).join("")}
          </div>
        </section>
      `;
    }

    // Fresh Releases
    if (state.fresh_releases.length) {
      html += `
        <section class="shelf">
          <div class="shelf-header">
            <div>
              <div class="shelf-kicker">POWERED BY LISTENBRAINZ</div>
              <h2 class="shelf-title sm">Fresh Releases</h2>
            </div>
          </div>
          <div class="card-row">
            ${state.fresh_releases.slice(0, 16).map((r) => renderCard(
              { thumb: r.thumbnail_url, title: r.release_name, sub: `${r.artist} • ${r.release_date}` },
              {
                badge: r.matched_taste ? "FOR YOU" : null,
                attrs: `data-q="${esc(`${r.artist} ${r.release_name} official audio`)}" data-label="${esc(`${r.artist} — ${r.release_name}`)}"`
              }
            )).join("")}
          </div>
        </section>
      `;
    }

    for (const grp of (h.recent_artist_shelves || [])) {
      html += renderDynShelf(grp.kicker, grp.heading, grp.items, grp.circular);
    }
    for (const grp of (h.similar_to_shelves || [])) {
      html += renderDynShelf(grp.kicker, grp.heading, grp.items, true);
    }
    html += renderDynShelf("ROTATION & STAPLES", "Daily Discover & All Time Essentials", h.daily_and_essentials, false);
    html += renderDynShelf("CURATORS & LISTENER PICKS", "Featured & Trending Community Playlists", h.curated_and_community, false);
    html += renderDynShelf("SHOWS & EPISODES", "Podcasts", h.podcasts_shelf, false);

    html += `<div style="font-size:12px;color:var(--text-muted);margin-top:12px">${esc(state.status)}</div>`;
    main.innerHTML = html;

    // Wire Home Events
    main.querySelectorAll("[data-mood]").forEach((btn) => {
      btn.addEventListener("click", () => {
        selectedMood = btn.dataset.mood;
        if (selectedMood === "All") {
          invoke("load_liked_queue");
          renderHome();
        } else {
          invoke("search_and_play", {
            query: `${selectedMood} music mix official audio`,
            label: `Mood: ${selectedMood}`
          });
          activeTab = "nowplaying";
          renderAll();
        }
      });
    });

    $("btn-home-more")?.addEventListener("click", () => { activeTab = "library"; renderAll(); });
    $("btn-home-explore")?.addEventListener("click", () => { activeTab = "explore"; renderAll(); });

    main.querySelectorAll("[data-play-la]").forEach((el) => {
      el.addEventListener("click", () => {
        const track = h.listen_again[Number(el.dataset.playLa)];
        if (track) invoke("play_or_inject_track", { track });
      });
    });
    main.querySelectorAll("[data-play-qp]").forEach((el) => {
      el.addEventListener("click", () => {
        const track = h.quick_picks[Number(el.dataset.playQp)];
        if (track) invoke("play_or_inject_track", { track });
      });
    });
    main.querySelectorAll("[data-like-qp]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const track = h.quick_picks[Number(btn.dataset.likeQp)];
        if (!track) return;
        btn.classList.add("liked");
        invoke("rate_track", { track, rating: "like" });
      });
    });
    main.querySelectorAll("[data-mix-qp]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const track = h.quick_picks[Number(btn.dataset.mixQp)];
        if (!track) return;
        invoke("search_and_play", {
          query: `${cleanArtist(track.artist)} ${track.title} similar songs mix`,
          label: `Similar to ${track.title}`
        });
      });
    });
    main.querySelectorAll("[data-play-disc]").forEach((el) => {
      el.addEventListener("click", () => {
        const track = h.discovered_for_you[Number(el.dataset.playDisc)];
        if (track) invoke("play_or_inject_track", { track });
      });
    });
    main.querySelectorAll("[data-open-pl]").forEach((el) => {
      el.addEventListener("click", () => {
        invoke("load_playlist_tracks", {
          playlistId: el.dataset.openPl,
          playlistTitle: el.dataset.openPlTitle || "Community Playlist"
        });
        activeTab = "nowplaying";
        renderAll();
      });
    });
    main.querySelectorAll("[data-home-pl-id]").forEach((el) => {
      el.addEventListener("click", () => {
        invoke("load_playlist_tracks", {
          playlistId: el.dataset.homePlId,
          playlistTitle: el.dataset.homePlTitle
        });
      });
    });
    main.querySelectorAll("[data-ch-id]").forEach((el) => {
      el.addEventListener("click", () => {
        invoke("play_channel", {
          channelId: el.dataset.chId,
          channelName: el.dataset.chName
        });
      });
    });
    main.querySelectorAll("[data-q]").forEach((el) => {
      el.addEventListener("click", () => {
        invoke("search_and_play", { query: el.dataset.q, label: el.dataset.label });
      });
    });
  }

  function renderLibrary() {
    const main = $("main-view");
    const q = ($("search-input").value || "").trim().toLowerCase();
    const list = state.tracks
      .map((t, idx) => ({ t, idx }))
      .filter(({ t }) => !q || t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q));

    main.innerHTML = `
      <div class="shelf-header">
        <div>
          <div class="shelf-kicker">ACTIVE QUEUE</div>
          <h1 class="shelf-title">Library</h1>
        </div>
        <span style="color:var(--text-muted);font-size:13px">${list.length} tracks</span>
      </div>
      <div class="track-list">
        ${list.map(({ t, idx }) => `
          <div class="track-row ${idx === state.current_idx ? "active" : ""}" data-idx="${idx}">
            <div class="track-thumb">${artHtml(t.thumbnail_url, t.title, false)}</div>
            <div class="track-info">
              <div class="track-title">${esc(t.title)}</div>
              <div class="track-sub">${esc(formatTrackSub(t))}</div>
            </div>
            <div class="track-dur">${fmtTime(t.duration_sec)}</div>
          </div>
        `).join("")}
      </div>
    `;
    main.querySelectorAll("[data-idx]").forEach((row) => {
      row.addEventListener("click", () => invoke("select_track", { idx: Number(row.dataset.idx) }));
    });
  }

  function renderExplore() {
    const main = $("main-view");
    main.innerHTML = `
      <div class="shelf-header">
        <div>
          <div class="shelf-kicker">DISCOVER</div>
          <h1 class="shelf-title">Explore</h1>
        </div>
        <button class="more-btn" id="btn-exp-refresh">Refresh Feed</button>
      </div>
      <div class="stats-grid" style="grid-template-columns: 1fr 1fr;">
        <div class="panel-box">
          <h3 style="margin-bottom:12px">Your YouTube Artists (${state.subscribed_artists.length})</h3>
          <div class="track-list">
            ${state.subscribed_artists.map((a) => `
              <div class="track-row" data-ch-id="${esc(a.channel_id)}" data-ch-name="${esc(a.name)}">
                <div class="track-thumb" style="border-radius:50%">${artHtml(a.thumbnail_url, a.name, true)}</div>
                <div class="track-info"><div class="track-title">${esc(a.name)}</div></div>
              </div>
            `).join("") || `<p style="color:var(--text-muted)">Connect your account and refresh to load subscribed artists.</p>`}
          </div>
        </div>
        <div class="panel-box">
          <h3 style="margin-bottom:12px">Fresh Releases (${state.fresh_releases.length})</h3>
          <div class="track-list">
            ${state.fresh_releases.map((r) => `
              <div class="track-row" data-q="${esc(`${r.artist} ${r.release_name} official audio`)}" data-label="${esc(`${r.artist} — ${r.release_name}`)}">
                <div class="track-thumb">${artHtml(r.thumbnail_url, r.release_name, false)}</div>
                <div class="track-info">
                  <div class="track-title">${esc(r.release_name)} ${r.matched_taste ? "★" : ""}</div>
                  <div class="track-sub">${esc(r.artist)} • ${esc(r.release_date)}</div>
                </div>
              </div>
            `).join("") || `<p style="color:var(--text-muted)">Click Refresh Feed to load ListenBrainz Fresh Releases.</p>`}
          </div>
        </div>
      </div>
    `;
    $("btn-exp-refresh")?.addEventListener("click", () => invoke("bootstrap_profile"));
    main.querySelectorAll("[data-ch-id]").forEach((el) => {
      el.addEventListener("click", () => invoke("play_channel", { channelId: el.dataset.chId, channelName: el.dataset.chName }));
    });
    main.querySelectorAll("[data-q]").forEach((el) => {
      el.addEventListener("click", () => invoke("search_and_play", { query: el.dataset.q, label: el.dataset.label }));
    });
  }

  async function ensureCommentsLoaded(vid) {
    if (!vid || commentsCache[vid]) return;
    commentsCache[vid] = { loading: true, error: null, needsReauth: false, sourceNote: "", items: [] };
    if (activeTab === "nowplaying") renderNowPlaying();
    try {
      const res = await invoke("get_track_comments", { videoId: vid });
      commentsCache[vid] = {
        loading: false,
        error: res?.error || null,
        needsReauth: !!res?.needs_reauth,
        sourceNote: res?.source_note || "",
        items: res?.comments || []
      };
    } catch (err) {
      commentsCache[vid] = { loading: false, error: String(err), needsReauth: false, sourceNote: "", items: [] };
    }
    if (activeTab === "nowplaying") renderNowPlaying();
  }

  function renderNowPlaying() {
    const main = $("main-view");
    const t = currentTrack();
    const vid = t?.video_id || "";
    if (vid && state.signed_in && !commentsCache[vid]) {
      ensureCommentsLoaded(vid);
    }
    const cState = vid ? commentsCache[vid] : null;
    const len = state.tracks.length;
    const upNext = [];
    for (let i = 1; i < Math.min(len, 24); i++) {
      const idx = (state.current_idx + i) % len;
      upNext.push({ idx, t: state.tracks[idx] });
    }
    main.innerHTML = `
      <div class="shelf-header">
        <div>
          <div class="shelf-kicker">CURRENTLY STREAMING</div>
          <h1 class="shelf-title">Now Playing</h1>
        </div>
        <button class="more-btn" id="btn-np-stage">Open Lyrics Stage</button>
      </div>
      <div class="np-grid">
        <div class="panel-box np-hero-card">
          <div class="np-art-frame">
            ${t ? artHtml(t.thumbnail_url, t.title, false) : ""}
          </div>
          <h2 class="np-track-title">${esc(t?.title || "No Track Selected")}</h2>
          <p class="np-track-sub">${esc(t ? formatTrackSub(t) : "")}</p>
          ${t ? (() => {
            const isLiked = !!(vid && state.liked_tracks && state.liked_tracks.some((x) => x.video_id === vid));
            return `
            <div class="np-actions-bar" role="group" aria-label="Track actions">
              <div class="np-rate-group">
                <button class="np-mini-btn ${isLiked ? "is-active" : ""}" id="np-like" title="Like track">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="${isLiked ? "currentColor" : "none"}" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M7 10v12"></path>
                    <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"></path>
                  </svg>
                  <span>Like</span>
                </button>
                <span class="np-divider" aria-hidden="true"></span>
                <button class="np-mini-btn" id="np-dislike" title="Dislike track">
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M17 14V2"></path>
                    <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"></path>
                  </svg>
                  <span>Dislike</span>
                </button>
              </div>
              <button class="np-mini-btn np-chip-btn" id="np-add-pl" title="Save to or create a playlist">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M11 12H3"></path>
                  <path d="M16 6H3"></path>
                  <path d="M16 18H3"></path>
                  <path d="M18 9v6"></path>
                  <path d="M21 12h-6"></path>
                </svg>
                <span>Playlist</span>
              </button>
              <button class="np-mini-btn np-chip-btn" id="np-similar" title="Play similar mix">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"></path>
                  <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"></path>
                  <circle cx="12" cy="12" r="2"></circle>
                  <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"></path>
                  <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"></path>
                </svg>
                <span>Similar Mix</span>
              </button>
            </div>
          `;
          })() : ""}
        </div>
        <div class="panel-box np-queue-card">
          <div class="np-queue-header">
            <h3>Up Next</h3>
            <span class="sd-badge">${upNext.length} queued</span>
          </div>
          <div class="track-list np-queue-list">
            ${upNext.length ? upNext.map(({ idx, t: item }) => `
              <div class="track-row" data-idx="${idx}">
                <div class="track-thumb">${artHtml(item.thumbnail_url, item.title, false)}</div>
                <div class="track-info">
                  <div class="track-title">${esc(item.title)}</div>
                  <div class="track-sub">${esc(cleanArtist(item.artist))}</div>
                </div>
              </div>
            `).join("") : `<p style="color:var(--text-muted);font-size:13px">Queue is empty.</p>`}
          </div>
        </div>
      </div>

      <div class="panel-box" style="margin-top:20px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;gap:12px;flex-wrap:wrap">
          <div>
            <div class="shelf-kicker">YOUTUBE COMMUNITY</div>
            <h3 style="margin-top:2px">Comments ${cState?.sourceNote ? `<span style="font-size:12px;font-weight:500;color:var(--text-muted);margin-left:8px">• ${esc(cState.sourceNote)}</span>` : ""}</h3>
          </div>
          ${vid ? `<button class="btn-secondary" id="np-reload-comments" style="font-size:12px;padding:6px 12px">Refresh Comments</button>` : ""}
        </div>
        ${!vid ? `<p style="color:var(--text-muted);font-size:13px">Play a track to load YouTube comments.</p>`
          : cState?.loading ? `<p style="color:var(--text-muted);font-size:13px">Loading top YouTube comments...</p>`
          : cState?.needsReauth ? `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
              <p style="color:var(--text-muted);font-size:13px">${esc(cState.error)}</p>
              <button class="btn-primary" id="np-reauth-comments" style="font-size:12.5px;padding:8px 14px">Reconnect Google Account</button>
            </div>
          `
          : cState?.error ? `<p style="color:var(--text-muted);font-size:13px">${esc(cState.error)}</p>`
          : (cState?.items && cState.items.length) ? `
            <div class="comments-list">
              ${cState.items.map((c) => `
                <div class="comment-item">
                  <div class="comment-avatar">
                    ${c.author_avatar ? `<img src="${esc(c.author_avatar)}" alt="" loading="lazy" />` : esc((c.author || "Y").slice(0, 1).toUpperCase())}
                  </div>
                  <div class="comment-body">
                    <div class="comment-head">
                      <span class="comment-author">${esc(c.author)}</span>
                      <span class="comment-date">${esc(c.published_at)}</span>
                      ${c.like_count ? `<span class="comment-likes">• 👍 ${c.like_count}</span>` : ""}
                    </div>
                    <div class="comment-text">${esc(c.text)}</div>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : `<p style="color:var(--text-muted);font-size:13px">No comments found for this track.</p>`}
      </div>
    `;
    $("btn-np-stage")?.addEventListener("click", () => openLyricsStage());
    $("np-like")?.addEventListener("click", () => invoke("rate_current_track", { rating: "like" }));
    $("np-dislike")?.addEventListener("click", () => invoke("rate_current_track", { rating: "dislike" }));
    $("np-add-pl")?.addEventListener("click", () => openPlaylistModal());
    $("np-similar")?.addEventListener("click", () => {
      if (t) {
        const artist = cleanArtist(t.artist) || t.title;
        invoke("search_and_play", { query: `${artist} similar bands official audio`, label: `Similar to ${artist}` });
      }
    });
    $("np-reauth-comments")?.addEventListener("click", () => {
      commentsCache = {};
      invoke("start_google_signin");
    });
    $("np-reload-comments")?.addEventListener("click", () => {
      if (vid) {
        delete commentsCache[vid];
        ensureCommentsLoaded(vid);
      }
    });
    main.querySelectorAll("[data-idx]").forEach((row) => {
      row.addEventListener("click", () => invoke("select_track", { idx: Number(row.dataset.idx) }));
    });
  }

  function renderStats() {
    const main = $("main-view");
    const now = Math.floor(Date.now() / 1000);
    const windows = { day: 86400, week: 7 * 86400, month: 30 * 86400, all: 0 };
    const cutoff = windows[statsInterval] ? now - windows[statsInterval] : 0;
    const filtered = state.scrobbles.filter((s) => s.timestamp >= cutoff);

    const songMap = new Map();
    const artistMap = new Map();
    const genreMap = new Map();
    for (const s of filtered) {
      const sk = `${s.title}|||${s.artist}`;
      const se = songMap.get(sk) || { title: s.title, artist: s.artist, thumb: s.thumbnail_url, count: 0 };
      se.count++;
      songMap.set(sk, se);
      if (s.artist) artistMap.set(s.artist, (artistMap.get(s.artist) || 0) + 1);
      for (const g of s.genres || []) {
        if (g.trim()) genreMap.set(g.trim(), (genreMap.get(g.trim()) || 0) + 1);
      }
    }
    const topSongs = [...songMap.values()].sort((a, b) => b.count - a.count).slice(0, 10);
    const topArtists = [...artistMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    const topGenres = [...genreMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);

    main.innerHTML = `
      <div class="shelf-header">
        <div>
          <div class="shelf-kicker">LISTENING ANALYTICS</div>
          <h1 class="shelf-title">Stats</h1>
        </div>
        <div class="chip-row">
          ${[["day","24h"],["week","7 Days"],["month","30 Days"],["all","All Time"]].map(([k, lbl]) =>
            `<button class="mood-chip ${statsInterval === k ? "active" : ""}" data-int="${k}">${lbl}</button>`
          ).join("")}
        </div>
      </div>
      <p style="color:var(--text-muted);margin-bottom:18px">${filtered.length} plays • ${songMap.size} unique songs • ${artistMap.size} artists</p>
      <div class="stats-grid">
        <div class="panel-box">
          <h3 style="margin-bottom:10px">Top Songs</h3>
          <div class="track-list">
            ${topSongs.map((s) => `
              <div class="track-row" data-q="${esc(`${s.artist} ${s.title} official audio`)}" data-label="${esc(`${s.artist} — ${s.title}`)}">
                <div class="track-thumb">${artHtml(s.thumb, s.title, false)}</div>
                <div class="track-info">
                  <div class="track-title">${esc(s.title)}</div>
                  <div class="track-sub">${esc(s.artist)} • ${s.count} plays</div>
                </div>
              </div>
            `).join("") || `<p style="color:var(--text-muted)">Listen for 30+ seconds to record plays.</p>`}
          </div>
        </div>
        <div class="panel-box">
          <h3 style="margin-bottom:10px">Top Artists</h3>
          <div class="track-list">
            ${topArtists.map(([a, c]) => `
              <div class="track-row" data-q="${esc(`${a} official audio`)}" data-label="${esc(`Artist Mix: ${a}`)}">
                <div class="track-info">
                  <div class="track-title">${esc(a)}</div>
                  <div class="track-sub">${c} plays</div>
                </div>
              </div>
            `).join("") || `<p style="color:var(--text-muted)">No artist data yet.</p>`}
          </div>
        </div>
        <div class="panel-box">
          <h3 style="margin-bottom:10px">Top Genres</h3>
          <div class="track-list">
            ${topGenres.map(([g, c]) => `
              <div class="track-row">
                <div class="track-info">
                  <div class="track-title">${esc(g)}</div>
                  <div class="track-sub">${c} plays</div>
                </div>
              </div>
            `).join("") || `<p style="color:var(--text-muted)">No genre data yet.</p>`}
          </div>
        </div>
      </div>
    `;
    main.querySelectorAll("[data-int]").forEach((btn) => {
      btn.addEventListener("click", () => { statsInterval = btn.dataset.int; renderStats(); });
    });
    main.querySelectorAll("[data-q]").forEach((el) => {
      el.addEventListener("click", () => invoke("search_and_play", { query: el.dataset.q, label: el.dataset.label }));
    });
  }

  function renderSettings() {
    const main = $("main-view");
    main.innerHTML = `
      <div class="shelf-header">
        <div>
          <div class="shelf-kicker">PREFERENCES &amp; DIAGNOSTICS</div>
          <h1 class="shelf-title">Settings</h1>
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:20px;max-width:600px">
        <div class="panel-box">
          <h3 style="margin-bottom:14px">Themes &amp; Stage Appearance</h3>
          <div style="margin-bottom:18px">
            <strong>Theme Mode</strong>
            <div class="chip-row">
              ${[
                { id: "Ambient", label: "FREQ Dark" },
                { id: "FreqStudio", label: "FREQ Studio" },
                { id: "WinterSnow", label: "Winter Snow ❄" },
                { id: "Oled", label: "FREQ OLED" },
                { id: "Light", label: "Studio Light" },
                { id: "Spotify", label: "Spotify Skin" },
                { id: "AppleMusic", label: "Apple Music Skin" }
              ].map((m) =>
                `<button class="mood-chip ${state.theme_mode === m.id ? "active" : ""}" data-set-theme="${m.id}">${m.label}</button>`
              ).join("")}
            </div>
          </div>
          <div style="margin-bottom:18px">
            <strong>Lyrics Stage Backdrop</strong>
            <div class="chip-row">
              ${["Blur", "Pulse", "Minimal"].map((e) =>
                `<button class="mood-chip ${state.stage_effect === e ? "active" : ""}" data-set-effect="${e}">${e}</button>`
              ).join("")}
            </div>
          </div>
          <div style="margin-bottom:18px">
            <label style="display:flex;align-items:center;gap:10px;cursor:pointer">
              <input type="checkbox" id="chk-glow" ${state.lyric_glow ? "checked" : ""} />
              <span>Enable Subtle Lyric Glow</span>
            </label>
          </div>
          <div>
            <label>Lyric Font Size: <strong id="lbl-fs">${Math.round(state.lyric_font_size)}px</strong></label>
            <input type="range" id="rng-fs" min="18" max="42" step="1" value="${state.lyric_font_size}" style="width:100%;margin-top:6px" />
          </div>
        </div>

        <div class="panel-box">
          <h3 style="margin-bottom:8px">Platform Launcher</h3>
          <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:12px">
            Choose whether FREQ remembers your streaming platform on startup or opens the platform launcher.
          </p>
          <label style="display:flex;align-items:center;gap:10px;margin-bottom:12px;cursor:pointer">
            <input type="checkbox" id="settings-remember-plat" ${state.remember_platform ? "checked" : ""} />
            <span>Remember my platform choice on startup</span>
          </label>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <button id="settings-open-launcher" class="btn-secondary">Open Platform Launcher</button>
            <button id="settings-tune-buffet" class="btn-secondary">Tune My Music Buffet</button>
          </div>
        </div>

        <div class="panel-box">
          <h3 style="margin-bottom:8px">Updates (GitHub Releases)</h3>
          <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:12px">
            Current version: <strong>v${esc(state.version)}</strong>. ${esc(state.update_info?.status_note || "Checks supermassive1/FREQ releases automatically.")}
          </p>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <button id="settings-check-updates" class="btn-secondary">Check for Updates</button>
            <button id="settings-view-changelog" class="btn-secondary">View What's New</button>
            ${state.update_info?.available ? `<button id="settings-install-update" class="btn-primary">Update to v${esc(state.update_info.latest_version)} &amp; Relaunch</button>` : ""}
          </div>
        </div>

        <div class="panel-box">
          <h3 style="margin-bottom:8px">Playlist Import &amp; Transfer</h3>
          <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:14px">
            Import playlists from Spotify, Apple Music, or your Last.fm profile and save them directly to your connected YouTube Google account.
          </p>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
            <button id="settings-import-csv" class="btn-primary">Import CSV &amp; Analyze Taste</button>
            <button id="settings-import-spotify" class="btn-secondary">Spotify URL</button>
            <button id="settings-import-apple" class="btn-secondary">Apple Music URL</button>
            <button id="settings-import-lastfm" class="btn-secondary">Last.fm Profile</button>
          </div>
          ${(state.pending_import_batches || []).length ? `
            <div class="batch-queue-box">
              <div style="font-size:12.5px;font-weight:600;margin-bottom:6px">Silent Background Batch Queue (YouTube Limit Pacing)</div>
              ${state.pending_import_batches.map((b) => `
                <div style="font-size:12px;color:var(--text-muted);margin-bottom:4px">
                  • <strong style="color:var(--text)">${esc(b.playlist_title)}</strong>: ${b.completed_tracks} / ${b.total_tracks} added (${b.remaining_tracks.length} remaining silently${b.priority_focus ? ` • Started with ${esc(b.priority_focus)}` : ""})
                </div>
              `).join("")}
              <div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap">
                <button id="settings-run-batch-now" class="btn-secondary" style="height:30px;font-size:12px">Run Next Batch Now</button>
                <button id="settings-clear-batches" class="btn-secondary" style="height:30px;font-size:12px">Cancel Queue</button>
              </div>
            </div>
          ` : ""}
        </div>

        <div class="panel-box">
          <h3 style="margin-bottom:8px">Diagnostics &amp; Logs</h3>
          <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:14px">
            Toggle verbose player &amp; engine logging or open the logs folder in File Explorer.
          </p>
          <div style="display:flex;align-items:center;gap:10px">
            <button id="settings-log-toggle" class="${state.debug_logging ? "btn-primary" : "btn-secondary"}">
              ${state.debug_logging ? "Debug Logging: ON" : "Debug Logging: OFF"}
            </button>
            <button id="settings-open-logs" class="btn-secondary">Open Logs Folder</button>
          </div>
        </div>
      </div>
    `;
    main.querySelectorAll("[data-set-theme]").forEach((b) => {
      b.addEventListener("click", () => invoke("update_settings", { patch: { theme_mode: b.dataset.setTheme } }));
    });
    main.querySelectorAll("[data-set-effect]").forEach((b) => {
      b.addEventListener("click", () => invoke("update_settings", { patch: { stage_effect: b.dataset.setEffect } }));
    });
    $("chk-glow")?.addEventListener("change", (e) => invoke("update_settings", { patch: { lyric_glow: e.target.checked } }));
    $("rng-fs")?.addEventListener("input", (e) => {
      $("lbl-fs").textContent = `${e.target.value}px`;
      invoke("update_settings", { patch: { lyric_font_size: Number(e.target.value) } });
    });
    $("settings-import-csv")?.addEventListener("click", () => openPlaylistImportModal("Csv"));
    $("settings-import-spotify")?.addEventListener("click", () => openPlaylistImportModal("Spotify"));
    $("settings-import-apple")?.addEventListener("click", () => openPlaylistImportModal("AppleMusic"));
    $("settings-import-lastfm")?.addEventListener("click", () => openPlaylistImportModal("LastFm"));
    $("settings-run-batch-now")?.addEventListener("click", () => invoke("run_pending_batches_now"));
    $("settings-clear-batches")?.addEventListener("click", () => invoke("clear_pending_batches"));
    $("settings-log-toggle")?.addEventListener("click", () => {
      invoke("update_settings", { patch: { debug_logging: !state.debug_logging } });
    });
    $("settings-open-logs")?.addEventListener("click", () => {
      invoke("open_logs_folder");
    });
    $("settings-remember-plat")?.addEventListener("change", (e) => {
      invoke("update_settings", { patch: { remember_platform: e.target.checked } });
    });
    $("settings-open-launcher")?.addEventListener("click", () => {
      openLauncher();
    });
    $("settings-tune-buffet")?.addEventListener("click", () => {
      openTasteModal();
    });
    $("settings-view-changelog")?.addEventListener("click", () => openReleaseNotesModal(false));
    $("settings-check-updates")?.addEventListener("click", () => {
      updateDismissed = false;
      invoke("check_for_updates", { manual: true });
    });
    $("settings-install-update")?.addEventListener("click", () => {
      invoke("install_update");
    });
  }

  function openLyricsStage() {
    stageOpen = true;
    $("lyrics-stage").classList.remove("hidden");
    renderLyricsStage();
    renderTransport();
  }

  function closeLyricsStage() {
    stageOpen = false;
    stageDrawer = null;
    $("lyrics-stage").classList.add("hidden");
    renderTransport();
  }

  function renderLyricsStage() {
    if (!stageOpen || !state) { stopRecursiveLyricSync(); return; }
    startRecursiveLyricSync();
    const t = currentTrack();
    if (!t) return;

    const bg = $("stage-backdrop");
    if (state.stage_effect === "Minimal" || !t.thumbnail_url) {
      bg.style.backgroundImage = "none";
    } else {
      bg.style.backgroundImage = `url("${t.thumbnail_url}")`;
    }
    $("stage-art").innerHTML = artHtml(t.thumbnail_url, t.title, false);
    $("stage-title").textContent = t.title;
    $("stage-sub").textContent = formatTrackSub(t);

    const lines = state.lyrics?.lines || [];
    const listEl = $("stage-lyrics-list");
    if (!lines.length) {
      listEl.innerHTML = `
        <div style="margin-top:40px;color:rgba(255,255,255,.65);font-size:16px">${esc(state.lyrics?.status || "No lyrics loaded.")}</div>
        <button class="pill-btn" id="btn-reload-lyr" style="margin-top:14px">Reload Lyrics</button>
      `;
      $("btn-reload-lyr")?.addEventListener("click", () => invoke("reload_lyrics"));
    } else {
      const fs = state.lyric_font_size || 26;
      listEl.innerHTML = lines.map(([ts, text], i) =>
        `<div class="lyric-line" data-lyr-idx="${i}" data-ts="${ts}" style="font-size:${fs}px">${esc(text)}</div>`
      ).join("");
      listEl.querySelectorAll(".lyric-line").forEach((el) => {
        el.addEventListener("click", () => {
          if (state.lyrics?.is_synced) invoke("seek_to", { sec: Number(el.dataset.ts) });
        });
      });
      updateActiveLyric(true);
    }

    // HUD Previous / Center / Next
    const len = state.tracks.length;
    const prevIdx = state.current_idx === 0 ? len - 1 : state.current_idx - 1;
    const nextIdx = (state.current_idx + 1) % len;
    const pt = state.tracks[prevIdx];
    const nt = state.tracks[nextIdx];

    $("stage-prev-card").innerHTML = pt ? `
      <div class="qp-art" style="width:38px;height:38px">${artHtml(pt.thumbnail_url, pt.title, false)}</div>
      <div style="min-width:0">
        <div style="font-size:9px;color:var(--text-muted)">PREVIOUS</div>
        <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(pt.title)}</div>
      </div>
    ` : "";
    $("stage-prev-card").onclick = () => invoke("prev_track");



    $("stage-next-card").innerHTML = nt ? `
      <div style="min-width:0;text-align:right">
        <div style="font-size:9px;color:var(--text-muted)">NEXT</div>
        <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(nt.title)}</div>
      </div>
      <div class="qp-art" style="width:38px;height:38px">${artHtml(nt.thumbnail_url, nt.title, false)}</div>
    ` : "";
    $("stage-next-card").onclick = () => invoke("next_track");

    renderStageDrawers();
  }

  function getInterpolatedPosSec() {
    if (!state) return 0;
    let pos = Number(state.position_sec) || 0;
    if (state.is_playing && lastTickPerfMs > 0) {
      const elapsed = Math.min(2.0, Math.max(0, (performance.now() - lastTickPerfMs) / 1000));
      pos += elapsed;
    }
    return Math.max(0, pos + lyricSyncOffsetSec);
  }

  function startRecursiveLyricSync() {
    if (lyricSyncTimer) return;
    const loop = () => {
      if (!stageOpen) {
        lyricSyncTimer = null;
        return;
      }
      if (state?.is_playing) {
        updateActiveLyric(false);
        const now = performance.now();
        if (
          (!state.lyrics?.lines?.length || !state.lyrics?.is_synced) &&
          now - lastAutoLyricCheckMs > 30000
        ) {
          lastAutoLyricCheckMs = now;
          invoke("resync_lyrics").catch(() => {});
        }
      }
      lyricSyncTimer = setTimeout(loop, 110);
    };
    lyricSyncTimer = setTimeout(loop, 110);
  }

  function stopRecursiveLyricSync() {
    if (lyricSyncTimer) {
      clearTimeout(lyricSyncTimer);
      lyricSyncTimer = null;
    }
  }

  function updateActiveLyric(forceScroll = false) {
    if (!stageOpen || !state?.lyrics?.lines?.length) return;
    const nowMs = performance.now();
    if (!forceScroll && nowMs - lastStageFrameMs < 16.6) return; // Hard 60 FPS cap
    lastStageFrameMs = nowMs;

    const effectivePos = getInterpolatedPosSec();
    const lines = state.lyrics.lines;
    let activeIdx = 0;
    for (let i = 0; i < lines.length; i++) {
      if (effectivePos >= lines[i][0]) activeIdx = i;
    }
    if (!forceScroll && activeIdx === lastActiveLyricIdx) return;
    lastActiveLyricIdx = activeIdx;

    const listEl = $("stage-lyrics-list");
    const nodes = listEl.querySelectorAll(".lyric-line");
    nodes.forEach((node, i) => {
      node.classList.toggle("active", i === activeIdx);
      node.classList.toggle("glow", i === activeIdx && !!state.lyric_glow);
      node.classList.toggle("past", i < activeIdx);
    });
    const activeNode = nodes[activeIdx];
    if (activeNode) {
      const targetTop = Math.max(
        0,
        activeNode.offsetTop - listEl.clientHeight / 2 + activeNode.clientHeight / 2
      );
      listEl.scrollTo({ top: targetTop, behavior: forceScroll ? "auto" : "smooth" });
    }
  }

  function renderStageDrawers() {
    $("stage-drawer-options").classList.toggle("hidden", stageDrawer !== "options");
    $("stage-drawer-history").classList.toggle("hidden", stageDrawer !== "history");
    $("stage-drawer-upnext").classList.toggle("hidden", stageDrawer !== "upnext");

    if (stageDrawer === "options") {
      $("stage-drawer-options").innerHTML = `
        <h4 style="margin-bottom:10px">Stage Options</h4>
        <div style="margin-bottom:12px">
          <div style="font-size:12px;color:var(--text-muted)">App Skin</div>
          <div class="chip-row" style="margin-top:6px">
            ${[
              { id: "Ambient", label: "FREQ Dark" },
              { id: "FreqStudio", label: "FREQ Studio" },
              { id: "WinterSnow", label: "Winter Snow ❄" },
              { id: "Oled", label: "OLED" },
              { id: "Light", label: "Light" },
              { id: "Spotify", label: "Spotify" },
              { id: "AppleMusic", label: "Apple Music" }
            ].map((m) => `<button class="pill-btn ${state.theme_mode === m.id ? "active" : ""}" data-st-theme="${m.id}">${m.label}</button>`).join("")}
          </div>
        </div>
        <div style="margin-bottom:10px">
          <div style="font-size:12px;color:var(--text-muted)">Backdrop</div>
          <div class="chip-row">
            ${["Blur", "Pulse", "Minimal"].map((e) => `<button class="pill-btn ${state.stage_effect === e ? "active" : ""}" data-st-eff="${e}">${e}</button>`).join("")}
          </div>
        </div>
        <label style="display:flex;gap:8px;align-items:center;margin:10px 0;cursor:pointer">
          <input type="checkbox" id="st-glow" ${state.lyric_glow ? "checked" : ""} /> Subtle Lyric Glow
        </label>
        <div style="margin-bottom:10px">
          <div style="font-size:12px;color:var(--text-muted)">Text Size (${Math.round(state.lyric_font_size)}px)</div>
          <input type="range" id="st-fs" min="18" max="42" value="${state.lyric_font_size}" style="width:100%" />
        </div>
        <div>
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">Lyric Timing Offset (${lyricSyncOffsetSec >= 0 ? "+" : ""}${lyricSyncOffsetSec.toFixed(1)}s)</div>
          <div class="chip-row">
            <button class="pill-btn" id="st-off-minus">-0.5s</button>
            <button class="pill-btn" id="st-off-reset">0.0s</button>
            <button class="pill-btn" id="st-off-plus">+0.5s</button>
          </div>
        </div>
      `;
      $("stage-drawer-options").querySelectorAll("[data-st-theme]").forEach((b) => {
        b.onclick = () => invoke("update_settings", { patch: { theme_mode: b.dataset.stTheme } });
      });
      $("stage-drawer-options").querySelectorAll("[data-st-eff]").forEach((b) => {
        b.onclick = () => invoke("update_settings", { patch: { stage_effect: b.dataset.stEff } });
      });
      $("st-glow").onchange = (e) => invoke("update_settings", { patch: { lyric_glow: e.target.checked } });
      $("st-fs").oninput = (e) => invoke("update_settings", { patch: { lyric_font_size: Number(e.target.value) } });
      $("st-off-minus").onclick = () => { lyricSyncOffsetSec = Math.round((lyricSyncOffsetSec - 0.5) * 10) / 10; updateActiveLyric(true); renderStageDrawers(); };
      $("st-off-reset").onclick = () => { lyricSyncOffsetSec = 0; updateActiveLyric(true); renderStageDrawers(); };
      $("st-off-plus").onclick = () => { lyricSyncOffsetSec = Math.round((lyricSyncOffsetSec + 0.5) * 10) / 10; updateActiveLyric(true); renderStageDrawers(); };
    } else if (stageDrawer === "history") {
      const recent = [...state.scrobbles].reverse().slice(0, 20);
      $("stage-drawer-history").innerHTML = `
        <h4 style="margin-bottom:10px">Listening History</h4>
        ${recent.map((s, i) => `
          <div class="drawer-row" data-hist-idx="${i}">
            <div class="qp-art" style="width:34px;height:34px">${artHtml(s.thumbnail_url, s.title, false)}</div>
            <div style="min-width:0">
              <div style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.title)}</div>
              <div style="font-size:11px;color:var(--text-muted)">${esc(s.artist)}</div>
            </div>
          </div>
        `).join("") || `<p style="color:var(--text-muted);font-size:12px">No listening history yet.</p>`}
      `;
      $("stage-drawer-history").querySelectorAll("[data-hist-idx]").forEach((row) => {
        row.onclick = () => {
          const s = recent[Number(row.dataset.histIdx)];
          if (s) {
            stageDrawer = null;
            invoke("play_or_inject_track", {
              track: {
                id: s.video_id || s.title,
                video_id: s.video_id || "",
                title: s.title,
                artist: s.artist,
                album: s.album || "",
                genre: (s.genres && s.genres[0]) || "YouTube Music",
                thumbnail_url: s.thumbnail_url || "",
                duration_sec: 210,
                lyrics: []
              }
            });
          }
        };
      });
    } else if (stageDrawer === "upnext") {
      const len = state.tracks.length;
      const items = [];
      for (let i = 1; i <= Math.min(len - 1, 10); i++) {
        items.push({ offset: i, idx: (state.current_idx + i) % len, t: state.tracks[(state.current_idx + i) % len] });
      }
      $("stage-drawer-upnext").innerHTML = `
        <h4 style="margin-bottom:10px">Up Next (Next 10)</h4>
        ${items.map(({ offset, idx, t }) => `
          <div class="drawer-row" data-up-idx="${idx}">
            <div class="qp-art" style="width:34px;height:34px">${artHtml(t.thumbnail_url, t.title, false)}</div>
            <div style="min-width:0">
              <div style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${offset}. ${esc(t.title)}</div>
              <div style="font-size:11px;color:var(--text-muted)">${esc(t.artist)}</div>
            </div>
          </div>
        `).join("") || `<p style="color:var(--text-muted);font-size:12px">No upcoming tracks.</p>`}
      `;
      $("stage-drawer-upnext").querySelectorAll("[data-up-idx]").forEach((row) => {
        row.onclick = () => {
          stageDrawer = null;
          invoke("select_track", { idx: Number(row.dataset.upIdx) });
        };
      });
    }
  }

  function formatMarkdownInline(text) {
    let s = esc(text);
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/`([^`]+)`/g, "<code>$1</code>");
    return s;
  }

  function openReleaseNotesModal(markSeenOnClose = true) {
    const rn = state?.release_notes;
    if (!rn || !rn.sections || !rn.sections.length) return;
    releaseNotesShown = true;

    const upgradeLabel = rn.previous_version && rn.previous_version !== rn.current_version
      ? `Updated from v${rn.previous_version} → v${rn.current_version}`
      : `FREQ v${rn.current_version}`;

    const sectionsHtml = rn.sections.map((sec) => {
      let bodyHtml = "";
      let inList = false;
      for (const rawLine of sec.lines) {
        if (rawLine.startsWith("### ")) {
          if (inList) { bodyHtml += "</ul>"; inList = false; }
          bodyHtml += `<div class="rn-subhead">${esc(rawLine.slice(4))}</div>`;
        } else if (rawLine.startsWith("* ") || rawLine.startsWith("- ")) {
          if (!inList) { bodyHtml += `<ul class="rn-list">`; inList = true; }
          bodyHtml += `<li>${formatMarkdownInline(rawLine.slice(2))}</li>`;
        } else {
          if (inList) { bodyHtml += "</ul>"; inList = false; }
          bodyHtml += `<p style="font-size:13px;color:var(--text-muted);margin:4px 0">${formatMarkdownInline(rawLine)}</p>`;
        }
      }
      if (inList) bodyHtml += "</ul>";
      return `
        <div class="rn-section">
          <div class="rn-section-title">${esc(sec.header)}</div>
          ${bodyHtml}
        </div>
      `;
    }).join("");

    const card = $("modal-card");
    card.style.maxWidth = "640px";
    card.innerHTML = `
      <div class="modal-header">
        <div>
          <h2 style="margin:0">What's New in FREQ</h2>
          <div class="rn-header-meta">
            <span class="rn-badge">${esc(upgradeLabel)}</span>
            <span style="font-size:12px;color:var(--text-muted)">Here's what's new and improved in this update</span>
          </div>
        </div>
        <button class="icon-btn" id="rn-close-x" aria-label="Close">✕</button>
      </div>
      <div class="rn-scroll">${sectionsHtml}</div>
      <div class="modal-actions" style="margin-top:16px;justify-content:flex-end">
        <button class="btn-primary" id="rn-got-it">Got It</button>
      </div>
    `;
    const backdrop = $("modal-backdrop");
    backdrop.classList.remove("hidden");

    const onBackdropClick = (e) => {
      if (e.target === backdrop) closeFn();
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") closeFn();
    };
    const closeFn = () => {
      backdrop.removeEventListener("click", onBackdropClick);
      document.removeEventListener("keydown", onKeyDown);
      card.style.maxWidth = "";
      backdrop.classList.add("hidden");
      if (markSeenOnClose && rn.should_prompt && invoke) {
        Promise.resolve(invoke("dismiss_release_notes")).catch(() => {});
      }
    };
    backdrop.addEventListener("click", onBackdropClick);
    document.addEventListener("keydown", onKeyDown);
    $("rn-close-x").onclick = closeFn;
    $("rn-got-it").onclick = closeFn;
  }

  function openPlaylistImportModal(initialSource = "Csv") {
    let activeSource = initialSource || "Csv";
    importPreviewData = null;
    let loadedFileNames = [];
    let tasteSeeded = false;
    let playlistSaved = false;
    let batchSize = 50;
    let priorityFocus = "";

    const card = $("modal-card");
    const backdrop = $("modal-backdrop");
    card.style.maxWidth = "680px";

    const closeImp = () => {
      card.style.maxWidth = "";
      backdrop.classList.add("hidden");
    };

    const getPrioritizedTracks = (tracks) => {
      const tokens = priorityFocus
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);
      if (!tokens.length) return { ordered: tracks, priorityCount: 0 };
      const pref = [];
      const rest = [];
      for (const t of tracks) {
        const a = (t.artist || "").toLowerCase();
        const g = (t.genre || "").toLowerCase();
        const ti = (t.title || "").toLowerCase();
        if (tokens.some((tok) => a.includes(tok) || g.includes(tok) || ti.includes(tok))) {
          pref.push(t);
        } else {
          rest.push(t);
        }
      }
      return { ordered: [...pref, ...rest], priorityCount: pref.length };
    };

    const renderModalBody = () => {
      const isCsv = activeSource === "Csv";
      const isSpotify = activeSource === "Spotify";
      const isApple = activeSource === "AppleMusic";
      const isLastfm = activeSource === "LastFm";

      const placeholder = isSpotify
        ? "https://open.spotify.com/playlist/..."
        : isApple
          ? "https://music.apple.com/us/playlist/..."
          : "Last.fm username or https://www.last.fm/user/...";
      const fieldLabel = isSpotify
        ? "Public Spotify Playlist URL"
        : isApple
          ? "Public Apple Music Playlist URL"
          : "Last.fm Username or Profile URL";

      const rawTracks = importPreviewData?.tracks || [];
      const totalParsed = rawTracks.length;
      const { ordered, priorityCount } = getPrioritizedTracks(rawTracks);
      const firstWaveCount = Math.min(totalParsed, batchSize);
      const deferredCount = Math.max(0, totalParsed - firstWaveCount);
      const isLargeLibrary = deferredCount > 0;

      const selectedTokens = new Set(
        priorityFocus.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)
      );

      const batchAlertHtml = isLargeLibrary ? `
        <div class="imp-batch-alert">
          <strong>Large Discography Detected — Smart Background Batching Enabled</strong>
          Due to <u>YouTube's daily playlist limits</u> (not a FREQ restriction), we'll import your top <strong>${firstWaveCount} songs right now</strong> and <strong>silently batch the remaining ${deferredCount} songs in the background over time</strong>—no action required. Pick a favorite artist or genre below to make sure what matters most to you lands in Batch 1 first.
        </div>
      ` : "";

      const topArtistsHtml = importPreviewData?.top_artists?.length ? `
        <div style="margin:8px 0 10px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <strong style="font-size:12.5px">Start With Your Favorite Artist or Genre (click to prioritize)</strong>
            <button id="imp-btn-seed-taste" class="${tasteSeeded ? "btn-primary" : "btn-secondary"}" style="height:28px;padding:0 11px;font-size:11.5px" ${tasteSeeded ? "disabled" : ""}>
              ${tasteSeeded ? "✓ Taste Seeded" : "Seed My Taste & Build Home Mixes"}
            </button>
          </div>
          <div class="imp-artist-chips">
            ${importPreviewData.top_artists.map((a) => {
              const isSel = selectedTokens.has(a.artist.toLowerCase());
              return `<button type="button" class="imp-artist-chip clickable ${isSel ? "selected" : ""}" data-prio-artist="${esc(a.artist)}">${esc(a.artist)} <span>${a.score > a.appearances ? `${a.score} plays` : `${a.appearances}×`}</span></button>`;
            }).join("")}
          </div>
          <div class="imp-field" style="margin-bottom:6px">
            <label for="imp-prio-input">Priority Artist or Genre Focus (optional — comma-separated)</label>
            <input id="imp-prio-input" class="imp-input" type="text" value="${esc(priorityFocus)}" placeholder="e.g. The Midnight, Structures, Synthwave, Metalcore..." />
          </div>
        </div>
      ` : "";

      const previewHtml = importPreviewData ? `
        <div style="margin-top:8px;padding-top:10px;border-top:1px solid var(--border)">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:8px;flex-wrap:wrap">
            <strong style="font-size:12.5px">${esc(importPreviewData.note)}</strong>
            <span style="font-size:11.5px;color:var(--text-muted)">
              Batch 1: ${firstWaveCount} tracks${deferredCount > 0 ? ` • +${deferredCount} silent` : ""}${priorityCount > 0 ? ` • ${priorityCount} prioritized` : ""}
            </span>
          </div>
          ${batchAlertHtml}
          ${topArtistsHtml}
          <div class="imp-preview-list" style="max-height:145px">
            ${ordered.slice(0, Math.min(ordered.length, 60)).map((t, i) => `
              <div class="imp-preview-row ${i < priorityCount ? "prioritized" : ""}">
                <span>${i + 1}. <strong>${esc(t.title)}</strong></span>
                <span style="color:var(--text-muted)">${esc(t.artist)}${t.play_count > 1 ? ` • ${t.play_count}×` : ""}</span>
              </div>
            `).join("")}
          </div>
          <div style="display:grid;grid-template-columns:1fr 125px 110px;gap:8px">
            <div class="imp-field" style="margin-bottom:0">
              <label for="imp-pl-title">New YouTube Playlist Name</label>
              <input id="imp-pl-title" class="imp-input" type="text" value="${esc(importPreviewData.suggested_title)}" />
            </div>
            <div class="imp-field" style="margin-bottom:0">
              <label for="imp-pl-limit">Batch 1 Size</label>
              <select id="imp-pl-limit" class="imp-select">
                <option value="25" ${batchSize === 25 ? "selected" : ""}>25 now</option>
                <option value="50" ${batchSize === 50 ? "selected" : ""}>50 now</option>
                <option value="100" ${batchSize === 100 ? "selected" : ""}>100 now</option>
              </select>
            </div>
            <div class="imp-field" style="margin-bottom:0">
              <label for="imp-pl-privacy">Visibility</label>
              <select id="imp-pl-privacy" class="imp-select">
                <option value="private" selected>Private</option>
                <option value="unlisted">Unlisted</option>
                <option value="public">Public</option>
              </select>
            </div>
          </div>
          <label style="display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-muted);margin-top:8px;cursor:pointer">
            <input type="checkbox" id="imp-chk-seed" checked />
            <span>Also use these top artists to personalize my FREQ Home mixes</span>
          </label>
        </div>
      ` : "";

      const readyToContinue = tasteSeeded || playlistSaved;

      card.innerHTML = `
        <div class="modal-header" style="flex-shrink:0">
          <div>
            <h2 style="margin:0;font-size:18px">Import Playlists &amp; Analyze Taste</h2>
            <p style="font-size:12px;color:var(--text-muted);margin-top:3px">Upload CSV exports to rank favorite artists, prioritize what imports first, and save playlists to YouTube.</p>
          </div>
          <button class="icon-btn" id="imp-close-x" aria-label="Close">✕</button>
        </div>

        <div class="imp-scroll-body">
          <div class="imp-tabs" style="margin:4px 0 10px">
            <button class="imp-tab ${isCsv ? "active" : ""}" data-imp-src="Csv">CSV Import</button>
            <button class="imp-tab ${isSpotify ? "active" : ""}" data-imp-src="Spotify">Spotify URL</button>
            <button class="imp-tab ${isApple ? "active" : ""}" data-imp-src="AppleMusic">Apple Music URL</button>
            <button class="imp-tab ${isLastfm ? "active" : ""}" data-imp-src="LastFm">Last.fm Profile</button>
          </div>

          ${isCsv ? `
            <div class="imp-dropzone compact">
              <strong style="font-size:13px">Select One or Multiple .CSV Files</strong>
              <p>Exportify (Spotify), Apple Music CSV, Last.fm scrobble CSV, or plain "Artist - Song" lists.</p>
              <input id="imp-file" type="file" accept=".csv,.txt" multiple style="font-size:12px;color:var(--text)" />
              ${loadedFileNames.length ? `<div style="font-size:11.5px;color:var(--accent);margin-top:6px">Loaded: ${esc(loadedFileNames.join(", "))}</div>` : ""}
            </div>
            ${!importPreviewData ? `
              <div class="imp-field" style="margin-bottom:6px">
                <label for="imp-raw">Or paste CSV / "Artist - Song" lines directly</label>
                <textarea id="imp-raw" class="imp-textarea" style="min-height:58px" placeholder="Track Name,Artist Name(s),Play Count&#10;Days of Thunder,The Midnight,42"></textarea>
              </div>
            ` : ""}
          ` : `
            <div class="imp-field">
              <label for="imp-input">${fieldLabel}</label>
              <input id="imp-input" class="imp-input" type="text" placeholder="${placeholder}" />
            </div>
            ${isLastfm ? `
              <div class="imp-field">
                <label for="imp-lfm-mode">Last.fm Track Source</label>
                <select id="imp-lfm-mode" class="imp-select">
                  <option value="top_overall">Top Tracks (All Time)</option>
                  <option value="top_12month">Top Tracks (Last 12 Months)</option>
                  <option value="top_1month">Top Tracks (Last 30 Days)</option>
                  <option value="top_7day">Top Tracks (Last 7 Days)</option>
                  <option value="loved">Loved Tracks</option>
                  <option value="recent">Recent Tracks</option>
                </select>
              </div>
            ` : `
              <div class="imp-field">
                <label for="imp-raw">Optional: Upload a .csv/.txt file instead</label>
                <input id="imp-file" type="file" accept=".csv,.txt" multiple style="font-size:12px;color:var(--text-muted)" />
              </div>
            `}
          `}

          <div id="imp-status-box" class="imp-progress-wrap ${importInFlight || playlistSaved ? "" : "hidden"}">
            <div id="imp-status-msg" style="font-size:12px;font-weight:600">${playlistSaved ? "Batch 1 saved to your YouTube account!" : "Preparing import..."}</div>
            <div class="imp-progress-bar"><div id="imp-progress-fill" class="imp-progress-fill" style="width:${playlistSaved ? "100%" : "0%"}"></div></div>
            <div id="imp-status-sub" style="font-size:11.5px;color:var(--text-muted)"></div>
          </div>

          ${previewHtml}
        </div>

        <div class="imp-footer">
          <div class="imp-footer-left">
            ${!importPreviewData ? `<button id="imp-btn-preview" class="btn-secondary">${isCsv ? "Analyze CSV" : "Load &amp; Preview"}</button>` : ""}
            ${importPreviewData ? `<button id="imp-btn-create" class="${readyToContinue ? "btn-secondary" : "btn-primary"}" ${importInFlight ? "disabled" : ""}>${playlistSaved ? "Create Another Playlist" : (isLargeLibrary ? `Start Batch 1 (${firstWaveCount}) & Queue Rest` : "Create Playlist on YouTube")}</button>` : ""}
          </div>
          <div class="imp-footer-right">
            <button id="imp-btn-continue" class="${readyToContinue ? "btn-primary" : "btn-secondary"}">${readyToContinue ? "Continue to FREQ →" : "Close"}</button>
          </div>
        </div>
      `;

      $("imp-close-x").onclick = closeImp;
      $("imp-btn-continue").onclick = closeImp;

      card.querySelectorAll("[data-imp-src]").forEach((btn) => {
        btn.onclick = () => {
          activeSource = btn.dataset.impSrc;
          importPreviewData = null;
          loadedFileNames = [];
          tasteSeeded = false;
          playlistSaved = false;
          priorityFocus = "";
          renderModalBody();
        };
      });

      card.querySelectorAll("[data-prio-artist]").forEach((btn) => {
        btn.onclick = () => {
          const name = btn.dataset.prioArtist;
          const parts = priorityFocus.split(",").map((s) => s.trim()).filter(Boolean);
          const idx = parts.findIndex((p) => p.toLowerCase() === name.toLowerCase());
          if (idx >= 0) {
            parts.splice(idx, 1);
          } else {
            parts.push(name);
          }
          priorityFocus = parts.join(", ");
          renderModalBody();
        };
      });

      const prioInput = $("imp-prio-input");
      if (prioInput) {
        prioInput.addEventListener("change", () => {
          priorityFocus = prioInput.value.trim();
          renderModalBody();
        });
      }

      const limitSel = $("imp-pl-limit");
      if (limitSel) {
        limitSel.onchange = () => {
          batchSize = Number(limitSel.value) || 50;
          renderModalBody();
        };
      }

      const runPreview = async (rawOverride = null) => {
        const inputVal = $("imp-input")?.value?.trim() || "";
        const modeVal = $("imp-lfm-mode")?.value || "top_overall";
        const rawVal = rawOverride !== null ? rawOverride : ($("imp-raw")?.value || "");
        if (!inputVal && !rawVal.trim()) {
          showToast(isCsv ? "Select one or more .csv files or paste track data first." : "Enter a playlist URL, Last.fm username, or upload a CSV first.", true);
          return;
        }
        const previewBtn = $("imp-btn-preview");
        if (previewBtn) {
          previewBtn.disabled = true;
          previewBtn.textContent = "Analyzing...";
        }
        try {
          importPreviewData = await invoke("preview_playlist_import", {
            source: activeSource,
            input: inputVal,
            mode: modeVal,
            rawText: rawVal
          });
          tasteSeeded = false;
          playlistSaved = false;
          priorityFocus = "";
          renderModalBody();
        } catch (err) {
          showToast(String(err), true);
          if (previewBtn) {
            previewBtn.disabled = false;
            previewBtn.textContent = isCsv ? "Analyze CSV" : "Load & Preview";
          }
        }
      };

      const fileInput = $("imp-file");
      if (fileInput) {
        fileInput.onchange = async (e) => {
          const files = Array.from(e.target.files || []);
          if (!files.length) return;
          loadedFileNames = files.map((f) => f.name);
          const chunks = [];
          for (const f of files) {
            chunks.push(`--- FILE: ${f.name} ---\n${await f.text()}`);
          }
          const combined = chunks.join("\n");
          const ta = $("imp-raw");
          if (ta) ta.value = combined;
          await runPreview(combined);
        };
      }

      const prevBtn = $("imp-btn-preview");
      if (prevBtn) prevBtn.onclick = () => runPreview();

      const seedBtn = $("imp-btn-seed-taste");
      if (seedBtn && importPreviewData?.top_artists?.length) {
        seedBtn.onclick = async () => {
          seedBtn.disabled = true;
          seedBtn.textContent = "Seeding Taste...";
          try {
            await invoke("apply_imported_taste", { topArtists: importPreviewData.top_artists });
            tasteSeeded = true;
            renderModalBody();
          } catch (err) {
            showToast(String(err), true);
            seedBtn.disabled = false;
            seedBtn.textContent = "Seed My Taste & Build Home Mixes";
          }
        };
      }

      const createBtn = $("imp-btn-create");
      if (createBtn && importPreviewData) {
        createBtn.onclick = async () => {
          if (!state?.signed_in) {
            showToast("Connect your YouTube Google account first to save playlists.", true);
            openAccountModal();
            return;
          }
          const livePrio = $("imp-prio-input")?.value?.trim() ?? priorityFocus;
          priorityFocus = livePrio;
          const plTitle = $("imp-pl-title")?.value?.trim() || importPreviewData.suggested_title;
          const plPrivacy = $("imp-pl-privacy")?.value || "private";
          const alsoSeed = !!$("imp-chk-seed")?.checked;
          if (alsoSeed && !tasteSeeded && importPreviewData.top_artists?.length) {
            tasteSeeded = true;
            Promise.resolve(invoke("apply_imported_taste", { topArtists: importPreviewData.top_artists })).catch(() => {});
          }
          importInFlight = true;
          createBtn.disabled = true;
          const box = $("imp-status-box");
          if (box) box.classList.remove("hidden");
          try {
            await invoke("execute_playlist_import", {
              playlistTitle: plTitle,
              privacy: plPrivacy,
              tracks: importPreviewData.tracks,
              priorityFocus: priorityFocus,
              batchSize: batchSize
            });
          } catch (err) {
            importInFlight = false;
            createBtn.disabled = false;
            showToast(String(err), true);
          }
        };
      }
    };

    backdrop.classList.remove("hidden");
    renderModalBody();
  }

  function openAccountModal() {
    const card = $("modal-card");
    card.innerHTML = `
      <h2 style="font-size:18px;margin-bottom:6px">Connect Music Platforms</h2>
      <p style="font-size:12.5px;color:var(--text-muted)">Connect your YouTube Music account once—audio streams invisibly in the background.</p>

      <div class="modal-section">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px">
          <strong>1. YouTube Music Library (Google OAuth)</strong>
          <span style="color:${state.signed_in ? "var(--green)" : "var(--text-muted)"};font-weight:600">${state.signed_in ? "Connected" : "Not connected"}</span>
        </div>
        <p style="font-size:12px;color:var(--text-muted);margin-bottom:10px">Syncs your playlists, liked music, subscribed artists, and Home shelves.</p>
        <div style="display:flex;gap:8px">
          <button id="m-oauth" class="btn-primary">${state.signed_in ? "Reconnect Google OAuth" : "Sign in with Google"}</button>
          ${state.signed_in ? `<button id="m-signout" class="btn-secondary">Sign Out</button>` : ""}
        </div>
      </div>

      <div class="modal-section">
        <div style="display:flex;justify-content:space-between;margin-bottom:6px">
          <strong>2. Paid Audio Session (Ad-Free Playback)</strong>
          <span style="color:${state.yt_session_connected ? "var(--green)" : "#fbbf24"};font-weight:600">${state.yt_session_connected ? "Active" : "One-time setup"}</span>
        </div>
        <p style="font-size:12px;color:var(--text-muted);margin-bottom:10px">Sign in once in the popup so YouTube Premium plays ad-free; it hides automatically on redirect.</p>
        <div style="display:flex;gap:8px">
          <button id="m-sess" class="btn-primary">${state.yt_session_connected ? "Re-open Session Login" : "Sign In to Audio Session"}</button>
          <button id="m-sess-done" class="btn-secondary">Mark Connected</button>
        </div>
      </div>

      <div style="display:flex;justify-content:flex-end;margin-top:16px">
        <button id="m-close" class="btn-secondary">Done</button>
      </div>
    `;
    $("modal-backdrop").classList.remove("hidden");
    $("m-oauth").onclick = () => invoke("start_google_signin");
    $("m-signout")?.addEventListener("click", () => invoke("sign_out_google"));
    $("m-sess").onclick = () => invoke("open_session_login");
    $("m-sess-done").onclick = () => invoke("close_session_login");
    $("m-close").onclick = () => {
      $("modal-backdrop").classList.add("hidden");
      invoke("update_settings", { patch: { onboarding_dismissed: true } });
    };
  }

  function hidePlaylistContextMenu() {
    const menu = $("playlist-context-menu");
    if (menu) menu.classList.add("hidden");
  }

  function openPlaylistContextMenu(clientX, clientY, playlistId, playlistTitle) {
    const menu = $("playlist-context-menu");
    if (!menu) return;
    menu.innerHTML = `
      <div class="ctx-menu-header">${esc(playlistTitle)}</div>
      <button type="button" class="ctx-menu-item" id="ctx-pl-rename">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
        <span>Rename Playlist</span>
      </button>
      <button type="button" class="ctx-menu-item" id="ctx-pl-play">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="6,4 20,12 6,20"/></svg>
        <span>Play Playlist</span>
      </button>
    `;
    menu.classList.remove("hidden");
    const menuW = 200;
    const menuH = 112;
    const x = Math.min(window.innerWidth - menuW - 10, Math.max(8, clientX));
    const y = Math.min(window.innerHeight - menuH - 10, Math.max(8, clientY));
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;

    $("ctx-pl-rename").onclick = () => {
      hidePlaylistContextMenu();
      openRenamePlaylistModal(playlistId, playlistTitle);
    };
    $("ctx-pl-play").onclick = () => {
      hidePlaylistContextMenu();
      invoke("load_playlist_tracks", { playlistId, playlistTitle });
      activeTab = "library";
      renderAll();
    };
  }

  function openRenamePlaylistModal(playlistId, currentTitle) {
    const card = $("modal-card");
    card.style.maxWidth = "440px";
    card.innerHTML = `
      <div class="modal-header" style="margin-bottom:10px">
        <h2 style="font-size:18px;margin:0">Rename Playlist</h2>
        <button class="icon-btn" id="m-ren-x" aria-label="Close">✕</button>
      </div>
      <p style="font-size:12.5px;color:var(--text-muted);margin-bottom:12px">Update this playlist's name directly on your connected YouTube Music account.</p>
      <div class="imp-field" style="margin-bottom:14px">
        <label for="m-ren-input">Playlist Name</label>
        <input id="m-ren-input" class="imp-input" type="text" value="${esc(currentTitle)}" maxlength="150" placeholder="Enter playlist name..." />
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px">
        <button id="m-ren-cancel" class="btn-secondary">Cancel</button>
        <button id="m-ren-save" class="btn-primary">Save Name</button>
      </div>
    `;
    $("modal-backdrop").classList.remove("hidden");
    const input = $("m-ren-input");
    setTimeout(() => {
      input?.focus();
      input?.select();
    }, 30);

    const closeModal = () => {
      card.style.maxWidth = "";
      $("modal-backdrop").classList.add("hidden");
    };
    const submitRename = async () => {
      const nextName = (input?.value || "").trim();
      if (!nextName) {
        showToast("Playlist name cannot be empty.", true);
        input?.focus();
        return;
      }
      if (nextName === currentTitle.trim()) {
        closeModal();
        return;
      }
      const btn = $("m-ren-save");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Saving...";
      }
      try {
        await invoke("rename_playlist", { playlistId, newTitle: nextName });
        closeModal();
      } catch (err) {
        showToast(String(err), true);
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Save Name";
        }
      }
    };

    $("m-ren-x").onclick = closeModal;
    $("m-ren-cancel").onclick = closeModal;
    $("m-ren-save").onclick = submitRename;
    input?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitRename();
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
      }
    });
  }

  function openPlaylistModal() {
    const t = currentTrack();
    if (!t) return;
    const card = $("modal-card");
    card.style.maxWidth = "500px";
    card.innerHTML = `
      <div class="modal-header" style="margin-bottom:4px">
        <h2 style="font-size:18px;margin:0">Save to YouTube Music</h2>
        <button class="icon-btn" id="m-pl-x" aria-label="Close">✕</button>
      </div>
      <p style="font-size:13px;color:var(--text-muted);margin-bottom:12px">${esc(cleanArtist(t.artist))} — ${esc(t.title)}</p>
      <button id="m-like-only" class="btn-primary" style="width:100%;margin-bottom:12px">Like Song Only (Liked Music)</button>

      <div class="pl-create-box">
        <div class="pl-create-label">+ Create New Playlist</div>
        <div class="pl-create-row">
          <input id="m-new-pl-name" class="imp-input" type="text" maxlength="150" placeholder="Name your new playlist..." />
          <select id="m-new-pl-privacy" class="imp-select" style="width:104px;flex-shrink:0" aria-label="Playlist visibility">
            <option value="private" selected>Private</option>
            <option value="unlisted">Unlisted</option>
            <option value="public">Public</option>
          </select>
        </div>
        <button id="m-new-pl-btn" class="btn-secondary" style="width:100%;margin-top:8px">Create Playlist &amp; Add Song</button>
      </div>

      <div class="pl-existing-label">Or add to an existing playlist</div>
      <div style="max-height:200px;overflow-y:auto;display:flex;flex-direction:column;gap:6px">
        ${state.playlists.map((pl) => `
          <button class="btn-secondary" style="text-align:left;width:100%" data-add-pl="${esc(pl.id)}" data-add-title="${esc(pl.title)}">
            ${esc(pl.title)} (${pl.item_count} tracks)
          </button>
        `).join("") || `<p style="color:var(--text-muted);font-size:12px">No playlists loaded yet.</p>`}
      </div>
      <div style="display:flex;justify-content:flex-end;margin-top:14px">
        <button id="m-pl-close" class="btn-secondary">Cancel</button>
      </div>
    `;
    $("modal-backdrop").classList.remove("hidden");

    const closeModal = () => {
      card.style.maxWidth = "";
      $("modal-backdrop").classList.add("hidden");
    };

    $("m-like-only").onclick = () => {
      invoke("rate_current_track", { rating: "like" });
      closeModal();
    };

    const newPlInput = $("m-new-pl-name");
    const submitNewPlaylist = async () => {
      const title = (newPlInput?.value || "").trim();
      if (!title) {
        showToast("Enter a name for your new playlist.", true);
        newPlInput?.focus();
        return;
      }
      const privacy = $("m-new-pl-privacy")?.value || "private";
      const btn = $("m-new-pl-btn");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Creating...";
      }
      try {
        await invoke("create_playlist_with_current_track", {
          playlistTitle: title,
          privacy
        });
        closeModal();
      } catch (err) {
        showToast(String(err), true);
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Create Playlist & Add Song";
        }
      }
    };

    $("m-new-pl-btn").onclick = submitNewPlaylist;
    newPlInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submitNewPlaylist();
      }
    });

    card.querySelectorAll("[data-add-pl]").forEach((btn) => {
      btn.onclick = () => {
        invoke("add_current_to_playlist", { playlistId: btn.dataset.addPl, playlistTitle: btn.dataset.addTitle });
        closeModal();
      };
    });
    $("m-pl-x").onclick = closeModal;
    $("m-pl-close").onclick = closeModal;
  }

  function renderMain() {
    if (!state) return;
    if (activeTab === "home") renderHome();
    else if (activeTab === "library") renderLibrary();
    else if (activeTab === "explore") renderExplore();
    else if (activeTab === "nowplaying") renderNowPlaying();
    else if (activeTab === "stats") renderStats();
    else if (activeTab === "settings") renderSettings();
  }

  function renderAll() {
    renderUpdateBanner();
    renderTopAndSidebar();
    renderTransport();
    renderMain();
    if (stageOpen) renderLyricsStage();
    if (launcherOpen) renderLauncher();
    window.FreqWinterSnow?.rescan();
  }

  async function init() {
    // Wire static controls
    $("btn-hamburger").onclick = () => $("sidebar").classList.toggle("collapsed");
    $("btn-brand-home").onclick = () => { activeTab = "home"; renderAll(); };
    $("btn-refresh").onclick = async () => {
      $("btn-refresh").classList.add("spinning");
      await invoke("bootstrap_profile");
      setTimeout(() => $("btn-refresh").classList.remove("spinning"), 900);
    };
    $("btn-account").onclick = () => openAccountModal();
    $("btn-sync-sidebar").onclick = () => state?.signed_in ? invoke("bootstrap_profile") : openAccountModal();

    $("btn-save-taste").onclick = () => {
      const chosen = [];
      $("taste-genre-chips").querySelectorAll(".mood-chip.active").forEach((b) => chosen.push(b.dataset.tasteChip));
      const custom = ($("taste-custom-input").value || "").split(",").map((s) => s.trim()).filter(Boolean);
      const seeds = [...new Set([...chosen, ...custom])];
      $("modal-taste").classList.add("hidden");
      invoke("save_taste_seeds", { seeds });
      showToast("Building your personalized music buffet...", false);
    };

    function hideSearchDropdown() {
      $("search-dropdown").classList.add("hidden");
    }

    function renderSearchDropdown(res, loading = false) {
      const dd = $("search-dropdown");
      if (loading) {
        dd.innerHTML = `<div class="sd-empty">Searching YouTube Music...</div>`;
        dd.classList.remove("hidden");
        return;
      }
      const hasPlaylists = res && res.playlists && res.playlists.length > 0;
      const hasArtists = res && res.artists && res.artists.length > 0;
      const hasTracks = res && res.tracks && res.tracks.length > 0;
      if (!res || (!hasPlaylists && !hasArtists && !hasTracks)) {
        dd.innerHTML = `<div class="sd-empty">No results found.</div>`;
        dd.classList.remove("hidden");
        return;
      }
      lastSearchResult = res;

      const renderPlaylistsSection = () => {
        if (!hasPlaylists) return "";
        return `
          <div class="sd-section-label">Albums &amp; Playlists</div>
          ${res.playlists.map((pl, i) => `
            <button type="button" class="sd-row" data-sd-playlist="${i}">
              <div class="sd-thumb">${artHtml(pl.thumbnail_url, pl.title, false)}</div>
              <div class="sd-meta">
                <div class="sd-title">${esc(pl.title)}</div>
                <div class="sd-sub">${esc(pl.channel)} • Click to load full tracklist</div>
              </div>
              <span class="sd-badge ${pl.is_album_match ? "album" : ""}">${pl.is_album_match ? "Album" : "Playlist"}</span>
            </button>
          `).join("")}
        `;
      };

      const renderArtistsSection = () => {
        if (!hasArtists) return "";
        return `
          <div class="sd-section-label">Artists</div>
          ${res.artists.map((a, i) => `
            <button type="button" class="sd-row" data-sd-artist="${i}">
              <div class="sd-thumb round">${artHtml(a.thumbnail_url, a.name, true)}</div>
              <div class="sd-meta">
                <div class="sd-title">${esc(a.name)}</div>
                <div class="sd-sub">Artist • Click to play top mix</div>
              </div>
            </button>
          `).join("")}
        `;
      };

      const renderTracksSection = () => {
        if (!hasTracks) return "";
        return `
          <div class="sd-section-label">Most Popular Songs</div>
          ${res.tracks.map((item, i) => `
            <button type="button" class="sd-row" data-sd-track="${i}">
              <div class="sd-thumb">${artHtml(item.track.thumbnail_url, item.track.title, false)}</div>
              <div class="sd-meta">
                <div class="sd-title">${esc(item.track.title)}</div>
                <div class="sd-sub">${esc(cleanArtist(item.track.artist))}</div>
              </div>
              ${item.view_label ? `<span class="sd-badge">${esc(item.view_label)}</span>` : ""}
            </button>
          `).join("")}
        `;
      };

      let html = res.album_intent
        ? renderPlaylistsSection() + renderTracksSection() + renderArtistsSection()
        : renderArtistsSection() + renderPlaylistsSection() + renderTracksSection();

      dd.innerHTML = html;
      dd.classList.remove("hidden");

      dd.querySelectorAll("[data-sd-playlist]").forEach((btn) => {
        btn.onclick = () => {
          const pl = lastSearchResult.playlists[Number(btn.dataset.sdPlaylist)];
          if (pl) {
            hideSearchDropdown();
            invoke("load_playlist_tracks", { playlistId: pl.playlist_id, playlistTitle: pl.title });
            activeTab = "nowplaying";
            renderAll();
          }
        };
      });
      dd.querySelectorAll("[data-sd-artist]").forEach((btn) => {
        btn.onclick = () => {
          const a = lastSearchResult.artists[Number(btn.dataset.sdArtist)];
          if (a) {
            hideSearchDropdown();
            invoke("search_and_play", { query: `${a.name} official audio`, label: `Artist: ${a.name}` });
            activeTab = "nowplaying";
            renderAll();
          }
        };
      });
      dd.querySelectorAll("[data-sd-track]").forEach((btn) => {
        btn.onclick = () => {
          const item = lastSearchResult.tracks[Number(btn.dataset.sdTrack)];
          if (item) {
            hideSearchDropdown();
            invoke("play_or_inject_track", { track: item.track, contextQuery: activeSearchContext || $("search-input")?.value?.trim() || "" });
          }
        };
      });
    }

    async function runSearchDropdown(q) {
      if (!q || q.length < 2) {
        hideSearchDropdown();
        return;
      }
      if (!state?.signed_in) {
        showToast("Sign in to YouTube Music to search.", true);
        return;
      }
      renderSearchDropdown(null, true);
      try {
        const res = await invoke("search_dropdown", { query: q });
        renderSearchDropdown(res, false);
      } catch (err) {
        $("search-dropdown").innerHTML = `<div class="sd-empty">${esc(String(err))}</div>`;
      }
    }

    $("search-input").addEventListener("input", (e) => {
      const q = e.target.value.trim();
      if (searchTimer) clearTimeout(searchTimer);
      if (q.length < 2) {
        hideSearchDropdown();
        return;
      }
      searchTimer = setTimeout(() => runSearchDropdown(q), 380);
    });

    $("search-form").onsubmit = (e) => {
      e.preventDefault();
      if (searchTimer) clearTimeout(searchTimer);
      const q = $("search-input").value.trim();
      if (!q) return;
      runSearchDropdown(q);
    };

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-wrap")) {
        hideSearchDropdown();
      }
    });

    document.querySelectorAll("[data-tab]").forEach((btn) => {
      btn.onclick = () => { activeTab = btn.dataset.tab; renderAll(); };
    });

    $("btn-prev").onclick = () => invoke("prev_track");
    $("btn-play").onclick = () => invoke("toggle_play_pause");
    $("btn-next").onclick = () => invoke("next_track");
    $("btn-dislike").onclick = () => { invoke("rate_current_track", { rating: "dislike" }); invoke("next_track"); };
    $("btn-like").onclick = () => openPlaylistModal();
    $("btn-shuffle").onclick = () => invoke("toggle_shuffle");
    $("btn-repeat").onclick = () => invoke("toggle_repeat");
    $("btn-lyrics-stage").onclick = () => stageOpen ? closeLyricsStage() : openLyricsStage();
    $("mini-now-playing").onclick = () => openLyricsStage();


    $("btn-mute")?.addEventListener("click", () => invoke("toggle_mute"));
    const volSlider = $("vol-slider");
    volSlider.addEventListener("pointerdown", () => { isDraggingVolume = true; });
    volSlider.addEventListener("pointerup", () => { isDraggingVolume = false; });
    volSlider.addEventListener("change", () => { isDraggingVolume = false; });
    volSlider.oninput = (e) => {
      const val = Number(e.target.value);
      if (state) state.volume = val;
      const pctEl = $("vol-pct");
      if (pctEl) pctEl.textContent = `${Math.round(val * 100)}%`;
      invoke("set_volume", { volume: val });
    };

    $("scrub-bar").onclick = (e) => {
      const t = currentTrack();
      if (!t) return;
      const rect = $("scrub-bar").getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      invoke("seek_to", { sec: ratio * Math.max(1, t.duration_sec) });
    };

    // Lyrics Stage controls
    $("stage-btn-close").onclick = () => closeLyricsStage();
    $("stage-btn-options").onclick = () => { stageDrawer = stageDrawer === "options" ? null : "options"; renderStageDrawers(); };
    $("stage-btn-resync").onclick = async () => {
      const btn = $("stage-btn-resync");
      if (btn) {
        btn.disabled = true;
        btn.textContent = "Syncing...";
      }
      try {
        await invoke("resync_lyrics");
        lastTickPerfMs = performance.now();
        lastActiveLyricIdx = -1;
        updateActiveLyric(true);
        showToast("Lyrics resynced to current playback position.", false);
      } catch (e) {
        showToast(String(e), true);
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Resync Lyrics";
        }
      }
    };
    $("stage-btn-history").onclick = () => { stageDrawer = stageDrawer === "history" ? null : "history"; renderStageDrawers(); };
    $("stage-btn-upnext").onclick = () => { stageDrawer = stageDrawer === "upnext" ? null : "upnext"; renderStageDrawers(); };

    document.addEventListener("click", (e) => {
      if (!e.target.closest("#playlist-context-menu")) {
        hidePlaylistContextMenu();
      }
    });
    window.addEventListener("blur", hidePlaylistContextMenu);
    window.addEventListener("resize", hidePlaylistContextMenu);

    // Keyboard accessibility
    window.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
      if (e.code === "Space") { e.preventDefault(); invoke("toggle_play_pause"); }
      else if (e.key === "m" || e.key === "M") { e.preventDefault(); invoke("toggle_mute"); }
      else if (e.key === "/") { e.preventDefault(); $("search-input").focus(); }
      else if (e.key === "Escape") {
        hidePlaylistContextMenu();
        if (!$("modal-backdrop").classList.contains("hidden")) $("modal-backdrop").classList.add("hidden");
        else if (stageOpen) closeLyricsStage();
      }
    });

    // Tauri events
    if (listen) {
      await listen("state-updated", (ev) => {
        state = ev.payload;
        renderAll();
      });
      await listen("playlist-created", (ev) => {
        if (ev.payload?.id) {
          newlyCreatedPlaylistIds.add(ev.payload.id);
          renderTopAndSidebar();
        }
      });
      await listen("playback-tick", (ev) => {
        if (!state) return;
        state.is_playing = ev.payload.playing;
        state.position_sec = ev.payload.position_sec;
        lastTickPerfMs = performance.now();
        const t = currentTrack();
        if (t && ev.payload.duration_sec > 1) t.duration_sec = Math.round(ev.payload.duration_sec);
        renderTransport();
        if (stageOpen) updateActiveLyric(false);
      });
      await listen("toast", (ev) => showToast(ev.payload.message, ev.payload.is_error));
      await listen("import-progress", (ev) => {
        const p = ev.payload;
        const box = $("imp-status-box");
        const msg = $("imp-status-msg");
        const fill = $("imp-progress-fill");
        const sub = $("imp-status-sub");
        if (box) box.classList.remove("hidden");
        if (msg) msg.textContent = p.error ? `Error: ${p.error}` : p.message;
        const pct = p.total > 0 ? Math.min(100, Math.round((p.current / p.total) * 100)) : (p.done ? 100 : 10);
        if (fill) fill.style.width = `${pct}%`;
        if (sub) sub.textContent = `Added: ${p.matched} • Unmatched: ${p.failed}${p.queued_remaining > 0 ? ` • Silent Queue: ${p.queued_remaining} remaining` : ""}`;
        if (p.done) {
          importInFlight = false;
          const btn = $("imp-btn-create");
          if (btn) btn.disabled = false;
          if (p.playlist_id && !p.error) {
            newlyCreatedPlaylistIds.add(p.playlist_id);
            const cont = $("imp-btn-continue");
            if (cont) {
              cont.className = "btn-primary";
              cont.textContent = "Continue to FREQ →";
            }
            renderAll();
          }
        }
      });
    }

    $("btn-update-relaunch").onclick = () => invoke("install_update");
    $("btn-update-dismiss").onclick = () => {
      updateDismissed = true;
      renderUpdateBanner();
    };

    if (invoke) {
      state = await invoke("get_state");
      renderAll();

      // Show Platform Launcher on startup unless user chose "Remember my choice"
      if (!state.remember_platform && !launcherResolved) {
        openLauncher();
      } else if (state.signed_in) {
        invoke("bootstrap_profile");
        if (!state.taste_onboarding_done && (!state.scrobbles || state.scrobbles.length === 0) && (!state.taste_seeds || state.taste_seeds.length === 0)) {
          setTimeout(() => openTasteModal(), 900);
        }
      } else if (!state.onboarding_dismissed) {
        openAccountModal();
      }

      // Show "What's New" Release Notes pop-up automatically when updated to a new version
      if (state.release_notes?.should_prompt && !releaseNotesShown && (state.remember_platform || launcherResolved)) {
        setTimeout(() => {
          if ($("modal-backdrop").classList.contains("hidden")) {
            openReleaseNotesModal(true);
          }
        }, 650);
      }

      // Check GitHub Releases for updates on startup and every 60 seconds (temporary testing interval)
      setTimeout(() => invoke("check_for_updates", { manual: false }), 2500);
      setInterval(() => invoke("check_for_updates", { manual: false }), 60 * 1000);
    }
  }

  init();
})();
