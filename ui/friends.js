(() => {
  const KEY = "freq_friends_state_v1";

  function genCode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    try {
      const bytes = new Uint8Array(6);
      window.crypto.getRandomValues(bytes);
      let code = "";
      for (let i = 0; i < bytes.length; i++) code += alphabet[bytes[i] % alphabet.length];
      return "FREQ-" + code;
    } catch {
      return "FREQ-" + Math.random().toString(36).slice(2, 8).toUpperCase();
    }
  }

  function defaultState() {
    return {
      enabled: false,
      handle: "",
      inviteCode: genCode(),
      lobbyCode: "",
      lobbyRole: "host",
      lobbyCollapsed: true,
      lobbyAutoSync: true,
      lobbySkipTaste: false,
      dockTab: "friends", // "friends" | "chat" | "lobby"
      chatModeTabs: [], // [{ id, type: "lobby"|"dm", code?, role?, friendId? }]
      chatModeActiveTabId: "",
      lobbyMessages: [],
      friends: [],
      activeFriendId: null,
      messages: {},
      claimedHandleKey: "",
      claimedCodeKey: ""
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const merged = { ...defaultState(), ...parsed };
        if (!Array.isArray(merged.chatModeTabs)) merged.chatModeTabs = [];
        if (!merged.lobbyCode && typeof parsed.lobbyCollapsed !== "boolean") {
          merged.lobbyCollapsed = true;
        }
        return merged;
      }
    } catch {}
    return defaultState();
  }

  function saveState(st) {
    try { localStorage.setItem(KEY, JSON.stringify(st)); } catch {}
  }

  function esc(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function safeImgUrl(url) {
    const u = String(url || "").trim();
    if (!u) return "";
    if (/^https?:\/\//i.test(u) || /^data:image\//i.test(u)) return u;
    return "";
  }

  function normHandle(raw) {
    const clean = String(raw || "").trim().replace(/\s+/g, "");
    if (!clean) return "";
    return clean.startsWith("@") ? clean : "@" + clean;
  }

  function handleToKey(raw) {
    const clean = String(raw || "").trim().toLowerCase().replace(/^@+/, "").replace(/\s+/g, "");
    if (!clean) return "";
    return encodeURIComponent(clean).replace(/\./g, "%2E").replace(/[%]/g, "_");
  }

  function normCode(raw) {
    let clean = String(raw || "").trim().toUpperCase().replace(/[^A-Z0-9-]/g, "");
    if (!clean) return "";
    if (!clean.startsWith("FREQ-")) clean = "FREQ-" + clean;
    return clean;
  }

  function dmThreadId(uidA, uidB) {
    return [String(uidA), String(uidB)].sort().join("__");
  }

  function extractLobbyCode(text) {
    const m = String(text || "").toUpperCase().match(/FREQ-[A-Z0-9]{4,10}/);
    return m ? m[0] : "";
  }

  function formatTrackMeta(meta) {
    if (!meta) return "";
    if (typeof meta === "string") return meta.trim();
    if (typeof meta === "object") {
      if (meta.display && typeof meta.display === "string") return meta.display.trim();
      const title = String(meta.title || meta.name || meta.track || "").trim();
      const artist = String(meta.artist || meta.author || meta.subtitle || "").trim();
      if (title && artist) return `${title} \u2014 ${artist}`;
      return title || artist || "";
    }
    return "";
  }

  function getCurrentTrackMeta() {
    const live = typeof window.freqGetLivePlayback === "function" ? window.freqGetLivePlayback() : null;
    if (live && (live.video_id || live.title)) {
      return {
        video_id: String(live.video_id || ""),
        title: String(live.title || ""),
        artist: String(live.artist || ""),
        album: String(live.album || ""),
        genre: String(live.genre || ""),
        thumbnail: String(live.thumbnail || live.thumbnail_url || ""),
        duration_sec: Math.max(0, Math.floor(Number(live.duration_sec) || 0)),
        playing: Boolean(live.playing)
      };
    }
    if (lastCapturedTrackMeta && (lastCapturedTrackMeta.video_id || lastCapturedTrackMeta.title)) {
      return {
        video_id: String(lastCapturedTrackMeta.video_id || ""),
        title: String(lastCapturedTrackMeta.title || ""),
        artist: String(lastCapturedTrackMeta.artist || ""),
        album: String(lastCapturedTrackMeta.album || ""),
        genre: String(lastCapturedTrackMeta.genre || ""),
        thumbnail: String(lastCapturedTrackMeta.thumbnail || lastCapturedTrackMeta.thumbnail_url || ""),
        duration_sec: Math.max(0, Math.floor(Number(lastCapturedTrackMeta.duration_sec) || 0)),
        playing: lastCapturedTrackMeta.playing !== false
      };
    }
    const t = document.querySelector("#mini-title, .mini-title, .now-title, .player-title")?.textContent?.trim();
    const a = document.querySelector("#mini-sub, .mini-sub, .now-artist, .player-artist")?.textContent?.trim();
    if (!t || t === "Nothing playing" || t === "Search or pick a song to start listening") return null;
    const cleanSub = (a && a !== "Search or pick a song to start listening") ? a : "";
    return {
      video_id: "",
      title: t,
      artist: cleanSub,
      album: "",
      genre: "",
      thumbnail: "",
      duration_sec: 0,
      playing: true
    };
  }

  function getNowPlayingText() {
    const meta = getCurrentTrackMeta();
    if (!meta || !meta.title) return null;
    return meta.artist ? `${meta.title} \u2014 ${meta.artist}` : meta.title;
  }

  function parseTrackCardFromMessage(m) {
    if (m.trackMeta && typeof m.trackMeta === "object" && (m.trackMeta.title || m.trackMeta.video_id)) {
      return {
        video_id: String(m.trackMeta.video_id || ""),
        title: String(m.trackMeta.title || "Track"),
        artist: String(m.trackMeta.artist || ""),
        album: String(m.trackMeta.album || ""),
        thumbnail: safeImgUrl(m.trackMeta.thumbnail || m.trackMeta.thumbnail_url || ""),
        duration_sec: Number(m.trackMeta.duration_sec) || 0
      };
    }
    const stripped = String(m.text || "")
      .replace(/^(Spinning:|Check out:|Now playing:)\s*/i, "")
      .trim();
    const parts = stripped.split(/\s+[\u2014\u2013-]\s+/);
    return {
      video_id: "",
      title: parts[0] || stripped || "Shared Track",
      artist: parts.slice(1).join(" - ") || "",
      album: "",
      thumbnail: "",
      duration_sec: 0
    };
  }

  function initialsFromHandle(handle) {
    const clean = String(handle || "?").replace(/^@+/, "").trim();
    return (clean.slice(0, 2) || "?").toUpperCase();
  }

  function eqBarsHtml() {
    return `<span class="fr-eq-bars" aria-hidden="true"><span></span><span></span><span></span></span>`;
  }

  function noteIconSvg(size = 16) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`;
  }

  function expandIconSvg(size = 13) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
  }

  function dockIconSvg(size = 14) {
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><rect x="12" y="12" width="7" height="6" rx="1" fill="currentColor" stroke="none"/></svg>`;
  }

  let state = loadState();
  let cloudStatusError = "";
  let warnedPermError = false;
  let lastCapturedTrackMeta = null;

  let socialGraphUnsub = [];
  let perFriendUnsubs = {};
  let lobbyUnsubs = [];
  let activeCloudLobbyCode = "";
  let activeCloudLobbyRole = "";
  let cloudLobbyMembers = [];
  let cloudLobbyNowPlaying = null;
  let lastBroadcastSig = "";
  let lastBroadcastPos = 0;
  let lastBroadcastMs = 0;

  // In-memory cache of lobby messages per code for instant tab switches
  const lobbyCacheByCode = new Map();

  // Transient UI state for dock, Chat Mode overlay, popovers, unread counts, and track cards
  let dockPopover = null; // null | "plus" | "gear"
  let chatModeOpen = false;
  let chatModePopover = null; // null | "newtab" | "settings" | "invite"
  let unreadLobbyCount = 0;
  let unreadByFriend = {};
  let lastSeenLobbyMsgId = "";
  let lastSeenDmMsgId = {};
  let trackCardRegistry = new Map();
  let trackCardSeq = 0;

  function registerTrackMeta(meta) {
    const id = `tc_${++trackCardSeq}`;
    trackCardRegistry.set(id, meta);
    if (trackCardRegistry.size > 500) {
      const firstKey = trackCardRegistry.keys().next().value;
      if (firstKey) trackCardRegistry.delete(firstKey);
    }
    return id;
  }

  function totalUnreadCount() {
    let n = unreadLobbyCount;
    for (const v of Object.values(unreadByFriend)) n += (Number(v) || 0);
    return n;
  }

  function clearVisibleUnreads() {
    if (chatModeOpen) {
      const active = getActiveChatModeTab();
      if (active?.type === "lobby" && normCode(active.code) === normCode(state.lobbyCode)) {
        unreadLobbyCount = 0;
      } else if (active?.type === "dm" && active.friendId) {
        unreadByFriend[active.friendId] = 0;
      }
      return;
    }
    if (state.lobbyCollapsed) return;
    if (state.dockTab === "lobby") {
      unreadLobbyCount = 0;
    } else if (state.dockTab === "chat" && state.activeFriendId) {
      unreadByFriend[state.activeFriendId] = 0;
    }
  }

  // ===== Multi-Tab Helpers for Chat Mode =====
  function lobbyTabId(code) {
    return "lobby:" + normCode(code);
  }
  function dmTabId(friendId) {
    return "dm:" + String(friendId || "");
  }

  function ensureTabInList(tab, focus = true) {
    if (!Array.isArray(state.chatModeTabs)) state.chatModeTabs = [];
    const existing = state.chatModeTabs.find((t) => t.id === tab.id);
    if (existing) {
      Object.assign(existing, tab);
    } else {
      state.chatModeTabs.push(tab);
      if (state.chatModeTabs.length > 10) {
        // Keep active tab + newest 9
        const dropIdx = state.chatModeTabs.findIndex((t) => t.id !== state.chatModeActiveTabId && t.id !== tab.id);
        if (dropIdx >= 0) state.chatModeTabs.splice(dropIdx, 1);
      }
    }
    if (focus) state.chatModeActiveTabId = tab.id;
    saveState(state);
    return existing || tab;
  }

  function pruneInvalidTabs() {
    if (!Array.isArray(state.chatModeTabs)) state.chatModeTabs = [];
    const validFriendIds = new Set((state.friends || []).map((f) => f.id));
    state.chatModeTabs = state.chatModeTabs.filter((t) => {
      if (!t || !t.id) return false;
      if (t.type === "dm") return validFriendIds.has(t.friendId);
      if (t.type === "lobby") return Boolean(normCode(t.code));
      return false;
    });
    if (state.lobbyCode) {
      const lid = lobbyTabId(state.lobbyCode);
      if (!state.chatModeTabs.some((t) => t.id === lid)) {
        state.chatModeTabs.unshift({
          id: lid,
          type: "lobby",
          code: normCode(state.lobbyCode),
          role: state.lobbyRole || "host"
        });
      }
    }
    if (state.chatModeActiveTabId && !state.chatModeTabs.some((t) => t.id === state.chatModeActiveTabId)) {
      state.chatModeActiveTabId = state.chatModeTabs[0]?.id || "";
    }
    if (!state.chatModeActiveTabId && state.chatModeTabs.length > 0) {
      state.chatModeActiveTabId = state.chatModeTabs[0].id;
    }
  }

  function getActiveChatModeTab() {
    pruneInvalidTabs();
    return state.chatModeTabs.find((t) => t.id === state.chatModeActiveTabId) || state.chatModeTabs[0] || null;
  }

  function selectChatModeTab(tabId) {
    pruneInvalidTabs();
    const tab = state.chatModeTabs.find((t) => t.id === tabId);
    if (!tab) return;
    state.chatModeActiveTabId = tab.id;
    chatModePopover = null;

    if (tab.type === "dm") {
      state.activeFriendId = tab.friendId;
      unreadByFriend[tab.friendId] = 0;
      saveState(state);
      renderAllSocial();
      return;
    }

    if (tab.type === "lobby") {
      const targetCode = normCode(tab.code);
      if (targetCode && normCode(state.lobbyCode) !== targetCode) {
        // Dynamically switch active audio-synced listening session to this lobby tab!
        switchToLobbySession(targetCode, tab.role || "guest");
      } else {
        unreadLobbyCount = 0;
        saveState(state);
        renderAllSocial();
      }
    }
  }

  function closeChatModeTab(tabId) {
    pruneInvalidTabs();
    const idx = state.chatModeTabs.findIndex((t) => t.id === tabId);
    if (idx < 0) return;
    const closing = state.chatModeTabs[idx];
    state.chatModeTabs.splice(idx, 1);

    if (closing.type === "lobby" && normCode(closing.code) === normCode(state.lobbyCode)) {
      // Closing the active lobby tab cleanly leaves/deletes the lobby session
      const wasHost = state.lobbyRole === "host" || activeCloudLobbyRole === "host";
      disconnectCloudLobby(true, wasHost);
      state.lobbyCode = "";
      state.lobbyMessages = [];
      if (state.dockTab === "lobby") state.dockTab = "friends";
    }

    if (state.chatModeActiveTabId === tabId) {
      const nextTab = state.chatModeTabs[idx] || state.chatModeTabs[idx - 1] || null;
      state.chatModeActiveTabId = nextTab ? nextTab.id : "";
      // If the newly focused fallback tab is another lobby, seamlessly tune into it
      if (nextTab?.type === "lobby" && nextTab.code && normCode(state.lobbyCode) !== normCode(nextTab.code)) {
        saveState(state);
        switchToLobbySession(nextTab.code, nextTab.role || "guest");
        return;
      }
    }

    saveState(state);
    renderAllSocial();
  }

  function switchToLobbySession(rawCode, role = "guest") {
    const code = normCode(rawCode);
    if (!code) return;

    // Cache current lobby messages before switching so switching back feels instant
    if (state.lobbyCode && Array.isArray(state.lobbyMessages)) {
      lobbyCacheByCode.set(normCode(state.lobbyCode), {
        messages: state.lobbyMessages.slice(-80),
        nowPlaying: cloudLobbyNowPlaying
      });
    }

    // If switching away from an active room we hosted, cleanly delete the old room stub per RTDB hygiene
    if (activeCloudLobbyCode && activeCloudLobbyCode !== code) {
      disconnectCloudLobby(true, activeCloudLobbyRole === "host");
    }

    state.enabled = true;
    state.lobbyCode = code;
    state.lobbyRole = role === "host" ? "host" : "guest";
    const cached = lobbyCacheByCode.get(code);
    state.lobbyMessages = cached?.messages ? cached.messages.slice() : [];
    ensureTabInList({ id: lobbyTabId(code), type: "lobby", code, role: state.lobbyRole }, true);
    saveState(state);

    connectCloudLobby();
    chatWaveEngine.triggerTuningPulse(1.0);
    renderAllSocial();
  }

  function getCloud() { return window.FreqCloud || null; }
  function getRtdb() { return window.FreqCloud?.rtdb || null; }
  function getUid() { return window.FreqCloud?.getUser?.()?.uid || ""; }
  function serverTs() {
    return window.firebase?.database?.ServerValue?.TIMESTAMP || Date.now();
  }

  function renderAllSocial() {
    renderChatModeOverlay();
    renderLobbyDock();
    renderCard();
    syncMenuBarButtonState();
  }

  function syncMenuBarButtonState() {
    const btn = document.getElementById("btn-menubar-chat-mode");
    if (!btn) return;
    btn.classList.toggle("is-chat-active", chatModeOpen);
    const unread = totalUnreadCount();
    const hasLobby = Boolean(state.enabled && state.lobbyCode);
    if (unread > 0) {
      btn.textContent = `Chat Mode (${unread})`;
    } else if (hasLobby) {
      btn.textContent = "Chat Mode \u00b7 Live";
    } else {
      btn.textContent = "Chat Mode";
    }
  }

  function handleRtdbError(err, context) {
    console.warn(`[FreqFriends] RTDB error (${context}):`, err);
    const code = String(err?.code || err?.message || "");
    if (code.toUpperCase().includes("PERMISSION_DENIED")) {
      cloudStatusError = "Firebase RTDB Rules blocked sync";
      if (!warnedPermError) {
        warnedPermError = true;
        showSocialToast({
          title: "FREQ Cloud Rules Update Needed",
          body: "Realtime Database returned PERMISSION_DENIED for social/lobbies. Publish the updated RTDB rules in Firebase Console."
        });
      }
      renderAllSocial();
    }
  }

  function showSocialToast({ title, body, actionLabel, onAction }) {
    let wrap = document.getElementById("freq-social-toasts");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "freq-social-toasts";
      wrap.className = "freq-social-toasts";
      document.body.appendChild(wrap);
    }
    const item = document.createElement("div");
    item.className = "fr-toast";
    item.innerHTML = `
      <div class="fr-toast-main">
        <div class="fr-toast-title">${esc(title || "FREQ Friends")}</div>
        ${body ? `<div class="fr-toast-body">${esc(body)}</div>` : ""}
      </div>
      <div class="fr-toast-Side">
        ${actionLabel ? `<button type="button" class="fr-btn primary fr-toast-act">${esc(actionLabel)}</button>` : ""}
        <button type="button" class="fr-icon-btn fr-toast-close" aria-label="Dismiss">&times;</button>
      </div>
    `;
    wrap.appendChild(item);

    const remove = () => { item.remove(); };
    const timer = setTimeout(remove, 8500);
    item.querySelector(".fr-toast-close")?.addEventListener("click", () => {
      clearTimeout(timer);
      remove();
    });
    item.querySelector(".fr-toast-act")?.addEventListener("click", () => {
      clearTimeout(timer);
      remove();
      if (typeof onAction === "function") onAction();
    });
  }

  function preserveFocusRender(container, renderFn) {
    const active = document.activeElement;
    const isInside = container && active && container.contains(active) && active.id;
    const activeId = isInside ? active.id : null;
    const val = isInside && "value" in active ? active.value : null;
    const selStart = isInside && typeof active.selectionStart === "number" ? active.selectionStart : null;
    const selEnd = isInside && typeof active.selectionEnd === "number" ? active.selectionEnd : null;

    renderFn();

    if (activeId) {
      const next = document.getElementById(activeId);
      if (next) {
        if (val !== null && "value" in next) next.value = val;
        next.focus();
        try {
          if (selStart !== null && selEnd !== null) next.setSelectionRange(selStart, selEnd);
        } catch {}
      }
    }
  }

  function isAlreadyFriend(handle, uid = "") {
    const myUid = getUid();
    if (uid && myUid && uid === myUid) return true;
    if (uid && state.friends.some((f) => f.uid && f.uid === uid)) return true;
    const norm = String(handle || "").trim().toLowerCase();
    if (!norm) return true;
    const me = String(state.handle || "@you").trim().toLowerCase();
    if (norm === me || norm === "@you") return true;
    return state.friends.some((f) => String(f.handle || "").trim().toLowerCase() === norm);
  }

  function syncFriendsAch() {
    window.FreqAchievements?.setMax?.("friendsCount", Array.isArray(state.friends) ? state.friends.length : 0);
  }

  function publishLobbyPresence(code, role) {
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid) return;
    const cleanCode = code ? normCode(code) : null;
    rtdb.ref(`presence/${myUid}`).update({
      lobbyCode: cleanCode,
      lobbyRole: cleanCode ? (role || "host") : null
    }).catch(() => {});
  }

  async function publishIdentity() {
    const rtdb = getRtdb();
    const uid = getUid();
    if (!rtdb || !uid) return false;

    const user = getCloud()?.getUser?.();
    if (!state.handle && user?.displayName) {
      const auto = "@" + String(user.displayName).trim().toLowerCase().replace(/[^a-z0-9_.-]/g, "");
      if (auto.length > 1) {
        state.handle = auto;
        saveState(state);
      }
    }

    const hDisplay = normHandle(state.handle);
    const hKey = handleToKey(hDisplay);
    const cKey = normCode(state.inviteCode);

    try {
      if (hKey) {
        const existingSnap = await rtdb.ref(`social/handles/${hKey}`).once("value");
        const owner = existingSnap.val();
        if (owner && owner !== uid) {
          showSocialToast({
            title: "Handle Already Claimed",
            body: `${hDisplay} is already linked to another FREQ Cloud account. Pick a unique @handle.`
          });
          return false;
        }
        if (state.claimedHandleKey && state.claimedHandleKey !== hKey) {
          const oldRef = rtdb.ref(`social/handles/${state.claimedHandleKey}`);
          const oldSnap = await oldRef.once("value");
          if (oldSnap.val() === uid) await oldRef.remove().catch(() => {});
        }
        await rtdb.ref(`social/handles/${hKey}`).set(uid);
        state.claimedHandleKey = hKey;
      }

      if (cKey) {
        if (state.claimedCodeKey && state.claimedCodeKey !== cKey) {
          const oldCodeRef = rtdb.ref(`social/codes/${state.claimedCodeKey}`);
          const oldCodeSnap = await oldCodeRef.once("value");
          if (oldCodeSnap.val() === uid) await oldCodeRef.remove().catch(() => {});
        }
        await rtdb.ref(`social/codes/${cKey}`).set(uid);
        state.claimedCodeKey = cKey;
      }

      await rtdb.ref(`social/users/${uid}`).set({
        uid,
        handle: hDisplay || "@freq_listener",
        inviteCode: cKey,
        updatedAt: serverTs()
      });

      cloudStatusError = "";
      saveState(state);
      return true;
    } catch (err) {
      handleRtdbError(err, "publishIdentity");
      return false;
    }
  }

  async function resolveUserInCloud(handleOrCode) {
    const rtdb = getRtdb();
    if (!rtdb) return null;
    const raw = String(handleOrCode || "").trim();
    if (!raw) return null;

    try {
      let targetUid = "";
      if (raw.toUpperCase().startsWith("FREQ-")) {
        const cKey = normCode(raw);
        const snap = await rtdb.ref(`social/codes/${cKey}`).once("value");
        targetUid = snap.val() || "";
      } else {
        const hKey = handleToKey(raw);
        if (hKey) {
          const snap = await rtdb.ref(`social/handles/${hKey}`).once("value");
          targetUid = snap.val() || "";
        }
      }
      if (!targetUid) return null;
      const profSnap = await rtdb.ref(`social/users/${targetUid}`).once("value");
      const prof = profSnap.val() || {};
      return {
        uid: targetUid,
        handle: normHandle(prof.handle || raw) || "@friend",
        inviteCode: prof.inviteCode || ""
      };
    } catch (err) {
      handleRtdbError(err, "resolveUserInCloud");
      return null;
    }
  }

  async function pushInboxNotification(targetUid, payload) {
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid || !targetUid || targetUid === myUid) return;
    try {
      await rtdb.ref(`social/inbox/${targetUid}`).push({
        ...payload,
        fromUid: myUid,
        fromHandle: normHandle(state.handle) || "@freq_user",
        ts: Date.now()
      });
    } catch (err) {
      handleRtdbError(err, "pushInboxNotification");
    }
  }

  function upsertLocalFriend({ uid, handle, online = false, listening = "" }) {
    const cleanH = normHandle(handle) || "@friend";
    let existing = uid ? state.friends.find((f) => f.uid === uid) : null;
    if (!existing) {
      existing = state.friends.find((f) => String(f.handle || "").toLowerCase() === cleanH.toLowerCase());
    }
    if (existing) {
      const oldId = existing.id;
      if (uid) {
        existing.uid = uid;
        const canonicalId = "u_" + uid;
        if (oldId !== canonicalId) {
          existing.id = canonicalId;
          if (state.messages[oldId] && !state.messages[canonicalId]) {
            state.messages[canonicalId] = state.messages[oldId];
          }
          delete state.messages[oldId];
          if (state.activeFriendId === oldId) state.activeFriendId = canonicalId;
          // Migrate open DM tab if friend ID canonicalized
          (state.chatModeTabs || []).forEach((t) => {
            if (t.type === "dm" && t.friendId === oldId) {
              t.friendId = canonicalId;
              t.id = dmTabId(canonicalId);
              if (state.chatModeActiveTabId === dmTabId(oldId)) {
                state.chatModeActiveTabId = t.id;
              }
            }
          });
        }
      }
      existing.handle = cleanH;
      if (typeof online === "boolean") existing.online = online;
      if (listening !== undefined) existing.listening = listening;
    } else {
      const id = uid ? "u_" + uid : ("f_" + Date.now() + "_" + Math.random().toString(36).slice(2, 5));
      existing = {
        id,
        uid: uid || "",
        handle: cleanH,
        online: Boolean(online),
        listening: listening || "",
        listeningTitle: "",
        listeningArtist: "",
        listeningArt: "",
        listeningPlaying: false,
        lobbyCode: ""
      };
      state.friends.push(existing);
      if (!state.messages[id]) state.messages[id] = [];
      if (!state.activeFriendId) state.activeFriendId = id;
    }
    saveState(state);
    syncFriendsAch();
    return existing;
  }

  async function reconcileUnlinkedFriends() {
    const myUid = getUid();
    const rtdb = getRtdb();
    if (!myUid || !rtdb) return;
    const unlinked = state.friends.filter((f) => f && !f.uid && f.handle);
    for (const f of unlinked) {
      const resolved = await resolveUserInCloud(f.handle);
      if (resolved && resolved.uid && resolved.uid !== myUid) {
        const linked = upsertLocalFriend({ uid: resolved.uid, handle: resolved.handle, online: false });
        const myHandle = normHandle(state.handle) || "@freq_user";
        await rtdb.ref(`social/friends/${myUid}/${resolved.uid}`).set({
          uid: resolved.uid,
          handle: resolved.handle,
          addedAt: Date.now()
        }).catch(() => {});
        await rtdb.ref(`social/friends/${resolved.uid}/${myUid}`).set({
          uid: myUid,
          handle: myHandle,
          addedAt: Date.now()
        }).catch(() => {});
        await pushInboxNotification(resolved.uid, {
          type: "friend_add",
          text: `${myHandle} added you as a friend!`
        });
        attachFriendListeners(linked);
      }
    }
  }

  async function addFriendByHandle(handleOrCode) {
    let val = String(handleOrCode || "").trim();
    if (!val) return false;
    const isCode = val.toUpperCase().startsWith("FREQ-");
    const displayVal = isCode ? normCode(val) : normHandle(val);

    const myUid = getUid();
    const rtdb = getRtdb();

    if (!myUid || !rtdb) {
      showSocialToast({
        title: "Sign In to FREQ Cloud",
        body: "Sign in via the top-right FREQ Cloud button so friend requests and lobbies sync live."
      });
      if (isAlreadyFriend(displayVal)) return false;
      const localF = upsertLocalFriend({ uid: "", handle: displayVal, online: false });
      state.activeFriendId = localF.id;
      if (chatModeOpen) ensureTabInList({ id: dmTabId(localF.id), type: "dm", friendId: localF.id }, true);
      saveState(state);
      renderAllSocial();
      return true;
    }

    await publishIdentity();
    const resolved = await resolveUserInCloud(displayVal);
    if (!resolved || !resolved.uid) {
      if (!isCode && !isAlreadyFriend(displayVal)) {
        const pendingF = upsertLocalFriend({ uid: "", handle: displayVal, online: false, listening: "Waiting for cloud sync..." });
        state.activeFriendId = pendingF.id;
        if (chatModeOpen) ensureTabInList({ id: dmTabId(pendingF.id), type: "dm", friendId: pendingF.id }, true);
        renderAllSocial();
      }
      showSocialToast({
        title: `Couldn't find ${displayVal} in Cloud yet`,
        body: "Make sure your friend is signed into FREQ Cloud and has saved their @handle."
      });
      return true;
    }

    if (resolved.uid === myUid) {
      showSocialToast({ title: "That's You!", body: "Share your handle or invite code with a friend instead." });
      return false;
    }

    const friendObj = upsertLocalFriend({ uid: resolved.uid, handle: resolved.handle, online: false });
    state.activeFriendId = friendObj.id;
    if (chatModeOpen) ensureTabInList({ id: dmTabId(friendObj.id), type: "dm", friendId: friendObj.id }, true);
    saveState(state);

    const myHandle = normHandle(state.handle) || "@freq_user";
    try {
      await rtdb.ref(`social/friends/${myUid}/${resolved.uid}`).set({
        uid: resolved.uid,
        handle: resolved.handle,
        addedAt: Date.now()
      });
      await rtdb.ref(`social/friends/${resolved.uid}/${myUid}`).set({
        uid: myUid,
        handle: myHandle,
        addedAt: Date.now()
      });
      await pushInboxNotification(resolved.uid, {
        type: "friend_add",
        text: `${myHandle} added you as a friend!`
      });
      attachFriendListeners(friendObj);
      showSocialToast({
        title: "Friend Linked!",
        body: `Connected with ${resolved.handle} on FREQ Cloud.`
      });
    } catch (err) {
      handleRtdbError(err, "addFriendByHandle");
    }

    renderAllSocial();
    return true;
  }

  async function removeFriendById(id) {
    const idx = state.friends.findIndex((f) => f.id === id);
    if (idx < 0) return;
    const removed = state.friends[idx];
    state.friends.splice(idx, 1);
    delete state.messages[id];
    delete unreadByFriend[id];
    if (state.activeFriendId === id) {
      state.activeFriendId = state.friends[0]?.id || null;
    }
    pruneInvalidTabs();
    saveState(state);

    if (removed?.uid) {
      detachFriendListeners(removed.uid);
      const rtdb = getRtdb();
      const myUid = getUid();
      if (rtdb && myUid) {
        rtdb.ref(`social/friends/${myUid}/${removed.uid}`).remove().catch(() => {});
      }
    }
    renderAllSocial();
  }

  function detachFriendListeners(friendUid) {
    const list = perFriendUnsubs[friendUid];
    if (Array.isArray(list)) list.forEach((fn) => { try { fn(); } catch {} });
    delete perFriendUnsubs[friendUid];
  }

  function attachFriendListeners(friend) {
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid || !friend?.uid) return;
    if (perFriendUnsubs[friend.uid]) return;

    const fUid = friend.uid;
    const unsubs = [];

    const presRef = rtdb.ref(`presence/${fUid}`);
    const presCb = (snap) => {
      const val = snap.val() || {};
      const target = state.friends.find((x) => x.uid === fUid);
      if (!target) return;
      target.online = Boolean(val.online);
      const np = val.nowPlaying;
      target.listening = target.online ? formatTrackMeta(np) : "";
      if (target.online && np && typeof np === "object") {
        target.listeningTitle = String(np.title || "").trim();
        target.listeningArtist = String(np.artist || "").trim();
        target.listeningArt = safeImgUrl(np.thumbnail || np.thumbnail_url || "");
        target.listeningPlaying = np.playing !== false;
      } else {
        target.listeningTitle = "";
        target.listeningArtist = "";
        target.listeningArt = "";
        target.listeningPlaying = Boolean(target.online && target.listening);
      }
      target.lobbyCode = (target.online && val.lobbyCode) ? normCode(val.lobbyCode) : "";
      saveState(state);
      renderAllSocial();
    };
    presRef.on("value", presCb, (err) => handleRtdbError(err, "friendPresence"));
    unsubs.push(() => presRef.off("value", presCb));

    const userRef = rtdb.ref(`social/users/${fUid}`);
    const userCb = (snap) => {
      const val = snap.val();
      const target = state.friends.find((x) => x.uid === fUid);
      if (!target || !val?.handle) return;
      const nh = normHandle(val.handle);
      if (nh && target.handle !== nh) {
        target.handle = nh;
        saveState(state);
        renderAllSocial();
      }
    };
    userRef.on("value", userCb);
    unsubs.push(() => userRef.off("value", userCb));

    const tid = dmThreadId(myUid, fUid);
    const dmRef = rtdb.ref(`social/dms/${tid}/messages`).limitToLast(80);
    const dmCb = (snap) => {
      const raw = snap.val() || {};
      const list = Object.entries(raw)
        .map(([k, v]) => ({
          id: k,
          from: v.senderUid === myUid ? "me" : "them",
          sender: v.senderHandle || "",
          kind: v.kind || "text",
          text: v.text || "",
          trackMeta: v.trackMeta || null,
          lobbyCode: v.lobbyCode || extractLobbyCode(v.text),
          ts: Number(v.ts) || 0
        }))
        .sort((a, b) => a.ts - b.ts);
      const target = state.friends.find((x) => x.uid === fUid);
      if (!target) return;

      const latest = list[list.length - 1];
      const prevSeen = lastSeenDmMsgId[target.id];
      if (latest && latest.id !== prevSeen) {
        if (prevSeen && latest.from === "them") {
          const activeTab = chatModeOpen ? getActiveChatModeTab() : null;
          const viewingInChatMode = chatModeOpen && activeTab?.type === "dm" && activeTab.friendId === target.id;
          const viewingInDock = !chatModeOpen && !state.lobbyCollapsed && state.dockTab === "chat" && state.activeFriendId === target.id;
          const viewingInCard = !chatModeOpen && !!document.getElementById("freq-friends-card") && state.activeFriendId === target.id;
          if (!viewingInChatMode && !viewingInDock && !viewingInCard) {
            unreadByFriend[target.id] = (unreadByFriend[target.id] || 0) + 1;
          }
        }
        lastSeenDmMsgId[target.id] = latest.id;
      }

      state.messages[target.id] = list;
      saveState(state);
      renderAllSocial();
    };
    dmRef.on("value", dmCb, (err) => handleRtdbError(err, "dmStream"));
    unsubs.push(() => dmRef.off("value", dmCb));

    perFriendUnsubs[fUid] = unsubs;
  }

  function stopSocialGraphListeners() {
    socialGraphUnsub.forEach((fn) => { try { fn(); } catch {} });
    socialGraphUnsub = [];
    Object.keys(perFriendUnsubs).forEach(detachFriendListeners);
  }

  function startSocialGraphListeners() {
    stopSocialGraphListeners();
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid) return;

    const friendsRef = rtdb.ref(`social/friends/${myUid}`);
    const friendsCb = (snap) => {
      const map = snap.val() || {};
      let changed = false;
      for (const [fUid, meta] of Object.entries(map)) {
        if (!fUid || fUid === myUid) continue;
        const fObj = upsertLocalFriend({
          uid: fUid,
          handle: meta?.handle || "@friend"
        });
        attachFriendListeners(fObj);
        changed = true;
      }
      if (changed) renderAllSocial();
    };
    friendsRef.on("value", friendsCb, (err) => handleRtdbError(err, "friendsGraph"));
    socialGraphUnsub.push(() => friendsRef.off("value", friendsCb));

    state.friends.filter((f) => f?.uid).forEach(attachFriendListeners);

    const inboxRef = rtdb.ref(`social/inbox/${myUid}`);
    const inboxCb = (snap) => {
      const n = snap.val();
      const key = snap.key;
      if (key) rtdb.ref(`social/inbox/${myUid}/${key}`).remove().catch(() => {});
      if (!n) return;
      const ageMs = Date.now() - (Number(n.ts) || Date.now());
      if (ageMs > 86400000) return;

      const sender = normHandle(n.fromHandle) || "@friend";
      if (n.type === "friend_add") {
        if (!state.enabled) {
          state.enabled = true;
          saveState(state);
        }
        const fObj = upsertLocalFriend({ uid: n.fromUid, handle: sender });
        attachFriendListeners(fObj);
        renderAllSocial();
        showSocialToast({
          title: "New FREQ Friend!",
          body: `${sender} added you as a friend.`,
          actionLabel: "Chat",
          onAction: () => openFriendChat(fObj.id)
        });
      } else if (n.type === "lobby_invite" && n.lobbyCode) {
        showSocialToast({
          title: `Lobby Invite from ${sender}`,
          body: `Join Listening Lobby ${n.lobbyCode}`,
          actionLabel: "Join Lobby",
          onAction: () => joinLobbyByCode(n.lobbyCode)
        });
      } else if (n.type === "dm") {
        const fObj = n.fromUid ? state.friends.find((x) => x.uid === n.fromUid) : null;
        const activeTab = chatModeOpen ? getActiveChatModeTab() : null;
        const viewingInChatMode = chatModeOpen && activeTab?.type === "dm" && fObj && activeTab.friendId === fObj.id && !document.hidden;
        const viewingInDock = !chatModeOpen && !state.lobbyCollapsed && state.dockTab === "chat" && fObj && state.activeFriendId === fObj.id && !document.hidden;
        const viewingInCard = !chatModeOpen && !!document.getElementById("freq-friends-card") && fObj && state.activeFriendId === fObj.id && !document.hidden;
        if (!viewingInChatMode && !viewingInDock && !viewingInCard) {
          showSocialToast({
            title: `Message from ${sender}`,
            body: String(n.text || "").slice(0, 120),
            actionLabel: "Reply",
            onAction: () => {
              if (fObj) openFriendChat(fObj.id);
            }
          });
        }
      }
    };
    inboxRef.on("child_added", inboxCb, (err) => handleRtdbError(err, "inbox"));
    socialGraphUnsub.push(() => inboxRef.off("child_added", inboxCb));
  }

  function openFriendChat(friendId) {
    if (!friendId) return;
    state.activeFriendId = friendId;
    unreadByFriend[friendId] = 0;
    state.enabled = true;
    ensureTabInList({ id: dmTabId(friendId), type: "dm", friendId }, true);
    if (!chatModeOpen) {
      state.lobbyCollapsed = false;
      state.dockTab = "chat";
      dockPopover = null;
    } else {
      chatModePopover = null;
    }
    saveState(state);
    renderAllSocial();
  }

  // ===== Live Cloud Lobby + Zero-Click Audio Sync + RTDB Hygiene =====
  function disconnectCloudLobby(removeMemberNode = true, destroyHostLobby = false) {
    const rtdb = getRtdb();
    const myUid = getUid();
    const prevCode = activeCloudLobbyCode;
    const wasHost = activeCloudLobbyRole === "host";

    lobbyUnsubs.forEach((fn) => { try { fn(); } catch {} });
    lobbyUnsubs = [];
    activeCloudLobbyCode = "";
    activeCloudLobbyRole = "";
    cloudLobbyMembers = [];
    cloudLobbyNowPlaying = null;
    lastBroadcastSig = "";
    lastBroadcastPos = 0;
    lastBroadcastMs = 0;
    lastSeenLobbyMsgId = "";
    unreadLobbyCount = 0;

    if (rtdb && myUid) {
      publishLobbyPresence(null, null);
    }

    if (rtdb && myUid && prevCode) {
      const lobbyRef = rtdb.ref(`lobbies/${prevCode}`);
      const memberRef = rtdb.ref(`lobbies/${prevCode}/members/${myUid}`);
      lobbyRef.onDisconnect().cancel().catch(() => {});
      memberRef.onDisconnect().cancel().catch(() => {});

      if (destroyHostLobby && wasHost) {
        lobbyRef.remove().catch(() => {});
      } else if (removeMemberNode) {
        memberRef.remove().catch(() => {});
      }
    }
  }

  function broadcastHostNowPlaying(force = false) {
    const rtdb = getRtdb();
    const myUid = getUid();
    if (!rtdb || !myUid || !state.enabled || !state.lobbyCode || state.lobbyRole !== "host") return;
    const code = normCode(state.lobbyCode);
    if (!code) return;

    const live = typeof window.freqGetLivePlayback === "function" ? window.freqGetLivePlayback() : null;
    const mergedMeta = live && live.video_id
      ? live
      : (lastCapturedTrackMeta || null);

    const domText = getNowPlayingText() || "";
    const metaText = formatTrackMeta(mergedMeta);
    const display = domText || metaText || "";

    const vid = mergedMeta?.video_id || "";
    const playing = mergedMeta ? Boolean(mergedMeta.playing) : Boolean(display);
    const posSec = Math.max(0, Math.floor(Number(mergedMeta?.position_sec) || 0));
    const now = Date.now();

    const sig = `${vid}|${playing ? 1 : 0}|${display}`;
    const expectedElapsed = (lastBroadcastMs > 0 && playing) ? ((now - lastBroadcastMs) / 1000) : 0;
    const scrubbed = Math.abs(posSec - (lastBroadcastPos + expectedElapsed)) > 3.5;
    // Gate the 10s timestamp heartbeat on having at least one listener besides the host
    const heartbeatDue = playing && cloudLobbyMembers.length > 1 && (now - lastBroadcastMs) > 10000;

    if (!force && sig === lastBroadcastSig && !scrubbed && !heartbeatDue) return;

    lastBroadcastSig = sig;
    lastBroadcastPos = posSec;
    lastBroadcastMs = now;

    rtdb.ref(`lobbies/${code}/nowPlaying`).set({
      display: display || "Nothing playing yet",
      trackMeta: mergedMeta || null,
      hostUid: myUid,
      hostHandle: normHandle(state.handle) || "@host",
      hostTsMs: now,
      updatedAt: serverTs()
    }).catch((err) => handleRtdbError(err, "broadcastNowPlaying"));
  }

  async function syncGuestToHostAudio(npObj, force = false) {
    if (!npObj) return;
    if (typeof window.freqPlayLobbyTrack === "function" && npObj.trackMeta?.video_id) {
      const ok = await window.freqPlayLobbyTrack(npObj, {
        force,
        skipTaste: Boolean(state.lobbySkipTaste)
      });
      if (ok) return;
    }
    if (!force) return;
    const query = (npObj.display && npObj.display !== "Nothing playing yet")
      ? npObj.display.replace(/\s+\u2014\s+/g, " ")
      : formatTrackMeta(npObj.trackMeta).replace(/\s+\u2014\s+/g, " ");
    if (!query) return;
    const searchInp = document.querySelector('#search-input, input[placeholder*="Search songs"]');
    if (searchInp) {
      searchInp.value = query;
      searchInp.dispatchEvent(new Event("input", { bubbles: true }));
      searchInp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true }));
      searchInp.focus();
    }
  }

  function connectCloudLobby() {
    const rtdb = getRtdb();
    const myUid = getUid();
    const code = normCode(state.lobbyCode);
    if (!state.enabled || !code) {
      disconnectCloudLobby(true, state.lobbyRole === "host");
      return;
    }
    if (!rtdb || !myUid) {
      disconnectCloudLobby(false, false);
      return;
    }
    if (activeCloudLobbyCode === code && lobbyUnsubs.length > 0) {
      const myRole = state.lobbyRole === "host" ? "Host" : "Synced";
      rtdb.ref(`lobbies/${code}/members/${myUid}`).update({
        uid: myUid,
        handle: normHandle(state.handle) || "@you",
        role: myRole,
        updatedAt: serverTs()
      }).catch(() => {});
      publishLobbyPresence(code, state.lobbyRole);
      return;
    }

    // If switching from an old lobby we hosted, cleanly delete the old room stub
    disconnectCloudLobby(true, activeCloudLobbyRole === "host");
    activeCloudLobbyCode = code;
    activeCloudLobbyRole = state.lobbyRole === "host" ? "host" : "guest";

    const myHandle = normHandle(state.handle) || "@you";
    const lobbyRef = rtdb.ref(`lobbies/${code}`);
    const memberRef = rtdb.ref(`lobbies/${code}/members/${myUid}`);

    const connRef = rtdb.ref(".info/connected");
    const connCb = (snap) => {
      if (snap.val() !== true) return;
      if (state.lobbyRole === "host") {
        // Ensure abrupt crash / Alt+F4 removes the entire host lobby node so ghost rooms never linger
        lobbyRef.onDisconnect().remove();
      } else {
        memberRef.onDisconnect().remove();
      }
      memberRef.set({
        uid: myUid,
        handle: normHandle(state.handle) || "@you",
        role: state.lobbyRole === "host" ? "Host" : "Synced",
        updatedAt: serverTs()
      }).catch((err) => handleRtdbError(err, "lobbyMemberJoin"));
      publishLobbyPresence(code, state.lobbyRole);
    };
    connRef.on("value", connCb);
    lobbyUnsubs.push(() => connRef.off("value", connCb));

    if (state.lobbyRole === "host") {
      rtdb.ref(`lobbies/${code}/meta`).update({
        code,
        hostUid: myUid,
        hostHandle: myHandle,
        updatedAt: serverTs()
      }).catch((err) => handleRtdbError(err, "lobbyMeta"));
      broadcastHostNowPlaying(true);
    }
    publishLobbyPresence(code, state.lobbyRole);

    const membersRef = rtdb.ref(`lobbies/${code}/members`);
    const membersCb = (snap) => {
      const raw = snap.val() || {};
      cloudLobbyMembers = Object.values(raw)
        .filter((m) => m && m.uid)
        .sort((a, b) => (a.role === "Host" ? -1 : b.role === "Host" ? 1 : 0));
      renderAllSocial();
    };
    membersRef.on("value", membersCb, (err) => handleRtdbError(err, "lobbyMembers"));
    lobbyUnsubs.push(() => membersRef.off("value", membersCb));

    const msgRef = rtdb.ref(`lobbies/${code}/messages`).limitToLast(100);
    const msgCb = (snap) => {
      const raw = snap.val() || {};
      const list = Object.entries(raw)
        .map(([k, m]) => ({
          id: k,
          from: m.senderUid === myUid ? "me" : "them",
          sender: m.senderHandle || "@listener",
          kind: m.kind || "text",
          text: m.text || "",
          trackMeta: m.trackMeta || null,
          lobbyCode: m.lobbyCode || extractLobbyCode(m.text),
          ts: Number(m.ts) || 0
        }))
        .sort((a, b) => a.ts - b.ts);

      const latest = list[list.length - 1];
      if (latest && latest.id !== lastSeenLobbyMsgId) {
        if (lastSeenLobbyMsgId && latest.from === "them") {
          const activeTab = chatModeOpen ? getActiveChatModeTab() : null;
          const viewingInChatMode = chatModeOpen && activeTab?.type === "lobby" && normCode(activeTab.code) === code;
          const viewingInDock = !chatModeOpen && !state.lobbyCollapsed && state.dockTab === "lobby";
          if (!viewingInChatMode && !viewingInDock) unreadLobbyCount += 1;
        }
        lastSeenLobbyMsgId = latest.id;
      }

      state.lobbyMessages = list;
      lobbyCacheByCode.set(code, { messages: list.slice(-80), nowPlaying: cloudLobbyNowPlaying });
      saveState(state);
      renderAllSocial();
    };
    msgRef.on("value", msgCb, (err) => handleRtdbError(err, "lobbyMessages"));
    lobbyUnsubs.push(() => msgRef.off("value", msgCb));

    const npRef = rtdb.ref(`lobbies/${code}/nowPlaying`);
    const npCb = (snap) => {
      cloudLobbyNowPlaying = snap.val() || null;
      lobbyCacheByCode.set(code, { messages: (state.lobbyMessages || []).slice(-80), nowPlaying: cloudLobbyNowPlaying });
      renderAllSocial();
      if (state.lobbyRole !== "host" && state.lobbyAutoSync !== false && cloudLobbyNowPlaying) {
        syncGuestToHostAudio(cloudLobbyNowPlaying, false);
      }
    };
    npRef.on("value", npCb, (err) => handleRtdbError(err, "lobbyNowPlaying"));
    lobbyUnsubs.push(() => npRef.off("value", npCb));
  }

  function joinLobbyByCode(rawCode) {
    const code = normCode(rawCode);
    if (!code) return;
    if (activeCloudLobbyCode && activeCloudLobbyRole === "host" && activeCloudLobbyCode !== code) {
      disconnectCloudLobby(true, true);
    }
    if (state.lobbyCode && normCode(state.lobbyCode) !== code && Array.isArray(state.lobbyMessages)) {
      lobbyCacheByCode.set(normCode(state.lobbyCode), {
        messages: state.lobbyMessages.slice(-80),
        nowPlaying: cloudLobbyNowPlaying
      });
    }
    state.enabled = true;
    state.lobbyCode = code;
    state.lobbyRole = "guest";
    if (!chatModeOpen) {
      state.lobbyCollapsed = false;
      state.dockTab = "lobby";
    }
    const cached = lobbyCacheByCode.get(code);
    state.lobbyMessages = cached?.messages ? cached.messages.slice() : [];
    ensureTabInList({ id: lobbyTabId(code), type: "lobby", code, role: "guest" }, true);
    dockPopover = null;
    chatModePopover = null;
    saveState(state);
    window.FreqAchievements?.bump?.("lobbiesJoined");
    connectCloudLobby();
    chatWaveEngine.triggerTuningPulse(1.0);
    renderAllSocial();
  }

  function hostNewLobby() {
    if (activeCloudLobbyCode && activeCloudLobbyRole === "host") {
      // Remove previous hosted tab when rotating code
      const oldId = lobbyTabId(activeCloudLobbyCode);
      state.chatModeTabs = (state.chatModeTabs || []).filter((t) => t.id !== oldId);
      disconnectCloudLobby(true, true);
    }
    const code = genCode();
    state.enabled = true;
    state.lobbyCode = code;
    state.lobbyRole = "host";
    if (!chatModeOpen) {
      state.lobbyCollapsed = false;
      state.dockTab = "lobby";
    }
    state.lobbyMessages = [];
    ensureTabInList({ id: lobbyTabId(code), type: "lobby", code, role: "host" }, true);
    dockPopover = null;
    chatModePopover = null;
    saveState(state);
    window.FreqAchievements?.bump?.("lobbiesHosted");
    connectCloudLobby();
    chatWaveEngine.triggerTuningPulse(1.0);
    renderAllSocial();
  }

  function leaveCurrentLobby() {
    const prevCode = normCode(state.lobbyCode);
    const wasHost = state.lobbyRole === "host" || activeCloudLobbyRole === "host";
    disconnectCloudLobby(true, wasHost);
    state.lobbyCode = "";
    state.lobbyMessages = [];
    if (prevCode) {
      const pid = lobbyTabId(prevCode);
      state.chatModeTabs = (state.chatModeTabs || []).filter((t) => t.id !== pid);
      if (state.chatModeActiveTabId === pid) {
        state.chatModeActiveTabId = state.chatModeTabs[0]?.id || "";
      }
    }
    if (state.dockTab === "lobby") state.dockTab = "friends";
    saveState(state);
    renderAllSocial();
  }

  function hookFreqCloudPlayback() {
    const fc = getCloud();
    if (!fc || fc.__friendsPlaybackHooked) return;
    fc.__friendsPlaybackHooked = true;
    if (typeof fc.updateNowPlayingPresence === "function") {
      const orig = fc.updateNowPlayingPresence.bind(fc);
      fc.updateNowPlayingPresence = (trackMeta) => {
        if (trackMeta && typeof trackMeta === "object") lastCapturedTrackMeta = { ...(lastCapturedTrackMeta || {}), ...trackMeta };
        else if (typeof trackMeta === "string") lastCapturedTrackMeta = { display: trackMeta };
        else if (!trackMeta) lastCapturedTrackMeta = null;
        const r = orig(trackMeta);
        broadcastHostNowPlaying(true);
        return r;
      };
    }
    if (typeof fc.syncHandoff === "function") {
      const origHo = fc.syncHandoff.bind(fc);
      fc.syncHandoff = (handoff, immediate) => {
        if (handoff && typeof handoff === "object") {
          lastCapturedTrackMeta = { ...(lastCapturedTrackMeta || {}), ...handoff };
          broadcastHostNowPlaying(true);
        }
        return origHo(handoff, immediate);
      };
    }
  }

  function closeHandleMenu() {
    document.getElementById("fr-handle-menu")?.remove();
  }

  function openHandleMenu(e, handle) {
    e.preventDefault();
    closeHandleMenu();
    const norm = String(handle || "").trim();
    if (!norm) return;
    const canAdd = !isAlreadyFriend(norm);

    const menu = document.createElement("div");
    menu.id = "fr-handle-menu";
    menu.className = "fr-context-menu";
    menu.style.left = Math.min(e.clientX, window.innerWidth - 190) + "px";
    menu.style.top = Math.min(e.clientY, window.innerHeight - 130) + "px";
    menu.innerHTML = `
      <div class="fr-ctx-head">${esc(norm)}</div>
      ${canAdd ? `<button type="button" class="fr-ctx-item" data-act="add">+ Add Friend</button>` : `<div class="fr-ctx-muted">Already in Friends / You</div>`}
      <button type="button" class="fr-ctx-item" data-act="copy">Copy @handle</button>
    `;
    document.body.appendChild(menu);

    menu.querySelector('[data-act="add"]')?.addEventListener("click", () => {
      addFriendByHandle(norm);
      closeHandleMenu();
    });
    menu.querySelector('[data-act="copy"]')?.addEventListener("click", () => {
      navigator.clipboard?.writeText(norm).catch(() => {});
      closeHandleMenu();
    });
    setTimeout(() => {
      document.addEventListener("click", closeHandleMenu, { once: true });
      document.addEventListener("contextmenu", closeHandleMenu, { once: true });
    }, 0);
  }

  function isLauncherVisible() {
    const el = document.getElementById("launcher-screen");
    if (!el || el.classList.contains("hidden")) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0";
  }

  // ===== Chat Mode Sine-Wave & Direct-Window RF Frequency-Tuning Canvas Engine =====
  const chatWaveEngine = (() => {
    const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const probeCanvas = document.createElement("canvas");
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });

    const DRIFT_MIN_MS = 60000; // 1 minute
    const DRIFT_MAX_MS = 90000; // 1.5 minutes

    let canvas = null;      // Background ambient RF sine wave (behind window)
    let ctx = null;
    let tuneCanvas = null;  // Foreground RF tuning layer (over & around #fr-cm-window)
    let tuneCtx = null;
    let targetWin = null;   // #fr-cm-window DOM element receiving direct RF distortion
    let rafId = null;
    let palette = null;
    let motes = [];
    let washes = [];
    let grains = [];
    let width = 0;
    let height = 0;
    let dpr = 1;
    let startTime = performance.now();

    // Direct-window RF tuning / periodic drift-readjustment state
    let pulseActive = false;
    let pulseMode = "lock-in"; // "lock-in" (open / lobby switch) | "drift" (periodic 60-90s readjustment)
    let pulsePolarity = 1;
    let pulseStartMs = 0;
    let pulseDurationMs = 1620;
    let pulseIntensity = 1.0;
    let nextAutoDriftMs = 0;

    function nextDriftIntervalMs() {
      return DRIFT_MIN_MS + Math.random() * (DRIFT_MAX_MS - DRIFT_MIN_MS);
    }

    function parseColor(str, fallback = { r: 56, g: 189, b: 248 }) {
      if (!str || !probeCtx) return fallback;
      try {
        probeCtx.clearRect(0, 0, 1, 1);
        probeCtx.fillStyle = "#000000";
        probeCtx.fillStyle = str.trim();
        probeCtx.fillRect(0, 0, 1, 1);
        const d = probeCtx.getImageData(0, 0, 1, 1).data;
        return { r: d[0], g: d[1], b: d[2] };
      } catch {
        return fallback;
      }
    }

    function luminance(c) {
      return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255;
    }

    function mix(a, b, t) {
      return {
        r: Math.round(a.r + (b.r - a.r) * t),
        g: Math.round(a.g + (b.g - a.g) * t),
        b: Math.round(a.b + (b.b - a.b) * t)
      };
    }

    function rgba(c, a) {
      return `rgba(${c.r}, ${c.g}, ${c.b}, ${a})`;
    }

    function smoothstep(e0, e1, x) {
      const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
      return t * t * (3 - 2 * t);
    }

    function roundedRectPath(c, x, y, w, h, r) {
      const rad = Math.min(r, w * 0.5, h * 0.5);
      c.beginPath();
      c.moveTo(x + rad, y);
      c.arcTo(x + w, y, x + w, y + h, rad);
      c.arcTo(x + w, y + h, x, y + h, rad);
      c.arcTo(x, y + h, x, y, rad);
      c.arcTo(x, y, x + w, y, rad);
      c.closePath();
    }

    function clearWindowTuningStyles(el) {
      const node = el || targetWin || document.getElementById("fr-cm-window");
      if (!node) return;
      node.style.opacity = "";
      node.style.transform = "";
      node.style.filter = "";
      node.style.transition = "";
    }

    function computePalette() {
      const bodyCs = getComputedStyle(document.body);
      const bg = parseColor(bodyCs.getPropertyValue("--bg"), { r: 9, g: 10, b: 13 });
      const accent = parseColor(bodyCs.getPropertyValue("--accent"), { r: 56, g: 189, b: 248 });
      const green = parseColor(bodyCs.getPropertyValue("--green"), { r: 74, g: 222, b: 128 });
      const isLight = luminance(bg) > 0.52;

      if (isLight) {
        const ink = { r: 18, g: 24, b: 36 };
        return {
          isLight: true,
          primary: mix(ink, accent, 0.52),
          secondary: mix(accent, green, 0.45),
          ink,
          chromaLeft: { r: 14, g: 148, b: 214 },
          chromaRight: { r: 225, g: 45, b: 92 },
          glow: rgba(accent, 0.25),
          mainAlpha: 0.72,
          ribbonBaseAlpha: 0.24,
          moteAlphaScale: 0.42
        };
      }

      const themeName = (document.body.dataset.theme || "").toLowerCase();
      const isBlueish = themeName === "ambient" || themeName === "napster" || themeName === "";
      const primary = isBlueish ? { r: 96, g: 210, b: 255 } : mix(accent, { r: 225, g: 246, b: 255 }, 0.22);
      const secondary = isBlueish ? { r: 64, g: 224, b: 196 } : mix(green, accent, 0.45);
      return {
        isLight: false,
        primary,
        secondary,
        ink: { r: 240, g: 248, b: 255 },
        chromaLeft: { r: 72, g: 220, b: 255 },
        chromaRight: { r: 255, g: 92, b: 138 },
        glow: rgba(primary, 0.54),
        mainAlpha: 0.86,
        ribbonBaseAlpha: 0.30,
        moteAlphaScale: 0.72
      };
    }

    function initParticles() {
      motes = [];
      for (let i = 0; i < 32; i++) {
        const edgeSide = Math.random();
        const xFrac = edgeSide < 0.45
          ? 0.02 + Math.random() * 0.20
          : edgeSide < 0.90
            ? 0.78 + Math.random() * 0.20
            : 0.22 + Math.random() * 0.56;
        motes.push({
          xFrac,
          yOffset: (Math.random() - 0.5) * 320,
          r: 1.4 + Math.random() * 3.0,
          vx: (Math.random() - 0.5) * 0.00016,
          vy: -0.07 - Math.random() * 0.17,
          phase: Math.random() * Math.PI * 2,
          pulseSpeed: 0.65 + Math.random() * 1.0,
          useSecondary: Math.random() > 0.5
        });
      }

      // Soft feathered horizontal RF wash waves (same structure as Launcher Hub)
      washes = [];
      for (let i = 0; i < 9; i++) {
        washes.push({
          yFrac: (i + 0.5) / 9,
          h: 26 + Math.random() * 48,
          speed: (Math.random() > 0.5 ? 1 : -1) * (0.24 + Math.random() * 0.48),
          phase: Math.random() * Math.PI * 2,
          amp: 0.7 + Math.random() * 0.85,
          useAlt: i % 2 === 1
        });
      }

      // Whisper-soft analog reception static shimmer streaks (zero boxy pixels)
      grains = [];
      for (let i = 0; i < 88; i++) {
        grains.push({
          xFrac: Math.random(),
          yFrac: Math.random(),
          len: 10 + Math.random() * 38,
          phase: Math.random() * Math.PI * 2,
          rate: 10 + Math.random() * 20,
          useAlt: i % 3 === 0
        });
      }
    }

    function resize() {
      const w = window.innerWidth || 1280;
      const h = window.innerHeight || 800;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = w;
      height = h;
      if (canvas && ctx) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (tuneCanvas && tuneCtx) {
        tuneCanvas.width = Math.round(w * dpr);
        tuneCanvas.height = Math.round(h * dpr);
        tuneCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        tuneCtx.imageSmoothingEnabled = true;
      }
    }

    // Two-beat PLL lock-in curve (initial open / lobby switch)
    // AND organic 3-beat "drift out of sync -> hunt & overshoot -> re-lock" curve (60-90s periodic readjustment)
    function computeTuningState(now) {
      if (reducedMotion) return { active: false, detune: 0, absDetune: 0, progress: 1, mode: "lock-in" };

      if (!pulseActive && nextAutoDriftMs > 0 && now >= nextAutoDriftMs) {
        triggerTuningPulse(0.84, "drift");
      }
      if (!pulseActive) {
        return { active: false, detune: 0, absDetune: 0, progress: 1, mode: pulseMode };
      }

      const elapsed = now - pulseStartMs;
      const p = Math.min(1, elapsed / pulseDurationMs);
      if (p >= 1) {
        pulseActive = false;
        clearWindowTuningStyles();
        if (tuneCtx) tuneCtx.clearRect(0, 0, width, height);
        nextAutoDriftMs = now + nextDriftIntervalMs();
        return { active: false, detune: 0, absDetune: 0, progress: 1, mode: pulseMode };
      }

      let detune = 0;
      if (pulseMode === "drift") {
        // Starts crisp (0) -> drifts off-frequency -> receiver catches carrier, overshoots opposite side -> locks dead-center
        if (p < 0.84) {
          const slipIn = smoothstep(0.0, 0.22, p);
          const u = Math.max(0, (p - 0.14) / 0.70);
          const env = slipIn * Math.pow(1 - u, 1.28);
          const hunt = Math.cos(u * Math.PI * 1.52) * 0.82 + (1 - u) * 0.18;
          detune = env * hunt * pulseIntensity * pulsePolarity;
        }
      } else {
        // Exact Launcher Hub two-beat PLL signal-lock reveal
        if (p < 0.84) {
          const u = p / 0.84;
          const env = Math.pow(1 - u, 1.32);
          const hunt = Math.cos(u * Math.PI * 1.48) * 0.78 + (1 - u) * 0.22;
          detune = env * hunt * pulseIntensity * pulsePolarity;
        }
      }
      return { active: true, detune, absDetune: Math.abs(detune), progress: p, mode: pulseMode };
    }

    function waveY(u, t, strandIdx, maxAmp, det) {
      const edgeFade = Math.pow(Math.sin(Math.PI * u), 1.32);
      const leftLobe = Math.exp(-Math.pow((u - 0.12) / 0.13, 2));
      const rightLobe = Math.exp(-Math.pow((u - 0.88) / 0.13, 2));
      const centerBridge = 0.34 * Math.exp(-Math.pow((u - 0.5) / 0.26, 2));
      const env = edgeFade * (0.24 + 0.96 * (leftLobe + rightLobe) + centerBridge);

      const f1 = 6.2 + Math.sin(t * 0.24) * 0.85 + det * 4.8;
      const f2 = 10.6 + Math.cos(t * 0.19) * 1.05 + det * 7.2;
      const f3 = 3.1 + Math.sin(t * 0.15) * 0.35 + det * 2.1;

      const phaseShift = strandIdx * (0.26 + det * 0.38);
      const ampScale = Math.max(0.28, 1 - strandIdx * 0.15) * (1 + det * 0.42);
      const speedBoost = det * 3.8;

      const beatJitter = det > 0.005
        ? Math.sin(u * 26 * Math.PI + t * 17 + strandIdx * 1.3) * 0.25 * det
        : 0;

      const signal =
        Math.sin(u * f1 * Math.PI * 2 - t * (1.05 + speedBoost) + phaseShift) * 0.56 +
        Math.sin(u * f2 * Math.PI * 2 + t * (0.68 + speedBoost * 0.8) - phaseShift * 0.7) * 0.30 +
        Math.sin(u * f3 * Math.PI * 2 - t * 0.42 + phaseShift * 0.4) * 0.14 +
        beatJitter;

      return height * 0.5 + signal * env * maxAmp * ampScale;
    }

    // Apply Launcher Hub RF frequency-tuning distortion & foreground glass/tuner/halo overlay directly to #fr-cm-window
    function drawWindowTuningPass(now, tuning) {
      const winEl = targetWin && targetWin.isConnected ? targetWin : document.getElementById("fr-cm-window");
      targetWin = winEl;

      if (!tuneCtx || !tuneCanvas) return;
      tuneCtx.clearRect(0, 0, width, height);

      if (!tuning.active || !winEl || !palette) {
        if (winEl && winEl.style.filter) clearWindowTuningStyles(winEl);
        return;
      }

      const progress = tuning.progress;
      const detune = tuning.detune;
      const absDetune = tuning.absDetune;
      const lockStrength = 1 - Math.min(1, absDetune * 1.3);
      const tSec = (now - pulseStartMs) * 0.001;
      const isDrift = tuning.mode === "drift";

      // 1. Drive #fr-cm-window DOM directly through RF tuning distortion -> crystal-clear lock
      if (progress < 0.85 && absDetune > 0.003) {
        const baseVis = isDrift ? 1.0 : smoothstep(0.0, 0.20, progress);
        const receptionFlutter = 1 - absDetune * (isDrift ? (0.12 + 0.07 * Math.sin(tSec * 36)) : (0.18 + 0.10 * Math.sin(tSec * 38)));
        const cardAlpha = Math.max(isDrift ? 0.62 : 0.28, Math.min(1, (isDrift ? 1.0 : (0.40 + 0.60 * baseVis)) * receptionFlutter));

        const blurScale = isDrift ? 8.2 : 12.5;
        const blurPx = Math.pow(absDetune, 0.94) * blurScale;
        const contrast = 1 + absDetune * (isDrift ? 0.24 : 0.32);
        const saturate = Math.max(0.42, 1 - absDetune * (isDrift ? 0.48 : 0.58));
        const brightness = 1 + absDetune * (palette.isLight ? 0.04 : 0.16) * (0.55 + 0.45 * Math.sin(tSec * 29));

        const shiftScale = isDrift ? 0.72 : 1.0;
        const tx = (detune * 20 + Math.sin(tSec * 44) * absDetune * 5.5) * shiftScale;
        const ty = (Math.sin(tSec * 23) * absDetune * 4.4 + detune * 3.8) * shiftScale;
        const skewX = (detune * 2.6 + Math.sin(tSec * 31) * absDetune * 0.85) * shiftScale;
        const sx = 1 - absDetune * 0.026 * shiftScale;
        const sy = 1 + absDetune * 0.022 * shiftScale;

        winEl.style.transition = "none";
        winEl.style.opacity = cardAlpha.toFixed(3);
        winEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) skewX(${skewX.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        winEl.style.filter = `blur(${blurPx.toFixed(2)}px) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) brightness(${brightness.toFixed(3)})`;
      } else {
        clearWindowTuningStyles(winEl);
      }

      // Compute clean un-skewed window rect centered in viewport (using offsetWidth/Height so jitter doesn't throw off outline geometry)
      const rect = winEl.getBoundingClientRect();
      const cardW = winEl.offsetWidth || rect.width || Math.min(1120, width - 56);
      const cardH = winEl.offsetHeight || rect.height || Math.min(710, height - 104);
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const cardX = cx - cardW * 0.5;
      const cardY = cy - cardH * 0.5;
      const cardRadius = 16;

      const overlayAlpha = 1 - smoothstep(0.76, 1.0, progress);
      if (overlayAlpha <= 0.005) return;

      // 2. Clipped inside #fr-cm-window's rounded silhouette: feathered RF wash waves & analog static shimmer
      if (absDetune > 0.014) {
        tuneCtx.save();
        roundedRectPath(tuneCtx, cardX, cardY, cardW, cardH, cardRadius);
        tuneCtx.clip();

        const chromaShift = detune * 22 + Math.sin(tSec * 34) * absDetune * 5.5;
        for (let i = 0; i < washes.length; i++) {
          const w = washes[i];
          const driftY = ((w.yFrac + tSec * w.speed * 0.24) % 1 + 1) % 1;
          const wy = cardY + driftY * cardH;
          const wh = w.h * (0.7 + absDetune * 0.85);
          const bandAlpha = Math.pow(absDetune, 1.05) * (palette.isLight ? 0.13 : 0.19) * overlayAlpha * w.amp;
          if (bandAlpha <= 0.004) continue;

          const col = w.useAlt ? palette.chromaRight : palette.chromaLeft;
          const vGrad = tuneCtx.createLinearGradient(0, wy - wh * 0.5, 0, wy + wh * 0.5);
          vGrad.addColorStop(0.0, rgba(col, 0));
          vGrad.addColorStop(0.5, rgba(col, bandAlpha));
          vGrad.addColorStop(1.0, rgba(col, 0));
          tuneCtx.fillStyle = vGrad;
          tuneCtx.fillRect(cardX, wy - wh * 0.5, cardW, wh);
        }

        const grainAlpha = Math.pow(absDetune, 1.32) * (palette.isLight ? 0.22 : 0.32) * overlayAlpha;
        if (grainAlpha > 0.008) {
          for (let i = 0; i < grains.length; i++) {
            const g = grains[i];
            const pulse = 0.5 + 0.5 * Math.sin(tSec * g.rate + g.phase);
            if (pulse < 0.38) continue;
            const gx = cardX + (((g.xFrac + tSec * 0.42 * (i % 2 === 0 ? 1 : -1)) % 1 + 1) % 1) * (cardW - g.len);
            const gy = cardY + (((g.yFrac + Math.sin(tSec * 5 + g.phase) * 0.05) % 1 + 1) % 1) * cardH;
            const gl = g.len * (0.55 + absDetune * 0.85);
            const col = g.useAlt ? palette.chromaRight : (i % 2 === 0 ? palette.ink : palette.chromaLeft);
            const hGrad = tuneCtx.createLinearGradient(gx, gy, gx + gl, gy);
            hGrad.addColorStop(0, rgba(col, 0));
            hGrad.addColorStop(0.5, rgba(col, grainAlpha * pulse));
            hGrad.addColorStop(1, rgba(col, 0));
            tuneCtx.fillStyle = hGrad;
            tuneCtx.fillRect(gx, gy, gl, 1.4);
          }
        }
        tuneCtx.restore();

        // Chromatic cyan/magenta ghost outlines sliding into alignment around #fr-cm-window
        const edgeAlpha = Math.pow(absDetune, 0.95) * (palette.isLight ? 0.34 : 0.54) * overlayAlpha;
        if (edgeAlpha > 0.008) {
          tuneCtx.save();
          tuneCtx.lineWidth = 2.0;
          tuneCtx.shadowBlur = palette.isLight ? 4 : 12;

          tuneCtx.strokeStyle = rgba(palette.chromaLeft, edgeAlpha);
          tuneCtx.shadowColor = rgba(palette.chromaLeft, edgeAlpha * 0.72);
          roundedRectPath(tuneCtx, cardX - chromaShift * 0.55, cardY, cardW, cardH, cardRadius);
          tuneCtx.stroke();

          tuneCtx.strokeStyle = rgba(palette.chromaRight, edgeAlpha * 0.88);
          tuneCtx.shadowColor = rgba(palette.chromaRight, edgeAlpha * 0.65);
          roundedRectPath(tuneCtx, cardX + chromaShift * 0.55, cardY, cardW, cardH, cardRadius);
          tuneCtx.stroke();
          tuneCtx.restore();
        }
      }

      // 3. Minimalist Soft-Edged Frequency Tuner Scale cleanly beneath #fr-cm-window
      const dialEnv = smoothstep(0.04, 0.16, progress) * (1 - smoothstep(0.78, 0.96, progress));
      if (dialEnv > 0.01) {
        const dialW = Math.min(320, cardW * 0.44);
        const dialY = Math.min(height - 20, cardY + cardH + 22);
        tuneCtx.save();
        const tickStep = 10;
        const dialShiftPx = detune * 160;
        const halfW = dialW * 0.5;
        const tickCount = Math.ceil(dialW / tickStep) + 18;
        const baseIndex = Math.floor(-dialShiftPx / tickStep) - Math.ceil(tickCount / 2);

        for (let k = 0; k < tickCount; k++) {
          const idx = baseIndex + k;
          const x = cx + idx * tickStep + dialShiftPx;
          const distRatio = Math.abs(x - cx) / halfW;
          if (distRatio >= 1) continue;
          const edgeFade = Math.pow(1 - distRatio * distRatio, 1.6);
          const isMajor = idx % 5 === 0;
          const isZero = idx === 0;
          const tickH = isZero ? 12 : isMajor ? 7 : 4;
          const col = isZero ? (lockStrength > 0.90 ? palette.secondary : palette.primary) : palette.ink;
          const a = (isZero ? 0.95 : isMajor ? 0.48 : 0.25) * edgeFade * dialEnv * overlayAlpha;
          tuneCtx.fillStyle = rgba(col, a);
          tuneCtx.fillRect(Math.round(x) - (isZero ? 1 : 0.5), dialY - tickH * 0.5, isZero ? 2 : 1, tickH);
        }

        const lockedGlow = smoothstep(0.74, 0.86, progress);
        tuneCtx.shadowColor = rgba(palette.secondary, lockedGlow * 0.85 * dialEnv);
        tuneCtx.shadowBlur = lockedGlow * 10;
        tuneCtx.fillStyle = rgba(lockedGlow > 0.5 ? palette.secondary : palette.primary, (0.68 + 0.32 * lockedGlow) * dialEnv * overlayAlpha);
        tuneCtx.fillRect(cx - 1, dialY - 10, 2, 20);
        tuneCtx.restore();
      }

      // 4. Signal-Lock Resonance Halo breathing gently around #fr-cm-window as frequency locks dead-center
      if (progress >= 0.74 && progress <= 0.995) {
        const lockT = (progress - 0.74) / 0.255;
        const easeLock = 1 - Math.pow(1 - lockT, 3);
        const expand = easeLock * 14;
        const ringAlpha = Math.sin(lockT * Math.PI) * (palette.isLight ? 0.34 : 0.52);
        if (ringAlpha > 0.008) {
          tuneCtx.save();
          tuneCtx.lineWidth = 2.0 * (1 - lockT * 0.45);
          tuneCtx.strokeStyle = rgba(palette.primary, ringAlpha);
          tuneCtx.shadowColor = rgba(palette.secondary, ringAlpha * 0.85);
          tuneCtx.shadowBlur = palette.isLight ? 6 : 16;
          roundedRectPath(
            tuneCtx,
            cardX - expand,
            cardY - expand,
            cardW + expand * 2,
            cardH + expand * 2,
            cardRadius + expand * 0.65
          );
          tuneCtx.stroke();
          tuneCtx.restore();
        }
      }
    }

    function drawFrame(now) {
      if (!ctx || !palette || width === 0 || height === 0) return;
      const t = (now - startTime) * 0.001;
      const tuning = computeTuningState(now);
      const det = tuning.absDetune;
      const signedDet = tuning.detune;

      ctx.clearRect(0, 0, width, height);

      const maxAmp = Math.min(height * 0.17, 134);
      const step = Math.max(4, Math.floor(width / 220));

      const makeGrad = (alpha) => {
        const g = ctx.createLinearGradient(0, 0, width, 0);
        g.addColorStop(0.0, rgba(palette.primary, alpha * 0.35));
        g.addColorStop(0.20, rgba(palette.primary, alpha));
        g.addColorStop(0.50, rgba(palette.secondary, alpha * 0.90));
        g.addColorStop(0.80, rgba(palette.primary, alpha));
        g.addColorStop(1.0, rgba(palette.secondary, alpha * 0.35));
        return g;
      };

      // 1. Ambient background echo ribbons
      const ribbonCount = 5;
      for (let s = ribbonCount; s >= 1; s--) {
        const alpha = palette.ribbonBaseAlpha * (1 - (s - 1) / (ribbonCount + 0.6));
        ctx.beginPath();
        for (let x = 0; x <= width; x += step) {
          const y = waveY(x / width, t, s, maxAmp, det);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = makeGrad(alpha);
        ctx.lineWidth = Math.max(0.8, 1.35 - s * 0.12);
        ctx.shadowBlur = 0;
        ctx.stroke();
      }

      // 2. Chromatic ghost wave synced with direct-window detune
      if (det > 0.022) {
        const yShift = signedDet * 14;
        ctx.save();
        ctx.beginPath();
        for (let x = 0; x <= width; x += step) {
          const y = waveY(x / width, t + 0.14 * signedDet, 1.2, maxAmp, det) + yShift;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgba(palette.chromaRight, Math.min(0.45, det * 0.50));
        ctx.lineWidth = 1.7;
        ctx.shadowColor = rgba(palette.chromaRight, det * 0.35);
        ctx.shadowBlur = palette.isLight ? 4 : 10;
        ctx.stroke();
        ctx.restore();
      }

      // 3. Primary luminous signature sine wave
      ctx.save();
      ctx.beginPath();
      for (let x = 0; x <= width; x += step) {
        const y = waveY(x / width, t, 0, maxAmp, det);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = makeGrad(palette.mainAlpha);
      ctx.lineWidth = palette.isLight ? 2.1 : 2.5;
      ctx.shadowColor = palette.glow;
      ctx.shadowBlur = palette.isLight ? 7 : 15;
      ctx.stroke();
      ctx.restore();

      // 4. Soft bokeh motes flanking the floating Chat Mode window
      for (const m of motes) {
        if (!reducedMotion) {
          m.xFrac += m.vx;
          m.yOffset += m.vy;
          if (m.yOffset < -210) m.yOffset = 210;
          if (m.xFrac < 0.01) m.xFrac = 0.99;
          if (m.xFrac > 0.99) m.xFrac = 0.01;
        }
        const x = m.xFrac * width;
        const y = height * 0.5 + m.yOffset + Math.sin(t * 0.7 + m.phase) * 9;
        const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * m.pulseSpeed + m.phase));
        const a = pulse * palette.moteAlphaScale;
        const c = m.useSecondary ? palette.secondary : palette.primary;

        const rad = ctx.createRadialGradient(x, y, 0, x, y, m.r * 2.4);
        rad.addColorStop(0, rgba(c, Math.min(1, a)));
        rad.addColorStop(0.45, rgba(c, a * 0.42));
        rad.addColorStop(1, rgba(c, 0));

        ctx.beginPath();
        ctx.fillStyle = rad;
        ctx.arc(x, y, m.r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // 5. Direct Chat Mode window RF distortion, wash bands, chromatic outlines, tuner dial & lock halo
      drawWindowTuningPass(now, tuning);
    }

    function loop(now) {
      if (!chatModeOpen || document.hidden || !canvas) {
        rafId = null;
        return;
      }
      drawFrame(now);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(loop);
      } else {
        rafId = null;
      }
    }

    function attach(waveCanvasEl, tuneCanvasEl, winEl) {
      canvas = waveCanvasEl;
      tuneCanvas = tuneCanvasEl || null;
      targetWin = winEl || null;
      if (!canvas) return;
      ctx = canvas.getContext("2d");
      tuneCtx = tuneCanvas ? tuneCanvas.getContext("2d") : null;
      if (!motes.length) initParticles();
      resize();
      palette = computePalette();
      startTime = performance.now();
      triggerTuningPulse(1.0, "lock-in");
      if (!rafId) {
        if (reducedMotion) drawFrame(performance.now());
        else rafId = requestAnimationFrame(loop);
      }
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      clearWindowTuningStyles();
      if (tuneCtx) tuneCtx.clearRect(0, 0, width, height);
      canvas = null;
      ctx = null;
      tuneCanvas = null;
      tuneCtx = null;
      targetWin = null;
      pulseActive = false;
      nextAutoDriftMs = 0;
    }

    function triggerTuningPulse(intensity = 0.95, mode = "lock-in") {
      if (reducedMotion) return;
      pulseActive = true;
      pulseMode = mode === "drift" ? "drift" : "lock-in";
      pulsePolarity = mode === "drift" ? (Math.random() > 0.5 ? 1 : -1) : 1;
      pulseStartMs = performance.now();
      pulseDurationMs = pulseMode === "drift" ? 1850 : 1620;
      pulseIntensity = Math.max(0.45, Math.min(1.15, intensity));
      nextAutoDriftMs = pulseStartMs + nextDriftIntervalMs();
    }

    function refreshPalette() {
      palette = computePalette();
      if (chatModeOpen && reducedMotion && canvas) drawFrame(performance.now());
    }

    window.addEventListener("resize", () => {
      if (chatModeOpen && canvas) {
        resize();
        if (reducedMotion) drawFrame(performance.now());
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (!chatModeOpen || !canvas) return;
      if (document.hidden) {
        clearWindowTuningStyles();
      } else if (!rafId && !reducedMotion) {
        rafId = requestAnimationFrame(loop);
      }
    });

    return { attach, stop, triggerTuningPulse, refreshPalette };
  })();

  // ===== Shared Rich Message Renderer (Track Card + Lobby Invite Card + Text) =====
  function renderRichMessageBubble(m, isDock = true) {
    const isMe = m.from === "me";
    const cls = isDock ? `fr-dock-msg ${isMe ? "me" : ""}` : `fr-msg ${isMe ? "me" : "them"}`;
    const senderHtml = (isDock && m.sender)
      ? `<div class="fr-dock-msg-meta"><strong class="fr-handle-target" data-fr-handle="${esc(m.sender)}" title="Right-click for options">${esc(m.sender)}</strong></div>`
      : "";

    if (m.kind === "track") {
      const meta = parseTrackCardFromMessage(m);
      const regId = registerTrackMeta(meta);
      const art = safeImgUrl(meta.thumbnail);
      return `
        <div class="${cls} is-rich-card">
          ${senderHtml}
          <div class="fr-track-card">
            <div class="fr-track-art">
              ${art ? `<img src="${esc(art)}" alt="" loading="lazy" />` : noteIconSvg(16)}
            </div>
            <div class="fr-track-info">
              <div class="fr-track-title" title="${esc(meta.title)}">${esc(meta.title)}</div>
              ${meta.artist ? `<div class="fr-track-artist" title="${esc(meta.artist)}">${esc(meta.artist)}</div>` : ""}
            </div>
            <div class="fr-track-acts">
              <button type="button" class="fr-mini-act primary" data-fr-play-track="${esc(regId)}" title="Play now">Play</button>
              <button type="button" class="fr-mini-act" data-fr-queue-track="${esc(regId)}" title="Add to Up Next">Queue</button>
            </div>
          </div>
        </div>
      `;
    }

    if (m.kind === "lobby") {
      const invCode = normCode(m.lobbyCode || extractLobbyCode(m.text));
      const alreadyIn = Boolean(invCode && normCode(state.lobbyCode) === invCode);
      return `
        <div class="${cls} is-rich-card">
          ${senderHtml}
          <div class="fr-invite-card">
            <div class="fr-invite-meta">
              <span class="fr-invite-kicker">LISTENING LOBBY</span>
              <code class="fr-invite-code">${esc(invCode || "SESSION")}</code>
            </div>
            ${invCode ? (
              alreadyIn
                ? `<span class="fr-invite-joined">In Session</span>`
                : `<button type="button" class="fr-mini-act primary" data-fr-join-code="${esc(invCode)}">Join Session</button>`
            ) : ""}
          </div>
        </div>
      `;
    }

    return `
      <div class="${cls}">
        ${senderHtml}
        <div class="fr-msg-body">${esc(m.text)}</div>
      </div>
    `;
  }

  async function sendDirectMessage(targetFriend, kind, text, extra = {}) {
    const clean = String(text || "").trim();
    if (!targetFriend || !clean) return;

    const rtdb = getRtdb();
    const myUid = getUid();

    if (rtdb && myUid && !targetFriend.uid) {
      await reconcileUnlinkedFriends();
    }

    const refreshed = state.friends.find((f) => f.id === targetFriend.id) || targetFriend;
    if (rtdb && myUid && refreshed.uid) {
      const tid = dmThreadId(myUid, refreshed.uid);
      const sender = normHandle(state.handle) || "@you";
      try {
        await rtdb.ref(`social/dms/${tid}/messages`).push({
          senderUid: myUid,
          senderHandle: sender,
          kind,
          text: clean,
          trackMeta: extra.trackMeta || null,
          lobbyCode: extra.lobbyCode || null,
          ts: serverTs()
        });
        await pushInboxNotification(refreshed.uid, {
          type: kind === "lobby" ? "lobby_invite" : "dm",
          lobbyCode: extra.lobbyCode || null,
          text: clean
        });
      } catch (err) {
        handleRtdbError(err, "sendDm");
      }
    } else {
      if (!state.messages[refreshed.id]) state.messages[refreshed.id] = [];
      state.messages[refreshed.id].push({
        id: "loc_" + Date.now(),
        from: "me",
        sender: normHandle(state.handle) || "@you",
        kind,
        text: clean,
        trackMeta: extra.trackMeta || null,
        lobbyCode: extra.lobbyCode || "",
        ts: Date.now()
      });
      saveState(state);
      showSocialToast({
        title: `${refreshed.handle} isn't cloud-linked yet`,
        body: "Message saved locally. Once both of you are signed into FREQ Cloud, refresh to chat live."
      });
      renderAllSocial();
    }

    window.FreqAchievements?.bump?.("socialMessages");
    if (kind === "track") window.FreqAchievements?.bump?.("tracksShared");
  }

  function sendLobbyMessage(kind, text, extra = {}) {
    const clean = String(text || "").trim();
    if (!clean) return;
    const rtdb = getRtdb();
    const uid = getUid();
    const code = normCode(state.lobbyCode);
    const sender = normHandle(state.handle) || "@you";

    if (rtdb && uid && code) {
      rtdb.ref(`lobbies/${code}/messages`).push({
        senderUid: uid,
        senderHandle: sender,
        kind,
        text: clean,
        trackMeta: extra.trackMeta || null,
        lobbyCode: extra.lobbyCode || null,
        ts: serverTs()
      }).catch((err) => handleRtdbError(err, "sendLobbyMessage"));
    } else {
      if (!Array.isArray(state.lobbyMessages)) state.lobbyMessages = [];
      state.lobbyMessages.push({
        id: "loc_" + Date.now(),
        from: "me",
        sender,
        kind,
        text: clean,
        trackMeta: extra.trackMeta || null,
        ts: Date.now()
      });
      if (code) lobbyCacheByCode.set(code, { messages: state.lobbyMessages.slice(-80), nowPlaying: cloudLobbyNowPlaying });
      saveState(state);
      renderAllSocial();
    }
    window.FreqAchievements?.bump?.("socialMessages");
    if (kind === "track") window.FreqAchievements?.bump?.("tracksShared");
  }

  function bindRichCardActions(root) {
    root.querySelectorAll("[data-fr-play-track]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const meta = trackCardRegistry.get(btn.dataset.frPlayTrack);
        if (meta && typeof window.freqPlaySharedTrack === "function") {
          window.freqPlaySharedTrack(meta);
        }
      });
    });
    root.querySelectorAll("[data-fr-queue-track]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        const meta = trackCardRegistry.get(btn.dataset.frQueueTrack);
        if (meta && typeof window.freqQueueSharedTrack === "function") {
          window.freqQueueSharedTrack(meta);
        }
      });
    });
    root.querySelectorAll("[data-fr-join-code]").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        joinLobbyByCode(btn.dataset.frJoinCode);
      });
    });
  }

  // ===== FULL-VIEWPORT CHAT MODE OVERLAY (Multi-Tab + Multi-Lobby + RF Wave Backdrop) =====
  async function openChatMode(opts = {}) {
    if (isLauncherVisible()) return;
    if (!state.enabled) {
      state.enabled = true;
      saveState(state);
      publishIdentity().catch(() => {});
      startSocialGraphListeners();
      connectCloudLobby();
    }
    pruneInvalidTabs();

    if (opts.tabId) {
      state.chatModeActiveTabId = opts.tabId;
    } else if (opts.friendId) {
      ensureTabInList({ id: dmTabId(opts.friendId), type: "dm", friendId: opts.friendId }, true);
    } else if (opts.lobbyCode) {
      const code = normCode(opts.lobbyCode);
      ensureTabInList({ id: lobbyTabId(code), type: "lobby", code, role: state.lobbyRole || "guest" }, true);
    } else if (!state.chatModeTabs.length) {
      if (state.lobbyCode) {
        ensureTabInList({ id: lobbyTabId(state.lobbyCode), type: "lobby", code: normCode(state.lobbyCode), role: state.lobbyRole || "host" }, true);
      } else if (state.activeFriendId && state.friends.some((f) => f.id === state.activeFriendId)) {
        ensureTabInList({ id: dmTabId(state.activeFriendId), type: "dm", friendId: state.activeFriendId }, true);
      } else if (state.friends[0]) {
        ensureTabInList({ id: dmTabId(state.friends[0].id), type: "dm", friendId: state.friends[0].id }, true);
      }
    }

    chatModeOpen = true;
    chatModePopover = null;
    dockPopover = null;
    clearVisibleUnreads();
    saveState(state);
    renderAllSocial();
  }

  function closeChatMode(minimizeToDock = false) {
    if (!chatModeOpen) return;
    const activeTab = getActiveChatModeTab();
    chatModeOpen = false;
    chatModePopover = null;
    chatWaveEngine.stop();
    document.getElementById("freq-chat-mode")?.remove();

    if (minimizeToDock) {
      state.lobbyCollapsed = false;
      if (activeTab?.type === "lobby" && state.lobbyCode) {
        state.dockTab = "lobby";
      } else if (activeTab?.type === "dm" && activeTab.friendId) {
        state.activeFriendId = activeTab.friendId;
        state.dockTab = "chat";
      } else {
        state.dockTab = "friends";
      }
      saveState(state);
    }
    renderAllSocial();
  }

  function toggleChatMode() {
    if (chatModeOpen) closeChatMode(false);
    else openChatMode();
  }

  function renderChatModePopoverHtml() {
    if (chatModePopover === "newtab") {
      const friends = Array.isArray(state.friends) ? state.friends : [];
      return `
        <div class="fr-cm-popover" id="fr-cm-popover">
          <div class="fr-pop-section">
            <div class="fr-pop-label">Open or Host a Listening Lobby</div>
            <div class="fr-pop-row">
              <input id="fr-cm-join-input" class="fr-input" type="text" placeholder="Lobby code (FREQ-XXXX)" maxlength="12" />
              <button type="button" id="fr-cm-join-btn" class="fr-btn">Join Tab</button>
              <button type="button" id="fr-cm-host-btn" class="fr-btn primary">Host New</button>
            </div>
          </div>
          <div class="fr-pop-divider"></div>
          <div class="fr-pop-section">
            <div class="fr-pop-label">Add Friend</div>
            <div class="fr-pop-row">
              <input id="fr-cm-add-input" class="fr-input" type="text" placeholder="@handle or FREQ-XXXX" />
              <button type="button" id="fr-cm-add-btn" class="fr-btn primary">Add</button>
            </div>
          </div>
          ${friends.length ? `
            <div class="fr-pop-divider"></div>
            <div class="fr-pop-section">
              <div class="fr-pop-label">Quick-Open Friend Chat Tab</div>
              <div class="fr-cm-quick-friends">
                ${friends.slice(0, 8).map((f) => `
                  <button type="button" class="fr-mini-act" data-fr-cm-open-dm="${esc(f.id)}">
                    ${esc(f.handle)}${f.online ? " \u00b7 On" : ""}
                  </button>
                `).join("")}
              </div>
            </div>
          ` : ""}
        </div>
      `;
    }

    if (chatModePopover === "settings") {
      const signedIn = Boolean(getUid());
      const syncText = cloudStatusError
        ? cloudStatusError
        : signedIn
          ? "FREQ Cloud Connected"
          : "Sign in to FREQ Cloud (top-right)";
      return `
        <div class="fr-cm-popover" id="fr-cm-popover">
          <div class="fr-pop-section">
            <div class="fr-pop-label">Your Handle</div>
            <div class="fr-pop-row">
              <input id="fr-cm-handle-input" class="fr-input" type="text" placeholder="@yourhandle" value="${esc(state.handle)}" />
              <button type="button" id="fr-cm-handle-save" class="fr-btn primary">Save</button>
            </div>
          </div>
          <div class="fr-pop-divider"></div>
          <div class="fr-pop-section">
            <div class="fr-pop-label">Your Invite Code</div>
            <div class="fr-pop-code-row">
              <code class="fr-pop-code">${esc(state.inviteCode)}</code>
              <div class="fr-pop-code-btns">
                <button type="button" id="fr-cm-copy-code" class="fr-btn">Copy</button>
                <button type="button" id="fr-cm-rotate-code" class="fr-btn">Rotate</button>
              </div>
            </div>
          </div>
          <div class="fr-pop-divider"></div>
          <div class="fr-pop-foot">
            <span class="fr-pop-sync ${signedIn && !cloudStatusError ? "ok" : "warn"}">${esc(syncText)}</span>
            <button type="button" id="fr-cm-retune" class="fr-btn">Readjust Frequency</button>
          </div>
        </div>
      `;
    }

    if (chatModePopover === "invite" && state.lobbyCode) {
      const friends = Array.isArray(state.friends) ? state.friends : [];
      return `
        <div class="fr-cm-popover" id="fr-cm-popover">
          <div class="fr-pop-label">Invite a Friend to ${esc(state.lobbyCode)}</div>
          ${friends.length ? `
            <div class="fr-cm-quick-friends">
              ${friends.map((f) => `
                <button type="button" class="fr-mini-act ${f.online ? "primary" : ""}" data-fr-cm-send-invite="${esc(f.id)}">
                  Invite ${esc(f.handle)}
                </button>
              `).join("")}
            </div>
          ` : `<div class="fr-quiet-line">Add a friend first, or copy code <code>${esc(state.lobbyCode)}</code>.</div>`}
        </div>
      `;
    }

    return "";
  }

  function renderChatModeStageHtml(activeTab) {
    const friends = Array.isArray(state.friends) ? state.friends : [];
    const myUid = getUid();
    const signedIn = Boolean(myUid);

    if (!activeTab) {
      return `
        <div class="fr-cm-empty-stage">
          <div class="fr-cm-empty-kicker">FREQ CHAT MODE</div>
          <h2 class="fr-cm-empty-title">Tune into a live session or open a chat tab</h2>
          <p class="fr-cm-empty-sub">Host your own Listening Lobby, join a friend's room, or click any friend on the left to open multiple conversations side by side.</p>
          <div class="fr-cm-empty-actions">
            <button type="button" id="fr-cm-empty-host" class="fr-btn primary">Host a Listening Lobby</button>
            <div class="fr-cm-empty-join">
              <input id="fr-cm-empty-code" class="fr-input" type="text" placeholder="FREQ-XXXX" maxlength="12" />
              <button type="button" id="fr-cm-empty-join-btn" class="fr-btn">Join Lobby</button>
            </div>
          </div>
        </div>
      `;
    }

    if (activeTab.type === "lobby") {
      const code = normCode(activeTab.code);
      const isActiveAudio = normCode(state.lobbyCode) === code;
      const roleTag = (isActiveAudio ? state.lobbyRole : activeTab.role) === "host" ? "Host" : "Synced";
      const isGuest = roleTag !== "Host";
      const autoOn = state.lobbyAutoSync !== false;
      const skipTaste = Boolean(state.lobbySkipTaste);
      const meLabel = normHandle(state.handle) || "@you";

      const members = (isActiveAudio && signedIn && cloudLobbyMembers.length > 0)
        ? cloudLobbyMembers.map((m) => ({
            uid: m.uid,
            handle: normHandle(m.handle) || "@listener",
            role: m.role || "Synced",
            self: m.uid === myUid
          }))
        : [{ uid: myUid, handle: meLabel, role: roleTag, self: true }];

      const liveTrack = isActiveAudio
        ? (state.lobbyRole === "host" ? getCurrentTrackMeta() : (cloudLobbyNowPlaying?.trackMeta || null))
        : (lobbyCacheByCode.get(code)?.nowPlaying?.trackMeta || null);
      const hostPaused = isGuest && cloudLobbyNowPlaying?.trackMeta && cloudLobbyNowPlaying.trackMeta.playing === false;
      const rawNp = isActiveAudio
        ? (state.lobbyRole === "host"
            ? (getNowPlayingText() || cloudLobbyNowPlaying?.display || "Nothing playing yet")
            : (cloudLobbyNowPlaying?.display || getNowPlayingText() || "Nothing playing yet"))
        : (lobbyCacheByCode.get(code)?.nowPlaying?.display || "Click to tune into this session");
      const npTitle = liveTrack?.title || (rawNp !== "Nothing playing yet" ? rawNp : "Nothing playing yet");
      const npArtist = liveTrack?.artist || (hostPaused ? "Paused by host" : (signedIn ? `${roleTag} \u00b7 ${members.length} listening` : "Sign in to FREQ Cloud to sync"));
      const npArt = safeImgUrl(liveTrack?.thumbnail || liveTrack?.thumbnail_url || "");
      const isActivelySpinning = Boolean(isActiveAudio && liveTrack?.title && liveTrack?.playing !== false && !hostPaused);

      const msgs = isActiveAudio
        ? (Array.isArray(state.lobbyMessages) ? state.lobbyMessages : [])
        : (lobbyCacheByCode.get(code)?.messages || []);
      const msgHtml = msgs.length
        ? msgs.map((m) => renderRichMessageBubble(m, true)).join("")
        : `<div class="fr-empty">Lobby <code>${esc(code)}</code> is live. Share code <code>${esc(code)}</code> or drop a track below.</div>`;

      return `
        <div class="fr-cm-stage-head">
          <div class="fr-cm-np-left">
            <div class="fr-cm-np-art">
              ${npArt ? `<img src="${esc(npArt)}" alt="" loading="lazy" />` : noteIconSvg(20)}
            </div>
            <div class="fr-cm-np-copy">
              <div class="fr-cm-np-kicker">
                <span>${isActiveAudio ? "TUNED IN" : "STANDBY SESSION"}</span>
                <span>&middot;</span>
                <code>${esc(code)}</code>
                <span>&middot;</span>
                <span>${esc(roleTag)}</span>
                ${isActivelySpinning ? eqBarsHtml() : ""}
              </div>
              <div id="fr-cm-np-title" class="fr-cm-np-title" title="${esc(npTitle)}">${esc(npTitle)}</div>
              <div class="fr-cm-np-sub" title="${esc(npArtist)}">${esc(npArtist)}</div>
            </div>
          </div>
          <div class="fr-cm-np-actions">
            ${!isActiveAudio ? `<button type="button" id="fr-cm-tune-this" class="fr-btn primary">Tune In</button>` : ""}
            <button type="button" id="fr-cm-lobby-copy" class="fr-btn">Copy Code</button>
            <button type="button" id="fr-cm-lobby-invite" class="fr-btn">Invite Friend</button>
            <button type="button" id="fr-cm-lobby-leave" class="fr-icon-btn danger" title="${isGuest ? "Leave Lobby" : "Close Lobby"}">&times;</button>
          </div>
        </div>

        ${isGuest && isActiveAudio ? `
          <div class="fr-cm-guest-strip">
            <div class="fr-guest-sync-btns">
              <button type="button" id="fr-cm-autosync" class="fr-mini-act ${autoOn ? "primary" : ""}">${autoOn ? "Auto-Sync: ON" : "Auto-Sync: OFF"}</button>
              <button type="button" id="fr-cm-resync" class="fr-mini-act">Re-Sync</button>
            </div>
            <label class="fr-taste-opt" title="Keep synced lobby tracks out of your listening stats and recommendations">
              <input type="checkbox" id="fr-cm-skip-taste" ${skipTaste ? "checked" : ""} />
              <span>Don't count toward taste</span>
            </label>
          </div>
        ` : ""}

        <div class="fr-cm-roster">
          <span class="fr-cm-roster-label">Listeners (${members.length})</span>
          ${members.map((m) => {
            const showAdd = !m.self && !isAlreadyFriend(m.handle, m.uid);
            return `
              <span class="fr-member-chip ${m.role === "Host" ? "is-host" : ""}" data-fr-handle="${esc(m.handle)}" title="Right-click for options">
                <span class="fr-dot online"></span>
                <span>${esc(m.handle)}${m.role === "Host" ? " \u00b7 Host" : ""}</span>
                ${showAdd ? `<button type="button" class="fr-add-mini" data-fr-quick-add="${esc(m.handle)}" title="Add ${esc(m.handle)} as friend">+</button>` : ""}
              </span>
            `;
          }).join("")}
        </div>

        <div id="fr-cm-messages" class="fr-cm-messages">${msgHtml}</div>

        <div class="fr-cm-composer">
          <button type="button" id="fr-cm-share-track" class="fr-btn fr-cm-share-btn" title="Share currently playing track">${noteIconSvg(14)}<span>Share Track</span></button>
          <input id="fr-cm-input" class="fr-input" type="text" placeholder="Message lobby ${esc(code)}..." />
          <button type="button" id="fr-cm-send" class="fr-btn primary">Send</button>
        </div>
      `;
    }

    // DM Tab View
    const friend = friends.find((f) => f.id === activeTab.friendId) || null;
    if (!friend) {
      return `<div class="fr-cm-empty-stage"><div class="fr-cm-empty-title">Friend not found</div></div>`;
    }
    const art = safeImgUrl(friend.listeningArt);
    const isSpinning = Boolean(friend.online && friend.listening);
    const canTuneIn = Boolean(friend.online && friend.lobbyCode && normCode(friend.lobbyCode) !== normCode(state.lobbyCode));
    const statusLine = isSpinning
      ? (friend.listeningTitle ? (friend.listeningArtist ? `${friend.listeningTitle} \u2014 ${friend.listeningArtist}` : friend.listeningTitle) : friend.listening)
      : (friend.online ? "Online" : (friend.uid ? "Offline" : "Pending cloud link"));
    const thread = state.messages[friend.id] || [];
    const msgHtml = thread.length
      ? thread.map((m) => renderRichMessageBubble(m, true)).join("")
      : `<div class="fr-empty">No messages with <strong>${esc(friend.handle)}</strong> yet. Share a track or invite them to a Listening Lobby.</div>`;

    return `
      <div class="fr-cm-stage-head">
        <div class="fr-cm-np-left">
          <div class="fr-live-avatar ${art ? "has-art" : ""}" style="width:44px;height:44px;">
            ${art ? `<img src="${esc(art)}" alt="" loading="lazy" />` : `<span class="fr-live-monogram">${esc(initialsFromHandle(friend.handle))}</span>`}
            <span class="fr-live-status-dot ${friend.online ? "online" : ""}"></span>
          </div>
          <div class="fr-cm-np-copy">
            <div class="fr-cm-np-title" data-fr-handle="${esc(friend.handle)}">${esc(friend.handle)}</div>
            <div class="fr-cm-np-sub" style="display:flex;align-items:center;gap:6px;">
              ${isSpinning && friend.listeningPlaying !== false ? eqBarsHtml() : ""}
              <span>${esc(statusLine)}</span>
            </div>
          </div>
        </div>
        <div class="fr-cm-np-actions">
          ${canTuneIn ? `<button type="button" class="fr-btn primary" data-fr-cm-tune-lobby="${esc(friend.lobbyCode)}">Tune In (${esc(friend.lobbyCode)})</button>` : ""}
          <button type="button" id="fr-cm-dm-invite" class="fr-btn">Invite to Lobby</button>
        </div>
      </div>

      <div id="fr-cm-messages" class="fr-cm-messages">${msgHtml}</div>

      <div class="fr-cm-composer">
        <button type="button" id="fr-cm-share-track" class="fr-btn fr-cm-share-btn" title="Share currently playing track">${noteIconSvg(14)}<span>Share Track</span></button>
        <input id="fr-cm-input" class="fr-input" type="text" placeholder="Message ${esc(friend.handle)}..." />
        <button type="button" id="fr-cm-send" class="fr-btn primary">Send</button>
      </div>
    `;
  }

  function renderChatModeOverlay() {
    let overlay = document.getElementById("freq-chat-mode");
    const launcherOpen = isLauncherVisible();
    if (!chatModeOpen || launcherOpen) {
      if (overlay) {
        chatWaveEngine.stop();
        overlay.remove();
      }
      return;
    }

    let isFreshMount = false;
    if (!overlay) {
      isFreshMount = true;
      overlay = document.createElement("div");
      overlay.id = "freq-chat-mode";
      overlay.className = "freq-chat-mode";
      overlay.setAttribute("role", "dialog");
      overlay.setAttribute("aria-modal", "true");
      overlay.setAttribute("aria-label", "FREQ Chat Mode");
      overlay.innerHTML = `
        <div class="fr-cm-backdrop" id="fr-cm-backdrop"></div>
        <canvas id="fr-chat-wave-canvas" class="fr-cm-wave-canvas" aria-hidden="true"></canvas>
        <div id="fr-cm-window" class="fr-cm-window"></div>
        <canvas id="fr-cm-tune-canvas" class="fr-cm-tune-canvas" aria-hidden="true"></canvas>
      `;
      document.body.appendChild(overlay);

      overlay.querySelector("#fr-cm-backdrop")?.addEventListener("click", () => closeChatMode(false));
    }

    const win = overlay.querySelector("#fr-cm-window");
    if (!win) return;

    pruneInvalidTabs();
    clearVisibleUnreads();
    const activeTab = getActiveChatModeTab();
    const friends = Array.isArray(state.friends) ? state.friends : [];
    const onlineFriends = friends.filter((f) => f && f.online);
    const offlineFriends = friends.filter((f) => f && !f.online);

    // Collect discoverable live sessions: your own active lobby + any online friends' active lobbies
    const liveSessions = [];
    const seenSessionCodes = new Set();
    if (state.lobbyCode) {
      const c = normCode(state.lobbyCode);
      seenSessionCodes.add(c);
      liveSessions.push({
        code: c,
        label: c,
        sub: state.lobbyRole === "host" ? `Your Lobby \u00b7 ${Math.max(1, cloudLobbyMembers.length)} listening` : `Synced \u00b7 ${Math.max(1, cloudLobbyMembers.length)} listening`,
        active: true,
        role: state.lobbyRole
      });
    }
    for (const f of onlineFriends) {
      if (f.lobbyCode) {
        const c = normCode(f.lobbyCode);
        if (!seenSessionCodes.has(c)) {
          seenSessionCodes.add(c);
          liveSessions.push({
            code: c,
            label: `${f.handle}'s Lobby`,
            sub: f.listening || c,
            active: false,
            role: "guest"
          });
        }
      }
    }

    preserveFocusRender(win, () => {
      const tabsHtml = (state.chatModeTabs || []).map((t) => {
        const isSelected = activeTab?.id === t.id;
        if (t.type === "lobby") {
          const isTuned = normCode(state.lobbyCode) === normCode(t.code);
          return `
            <div class="fr-cm-tab ${isSelected ? "active" : ""} ${isTuned ? "is-tuned" : ""}" data-fr-cm-tab="${esc(t.id)}" role="tab" tabindex="0">
              <span class="fr-cm-tab-dot ${isTuned ? "live" : ""}"></span>
              <span class="fr-cm-tab-label">Lobby ${esc(t.code)}</span>
              ${isTuned && unreadLobbyCount > 0 ? `<span class="fr-unread-count">${unreadLobbyCount}</span>` : ""}
              <button type="button" class="fr-cm-tab-close" data-fr-cm-close="${esc(t.id)}" aria-label="Close tab" title="Close tab">&times;</button>
            </div>
          `;
        }
        const f = friends.find((x) => x.id === t.friendId);
        const unread = unreadByFriend[t.friendId] || 0;
        return `
          <div class="fr-cm-tab ${isSelected ? "active" : ""}" data-fr-cm-tab="${esc(t.id)}" role="tab" tabindex="0">
            <span class="fr-cm-tab-dot ${f?.online ? "live" : ""}"></span>
            <span class="fr-cm-tab-label">${esc(f?.handle || "@friend")}</span>
            ${unread > 0 ? `<span class="fr-unread-count">${unread}</span>` : ""}
            <button type="button" class="fr-cm-tab-close" data-fr-cm-close="${esc(t.id)}" aria-label="Close tab" title="Close tab">&times;</button>
          </div>
        `;
      }).join("");

      const renderRailFriend = (f) => {
        const art = safeImgUrl(f.listeningArt);
        const isSpinning = Boolean(f.online && f.listening);
        const isCurrentDm = activeTab?.type === "dm" && activeTab.friendId === f.id;
        const unread = unreadByFriend[f.id] || 0;
        const canTune = Boolean(f.online && f.lobbyCode && normCode(f.lobbyCode) !== normCode(state.lobbyCode));
        const subText = isSpinning
          ? (f.listeningTitle ? (f.listeningArtist ? `${f.listeningTitle} \u2014 ${f.listeningArtist}` : f.listeningTitle) : f.listening)
          : (f.online ? "Online" : (f.uid ? "Offline" : "Pending sync"));
        return `
          <div class="fr-cm-rail-item ${isCurrentDm ? "active" : ""} ${f.online ? "" : "is-offline"}" data-fr-cm-open-dm="${esc(f.id)}" data-fr-handle="${esc(f.handle)}" role="button" tabindex="0">
            <div class="fr-live-avatar ${art ? "has-art" : ""}" style="width:34px;height:34px;">
              ${art ? `<img src="${esc(art)}" alt="" loading="lazy" />` : `<span class="fr-live-monogram">${esc(initialsFromHandle(f.handle))}</span>`}
              <span class="fr-live-status-dot ${f.online ? "online" : ""}"></span>
            </div>
            <div class="fr-live-body">
              <div class="fr-live-top">
                <span class="fr-live-handle">${esc(f.handle)}</span>
                ${unread > 0 ? `<span class="fr-unread-count">${unread}</span>` : ""}
              </div>
              <div class="fr-live-sub ${isSpinning ? "is-spinning" : ""}" title="${esc(subText)}">
                ${isSpinning && f.listeningPlaying !== false ? eqBarsHtml() : ""}
                <span class="fr-live-sub-text">${esc(subText)}</span>
              </div>
            </div>
            ${canTune ? `<button type="button" class="fr-mini-act primary" data-fr-cm-tune-lobby="${esc(f.lobbyCode)}" title="Switch to ${esc(f.handle)}'s Lobby">Tune</button>` : ""}
          </div>
        `;
      };

      win.innerHTML = `
        <div class="fr-cm-tabbar">
          <div class="fr-cm-tabs-strip" role="tablist">
            ${tabsHtml || `<span class="fr-cm-tabs-placeholder">Chat Mode</span>`}
            <button type="button" id="fr-cm-btn-newtab" class="fr-cm-newtab-btn ${chatModePopover === "newtab" ? "is-open" : ""}" title="Open Lobby or Friend Tab">+</button>
          </div>
          <div class="fr-cm-win-actions">
            <button type="button" id="fr-cm-btn-settings" class="fr-icon-btn ${chatModePopover === "settings" ? "is-open" : ""}" title="Profile, Invite Code & Wave Tuning">&#9881;</button>
            <button type="button" id="fr-cm-btn-dock" class="fr-icon-btn fr-cm-dock-btn" title="Pop down to bottom-right dock">${dockIconSvg(14)}<span>Dock</span></button>
            <button type="button" id="fr-cm-btn-close" class="fr-icon-btn danger" title="Close Chat Mode (Esc)">&times;</button>
          </div>
        </div>

        ${renderChatModePopoverHtml()}

        <div class="fr-cm-layout">
          <aside class="fr-cm-rail">
            <div class="fr-cm-rail-scroll">
              <div class="fr-cm-rail-head">
                <span class="fr-section-kicker">Listening Lobbies</span>
                <button type="button" id="fr-cm-rail-host" class="fr-cm-link-btn">+ Host</button>
              </div>
              <div class="fr-cm-sessions">
                ${liveSessions.length ? liveSessions.map((s) => `
                  <button type="button" class="fr-cm-session-row ${s.active ? "is-active" : ""}" data-fr-cm-tune-lobby="${esc(s.code)}">
                    <span class="fr-cm-tab-dot ${s.active ? "live" : ""}"></span>
                    <div class="fr-live-body">
                      <div class="fr-live-handle">${esc(s.label)}</div>
                      <div class="fr-live-sub-text" style="font-size:0.7rem;color:var(--text-muted);">${esc(s.sub)}</div>
                    </div>
                    <span class="fr-cm-session-tag">${s.active ? "Tuned" : "Switch"}</span>
                  </button>
                `).join("") : `<div class="fr-quiet-line">No live lobbies yet — click + Host or Join by code.</div>`}
              </div>

              <div class="fr-cm-rail-head" style="margin-top:12px;">
                <span class="fr-section-kicker">Friends &middot; ${onlineFriends.length} online</span>
                <button type="button" id="fr-cm-rail-add" class="fr-cm-link-btn">+ Add</button>
              </div>
              <div class="fr-cm-friends-list">
                ${onlineFriends.map(renderRailFriend).join("")}
                ${offlineFriends.length ? `<div class="fr-section-kicker" style="margin-top:8px;">Offline &middot; ${offlineFriends.length}</div>${offlineFriends.map(renderRailFriend).join("")}` : ""}
                ${!friends.length ? `<div class="fr-quiet-line">No friends added yet.</div>` : ""}
              </div>
            </div>

            <div class="fr-cm-rail-foot">
              <div class="fr-cm-me-meta">
                <div class="fr-cm-me-handle">${esc(state.handle || "@you")}</div>
                <code class="fr-cm-me-code">${esc(state.inviteCode)}</code>
              </div>
              <button type="button" id="fr-cm-foot-copy" class="fr-mini-act" title="Copy your invite code">Copy</button>
            </div>
          </aside>

          <main class="fr-cm-stage">
            ${renderChatModeStageHtml(activeTab)}
          </main>
        </div>
      `;

      const msgScroll = document.getElementById("fr-cm-messages");
      if (msgScroll) msgScroll.scrollTop = msgScroll.scrollHeight;

      // Tab bar events
      win.querySelectorAll("[data-fr-cm-tab]").forEach((el) => {
        el.addEventListener("click", (e) => {
          if (e.target.closest("[data-fr-cm-close]")) return;
          selectChatModeTab(el.dataset.frCmTab);
        });
      });
      win.querySelectorAll("[data-fr-cm-close]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          closeChatModeTab(btn.dataset.frCmClose);
        });
      });

      document.getElementById("fr-cm-btn-newtab")?.addEventListener("click", () => {
        chatModePopover = chatModePopover === "newtab" ? null : "newtab";
        renderChatModeOverlay();
        if (chatModePopover === "newtab") document.getElementById("fr-cm-join-input")?.focus();
      });
      document.getElementById("fr-cm-btn-settings")?.addEventListener("click", () => {
        chatModePopover = chatModePopover === "settings" ? null : "settings";
        renderChatModeOverlay();
      });
      document.getElementById("fr-cm-btn-dock")?.addEventListener("click", () => closeChatMode(true));
      document.getElementById("fr-cm-btn-close")?.addEventListener("click", () => closeChatMode(false));

      // Popover: New Tab
      const cmJoin = () => {
        const val = document.getElementById("fr-cm-join-input")?.value?.trim();
        if (val) joinLobbyByCode(val);
      };
      document.getElementById("fr-cm-join-btn")?.addEventListener("click", cmJoin);
      document.getElementById("fr-cm-join-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); cmJoin(); }
      });
      document.getElementById("fr-cm-host-btn")?.addEventListener("click", () => hostNewLobby());

      const cmAddFriend = async () => {
        const inp = document.getElementById("fr-cm-add-input");
        const val = (inp?.value || "").trim();
        if (!val) return;
        inp.value = "";
        chatModePopover = null;
        await addFriendByHandle(val);
      };
      document.getElementById("fr-cm-add-btn")?.addEventListener("click", cmAddFriend);
      document.getElementById("fr-cm-add-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); cmAddFriend(); }
      });

      // Popover: Settings
      document.getElementById("fr-cm-handle-save")?.addEventListener("click", async () => {
        const h = normHandle(document.getElementById("fr-cm-handle-input")?.value || "");
        state.handle = h;
        saveState(state);
        const ok = await publishIdentity();
        if (ok && getUid()) showSocialToast({ title: "Handle Saved", body: `Registered ${h || "profile"} on FREQ Cloud.` });
        connectCloudLobby();
        chatModePopover = null;
        renderAllSocial();
      });
      document.getElementById("fr-cm-copy-code")?.addEventListener("click", () => {
        const txt = `Join me on FREQ! Add me with code ${state.inviteCode}${state.handle ? ` (${state.handle})` : ""}`;
        navigator.clipboard?.writeText(txt).catch(() => {});
        showSocialToast({ title: "Invite Copied", body: state.inviteCode });
      });
      document.getElementById("fr-cm-rotate-code")?.addEventListener("click", async () => {
        state.inviteCode = genCode();
        saveState(state);
        await publishIdentity();
        renderAllSocial();
      });
      document.getElementById("fr-cm-retune")?.addEventListener("click", () => {
        chatModePopover = null;
        renderChatModeOverlay();
        chatWaveEngine.triggerTuningPulse(0.92, "drift");
      });

      // Popover: Invite Friend to Active Lobby
      win.querySelectorAll("[data-fr-cm-send-invite]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const f = friends.find((x) => x.id === btn.dataset.frCmSendInvite);
          if (f && state.lobbyCode) {
            sendDirectMessage(f, "lobby", `Join my Listening Lobby: ${state.lobbyCode}`, { lobbyCode: state.lobbyCode });
            showSocialToast({ title: "Lobby Invite Sent", body: `Invited ${f.handle} to ${state.lobbyCode}` });
            chatModePopover = null;
            renderChatModeOverlay();
          }
        });
      });

      // Left rail bindings
      document.getElementById("fr-cm-rail-host")?.addEventListener("click", () => hostNewLobby());
      document.getElementById("fr-cm-rail-add")?.addEventListener("click", () => {
        chatModePopover = "newtab";
        renderChatModeOverlay();
        document.getElementById("fr-cm-add-input")?.focus();
      });
      document.getElementById("fr-cm-foot-copy")?.addEventListener("click", () => {
        const txt = `Join me on FREQ! Add me with code ${state.inviteCode}${state.handle ? ` (${state.handle})` : ""}`;
        navigator.clipboard?.writeText(txt).catch(() => {});
        showSocialToast({ title: "Invite Copied", body: state.inviteCode });
      });

      win.querySelectorAll("[data-fr-cm-open-dm]").forEach((el) => {
        el.addEventListener("click", (e) => {
          if (e.target.closest("[data-fr-cm-tune-lobby]")) return;
          openFriendChat(el.dataset.frCmOpenDm);
        });
      });
      win.querySelectorAll("[data-fr-cm-tune-lobby]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          const code = normCode(btn.dataset.frCmTuneLobby);
          if (!code) return;
          if (normCode(state.lobbyCode) === code) {
            ensureTabInList({ id: lobbyTabId(code), type: "lobby", code, role: state.lobbyRole || "host" }, true);
            chatWaveEngine.triggerTuningPulse(0.72);
            renderAllSocial();
          } else {
            joinLobbyByCode(code);
          }
        });
      });

      // Empty stage bindings
      document.getElementById("fr-cm-empty-host")?.addEventListener("click", () => hostNewLobby());
      const emptyJoin = () => {
        const val = document.getElementById("fr-cm-empty-code")?.value?.trim();
        if (val) joinLobbyByCode(val);
      };
      document.getElementById("fr-cm-empty-join-btn")?.addEventListener("click", emptyJoin);
      document.getElementById("fr-cm-empty-code")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); emptyJoin(); }
      });

      // Active stage bindings (Lobby or DM)
      if (activeTab?.type === "lobby") {
        const code = normCode(activeTab.code);
        document.getElementById("fr-cm-tune-this")?.addEventListener("click", () => {
          switchToLobbySession(code, activeTab.role || "guest");
        });
        document.getElementById("fr-cm-lobby-copy")?.addEventListener("click", () => {
          navigator.clipboard?.writeText(code).catch(() => {});
          showSocialToast({ title: "Lobby Code Copied", body: code });
        });
        document.getElementById("fr-cm-lobby-invite")?.addEventListener("click", () => {
          chatModePopover = chatModePopover === "invite" ? null : "invite";
          renderChatModeOverlay();
        });
        document.getElementById("fr-cm-lobby-leave")?.addEventListener("click", () => closeChatModeTab(activeTab.id));
        document.getElementById("fr-cm-autosync")?.addEventListener("click", () => {
          state.lobbyAutoSync = state.lobbyAutoSync === false ? true : false;
          saveState(state);
          if (state.lobbyAutoSync && cloudLobbyNowPlaying) syncGuestToHostAudio(cloudLobbyNowPlaying, true);
          renderAllSocial();
        });
        document.getElementById("fr-cm-resync")?.addEventListener("click", () => {
          const rawNp = cloudLobbyNowPlaying?.display || getNowPlayingText() || "";
          syncGuestToHostAudio(cloudLobbyNowPlaying || { display: rawNp }, true);
        });
        document.getElementById("fr-cm-skip-taste")?.addEventListener("change", (e) => {
          state.lobbySkipTaste = Boolean(e.target.checked);
          saveState(state);
        });
        document.getElementById("fr-cm-share-track")?.addEventListener("click", () => {
          const meta = getCurrentTrackMeta();
          if (!meta || !meta.title) {
            showSocialToast({ title: "Nothing Playing", body: "Start playing a track to share it to the lobby." });
            return;
          }
          const label = meta.artist ? `${meta.title} \u2014 ${meta.artist}` : meta.title;
          sendLobbyMessage("track", `Spinning: ${label}`, { trackMeta: meta });
        });
        const sendCmLobby = () => {
          const inp = document.getElementById("fr-cm-input");
          if (inp && inp.value.trim()) {
            const v = inp.value;
            inp.value = "";
            sendLobbyMessage("text", v);
            inp.focus();
          }
        };
        document.getElementById("fr-cm-send")?.addEventListener("click", sendCmLobby);
        document.getElementById("fr-cm-input")?.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); sendCmLobby(); }
        });
      } else if (activeTab?.type === "dm") {
        const friend = friends.find((f) => f.id === activeTab.friendId);
        document.getElementById("fr-cm-dm-invite")?.addEventListener("click", () => {
          if (!friend) return;
          if (!state.lobbyCode) {
            const code = genCode();
            state.lobbyCode = code;
            state.lobbyRole = "host";
            state.lobbyMessages = [];
            ensureTabInList({ id: lobbyTabId(code), type: "lobby", code, role: "host" }, false);
            saveState(state);
            window.FreqAchievements?.bump?.("lobbiesHosted");
            connectCloudLobby();
          } else {
            connectCloudLobby();
          }
          sendDirectMessage(friend, "lobby", `Join my Listening Lobby: ${state.lobbyCode}`, { lobbyCode: state.lobbyCode });
          renderAllSocial();
        });
        document.getElementById("fr-cm-share-track")?.addEventListener("click", () => {
          if (!friend) return;
          const meta = getCurrentTrackMeta();
          if (!meta || !meta.title) {
            showSocialToast({ title: "Nothing Playing", body: "Start playing a track to share it." });
            return;
          }
          const label = meta.artist ? `${meta.title} \u2014 ${meta.artist}` : meta.title;
          sendDirectMessage(friend, "track", `Check out: ${label}`, { trackMeta: meta });
        });
        const sendCmDm = () => {
          const inp = document.getElementById("fr-cm-input");
          if (inp && inp.value.trim() && friend) {
            const v = inp.value;
            inp.value = "";
            sendDirectMessage(friend, "text", v);
            inp.focus();
          }
        };
        document.getElementById("fr-cm-send")?.addEventListener("click", sendCmDm);
        document.getElementById("fr-cm-input")?.addEventListener("keydown", (e) => {
          if (e.key === "Enter") { e.preventDefault(); sendCmDm(); }
        });
      }

      bindRichCardActions(win);
    });

    if (isFreshMount) {
      const waveCanvas = overlay.querySelector("#fr-chat-wave-canvas");
      const tuneCanvas = overlay.querySelector("#fr-cm-tune-canvas");
      chatWaveEngine.attach(waveCanvas, tuneCanvas, win);
      requestAnimationFrame(() => overlay?.classList.add("is-visible"));
    }
  }

  // ===== BOTTOM-RIGHT COMPACT MESSENGER-STYLE DOCK =====
  function renderDockPopoverHtml() {
    if (dockPopover === "plus") {
      return `
        <div class="fr-dock-popover" id="fr-dock-popover">
          <div class="fr-pop-section">
            <div class="fr-pop-label">Add Friend</div>
            <div class="fr-pop-row">
              <input id="fr-pop-add-input" class="fr-input" type="text" placeholder="@handle or FREQ-XXXX" />
              <button type="button" id="fr-pop-add-btn" class="fr-btn primary">Add</button>
            </div>
          </div>
          <div class="fr-pop-divider"></div>
          <div class="fr-pop-section">
            <div class="fr-pop-label">Listening Lobby</div>
            <div class="fr-pop-row">
              <input id="fr-pop-join-input" class="fr-input" type="text" placeholder="Lobby code (FREQ-XXXX)" maxlength="12" />
              <button type="button" id="fr-pop-join-btn" class="fr-btn">Join</button>
            </div>
            <div class="fr-pop-row" style="margin-top:6px;">
              <button type="button" id="fr-pop-host-btn" class="fr-btn primary" style="flex:1;">${state.lobbyCode ? "New Lobby Code" : "Host a Listening Lobby"}</button>
            </div>
          </div>
        </div>
      `;
    }
    if (dockPopover === "gear") {
      const signedIn = Boolean(getUid());
      const syncText = cloudStatusError
        ? cloudStatusError
        : signedIn
          ? "FREQ Cloud Connected"
          : "Sign in to FREQ Cloud (top-right)";
      return `
        <div class="fr-dock-popover" id="fr-dock-popover">
          <div class="fr-pop-section">
            <div class="fr-pop-label">Your Handle</div>
            <div class="fr-pop-row">
              <input id="fr-pop-handle-input" class="fr-input" type="text" placeholder="@yourhandle" value="${esc(state.handle)}" />
              <button type="button" id="fr-pop-handle-save" class="fr-btn primary">Save</button>
            </div>
          </div>
          <div class="fr-pop-divider"></div>
          <div class="fr-pop-section">
            <div class="fr-pop-label">Your Invite Code</div>
            <div class="fr-pop-code-row">
              <code class="fr-pop-code">${esc(state.inviteCode)}</code>
              <div class="fr-pop-code-btns">
                <button type="button" id="fr-pop-copy-code" class="fr-btn">Copy</button>
                <button type="button" id="fr-pop-rotate-code" class="fr-btn" title="Generate a new invite code">Rotate</button>
              </div>
            </div>
          </div>
          <div class="fr-pop-divider"></div>
          <div class="fr-pop-foot">
            <span class="fr-pop-sync ${signedIn && !cloudStatusError ? "ok" : "warn"}">${esc(syncText)}</span>
            <button type="button" id="fr-pop-disable" class="fr-btn fr-pop-disable-btn">Disable Friends</button>
          </div>
        </div>
      `;
    }
    return "";
  }

  function renderDockFriendsTabHtml() {
    const friends = Array.isArray(state.friends) ? state.friends : [];
    const online = friends.filter((f) => f && f.online);
    const offline = friends.filter((f) => f && !f.online);

    const renderFriendCard = (f) => {
      const art = safeImgUrl(f.listeningArt);
      const isSpinning = Boolean(f.online && f.listening);
      const canTuneIn = Boolean(f.online && f.lobbyCode && normCode(f.lobbyCode) !== normCode(state.lobbyCode));
      const unread = unreadByFriend[f.id] || 0;
      const statusText = isSpinning
        ? (f.listeningTitle ? (f.listeningArtist ? `${f.listeningTitle} \u2014 ${f.listeningArtist}` : f.listeningTitle) : f.listening)
        : (f.online ? "Online" : (f.uid ? "Offline" : "Pending cloud link"));

      return `
        <div class="fr-live-card ${f.online ? "is-online" : "is-offline"}" data-fr-handle="${esc(f.handle)}">
          <div class="fr-live-avatar ${art ? "has-art" : ""}">
            ${art
              ? `<img src="${esc(art)}" alt="" loading="lazy" />`
              : `<span class="fr-live-monogram">${esc(initialsFromHandle(f.handle))}</span>`}
            <span class="fr-live-status-dot ${f.online ? "online" : ""}"></span>
          </div>
          <div class="fr-live-body">
            <div class="fr-live-top">
              <span class="fr-live-handle">${esc(f.handle)}</span>
              ${unread > 0 ? `<span class="fr-unread-count">${unread}</span>` : ""}
              ${f.lobbyCode ? `<span class="fr-live-lobby-note">In Lobby</span>` : ""}
            </div>
            <div class="fr-live-sub ${isSpinning ? "is-spinning" : ""}" title="${esc(statusText)}">
              ${isSpinning && f.listeningPlaying !== false ? eqBarsHtml() : ""}
              <span class="fr-live-sub-text">${esc(statusText)}</span>
            </div>
          </div>
          <div class="fr-live-actions">
            ${canTuneIn ? `<button type="button" class="fr-mini-act primary" data-fr-tune-in="${esc(f.lobbyCode)}" title="Join ${esc(f.handle)}'s Lobby ${esc(f.lobbyCode)}">Tune In</button>` : ""}
            <button type="button" class="fr-mini-act" data-fr-open-chat="${esc(f.id)}" title="Message ${esc(f.handle)}">Chat</button>
          </div>
        </div>
      `;
    };

    const lobbyPrompt = !state.lobbyCode
      ? `
        <div class="fr-dock-quick-lobby">
          <div class="fr-dock-ql-copy">
            <strong>Listen Together</strong>
            <span>Sync playback live with friends</span>
          </div>
          <button type="button" id="fr-dock-quick-host" class="fr-btn primary">Host Lobby</button>
        </div>
      `
      : "";

    if (!friends.length) {
      return `
        <div class="fr-dock-scroll">
          ${lobbyPrompt}
          <div class="fr-empty-stage">
            <div class="fr-empty-title">No friends added yet</div>
            <p class="fr-empty-sub">Click <strong>+</strong> above to add a friend by <code>@handle</code> or share your invite code <code>${esc(state.inviteCode)}</code>.</p>
          </div>
        </div>
      `;
    }

    return `
      <div class="fr-dock-scroll">
        ${lobbyPrompt}
        ${online.length ? `
          <div class="fr-section-kicker">Online &middot; ${online.length}</div>
          <div class="fr-live-list">${online.map(renderFriendCard).join("")}</div>
        ` : `<div class="fr-section-kicker">Online &middot; 0</div><div class="fr-quiet-line">No friends online right now</div>`}
        ${offline.length ? `
          <div class="fr-section-kicker" style="margin-top:10px;">Offline &middot; ${offline.length}</div>
          <div class="fr-live-list">${offline.map(renderFriendCard).join("")}</div>
        ` : ""}
      </div>
    `;
  }

  function renderDockChatTabHtml() {
    const friends = Array.isArray(state.friends) ? state.friends : [];
    const activeFriend = friends.find((f) => f.id === state.activeFriendId) || friends[0] || null;
    if (activeFriend && !state.activeFriendId) state.activeFriendId = activeFriend.id;

    if (!activeFriend) {
      return `
        <div class="fr-dock-scroll">
          <div class="fr-empty-stage">
            <div class="fr-empty-title">Start a conversation</div>
            <p class="fr-empty-sub">Add a friend using the <strong>+</strong> button to share tracks, send lobby invites, and chat.</p>
          </div>
        </div>
      `;
    }

    const thread = state.messages[activeFriend.id] || [];
    const msgHtml = thread.length
      ? thread.map((m) => renderRichMessageBubble(m, true)).join("")
      : `<div class="fr-empty">No messages with <strong>${esc(activeFriend.handle)}</strong> yet. Share what you're spinning or send an invite.</div>`;

    const canTuneIn = Boolean(activeFriend.online && activeFriend.lobbyCode && normCode(activeFriend.lobbyCode) !== normCode(state.lobbyCode));

    return `
      <div class="fr-dock-dm-bar">
        <div class="fr-dock-dm-who">
          <span class="fr-dot ${activeFriend.online ? "online" : ""}"></span>
          <select id="fr-dock-friend-select" class="fr-dock-select" aria-label="Choose friend">
            ${friends.map((f) => `<option value="${esc(f.id)}" ${f.id === activeFriend.id ? "selected" : ""}>${esc(f.handle)}${f.online ? " (Online)" : ""}</option>`).join("")}
          </select>
        </div>
        <div class="fr-dock-dm-acts">
          ${canTuneIn ? `<button type="button" class="fr-mini-act primary" data-fr-tune-in="${esc(activeFriend.lobbyCode)}">Tune In</button>` : ""}
          <button type="button" id="fr-dock-dm-invite" class="fr-mini-act" title="Invite ${esc(activeFriend.handle)} to your Listening Lobby">Invite</button>
        </div>
      </div>

      <div id="fr-dock-dm-messages" class="fr-dock-messages">${msgHtml}</div>

      <div class="fr-dock-footer">
        <button type="button" id="fr-dock-dm-share" class="fr-icon-btn fr-share-btn" title="Share currently playing track">${noteIconSvg(14)}</button>
        <input id="fr-dock-dm-input" class="fr-input" type="text" placeholder="Message ${esc(activeFriend.handle)}..." />
        <button type="button" id="fr-dock-dm-send" class="fr-btn primary">Send</button>
      </div>
    `;
  }

  function renderDockLobbyTabHtml() {
    const myUid = getUid();
    const signedIn = Boolean(myUid);
    const meLabel = normHandle(state.handle) || "@you";
    const roleTag = state.lobbyRole === "host" ? "Host" : "Synced";
    const isGuest = state.lobbyRole !== "host";
    const autoOn = state.lobbyAutoSync !== false;
    const skipTaste = Boolean(state.lobbySkipTaste);

    const members = (signedIn && cloudLobbyMembers.length > 0)
      ? cloudLobbyMembers.map((m) => ({
          uid: m.uid,
          handle: normHandle(m.handle) || "@listener",
          role: m.role || "Synced",
          self: m.uid === myUid
        }))
      : [{ uid: myUid, handle: meLabel, role: roleTag, self: true }];

    const liveTrack = state.lobbyRole === "host" ? getCurrentTrackMeta() : (cloudLobbyNowPlaying?.trackMeta || null);
    const hostPaused = isGuest && cloudLobbyNowPlaying?.trackMeta && cloudLobbyNowPlaying.trackMeta.playing === false;
    const rawNp = state.lobbyRole === "host"
      ? (getNowPlayingText() || cloudLobbyNowPlaying?.display || "Nothing playing yet")
      : (cloudLobbyNowPlaying?.display || getNowPlayingText() || "Nothing playing yet");
    const npTitle = liveTrack?.title || (rawNp !== "Nothing playing yet" ? rawNp : "Nothing playing yet");
    const npArtist = liveTrack?.artist || (hostPaused ? "Paused by host" : (signedIn ? `${roleTag} \u00b7 ${members.length} listening` : "Sign in to FREQ Cloud to sync"));
    const npArt = safeImgUrl(liveTrack?.thumbnail || liveTrack?.thumbnail_url || "");
    const isActivelySpinning = Boolean(liveTrack?.title && liveTrack?.playing !== false && !hostPaused);

    const msgs = Array.isArray(state.lobbyMessages) ? state.lobbyMessages : [];
    const msgHtml = msgs.length
      ? msgs.map((m) => renderRichMessageBubble(m, true)).join("")
      : `<div class="fr-empty">Lobby <code>${esc(state.lobbyCode)}</code> is live. Share the code or drop a track below.</div>`;

    return `
      <div class="fr-dock-np">
        <div class="fr-np-main">
          <div class="fr-np-art">
            ${npArt ? `<img src="${esc(npArt)}" alt="" loading="lazy" />` : noteIconSvg(18)}
          </div>
          <div class="fr-np-copy">
            <div class="fr-np-topline">
              <span class="fr-dock-np-label">NOW SPINNING</span>
              ${isActivelySpinning ? eqBarsHtml() : ""}
              <code class="fr-np-code">${esc(state.lobbyCode)}</code>
            </div>
            <div id="fr-dock-np-text" class="fr-dock-np-text" title="${esc(npTitle)}">${esc(npTitle)}</div>
            <div class="fr-dock-np-sub" title="${esc(npArtist)}">${esc(npArtist)}</div>
          </div>
          <div class="fr-np-actions">
            <button type="button" id="fr-dock-copy" class="fr-icon-btn" title="Copy Lobby Code">Copy</button>
            <button type="button" id="fr-dock-leave" class="fr-icon-btn danger" title="${isGuest ? "Leave Lobby" : "Close Lobby"}">&times;</button>
          </div>
        </div>

        ${isGuest ? `
          <div class="fr-guest-bar">
            <div class="fr-guest-sync-btns">
              <button type="button" id="fr-dock-autosync" class="fr-mini-act ${autoOn ? "primary" : ""}" title="Toggle automatic host audio sync">${autoOn ? "Auto: ON" : "Auto: OFF"}</button>
              <button type="button" id="fr-dock-tune-in" class="fr-mini-act" title="Force re-sync to host timestamp">Re-Sync</button>
            </div>
            <label class="fr-taste-opt" title="Keep lobby tracks from counting toward your listening stats or taste recommendations">
              <input type="checkbox" id="fr-dock-skip-taste" ${skipTaste ? "checked" : ""} />
              <span>Don't count toward taste</span>
            </label>
          </div>
        ` : ""}
      </div>

      <div class="fr-dock-members">
        ${members.map((m) => {
          const showAdd = !m.self && !isAlreadyFriend(m.handle, m.uid);
          return `
            <span class="fr-member-chip ${m.role === "Host" ? "is-host" : ""}" data-fr-handle="${esc(m.handle)}" title="Right-click for options">
              <span class="fr-dot online"></span>
              <span>${esc(m.handle)}${m.role === "Host" ? " \u00b7 Host" : ""}</span>
              ${showAdd ? `<button type="button" class="fr-add-mini" data-fr-quick-add="${esc(m.handle)}" title="Add ${esc(m.handle)} as friend">+</button>` : ""}
            </span>
          `;
        }).join("")}
      </div>

      <div id="fr-dock-messages" class="fr-dock-messages">${msgHtml}</div>

      <div class="fr-dock-footer">
        <button type="button" id="fr-dock-share-np" class="fr-icon-btn fr-share-btn" title="Share currently playing track to lobby">${noteIconSvg(14)}</button>
        <input id="fr-dock-input" class="fr-input" type="text" placeholder="Message lobby..." />
        <button type="button" id="fr-dock-send" class="fr-btn primary">Send</button>
      </div>
    `;
  }

  function renderLobbyDock() {
    document.getElementById("freq-launcher-friends-pill")?.remove();

    let dock = document.getElementById("freq-lobby-dock");
    const launcherOpen = isLauncherVisible();
    // Hide compact corner dock while full-screen Chat Mode is active, or on Launcher Hub, or when disabled
    if (launcherOpen || !state.enabled || chatModeOpen) {
      dock?.remove();
      return;
    }

    if (!dock) {
      dock = document.createElement("aside");
      dock.id = "freq-lobby-dock";
      dock.className = "freq-lobby-dock";
      document.body.appendChild(dock);
    }

    if (!state.lobbyCode && state.dockTab === "lobby") {
      state.dockTab = "friends";
    }
    if (!["friends", "chat", "lobby"].includes(state.dockTab)) {
      state.dockTab = state.lobbyCode ? "lobby" : "friends";
    }
    clearVisibleUnreads();

    preserveFocusRender(dock, () => {
      const friends = Array.isArray(state.friends) ? state.friends : [];
      const onlineCount = friends.filter((f) => f && f.online).length;
      const totalFriends = friends.length;
      const unreadTotal = totalUnreadCount();
      const hasLobby = Boolean(state.lobbyCode);
      const memberCount = hasLobby ? Math.max(1, cloudLobbyMembers.length) : 0;

      if (state.lobbyCollapsed) {
        dock.classList.add("is-collapsed");
        dockPopover = null;
        const primaryText = hasLobby ? `Lobby ${state.lobbyCode}` : "Friends";
        const metaText = hasLobby ? `${memberCount} listening` : `${onlineCount}/${totalFriends} online`;

        dock.innerHTML = `
          <button type="button" id="fr-dock-expand" class="fr-dock-pill" title="Open Friends & Chat">
            <span class="fr-live-dot ${hasLobby || onlineCount > 0 ? "is-active" : "is-idle"}"></span>
            <span class="fr-pill-code">${esc(primaryText)}</span>
            <span class="fr-pill-meta">&middot; ${esc(metaText)}</span>
            ${unreadTotal > 0 ? `<span class="fr-unread-count">${unreadTotal}</span>` : ""}
            <span class="fr-pill-chev">&#9650;</span>
          </button>
        `;
        document.getElementById("fr-dock-expand")?.addEventListener("click", () => {
          state.lobbyCollapsed = false;
          if (hasLobby) state.dockTab = "lobby";
          clearVisibleUnreads();
          saveState(state);
          renderLobbyDock();
        });
        return;
      }

      dock.classList.remove("is-collapsed");
      const chatUnread = Object.values(unreadByFriend).reduce((acc, v) => acc + (Number(v) || 0), 0);

      let bodyHtml = "";
      if (state.dockTab === "lobby" && hasLobby) {
        bodyHtml = renderDockLobbyTabHtml();
      } else if (state.dockTab === "chat") {
        bodyHtml = renderDockChatTabHtml();
      } else {
        bodyHtml = renderDockFriendsTabHtml();
      }

      dock.innerHTML = `
        <div class="fr-dock-head">
          <div class="fr-dock-tabs" role="tablist">
            ${hasLobby ? `
              <button type="button" class="fr-dock-tab ${state.dockTab === "lobby" ? "active" : ""}" data-fr-tab="lobby" role="tab">
                <span class="fr-tab-dot"></span>Lobby
                ${unreadLobbyCount > 0 ? `<span class="fr-unread-count">${unreadLobbyCount}</span>` : ""}
              </button>
            ` : ""}
            <button type="button" class="fr-dock-tab ${state.dockTab === "friends" ? "active" : ""}" data-fr-tab="friends" role="tab">
              Friends <span class="fr-tab-num">${onlineCount}</span>
            </button>
            <button type="button" class="fr-dock-tab ${state.dockTab === "chat" ? "active" : ""}" data-fr-tab="chat" role="tab">
              Chat${chatUnread > 0 ? ` <span class="fr-unread-count">${chatUnread}</span>` : ""}
            </button>
          </div>
          <div class="fr-dock-controls">
            <button type="button" id="fr-dock-btn-plus" class="fr-icon-btn ${dockPopover === "plus" ? "is-open" : ""}" title="Add Friend or Join/Host Lobby" aria-label="Add Friend or Lobby">+</button>
            <button type="button" id="fr-dock-btn-gear" class="fr-icon-btn ${dockPopover === "gear" ? "is-open" : ""}" title="Handle, Invite Code & Settings" aria-label="Friends Settings">&#9881;</button>
            <button type="button" id="fr-dock-btn-expand-mode" class="fr-icon-btn" title="Pop out into Full-Screen Chat Mode (Ctrl+Shift+M)" aria-label="Open Chat Mode">${expandIconSvg(13)}</button>
            <button type="button" id="fr-dock-collapse" class="fr-icon-btn" title="Minimize Dock" aria-label="Minimize Dock">&mdash;</button>
          </div>
        </div>
        ${renderDockPopoverHtml()}
        <div class="fr-dock-body">
          ${bodyHtml}
        </div>
      `;

      const lobbyScroll = document.getElementById("fr-dock-messages");
      if (lobbyScroll) lobbyScroll.scrollTop = lobbyScroll.scrollHeight;
      const dmScroll = document.getElementById("fr-dock-dm-messages");
      if (dmScroll) dmScroll.scrollTop = dmScroll.scrollHeight;

      dock.querySelectorAll("[data-fr-tab]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.dockTab = btn.dataset.frTab;
          dockPopover = null;
          clearVisibleUnreads();
          saveState(state);
          renderLobbyDock();
        });
      });

      document.getElementById("fr-dock-btn-plus")?.addEventListener("click", () => {
        dockPopover = dockPopover === "plus" ? null : "plus";
        renderLobbyDock();
        if (dockPopover === "plus") document.getElementById("fr-pop-add-input")?.focus();
      });
      document.getElementById("fr-dock-btn-gear")?.addEventListener("click", () => {
        dockPopover = dockPopover === "gear" ? null : "gear";
        renderLobbyDock();
      });
      document.getElementById("fr-dock-btn-expand-mode")?.addEventListener("click", () => {
        if (state.dockTab === "lobby" && state.lobbyCode) {
          openChatMode({ lobbyCode: state.lobbyCode });
        } else if (state.dockTab === "chat" && state.activeFriendId) {
          openChatMode({ friendId: state.activeFriendId });
        } else {
          openChatMode();
        }
      });
      document.getElementById("fr-dock-collapse")?.addEventListener("click", () => {
        state.lobbyCollapsed = true;
        dockPopover = null;
        saveState(state);
        renderLobbyDock();
      });

      const submitPopAdd = async () => {
        const inp = document.getElementById("fr-pop-add-input");
        const val = (inp?.value || "").trim();
        if (!val) return;
        inp.value = "";
        dockPopover = null;
        await addFriendByHandle(val);
      };
      document.getElementById("fr-pop-add-btn")?.addEventListener("click", submitPopAdd);
      document.getElementById("fr-pop-add-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); submitPopAdd(); }
      });

      const submitPopJoin = () => {
        const inp = document.getElementById("fr-pop-join-input");
        const val = (inp?.value || "").trim();
        if (!val) return;
        joinLobbyByCode(val);
      };
      document.getElementById("fr-pop-join-btn")?.addEventListener("click", submitPopJoin);
      document.getElementById("fr-pop-join-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); submitPopJoin(); }
      });
      document.getElementById("fr-pop-host-btn")?.addEventListener("click", () => hostNewLobby());

      document.getElementById("fr-pop-handle-save")?.addEventListener("click", async () => {
        const h = normHandle(document.getElementById("fr-pop-handle-input")?.value || "");
        state.handle = h;
        saveState(state);
        const ok = await publishIdentity();
        if (ok && getUid()) {
          showSocialToast({ title: "Handle Saved", body: `Registered ${h || "profile"} on FREQ Cloud.` });
        }
        connectCloudLobby();
        dockPopover = null;
        renderAllSocial();
      });
      document.getElementById("fr-pop-copy-code")?.addEventListener("click", () => {
        const txt = `Join me on FREQ! Add me with code ${state.inviteCode}${state.handle ? ` (${state.handle})` : ""}`;
        navigator.clipboard?.writeText(txt).catch(() => {});
        showSocialToast({ title: "Invite Copied", body: state.inviteCode });
      });
      document.getElementById("fr-pop-rotate-code")?.addEventListener("click", async () => {
        state.inviteCode = genCode();
        saveState(state);
        await publishIdentity();
        renderAllSocial();
      });
      document.getElementById("fr-pop-disable")?.addEventListener("click", () => {
        disconnectCloudLobby(true, state.lobbyRole === "host");
        stopSocialGraphListeners();
        state.enabled = false;
        dockPopover = null;
        saveState(state);
        renderAllSocial();
      });

      document.getElementById("fr-dock-quick-host")?.addEventListener("click", () => hostNewLobby());
      dock.querySelectorAll("[data-fr-tune-in]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          joinLobbyByCode(btn.dataset.frTuneIn);
        });
      });
      dock.querySelectorAll("[data-fr-open-chat]").forEach((btn) => {
        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          openFriendChat(btn.dataset.frOpenChat);
        });
      });

      document.getElementById("fr-dock-friend-select")?.addEventListener("change", (e) => {
        state.activeFriendId = e.target.value;
        unreadByFriend[state.activeFriendId] = 0;
        saveState(state);
        renderAllSocial();
      });
      document.getElementById("fr-dock-dm-invite")?.addEventListener("click", () => {
        const activeFriend = state.friends.find((f) => f.id === state.activeFriendId) || state.friends[0];
        if (!activeFriend) return;
        if (!state.lobbyCode) {
          const code = genCode();
          state.lobbyCode = code;
          state.lobbyRole = "host";
          state.lobbyMessages = [];
          ensureTabInList({ id: lobbyTabId(code), type: "lobby", code, role: "host" }, false);
          saveState(state);
          window.FreqAchievements?.bump?.("lobbiesHosted");
          connectCloudLobby();
        } else {
          connectCloudLobby();
        }
        sendDirectMessage(activeFriend, "lobby", `Join my Listening Lobby: ${state.lobbyCode}`, { lobbyCode: state.lobbyCode });
        renderAllSocial();
      });
      document.getElementById("fr-dock-dm-share")?.addEventListener("click", () => {
        const activeFriend = state.friends.find((f) => f.id === state.activeFriendId) || state.friends[0];
        if (!activeFriend) return;
        const meta = getCurrentTrackMeta();
        if (!meta || !meta.title) {
          showSocialToast({ title: "Nothing Playing", body: "Start playing a track to share it." });
          return;
        }
        const label = meta.artist ? `${meta.title} \u2014 ${meta.artist}` : meta.title;
        sendDirectMessage(activeFriend, "track", `Check out: ${label}`, { trackMeta: meta });
      });
      const sendDockDm = () => {
        const inp = document.getElementById("fr-dock-dm-input");
        const activeFriend = state.friends.find((f) => f.id === state.activeFriendId) || state.friends[0];
        if (inp && inp.value.trim() && activeFriend) {
          const v = inp.value;
          inp.value = "";
          sendDirectMessage(activeFriend, "text", v);
          inp.focus();
        }
      };
      document.getElementById("fr-dock-dm-send")?.addEventListener("click", sendDockDm);
      document.getElementById("fr-dock-dm-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); sendDockDm(); }
      });

      document.getElementById("fr-dock-copy")?.addEventListener("click", () => {
        navigator.clipboard?.writeText(state.lobbyCode).catch(() => {});
        showSocialToast({ title: "Lobby Code Copied", body: state.lobbyCode });
      });
      document.getElementById("fr-dock-leave")?.addEventListener("click", () => leaveCurrentLobby());
      document.getElementById("fr-dock-autosync")?.addEventListener("click", () => {
        state.lobbyAutoSync = state.lobbyAutoSync === false ? true : false;
        saveState(state);
        if (state.lobbyAutoSync && cloudLobbyNowPlaying) syncGuestToHostAudio(cloudLobbyNowPlaying, true);
        renderAllSocial();
      });
      document.getElementById("fr-dock-tune-in")?.addEventListener("click", () => {
        const rawNp = cloudLobbyNowPlaying?.display || getNowPlayingText() || "";
        syncGuestToHostAudio(cloudLobbyNowPlaying || { display: rawNp }, true);
      });
      document.getElementById("fr-dock-skip-taste")?.addEventListener("change", (e) => {
        state.lobbySkipTaste = Boolean(e.target.checked);
        saveState(state);
      });
      document.getElementById("fr-dock-share-np")?.addEventListener("click", () => {
        const meta = getCurrentTrackMeta();
        if (!meta || !meta.title) {
          showSocialToast({ title: "Nothing Playing", body: "Start playing a track to share it to the lobby." });
          return;
        }
        const label = meta.artist ? `${meta.title} \u2014 ${meta.artist}` : meta.title;
        sendLobbyMessage("track", `Spinning: ${label}`, { trackMeta: meta });
      });
      const sendLobbyInput = () => {
        const inp = document.getElementById("fr-dock-input");
        if (inp && inp.value.trim()) {
          const v = inp.value;
          inp.value = "";
          sendLobbyMessage("text", v);
          inp.focus();
        }
      };
      document.getElementById("fr-dock-send")?.addEventListener("click", sendLobbyInput);
      document.getElementById("fr-dock-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); sendLobbyInput(); }
      });

      bindRichCardActions(dock);
    });
  }

  // ===== SOCIALS TAB CARD =====
  function ensureCardMounted() {
    const main = document.getElementById("main-view");
    if (!main) return null;
    const isSocials = !!main.querySelector(".dc-connect-panel, .dc-account-bar, .socials-grid, .socials-field");
    if (!isSocials) {
      document.getElementById("freq-friends-card")?.remove();
      return null;
    }
    let card = document.getElementById("freq-friends-card");
    if (!card) {
      card = document.createElement("section");
      card.id = "freq-friends-card";
      card.className = "panel-box freq-friends-card";
      const grid = main.querySelector(".socials-grid");
      if (grid && grid.parentNode) {
        grid.parentNode.insertBefore(card, grid);
      } else {
        main.appendChild(card);
      }
    }
    return card;
  }

  function renderCard() {
    const card = ensureCardMounted();
    if (!card) return;

    preserveFocusRender(card, () => {
      if (!state.enabled) {
        card.innerHTML = `
          <div class="fr-invite-hero">
            <div class="fr-hero-badge" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                <path d="M26 15V7l11-2v8" />
                <circle cx="23.5" cy="15.5" r="2.5" fill="currentColor" stroke="none" />
                <circle cx="34.5" cy="13.5" r="2.5" fill="currentColor" stroke="none" />
                <path d="M46 17v-6l5-1.2" />
                <circle cx="44" cy="17.5" r="2" fill="currentColor" stroke="none" />
                <circle cx="15" cy="31" r="4.5" />
                <path d="M7.5 47c0-4.6 3.4-8 7.5-8 2.1 0 4 .9 5.3 2.3" />
                <circle cx="49" cy="31" r="4.5" />
                <path d="M56.5 47c0-4.6-3.4-8-7.5-8-2.1 0-4 .9-5.3 2.3" />
                <circle cx="32" cy="27.5" r="5.5" />
                <path d="M21.5 50c0-6 4.7-10.5 10.5-10.5S42.5 44 42.5 50" />
              </svg>
            </div>
            <div class="fr-hero-copy">
              <h3>Listen Together with FREQ Friends</h3>
              <p class="fr-sub">Add friends by <code>@handle</code>, see what they're spinning live, share clickable track cards, and sync up across multi-tab Chat Mode or the corner dock.</p>
              <div class="fr-hero-pills">
                <span>Live Listening Status</span>
                <span>Multi-Lobby Chat Mode</span>
                <span>Interactive Track Cards</span>
                <span>Bottom-Right Quick Dock</span>
              </div>
            </div>
            <button type="button" id="fr-btn-enable" class="fr-btn primary fr-hero-cta">Enable Friends</button>
          </div>
        `;
        document.getElementById("fr-btn-enable")?.addEventListener("click", async () => {
          state.enabled = true;
          state.lobbyCollapsed = true;
          saveState(state);
          await publishIdentity();
          startSocialGraphListeners();
          connectCloudLobby();
          renderAllSocial();
        });
        return;
      }

      const signedIn = Boolean(getUid());
      const cloudBadge = cloudStatusError
        ? `<span class="fr-cloud-warn">&bull; ${esc(cloudStatusError)}</span>`
        : signedIn
          ? `<span class="fr-cloud-ok">&bull; Cloud Live</span>`
          : `<span class="fr-cloud-warn">&bull; Sign in to FREQ Cloud (top-right) to sync</span>`;

      const activeFriend = state.friends.find((f) => f.id === state.activeFriendId) || state.friends[0] || null;
      if (activeFriend && !state.activeFriendId) state.activeFriendId = activeFriend.id;
      const thread = activeFriend ? (state.messages[activeFriend.id] || []) : [];

      const friendRows = state.friends.length
        ? state.friends.map((f) => {
            const canTuneIn = Boolean(f.online && f.lobbyCode && normCode(f.lobbyCode) !== normCode(state.lobbyCode));
            return `
              <div class="fr-friend-row ${activeFriend?.id === f.id ? "active" : ""}" data-fr-id="${esc(f.id)}" data-fr-handle="${esc(f.handle)}" role="button" tabindex="0" title="Click to chat \u00b7 Right-click for options">
                <span class="fr-dot ${f.online ? "online" : ""}"></span>
                <div class="fr-f-meta" style="min-width:0;flex:1;">
                  <div class="fr-f-name">${esc(f.handle)}</div>
                  <div class="fr-f-status">${esc(f.listening || (f.online ? "Online" : (f.uid ? "Offline" : "Pending cloud link")))}</div>
                </div>
                ${canTuneIn ? `<button type="button" class="fr-mini-act primary" data-fr-join-code="${esc(f.lobbyCode)}">Tune In</button>` : ""}
                <button type="button" class="fr-icon-btn danger fr-rm-friend" data-fr-remove="${esc(f.id)}" title="Remove ${esc(f.handle)}" aria-label="Remove ${esc(f.handle)}">&times;</button>
              </div>
            `;
          }).join("")
        : `<div class="fr-empty">No friends added yet. Share your invite code or add a friend's <code>@handle</code>.</div>`;

      const msgRows = thread.length
        ? thread.map((m) => renderRichMessageBubble(m, false)).join("")
        : `<div class="fr-empty">No messages yet. Quick-share your current track or send a lobby invite.</div>`;

      card.innerHTML = `
        <div class="fr-header">
          <div>
            <h3>FREQ Friends &amp; Listening Lobbies</h3>
            <p class="fr-sub">Handle: <strong>${esc(state.handle || "Not set yet")}</strong> &bull; Invite code: <code>${esc(state.inviteCode)}</code> ${cloudBadge}</p>
          </div>
          <div class="fr-actions">
            <button type="button" id="fr-btn-open-chat-mode" class="fr-btn primary">Open Chat Mode</button>
            <button type="button" id="fr-btn-copy-invite" class="fr-btn">Copy Invite</button>
            <button type="button" id="fr-btn-rotate-invite" class="fr-btn" title="Invalidate old invite code for privacy">Rotate Code</button>
            <button type="button" id="fr-btn-disable" class="fr-btn">Disable</button>
          </div>
        </div>

        <div class="fr-setup-row">
          <input id="fr-handle-input" class="fr-input" type="text" placeholder="Change your @handle anytime" value="${esc(state.handle)}" />
          <button type="button" id="fr-btn-save-handle" class="fr-btn">Save Handle</button>
          <input id="fr-add-input" class="fr-input" type="text" placeholder="Add friend @handle or code" />
          <button type="button" id="fr-btn-add" class="fr-btn primary">+ Add Friend</button>
        </div>

        <div class="fr-lobby-bar">
          <span><strong>Listening Lobby:</strong> ${state.lobbyCode ? `Active (<code>${esc(state.lobbyCode)}</code>)` : "No active lobby"}</span>
          <div class="fr-actions">
            ${state.lobbyCode ? `
              <button type="button" id="fr-btn-open-lobby" class="fr-btn primary">${state.lobbyCollapsed ? "Open Dock" : "Dock Open"}</button>
              <button type="button" id="fr-btn-host-lobby" class="fr-btn">New Code</button>
              <button type="button" id="fr-btn-leave-lobby" class="fr-btn">Leave</button>
            ` : `
              <input id="fr-join-code-input" class="fr-input fr-join-input" type="text" placeholder="FREQ-XXXX" maxlength="12" />
              <button type="button" id="fr-btn-join-lobby" class="fr-btn">Join Lobby</button>
              <button type="button" id="fr-btn-host-lobby" class="fr-btn primary">Host Lobby</button>
            `}
          </div>
        </div>

        <div class="fr-grid">
          <div class="fr-list">${friendRows}</div>
          <div class="fr-chat">
            <div class="fr-chat-head">${activeFriend ? `Chat with <strong>${esc(activeFriend.handle)}</strong>` : "Select or add a friend to chat"}</div>
            <div id="fr-dm-scroll" class="fr-messages">${msgRows}</div>
            ${activeFriend ? `
              <div class="fr-chat-actions">
                <button type="button" id="fr-btn-share-track" class="fr-btn">Quick Share Track</button>
                <button type="button" id="fr-btn-send-lobby" class="fr-btn">Invite to Lobby</button>
              </div>
              <div class="fr-chat-input-row">
                <input id="fr-msg-input" class="fr-input" type="text" placeholder="Send a quick message..." />
                <button type="button" id="fr-btn-send-msg" class="fr-btn primary">Send</button>
              </div>
            ` : ""}
          </div>
        </div>
      `;

      const dmScroll = document.getElementById("fr-dm-scroll");
      if (dmScroll) dmScroll.scrollTop = dmScroll.scrollHeight;

      document.getElementById("fr-btn-open-chat-mode")?.addEventListener("click", () => openChatMode());

      document.getElementById("fr-btn-disable")?.addEventListener("click", () => {
        disconnectCloudLobby(true, state.lobbyRole === "host");
        stopSocialGraphListeners();
        state.enabled = false;
        chatModeOpen = false;
        chatWaveEngine.stop();
        saveState(state);
        renderAllSocial();
      });

      document.getElementById("fr-btn-copy-invite")?.addEventListener("click", () => {
        const txt = `Join me on FREQ! Add me with code ${state.inviteCode}${state.handle ? ` (${state.handle})` : ""}`;
        navigator.clipboard?.writeText(txt).catch(() => {});
        showSocialToast({ title: "Invite Copied", body: state.inviteCode });
      });

      document.getElementById("fr-btn-rotate-invite")?.addEventListener("click", async () => {
        state.inviteCode = genCode();
        saveState(state);
        await publishIdentity();
        renderAllSocial();
      });

      document.getElementById("fr-btn-save-handle")?.addEventListener("click", async () => {
        const h = normHandle(document.getElementById("fr-handle-input")?.value || "");
        state.handle = h;
        saveState(state);
        const ok = await publishIdentity();
        if (ok && getUid()) {
          showSocialToast({ title: "Handle Saved", body: `Registered ${h || "profile"} on FREQ Cloud.` });
        }
        connectCloudLobby();
        renderAllSocial();
      });

      document.getElementById("fr-btn-add")?.addEventListener("click", async () => {
        const inp = document.getElementById("fr-add-input");
        const val = (inp?.value || "").trim();
        if (!val) return;
        if (inp) inp.value = "";
        await addFriendByHandle(val);
      });

      document.getElementById("fr-add-input")?.addEventListener("keydown", async (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          const inp = e.currentTarget;
          const val = (inp?.value || "").trim();
          if (!val) return;
          inp.value = "";
          await addFriendByHandle(val);
        }
      });

      document.getElementById("fr-btn-open-lobby")?.addEventListener("click", () => {
        state.lobbyCollapsed = false;
        state.dockTab = "lobby";
        saveState(state);
        connectCloudLobby();
        renderAllSocial();
      });

      document.getElementById("fr-btn-host-lobby")?.addEventListener("click", () => hostNewLobby());

      document.getElementById("fr-btn-join-lobby")?.addEventListener("click", () => {
        const code = document.getElementById("fr-join-code-input")?.value || "";
        joinLobbyByCode(code);
      });

      document.getElementById("fr-join-code-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          joinLobbyByCode(e.currentTarget?.value || "");
        }
      });

      document.getElementById("fr-btn-leave-lobby")?.addEventListener("click", () => leaveCurrentLobby());

      bindRichCardActions(card);

      card.querySelectorAll("[data-fr-remove]").forEach((rmBtn) => {
        rmBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          removeFriendById(rmBtn.dataset.frRemove);
        });
      });

      card.querySelectorAll("[data-fr-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.activeFriendId = btn.dataset.frId;
          unreadByFriend[state.activeFriendId] = 0;
          saveState(state);
          renderAllSocial();
        });
      });

      document.getElementById("fr-btn-share-track")?.addEventListener("click", () => {
        if (!activeFriend) return;
        const meta = getCurrentTrackMeta();
        if (!meta || !meta.title) {
          showSocialToast({ title: "Nothing Playing", body: "Start playing a track to share it." });
          return;
        }
        const label = meta.artist ? `${meta.title} \u2014 ${meta.artist}` : meta.title;
        sendDirectMessage(activeFriend, "track", `Check out: ${label}`, { trackMeta: meta });
      });

      document.getElementById("fr-btn-send-lobby")?.addEventListener("click", () => {
        if (!activeFriend) return;
        if (!state.lobbyCode) {
          hostNewLobby();
        } else {
          connectCloudLobby();
        }
        sendDirectMessage(activeFriend, "lobby", `Join my Listening Lobby: ${state.lobbyCode}`, { lobbyCode: state.lobbyCode });
      });

      const sendFriendMsg = () => {
        const inp = document.getElementById("fr-msg-input");
        if (inp && inp.value.trim() && activeFriend) {
          const v = inp.value;
          inp.value = "";
          sendDirectMessage(activeFriend, "text", v);
          inp.focus();
        }
      };

      document.getElementById("fr-btn-send-msg")?.addEventListener("click", sendFriendMsg);
      document.getElementById("fr-msg-input")?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          sendFriendMsg();
        }
      });
    });
  }

  async function onCloudAuthChanged(user) {
    hookFreqCloudPlayback();
    if (!user) {
      disconnectCloudLobby(false, false);
      stopSocialGraphListeners();
      renderAllSocial();
      return;
    }
    await publishIdentity();
    startSocialGraphListeners();
    await reconcileUnlinkedFriends();
    if (state.enabled && state.lobbyCode) {
      connectCloudLobby();
    }
    renderAllSocial();
  }

  function init() {
    document.getElementById("freq-compact-lobby-css")?.remove();
    document.getElementById("freq-launcher-friends-pill")?.remove();
    syncFriendsAch();
    hookFreqCloudPlayback();

    window.FreqChatMode = {
      open: openChatMode,
      close: () => closeChatMode(false),
      toggle: toggleChatMode,
      isOpen: () => chatModeOpen
    };

    window.addEventListener("freq:cloud-auth", (e) => {
      onCloudAuthChanged(e.detail?.user || null);
    });
    if (getCloud()?.getUser?.()) {
      onCloudAuthChanged(getCloud().getUser());
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && chatModeOpen) {
        e.preventDefault();
        if (chatModePopover) {
          chatModePopover = null;
          renderChatModeOverlay();
        } else {
          closeChatMode(false);
        }
      }
    });

    document.addEventListener("contextmenu", (e) => {
      const target = e.target?.closest?.("[data-fr-handle]");
      if (target?.dataset?.frHandle) {
        openHandleMenu(e, target.dataset.frHandle);
      }
    });
    document.addEventListener("click", (e) => {
      const quickAdd = e.target?.closest?.("[data-fr-quick-add]");
      if (quickAdd?.dataset?.frQuickAdd) {
        e.stopPropagation();
        addFriendByHandle(quickAdd.dataset.frQuickAdd);
      }
    });

    const themeObs = new MutationObserver(() => {
      chatWaveEngine.refreshPalette();
    });
    themeObs.observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });

    const main = document.getElementById("main-view");
    if (main) {
      const obs = new MutationObserver(() => {
        const isSocials = !!main.querySelector(".dc-connect-panel, .dc-account-bar, .socials-grid, .socials-field");
        const hasCard = !!document.getElementById("freq-friends-card");
        if (isSocials && !hasCard) {
          renderCard();
        } else if (!isSocials && hasCard) {
          document.getElementById("freq-friends-card")?.remove();
        }
      });
      obs.observe(main, { childList: true });
    }
    renderAllSocial();

    let _lastLauncherState = isLauncherVisible();
    const launcherEl = document.getElementById("launcher-screen");
    if (launcherEl) {
      const lObs = new MutationObserver(() => {
        const nowLauncher = isLauncherVisible();
        if (nowLauncher !== _lastLauncherState) {
          _lastLauncherState = nowLauncher;
          if (nowLauncher && chatModeOpen) closeChatMode(false);
          renderAllSocial();
        }
      });
      lObs.observe(launcherEl, { attributes: true, attributeFilter: ["class", "style"] });
    }

    // Runs every 2s even when window is minimized/backgrounded so host sync stays tight
    setInterval(() => {
      if (!state.enabled || !state.lobbyCode) return;
      if (state.lobbyRole === "host") {
        broadcastHostNowPlaying(false);
        if (!document.hidden) {
          const meta = getCurrentTrackMeta();
          if (meta?.title) {
            const dockNp = document.getElementById("fr-dock-np-text");
            if (dockNp) dockNp.textContent = meta.title;
            const cmNp = document.getElementById("fr-cm-np-title");
            if (cmNp) cmNp.textContent = meta.title;
          }
        }
      }
    }, 2000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();