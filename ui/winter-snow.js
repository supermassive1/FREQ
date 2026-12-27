(() => {
  const MAX_FLAKES = 105;
  const BIN_PX = 5;

  let canvas = null;
  let ctx = null;
  let rafId = null;
  let active = false;
  let dpr = 1;
  let vw = 0;
  let vh = 0;

  let flakes = [];
  let windParticles = [];
  let ledges = [];
  let ledgeCache = new WeakMap();
  let floorBins = null;

  let lastFrameTs = 0;
  let lastScanTs = 0;
  let simTime = 0;
  let windX = 0.25;
  let mouseX = -9999;
  let mouseY = -9999;
  let mouseVx = 0;

  function ensureCanvas() {
    if (!canvas) {
      canvas = document.getElementById("winter-snow-canvas");
      if (canvas) ctx = canvas.getContext("2d");
    }
    if (!canvas || !ctx) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth;
    vh = window.innerHeight;
    if (canvas.width !== Math.floor(vw * dpr) || canvas.height !== Math.floor(vh * dpr)) {
      canvas.width = Math.floor(vw * dpr);
      canvas.height = Math.floor(vh * dpr);
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      floorBins = new Float32Array(Math.max(12, Math.ceil(vw / BIN_PX)));
      seedGentleDrift(floorBins, 12, 3.5);
    }
    return true;
  }

  function seedGentleDrift(bins, maxH, baseH) {
    const n = bins.length;
    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const edgeFade = Math.sin(t * Math.PI);
      const wave =
        0.55 +
        0.28 * Math.sin(t * 5.2 + p1) +
        0.17 * Math.cos(t * 9.7 + p2);
      bins[i] = Math.min(maxH, Math.max(0.5, baseH * wave * Math.pow(edgeFade, 0.45)));
    }
  }

  function spawnFlake(randomY = false) {
    const depth = 0.45 + Math.random() * 0.75;
    return {
      x: Math.random() * (vw + 80) - 40,
      y: randomY ? Math.random() * vh : -4 - Math.random() * 28,
      size: 1.4 + depth * 1.65,
      vy: 14 + depth * 22,
      swayAmp: 6 + Math.random() * 14,
      swayFreq: 0.4 + Math.random() * 0.9,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.35 + depth * 0.55,
      depth
    };
  }

  function initFlakes() {
    flakes = [];
    for (let i = 0; i < MAX_FLAKES; i++) {
      flakes.push(spawnFlake(true));
    }
    windParticles = [];
  }

  function scanLedges() {
    if (!vw || !vh) return;
    const found = [];

    const stageEl = document.getElementById("lyrics-stage");
    const stageVisible = !!(stageEl && !stageEl.classList.contains("hidden"));

    // When Lyrics Stage is open, skip background page ledges so snow never floats over lyrics
    const selectors = stageVisible
      ? [{ sel: ".transport-bar", maxH: 18, radius: 4, seed: 4.2 }]
      : [
          { sel: ".search-pill", maxH: 13, radius: 10, seed: 3.2 },
          { sel: ".nav-item.active", maxH: 10, radius: 8, seed: 2.6 },
          { sel: ".card", maxH: 14, radius: 12, seed: 3.4 },
          { sel: ".panel-box", maxH: 13, radius: 12, seed: 2.8 },
          { sel: ".transport-bar", maxH: 18, radius: 4, seed: 4.2 }
        ];

    const mainEl = document.querySelector(".main-view");
    const mainRect = mainEl ? mainEl.getBoundingClientRect() : null;

    for (const cfg of selectors) {
      const nodes = document.querySelectorAll(cfg.sel);
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        if (r.width < 48 || r.height < 18) continue;
        if (r.bottom < 0 || r.top > vh - 4 || r.right < 0 || r.left > vw) continue;

        let clipLeft = r.left + 4;
        let clipRight = r.right - 4;

        // Clip scrollable cards/panels strictly inside .main-view so snow never bleeds over the sidebar
        if (cfg.sel === ".card" || cfg.sel === ".panel-box") {
          if (mainRect) {
            if (r.top < mainRect.top + 8 || r.top > mainRect.bottom - 14) continue;
            clipLeft = Math.max(clipLeft, mainRect.left + 6);
            clipRight = Math.min(clipRight, mainRect.right - 6);
          }
        }

        const visibleW = clipRight - clipLeft;
        if (visibleW < 36) continue;

        const binCount = Math.max(8, Math.floor(visibleW / BIN_PX));
        let cached = ledgeCache.get(el);
        if (!cached || cached.bins.length !== binCount) {
          const bins = new Float32Array(binCount);
          seedGentleDrift(bins, cfg.maxH, cfg.seed);
          cached = { bins, maxH: cfg.maxH };
          ledgeCache.set(el, cached);
        }

        found.push({
          left: clipLeft,
          right: clipRight,
          top: r.top,
          width: visibleW,
          maxH: cfg.maxH,
          radius: cfg.radius,
          bins: cached.bins
        });
      }
    }
    ledges = found;
  }

  function depositSnow(bins, binIdx, amount, maxH) {
    const n = bins.length;
    const spread = 3;
    for (let d = -spread; d <= spread; d++) {
      const idx = binIdx + d;
      if (idx < 0 || idx >= n) continue;
      const w = Math.exp(-(d * d) / 4.2);
      const edgeT = idx / Math.max(1, n - 1);
      const edgeCap = maxH * Math.pow(Math.sin(edgeT * Math.PI), 0.35);
      bins[idx] = Math.min(edgeCap, bins[idx] + amount * w);
    }
  }

  function relaxAndErode(bins, maxH, dt, leftX, topY) {
    const n = bins.length;
    if (n < 3) return;

    // Gentle smoothing so drifts stay pillowy and organic
    const smoothRate = Math.min(0.28, dt * 1.4);
    for (let i = 1; i < n - 1; i++) {
      const avg = (bins[i - 1] + bins[i] + bins[i + 1]) / 3;
      bins[i] += (avg - bins[i]) * smoothRate;
    }
    // Taper ends smoothly
    bins[0] *= 0.94;
    bins[n - 1] *= 0.94;

    // Wind-swept redistribution & powder lift during gusts
    const gustStrength = Math.abs(windX);
    if (gustStrength > 0.38) {
      const dir = windX >= 0 ? 1 : -1;
      const shift = Math.min(0.16, (gustStrength - 0.35) * dt * 0.55);
      if (dir > 0) {
        for (let i = n - 2; i >= 1; i--) {
          const moved = bins[i] * shift * 0.25;
          bins[i] -= moved;
          bins[i + 1] = Math.min(maxH, bins[i + 1] + moved * 0.92);
        }
      } else {
        for (let i = 1; i < n - 1; i++) {
          const moved = bins[i] * shift * 0.25;
          bins[i] -= moved;
          bins[i - 1] = Math.min(maxH, bins[i - 1] + moved * 0.92);
        }
      }

      // Occasionally lift a tiny wind-blown powder pixel off a crest
      if (windParticles.length < 36 && Math.random() < gustStrength * dt * 2.2) {
        const pick = 2 + Math.floor(Math.random() * Math.max(1, n - 4));
        if (bins[pick] > 3.5) {
          bins[pick] = Math.max(1.0, bins[pick] - 0.55);
          windParticles.push({
            x: leftX + pick * BIN_PX,
            y: topY - bins[pick] - 1,
            vx: windX * (38 + Math.random() * 34),
            vy: -10 - Math.random() * 14,
            size: 1.4 + Math.random() * 1.2,
            life: 0.9 + Math.random() * 0.9,
            maxLife: 1.8
          });
        }
      }
    }

    // Gentle cursor breeze interaction
    if (Math.abs(mouseVx) > 2 && mouseY >= topY - maxH - 18 && mouseY <= topY + 12) {
      if (mouseX >= leftX && mouseX <= leftX + n * BIN_PX) {
        const idx = Math.floor((mouseX - leftX) / BIN_PX);
        for (let d = -2; d <= 2; d++) {
          const k = idx + d;
          if (k > 1 && k < n - 2 && bins[k] > 2.2) {
            bins[k] = Math.max(1.2, bins[k] - 0.8);
            if (windParticles.length < 44 && Math.random() < 0.5) {
              windParticles.push({
                x: leftX + k * BIN_PX,
                y: topY - bins[k],
                vx: mouseVx * 3.5 + (Math.random() - 0.5) * 18,
                vy: -18 - Math.random() * 18,
                size: 1.6 + Math.random() * 1.1,
                life: 0.75 + Math.random() * 0.5,
                maxLife: 1.25
              });
            }
          }
        }
      }
    }
  }

  function drawDrift(leftX, topY, width, bins) {
    const n = bins.length;
    if (n < 3) return;
    const step = width / (n - 1);

    // Main snowbank silhouette
    ctx.beginPath();
    ctx.moveTo(leftX, topY + 1.5);
    for (let i = 0; i < n; i++) {
      const px = leftX + i * step;
      const py = topY - bins[i];
      if (i === 0) {
        ctx.lineTo(px, py);
      } else {
        const prevX = leftX + (i - 1) * step;
        const prevY = topY - bins[i - 1];
        const midX = (prevX + px) * 0.5;
        const midY = (prevY + py) * 0.5;
        ctx.quadraticCurveTo(prevX, prevY, midX, midY);
      }
    }
    ctx.lineTo(leftX + width, topY + 1.5);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, topY - 16, 0, topY + 2);
    grad.addColorStop(0, "rgba(248, 251, 255, 0.94)");
    grad.addColorStop(0.7, "rgba(229, 237, 248, 0.9)");
    grad.addColorStop(1, "rgba(196, 212, 232, 0.76)");
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle crisp top highlight
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const px = leftX + i * step;
      const py = topY - bins[i];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function tick(ts) {
    if (!active) return;
    rafId = requestAnimationFrame(tick);

    if (document.hidden) {
      lastFrameTs = ts;
      return;
    }

    if (!ensureCanvas()) return;
    const dt = lastFrameTs ? Math.min(0.05, (ts - lastFrameTs) / 1000) : 0.016;
    lastFrameTs = ts;
    simTime += dt;

    if (ts - lastScanTs > 260) {
      scanLedges();
      lastScanTs = ts;
    }

    // Dual-harmonic gentle wind gusts (shifts smoothly left & right)
    windX =
      Math.sin(simTime * 0.24) * 0.48 +
      Math.sin(simTime * 0.67 + 1.4) * 0.28 +
      Math.cos(simTime * 0.11) * 0.16;

    ctx.clearRect(0, 0, vw, vh);

    // 1. Update & draw accumulated snowdrifts on UI ledges
    for (const ledge of ledges) {
      relaxAndErode(ledge.bins, ledge.maxH, dt, ledge.left, ledge.top);
      drawDrift(ledge.left, ledge.top, ledge.width, ledge.bins);
    }

    // 2. Subtle bottom viewport floor snowbank
    if (floorBins) {
      relaxAndErode(floorBins, 14, dt, 0, vh);
      drawDrift(0, vh, vw, floorBins);
    }

    // 3. Update & draw dreamy falling snow pixels
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      const prevY = f.y;
      const sway = Math.sin(simTime * f.swayFreq + f.phase) * f.swayAmp;
      f.x += (windX * 36 * f.depth + sway * 0.35) * dt;
      f.y += f.vy * dt;

      if (f.x < -20) f.x = vw + 16;
      else if (f.x > vw + 20) f.x = -16;

      let landed = false;

      // Check collision with UI ledges (only foreground/mid flakes land so background feels deep)
      if (f.depth > 0.62) {
        for (let j = 0; j < ledges.length; j++) {
          const l = ledges[j];
          if (f.x >= l.left && f.x <= l.right) {
            const bIdx = Math.min(
              l.bins.length - 1,
              Math.max(0, Math.floor(((f.x - l.left) / l.width) * (l.bins.length - 1)))
            );
            const surfaceY = l.top - l.bins[bIdx];
            if (prevY <= surfaceY + 3 && f.y >= surfaceY) {
              depositSnow(l.bins, bIdx, 0.55 + f.size * 0.18, l.maxH);
              flakes[i] = spawnFlake(false);
              landed = true;
              break;
            }
          }
        }
      }

      if (landed) continue;

      // Check collision with bottom floor
      if (f.y >= vh - 2) {
        if (floorBins) {
          const bIdx = Math.min(
            floorBins.length - 1,
            Math.max(0, Math.floor((f.x / Math.max(1, vw)) * (floorBins.length - 1)))
          );
          depositSnow(floorBins, bIdx, 0.45, 14);
        }
        flakes[i] = spawnFlake(false);
        continue;
      }

      // Draw crisp tiny snow pixel / soft square dot
      ctx.fillStyle = `rgba(236, 244, 255, ${f.alpha.toFixed(2)})`;
      const s = Math.round(f.size * 2) / 2;
      ctx.fillRect(Math.round(f.x), Math.round(f.y), s, s);
    }

    // 4. Update & draw windswept powder particles lifted off drifts
    for (let i = windParticles.length - 1; i >= 0; i--) {
      const p = windParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        windParticles.splice(i, 1);
        continue;
      }
      p.vx += windX * 22 * dt;
      p.vy += 26 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const a = Math.max(0, Math.min(0.85, (p.life / p.maxLife) * 0.85));
      ctx.fillStyle = `rgba(245, 250, 255, ${a.toFixed(2)})`;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }

    mouseVx *= 0.82;
  }

  function start() {
    if (active) return;
    if (!ensureCanvas()) return;
    active = true;
    canvas.classList.add("active");
    if (!flakes.length) initFlakes();
    scanLedges();
    lastFrameTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (canvas && ctx) {
      ctx.clearRect(0, 0, vw, vh);
      canvas.classList.remove("active");
    }
  }

  function syncTheme(themeName) {
    if (themeName === "WinterSnow") start();
    else stop();
  }

  window.addEventListener("resize", () => {
    if (active) {
      ensureCanvas();
      scanLedges();
    }
  });

  window.addEventListener(
    "mousemove",
    (e) => {
      if (!active) return;
      if (mouseX > -9000) mouseVx = e.clientX - mouseX;
      mouseX = e.clientX;
      mouseY = e.clientY;
    },
    { passive: true }
  );

  window.addEventListener(
    "scroll",
    () => {
      if (active) lastScanTs = 0;
    },
    true
  );

  function rescan() { if (active) lastScanTs = 0; }
  window.FreqWinterSnow = { syncTheme, start, stop, rescan };
})();
