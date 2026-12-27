(() => {
  const BASE_FLAKES = 148;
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
  let stars = [];
  let shootingStar = null;
  let nextShootingStarAt = 12;

  let ledges = [];
  let ledgeCache = new WeakMap();
  let floorBins = null;

  let bunny = null;
  let nextBunnyAt = 5.5;

  let weather = null;
  let weatherFetchedAt = 0;

  let lastFrameTs = 0;
  let lastScanTs = 0;
  let simTime = 0;
  let windX = 0.35;
  let mouseX = -9999;
  let mouseY = -9999;
  let mouseVx = 0;

  function getMoonPhaseInfo(date = new Date()) {
    const synodic = 29.530588853;
    const epochMs = Date.UTC(2000, 0, 6, 18, 14, 0);
    const days = (date.getTime() - epochMs) / 86400000;
    let phase = (days % synodic) / synodic;
    if (phase < 0) phase += 1;

    let name = "New Moon";
    if (phase < 0.03 || phase >= 0.97) name = "New Moon";
    else if (phase < 0.22) name = "Waxing Crescent";
    else if (phase < 0.28) name = "First Quarter";
    else if (phase < 0.47) name = "Waxing Gibbous";
    else if (phase < 0.53) name = "Full Moon";
    else if (phase < 0.72) name = "Waning Gibbous";
    else if (phase < 0.78) name = "Last Quarter";
    else name = "Waning Crescent";

    return { phase, name };
  }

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
      seedGentleDrift(floorBins, 15, 4.2);
      initStars();
    }
    return true;
  }

  function initStars() {
    stars = [];
    const count = Math.min(36, Math.max(18, Math.floor(vw / 42)));
    for (let i = 0; i < count; i++) {
      stars.push({
        x: Math.random() * vw,
        y: 12 + Math.random() * Math.min(220, vh * 0.34),
        r: 0.7 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        speed: 1.1 + Math.random() * 2.1
      });
    }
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
      bins[i] = Math.min(maxH, Math.max(0.8, baseH * wave * Math.pow(edgeFade, 0.42)));
    }
  }

  function spawnFlake(randomY = false) {
    const depth = 0.42 + Math.random() * 0.85;
    const snowBoost = weather?.is_snowing ? 1.22 : 1.0;
    return {
      x: Math.random() * (vw + 100) - 50,
      y: randomY ? Math.random() * vh : -4 - Math.random() * 26,
      size: 1.5 + depth * 1.8,
      vy: (20 + depth * 28) * snowBoost,
      swayAmp: 8 + Math.random() * 16,
      swayFreq: 0.55 + Math.random() * 1.05,
      phase: Math.random() * Math.PI * 2,
      alpha: 0.38 + depth * 0.56,
      depth
    };
  }

  function initFlakes() {
    flakes = [];
    const total = weather?.is_snowing ? Math.round(BASE_FLAKES * 1.3) : BASE_FLAKES;
    for (let i = 0; i < total; i++) {
      flakes.push(spawnFlake(true));
    }
    windParticles = [];
  }

  function scanLedges() {
    if (!vw || !vh) return;
    const found = [];

    const stageEl = document.getElementById("lyrics-stage");
    const stageVisible = !!(stageEl && !stageEl.classList.contains("hidden"));

    const selectors = stageVisible
      ? [{ sel: ".transport-bar", maxH: 20, radius: 4, seed: 5.2 }]
      : [
          { sel: ".search-pill", maxH: 15, radius: 10, seed: 4.0 },
          { sel: ".nav-item.active", maxH: 11, radius: 8, seed: 3.0 },
          { sel: ".card-art", maxH: 14, radius: 10, seed: 3.8 },
          { sel: ".panel-box", maxH: 14, radius: 12, seed: 3.2 },
          { sel: ".transport-bar", maxH: 20, radius: 4, seed: 5.5 }
        ];

    const mainEl = document.querySelector(".main-view");
    const mainRect = mainEl ? mainEl.getBoundingClientRect() : null;

    for (const cfg of selectors) {
      const nodes = document.querySelectorAll(cfg.sel);
      for (const el of nodes) {
        const r = el.getBoundingClientRect();
        if (r.width < 44 || r.height < 18) continue;
        if (r.bottom < 0 || r.top > vh - 4 || r.right < 0 || r.left > vw) continue;

        let clipLeft = r.left + 3;
        let clipRight = r.right - 3;

        if (cfg.sel === ".card-art" || cfg.sel === ".panel-box") {
          if (mainRect) {
            if (r.top < mainRect.top + 8 || r.top > mainRect.bottom - 14) continue;
            clipLeft = Math.max(clipLeft, mainRect.left + 6);
            clipRight = Math.min(clipRight, mainRect.right - 6);
          }
        }

        const visibleW = clipRight - clipLeft;
        if (visibleW < 34) continue;

        const binCount = Math.max(8, Math.floor(visibleW / BIN_PX));
        let cached = ledgeCache.get(el);
        if (!cached || cached.bins.length !== binCount) {
          const bins = new Float32Array(binCount);
          seedGentleDrift(bins, cfg.maxH, cfg.seed);
          cached = { bins, maxH: cfg.maxH };
          ledgeCache.set(el, cached);
        }

        found.push({
          sel: cfg.sel,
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
      const w = Math.exp(-(d * d) / 4.4);
      const edgeT = idx / Math.max(1, n - 1);
      const edgeCap = maxH * Math.pow(Math.sin(edgeT * Math.PI), 0.32);
      bins[idx] = Math.min(edgeCap, bins[idx] + amount * w);
    }
  }

  function spawnPowderPuff(x, y, dirX, count = 4) {
    for (let i = 0; i < count; i++) {
      if (windParticles.length >= 64) break;
      windParticles.push({
        x: x + (Math.random() - 0.5) * 8,
        y: y - Math.random() * 3,
        vx: dirX * (16 + Math.random() * 28) + (Math.random() - 0.5) * 24,
        vy: -16 - Math.random() * 24,
        size: 1.5 + Math.random() * 1.3,
        life: 0.65 + Math.random() * 0.55,
        maxLife: 1.2
      });
    }
  }

  function relaxAndErode(bins, maxH, dt, leftX, topY) {
    const n = bins.length;
    if (n < 3) return;

    const smoothRate = Math.min(0.3, dt * 1.7);
    for (let i = 1; i < n - 1; i++) {
      const avg = (bins[i - 1] + bins[i] + bins[i + 1]) / 3;
      bins[i] += (avg - bins[i]) * smoothRate;
    }
    bins[0] *= 0.93;
    bins[n - 1] *= 0.93;

    const gustStrength = Math.abs(windX);
    if (gustStrength > 0.34) {
      const dir = windX >= 0 ? 1 : -1;
      const shift = Math.min(0.22, (gustStrength - 0.3) * dt * 0.85);
      if (dir > 0) {
        for (let i = n - 2; i >= 1; i--) {
          const moved = bins[i] * shift * 0.32;
          bins[i] -= moved;
          bins[i + 1] = Math.min(maxH, bins[i + 1] + moved * 0.93);
        }
      } else {
        for (let i = 1; i < n - 1; i++) {
          const moved = bins[i] * shift * 0.32;
          bins[i] -= moved;
          bins[i - 1] = Math.min(maxH, bins[i - 1] + moved * 0.93);
        }
      }

      if (windParticles.length < 56 && Math.random() < gustStrength * dt * 3.4) {
        const pick = 2 + Math.floor(Math.random() * Math.max(1, n - 4));
        if (bins[pick] > 3.2) {
          bins[pick] = Math.max(1.2, bins[pick] - 0.6);
          windParticles.push({
            x: leftX + pick * BIN_PX,
            y: topY - bins[pick] - 1,
            vx: windX * (48 + Math.random() * 42),
            vy: -12 - Math.random() * 16,
            size: 1.5 + Math.random() * 1.2,
            life: 0.85 + Math.random() * 0.9,
            maxLife: 1.75
          });
        }
      }
    }

    if (Math.abs(mouseVx) > 2 && mouseY >= topY - maxH - 18 && mouseY <= topY + 12) {
      if (mouseX >= leftX && mouseX <= leftX + n * BIN_PX) {
        const idx = Math.floor((mouseX - leftX) / BIN_PX);
        for (let d = -2; d <= 2; d++) {
          const k = idx + d;
          if (k > 1 && k < n - 2 && bins[k] > 2.0) {
            bins[k] = Math.max(1.0, bins[k] - 0.9);
            spawnPowderPuff(leftX + k * BIN_PX, topY - bins[k], Math.sign(mouseVx) || 1, 1);
          }
        }
      }
    }
  }

  function drawDrift(leftX, topY, width, bins) {
    const n = bins.length;
    if (n < 3) return;
    const step = width / (n - 1);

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

    const grad = ctx.createLinearGradient(0, topY - 18, 0, topY + 2);
    grad.addColorStop(0, "rgba(250, 253, 255, 0.95)");
    grad.addColorStop(0.68, "rgba(229, 238, 249, 0.91)");
    grad.addColorStop(1, "rgba(192, 210, 232, 0.78)");
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const px = leftX + i * step;
      const py = topY - bins[i];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.76)";
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function drawMoonAndWeather() {
    if (vw < 480) return;
    const stageEl = document.getElementById("lyrics-stage");
    if (stageEl && !stageEl.classList.contains("hidden")) return;
    const { phase, name } = getMoonPhaseInfo(new Date());
    const cx = vw - 36;
    const cy = 78;
    const r = 17;

    ctx.save();
    const glow = ctx.createRadialGradient(cx, cy, r * 0.4, cx, cy, r * 2.5);
    glow.addColorStop(0, "rgba(226, 239, 255, 0.24)");
    glow.addColorStop(1, "rgba(226, 239, 255, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(18, 24, 38, 0.88)";
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.clip();

    const waxing = phase <= 0.5;
    const k = Math.cos(phase * Math.PI * 2);

    ctx.fillStyle = "#f4f7fc";
    ctx.beginPath();
    ctx.arc(cx, cy, r, waxing ? -Math.PI / 2 : Math.PI / 2, waxing ? Math.PI / 2 : -Math.PI / 2);
    ctx.fill();

    const rx = Math.max(0.5, Math.abs(k) * r);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2);
    const gibbous = phase > 0.25 && phase < 0.75;
    ctx.fillStyle = gibbous ? "#f4f7fc" : "rgba(18, 24, 38, 0.92)";
    ctx.fill();

    ctx.fillStyle = "rgba(155, 175, 205, 0.22)";
    ctx.beginPath();
    ctx.arc(cx - 4, cy - 3, 3.2, 0, Math.PI * 2);
    ctx.arc(cx + 5, cy + 4, 2.4, 0, Math.PI * 2);
    ctx.arc(cx + 2, cy - 7, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(220, 236, 255, 0.32)";
    ctx.lineWidth = 1;
    ctx.stroke();

    const line1 = weather ? `${weather.temp_f}°F • ${weather.condition}` : name;
    const line2 = weather ? name : "";

    ctx.font = "600 10.5px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "right";
    ctx.fillStyle = "rgba(226, 238, 255, 0.78)";
    ctx.fillText(line1, vw - 18, cy + r + 15);
    if (line2) {
      ctx.font = "500 9.5px 'Segoe UI', system-ui, sans-serif";
      ctx.fillStyle = "rgba(165, 188, 218, 0.65)";
      ctx.fillText(line2, vw - 18, cy + r + 27);
    }
    ctx.restore();
  }

  function updateAndDrawBunny(dt) {
    const barLedge = ledges.find((l) => l.sel === ".transport-bar");
    if (!barLedge) {
      bunny = null;
      return;
    }

    if (!bunny) {
      if (simTime >= nextBunnyAt) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        bunny = {
          x: dir === 1 ? barLedge.left - 18 : barLedge.right + 18,
          dir,
          hopPhase: 0,
          pauseTimer: 0,
          wiggleTime: 0,
          hopsUntilPause: 3 + Math.floor(Math.random() * 4)
        };
      }
      return;
    }

    let jumpOffset = 0;
    if (bunny.pauseTimer > 0) {
      bunny.pauseTimer -= dt;
      bunny.wiggleTime += dt;
    } else {
      bunny.hopPhase += dt * 2.75;
      bunny.x += bunny.dir * 54 * dt;
      jumpOffset = Math.sin(Math.min(1, bunny.hopPhase) * Math.PI) * 14;

      if (bunny.hopPhase >= 1) {
        bunny.hopPhase = 0;
        bunny.hopsUntilPause -= 1;
        const bIdx = Math.min(
          barLedge.bins.length - 1,
          Math.max(0, Math.floor(((bunny.x - barLedge.left) / Math.max(1, barLedge.width)) * (barLedge.bins.length - 1)))
        );
        const snowY = barLedge.top - (barLedge.bins[bIdx] || 4);
        spawnPowderPuff(bunny.x, snowY, -bunny.dir, 5);

        if (bunny.hopsUntilPause <= 0 && bunny.x > barLedge.left + 90 && bunny.x < barLedge.right - 90) {
          bunny.pauseTimer = 1.4 + Math.random() * 1.4;
          bunny.wiggleTime = 0;
          bunny.hopsUntilPause = 4 + Math.floor(Math.random() * 4);
        }
      }
    }

    if (
      (bunny.dir === 1 && bunny.x > barLedge.right + 28) ||
      (bunny.dir === -1 && bunny.x < barLedge.left - 28)
    ) {
      bunny = null;
      nextBunnyAt = simTime + 11 + Math.random() * 10;
      return;
    }

    const bIdx = Math.min(
      barLedge.bins.length - 1,
      Math.max(0, Math.floor(((bunny.x - barLedge.left) / Math.max(1, barLedge.width)) * (barLedge.bins.length - 1)))
    );
    const groundY = barLedge.top - (barLedge.bins[bIdx] || 4) + 1;
    const by = groundY - jumpOffset;
    const earWiggle = bunny.pauseTimer > 0 ? Math.sin(bunny.wiggleTime * 11) * 0.24 : -jumpOffset * 0.015;

    ctx.save();
    ctx.translate(bunny.x, by);
    ctx.scale(bunny.dir, 1);

    ctx.fillStyle = "rgba(110, 138, 175, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, jumpOffset + 1, Math.max(4, 8 - jumpOffset * 0.22), 2.2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(-8.5, -5.5, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f4f8ff";
    ctx.beginPath();
    ctx.ellipse(-1, -6.5, 8.2, 5.8, jumpOffset > 2 ? -0.18 : 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e6eef9";
    ctx.beginPath();
    ctx.ellipse(-4.5, -1.6, 3.2, 1.8, 0, 0, Math.PI * 2);
    ctx.ellipse(4.8, -1.8, 2.4, 1.6, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(6.2, -11.2, 4.9, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(3.8, -15.2);
    ctx.rotate(-0.22 + earWiggle * 0.7);
    ctx.fillStyle = "#e5eefb";
    ctx.beginPath();
    ctx.ellipse(0, -4.4, 1.8, 5.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.translate(5.5, -15.5);
    ctx.rotate(-0.08 + earWiggle);
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(0, -4.7, 1.9, 5.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f9b4c4";
    ctx.beginPath();
    ctx.ellipse(0, -4.4, 0.9, 3.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.fillStyle = "#141a26";
    ctx.beginPath();
    ctx.arc(8.1, -11.8, 1.15, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f48aa4";
    ctx.beginPath();
    ctx.arc(10.8, -10.6, 1.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawSkyActivity(dt) {
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const a = 0.14 + 0.24 * (0.5 + 0.5 * Math.sin(simTime * s.speed + s.phase));
      ctx.fillStyle = `rgba(220, 236, 255, ${a.toFixed(2)})`;
      ctx.fillRect(Math.round(s.x), Math.round(s.y), s.r, s.r);
    }

    if (!shootingStar && simTime >= nextShootingStarAt) {
      shootingStar = {
        x: vw * (0.25 + Math.random() * 0.55),
        y: 20 + Math.random() * 90,
        vx: -260 - Math.random() * 140,
        vy: 65 + Math.random() * 55,
        life: 0.75,
        maxLife: 0.75
      };
      nextShootingStarAt = simTime + 20 + Math.random() * 18;
    }
    if (shootingStar) {
      shootingStar.life -= dt;
      shootingStar.x += shootingStar.vx * dt;
      shootingStar.y += shootingStar.vy * dt;
      if (shootingStar.life <= 0) {
        shootingStar = null;
      } else {
        const a = Math.sin((shootingStar.life / shootingStar.maxLife) * Math.PI) * 0.75;
        ctx.save();
        const grad = ctx.createLinearGradient(
          shootingStar.x,
          shootingStar.y,
          shootingStar.x - shootingStar.vx * 0.14,
          shootingStar.y - shootingStar.vy * 0.14
        );
        grad.addColorStop(0, `rgba(240, 248, 255, ${a.toFixed(2)})`);
        grad.addColorStop(1, "rgba(125, 211, 252, 0)");
        ctx.strokeStyle = grad;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(shootingStar.x, shootingStar.y);
        ctx.lineTo(
          shootingStar.x - shootingStar.vx * 0.14,
          shootingStar.y - shootingStar.vy * 0.14
        );
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  async function refreshWeather() {
    const now = Date.now();
    if (now - weatherFetchedAt < 20 * 60 * 1000) return;
    weatherFetchedAt = now;
    const inv = window.__TAURI__?.core?.invoke;
    if (!inv) return;
    try {
      const wx = await inv("get_local_weather");
      if (wx && typeof wx.temp_f === "number") {
        weather = wx;
        if (active && weather.is_snowing && flakes.length < Math.round(BASE_FLAKES * 1.25)) {
          initFlakes();
        }
      }
    } catch {
      // Silent fallback: moon phase still renders accurately without network weather
    }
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

    if (ts - lastScanTs > 240) {
      scanLedges();
      lastScanTs = ts;
    }

    const windScale = weather ? Math.min(1.5, Math.max(0.85, weather.wind_mph / 9.0)) : 1.05;
    windX =
      (Math.sin(simTime * 0.31) * 0.56 +
        Math.sin(simTime * 0.82 + 1.4) * 0.34 +
        Math.cos(simTime * 0.15) * 0.2) *
      windScale;

    ctx.clearRect(0, 0, vw, vh);

    drawSkyActivity(dt);
    drawMoonAndWeather();

    for (const ledge of ledges) {
      relaxAndErode(ledge.bins, ledge.maxH, dt, ledge.left, ledge.top);
      drawDrift(ledge.left, ledge.top, ledge.width, ledge.bins);
    }

    if (floorBins) {
      relaxAndErode(floorBins, 15, dt, 0, vh);
      drawDrift(0, vh, vw, floorBins);
    }

    updateAndDrawBunny(dt);

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      const prevY = f.y;
      const sway = Math.sin(simTime * f.swayFreq + f.phase) * f.swayAmp;
      f.x += (windX * 48 * f.depth + sway * 0.45) * dt;
      f.y += f.vy * dt;

      if (f.x < -24) f.x = vw + 20;
      else if (f.x > vw + 24) f.x = -20;

      let landed = false;

      if (f.depth > 0.55) {
        for (let j = 0; j < ledges.length; j++) {
          const l = ledges[j];
          if (f.x >= l.left && f.x <= l.right) {
            const bIdx = Math.min(
              l.bins.length - 1,
              Math.max(0, Math.floor(((f.x - l.left) / l.width) * (l.bins.length - 1)))
            );
            const surfaceY = l.top - l.bins[bIdx];
            if (prevY <= surfaceY + 4 && f.y >= surfaceY) {
              depositSnow(l.bins, bIdx, 0.95 + f.size * 0.28, l.maxH);
              flakes[i] = spawnFlake(false);
              landed = true;
              break;
            }
          }
        }
      }

      if (landed) continue;

      if (f.y >= vh - 2) {
        if (floorBins) {
          const bIdx = Math.min(
            floorBins.length - 1,
            Math.max(0, Math.floor((f.x / Math.max(1, vw)) * (floorBins.length - 1)))
          );
          depositSnow(floorBins, bIdx, 0.7, 15);
        }
        flakes[i] = spawnFlake(false);
        continue;
      }

      ctx.fillStyle = `rgba(240, 247, 255, ${f.alpha.toFixed(2)})`;
      const s = Math.round(f.size * 2) / 2;
      ctx.fillRect(Math.round(f.x), Math.round(f.y), s, s);
    }

    for (let i = windParticles.length - 1; i >= 0; i--) {
      const p = windParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        windParticles.splice(i, 1);
        continue;
      }
      p.vx += windX * 26 * dt;
      p.vy += 32 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const a = Math.max(0, Math.min(0.88, (p.life / p.maxLife) * 0.88));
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
    if (!stars.length) initStars();
    scanLedges();
    refreshWeather();
    lastFrameTs = 0;
    rafId = requestAnimationFrame(tick);
  }

  function stop() {
    active = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    bunny = null;
    shootingStar = null;
    if (canvas && ctx) {
      ctx.clearRect(0, 0, vw, vh);
      canvas.classList.remove("active");
    }
  }

  function syncTheme(themeName) {
    if (themeName === "WinterSnow") start();
    else stop();
  }

  function rescan() {
    if (active) lastScanTs = 0;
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

  window.FreqWinterSnow = { syncTheme, start, stop, rescan };
})();
