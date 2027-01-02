(() => {
  // FREQ v0.5.80 — Shared App-Wide Ambient Signal Drift Engine
  // Zero CPU / zero DOM nodes while dormant. Spawns a single temporary overlay canvas
  // only for the ~0.85–1.7s duration of a rare frequency slip, then cleans up completely.
  const STORAGE_KEY = "freq_signal_drift_mode_v1";
  const VALID_MODES = ["off", "rare", "subtle", "frequent"];
  const MODE_WINDOWS_MS = {
    rare: { initialMin: 45000, initialMax: 95000, min: 150000, max: 330000 },      // ~2.5–5.5 min
    subtle: { initialMin: 28000, initialMax: 55000, min: 65000, max: 135000 },     // ~1–2.2 min
    frequent: { initialMin: 10000, initialMax: 20000, min: 18000, max: 36000 }     // ~18–36s (testing/lively)
  };

  // Curated Signal Drift Stack grouped into balanced categories so dense lists
  // (like 40 track rows) never drown out chrome, profile, menu, or player toolbar elements.
  const DRIFT_BUCKETS = [
    {
      name: "menu",
      selectors: [
        "#app-menubar",
        "#btn-menubar-chat-mode",
        "#btn-brand-home",
        ".top-nav-controls",
        ".search-pill",
        "#winter-sky-readout"
      ]
    },
    {
      name: "profile",
      selectors: [
        "#btn-account",
        "#account-label",
        "#ach-quest-indicator"
      ]
    },
    {
      name: "sidebar",
      selectors: [
        "#sidebar .nav-item",
        "#sidebar .nav-subitem",
        "#sidebar-playlists .pl-row",
        "#sidebar-playlists"
      ]
    },
    {
      name: "transport",
      selectors: [
        "#transport-bar",
        ".transport-left",
        "#mini-now-playing",
        "#mini-art",
        "#mini-title",
        ".transport-right",
        "#btn-eq-modal",
        "#btn-lyrics-stage"
      ]
    },
    {
      name: "nowplaying",
      selectors: [
        "#home-np-strip",
        ".np-art-frame",
        ".np-mode-bar",
        ".np-hero-footer",
        ".np-inline-lyrics",
        "#stage-art",
        "#stage-title",
        "#stage-prev-card",
        "#stage-next-card"
      ]
    },
    {
      name: "tracks",
      selectors: [
        ".track-row",
        ".song-row",
        ".list-row",
        ".queue-row",
        ".np-queue-row",
        ".pl-header",
        ".pl-hero"
      ]
    },
    {
      name: "cards",
      selectors: [
        ".home-welcome",
        ".home-welcome-title",
        ".home-genre-strip",
        ".card",
        ".card-art-wrap",
        ".section-head",
        ".shelf-title",
        ".explore-header",
        ".artist-info-card",
        ".discog-card",
        ".stat-card",
        ".ach-hub-card",
        ".ach-card",
        ".panel-box",
        ".fr-social-card",
        ".fr-live-card",
        "#freq-lobby-dock",
        "[data-freq-drift]"
      ]
    }
  ];

  const reducedMotionQuery = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = 1;
  probeCanvas.height = 1;
  const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });

  let mode = loadMode();
  let timerId = null;
  let rafId = null;
  let overlayCanvas = null;
  let overlayCtx = null;
  let activeEl = null;
  let savedStyles = null;
  let lastInteractionAt = 0;
  let isPointerDown = false;
  const recentTargets = [];

  function loadMode() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && VALID_MODES.includes(saved)) return saved;
    } catch {}
    return "rare";
  }

  function saveMode(next) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }

  function isReducedMotion() {
    return Boolean(reducedMotionQuery && reducedMotionQuery.matches);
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
    const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
    c.beginPath();
    c.moveTo(x + rad, y);
    c.arcTo(x + w, y, x + w, y + h, rad);
    c.arcTo(x + w, y + h, x, y + h, rad);
    c.arcTo(x, y + h, x, y, rad);
    c.arcTo(x, y, x + w, y, rad);
    c.closePath();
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
        chromaRight: { r: 225, g: 45, b: 92 }
      };
    }

    const themeName = (document.body.dataset.theme || "").toLowerCase();
    const isBlueish = themeName === "ambient" || themeName === "napster" || themeName === "";
    return {
      isLight: false,
      primary: isBlueish ? { r: 96, g: 210, b: 255 } : mix(accent, { r: 225, g: 246, b: 255 }, 0.22),
      secondary: isBlueish ? { r: 64, g: 224, b: 196 } : mix(green, accent, 0.45),
      ink: { r: 240, g: 248, b: 255 },
      chromaLeft: { r: 72, g: 220, b: 255 },
      chromaRight: { r: 255, g: 92, b: 138 }
    };
  }

  function isOverlayBlocking() {
    // Launcher Hub and Chat Mode run their own dedicated full RF tuning sequences
    const launcher = document.getElementById("launcher-screen");
    if (launcher && !launcher.classList.contains("hidden")) {
      const cs = getComputedStyle(launcher);
      if (cs.display !== "none" && cs.visibility !== "hidden" && cs.opacity !== "0") return true;
    }
    if (document.getElementById("freq-chat-mode")) return true;
    const modal = document.getElementById("modal-backdrop");
    if (modal && !modal.classList.contains("hidden")) return true;
    return false;
  }

  function isUserEditingInput() {
    const ae = document.activeElement;
    if (!ae) return false;
    const tag = ae.tagName;
    return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(ae.isContentEditable);
  }

  function isElementEligible(el, opts = {}) {
    if (!el || !el.isConnected || el === activeEl) return false;
    if (el.closest(".hidden, [hidden]")) return false;
    if (!opts.ignoreHover && el.matches(":hover")) return false;
    const ae = document.activeElement;
    if (ae && ae !== document.body && el.contains(ae) && isUserEditingInput()) return false;

    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    if (rect.width < 26 || rect.height < 14) return false;
    if (rect.right <= 12 || rect.left >= vw - 12 || rect.bottom <= 12 || rect.top >= vh - 12) return false;

    // Require at least 65% of the element to be inside the viewport
    const visW = Math.max(0, Math.min(rect.right, vw) - Math.max(rect.left, 0));
    const visH = Math.max(0, Math.min(rect.bottom, vh) - Math.max(rect.top, 0));
    if ((visW * visH) / (rect.width * rect.height) < 0.65) return false;

    // Skip near-fullscreen containers so drift targets tangible UI elements
    if ((rect.width * rect.height) / (vw * vh) > 0.72) return false;

    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || parseFloat(cs.opacity || "1") < 0.15) return false;
    // Skip elements with an active CSS transform so we never clobber animated/positioned transforms
    if (cs.transform && cs.transform !== "none") return false;

    return true;
  }

  function collectBucketCandidates(opts = {}) {
    const out = [];
    const seen = new Set();
    for (const bucket of DRIFT_BUCKETS) {
      const items = [];
      for (const sel of bucket.selectors) {
        let nodes;
        try {
          nodes = document.querySelectorAll(sel);
        } catch {
          continue;
        }
        for (const el of nodes) {
          if (seen.has(el)) continue;
          if (isElementEligible(el, opts)) {
            seen.add(el);
            items.push(el);
          }
        }
      }
      if (items.length) out.push({ name: bucket.name, items });
    }
    return out;
  }

  function pickRandomCandidate(opts = {}) {
    const buckets = collectBucketCandidates(opts);
    if (!buckets.length) return null;

    // Try up to 4 times to pick a fresh element not in the last 4 drifted targets
    for (let attempt = 0; attempt < 4; attempt++) {
      const bucket = buckets[Math.floor(Math.random() * buckets.length)];
      const fresh = bucket.items.filter((el) => !recentTargets.includes(el));
      const pool = fresh.length ? fresh : bucket.items;
      const picked = pool[Math.floor(Math.random() * pool.length)];
      if (picked) return picked;
    }
    return buckets[0].items[0] || null;
  }

  function chooseTier(el, forcedTier) {
    if (forcedTier && ["micro", "panel", "full"].includes(forcedTier)) return forcedTier;
    const rect = el.getBoundingClientRect();
    const area = rect.width * rect.height;
    const r = Math.random();
    // Small chips, titles, nav items, album thumbs -> crisp micro-slip or light panel flicker
    if (area < 14000 || rect.height < 42) {
      return r < 0.84 ? "micro" : "panel";
    }
    // Medium & large modules -> micro (~55%), panel (~34%), rare full signal-lock (~11%)
    if (r < 0.55) return "micro";
    if (r < 0.89) return "panel";
    return "full";
  }

  function restoreActiveElement() {
    if (activeEl && savedStyles) {
      activeEl.style.opacity = savedStyles.opacity;
      activeEl.style.transform = savedStyles.transform;
      activeEl.style.filter = savedStyles.filter;
      activeEl.style.transition = savedStyles.transition;
      activeEl.style.willChange = savedStyles.willChange;
    }
    activeEl = null;
    savedStyles = null;
  }

  function stopActiveAnimation() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    restoreActiveElement();
    if (overlayCanvas) {
      overlayCanvas.remove();
      overlayCanvas = null;
      overlayCtx = null;
    }
  }

  function triggerElement(el, opts = {}) {
    if (!el || !el.isConnected || isReducedMotion()) return false;
    stopActiveAnimation();

    const rect0 = el.getBoundingClientRect();
    if (rect0.width < 12 || rect0.height < 10) return false;

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const tier = chooseTier(el, opts.tier);
    const pal = computePalette();
    const polarity = Math.random() > 0.5 ? 1 : -1;

    const cs = getComputedStyle(el);
    const borderRadius = Math.max(4, Math.min(28, parseFloat(cs.borderRadius) || 8));

    activeEl = el;
    savedStyles = {
      opacity: el.style.opacity,
      transform: el.style.transform,
      filter: el.style.filter,
      transition: el.style.transition,
      willChange: el.style.willChange
    };

    // Remember recent targets (keep last 4) so drift organically roams across the UI
    recentTargets.push(el);
    if (recentTargets.length > 4) recentTargets.shift();

    // Spawn one temporary fixed full-viewport canvas above the UI, torn down immediately on finish
    overlayCanvas = document.createElement("canvas");
    overlayCanvas.className = "freq-signal-drift-canvas";
    overlayCanvas.setAttribute("aria-hidden", "true");
    overlayCanvas.width = Math.round(vw * dpr);
    overlayCanvas.height = Math.round(vh * dpr);
    document.body.appendChild(overlayCanvas);
    overlayCtx = overlayCanvas.getContext("2d");
    if (!overlayCtx) {
      stopActiveAnimation();
      return false;
    }
    overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    overlayCtx.imageSmoothingEnabled = true;

    const washCount = tier === "micro" ? 3 : tier === "panel" ? 6 : 8;
    const washes = [];
    for (let i = 0; i < washCount; i++) {
      washes.push({
        yFrac: (i + 0.5) / washCount,
        h: Math.max(8, Math.min(rect0.height * 0.45, 16 + Math.random() * 28)),
        speed: (Math.random() > 0.5 ? 1 : -1) * (0.30 + Math.random() * 0.55),
        amp: 0.72 + Math.random() * 0.65,
        useAlt: i % 2 === 1
      });
    }

    const grainCount = tier === "micro" ? 18 : tier === "panel" ? 40 : 64;
    const grains = [];
    for (let i = 0; i < grainCount; i++) {
      grains.push({
        xFrac: Math.random(),
        yFrac: Math.random(),
        len: Math.min(rect0.width * 0.35, 6 + Math.random() * 26),
        phase: Math.random() * Math.PI * 2,
        rate: 12 + Math.random() * 22,
        useAlt: i % 3 === 0
      });
    }

    const TOTAL_MS = tier === "micro" ? 880 : tier === "panel" ? 1360 : 1720;
    const blurMax = tier === "micro" ? 3.8 : tier === "panel" ? 6.8 : 9.2;
    const shiftMax = tier === "micro" ? 6.5 : tier === "panel" ? 13.5 : 17.5;
    const t0 = performance.now();

    function detuneAt(p) {
      if (p >= 0.84) return 0;
      // Smoothly slips out of sync from crisp (0) -> peaks off-frequency -> hunts & overshoots -> snaps cleanly to 0
      const slipIn = smoothstep(0.0, 0.22, p);
      const u = Math.max(0, (p - 0.14) / 0.70);
      const env = slipIn * Math.pow(1 - u, 1.28);
      const hunt = tier === "micro"
        ? Math.cos(u * Math.PI * 1.18) * 0.85 + (1 - u) * 0.15
        : Math.cos(u * Math.PI * 1.52) * 0.82 + (1 - u) * 0.18;
      return env * hunt * polarity;
    }

    function tick(now) {
      if (!overlayCtx || !overlayCanvas || !activeEl || !activeEl.isConnected) {
        stopActiveAnimation();
        return;
      }

      const elapsed = now - t0;
      const progress = Math.min(1, elapsed / TOTAL_MS);
      const tSec = elapsed * 0.001;
      const detune = detuneAt(progress);
      const absDetune = Math.abs(detune);
      const lockStrength = 1 - Math.min(1, absDetune * 1.3);

      // 1. Direct GPU-composited RF drift on the chosen DOM element
      if (progress < 0.85 && absDetune > 0.004) {
        const flutter = 1 - absDetune * (tier === "micro" ? 0.10 : 0.14 + 0.06 * Math.sin(tSec * 38));
        const blurPx = Math.pow(absDetune, 0.95) * blurMax;
        const contrast = 1 + absDetune * (tier === "micro" ? 0.22 : 0.30);
        const saturate = Math.max(0.45, 1 - absDetune * (tier === "micro" ? 0.42 : 0.56));
        const brightness = 1 + absDetune * (pal.isLight ? 0.03 : 0.14) * (0.55 + 0.45 * Math.sin(tSec * 30));

        const tx = detune * shiftMax + Math.sin(tSec * 44) * absDetune * (tier === "micro" ? 2.4 : 4.2);
        const ty = Math.sin(tSec * 25) * absDetune * (tier === "micro" ? 1.4 : 3.2) + detune * (tier === "micro" ? 1.1 : 2.5);
        const skewX = detune * (tier === "micro" ? 1.8 : 2.4) + Math.sin(tSec * 31) * absDetune * 0.6;
        const sx = 1 - absDetune * (tier === "micro" ? 0.012 : 0.022);
        const sy = 1 + absDetune * (tier === "micro" ? 0.010 : 0.018);

        activeEl.style.willChange = "transform, filter, opacity";
        activeEl.style.transition = "none";
        activeEl.style.opacity = Math.max(0.68, Math.min(1, flutter)).toFixed(3);
        activeEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) skewX(${skewX.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        activeEl.style.filter = `blur(${blurPx.toFixed(2)}px) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) brightness(${brightness.toFixed(3)})`;
      } else {
        // Snap element cleanly back to zero inline styles before resonance halo finishes
        if (activeEl && savedStyles) {
          activeEl.style.opacity = savedStyles.opacity;
          activeEl.style.transform = savedStyles.transform;
          activeEl.style.filter = savedStyles.filter;
          activeEl.style.transition = savedStyles.transition;
          activeEl.style.willChange = savedStyles.willChange;
        }
      }

      overlayCtx.clearRect(0, 0, vw, vh);

      // Anchor overlay geometry cleanly to the element's live center + un-skewed dimensions
      const liveRect = activeEl.getBoundingClientRect();
      const cardW = activeEl.offsetWidth || liveRect.width || rect0.width;
      const cardH = activeEl.offsetHeight || liveRect.height || rect0.height;
      const cx = liveRect.left + liveRect.width * 0.5;
      const cy = liveRect.top + liveRect.height * 0.5;
      const cardX = cx - cardW * 0.5;
      const cardY = cy - cardH * 0.5;

      const overlayAlpha = 1 - smoothstep(0.76, 1.0, progress);
      if (overlayAlpha > 0.005) {
        if (absDetune > 0.014) {
          const chromaShift = detune * (tier === "micro" ? 10 : 18) + Math.sin(tSec * 36) * absDetune * 4;

          // 2. Clipped feathered RF wash bands & analog shimmer streaks inside the element's exact silhouette
          overlayCtx.save();
          roundedRectPath(overlayCtx, cardX, cardY, cardW, cardH, borderRadius);
          overlayCtx.clip();

          for (let i = 0; i < washes.length; i++) {
            const w = washes[i];
            const driftY = ((w.yFrac + tSec * w.speed * 0.28) % 1 + 1) % 1;
            const wy = cardY + driftY * cardH;
            const wh = w.h * (0.75 + absDetune * 0.8);
            const bandAlpha = Math.pow(absDetune, 1.05) * (pal.isLight ? 0.14 : 0.22) * overlayAlpha * w.amp;
            if (bandAlpha <= 0.004) continue;

            const col = w.useAlt ? pal.chromaRight : pal.chromaLeft;
            const vGrad = overlayCtx.createLinearGradient(0, wy - wh * 0.5, 0, wy + wh * 0.5);
            vGrad.addColorStop(0.0, rgba(col, 0));
            vGrad.addColorStop(0.5, rgba(col, bandAlpha));
            vGrad.addColorStop(1.0, rgba(col, 0));
            overlayCtx.fillStyle = vGrad;
            overlayCtx.fillRect(cardX, wy - wh * 0.5, cardW, wh);
          }

          const grainAlpha = Math.pow(absDetune, 1.3) * (pal.isLight ? 0.22 : 0.34) * overlayAlpha;
          if (grainAlpha > 0.008) {
            for (let i = 0; i < grains.length; i++) {
              const g = grains[i];
              const pulse = 0.5 + 0.5 * Math.sin(tSec * g.rate + g.phase);
              if (pulse < 0.38) continue;
              const gx = cardX + (((g.xFrac + tSec * 0.45 * (i % 2 === 0 ? 1 : -1)) % 1 + 1) % 1) * Math.max(2, cardW - g.len);
              const gy = cardY + (((g.yFrac + Math.sin(tSec * 5 + g.phase) * 0.05) % 1 + 1) % 1) * cardH;
              const gl = Math.min(cardW, g.len * (0.55 + absDetune * 0.85));
              const col = g.useAlt ? pal.chromaRight : (i % 2 === 0 ? pal.ink : pal.chromaLeft);
              const hGrad = overlayCtx.createLinearGradient(gx, gy, gx + gl, gy);
              hGrad.addColorStop(0, rgba(col, 0));
              hGrad.addColorStop(0.5, rgba(col, grainAlpha * pulse));
              hGrad.addColorStop(1, rgba(col, 0));
              overlayCtx.fillStyle = hGrad;
              overlayCtx.fillRect(gx, gy, gl, 1.3);
            }
          }
          overlayCtx.restore();

          // 3. Cyan/magenta chromatic ghost outlines hugging the element's rounded silhouette
          const edgeAlpha = Math.pow(absDetune, 0.95) * (pal.isLight ? 0.34 : 0.52) * overlayAlpha;
          if (edgeAlpha > 0.008) {
            overlayCtx.save();
            overlayCtx.lineWidth = tier === "micro" ? 1.5 : 1.9;
            overlayCtx.shadowBlur = pal.isLight ? 3 : 9;

            overlayCtx.strokeStyle = rgba(pal.chromaLeft, edgeAlpha);
            overlayCtx.shadowColor = rgba(pal.chromaLeft, edgeAlpha * 0.68);
            roundedRectPath(overlayCtx, cardX - chromaShift * 0.55, cardY, cardW, cardH, borderRadius);
            overlayCtx.stroke();

            overlayCtx.strokeStyle = rgba(pal.chromaRight, edgeAlpha * 0.88);
            overlayCtx.shadowColor = rgba(pal.chromaRight, edgeAlpha * 0.62);
            roundedRectPath(overlayCtx, cardX + chromaShift * 0.55, cardY, cardW, cardH, borderRadius);
            overlayCtx.stroke();
            overlayCtx.restore();
          }
        }

        // 4. Minimalist Frequency Tuner Scale on rare "full" retunes (placed cleanly below or above element)
        if (tier === "full") {
          const dialEnv = smoothstep(0.05, 0.18, progress) * (1 - smoothstep(0.78, 0.96, progress));
          if (dialEnv > 0.01) {
            const dialW = Math.max(96, Math.min(260, cardW * 0.65));
            const placeAbove = (cardY + cardH + 26) > vh - 10;
            const dialY = placeAbove ? Math.max(16, cardY - 16) : cardY + cardH + 16;
            overlayCtx.save();
            const tickStep = 9;
            const dialShiftPx = detune * 120;
            const halfW = dialW * 0.5;
            const tickCount = Math.ceil(dialW / tickStep) + 16;
            const baseIndex = Math.floor(-dialShiftPx / tickStep) - Math.ceil(tickCount / 2);

            for (let k = 0; k < tickCount; k++) {
              const idx = baseIndex + k;
              const x = cx + idx * tickStep + dialShiftPx;
              const distRatio = Math.abs(x - cx) / halfW;
              if (distRatio >= 1) continue;
              const edgeFade = Math.pow(1 - distRatio * distRatio, 1.6);
              const isMajor = idx % 5 === 0;
              const isZero = idx === 0;
              const tickH = isZero ? 11 : isMajor ? 6 : 3.5;
              const col = isZero ? (lockStrength > 0.90 ? pal.secondary : pal.primary) : pal.ink;
              const a = (isZero ? 0.95 : isMajor ? 0.48 : 0.25) * edgeFade * dialEnv * overlayAlpha;
              overlayCtx.fillStyle = rgba(col, a);
              overlayCtx.fillRect(Math.round(x) - (isZero ? 1 : 0.5), dialY - tickH * 0.5, isZero ? 2 : 1, tickH);
            }

            const lockedGlow = smoothstep(0.74, 0.86, progress);
            overlayCtx.shadowColor = rgba(pal.secondary, lockedGlow * 0.85 * dialEnv);
            overlayCtx.shadowBlur = lockedGlow * 9;
            overlayCtx.fillStyle = rgba(lockedGlow > 0.5 ? pal.secondary : pal.primary, (0.68 + 0.32 * lockedGlow) * dialEnv * overlayAlpha);
            overlayCtx.fillRect(cx - 1, dialY - 9, 2, 18);
            overlayCtx.restore();
          }
        }

        // 5. Soft Signal-Lock Resonance Halo breathing gently around the element on panel & full lock-in
        if (tier !== "micro" && progress >= 0.74 && progress <= 0.995) {
          const lockT = (progress - 0.74) / 0.255;
          const easeLock = 1 - Math.pow(1 - lockT, 3);
          const expand = easeLock * (tier === "full" ? 11 : 7);
          const ringAlpha = Math.sin(lockT * Math.PI) * (pal.isLight ? 0.32 : 0.46);
          if (ringAlpha > 0.008) {
            overlayCtx.save();
            overlayCtx.lineWidth = 1.8 * (1 - lockT * 0.45);
            overlayCtx.strokeStyle = rgba(pal.primary, ringAlpha);
            overlayCtx.shadowColor = rgba(pal.secondary, ringAlpha * 0.82);
            overlayCtx.shadowBlur = pal.isLight ? 5 : 13;
            roundedRectPath(
              overlayCtx,
              cardX - expand,
              cardY - expand,
              cardW + expand * 2,
              cardH + expand * 2,
              borderRadius + expand * 0.6
            );
            overlayCtx.stroke();
            overlayCtx.restore();
          }
        }
      }

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        stopActiveAnimation();
      }
    }

    rafId = requestAnimationFrame(tick);
    return true;
  }

  function trigger(opts = {}) {
    if (isReducedMotion()) return false;
    if (!opts.force && (document.hidden || isOverlayBlocking())) return false;
    const candidate = pickRandomCandidate({ ignoreHover: Boolean(opts.force) });
    if (!candidate) return false;
    return triggerElement(candidate, opts);
  }

  function clearSchedule() {
    if (timerId) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  function scheduleNext(isInitial = false) {
    clearSchedule();
    if (mode === "off" || isReducedMotion()) return;
    const cfg = MODE_WINDOWS_MS[mode] || MODE_WINDOWS_MS.rare;
    const min = isInitial ? cfg.initialMin : cfg.min;
    const max = isInitial ? cfg.initialMax : cfg.max;
    const delay = Math.round(min + Math.random() * (max - min));

    timerId = setTimeout(() => {
      timerId = null;
      if (mode === "off" || isReducedMotion()) return;
      // Quietly defer a few seconds if user is actively scrolling, clicking, typing, or in an overlay
      const recentlyActive = (Date.now() - lastInteractionAt) < 1600;
      if (document.hidden || isOverlayBlocking() || isPointerDown || recentlyActive) {
        timerId = setTimeout(() => {
          timerId = null;
          scheduleNext(false);
        }, 8000);
        return;
      }
      trigger({ force: false });
      scheduleNext(false);
    }, delay);
  }

  function setMode(nextMode) {
    const clean = VALID_MODES.includes(nextMode) ? nextMode : "rare";
    mode = clean;
    saveMode(clean);
    if (clean === "off") {
      clearSchedule();
      stopActiveAnimation();
    } else {
      scheduleNext(true);
    }
    return mode;
  }

  function getMode() {
    return mode;
  }

  function getCandidates() {
    return collectBucketCandidates({ ignoreHover: true });
  }

  // Passive activity listeners to prevent interrupting active drags, scrolls, or typing
  window.addEventListener("pointerdown", () => {
    isPointerDown = true;
    lastInteractionAt = Date.now();
  }, { passive: true });
  window.addEventListener("pointerup", () => {
    isPointerDown = false;
    lastInteractionAt = Date.now();
  }, { passive: true });
  window.addEventListener("wheel", () => {
    lastInteractionAt = Date.now();
  }, { passive: true });
  window.addEventListener("keydown", () => {
    lastInteractionAt = Date.now();
  }, { passive: true });
  window.addEventListener("resize", () => {
    if (activeEl) stopActiveAnimation();
  }, { passive: true });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      stopActiveAnimation();
      clearSchedule();
    } else if (mode !== "off") {
      scheduleNext(true);
    }
  });

  window.FreqSignalDrift = {
    trigger,
    triggerElement,
    setMode,
    getMode,
    getCandidates,
    stop: stopActiveAnimation
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => scheduleNext(true), { once: true });
  } else {
    scheduleNext(true);
  }
})();
