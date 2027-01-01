(() => {
  let canvas = null;
  let ctx = null;
  let rafId = null;
  let palette = null;
  let motes = [];
  let width = 0;
  let height = 0;
  let dpr = 1;
  let startTime = performance.now();
  const reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const tuningState = { active: false, detune: 0, absDetune: 0, progress: 0 };

  const probeCanvas = document.createElement("canvas");
  probeCanvas.width = 1;
  probeCanvas.height = 1;
  const probeCtx = probeCanvas.getContext("2d", { willReadFrequently: true });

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

  function computePalette() {
    const launcher = document.getElementById("launcher-screen");
    const bodyCs = getComputedStyle(document.body);
    const screenCs = launcher ? getComputedStyle(launcher) : bodyCs;

    const bgColor = parseColor(screenCs.backgroundColor || bodyCs.getPropertyValue("--bg"), { r: 9, g: 10, b: 13 });
    const accent = parseColor(bodyCs.getPropertyValue("--accent"), { r: 56, g: 189, b: 248 });
    const green = parseColor(bodyCs.getPropertyValue("--green"), { r: 74, g: 222, b: 128 });
    const isLight = luminance(bgColor) > 0.52;

    if (isLight) {
      const ink = { r: 18, g: 22, b: 28 };
      const secondary = mix(ink, accent, 0.42);
      return {
        isLight: true,
        primary: ink,
        secondary,
        glow: rgba(ink, 0.14),
        mainAlpha: 0.68,
        ribbonBaseAlpha: 0.24,
        moteAlphaScale: 0.55
      };
    }

    const isDefaultLauncher = document.body.classList.contains("launcher-theme-default");
    const themeName = (document.body.dataset.theme || "").toLowerCase();
    const isBlueish = isDefaultLauncher || themeName === "ambient" || themeName === "napster" || themeName === "";

    const primary = isBlueish
      ? { r: 96, g: 210, b: 255 }
      : mix(accent, { r: 220, g: 245, b: 255 }, 0.22);

    const secondary = isBlueish
      ? { r: 64, g: 224, b: 196 }
      : mix(green, accent, 0.45);

    return {
      isLight: false,
      primary,
      secondary,
      glow: rgba(primary, 0.55),
      mainAlpha: 0.88,
      ribbonBaseAlpha: 0.34,
      moteAlphaScale: 0.85
    };
  }

  function initMotes() {
    motes = [];
    const count = 42;
    for (let i = 0; i < count; i++) {
      // Cluster slightly more on the left and right flanks so they stay visible around the launcher card
      const side = Math.random();
      const xFrac = side < 0.42
        ? 0.04 + Math.random() * 0.26
        : side < 0.84
          ? 0.70 + Math.random() * 0.26
          : 0.30 + Math.random() * 0.40;
      motes.push({
        xFrac,
        yOffset: (Math.random() - 0.5) * 260,
        r: 1.3 + Math.random() * 3.4,
        vx: (Math.random() - 0.5) * 0.00018,
        vy: -0.08 - Math.random() * 0.22,
        phase: Math.random() * Math.PI * 2,
        pulseSpeed: 0.6 + Math.random() * 1.1,
        useSecondary: Math.random() > 0.55
      });
    }
  }

  function isLauncherOpen() {
    const el = document.getElementById("launcher-screen");
    if (!el || el.classList.contains("hidden")) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden" && el.getBoundingClientRect().width > 0;
  }

  function resize() {
    if (!canvas) return;
    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = rect.width;
    height = rect.height;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function waveY(u, t, strandIdx, maxAmp) {
    const edgeFade = Math.pow(Math.sin(Math.PI * u), 1.35);
    const leftLobe = Math.exp(-Math.pow((u - 0.16) / 0.13, 2));
    const rightLobe = Math.exp(-Math.pow((u - 0.84) / 0.13, 2));
    const centerBridge = 0.36 * Math.exp(-Math.pow((u - 0.5) / 0.22, 2));
    const env = edgeFade * (0.22 + 0.98 * (leftLobe + rightLobe) + centerBridge);

    const det = tuningState.active ? tuningState.absDetune : 0;

    // Gentle organic frequency breathing — dynamically detuned while Launcher is locking onto frequency
    const f1 = 6.2 + Math.sin(t * 0.24) * 0.85 + det * 4.8;
    const f2 = 10.6 + Math.cos(t * 0.19) * 1.05 + det * 7.2;
    const f3 = 3.1 + Math.sin(t * 0.15) * 0.35 + det * 2.1;

    const phaseShift = strandIdx * (0.26 + det * 0.38);
    const ampScale = Math.max(0.28, 1 - strandIdx * 0.15) * (1 + det * 0.42);
    const speedBoost = det * 3.8;

    const beatJitter = det > 0.005
      ? Math.sin(u * 26 * Math.PI + t * 17 + strandIdx * 1.3) * 0.26 * det
      : 0;

    const signal =
      Math.sin(u * f1 * Math.PI * 2 - t * (1.05 + speedBoost) + phaseShift) * 0.56 +
      Math.sin(u * f2 * Math.PI * 2 + t * (0.68 + speedBoost * 0.8) - phaseShift * 0.7) * 0.30 +
      Math.sin(u * f3 * Math.PI * 2 - t * 0.42 + phaseShift * 0.4) * 0.14 +
      beatJitter;

    return height * 0.5 + signal * env * maxAmp * ampScale;
  }

  function drawFrame(now) {
    if (!ctx || !palette || width === 0 || height === 0) return;
    const t = (now - startTime) * 0.001;
    ctx.clearRect(0, 0, width, height);

    const maxAmp = Math.min(height * 0.15, 118);
    const step = Math.max(4, Math.floor(width / 240));
    const det = tuningState.active ? tuningState.absDetune : 0;
    const signedDet = tuningState.active ? tuningState.detune : 0;

    // Horizontal two-tone gradient
    const makeGrad = (alpha) => {
      const g = ctx.createLinearGradient(0, 0, width, 0);
      g.addColorStop(0.0, rgba(palette.primary, alpha * 0.35));
      g.addColorStop(0.22, rgba(palette.primary, alpha));
      g.addColorStop(0.50, rgba(palette.secondary, alpha * 0.92));
      g.addColorStop(0.78, rgba(palette.primary, alpha));
      g.addColorStop(1.0, rgba(palette.secondary, alpha * 0.35));
      return g;
    };

    // 1. Draw subtle wispy echo ribbons (back to front)
    const ribbonCount = 5;
    for (let s = ribbonCount; s >= 1; s--) {
      const alpha = palette.ribbonBaseAlpha * (1 - (s - 1) / (ribbonCount + 0.6));
      ctx.beginPath();
      for (let x = 0; x <= width; x += step) {
        const y = waveY(x / width, t, s, maxAmp);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = makeGrad(alpha);
      ctx.lineWidth = Math.max(0.8, 1.35 - s * 0.12);
      ctx.shadowBlur = 0;
      ctx.stroke();
    }

    // 1b. While tuning off-frequency, draw a soft phase-split chromatic ghost of the real sine wave
    if (det > 0.025) {
      const ghostCol = palette.isLight ? { r: 225, g: 45, b: 92 } : { r: 255, g: 92, b: 138 };
      const yShift = signedDet * 14;
      ctx.save();
      ctx.beginPath();
      for (let x = 0; x <= width; x += step) {
        const y = waveY(x / width, t + 0.14 * signedDet, 1.2, maxAmp) + yShift;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = rgba(ghostCol, Math.min(0.42, det * 0.46));
      ctx.lineWidth = 1.6;
      ctx.shadowColor = rgba(ghostCol, det * 0.35);
      ctx.shadowBlur = palette.isLight ? 4 : 10;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Draw primary bright signature wave
    ctx.save();
    ctx.beginPath();
    for (let x = 0; x <= width; x += step) {
      const y = waveY(x / width, t, 0, maxAmp);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = makeGrad(palette.mainAlpha);
    ctx.lineWidth = palette.isLight ? 2.1 : 2.4;
    ctx.shadowColor = palette.glow;
    ctx.shadowBlur = palette.isLight ? 8 : 16;
    ctx.stroke();
    ctx.restore();

    // 3. Draw floaty dusty circles (bokeh motes)
    for (const m of motes) {
      if (!reducedMotion) {
        m.xFrac += m.vx;
        m.yOffset += m.vy;
        if (m.yOffset < -170) m.yOffset = 170;
        if (m.xFrac < 0.02) m.xFrac = 0.98;
        if (m.xFrac > 0.98) m.xFrac = 0.02;
      }
      const x = m.xFrac * width;
      const y = height * 0.5 + m.yOffset + Math.sin(t * 0.7 + m.phase) * 8;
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
  }

  function loop(now) {
    if (!isLauncherOpen() || document.hidden) {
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

  function syncState() {
    if (!canvas) return;
    if (!isLauncherOpen()) {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      return;
    }
    resize();
    palette = computePalette();
    if (!rafId) {
      if (reducedMotion) drawFrame(performance.now());
      else rafId = requestAnimationFrame(loop);
    }
  }

  function init() {
    const launcher = document.getElementById("launcher-screen");
    if (!launcher) return;
    if (document.getElementById("launcher-wave-canvas")) return;

    canvas = document.createElement("canvas");
    canvas.id = "launcher-wave-canvas";
    canvas.className = "launcher-wave-canvas";
    canvas.setAttribute("aria-hidden", "true");

    const bg = launcher.querySelector(".launcher-bg");
    if (bg && bg.nextSibling) launcher.insertBefore(canvas, bg.nextSibling);
    else launcher.prepend(canvas);

    ctx = canvas.getContext("2d");
    initMotes();

    window.addEventListener("resize", () => {
      if (isLauncherOpen()) {
        resize();
        if (reducedMotion) drawFrame(performance.now());
      }
    });
    document.addEventListener("visibilitychange", syncState);

    const obs = new MutationObserver(() => {
      palette = computePalette();
      syncState();
    });
    obs.observe(launcher, { attributes: true, attributeFilter: ["class", "style"] });
    obs.observe(document.body, { attributes: true, attributeFilter: ["data-theme", "class", "style"] });

    syncState();
  }

  // ================= FREQUENCY TUNING / SIGNAL LOCK LAUNCHER REVEAL =================
  let spawnCanvas = null;
  let spawnCtx = null;
  let spawnRafId = null;
  let spawnTargetInner = null;

  function clearInnerTuningStyles(el) {
    if (!el) return;
    el.style.opacity = "";
    el.style.transform = "";
    el.style.filter = "";
    el.style.transition = "";
  }

  function stopSpawnAnimation() {
    tuningState.active = false;
    tuningState.detune = 0;
    tuningState.absDetune = 0;
    tuningState.progress = 0;
    if (spawnRafId) {
      cancelAnimationFrame(spawnRafId);
      spawnRafId = null;
    }
    if (spawnTargetInner) {
      clearInnerTuningStyles(spawnTargetInner);
      spawnTargetInner = null;
    }
    if (spawnCanvas) {
      spawnCanvas.remove();
      spawnCanvas = null;
      spawnCtx = null;
    }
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

  function playSpawnAnimation(opts = {}) {
    stopSpawnAnimation();
    const onCardReady = typeof opts.onCardReady === "function" ? opts.onCardReady : null;
    const onDone = typeof opts.onDone === "function" ? opts.onDone : null;

    const launcher = document.getElementById("launcher-screen");
    const inner = launcher?.querySelector(".launcher-inner");
    if (!launcher || !inner || reducedMotion) {
      onCardReady?.();
      onDone?.();
      return;
    }

    spawnTargetInner = inner;

    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const rect = inner.getBoundingClientRect();
    const cardW = rect.width > 40 ? rect.width : Math.min(632, vw - 56);
    const cardH = rect.height > 40 ? rect.height : Math.min(540, vh - 96);
    const cardX = rect.width > 40 ? rect.left : (vw - cardW) * 0.5;
    const cardY = rect.height > 40 ? rect.top : (vh - cardH) * 0.5;
    const cx = cardX + cardW * 0.5;
    const cardRadius = 20;

    const pal = computePalette();
    const inkColor = pal.isLight ? { r: 18, g: 24, b: 36 } : { r: 240, g: 248, b: 255 };
    const chromaLeft = pal.isLight ? { r: 14, g: 148, b: 214 } : { r: 72, g: 220, b: 255 };
    const chromaRight = pal.isLight ? { r: 225, g: 45, b: 92 } : { r: 255, g: 92, b: 138 };

    spawnCanvas = document.createElement("canvas");
    spawnCanvas.id = "launcher-spawn-canvas";
    spawnCanvas.className = "launcher-spawn-canvas";
    spawnCanvas.setAttribute("aria-hidden", "true");
    const sdpr = Math.min(window.devicePixelRatio || 1, 2);
    spawnCanvas.width = Math.round(vw * sdpr);
    spawnCanvas.height = Math.round(vh * sdpr);
    launcher.appendChild(spawnCanvas);
    spawnCtx = spawnCanvas.getContext("2d");
    if (!spawnCtx) {
      stopSpawnAnimation();
      onCardReady?.();
      onDone?.();
      return;
    }
    spawnCtx.setTransform(sdpr, 0, 0, sdpr, 0, 0);
    spawnCtx.imageSmoothingEnabled = true;

    // Soft feathered horizontal RF wash waves (vertical & horizontal smooth gradients — zero hard lines)
    const washCount = 9;
    const washes = [];
    for (let i = 0; i < washCount; i++) {
      washes.push({
        yFrac: (i + 0.5) / washCount,
        h: 24 + Math.random() * 44,
        speed: (Math.random() > 0.5 ? 1 : -1) * (0.24 + Math.random() * 0.48),
        phase: Math.random() * Math.PI * 2,
        amp: 0.7 + Math.random() * 0.85,
        useAlt: i % 2 === 1
      });
    }

    // Soft atmospheric RF static shimmer motes (delicate feathered streaks, zero boxy pixels)
    const grainCount = 88;
    const grains = [];
    for (let i = 0; i < grainCount; i++) {
      grains.push({
        xFrac: Math.random(),
        yFrac: Math.random(),
        len: 8 + Math.random() * 34,
        phase: Math.random() * Math.PI * 2,
        rate: 10 + Math.random() * 20,
        useAlt: i % 3 === 0
      });
    }

    function smoothstep(edge0, edge1, x) {
      const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
      return t * t * (3 - 2 * t);
    }

    // Clear, unmistakable two-beat PLL frequency-tuning curve:
    // 0.00 -> 0.42: Sweeps from heavy off-frequency distortion (+1.0) down toward the station
    // 0.42 -> 0.60: Visibly overshoots slightly past dead-center (-0.36) like brushing past a radio station
    // 0.60 -> 0.84: Dials smoothly back into dead-center crystal lock (0.00)
    function detuneAt(p) {
      if (p >= 0.84) return 0;
      const u = p / 0.84;
      const env = Math.pow(1 - u, 1.32);
      const hunt = Math.cos(u * Math.PI * 1.48) * 0.78 + (1 - u) * 0.22;
      return env * hunt;
    }

    const TOTAL_MS = 1620;
    const CARD_INTERACTIVE_AT = 0.62; // Interactive once dialing back into lock (~1000ms)
    const t0 = performance.now();
    let cardTriggered = false;
    tuningState.active = true;

    function tick(now) {
      if (!spawnCtx || !spawnCanvas) return;
      const elapsed = now - t0;
      const progress = Math.min(1, elapsed / TOTAL_MS);
      const tSec = elapsed * 0.001;

      if (!cardTriggered && progress >= CARD_INTERACTIVE_AT) {
        cardTriggered = true;
        onCardReady?.();
      }

      const detune = detuneAt(progress);
      const absDetune = Math.abs(detune);
      const lockStrength = 1 - Math.min(1, absDetune * 1.3);

      // Feed live tuning detune directly into the real background sine wave so they lock in harmony!
      tuningState.active = true;
      tuningState.detune = detune;
      tuningState.absDetune = absDetune;
      tuningState.progress = progress;

      // 1. Drive the REAL Hub card through unmistakable RF tuning distortion -> crystal-clear focus
      if (spawnTargetInner) {
        if (progress < 0.85) {
          const baseVis = smoothstep(0.0, 0.22, progress);
          const receptionFlutter = 1 - absDetune * (0.20 + 0.11 * Math.sin(tSec * 38));
          const cardAlpha = Math.max(0.22, Math.min(1, (0.35 + 0.65 * baseVis) * receptionFlutter));

          const blurPx = Math.pow(absDetune, 0.92) * 14.5;
          const contrast = 1 + absDetune * 0.34;
          const saturate = Math.max(0.36, 1 - absDetune * 0.62);
          const brightness = 1 + absDetune * (pal.isLight ? 0.05 : 0.18) * (0.55 + 0.45 * Math.sin(tSec * 29));

          const tx = detune * 24 + Math.sin(tSec * 44) * absDetune * 6.5;
          const ty = Math.sin(tSec * 23) * absDetune * 5.2 + detune * 4.5;
          const skewX = detune * 3.4 + Math.sin(tSec * 31) * absDetune * 1.1;
          const sx = 1 - absDetune * 0.038;
          const sy = 1 + absDetune * 0.034;

          spawnTargetInner.style.transition = "none";
          spawnTargetInner.style.opacity = cardAlpha.toFixed(3);
          spawnTargetInner.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) skewX(${skewX.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
          spawnTargetInner.style.filter = `blur(${blurPx.toFixed(2)}px) contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) brightness(${brightness.toFixed(3)})`;
        } else {
          clearInnerTuningStyles(spawnTargetInner);
        }
      }

      spawnCtx.clearRect(0, 0, vw, vh);

      // Master overlay fade-out after frequency lock settles
      const overlayAlpha = 1 - smoothstep(0.76, 1.0, progress);

      if (overlayAlpha > 0.005) {
        // 2. Clipped gently inside the Hub's rounded silhouette: soft feathered RF wash bands & chromatic edge ghosts (ZERO hard lines)
        if (absDetune > 0.015) {
          spawnCtx.save();
          roundedRectPath(spawnCtx, cardX, cardY, cardW, cardH, cardRadius);
          spawnCtx.clip();

          // Soft vertical-feathered RF interference washes rolling smoothly across the glass
          const chromaShift = detune * 24 + Math.sin(tSec * 34) * absDetune * 6;
          for (let i = 0; i < washes.length; i++) {
            const w = washes[i];
            const driftY = ((w.yFrac + tSec * w.speed * 0.24) % 1 + 1) % 1;
            const wy = cardY + driftY * cardH;
            const wh = w.h * (0.7 + absDetune * 0.85);
            const bandAlpha = Math.pow(absDetune, 1.05) * (pal.isLight ? 0.14 : 0.20) * overlayAlpha * w.amp;
            if (bandAlpha <= 0.004) continue;

            const col = w.useAlt ? chromaRight : chromaLeft;
            const vGrad = spawnCtx.createLinearGradient(0, wy - wh * 0.5, 0, wy + wh * 0.5);
            vGrad.addColorStop(0.0, rgba(col, 0));
            vGrad.addColorStop(0.5, rgba(col, bandAlpha));
            vGrad.addColorStop(1.0, rgba(col, 0));
            spawnCtx.fillStyle = vGrad;
            spawnCtx.fillRect(cardX, wy - wh * 0.5, cardW, wh);
          }

          // Whisper-soft analog reception static shimmer (feathered micro-streaks, dissolving smoothly to zero)
          const grainAlpha = Math.pow(absDetune, 1.35) * (pal.isLight ? 0.24 : 0.34) * overlayAlpha;
          if (grainAlpha > 0.008) {
            for (let i = 0; i < grains.length; i++) {
              const g = grains[i];
              const pulse = 0.5 + 0.5 * Math.sin(tSec * g.rate + g.phase);
              if (pulse < 0.38) continue;
              const gx = cardX + (((g.xFrac + tSec * 0.42 * (i % 2 === 0 ? 1 : -1)) % 1 + 1) % 1) * (cardW - g.len);
              const gy = cardY + (((g.yFrac + Math.sin(tSec * 5 + g.phase) * 0.05) % 1 + 1) % 1) * cardH;
              const gl = g.len * (0.55 + absDetune * 0.85);
              const col = g.useAlt ? chromaRight : (i % 2 === 0 ? inkColor : chromaLeft);
              const hGrad = spawnCtx.createLinearGradient(gx, gy, gx + gl, gy);
              hGrad.addColorStop(0, rgba(col, 0));
              hGrad.addColorStop(0.5, rgba(col, grainAlpha * pulse));
              hGrad.addColorStop(1, rgba(col, 0));
              spawnCtx.fillStyle = hGrad;
              spawnCtx.fillRect(gx, gy, gl, 1.4);
            }
          }

          spawnCtx.restore();

          // Soft glowing chromatic ghost outlines sliding into alignment around the Hub card
          const edgeAlpha = Math.pow(absDetune, 0.95) * (pal.isLight ? 0.34 : 0.52) * overlayAlpha;
          if (edgeAlpha > 0.008) {
            spawnCtx.save();
            spawnCtx.lineWidth = 2.0;
            spawnCtx.shadowBlur = pal.isLight ? 4 : 12;

            spawnCtx.strokeStyle = rgba(chromaLeft, edgeAlpha);
            spawnCtx.shadowColor = rgba(chromaLeft, edgeAlpha * 0.7);
            roundedRectPath(spawnCtx, cardX - chromaShift * 0.55, cardY, cardW, cardH, cardRadius);
            spawnCtx.stroke();

            spawnCtx.strokeStyle = rgba(chromaRight, edgeAlpha * 0.88);
            spawnCtx.shadowColor = rgba(chromaRight, edgeAlpha * 0.65);
            roundedRectPath(spawnCtx, cardX + chromaShift * 0.55, cardY, cardW, cardH, cardRadius);
            spawnCtx.stroke();
            spawnCtx.restore();
          }
        }

        // 3. Minimalist Soft-Edged Frequency Tuner Scale cleanly below the Hub card (sweeps past center, overshoots, locks & fades)
        const dialEnv = smoothstep(0.04, 0.16, progress) * (1 - smoothstep(0.78, 0.96, progress));
        if (dialEnv > 0.01) {
          const dialW = Math.min(280, cardW * 0.56);
          const dialY = cardY + cardH + 20;
          if (dialY < vh - 12) {
            spawnCtx.save();
            const tickStep = 10;
            const dialShiftPx = detune * 155;
            const halfW = dialW * 0.5;
            const tickCount = Math.ceil(dialW / tickStep) + 18;
            const baseIndex = Math.floor(-dialShiftPx / tickStep) - Math.ceil(tickCount / 2);

            for (let k = 0; k < tickCount; k++) {
              const idx = baseIndex + k;
              const x = cx + idx * tickStep + dialShiftPx;
              const distRatio = Math.abs(x - cx) / halfW;
              if (distRatio >= 1) continue;
              // Soft cubic fade at edges so the scale floats organically with zero hard edges
              const edgeFade = Math.pow(1 - distRatio * distRatio, 1.6);
              const isMajor = idx % 5 === 0;
              const isZero = idx === 0;
              const tickH = isZero ? 12 : isMajor ? 7 : 4;
              const col = isZero ? (lockStrength > 0.90 ? pal.secondary : pal.primary) : inkColor;
              const a = (isZero ? 0.95 : isMajor ? 0.48 : 0.25) * edgeFade * dialEnv * overlayAlpha;
              spawnCtx.fillStyle = rgba(col, a);
              spawnCtx.fillRect(Math.round(x) - (isZero ? 1 : 0.5), dialY - tickH * 0.5, isZero ? 2 : 1, tickH);
            }

            // Center lock indicator needle
            const lockedGlow = smoothstep(0.74, 0.86, progress);
            spawnCtx.shadowColor = rgba(pal.secondary, lockedGlow * 0.85 * dialEnv);
            spawnCtx.shadowBlur = lockedGlow * 10;
            spawnCtx.fillStyle = rgba(lockedGlow > 0.5 ? pal.secondary : pal.primary, (0.68 + 0.32 * lockedGlow) * dialEnv * overlayAlpha);
            spawnCtx.fillRect(cx - 1, dialY - 10, 2, 20);
            spawnCtx.restore();
          }
        }

        // 4. Soft Signal-Lock Resonance Halo breathing gently around the Hub border as frequency locks
        if (progress >= 0.74 && progress <= 0.995) {
          const lockT = (progress - 0.74) / 0.255;
          const easeLock = 1 - Math.pow(1 - lockT, 3);
          const expand = easeLock * 14;
          const ringAlpha = Math.sin(lockT * Math.PI) * (pal.isLight ? 0.34 : 0.50);
          if (ringAlpha > 0.008) {
            spawnCtx.save();
            spawnCtx.lineWidth = 2.0 * (1 - lockT * 0.45);
            spawnCtx.strokeStyle = rgba(pal.primary, ringAlpha);
            spawnCtx.shadowColor = rgba(pal.secondary, ringAlpha * 0.85);
            spawnCtx.shadowBlur = pal.isLight ? 6 : 16;
            roundedRectPath(
              spawnCtx,
              cardX - expand,
              cardY - expand,
              cardW + expand * 2,
              cardH + expand * 2,
              cardRadius + expand * 0.65
            );
            spawnCtx.stroke();
            spawnCtx.restore();
          }
        }
      }

      if (progress < 1) {
        spawnRafId = requestAnimationFrame(tick);
      } else {
        stopSpawnAnimation();
        if (!cardTriggered) onCardReady?.();
        onDone?.();
      }
    }

    spawnRafId = requestAnimationFrame(tick);
  }

  window.FreqLauncherSpawn = {
    play: playSpawnAnimation,
    stop: stopSpawnAnimation
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();