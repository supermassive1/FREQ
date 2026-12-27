(() => {
  const BASE_FLAKES = 195;
  const BIN_PX = 5;
  const MOON_CYCLE_SEC = 105; // Full scenic moonrise-to-moonset pass

  let canvas = null;
  let ctx = null;
  let bgCanvas = null;
  let bgCtx = null;
  let rafId = null;
  let active = false;
  let dpr = 1;
  let vw = 0;
  let vh = 0;
  let nearFlakeSprite = null;

  function getNearFlakeSprite() {
    if (nearFlakeSprite) return nearFlakeSprite;
    const size = 48;
    const half = size / 2;
    const off = document.createElement("canvas");
    off.width = size;
    off.height = size;
    const octx = off.getContext("2d");
    if (octx) {
      const g = octx.createRadialGradient(half, half, 0.8, half, half, half);
      g.addColorStop(0, "rgba(248, 252, 255, 1)");
      g.addColorStop(0.55, "rgba(226, 240, 255, 0.5)");
      g.addColorStop(1, "rgba(210, 232, 255, 0)");
      octx.fillStyle = g;
      octx.beginPath();
      octx.arc(half, half, half, 0, Math.PI * 2);
      octx.fill();
    }
    nearFlakeSprite = off;
    return nearFlakeSprite;
  }

  let flakes = [];
  let windParticles = [];
  let snowClouds = [];
  let chimneySmoke = [];
  let nextSmokeAt = 0;
  let iceShards = [];
  let fallingIcicles = [];
  let stars = [];
  let clouds = [];
  let shootingStar = null;
  let nextShootingStarAt = 10;

  let ledges = [];
  let icicleHosts = [];
  let ledgeCache = new WeakMap();
  let icicleCache = new WeakMap();
  let floorBins = null;

  let bunny = null;
  let nextBunnyAt = 2.0;
  let lastOutcome = null;

  let snowman = null;
  let rollingBalls = [];

  let owlPerches = [];
  let owl = null;
  let nextOwlAt = 4.2;
  let owlVisitCount = 0;
  let lastOwlPerchKey = "";
  let owlHangoutCooldown = 0;

  let cabinHitRect = null;
  let cabinBeaconTimer = 0;
  let cabinHovered = false;
  let forceOwlBunnyCabinVisit = false;

  let musicNotes = [];
  let nextMusicNoteAt = 0;
  let brandJammingActive = false;

  let mountainHikers = null;
  let nextHikersAt = 8.5;
  let summitFlag = null;

  let nextSnowmanIcicleAt = 13.0;

  // Lyrics Stage musical cast & smooth carousel snow-tracking state
  let isStageMode = false;
  let stageArtPerch = null;
  let fastScanUntil = 0;
  let snowCouple = { blend: 0, noteTimer: 0.7, spawnedPuff: false };
  let bunnyFamily = { blend: 0, noteTimer: 0.5, burrowX: 0, puffsDone: [false, false, false, false] };
  let blackBird = null;
  let nextStageBirdNoteAt = 0;

  let moonProgress = 0.16; // Starts gently rising on the left-upper sky
  let lastMoonX = 0.2;

  let weatherRegion = "";
  let weather = null;
  let weatherFetchedAt = 0;
  let readoutBound = false;
  let lastHudKey = "";

  let lastFrameTs = 0;
  let lastScanTs = 0;
  let simTime = 0;
  let windX = 0.35;
  let mouseX = -9999;
  let mouseY = -9999;
  let mouseVx = 0;
  let targetParallaxX = 0;
  let parallaxX = 0;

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

  function renderMoonIconSvg(phase) {
    const r = 7.5;
    const cx = 9;
    const cy = 9;
    const waxing = phase <= 0.5;
    const k = Math.cos(phase * Math.PI * 2);
    const rx = Math.max(0.4, Math.abs(k) * r).toFixed(2);
    const gibbous = phase > 0.25 && phase < 0.75;
    const litHalf = waxing
      ? `M ${cx} ${cy - r} A ${r} ${r} 0 0 1 ${cx} ${cy + r} Z`
      : `M ${cx} ${cy - r} A ${r} ${r} 0 0 0 ${cx} ${cy + r} Z`;
    const innerFill = gibbous ? "#f4f8ff" : "#151d2e";
    return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <defs><clipPath id="ws-m-clip"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath></defs>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="#151d2e"/>
      <g clip-path="url(#ws-m-clip)">
        <path d="${litHalf}" fill="#f4f8ff"/>
        <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${r}" fill="${innerFill}"/>
      </g>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(220,236,255,0.45)" stroke-width="0.9"/>
    </svg>`;
  }

  function onReadoutClick() {
    if (!active) return;
    window.dispatchEvent(new CustomEvent("freq-open-weather-settings"));
  }

  function syncWeatherRegion(regionCode) {
    const next = String(regionCode || "").trim();
    if (next === weatherRegion) return;
    weatherRegion = next;
    weather = null;
    weatherFetchedAt = 0;
    lastHudKey = "";
    if (active) {
      if (weatherRegion) refreshWeather();
      syncTopBarReadout(true);
    }
  }

  function syncTopBarReadout(visible) {
    const wrap = document.getElementById("winter-sky-readout");
    if (!wrap) return;
    if (!visible) {
      if (readoutBound) {
        wrap.removeEventListener("click", onReadoutClick);
        readoutBound = false;
      }
      wrap.classList.remove("weather-clickable");
      if (document.body.dataset.theme !== "IslandLife") {
        wrap.removeAttribute("title");
        wrap.classList.add("hidden");
      }
      lastHudKey = "";
      return;
    }
    if (!readoutBound) {
      wrap.addEventListener("click", onReadoutClick);
      readoutBound = true;
    }
    wrap.classList.add("weather-clickable");

    const { phase, name } = getMoonPhaseInfo(new Date());
    let primary = name;
    let secondary = "Winter Sky · Set Region";
    if (weatherRegion) {
      if (weather && typeof weather.temp_f === "number") {
        primary = `${weather.temp_f}°F · ${weather.condition}`;
        secondary = weather.city ? `${weather.city} · ${name}` : name;
      } else {
        primary = "Loading weather...";
        secondary = name;
      }
    }
    wrap.setAttribute(
      "title",
      weatherRegion
        ? `Regional weather (${weather?.city || weatherRegion}) — click to change or turn off in Settings`
        : "Optional regional weather is off — click to choose a region in Settings"
    );

    const key = `${primary}|${secondary}|${Math.round(phase * 100)}`;
    wrap.classList.remove("hidden");
    if (key === lastHudKey) return;
    lastHudKey = key;

    const iconEl = document.getElementById("ws-moon-icon");
    const priEl = document.getElementById("ws-sky-primary");
    const secEl = document.getElementById("ws-sky-secondary");
    if (iconEl) iconEl.innerHTML = renderMoonIconSvg(phase);
    if (priEl) priEl.textContent = primary;
    if (secEl) secEl.textContent = secondary;
  }

  function ensureCanvas() {
    if (!canvas) {
      canvas = document.getElementById("winter-snow-canvas");
      if (canvas) ctx = canvas.getContext("2d");
    }
    if (!bgCanvas) {
      bgCanvas = document.getElementById("winter-snow-bg-canvas");
      if (!bgCanvas && document.body) {
        bgCanvas = document.createElement("canvas");
        bgCanvas.id = "winter-snow-bg-canvas";
        bgCanvas.className = "winter-snow-bg-canvas";
        bgCanvas.setAttribute("aria-hidden", "true");
        document.body.insertBefore(bgCanvas, document.body.firstChild);
      }
      if (bgCanvas) bgCtx = bgCanvas.getContext("2d");
    }
    if (!canvas || !ctx || !bgCanvas || !bgCtx) return false;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    vw = window.innerWidth;
    vh = window.innerHeight;
    const tw = Math.floor(vw * dpr);
    const th = Math.floor(vh * dpr);
    if (canvas.width !== tw || canvas.height !== th || bgCanvas.width !== tw || bgCanvas.height !== th) {
      canvas.width = tw;
      canvas.height = th;
      canvas.style.width = `${vw}px`;
      canvas.style.height = `${vh}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      bgCanvas.width = tw;
      bgCanvas.height = th;
      bgCanvas.style.width = `${vw}px`;
      bgCanvas.style.height = `${vh}px`;
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

      floorBins = new Float32Array(Math.max(12, Math.ceil(vw / BIN_PX)));
      seedGentleDrift(floorBins, 22, 9.0);
      initStars();
      initClouds();
    }
    return true;
  }

  function initStars() {
    stars = [];
    const count = Math.min(68, Math.max(30, Math.floor(vw / 24)));
    for (let i = 0; i < count; i++) {
      const depth = 0.2 + Math.random() * 0.8;
      stars.push({
        x: Math.random() * vw,
        y: 8 + Math.random() * Math.min(280, vh * 0.42),
        r: 0.65 + depth * 1.15,
        depth,
        sparkle: Math.random() < 0.22,
        phase: Math.random() * Math.PI * 2,
        speed: 0.9 + Math.random() * 2.2
      });
    }
  }

  function createCloud(randomX = true) {
    const depth = 0.32 + Math.random() * 0.58;
    const width = 125 + Math.random() * 145;
    const puffCount = 4 + Math.floor(Math.random() * 3);
    const puffs = [];
    for (let i = 0; i < puffCount; i++) {
      const t = puffCount === 1 ? 0.5 : i / (puffCount - 1);
      const arch = Math.sin(t * Math.PI);
      puffs.push({
        ox: (t - 0.5) * width * 0.76 + (Math.random() - 0.5) * 14,
        oy: -arch * (11 + Math.random() * 10) + (Math.random() - 0.5) * 5,
        rx: 26 + arch * 24 + Math.random() * 12,
        ry: 13 + arch * 12 + Math.random() * 6
      });
    }
    return {
      x: randomX ? Math.random() * (vw + 260) - 130 : -width * 0.7 - Math.random() * 90,
      y: 20 + Math.random() * Math.min(115, vh * 0.17),
      width,
      depth,
      speed: 5.5 + depth * 10.5,
      alpha: 0.08 + depth * 0.09,
      puffs
    };
  }

  function initClouds() {
    clouds = [];
    const count = Math.min(7, Math.max(4, Math.floor(vw / 230)));
    for (let i = 0; i < count; i++) {
      clouds.push(createCloud(true));
    }
  }

  function seedGentleDrift(bins, maxH, baseH, organic = false) {
    const n = bins.length;
    const p1 = Math.random() * Math.PI * 2;
    const p2 = Math.random() * Math.PI * 2;
    if (!organic) {
      for (let i = 0; i < n; i++) {
        const t = i / Math.max(1, n - 1);
        const edgeFade = Math.sin(t * Math.PI);
        const wave =
          0.58 +
          0.26 * Math.sin(t * 5.2 + p1) +
          0.16 * Math.cos(t * 9.7 + p2);
        bins[i] = Math.min(maxH, Math.max(1.2, baseH * wave * Math.pow(edgeFade, 0.36)));
      }
      return;
    }

    // Organic per-card snow profile: distinct snow depths, wind-sculpted slopes, and natural mounds
    const depthMult = 0.36 + Math.random() * 1.18; // ranges from light frost dusting to cozy pillowy drift
    const peakCenter = 0.22 + Math.random() * 0.56; // off-center wind-blown peak
    const skewSlope = (Math.random() - 0.5) * 0.55;
    const freq1 = 3.2 + Math.random() * 3.6;
    const freq2 = 7.4 + Math.random() * 5.2;
    const hasDip = Math.random() < 0.45;
    const dipPos = 0.28 + Math.random() * 0.44;
    for (let i = 0; i < n; i++) {
      const t = i / Math.max(1, n - 1);
      const edgeFade = Math.pow(Math.sin(t * Math.PI), 0.32 + Math.random() * 0.08);
      const distPeak = Math.abs(t - peakCenter);
      const mound = 0.65 + 0.58 * Math.exp(-(distPeak * distPeak) / 0.14);
      const tilt = 1 + (t - 0.5) * skewSlope;
      const wave = 0.72 + 0.24 * Math.sin(t * freq1 + p1) + 0.14 * Math.cos(t * freq2 + p2);
      const dip = hasDip ? 1 - 0.34 * Math.exp(-Math.pow(t - dipPos, 2) / 0.03) : 1;
      const val = baseH * depthMult * mound * tilt * wave * dip * edgeFade;
      bins[i] = Math.min(maxH, Math.max(0.75, val));
    }
  }

  function spawnFlake(randomY = false) {
    const roll = Math.random();
    let layer = "mid";
    let depth = 0.72;
    if (roll < 0.32) {
      layer = "far";
      depth = 0.24 + Math.random() * 0.24;
    } else if (roll < 0.82) {
      layer = "mid";
      depth = 0.56 + Math.random() * 0.42;
    } else {
      layer = "near";
      depth = 1.18 + Math.random() * 0.52;
    }

    const snowBoost = weather?.is_snowing ? 1.25 : 1.0;

    let x = Math.random() * (vw + 120) - 60;
    const barLedge = ledges.find((l) => l.sel === ".transport-bar");
    const groundCeiling = barLedge ? Math.max(80, barLedge.top - 12) : vh;
    let y = randomY ? Math.random() * groundCeiling : -6 - Math.random() * 28;

    // Frequently spawn new snow directly from the undersides of passing winter clouds
    if (!randomY && clouds.length > 0 && Math.random() < 0.64) {
      const c = clouds[Math.floor(Math.random() * clouds.length)];
      const cx = c.x + parallaxX * 14 * c.depth;
      x = cx + (Math.random() - 0.5) * c.width * 0.82;
      y = c.y + 8 + Math.random() * 14;
    }

    const size =
      layer === "far"
        ? 1.0 + depth * 1.4
        : layer === "mid"
          ? 1.5 + depth * 1.9
          : 2.8 + (depth - 1.0) * 3.4;

    const alpha =
      layer === "far"
        ? 0.18 + depth * 0.44
        : layer === "mid"
          ? 0.48 + depth * 0.46
          : 0.34 + Math.random() * 0.3;

    return {
      x,
      y,
      layer,
      depth,
      size,
      vy: (16 + depth * 31) * snowBoost,
      swayAmp: 7 + Math.random() * 18,
      swayFreq: 0.5 + Math.random() * 1.05,
      phase: Math.random() * Math.PI * 2,
      alpha
    };
  }

  function initFlakes() {
    flakes = [];
    const total = weather?.is_snowing ? Math.round(BASE_FLAKES * 1.28) : BASE_FLAKES;
    for (let i = 0; i < total; i++) {
      flakes.push(spawnFlake(true));
    }
    windParticles = [];
    iceShards = [];
    fallingIcicles = [];
  }

  function buildIcicleSet(width, isSearch) {
    const spacing = isSearch ? 26 : 22;
    const count = Math.min(isSearch ? 16 : 9, Math.max(3, Math.floor(width / spacing)));
    const list = [];
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : (i + 0.5) / count;
      const jitter = (Math.random() - 0.5) * (0.45 / count);
      const frac = Math.min(0.95, Math.max(0.05, t + jitter));
      const maxLen = isSearch
        ? 10 + Math.random() * 14
        : 11 + Math.random() * 17;
      const startHanging = Math.random() < 0.65;
      list.push({
        frac,
        len: startHanging ? maxLen * (0.55 + Math.random() * 0.45) : 1.5 + Math.random() * 4,
        maxLen,
        baseWidth: 2.3 + Math.random() * 2.1,
        growRate: 1.4 + Math.random() * 1.7,
        state: startHanging ? "hanging" : "growing",
        timer: startHanging ? 3.5 + Math.random() * 14 : 0,
        wigglePhase: Math.random() * Math.PI * 2,
        wiggleDur: 0.72 + Math.random() * 0.42,
        wiggleElapsed: 0,
        glintPhase: Math.random() * Math.PI * 2
      });
    }
    return list;
  }

  function scanLedges() {
    if (!vw || !vh) return;
    const found = [];
    const foundIcicles = [];
    const perches = [];

    const stageEl = document.getElementById("lyrics-stage");
    const stageVisible = !!(stageEl && !stageEl.classList.contains("hidden"));
    isStageMode = stageVisible;
    stageArtPerch = null;
    const launcherEl = document.getElementById("launcher-screen");
    const launcherVisible = !!(launcherEl && !launcherEl.classList.contains("hidden"));

    const mainEl = document.querySelector(".main-view");
    const mainRect = mainEl ? mainEl.getBoundingClientRect() : null;

    if (stageVisible) {
      const stageArtEl = document.getElementById("stage-art");
      if (stageArtEl) {
        const sr = stageArtEl.getBoundingClientRect();
        if (sr.width >= 90 && sr.height >= 90 && sr.top >= 24 && sr.bottom < vh - 70) {
          stageArtPerch = {
            el: stageArtEl,
            left: sr.left,
            right: sr.right,
            top: sr.top,
            width: sr.width,
            whiteX: sr.left + sr.width * 0.42,
            blackX: sr.left + sr.width * 0.58,
            y: sr.top - 1
          };
          perches.push({
            key: "stage-art-white",
            el: stageArtEl,
            x: stageArtPerch.whiteX,
            y: stageArtPerch.y
          });
        }
      }
    } else if (launcherVisible) {
      // Launcher owl perches: top edge of launcher card & FREQ launcher title
      const lInner = document.querySelector(".launcher-inner");
      if (lInner) {
        const lr = lInner.getBoundingClientRect();
        if (lr.width > 180 && lr.top >= 18) {
          perches.push({
            key: "launcher-left",
            el: lInner,
            x: lr.left + Math.min(110, lr.width * 0.16),
            y: lr.top - 1
          });
          perches.push({
            key: "launcher-right",
            el: lInner,
            x: lr.right - Math.min(110, lr.width * 0.16),
            y: lr.top - 1
          });
        }
      }
      const lTitle = document.querySelector(".launcher-title");
      if (lTitle) {
        const tr = lTitle.getBoundingClientRect();
        if (tr.width > 40 && tr.top >= 12) {
          perches.push({
            key: "launcher-brand",
            el: lTitle,
            x: tr.left + tr.width * 0.5,
            y: tr.top + 1
          });
        }
      }
    } else {
      // Perch 1: FREQ brand logo in the top-left near the hamburger menu
      const brandNameEl = document.querySelector(".brand-name") || document.getElementById("btn-brand-home");
      if (brandNameEl) {
        const br = brandNameEl.getBoundingClientRect();
        if (br.width > 16 && br.height > 10 && br.top >= 0 && br.left >= 0) {
          perches.push({
            key: "brand",
            el: brandNameEl,
            x: br.left + br.width * 0.5,
            y: br.top + 2
          });
        }
      }

      // Perch 2: Search bar top edge (right-leaning so it doesn't crowd input text)
      const searchEl = document.querySelector(".search-pill");
      if (searchEl) {
        const sr = searchEl.getBoundingClientRect();
        if (sr.width > 120 && sr.top >= 4) {
          perches.push({
            key: "search",
            el: searchEl,
            x: sr.right - 34,
            y: sr.top + 1
          });
        }
      }

      // Perch 3: Account pill top edge on the top-right
      const acctEl = document.getElementById("btn-account");
      if (acctEl) {
        const ar = acctEl.getBoundingClientRect();
        if (ar.width > 56 && ar.top >= 4 && ar.right <= vw - 6) {
          perches.push({
            key: "account",
            el: acctEl,
            x: ar.left + ar.width * 0.5,
            y: ar.top + 1
          });
        }
      }
    }

    const selectors = launcherVisible
      ? [
          { sel: ".launcher-inner", maxH: 15, radius: 18, seed: 4.8 },
          { sel: ".platform-card", maxH: 11, radius: 12, seed: 3.2, organic: true }
        ]
      : stageVisible
        ? [
            { sel: "#stage-art", maxH: 10, radius: 14, seed: 2.8, organic: true },
            { sel: ".transport-bar", maxH: 34, radius: 4, seed: 13.5 }
          ]
        : [
            { sel: ".search-pill", maxH: 15, radius: 10, seed: 4.5, icicles: true },
            { sel: ".nav-item.active", maxH: 10, radius: 8, seed: 3.0 },
            { sel: ".card-art-wrap, .card-art, .np-art-frame, .explore-spot-card", maxH: 14, radius: 10, seed: 4.2, owlPerch: true, inMain: true, organic: true },
            { sel: ".panel-box", maxH: 12, radius: 12, seed: 3.2, inMain: true },
            { sel: ".transport-bar", maxH: 34, radius: 4, seed: 14.0 }
          ];

    const seenEls = new Set();
    const rowRectCache = new Map();
    let cardPerchCount = 0;

    for (const cfg of selectors) {
      const nodes = document.querySelectorAll(cfg.sel);
      for (const el of nodes) {
        if (seenEls.has(el)) continue;
        seenEls.add(el);

        const r = el.getBoundingClientRect();
        if (r.width < 44 || r.height < 18) continue;
        if (r.bottom < 0 || r.top > vh - 4 || r.right < 0 || r.left > vw) continue;

        let clipLeft = r.left + 3;
        let clipRight = r.right - 3;
        let fadeAlpha = 1;

        if (cfg.inMain && mainRect) {
          if (r.top < mainRect.top + 18 || r.top > mainRect.bottom - 14) continue;
          clipLeft = Math.max(clipLeft, mainRect.left + 6);
          clipRight = Math.min(clipRight, mainRect.right - 6);
          // Clip card snow cleanly inside its carousel row & fade near soft carousel edges
          const rowEl = el.closest ? el.closest(".card-row") : null;
          if (rowEl) {
            let rr = rowRectCache.get(rowEl);
            if (!rr) {
              rr = rowEl.getBoundingClientRect();
              rowRectCache.set(rowEl, rr);
            }
            clipLeft = Math.max(clipLeft, rr.left + 2);
            clipRight = Math.min(clipRight, rr.right - 2);
            if (rowEl.classList.contains("can-scroll-right") && r.right > rr.right - 46) {
              const vis = Math.max(0, rr.right - r.left);
              fadeAlpha = Math.min(fadeAlpha, Math.max(0.12, Math.min(1, vis / 86)));
            }
            if (rowEl.classList.contains("can-scroll-left") && r.left < rr.left + 46) {
              const vis = Math.max(0, r.right - rr.left);
              fadeAlpha = Math.min(fadeAlpha, Math.max(0.12, Math.min(1, vis / 86)));
            }
          }
        }

        const visibleW = clipRight - clipLeft;
        if (visibleW < 34) continue;

        const binCount = Math.max(8, Math.floor(visibleW / BIN_PX));
        let cached = ledgeCache.get(el);
        if (!cached || cached.bins.length !== binCount || cached.baseMaxH !== cfg.maxH) {
          const bins = new Float32Array(binCount);
          const variedMaxH = cfg.organic
            ? Math.max(6.5, cfg.maxH * (0.62 + Math.random() * 0.62))
            : cfg.maxH;
          seedGentleDrift(bins, variedMaxH, cfg.seed, !!cfg.organic);
          cached = { bins, baseMaxH: cfg.maxH, maxH: variedMaxH };
          ledgeCache.set(el, cached);
        }

        found.push({
          sel: cfg.sel,
          el,
          left: clipLeft,
          right: clipRight,
          top: r.top,
          bottom: r.bottom,
          width: visibleW,
          maxH: cached.maxH,
          radius: cfg.radius,
          bins: cached.bins,
          fadeAlpha
        });

        // Add visible album artwork cards as scenic owl perches (decoupled from search-bar-only icicles)
        if (!stageVisible && cfg.owlPerch && cfg.inMain && cardPerchCount < 3) {
          if (r.top > (mainRect ? mainRect.top + 28 : 80) && r.top < vh - 160 && visibleW > 95) {
            perches.push({
              key: `card-${cardPerchCount}`,
              el,
              x: clipLeft + visibleW * (0.28 + cardPerchCount * 0.2),
              y: r.top - 2
            });
            cardPerchCount += 1;
          }
        }

        // Add left & right ends of the bottom snowbank as owl perches (away from the snowman)
        if (cfg.sel === ".transport-bar" && visibleW > 420) {
          const leftX = clipLeft + Math.min(118, visibleW * 0.14);
          const rightX = clipRight - Math.min(108, visibleW * 0.12);
          perches.push({
            key: "snow-left",
            el,
            x: leftX,
            y: r.top - 10,
            onSnow: true
          });
          perches.push({
            key: "snow-right",
            el,
            x: rightX,
            y: r.top - 10,
            onSnow: true
          });
        }

        // Register bottom-edge icicles on search bar & visible album art cards
        if (cfg.icicles) {
          const bottomInBounds =
            !cfg.inMain ||
            !mainRect ||
            (r.bottom > mainRect.top + 18 && r.bottom < mainRect.bottom - 24);
          if (bottomInBounds && r.bottom < vh - 90) {
            const isSearch = cfg.sel === ".search-pill";
            const pad = isSearch ? 14 : 8;
            const iLeft = Math.max(clipLeft, r.left + pad);
            const iRight = Math.min(clipRight, r.right - pad);
            const iWidth = iRight - iLeft;
            if (iWidth >= 42) {
              let icCached = icicleCache.get(el);
              if (!icCached || Math.abs(icCached.width - iWidth) > 28) {
                icCached = {
                  width: iWidth,
                  items: buildIcicleSet(iWidth, isSearch)
                };
                icicleCache.set(el, icCached);
              }
              foundIcicles.push({
                left: iLeft,
                right: iRight,
                bottom: r.bottom,
                width: iWidth,
                isSearch,
                items: icCached.items,
                clipRect: cfg.inMain && mainRect ? mainRect : null
              });
            }
          }
        }
      }
    }
    // When the Platform Launcher is open, place a full-width snowbank right along the bottom edge
    // so the alpine mountain horizon, snow bunny, snowman, and snow owl all play around the launcher.
    if (launcherVisible && launcherEl) {
      const binCount = Math.max(12, Math.floor(vw / BIN_PX));
      let cached = ledgeCache.get(launcherEl);
      if (!cached || cached.bins.length !== binCount || cached.maxH !== 36) {
        const bins = new Float32Array(binCount);
        seedGentleDrift(bins, 36, 15.0);
        cached = { bins, maxH: 36 };
        ledgeCache.set(launcherEl, cached);
      }
      found.push({
        sel: ".transport-bar",
        left: 0,
        right: vw,
        top: vh - 6,
        bottom: vh,
        width: vw,
        maxH: 36,
        radius: 0,
        bins: cached.bins
      });
      if (vw > 420) {
        perches.push({
          key: "snow-left",
          el: launcherEl,
          x: Math.min(118, vw * 0.14),
          y: vh - 16,
          onSnow: true
        });
        perches.push({
          key: "snow-right",
          el: launcherEl,
          x: vw - Math.min(108, vw * 0.12),
          y: vh - 16,
          onSnow: true
        });
      }
    }

    ledges = found;
    icicleHosts = foundIcicles;
    owlPerches = perches;
  }

  function depositSnow(bins, binIdx, amount, maxH) {
    const n = bins.length;
    const spread = 4;
    for (let d = -spread; d <= spread; d++) {
      const idx = binIdx + d;
      if (idx < 0 || idx >= n) continue;
      const w = Math.exp(-(d * d) / 5.5);
      const edgeT = idx / Math.max(1, n - 1);
      const edgeCap = maxH * Math.pow(Math.sin(edgeT * Math.PI), 0.24);
      bins[idx] = Math.min(edgeCap, bins[idx] + amount * w);
    }
  }

  function spawnPowderPuff(x, y, dirX, count = 4, boost = 1) {
    for (let i = 0; i < count; i++) {
      if (windParticles.length >= 145) break;
      windParticles.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y - Math.random() * 4,
        vx: dirX * (18 + Math.random() * 36) * boost + (Math.random() - 0.5) * 32 * boost,
        vy: (-18 - Math.random() * 34) * boost,
        size: 1.6 + Math.random() * 1.9,
        life: 0.55 + Math.random() * 0.55,
        maxLife: 1.15
      });
    }
  }

  function findLedgeUnderPoint(x, y) {
    for (let i = 0; i < ledges.length; i++) {
      const l = ledges[i];
      if (x >= l.left - 8 && x <= l.right + 8 && Math.abs(y - l.top) <= l.maxH + 22) {
        return l;
      }
    }
    return null;
  }

  // Billowing snow-cloud poof when the snowy owl touches down or lifts off!
  function spawnOwlSnowCloud(x, y, dirX = 0, ledge = null, scale = 1.0) {
    const targetLedge = ledge || findLedgeUnderPoint(x, y);
    if (targetLedge && targetLedge.bins && targetLedge.bins.length > 4) {
      const idx = Math.min(
        targetLedge.bins.length - 1,
        Math.max(0, Math.floor(((x - targetLedge.left) / Math.max(1, targetLedge.width)) * (targetLedge.bins.length - 1)))
      );
      for (let d = -3; d <= 3; d++) {
        const k = idx + d;
        if (k > 0 && k < targetLedge.bins.length - 1) {
          const scoop = Math.exp(-(d * d) / 4.2) * (targetLedge.sel === ".transport-bar" ? 3.2 : 2.1) * scale;
          targetLedge.bins[k] = Math.max(1.0, targetLedge.bins[k] - scoop);
        }
      }
    }

    const puffCount = Math.round(7 * scale);
    for (let i = 0; i < puffCount; i++) {
      if (snowClouds.length >= 28) snowClouds.shift();
      const spread = (i / Math.max(1, puffCount - 1) - 0.5) * 2;
      snowClouds.push({
        x: x + spread * (11 * scale) + (Math.random() - 0.5) * 6,
        y: y - 2 - Math.random() * 5,
        vx: (spread * 24 + dirX * 22 + (Math.random() - 0.5) * 14) * scale,
        vy: (-12 - Math.random() * 20) * scale,
        r: (7 + Math.random() * 6.5) * scale,
        grow: (18 + Math.random() * 14) * scale,
        life: 0.65 + Math.random() * 0.42,
        maxLife: 1.05,
        alpha: 0.44 + Math.random() * 0.16
      });
    }

    // Crisp kicked-up powder flakes bursting out from the cloud
    spawnPowderPuff(x, y - 1, dirX, Math.round(14 * scale), 1.15 * scale);
  }

  function updateAndDrawSnowClouds(dt, groundClipY) {
    for (let i = snowClouds.length - 1; i >= 0; i--) {
      const c = snowClouds[i];
      c.life -= dt;
      if (c.life <= 0) {
        snowClouds.splice(i, 1);
        continue;
      }
      c.vx *= 0.96;
      c.vx += windX * 14 * dt;
      c.vy *= 0.94;
      c.vy += 6 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.r += c.grow * dt;

      if (c.y - c.r > groundClipY) {
        snowClouds.splice(i, 1);
        continue;
      }

      const t = c.life / c.maxLife;
      const a = Math.sin(Math.min(1, t) * Math.PI * 0.85) * c.alpha;
      const g = ctx.createRadialGradient(c.x, c.y, c.r * 0.12, c.x, c.y, c.r);
      g.addColorStop(0, `rgba(248, 252, 255, ${(a * 1.05).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(222, 238, 255, ${(a * 0.65).toFixed(3)})`);
      g.addColorStop(1, "rgba(196, 224, 252, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function spawnIceShatter(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      if (iceShards.length >= 72) break;
      const angle = -Math.PI * (0.15 + Math.random() * 0.7);
      const spd = 45 + Math.random() * 95;
      iceShards.push({
        x: x + (Math.random() - 0.5) * 6,
        y: y - 1,
        vx: Math.cos(angle) * spd + windX * 18,
        vy: Math.sin(angle) * spd,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 14,
        len: 2.8 + Math.random() * 4.2,
        w: 1.3 + Math.random() * 1.4,
        life: 0.45 + Math.random() * 0.45,
        maxLife: 0.9
      });
    }
    spawnPowderPuff(x, y, 0, 3, 0.85);
  }

  function relaxAndErode(bins, maxH, dt, leftX, topY, isGround = false) {
    const n = bins.length;
    if (n < 3) return;

    const smoothRate = Math.min(0.28, dt * 1.45);
    for (let i = 1; i < n - 1; i++) {
      const avg = (bins[i - 1] + bins[i] + bins[i + 1]) / 3;
      bins[i] += (avg - bins[i]) * smoothRate;
    }

    // Soft natural snow drift off the left and right corners of card/UI ledges
    if (!isGround) {
      const windDir = windX >= 0 ? 1 : -1;
      const gust = Math.abs(windX);
      const rightCorner = bins[n - 1] + bins[n - 2] * 0.5;
      const leftCorner = bins[0] + bins[1] * 0.5;

      // Gently shed overhanging corner snow as delicate wind-blown spindrift
      const spillRate = (0.35 + gust * 1.45) * dt;
      if (rightCorner > 3.2 && (windDir > 0 || rightCorner > maxH * 0.48)) {
        const shed = Math.min(bins[n - 2] - 0.8, spillRate * (windDir > 0 ? 2.4 : 1.1));
        if (shed > 0.02) {
          bins[n - 2] = Math.max(0.8, bins[n - 2] - shed);
          bins[n - 1] = Math.max(0.4, bins[n - 1] - shed * 0.7);
          if (windParticles.length < 130 && Math.random() < (0.35 + gust * 0.95) * dt * 9) {
            windParticles.push({
              x: leftX + (n - 1) * BIN_PX + 1,
              y: topY - Math.max(1, bins[n - 1]) + Math.random() * 2,
              vx: Math.max(8, windX * 44) + 8 + Math.random() * 18,
              vy: 4 + Math.random() * 14,
              size: 1.4 + Math.random() * 1.3,
              life: 0.75 + Math.random() * 0.65,
              maxLife: 1.4
            });
          }
        }
      }
      if (leftCorner > 3.2 && (windDir < 0 || leftCorner > maxH * 0.48)) {
        const shed = Math.min(bins[1] - 0.8, spillRate * (windDir < 0 ? 2.4 : 1.1));
        if (shed > 0.02) {
          bins[1] = Math.max(0.8, bins[1] - shed);
          bins[0] = Math.max(0.4, bins[0] - shed * 0.7);
          if (windParticles.length < 130 && Math.random() < (0.35 + gust * 0.95) * dt * 9) {
            windParticles.push({
              x: leftX - 1,
              y: topY - Math.max(1, bins[0]) + Math.random() * 2,
              vx: Math.min(-8, windX * 44) - 8 - Math.random() * 18,
              vy: 4 + Math.random() * 14,
              size: 1.4 + Math.random() * 1.3,
              life: 0.75 + Math.random() * 0.65,
              maxLife: 1.4
            });
          }
        }
      }
      bins[0] *= 0.91;
      bins[n - 1] *= 0.91;
    } else {
      bins[0] *= 0.94;
      bins[n - 1] *= 0.94;
    }

    const gustStrength = Math.abs(windX);
    if (gustStrength > 0.24) {
      const dir = windX >= 0 ? 1 : -1;
      const shift = Math.min(0.24, (gustStrength - 0.2) * dt * (isGround ? 0.85 : 1.35));
      if (dir > 0) {
        for (let i = n - 2; i >= 1; i--) {
          const moved = bins[i] * shift * 0.3;
          bins[i] -= moved;
          bins[i + 1] = Math.min(maxH, bins[i + 1] + moved * (isGround ? 0.95 : 0.86));
        }
      } else {
        for (let i = 1; i < n - 1; i++) {
          const moved = bins[i] * shift * 0.3;
          bins[i] -= moved;
          bins[i - 1] = Math.min(maxH, bins[i - 1] + moved * (isGround ? 0.95 : 0.86));
        }
      }

      if (windParticles.length < 95 && Math.random() < gustStrength * dt * 3.4) {
        const pick = 2 + Math.floor(Math.random() * Math.max(1, n - 4));
        if (bins[pick] > 3.2) {
          bins[pick] = Math.max(1.2, bins[pick] - 0.42);
          windParticles.push({
            x: leftX + pick * BIN_PX,
            y: topY - bins[pick] - 1,
            vx: windX * (48 + Math.random() * 42),
            vy: -14 - Math.random() * 18,
            size: 1.5 + Math.random() * 1.3,
            life: 0.75 + Math.random() * 0.7,
            maxLife: 1.5
          });
        }
      }
    }

    // Playful mouse snow-sculpting: sweeping cursor pushes & kicks snow piles higher!
    const speedX = Math.abs(mouseVx);
    if (speedX > 1.8 && mouseY >= topY - maxH - 22 && mouseY <= topY + 12) {
      if (mouseX >= leftX && mouseX <= leftX + n * BIN_PX) {
        const idx = Math.floor((mouseX - leftX) / BIN_PX);
        const pushDir = Math.sign(mouseVx) || 1;
        const radius = isGround ? 4 : 2;
        const power = Math.min(2.4, 0.75 + speedX * 0.05);
        for (let d = -radius; d <= radius; d++) {
          const k = idx + d;
          if (k > 1 && k < n - 2 && bins[k] > 1.8) {
            const carved = Math.min(bins[k] - 1.2, (isGround ? 1.55 : 0.95) * power * Math.exp(-(d * d) / 5));
            if (carved > 0.1) {
              bins[k] -= carved;
              // Pile part of the brushed snow into a mound slightly ahead of the cursor!
              const target = k + pushDir * (isGround ? 4 : 2);
              if (target > 1 && target < n - 2) {
                bins[target] = Math.min(maxH, bins[target] + carved * 0.85);
              }
              if (Math.random() < 0.65) {
                spawnPowderPuff(leftX + k * BIN_PX, topY - bins[k], pushDir, isGround ? 2 : 1, isGround ? 1.15 : 0.85);
              }
            }
          }
        }
      }
    }
  }

  function drawDrift(leftX, topY, width, bins, maxH = 18, alpha = 1) {
    const n = bins.length;
    if (n < 3 || alpha <= 0.02) return;
    const step = width / (n - 1);

    ctx.save();
    if (alpha < 0.99) ctx.globalAlpha = alpha;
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

    const grad = ctx.createLinearGradient(0, topY - maxH, 0, topY + 2);
    grad.addColorStop(0, "rgba(252, 254, 255, 0.97)");
    grad.addColorStop(0.62, "rgba(230, 240, 251, 0.94)");
    grad.addColorStop(1, "rgba(188, 208, 232, 0.86)");
    ctx.fillStyle = grad;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const px = leftX + i * step;
      const py = topY - bins[i];
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
    ctx.lineWidth = 1.1;
    ctx.stroke();
    ctx.restore();
  }

  // Sculpted snow-capped alpine mountain range + distant cozy glowing cabin with billowing chimney smoke
  // Rendered strictly on the behind-UI backdrop canvas (bgCtx) so it NEVER clips through album artwork!
  function drawBackgroundMountains(g, barLedge, dt) {
    if (!barLedge || vw < 420) return;
    const baseY = barLedge.top + 1;
    const left = barLedge.left;
    const w = barLedge.width;
    const shift = parallaxX * -6;

    const peaks = [
      { cx: left + w * 0.16 + shift * 0.65, h: Math.min(138, vh * 0.19), span: Math.min(310, w * 0.30), alpha: 0.76 },
      { cx: left + w * 0.41 + shift * 0.8, h: Math.min(108, vh * 0.15), span: Math.min(255, w * 0.25), alpha: 0.66 },
      { cx: left + w * 0.70 + shift, h: Math.min(182, vh * 0.25), span: Math.min(395, w * 0.38), alpha: 1.0, hasCabin: true },
      { cx: left + w * 0.90 + shift * 0.75, h: Math.min(122, vh * 0.17), span: Math.min(275, w * 0.27), alpha: 0.74 }
    ];

    g.save();
    for (let i = 0; i < peaks.length; i++) {
      const pk = peaks[i];
      const topY = baseY - pk.h;
      const lx = pk.cx - pk.span * 0.58;
      const rx = pk.cx + pk.span * 0.54;
      const moonSide = lastMoonX < pk.cx ? -1 : 1;

      // Primary sculpted mountain silhouette
      g.beginPath();
      g.moveTo(lx, baseY);
      g.lineTo(pk.cx - pk.span * 0.33, baseY - pk.h * 0.42);
      g.lineTo(pk.cx - pk.span * 0.21, baseY - pk.h * 0.61);
      g.lineTo(pk.cx - pk.span * 0.08, baseY - pk.h * 0.87);
      g.lineTo(pk.cx, topY);
      g.lineTo(pk.cx + pk.span * 0.11, baseY - pk.h * 0.77);
      g.lineTo(pk.cx + pk.span * 0.24, baseY - pk.h * 0.49);
      g.lineTo(pk.cx + pk.span * 0.37, baseY - pk.h * 0.31);
      g.lineTo(rx, baseY);
      g.closePath();

      const bodyGrad = g.createLinearGradient(pk.cx, topY, pk.cx, baseY);
      bodyGrad.addColorStop(0, `rgba(74, 108, 158, ${(0.42 * pk.alpha).toFixed(3)})`);
      bodyGrad.addColorStop(0.5, `rgba(38, 58, 94, ${(0.34 * pk.alpha).toFixed(3)})`);
      bodyGrad.addColorStop(1, "rgba(18, 28, 48, 0.08)");
      g.fillStyle = bodyGrad;
      g.fill();

      // Atmospheric shadow ridge plane for 3D depth
      g.beginPath();
      g.moveTo(pk.cx, topY);
      g.lineTo(pk.cx + moonSide * -pk.span * 0.04, baseY - pk.h * 0.52);
      g.lineTo(pk.cx + moonSide * -pk.span * 0.11, baseY - pk.h * 0.24);
      g.lineTo(moonSide < 0 ? rx : lx, baseY);
      g.lineTo(pk.cx + (moonSide < 0 ? pk.span * 0.37 : -pk.span * 0.33), baseY - pk.h * (moonSide < 0 ? 0.31 : 0.42));
      g.lineTo(pk.cx + (moonSide < 0 ? pk.span * 0.24 : -pk.span * 0.21), baseY - pk.h * (moonSide < 0 ? 0.49 : 0.61));
      g.lineTo(pk.cx + (moonSide < 0 ? pk.span * 0.11 : -pk.span * 0.08), baseY - pk.h * (moonSide < 0 ? 0.77 : 0.87));
      g.closePath();
      g.fillStyle = `rgba(10, 17, 32, ${(0.28 * pk.alpha).toFixed(3)})`;
      g.fill();

      // Moonlit snow cap along peak crest
      const capH = pk.h * 0.38;
      const capY = topY + capH;
      const capL = pk.cx - pk.span * 0.17;
      const capR = pk.cx + pk.span * 0.165;
      g.beginPath();
      g.moveTo(pk.cx, topY);
      g.lineTo(pk.cx - pk.span * 0.08, baseY - pk.h * 0.87);
      g.lineTo(capL, capY + 2);
      g.lineTo(pk.cx - pk.span * 0.095, capY - 6);
      g.lineTo(pk.cx - pk.span * 0.025, capY + 8);
      g.lineTo(pk.cx + pk.span * 0.045, capY - 4);
      g.lineTo(pk.cx + pk.span * 0.105, capY + 5);
      g.lineTo(capR, capY - 1);
      g.lineTo(pk.cx + pk.span * 0.11, baseY - pk.h * 0.77);
      g.closePath();

      const capGrad = g.createLinearGradient(pk.cx, topY, pk.cx, capY + 10);
      capGrad.addColorStop(0, `rgba(240, 249, 255, ${(0.56 * pk.alpha).toFixed(3)})`);
      capGrad.addColorStop(0.62, `rgba(200, 226, 252, ${(0.36 * pk.alpha).toFixed(3)})`);
      capGrad.addColorStop(1, "rgba(165, 198, 236, 0.04)");
      g.fillStyle = capGrad;
      g.fill();

      // Crisp moonlight rim on the moon-facing shoulder
      g.beginPath();
      g.moveTo(pk.cx, topY);
      if (moonSide < 0) {
        g.lineTo(pk.cx - pk.span * 0.08, baseY - pk.h * 0.87);
        g.lineTo(capL, capY + 2);
      } else {
        g.lineTo(pk.cx + pk.span * 0.11, baseY - pk.h * 0.77);
        g.lineTo(capR, capY - 1);
      }
      g.strokeStyle = `rgba(242, 250, 255, ${(0.44 * pk.alpha).toFixed(3)})`;
      g.lineWidth = 1.1;
      g.stroke();

      // Distant cozy alpine cabin on the main peak's gentle snow shoulder (clickable secret trigger!)
      if (pk.hasCabin) {
        const cabX = pk.cx - pk.span * 0.22;
        const cabY = baseY - pk.h * 0.455;
        cabinHitRect = { cx: cabX, cy: cabY - 3, x: cabX - 20, y: cabY - 20, w: 40, h: 30 };

        if (cabinBeaconTimer > 0) {
          cabinBeaconTimer = Math.max(0, cabinBeaconTimer - dt);
        }
        const insideCabin = owl && owl.state === "cabin_visit";
        const beaconBoost = cabinBeaconTimer > 0
          ? Math.sin(cabinBeaconTimer * 10) * 0.25 + 0.55
          : (insideCabin ? 0.42 + Math.sin(simTime * 4.6) * 0.14 : (cabinHovered ? 0.22 : 0));
        const flicker = Math.min(1.5, 0.86 + 0.14 * Math.sin(simTime * 5.2) * Math.cos(simTime * 2.7) + beaconBoost);

        // Emit soft curling chimney smoke puffs drifting into the winter wind (cozier & livelier during a cabin visit!)
        if (simTime >= nextSmokeAt) {
          nextSmokeAt = simTime + (insideCabin ? 0.22 + Math.random() * 0.14 : 0.42 + Math.random() * 0.28);
          if (chimneySmoke.length < 32) {
            chimneySmoke.push({
              x: cabX + 3.2,
              y: cabY - 9.8,
              vx: windX * 10 + 3.5 + (Math.random() - 0.5) * 3,
              vy: (insideCabin ? -11.5 : -9.5) - Math.random() * 4.5,
              r: (insideCabin ? 2.2 : 1.9) + Math.random() * 1.1,
              grow: (insideCabin ? 4.0 : 3.4) + Math.random() * 2.1,
              life: 2.6 + Math.random() * 1.4,
              maxLife: 4.0
            });
          }
        }

        // Update & draw billowing chimney smoke behind the cabin roof
        for (let s = chimneySmoke.length - 1; s >= 0; s--) {
          const sm = chimneySmoke[s];
          sm.life -= dt;
          if (sm.life <= 0) {
            chimneySmoke.splice(s, 1);
            continue;
          }
          sm.vx += (windX * 8 - sm.vx * 0.22) * dt;
          sm.x += sm.vx * dt;
          sm.y += sm.vy * dt;
          sm.r += sm.grow * dt;
          const age = 1 - sm.life / sm.maxLife;
          const a = Math.sin(Math.min(1, age) * Math.PI) * 0.26;
          const sg = g.createRadialGradient(sm.x, sm.y, sm.r * 0.1, sm.x, sm.y, sm.r);
          sg.addColorStop(0, `rgba(218, 232, 250, ${a.toFixed(3)})`);
          sg.addColorStop(1, "rgba(180, 204, 236, 0)");
          g.fillStyle = sg;
          g.beginPath();
          g.arc(sm.x, sm.y, sm.r, 0, Math.PI * 2);
          g.fill();
        }

        // Subtle warm snow-slope halo cast by the cabin window (brightens warmly on hover / click!)
        const haloR = 18 + beaconBoost * 16;
        const halo = g.createRadialGradient(cabX, cabY - 2, 1, cabX, cabY - 1, haloR);
        halo.addColorStop(0, `rgba(251, 191, 36, ${Math.min(0.62, 0.28 * flicker).toFixed(3)})`);
        halo.addColorStop(0.55, `rgba(245, 158, 11, ${Math.min(0.26, 0.09 * flicker).toFixed(3)})`);
        halo.addColorStop(1, "rgba(245, 158, 11, 0)");
        g.fillStyle = halo;
        g.beginPath();
        g.arc(cabX, cabY - 1, haloR, 0, Math.PI * 2);
        g.fill();

        // Tiny snowy shelf under cabin
        g.fillStyle = "rgba(210, 230, 252, 0.42)";
        g.beginPath();
        g.ellipse(cabX, cabY + 1.4, 9.5, 2.1, 0, 0, Math.PI * 2);
        g.fill();

        // Chimney smokestack
        g.fillStyle = "rgba(22, 30, 48, 0.92)";
        g.fillRect(cabX + 2.1, cabY - 9.8, 2.2, 4.6);

        // Cabin timber walls
        g.fillStyle = "rgba(20, 27, 44, 0.94)";
        g.fillRect(cabX - 5.2, cabY - 5.0, 10.4, 5.8);

        // Steep snowy pitched roof
        g.beginPath();
        g.moveTo(cabX - 6.8, cabY - 4.7);
        g.lineTo(cabX, cabY - 9.4);
        g.lineTo(cabX + 6.8, cabY - 4.7);
        g.closePath();
        g.fillStyle = "rgba(232, 244, 255, 0.88)";
        g.fill();

        // Warm glowing amber window
        g.fillStyle = `rgba(253, 224, 71, ${Math.min(1, 0.95 * flicker).toFixed(3)})`;
        g.fillRect(cabX - 2.3, cabY - 3.6, 3.0, 2.4);
        g.fillStyle = `rgba(251, 191, 36, ${Math.min(1, 0.82 * flicker).toFixed(3)})`;
        g.fillRect(cabX + 1.8, cabY - 3.4, 1.8, 2.0);
      }
    }

    // Barely visible distant alpine hikers climbing a background peak to plant a tiny fluttering flag
    const samplePeakRidge = (pk, side, u) => {
      const clamped = Math.max(0, Math.min(1, u));
      const pts = side < 0
        ? [
            { x: pk.cx - pk.span * 0.58, y: baseY },
            { x: pk.cx - pk.span * 0.33, y: baseY - pk.h * 0.42 },
            { x: pk.cx - pk.span * 0.21, y: baseY - pk.h * 0.61 },
            { x: pk.cx - pk.span * 0.08, y: baseY - pk.h * 0.87 },
            { x: pk.cx, y: baseY - pk.h }
          ]
        : [
            { x: pk.cx + pk.span * 0.54, y: baseY },
            { x: pk.cx + pk.span * 0.37, y: baseY - pk.h * 0.31 },
            { x: pk.cx + pk.span * 0.24, y: baseY - pk.h * 0.49 },
            { x: pk.cx + pk.span * 0.11, y: baseY - pk.h * 0.77 },
            { x: pk.cx, y: baseY - pk.h }
          ];
      const segF = clamped * (pts.length - 1);
      const idx = Math.min(pts.length - 2, Math.floor(segF));
      const frac = segF - idx;
      return {
        x: pts[idx].x + (pts[idx + 1].x - pts[idx].x) * frac,
        y: pts[idx].y + (pts[idx + 1].y - pts[idx].y) * frac
      };
    };

    if (!mountainHikers && simTime >= nextHikersAt) {
      const climberPeaks = [0, 3, 1];
      const pickIdx = climberPeaks[Math.floor(Math.random() * climberPeaks.length)];
      mountainHikers = {
        peakIdx: pickIdx,
        side: pickIdx === 3 ? -1 : (Math.random() < 0.5 ? -1 : 1),
        state: "climbing", // climbing | planting | celebrating | descending
        u: 0.24,
        timer: 0,
        stride: Math.random() * Math.PI * 2
      };
    }

    if (mountainHikers && peaks[mountainHikers.peakIdx]) {
      const hk = mountainHikers;
      const pk = peaks[hk.peakIdx];
      hk.stride += dt * (hk.state === "climbing" ? 5.2 : hk.state === "descending" ? 6.0 : 2.2);

      if (hk.state === "climbing") {
        hk.u += dt * 0.036;
        if (hk.u >= 0.992) {
          hk.u = 0.992;
          hk.state = "planting";
          hk.timer = 0;
          summitFlag = {
            peakIdx: hk.peakIdx,
            side: hk.side,
            raised: 0,
            life: 36,
            maxLife: 36
          };
        }
      } else if (hk.state === "planting") {
        hk.timer += dt;
        if (summitFlag && summitFlag.peakIdx === hk.peakIdx) {
          summitFlag.raised = Math.min(1, hk.timer / 1.5);
        }
        if (hk.timer >= 2.2) {
          hk.state = "celebrating";
          hk.timer = 0;
        }
      } else if (hk.state === "celebrating") {
        hk.timer += dt;
        if (hk.timer >= 2.8) {
          hk.state = "descending";
          hk.timer = 0;
        }
      } else if (hk.state === "descending") {
        hk.u -= dt * 0.044;
        if (hk.u <= 0.22) {
          mountainHikers = null;
          nextHikersAt = simTime + 24 + Math.random() * 20;
        }
      }

      if (mountainHikers) {
        // Draw tiny 2-person alpine rope team (lead hiker + trailing partner)
        const offsets = [0, -0.055];
        for (let h = 0; h < offsets.length; h++) {
          const hu = Math.max(0.18, Math.min(0.995, hk.u + offsets[h]));
          const pt = samplePeakRidge(pk, hk.side, hu);
          const fadeEdge = Math.min(1, Math.max(0, (hu - 0.2) / 0.14));
          const alpha = 0.56 * pk.alpha * fadeEdge;
          if (alpha <= 0.03) continue;

          const bob = (hk.state === "climbing" || hk.state === "descending")
            ? Math.abs(Math.sin(hk.stride + h * 1.9)) * 0.75
            : (hk.state === "celebrating" ? Math.abs(Math.sin(hk.timer * 5 + h)) * 0.85 : 0);
          const hx = pt.x;
          const hy = pt.y - bob;
          const facing = hk.state === "descending" ? hk.side : -hk.side;

          // Subtle climber silhouette (body + tiny pack + head)
          g.fillStyle = `rgba(15, 23, 42, ${alpha.toFixed(3)})`;
          g.fillRect(hx - 0.9, hy - 3.6, 1.8, 3.0);
          g.fillRect(hx - facing * 1.15 - 0.45, hy - 3.3, 1.0, 1.8);
          g.beginPath();
          g.arc(hx, hy - 4.4, 0.95, 0, Math.PI * 2);
          g.fill();

          // Miniature legs / trekking pole / raised celebrating arm
          g.strokeStyle = `rgba(22, 34, 56, ${(alpha * 0.92).toFixed(3)})`;
          g.lineWidth = 0.65;
          const legSwing = (hk.state === "climbing" || hk.state === "descending")
            ? Math.sin(hk.stride + h * 1.9) * 0.9
            : 0;
          g.beginPath();
          g.moveTo(hx - 0.3, hy - 0.9);
          g.lineTo(hx - 0.5 - legSwing, hy + 0.3);
          g.moveTo(hx + 0.3, hy - 0.9);
          g.lineTo(hx + 0.5 + legSwing, hy + 0.3);
          if (hk.state === "celebrating") {
            g.moveTo(hx, hy - 3.1);
            g.lineTo(hx + facing * 1.4, hy - 5.1);
          } else {
            g.moveTo(hx + facing * 0.7, hy - 2.6);
            g.lineTo(hx + facing * 1.7, hy + 0.2);
          }
          g.stroke();

          // Barely-there warm headlamp glint so sharp eyes can spot the climbers on the distant ridge
          const lampPulse = 0.55 + 0.35 * Math.sin(simTime * 3.2 + h * 2.1);
          g.fillStyle = `rgba(254, 240, 138, ${(alpha * 0.72 * lampPulse).toFixed(3)})`;
          g.beginPath();
          g.arc(hx + facing * 0.75, hy - 4.45, 0.62, 0, Math.PI * 2);
          g.fill();
        }
      }
    }

    // Draw tiny planted summit flag fluttering in the winter breeze
    if (summitFlag && peaks[summitFlag.peakIdx]) {
      const pk = peaks[summitFlag.peakIdx];
      if (!mountainHikers || mountainHikers.state === "descending" || mountainHikers.peakIdx !== summitFlag.peakIdx) {
        summitFlag.life -= dt;
      }
      if (summitFlag.life <= 0) {
        summitFlag = null;
      } else {
        const fx = pk.cx + 1.2;
        const fy = baseY - pk.h + 0.5;
        const fade = Math.min(1, summitFlag.life / 4.5);
        const poleH = 7.8 * Math.max(0.15, summitFlag.raised);
        const flagAlpha = 0.72 * pk.alpha * fade;

        g.strokeStyle = `rgba(226, 238, 252, ${(flagAlpha * 0.88).toFixed(3)})`;
        g.lineWidth = 0.85;
        g.beginPath();
        g.moveTo(fx, fy);
        g.lineTo(fx, fy - poleH);
        g.stroke();

        if (summitFlag.raised > 0.45) {
          const flutter = Math.sin(simTime * 9.5) * 0.9;
          const windDir = windX >= -0.05 ? 1 : -1;
          const tipX = fx + windDir * (5.2 + Math.abs(windX) * 1.6);
          const topY = fy - poleH;
          g.fillStyle = `rgba(244, 63, 94, ${(flagAlpha * 0.95).toFixed(3)})`;
          g.beginPath();
          g.moveTo(fx, topY);
          g.quadraticCurveTo(fx + windDir * 2.7, topY + 0.6 + flutter * 0.5, tipX, topY + 1.45 + flutter);
          g.lineTo(fx, topY + 3.1);
          g.closePath();
          g.fill();
        }
      }
    }

    g.restore();
  }

  // Soft 3D twilight hills behind the transport-bar snowbank (rendered on backdrop canvas)
  function drawBackgroundSnowField(g, barLedge, dt) {
    if (!barLedge) return;
    drawBackgroundMountains(g, barLedge, dt);

    const baseY = barLedge.top + 1;
    const left = barLedge.left;
    const w = barLedge.width;

    // Distant ridge (slower parallax)
    g.save();
    g.beginPath();
    g.moveTo(left, baseY);
    const farShift = parallaxX * -10;
    const steps = 28;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = left + t * w;
      const h =
        20 +
        Math.sin(t * Math.PI * 2.4 + 0.7 + farShift * 0.008) * 9 +
        Math.cos(t * Math.PI * 5.1 + 1.2) * 4.5;
      const edgeFade = Math.pow(Math.sin(t * Math.PI), 0.35);
      g.lineTo(x, baseY - Math.max(3, h * edgeFade));
    }
    g.lineTo(left + w, baseY);
    g.closePath();
    const farGrad = g.createLinearGradient(0, baseY - 34, 0, baseY);
    farGrad.addColorStop(0, "rgba(128, 162, 212, 0.28)");
    farGrad.addColorStop(1, "rgba(56, 82, 124, 0.06)");
    g.fillStyle = farGrad;
    g.fill();

    // Mid-distance snow hill (medium parallax)
    g.beginPath();
    g.moveTo(left, baseY);
    const midShift = parallaxX * -20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = left + t * w;
      const h =
        16 +
        Math.sin(t * Math.PI * 3.1 + 2.3 + midShift * 0.011) * 7.5 +
        Math.cos(t * Math.PI * 6.4 - 0.5) * 3.5;
      const edgeFade = Math.pow(Math.sin(t * Math.PI), 0.3);
      g.lineTo(x, baseY - Math.max(2, h * edgeFade));
    }
    g.lineTo(left + w, baseY);
    g.closePath();
    const midGrad = g.createLinearGradient(0, baseY - 28, 0, baseY);
    midGrad.addColorStop(0, "rgba(182, 208, 240, 0.4)");
    midGrad.addColorStop(1, "rgba(110, 142, 184, 0.1)");
    g.fillStyle = midGrad;
    g.fill();
    g.restore();
  }

  function drawSkyAndClouds(g, dt) {
    // Twinkling multi-depth stars
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i];
      const twinkle = 0.5 + 0.5 * Math.sin(simTime * s.speed + s.phase);
      const a = 0.18 + 0.44 * twinkle * s.depth;
      const sx = s.x + parallaxX * -8 * s.depth;
      const sy = s.y;

      g.fillStyle = `rgba(226, 240, 255, ${a.toFixed(2)})`;
      g.beginPath();
      g.arc(sx, sy, s.r * 0.65, 0, Math.PI * 2);
      g.fill();

      if (s.sparkle && twinkle > 0.72) {
        const arm = (s.r * 2.4 + 1.4) * (twinkle - 0.55);
        g.strokeStyle = `rgba(235, 246, 255, ${(a * 0.7).toFixed(2)})`;
        g.lineWidth = 0.7;
        g.beginPath();
        g.moveTo(sx - arm, sy);
        g.lineTo(sx + arm, sy);
        g.moveTo(sx, sy - arm);
        g.lineTo(sx, sy + arm);
        g.stroke();
      }
    }

    // Occasional shooting star
    if (!shootingStar && simTime >= nextShootingStarAt) {
      shootingStar = {
        x: vw * (0.25 + Math.random() * 0.58),
        y: 16 + Math.random() * 88,
        vx: -260 - Math.random() * 140,
        vy: 62 + Math.random() * 55,
        life: 0.75,
        maxLife: 0.75
      };
      nextShootingStarAt = simTime + 18 + Math.random() * 16;
    }
    if (shootingStar) {
      shootingStar.life -= dt;
      shootingStar.x += shootingStar.vx * dt;
      shootingStar.y += shootingStar.vy * dt;
      if (shootingStar.life <= 0) {
        shootingStar = null;
      } else {
        const a = Math.sin((shootingStar.life / shootingStar.maxLife) * Math.PI) * 0.82;
        g.save();
        const grad = g.createLinearGradient(
          shootingStar.x,
          shootingStar.y,
          shootingStar.x - shootingStar.vx * 0.14,
          shootingStar.y - shootingStar.vy * 0.14
        );
        grad.addColorStop(0, `rgba(242, 249, 255, ${a.toFixed(2)})`);
        grad.addColorStop(1, "rgba(125, 211, 252, 0)");
        g.strokeStyle = grad;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(shootingStar.x, shootingStar.y);
        g.lineTo(
          shootingStar.x - shootingStar.vx * 0.14,
          shootingStar.y - shootingStar.vy * 0.14
        );
        g.stroke();
        g.restore();
      }
    }

    // Drifting moonlit winter clouds
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.x += (c.speed + windX * 8 * c.depth) * dt;
      if (c.x - c.width * 0.75 > vw + 40) {
        clouds[i] = createCloud(false);
        continue;
      } else if (c.x + c.width * 0.75 < -140) {
        c.x = vw + c.width * 0.65;
      }

      const cx = c.x + parallaxX * -16 * c.depth;
      const cy = c.y;

      g.save();
      for (let p = 0; p < c.puffs.length; p++) {
        const pf = c.puffs[p];
        const px = cx + pf.ox;
        const py = cy + pf.oy;
        const grad = g.createRadialGradient(
          px + pf.rx * 0.15,
          py + pf.ry * 0.25,
          pf.ry * 0.15,
          px,
          py,
          pf.rx
        );
        grad.addColorStop(0, `rgba(196, 219, 248, ${(c.alpha * 1.25).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(132, 162, 206, ${(c.alpha * 0.78).toFixed(3)})`);
        grad.addColorStop(1, "rgba(92, 122, 168, 0)");
        g.fillStyle = grad;
        g.beginPath();
        g.ellipse(px, py, pf.rx, pf.ry, 0, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
  }

  // Traveling Moon drifting smoothly along a scenic moonrise-to-moonset arc across the sky
  function drawTravelingMoon(g, dt) {
    moonProgress = (moonProgress + dt / MOON_CYCLE_SEC) % 1;
    if (vw < 420) return;
    const stageEl = document.getElementById("lyrics-stage");
    if (stageEl && !stageEl.classList.contains("hidden")) return;

    const { phase } = getMoonPhaseInfo(new Date());
    const arc = Math.sin(moonProgress * Math.PI);
    const cx = vw * (-0.03 + moonProgress * 1.06) + parallaxX * -5;
    const horizonY = Math.min(220, vh * 0.30);
    const zenithLift = Math.min(142, vh * 0.20);
    const cy = Math.max(66, horizonY - arc * zenithLift);
    const r = 17.5;
    lastMoonX = cx;

    const visibility = Math.min(1, Math.max(0.08, arc * 3.2));

    g.save();
    g.globalAlpha = visibility * 0.92;

    const haloRadius = r * (2.6 + arc * 0.9);
    const glow = g.createRadialGradient(cx, cy, r * 0.35, cx, cy, haloRadius);
    glow.addColorStop(0, "rgba(226, 240, 255, 0.26)");
    glow.addColorStop(0.5, "rgba(182, 214, 250, 0.09)");
    glow.addColorStop(1, "rgba(182, 214, 250, 0)");
    g.fillStyle = glow;
    g.beginPath();
    g.arc(cx, cy, haloRadius, 0, Math.PI * 2);
    g.fill();

    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = "rgba(16, 22, 36, 0.86)";
    g.fill();

    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.clip();

    const waxing = phase <= 0.5;
    const k = Math.cos(phase * Math.PI * 2);

    g.fillStyle = "#f4f8ff";
    g.beginPath();
    g.arc(cx, cy, r, waxing ? -Math.PI / 2 : Math.PI / 2, waxing ? Math.PI / 2 : -Math.PI / 2);
    g.fill();

    const rx = Math.max(0.5, Math.abs(k) * r);
    g.beginPath();
    g.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2);
    const gibbous = phase > 0.25 && phase < 0.75;
    g.fillStyle = gibbous ? "#f4f8ff" : "rgba(16, 22, 36, 0.9)";
    g.fill();

    g.fillStyle = "rgba(148, 170, 202, 0.22)";
    g.beginPath();
    g.arc(cx - 4.2, cy - 3.2, 3.3, 0, Math.PI * 2);
    g.arc(cx + 5.1, cy + 4.0, 2.5, 0, Math.PI * 2);
    g.arc(cx + 2.0, cy - 7.2, 1.8, 0, Math.PI * 2);
    g.fill();
    g.restore();

    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.strokeStyle = "rgba(220, 236, 255, 0.36)";
    g.lineWidth = 1;
    g.stroke();

    g.restore();
  }

  function drawSingleIcicle(x, y, len, baseW, angle, glintVal) {
    if (len < 1.5) return;
    ctx.save();
    ctx.translate(x, y);
    if (angle) ctx.rotate(angle);

    const hw = baseW * 0.5;
    const grad = ctx.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, "rgba(235, 247, 255, 0.92)");
    grad.addColorStop(0.55, "rgba(182, 224, 255, 0.78)");
    grad.addColorStop(1, "rgba(225, 245, 255, 0.42)");

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-hw, -0.5);
    ctx.quadraticCurveTo(-hw * 0.42, len * 0.52, 0, len);
    ctx.quadraticCurveTo(hw * 0.42, len * 0.52, hw, -0.5);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(255, 255, 255, ${(0.45 + glintVal * 0.45).toFixed(2)})`;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.35, 1);
    ctx.lineTo(-0.2, len * 0.78);
    ctx.stroke();

    if (len > 8 && glintVal > 0.65) {
      ctx.fillStyle = `rgba(255, 255, 255, ${((glintVal - 0.55) * 1.4).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(0, len - 1.5, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function updateAndDrawIcicles(dt, barLedge) {
    const groundStopY = barLedge ? barLedge.top : vh - 4;

    for (let h = 0; h < icicleHosts.length; h++) {
      const host = icicleHosts[h];
      ctx.save();
      if (host.clipRect) {
        ctx.beginPath();
        ctx.rect(
          host.clipRect.left,
          host.clipRect.top,
          host.clipRect.width,
          host.clipRect.height
        );
        ctx.clip();
      }

      for (let i = 0; i < host.items.length; i++) {
        const ic = host.items[i];
        const ix = host.left + ic.frac * host.width;
        const iy = host.bottom - 0.5;
        let angle = 0;

        if (ic.state === "cooldown") {
          ic.timer -= dt;
          if (ic.timer <= 0) {
            ic.state = "growing";
            ic.len = 1.2;
            ic.maxLen = host.isSearch ? 10 + Math.random() * 14 : 11 + Math.random() * 17;
          }
          continue;
        }

        if (ic.state === "growing") {
          ic.len += ic.growRate * dt;
          if (ic.len >= ic.maxLen) {
            ic.len = ic.maxLen;
            ic.state = "hanging";
            ic.timer = 4.0 + Math.random() * 15;
          }
        } else if (ic.state === "hanging") {
          ic.timer -= dt;
          const mouseHit =
            Math.abs(mouseVx) > 6 &&
            Math.abs(mouseX - ix) < 16 &&
            mouseY >= iy - 6 &&
            mouseY <= iy + ic.len + 10;
          const gustNudge = Math.abs(windX) > 0.9 && Math.random() < dt * 0.14;

          if (ic.timer <= 0 || mouseHit || gustNudge) {
            ic.state = "wiggling";
            ic.wiggleElapsed = 0;
            ic.wiggleDur = 0.72 + Math.random() * 0.45;
          }
        } else if (ic.state === "wiggling") {
          ic.wiggleElapsed += dt;
          const progress = Math.min(1, ic.wiggleElapsed / ic.wiggleDur);
          angle = Math.sin(ic.wiggleElapsed * 38 + ic.wigglePhase) * (0.09 + progress * 0.24);
          if (Math.random() < dt * 7) {
            spawnPowderPuff(ix, iy + 2, Math.sign(angle) || 1, 1, 0.45);
          }

          if (ic.wiggleElapsed >= ic.wiggleDur) {
            if (fallingIcicles.length < 36) {
              fallingIcicles.push({
                x: ix,
                y: iy,
                vx: windX * 22 + angle * 48 + (Math.random() - 0.5) * 14,
                vy: 18 + Math.random() * 20,
                len: ic.len,
                baseW: ic.baseWidth,
                rot: angle,
                vrot: (Math.random() < 0.5 ? -1 : 1) * (1.5 + Math.random() * 3.2)
              });
            }
            ic.state = "cooldown";
            ic.len = 0;
            ic.timer = 3.5 + Math.random() * 8.5;
            continue;
          }
        }

        const glintVal = 0.5 + 0.5 * Math.sin(simTime * 2.1 + ic.glintPhase);
        drawSingleIcicle(ix, iy, ic.len, ic.baseWidth, angle, glintVal);
      }
      ctx.restore();
    }

    // Periodic stray high roof icicle dropping straight toward the standing snowman (paused while dancing on Lyrics Stage!)
    if (
      !isStageMode &&
      barLedge &&
      snowman &&
      snowman.state === "standing" &&
      snowman.hatState === "on" &&
      simTime >= nextSnowmanIcicleAt &&
      fallingIcicles.length < 36
    ) {
      nextSnowmanIcicleAt = simTime + 32 + Math.random() * 22;
      fallingIcicles.push({
        x: snowman.x - windX * 14,
        y: -18,
        vx: 0,
        vy: 60 + Math.random() * 25,
        len: 15 + Math.random() * 6,
        baseW: 3.1 + Math.random() * 0.8,
        rot: (Math.random() - 0.5) * 0.14,
        vrot: (Math.random() - 0.5) * 0.55,
        aimAtSnowman: true
      });
    }

    // Detached falling icicles shatter cleanly upon hitting the snowman's head or reaching the snowbank
    for (let i = fallingIcicles.length - 1; i >= 0; i--) {
      const f = fallingIcicles[i];
      f.vy += 560 * dt;
      if (f.aimAtSnowman && snowman && snowman.state === "standing") {
        f.x += (snowman.x - f.x) * Math.min(1, dt * 3.4);
      } else {
        f.vx += windX * 24 * dt;
        f.x += f.vx * dt;
      }
      f.y += f.vy * dt;
      f.rot += f.vrot * dt;

      // Check direct hit on standing snowman's head/hat!
      if (snowman && snowman.state === "standing" && barLedge) {
        const smGroundY = getSnowYAt(barLedge, snowman.x);
        const smHeadY = smGroundY - 35;
        if (Math.abs(f.x - snowman.x) < 16 && f.y + f.len * 0.7 >= smHeadY - 8 && f.y <= smHeadY + 12) {
          if (snowman.hatState === "on") {
            bonkSnowmanWithIcicle(barLedge, f.x);
          } else {
            spawnIceShatter(f.x, smHeadY - 4, 6);
            snowman.wobbleVel += (f.x < snowman.x ? 1 : -1) * 2.2;
          }
          fallingIcicles.splice(i, 1);
          continue;
        }
      }

      let impactY = groundStopY;
      if (barLedge && f.x >= barLedge.left && f.x <= barLedge.right) {
        const bIdx = Math.min(
          barLedge.bins.length - 1,
          Math.max(0, Math.floor(((f.x - barLedge.left) / Math.max(1, barLedge.width)) * (barLedge.bins.length - 1)))
        );
        impactY = barLedge.top - (barLedge.bins[bIdx] || 6);
      }

      if (f.y + f.len * 0.7 >= impactY) {
        spawnIceShatter(f.x, impactY, 6);
        fallingIcicles.splice(i, 1);
        continue;
      }

      drawSingleIcicle(f.x, f.y, f.len, f.baseW, f.rot, 0.85);
    }

    // Shattered ice shards stop at the ground line too
    for (let i = iceShards.length - 1; i >= 0; i--) {
      const sh = iceShards[i];
      sh.life -= dt;
      if (sh.life <= 0) {
        iceShards.splice(i, 1);
        continue;
      }
      sh.vy += 320 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      if (sh.y > groundStopY) {
        iceShards.splice(i, 1);
        continue;
      }
      sh.rot += sh.vrot * dt;
      const a = Math.max(0, Math.min(0.95, (sh.life / sh.maxLife) * 0.95));

      ctx.save();
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      ctx.fillStyle = `rgba(218, 242, 255, ${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.moveTo(0, -sh.len * 0.5);
      ctx.lineTo(sh.w * 0.6, sh.len * 0.5);
      ctx.lineTo(-sh.w * 0.6, sh.len * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function setBrandJamming(on) {
    const next = !!on;
    if (next === brandJammingActive) return;
    brandJammingActive = next;
    const brandBtn = document.getElementById("btn-brand-home");
    if (brandBtn) brandBtn.classList.toggle("owl-jamming", next);
    const launcherTitle = document.querySelector(".launcher-title");
    if (launcherTitle) launcherTitle.classList.toggle("owl-jamming", next);
  }

  function spawnOwlMusicNote(x, y) {
    if (musicNotes.length >= 22) return;
    const glyphs = ["♪", "♫", "♩", "♬"];
    const colors = [
      [186, 230, 253],
      [125, 211, 252],
      [224, 242, 254],
      [253, 224, 71]
    ];
    const col = colors[Math.floor(Math.random() * colors.length)];
    musicNotes.push({
      glyph: glyphs[Math.floor(Math.random() * glyphs.length)],
      x: x + (Math.random() - 0.5) * 18,
      y: y - 14 - Math.random() * 6,
      vx: (Math.random() - 0.5) * 16 + windX * 12,
      vy: -20 - Math.random() * 14,
      size: 11 + Math.random() * 5,
      phase: Math.random() * Math.PI * 2,
      life: 1.7 + Math.random() * 0.9,
      maxLife: 2.6,
      color: col
    });
  }

  function updateAndDrawMusicNotes(dt) {
    if (!musicNotes.length) return;
    ctx.save();
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = musicNotes.length - 1; i >= 0; i--) {
      const n = musicNotes[i];
      n.life -= dt;
      if (n.life <= 0) {
        musicNotes.splice(i, 1);
        continue;
      }
      const age = 1 - n.life / n.maxLife;
      n.x += (n.vx + Math.sin(simTime * 5.2 + n.phase) * 14) * dt;
      n.y += n.vy * dt;
      n.vy *= Math.pow(0.985, dt * 60);
      const alpha = Math.sin(Math.min(1, age) * Math.PI) * 0.92;
      const rot = Math.sin(simTime * 4.5 + n.phase) * 0.24;

      ctx.save();
      ctx.translate(n.x, n.y);
      ctx.rotate(rot);
      ctx.font = `700 ${n.size.toFixed(1)}px system-ui, -apple-system, sans-serif`;
      ctx.shadowColor = `rgba(${n.color[0]}, ${n.color[1]}, ${n.color[2]}, ${(alpha * 0.78).toFixed(3)})`;
      ctx.shadowBlur = 9;
      ctx.fillStyle = `rgba(${n.color[0]}, ${n.color[1]}, ${n.color[2]}, ${alpha.toFixed(3)})`;
      ctx.fillText(n.glyph, 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  function pickOwlPerch(barLedge) {
    if (!owlPerches.length) return null;
    // First visit always greets the user on the FREQ logo in the top-left (or launcher title)!
    if (owlVisitCount === 0) {
      const brand = owlPerches.find((p) => p.key === "brand" || p.key === "launcher-brand");
      if (brand) return brand;
    }
    const candidates = owlPerches.filter((p) => p.key !== lastOwlPerchKey);
    const pool = candidates.length ? candidates : owlPerches;
    const chosen = pool[Math.floor(Math.random() * pool.length)];
    if (chosen && chosen.onSnow && barLedge) {
      return {
        ...chosen,
        y: getSnowYAt(barLedge, chosen.x)
      };
    }
    return chosen;
  }

  function resolveOwlPerchCoords(perch, barLedge) {
    if (!perch) return null;
    const fresh = owlPerches.find((p) => p.key === perch.key);
    if (!fresh) return null;
    if (fresh.onSnow && barLedge) {
      return { x: fresh.x, y: getSnowYAt(barLedge, fresh.x) };
    }
    return { x: fresh.x, y: fresh.y };
  }

  function pickHangoutPerch() {
    const elevated = owlPerches.filter((p) => !p.onSnow);
    if (!elevated.length) return null;
    const preferred = elevated.filter((p) => p.key === "search" || p.key.startsWith("card-") || p.key === "brand");
    const pool = preferred.length ? preferred : elevated;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function pickSafeSnowReturnX(barLedge) {
    if (!barLedge) return vw * 0.35;
    const leftSafe = barLedge.left + Math.min(180, barLedge.width * 0.24);
    const rightSafe = barLedge.right - Math.min(180, barLedge.width * 0.22);
    if (snowman && Math.abs(leftSafe - snowman.x) > Math.abs(rightSafe - snowman.x)) {
      return leftSafe;
    }
    return rightSafe;
  }

  // Snowy Owl that glides in, puffs snow clouds on landing/takeoff, and very rarely takes the bunny for a cozy hangout!
  function updateAndDrawSnowOwl(dt, barLedge) {
    // On Lyrics Stage, invite the white owl straight onto the top of the album artwork for a musical duet!
    if (isStageMode && stageArtPerch) {
      if (!owl) {
        const startX = -44;
        const startY = Math.max(36, stageArtPerch.y - 68);
        owl = {
          state: "stage_duet_approach",
          perch: { key: "stage-art-white", x: stageArtPerch.whiteX, y: stageArtPerch.y, onSnow: false },
          visitCabin: false,
          carryingBunny: false,
          inBackground: false,
          depthScale: 1,
          depthAlpha: 1,
          x: startX,
          y: startY,
          startX,
          startY,
          ctrlX: (startX + stageArtPerch.whiteX) * 0.52,
          ctrlY: Math.max(24, Math.min(startY, stageArtPerch.y) - 42),
          t: 0,
          dur: 1.5,
          dir: 1,
          wingPhase: 0,
          perchTimer: 0,
          perchDur: 9999,
          blinkTimer: 1.6,
          blinking: 0,
          headTilt: 0,
          headTarget: 0.08,
          headTimer: 1.4,
          exitRight: false
        };
      } else if (owl.state !== "stage_duet_approach" && owl.state !== "stage_duet_perched") {
        if (owl.carryingBunny && bunny) {
          bunny.state = "stage_family";
          bunny.y = undefined;
          owl.carryingBunny = false;
        }
        setBrandJamming(false);
        owl.state = "stage_duet_approach";
        owl.perch = { key: "stage-art-white", x: stageArtPerch.whiteX, y: stageArtPerch.y, onSnow: false };
        owl.inBackground = false;
        owl.depthScale = 1;
        owl.depthAlpha = 1;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.ctrlX = (owl.x + stageArtPerch.whiteX) * 0.5;
        owl.ctrlY = Math.max(24, Math.min(owl.y, stageArtPerch.y) - 46);
        owl.t = 0;
        owl.dur = 1.35;
      }
    }

    if (!owlPerches.length && !(isStageMode && stageArtPerch)) {
      if (bunny && (bunny.state === "carried" || bunny.state === "hangout")) {
        bunny.state = "hop";
      }
      owl = null;
      return;
    }

    if (!owl) {
      if (simTime >= nextOwlAt) {
        // Forced Owl & Bunny distant-cabin visit triggered by clicking the glowing alpine cabin!
        let forcedCabinTrigger = false;
        if (forceOwlBunnyCabinVisit && barLedge && cabinHitRect) {
          if (!bunny) {
            // Gently place the bunny onto the snowbank so the owl can swoop right in for pickup
            bunny = {
              x: barLedge.left + Math.min(240, barLedge.width * 0.28),
              dir: 1,
              state: "hop",
              hopPhase: 0,
              pauseTimer: 0,
              wiggleTime: 0,
              hopsUntilPause: 3,
              interactedSnowman: false,
              actionT: 0,
              actionDur: 0.8,
              startX: 0,
              targetX: 0,
              arcH: 48,
              jumpY: 0,
              rot: 0,
              knockedTriggered: false
            };
          }
          if (bunny.state === "hop" || bunny.state === "pause") {
            forcedCabinTrigger = true;
            forceOwlBunnyCabinVisit = false;
          }
        }

        // Very rare organic wholesome Owl & Bunny Hangout check (~14% chance when bunny is strolling safely)
        const canHangout =
          forcedCabinTrigger ||
          (owlVisitCount >= 1 &&
            simTime >= owlHangoutCooldown &&
            barLedge &&
            bunny &&
            (bunny.state === "hop" || bunny.state === "pause") &&
            bunny.x > barLedge.left + 90 &&
            bunny.x < barLedge.right - 90 &&
            (!snowman || Math.abs(bunny.x - snowman.x) > 70) &&
            Math.random() < 0.14);

        if (canHangout) {
          const hangoutPerch = forcedCabinTrigger ? null : pickHangoutPerch();
          if (forcedCabinTrigger || hangoutPerch) {
            owlVisitCount += 1;
            owlHangoutCooldown = simTime + (forcedCabinTrigger ? 35 : 95 + Math.random() * 45);
            const bGroundY = getSnowYAt(barLedge, bunny.x);
            const enterFromRight = bunny.x < vw * 0.55;
            const startX = enterFromRight ? vw + 44 : -44;
            const startY = Math.max(36, Math.min(vh * 0.28, bGroundY - 210));
            owl = {
              state: "pickup_approach", // pickup_approach | carry_to_cabin | cabin_visit | carry_from_cabin | carry_to_perch | hangout | carry_return | depart
              perch: hangoutPerch,
              visitCabin: forcedCabinTrigger,
              isFreqHangout: !forcedCabinTrigger && hangoutPerch?.key === "brand",
              carryingBunny: false,
              inBackground: false,
              depthScale: 1,
              depthAlpha: 1,
              x: startX,
              y: startY,
              startX,
              startY,
              ctrlX: (startX + bunny.x) * 0.5,
              ctrlY: Math.max(60, bGroundY - 125),
              returnX: pickSafeSnowReturnX(barLedge),
              t: 0,
              dur: 2.0,
              dir: enterFromRight ? -1 : 1,
              wingPhase: 0,
              perchTimer: 0,
              perchDur: forcedCabinTrigger ? 5.2 : 6.8 + Math.random() * 2.6,
              blinkTimer: 1.4,
              blinking: 0,
              headTilt: 0,
              headTarget: 0,
              headTimer: 1.1,
              exitRight: true
            };
            return;
          }
        }

        const target = pickOwlPerch(barLedge);
        if (!target) return;
        owlVisitCount += 1;
        lastOwlPerchKey = target.key;

        const enterFromRight = target.x < vw * 0.58 ? true : Math.random() < 0.35;
        const startX = enterFromRight ? vw + 44 : -44;
        const startY = Math.max(24, Math.min(vh * 0.32, target.y - 30 + (Math.random() - 0.5) * 65));
        const isBrandPerch = target.key === "brand" || target.key === "launcher-brand";
        owl = {
          state: "approach", // approach | perched | depart
          perch: target,
          visitCabin: false,
          carryingBunny: false,
          inBackground: false,
          depthScale: 1,
          depthAlpha: 1,
          x: startX,
          y: startY,
          startX,
          startY,
          ctrlX: (startX + target.x) * 0.5,
          ctrlY: Math.min(vh - 150, Math.max(58, Math.min(startY, target.y) + 52)),
          t: 0,
          dur: 2.3 + Math.min(1.2, Math.abs(startX - target.x) / 900),
          dir: enterFromRight ? -1 : 1,
          wingPhase: 0,
          perchTimer: 0,
          perchDur: isBrandPerch ? 20.0 : 6.5 + Math.random() * 3.8,
          blinkTimer: 1.4 + Math.random() * 2.0,
          blinking: 0,
          headTilt: 0,
          headTarget: 0,
          headTimer: 1.3,
          exitRight: target.x < vw * 0.55
        };
      }
      setBrandJamming(false);
      return;
    }

    let wingLift = 0;
    let bodyLean = 0;
    let isFlying = true;
    owl.inBackground = false;
    owl.depthScale = 1;
    owl.depthAlpha = 1;

    const liveTarget = resolveOwlPerchCoords(owl.perch, barLedge);

    if (owl.state === "pickup_approach") {
      if (!bunny || !barLedge) {
        owl.state = "depart";
        owl.t = 0;
        owl.dur = 2.2;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.ctrlX = vw * 0.5;
        owl.ctrlY = Math.max(30, owl.y - 50);
      } else {
        const targetX = bunny.x;
        const targetY = getSnowYAt(barLedge, bunny.x) - 16;
        owl.t += dt / owl.dur;
        const u = Math.min(1, owl.t);
        const e = 1 - Math.pow(1 - u, 2.2);
        const inv = 1 - e;
        const prevX = owl.x;
        owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * targetX;
        owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * targetY;
        owl.dir = owl.x < prevX ? -1 : 1;

        // Pause the bunny gently as the owl swoops down to scoop it up
        if (u > 0.65 && bunny.state === "hop") {
          bunny.state = "pause";
          bunny.pauseTimer = 1.6;
        }

        owl.wingPhase += dt * (u > 0.72 ? 17 : 11);
        wingLift = Math.sin(owl.wingPhase) * 13;
        bodyLean = 0.24;

        if (u >= 1) {
          spawnOwlSnowCloud(targetX, targetY + 14, 0, barLedge, 1.05);
          bunny.state = "carried";
          owl.carryingBunny = true;
          owl.t = 0;
          owl.startX = owl.x;
          owl.startY = owl.y;

          if (owl.visitCabin && cabinHitRect) {
            owl.state = "carry_to_cabin";
            owl.dur = 3.2;
            const cx = cabinHitRect.cx;
            const cy = cabinHitRect.cy;
            owl.ctrlX = (owl.startX + cx) * 0.5;
            owl.ctrlY = Math.max(48, Math.min(owl.startY, cy) - 115);
          } else {
            owl.state = "carry_to_perch";
            owl.dur = 2.55;
            const dest = liveTarget || { x: vw * 0.5, y: 58 };
            owl.ctrlX = (owl.startX + dest.x) * 0.5;
            owl.ctrlY = Math.max(32, Math.min(owl.startY, dest.y) - 65);
          }
        }
      }
    } else if (owl.state === "carry_to_cabin") {
      if (!cabinHitRect || !bunny) {
        owl.state = "carry_return";
        owl.t = 0;
        owl.dur = 2.2;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.ctrlX = (owl.x + (owl.returnX || vw * 0.35)) * 0.5;
        owl.ctrlY = Math.max(40, owl.y - 45);
      } else {
        const cx = cabinHitRect.cx;
        const cy = cabinHitRect.cy;
        owl.t += dt / owl.dur;
        const u = Math.min(1, owl.t);
        const e = u * u * (3 - 2 * u);
        const inv = 1 - e;
        const prevX = owl.x;
        owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * cx;
        owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * cy;
        owl.dir = owl.x < prevX ? -1 : 1;

        // Smooth perspective shrink as owl & bunny fly deep into the alpine mountain background!
        owl.depthScale = 1 - Math.pow(e, 0.85) * 0.84; // 1.0 -> 0.16
        owl.inBackground = u >= 0.36;
        owl.depthAlpha = u > 0.88 ? Math.max(0, 1 - (u - 0.88) / 0.12) : 1;

        owl.wingPhase += dt * (12.5 + u * 3);
        wingLift = Math.sin(owl.wingPhase) * 14;
        bodyLean = 0.14;

        bunny.x = owl.x;
        bunny.y = owl.y + (18 + Math.sin(owl.wingPhase) * 1.4) * owl.depthScale;
        bunny.dir = owl.dir;

        if (u >= 1) {
          owl.state = "cabin_visit";
          owl.perchTimer = 0;
          owl.inBackground = true;
          owl.depthScale = 0.16;
          owl.depthAlpha = 0;
          bunny.state = "in_cabin";
          // Warm cozy arrival puff out of the cabin smokestack!
          for (let i = 0; i < 4; i++) {
            if (chimneySmoke.length < 34) {
              chimneySmoke.push({
                x: cx + 3.2 + (Math.random() - 0.5) * 2,
                y: cy - 6.8 - i * 1.2,
                vx: windX * 9 + (Math.random() - 0.5) * 6,
                vy: -12 - Math.random() * 5,
                r: 2.1 + Math.random() * 1.1,
                grow: 3.9 + Math.random() * 1.8,
                life: 2.4 + Math.random() * 1.2,
                maxLife: 3.6
              });
            }
          }
        }
      }
    } else if (owl.state === "cabin_visit") {
      // Owl & Bunny are warming up inside the distant glowing mountain cabin!
      isFlying = false;
      owl.inBackground = true;
      owl.depthAlpha = 0;
      owl.perchTimer += dt;
      if (owl.perchTimer >= owl.perchDur) {
        const cx = cabinHitRect ? cabinHitRect.cx : vw * 0.62;
        const cy = cabinHitRect ? cabinHitRect.cy : vh * 0.65;
        owl.state = "carry_from_cabin";
        owl.t = 0;
        owl.dur = 3.1;
        owl.x = cx;
        owl.y = cy;
        owl.startX = cx;
        owl.startY = cy;
        owl.returnX = pickSafeSnowReturnX(barLedge);
        const retY = barLedge ? getSnowYAt(barLedge, owl.returnX) - 16 : vh - 80;
        owl.ctrlX = (cx + owl.returnX) * 0.5;
        owl.ctrlY = Math.max(46, Math.min(cy, retY) - 110);
        owl.carryingBunny = !!bunny;
        if (bunny) {
          bunny.state = "carried";
          bunny.x = cx;
          bunny.y = cy;
        }
      }
      return;
    } else if (owl.state === "carry_from_cabin") {
      const targetX = owl.returnX || vw * 0.35;
      const targetY = barLedge ? getSnowYAt(barLedge, targetX) - 16 : vh - 80;
      owl.t += dt / owl.dur;
      const u = Math.min(1, owl.t);
      const e = u * u * (3 - 2 * u);
      const inv = 1 - e;
      const prevX = owl.x;
      owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * targetX;
      owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * targetY;
      owl.dir = owl.x < prevX ? -1 : 1;

      // Smooth perspective growth emerging from the alpine cabin back into the foreground!
      owl.depthScale = 0.16 + Math.pow(e, 1.15) * 0.84; // 0.16 -> 1.0
      owl.inBackground = u < 0.56;
      owl.depthAlpha = u < 0.12 ? u / 0.12 : 1;

      owl.wingPhase += dt * (u > 0.8 ? 16 : 12.5);
      wingLift = Math.sin(owl.wingPhase) * 13.5;
      bodyLean = 0.17;

      if (bunny && owl.carryingBunny) {
        bunny.x = owl.x;
        bunny.y = owl.y + (18 + Math.sin(owl.wingPhase) * 1.2) * owl.depthScale;
        bunny.dir = owl.dir;
      }

      if (u >= 1) {
        spawnOwlSnowCloud(targetX, targetY + 14, 0, barLedge, 1.15);
        if (bunny) {
          bunny.x = targetX;
          bunny.y = undefined;
          bunny.state = "cabin_greet";
          bunny.hangoutJumpT = 0;
          bunny.hangoutJumpDur = 0.54;
          bunny.hangoutTurnLanded = false;
          bunny.greetTimer = 2.0;
          bunny.blinkTimer = 0.9;
          bunny.blinking = 0;
          bunny.interactedSnowman = false;
        }
        owl.carryingBunny = false;
        owl.inBackground = false;
        owl.depthScale = 1;
        owl.depthAlpha = 1;
        owl.state = "depart";
        owl.t = 0;
        owl.dur = 2.6;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.exitRight = owl.x < vw * 0.55;
        owl.ctrlX = owl.exitRight ? Math.min(vw - 60, owl.x + vw * 0.36) : Math.max(60, owl.x - vw * 0.36);
        owl.ctrlY = Math.max(24, owl.y - 110);
        owl.dir = owl.exitRight ? 1 : -1;
      }
    } else if (owl.state === "carry_to_perch") {
      const dest = liveTarget;
      if (!dest || !bunny) {
        owl.state = "carry_return";
        owl.t = 0;
        owl.dur = 2.2;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.ctrlX = (owl.x + (owl.returnX || vw * 0.35)) * 0.5;
        owl.ctrlY = Math.max(40, owl.y - 45);
      } else {
        owl.t += dt / owl.dur;
        const u = Math.min(1, owl.t);
        const e = u * u * (3 - 2 * u);
        const inv = 1 - e;
        const prevX = owl.x;
        owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * dest.x;
        owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * dest.y;
        owl.dir = owl.x < prevX ? -1 : 1;

        owl.wingPhase += dt * 13.5;
        wingLift = Math.sin(owl.wingPhase) * 14;
        bodyLean = 0.16;

        // Draw the dangling bunny gently held beneath the owl's talons!
        bunny.x = owl.x;
        bunny.y = owl.y + 18 + Math.sin(owl.wingPhase) * 1.4;
        bunny.dir = owl.dir;

        if (u >= 1) {
          owl.state = "hangout";
          owl.carryingBunny = false;
          owl.x = dest.x;
          owl.y = dest.y;
          owl.perchTimer = 0;
          const bunnySide = owl.isFreqHangout ? 22 : (dest.x > vw * 0.62 ? -22 : 22);
          owl.bunnyOffsetX = bunnySide;
          owl.dir = bunnySide > 0 ? 1 : -1;
          bunny.state = "hangout";
          bunny.x = dest.x + bunnySide;
          bunny.y = dest.y + 1;
          bunny.dir = bunnySide > 0 ? -1 : 1;
          bunny.wiggleTime = 0;
          bunny.hangoutJumpT = 0;
          bunny.hangoutJumpDur = 0.56;
          bunny.hangoutTurnLanded = false;
          bunny.blinkTimer = 1.6 + Math.random() * 1.8;
          bunny.blinking = 0;
          spawnOwlSnowCloud(dest.x + bunnySide * 0.4, dest.y + 1, 0, null, 1.15);
        }
      }
    } else if (owl.state === "hangout") {
      if (!liveTarget || !bunny) {
        owl.perchTimer = owl.perchDur;
      } else {
        owl.x = liveTarget.x;
        owl.y = liveTarget.y;
        bunny.x = liveTarget.x + (owl.bunnyOffsetX || 22);
        bunny.y = liveTarget.y + 1;
        bunny.wiggleTime += dt;
      }
      isFlying = false;
      owl.perchTimer += dt;

      owl.blinkTimer -= dt;
      if (owl.blinkTimer <= 0) {
        owl.blinking = 0.16;
        owl.blinkTimer = 1.9 + Math.random() * 2.2;
      }
      if (owl.blinking > 0) owl.blinking = Math.max(0, owl.blinking - dt);

      const isJammingBrand = !!(owl.perch && (owl.perch.key === "brand" || owl.perch.key === "launcher-brand"));
      setBrandJamming(isJammingBrand);
      if (isJammingBrand && simTime >= nextMusicNoteAt) {
        nextMusicNoteAt = simTime + 0.48 + Math.random() * 0.34;
        spawnOwlMusicNote(owl.x, owl.y);
      }

      owl.headTimer -= dt;
      if (owl.headTimer <= 0) {
        // Look fondly over toward the bunny sitting beside it
        const towardBunny = (owl.bunnyOffsetX || 22) > 0 ? 0.22 : -0.22;
        owl.headTarget = Math.random() < 0.65 ? towardBunny : (Math.random() - 0.5) * 0.28;
        owl.headTimer = 1.1 + Math.random() * 1.5;
      }
      owl.headTilt += (owl.headTarget - owl.headTilt) * Math.min(1, dt * 5.5);

      if (owl.perchTimer >= owl.perchDur) {
        setBrandJamming(false);
        spawnOwlSnowCloud(owl.x + (owl.bunnyOffsetX || 22) * 0.4, owl.y + 1, -owl.dir, null, 1.1);
        if (bunny) bunny.state = "carried";
        owl.carryingBunny = !!bunny;
        owl.state = "carry_return";
        owl.t = 0;
        owl.dur = 2.45;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.returnX = pickSafeSnowReturnX(barLedge);
        const retY = barLedge ? getSnowYAt(barLedge, owl.returnX) - 16 : vh - 80;
        owl.ctrlX = (owl.startX + owl.returnX) * 0.5;
        owl.ctrlY = Math.max(36, Math.min(owl.startY, retY) - 48);
      }
    } else if (owl.state === "carry_return") {
      setBrandJamming(false);
      const targetX = owl.returnX || vw * 0.35;
      const targetY = barLedge ? getSnowYAt(barLedge, targetX) - 16 : vh - 80;
      owl.t += dt / owl.dur;
      const u = Math.min(1, owl.t);
      const e = 1 - Math.pow(1 - u, 2.1);
      const inv = 1 - e;
      const prevX = owl.x;
      owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * targetX;
      owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * targetY;
      owl.dir = owl.x < prevX ? -1 : 1;

      owl.wingPhase += dt * (u > 0.78 ? 16 : 12.5);
      wingLift = Math.sin(owl.wingPhase) * 13;
      bodyLean = 0.18;

      if (bunny && owl.carryingBunny) {
        bunny.x = owl.x;
        bunny.y = owl.y + 18 + Math.sin(owl.wingPhase) * 1.2;
        bunny.dir = owl.dir;
      }

      if (u >= 1) {
        spawnOwlSnowCloud(targetX, targetY + 14, 0, barLedge, 1.15);
        if (bunny) {
          bunny.x = targetX;
          bunny.y = undefined;
          bunny.state = "pause";
          bunny.pauseTimer = 1.1;
          bunny.wiggleTime = 0;
          bunny.interactedSnowman = false;
        }
        owl.carryingBunny = false;
        owl.state = "depart";
        owl.t = 0;
        owl.dur = 2.6;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.exitRight = owl.x < vw * 0.55;
        owl.ctrlX = owl.exitRight ? Math.min(vw - 60, owl.x + vw * 0.36) : Math.max(60, owl.x - vw * 0.36);
        owl.ctrlY = Math.max(24, owl.y - 110);
        owl.dir = owl.exitRight ? 1 : -1;
      }
    } else if (owl.state === "approach") {
      if (!liveTarget) {
        owl.state = "depart";
        owl.t = 0;
        owl.dur = 2.4;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.ctrlX = vw * 0.5;
        owl.ctrlY = Math.max(28, owl.y - 40);
      } else {
        owl.t += dt / owl.dur;
        const u = Math.min(1, owl.t);
        const e = 1 - Math.pow(1 - u, 2.2);
        const inv = 1 - e;
        const prevX = owl.x;
        owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * liveTarget.x;
        owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * liveTarget.y;
        owl.dir = owl.x < prevX ? -1 : 1;

        const flapSpeed = u > 0.76 ? 18 : 10.5;
        owl.wingPhase += dt * flapSpeed;
        wingLift = Math.sin(owl.wingPhase) * (u > 0.78 ? 11 : 14);
        bodyLean = u > 0.78 ? (1 - u) * 1.1 : 0.26;

        if (u >= 1) {
          owl.state = "perched";
          owl.x = liveTarget.x;
          owl.y = liveTarget.y;
          owl.perchTimer = 0;
          owl.dir = 1;
          // Billowing snow-cloud poof on landing!
          spawnOwlSnowCloud(liveTarget.x, liveTarget.y + 1, 0, owl.perch?.onSnow ? barLedge : null, 1.1);
        }
      }
    } else if (owl.state === "perched") {
      if (!liveTarget) {
        owl.perchTimer = owl.perchDur;
      } else {
        owl.x = liveTarget.x;
        owl.y = liveTarget.y;
      }
      isFlying = false;
      owl.perchTimer += dt;

      owl.blinkTimer -= dt;
      if (owl.blinkTimer <= 0) {
        owl.blinking = 0.16;
        owl.blinkTimer = 2.0 + Math.random() * 2.8;
      }
      if (owl.blinking > 0) owl.blinking = Math.max(0, owl.blinking - dt);

      const isJammingBrand = !!(owl.perch && (owl.perch.key === "brand" || owl.perch.key === "launcher-brand"));
      setBrandJamming(isJammingBrand);
      if (isJammingBrand) {
        owl.headTilt = Math.sin(simTime * 6.8 * 0.5) * 0.24;
        if (simTime >= nextMusicNoteAt) {
          nextMusicNoteAt = simTime + 0.44 + Math.random() * 0.34;
          spawnOwlMusicNote(owl.x, owl.y);
        }
      } else {
        owl.headTimer -= dt;
        if (owl.headTimer <= 0) {
          owl.headTarget = (Math.random() - 0.5) * 0.34;
          owl.headTimer = 1.3 + Math.random() * 1.8;
        }
        owl.headTilt += (owl.headTarget - owl.headTilt) * Math.min(1, dt * 5.5);
      }

      if (owl.perchTimer >= owl.perchDur) {
        setBrandJamming(false);
        owl.state = "depart";
        owl.t = 0;
        owl.dur = 2.8;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.exitRight = owl.x < vw * 0.55;
        owl.ctrlX = owl.exitRight ? Math.min(vw - 60, owl.x + vw * 0.36) : Math.max(60, owl.x - vw * 0.36);
        owl.ctrlY = Math.max(18, owl.y - 52);
        owl.dir = owl.exitRight ? 1 : -1;
        // Billowing snow-cloud poof on takeoff!
        spawnOwlSnowCloud(owl.x, owl.y + 1, -owl.dir, owl.perch?.onSnow ? barLedge : null, 1.05);
      }
    } else if (owl.state === "stage_duet_approach") {
      setBrandJamming(false);
      if (!isStageMode || !stageArtPerch) {
        owl.state = "depart";
        owl.t = 0;
        owl.dur = 2.0;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.exitRight = false;
        owl.ctrlX = Math.max(40, owl.x * 0.5);
        owl.ctrlY = Math.max(22, owl.y - 45);
      } else {
        owl.t += dt / owl.dur;
        const u = Math.min(1, owl.t);
        const e = 1 - Math.pow(1 - u, 2.2);
        const inv = 1 - e;
        const prevX = owl.x;
        owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * stageArtPerch.whiteX;
        owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * stageArtPerch.y;
        owl.dir = owl.x < prevX ? -1 : 1;

        const flapSpeed = u > 0.76 ? 17 : 10.5;
        owl.wingPhase += dt * flapSpeed;
        wingLift = Math.sin(owl.wingPhase) * (u > 0.78 ? 10 : 13.5);
        bodyLean = u > 0.78 ? (1 - u) * 1.0 : 0.24;

        if (u >= 1) {
          owl.state = "stage_duet_perched";
          owl.x = stageArtPerch.whiteX;
          owl.y = stageArtPerch.y;
          owl.dir = 1;
          spawnOwlSnowCloud(stageArtPerch.whiteX, stageArtPerch.y + 1, 0, null, 0.72);
        }
      }
    } else if (owl.state === "stage_duet_perched") {
      setBrandJamming(false);
      if (!isStageMode || !stageArtPerch) {
        owl.state = "depart";
        owl.t = 0;
        owl.dur = 2.1;
        owl.startX = owl.x;
        owl.startY = owl.y;
        owl.exitRight = false;
        owl.ctrlX = Math.max(40, owl.x * 0.45);
        owl.ctrlY = Math.max(22, owl.y - 54);
        owl.dir = -1;
        spawnOwlSnowCloud(owl.x, owl.y + 1, 1, null, 0.75);
      } else {
        isFlying = false;
        owl.x = stageArtPerch.whiteX;
        owl.y = stageArtPerch.y;

        owl.blinkTimer -= dt;
        if (owl.blinkTimer <= 0) {
          owl.blinking = 0.16;
          owl.blinkTimer = 2.1 + Math.random() * 2.5;
        }
        if (owl.blinking > 0) owl.blinking = Math.max(0, owl.blinking - dt);

        // Gentle musical sway & affectionate tilt toward the black bird beside it
        owl.headTilt = 0.08 + Math.sin(simTime * 3.1) * 0.16;

        if (simTime >= nextStageBirdNoteAt) {
          nextStageBirdNoteAt = simTime + 1.15 + Math.random() * 0.95;
          const midX = stageArtPerch.whiteX + (stageArtPerch.blackX - stageArtPerch.whiteX) * (0.25 + Math.random() * 0.5);
          spawnOwlMusicNote(midX, stageArtPerch.y - 6);
        }
      }
    } else if (owl.state === "depart") {
      setBrandJamming(false);
      owl.t += dt / owl.dur;
      const u = Math.min(1, owl.t);
      const e = u * u * (3 - 2 * u);
      const inv = 1 - e;
      const endX = owl.exitRight ? vw + 52 : -52;
      const endY = 22 + Math.sin(simTime) * 18;
      owl.x = inv * inv * owl.startX + 2 * inv * e * owl.ctrlX + e * e * endX;
      owl.y = inv * inv * owl.startY + 2 * inv * e * owl.ctrlY + e * e * endY;
      owl.dir = owl.exitRight ? 1 : -1;

      owl.wingPhase += dt * 13.5;
      wingLift = Math.sin(owl.wingPhase) * 14;
      bodyLean = 0.24;

      if (u >= 1) {
        owl = null;
        nextOwlAt = simTime + 14 + Math.random() * 11;
        return;
      }
    }

    const useBg = !!owl.inBackground && !!bgCtx;
    const g = useBg ? bgCtx : ctx;
    const dScale = typeof owl.depthScale === "number" ? owl.depthScale : 1;
    const dAlpha = typeof owl.depthAlpha === "number" ? owl.depthAlpha : 1;
    if (dAlpha <= 0.01) return;

    // When carrying the bunny in the distant background layer, render the scaled dangling bunny right behind the owl's talons!
    if (owl.carryingBunny && bunny && (useBg || dScale < 0.99)) {
      g.save();
      g.globalAlpha = dAlpha;
      g.translate(bunny.x, bunny.y);
      g.scale(dScale, dScale);
      const earWiggle = Math.sin(simTime * 10) * 0.24;
      const swayRot = Math.sin(simTime * 7.5) * 0.1;
      drawBunnySprite(
        0,
        0,
        bunny.dir,
        {
          jumpOffset: 6,
          bodyRot: swayRot,
          dizzyStars: false,
          earWiggle,
          hopPhase: 0.5,
          showShadow: false
        },
        g
      );
      g.restore();
    }

    g.save();
    g.globalAlpha = dAlpha;
    g.translate(owl.x, owl.y);
    if (dScale !== 1) g.scale(dScale, dScale);

    if (isFlying) {
      g.scale(owl.dir, 1);
      g.rotate(bodyLean * 0.45);

      // Far wing behind body
      g.fillStyle = "#dce8f8";
      g.beginPath();
      g.moveTo(-2, -10);
      g.quadraticCurveTo(-13, -15 - wingLift * 0.85, -24, -10 - wingLift * 0.95);
      g.quadraticCurveTo(-12, -5 - wingLift * 0.35, -3, -6);
      g.closePath();
      g.fill();

      // Tail feathers
      g.fillStyle = "#e2edf9";
      g.beginPath();
      g.moveTo(-6, -6);
      g.lineTo(-15, -3);
      g.lineTo(-13, -8.5);
      g.closePath();
      g.fill();

      // Plump snowy body
      g.fillStyle = "#f7fbff";
      g.beginPath();
      g.ellipse(0, -8.5, 9.5, 5.8, -0.1, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = "rgba(100, 122, 152, 0.38)";
      g.fillRect(-4, -10, 2.2, 1.1);
      g.fillRect(-1, -8, 2.4, 1.1);

      // Round head
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(7.8, -11.4, 4.9, 0, Math.PI * 2);
      g.fill();

      // Friendly sky-blue owl eye & dark beak
      g.fillStyle = "#38bdf8";
      g.beginPath();
      g.arc(9.4, -12.0, 1.5, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#0f172a";
      g.beginPath();
      g.arc(9.6, -12.0, 0.72, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(9.25, -12.35, 0.35, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#1e293b";
      g.beginPath();
      g.moveTo(12.2, -11.3);
      g.lineTo(14.5, -10.5);
      g.lineTo(12.1, -9.8);
      g.closePath();
      g.fill();

      // Near outstretched snowy wing with delicate barred tips
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.moveTo(1, -10);
      g.quadraticCurveTo(-8, -19 - wingLift, -22, -13 - wingLift * 1.15);
      g.quadraticCurveTo(-11, -6 - wingLift * 0.35, 3, -6.5);
      g.closePath();
      g.fill();

      g.strokeStyle = "rgba(114, 138, 170, 0.42)";
      g.lineWidth = 0.9;
      g.beginPath();
      g.moveTo(-10, -13 - wingLift * 0.65);
      g.lineTo(-14, -12 - wingLift * 0.78);
      g.moveTo(-14, -11.5 - wingLift * 0.75);
      g.lineTo(-18, -10.5 - wingLift * 0.92);
      g.stroke();

      // Tucked talons
      g.strokeStyle = "#cbd5e1";
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(1, -3);
      g.lineTo(2.5, 0);
      g.moveTo(4, -3);
      g.lineTo(5.2, 0);
      g.stroke();
    } else {
      const isJammingBrand =
        (owl.state === "perched" || owl.state === "hangout") &&
        !!(owl.perch && (owl.perch.key === "brand" || owl.perch.key === "launcher-brand"));
      const isStageDuet = owl.state === "stage_duet_perched";
      const jamBeat = simTime * (isStageDuet ? 5.6 : 6.8);
      const jamBob = isJammingBrand ? Math.abs(Math.sin(jamBeat)) * 2.1 : isStageDuet ? Math.abs(Math.sin(jamBeat)) * 1.45 : 0;
      const jamSway = isJammingBrand ? Math.sin(jamBeat * 0.5) * 0.08 : isStageDuet ? Math.sin(jamBeat * 0.5) * 0.07 : 0;
      const breathe = isJammingBrand || isStageDuet ? jamBob * 0.55 : Math.sin(simTime * 2.4) * 0.4;

      // Soft pulsing luminous aura behind the owl while jamming on the FREQ logo
      if (isJammingBrand) {
        const pulse = 0.5 + 0.5 * Math.sin(jamBeat);
        const auraR = 20 + pulse * 7;
        const aura = g.createRadialGradient(0, -10, 2, 0, -10, auraR);
        aura.addColorStop(0, `rgba(125, 211, 252, ${(0.24 + pulse * 0.16).toFixed(3)})`);
        aura.addColorStop(0.6, `rgba(56, 189, 248, ${(0.10 + pulse * 0.08).toFixed(3)})`);
        aura.addColorStop(1, "rgba(56, 189, 248, 0)");
        g.fillStyle = aura;
        g.beginPath();
        g.arc(0, -10, auraR, 0, Math.PI * 2);
        g.fill();
      }

      g.fillStyle = "rgba(15, 23, 42, 0.32)";
      g.beginPath();
      g.ellipse(0, 0.5, 6.8, 1.8, 0, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = "#cbd5e1";
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(-2.6, -1.5);
      g.lineTo(-3.2, 0.6);
      g.moveTo(2.6, -1.5);
      g.lineTo(3.2, 0.6);
      g.stroke();

      g.save();
      g.rotate(jamSway);

      g.fillStyle = "#dce8f8";
      g.beginPath();
      g.moveTo(-3.5, -3);
      g.lineTo(-7.5, 2.2);
      g.lineTo(-2.5, 1.4);
      g.closePath();
      g.fill();

      const bodyGrad = g.createRadialGradient(-1.5, -10, 1, 0, -8, 10);
      bodyGrad.addColorStop(0, "#ffffff");
      bodyGrad.addColorStop(0.8, "#edf4fc");
      bodyGrad.addColorStop(1, "#cadbf0");
      g.fillStyle = bodyGrad;
      g.beginPath();
      g.ellipse(0, -8.2 + breathe * 0.4, 6.8, 8.2, 0, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = "rgba(118, 142, 174, 0.38)";
      g.lineWidth = 0.9;
      g.beginPath();
      g.arc(-2.5, -7.8 - (isJammingBrand ? jamBob * 0.45 : 0), 5.2, Math.PI * 0.65, Math.PI * 1.45);
      g.arc(2.5, -7.8 - (isJammingBrand ? jamBob * 0.45 : 0), 5.2, -Math.PI * 0.45, Math.PI * 0.35);
      g.stroke();

      g.fillStyle = "rgba(100, 122, 152, 0.4)";
      g.fillRect(-4.2, -9.5, 1.8, 1);
      g.fillRect(2.4, -9.2, 1.8, 1);
      g.fillRect(-3.6, -6.4, 1.9, 1);
      g.fillRect(1.8, -6.2, 1.9, 1);

      g.save();
      g.translate(0, -15.6 + breathe + (isJammingBrand ? jamBob * 0.65 : 0));
      g.rotate(owl.headTilt);

      g.fillStyle = "#ffffff";
      g.beginPath();
      g.arc(0, 0, 5.4, 0, Math.PI * 2);
      g.fill();

      g.fillStyle = "rgba(226, 238, 252, 0.45)";
      g.beginPath();
      g.ellipse(0, 0.4, 4.3, 3.2, 0, 0, Math.PI * 2);
      g.fill();

      if (owl.blinking > 0) {
        g.strokeStyle = "#334155";
        g.lineWidth = 1.05;
        g.beginPath();
        g.arc(-2.1, -0.1, 1.15, Math.PI * 1.12, Math.PI * 1.88);
        g.stroke();
        g.beginPath();
        g.arc(2.1, -0.1, 1.15, Math.PI * 1.12, Math.PI * 1.88);
        g.stroke();
      } else {
        // Friendly bright sky-blue eyes with gentle pupils & warm catchlights
        g.fillStyle = "#38bdf8";
        g.beginPath();
        g.arc(-2.1, -0.3, 1.6, 0, Math.PI * 2);
        g.arc(2.1, -0.3, 1.6, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = "#0f172a";
        g.beginPath();
        g.arc(-2.1, -0.3, 0.78, 0, Math.PI * 2);
        g.arc(2.1, -0.3, 0.78, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(-2.5, -0.7, 0.42, 0, Math.PI * 2);
        g.arc(1.7, -0.7, 0.42, 0, Math.PI * 2);
        g.fill();
      }

      g.fillStyle = "#1e293b";
      g.beginPath();
      g.moveTo(0, 0.4);
      g.lineTo(-1.1, 1.7);
      g.lineTo(0, 2.5);
      g.lineTo(1.1, 1.7);
      g.closePath();
      g.fill();

      g.restore();
      g.restore();
    }

    g.restore();

    // Subtle warm friendship sparkle floating between the Owl and Bunny during their rare hangout!
    if (owl.state === "hangout" && bunny) {
      const midX = (owl.x + bunny.x) * 0.5;
      const midY = Math.min(owl.y, bunny.y) - 22 - Math.sin(simTime * 3.2) * 2.5;
      const pulse = 0.45 + 0.45 * Math.sin(simTime * 4.5);
      ctx.save();
      ctx.fillStyle = `rgba(253, 224, 71, ${pulse.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(midX, midY, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(254, 240, 138, ${(pulse * 0.85).toFixed(2)})`;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(midX - 3.6, midY);
      ctx.lineTo(midX + 3.6, midY);
      ctx.moveTo(midX, midY - 3.6);
      ctx.lineTo(midX, midY + 3.6);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Sleek Midnight-Ebony Black Bird that joins the White Bird atop the Lyrics Stage album artwork!
  function updateAndDrawBlackBird(dt) {
    if (isStageMode && stageArtPerch) {
      if (!blackBird) {
        const startX = vw + 44;
        const startY = Math.max(40, stageArtPerch.y - 62);
        blackBird = {
          state: "approach", // approach | perched | depart
          x: startX,
          y: startY,
          startX,
          startY,
          ctrlX: (startX + stageArtPerch.blackX) * 0.5,
          ctrlY: Math.max(24, Math.min(startY, stageArtPerch.y) - 44),
          t: 0,
          dur: 1.72,
          dir: -1,
          wingPhase: 0,
          blinkTimer: 1.9,
          blinking: 0,
          headTilt: -0.08
        };
      } else if (blackBird.state === "depart") {
        blackBird.state = "approach";
        blackBird.startX = blackBird.x;
        blackBird.startY = blackBird.y;
        blackBird.ctrlX = (blackBird.x + stageArtPerch.blackX) * 0.5;
        blackBird.ctrlY = Math.max(24, Math.min(blackBird.y, stageArtPerch.y) - 40);
        blackBird.t = 0;
        blackBird.dur = 1.25;
      }
    } else if (blackBird && blackBird.state !== "depart") {
      blackBird.state = "depart";
      blackBird.t = 0;
      blackBird.dur = 1.85;
      blackBird.startX = blackBird.x;
      blackBird.startY = blackBird.y;
      blackBird.ctrlX = Math.min(vw - 40, blackBird.x + vw * 0.28);
      blackBird.ctrlY = Math.max(22, blackBird.y - 52);
      blackBird.dir = 1;
      spawnPowderPuff(blackBird.x, blackBird.y + 1, -1, 5, 0.7);
    }

    if (!blackBird) return;

    let isFlying = true;
    let wingLift = 0;
    let bodyLean = 0;

    if (blackBird.state === "approach" && stageArtPerch) {
      blackBird.t += dt / blackBird.dur;
      const u = Math.min(1, blackBird.t);
      const e = 1 - Math.pow(1 - u, 2.25);
      const inv = 1 - e;
      const prevX = blackBird.x;
      blackBird.x = inv * inv * blackBird.startX + 2 * inv * e * blackBird.ctrlX + e * e * stageArtPerch.blackX;
      blackBird.y = inv * inv * blackBird.startY + 2 * inv * e * blackBird.ctrlY + e * e * stageArtPerch.y;
      blackBird.dir = blackBird.x < prevX ? -1 : 1;

      const flapSpeed = u > 0.78 ? 19 : 13.5;
      blackBird.wingPhase += dt * flapSpeed;
      wingLift = Math.sin(blackBird.wingPhase) * (u > 0.8 ? 9 : 12.5);
      bodyLean = u > 0.8 ? (1 - u) * 0.9 : 0.22;

      if (u >= 1) {
        blackBird.state = "perched";
        blackBird.x = stageArtPerch.blackX;
        blackBird.y = stageArtPerch.y;
        blackBird.dir = -1;
        spawnPowderPuff(stageArtPerch.blackX, stageArtPerch.y + 1, 1, 6, 0.75);
      }
    } else if (blackBird.state === "perched" && stageArtPerch) {
      isFlying = false;
      blackBird.x = stageArtPerch.blackX;
      blackBird.y = stageArtPerch.y;

      blackBird.blinkTimer -= dt;
      if (blackBird.blinkTimer <= 0) {
        blackBird.blinking = 0.14;
        blackBird.blinkTimer = 1.9 + Math.random() * 2.6;
      }
      if (blackBird.blinking > 0) blackBird.blinking = Math.max(0, blackBird.blinking - dt);

      // Gentle opposite-beat musical head bob leaning fondly toward the white bird
      blackBird.headTilt = -0.09 + Math.sin(simTime * 3.1 + 1.15) * 0.15;
    } else if (blackBird.state === "depart") {
      blackBird.t += dt / blackBird.dur;
      const u = Math.min(1, blackBird.t);
      const e = u * u * (3 - 2 * u);
      const inv = 1 - e;
      const endX = vw + 54;
      const endY = Math.max(24, blackBird.startY - 64);
      blackBird.x = inv * inv * blackBird.startX + 2 * inv * e * blackBird.ctrlX + e * e * endX;
      blackBird.y = inv * inv * blackBird.startY + 2 * inv * e * blackBird.ctrlY + e * e * endY;
      blackBird.dir = 1;

      blackBird.wingPhase += dt * 15;
      wingLift = Math.sin(blackBird.wingPhase) * 12;
      bodyLean = 0.22;

      if (u >= 1) {
        blackBird = null;
        return;
      }
    }

    drawBlackBird(blackBird, isFlying, wingLift, bodyLean);
  }

  function drawBlackBird(b, isFlying, wingLift, bodyLean) {
    ctx.save();
    ctx.translate(b.x, b.y);

    // Exact same plump owl model as the White Snowy Owl — in friendly midnight-black plumage with bright white eyes!
    if (isFlying) {
      ctx.scale(b.dir, 1);
      ctx.rotate(bodyLean * 0.45);

      // Far dark wing behind body
      ctx.fillStyle = "#1e293b";
      ctx.beginPath();
      ctx.moveTo(-2, -10);
      ctx.quadraticCurveTo(-13, -15 - wingLift * 0.85, -24, -10 - wingLift * 0.95);
      ctx.quadraticCurveTo(-12, -5 - wingLift * 0.35, -3, -6);
      ctx.closePath();
      ctx.fill();

      // Tail feathers
      ctx.fillStyle = "#172033";
      ctx.beginPath();
      ctx.moveTo(-6, -6);
      ctx.lineTo(-15, -3);
      ctx.lineTo(-13, -8.5);
      ctx.closePath();
      ctx.fill();

      // Plump midnight-black owl body
      ctx.fillStyle = "#111827";
      ctx.beginPath();
      ctx.ellipse(0, -8.5, 9.5, 5.8, -0.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(148, 163, 184, 0.28)";
      ctx.fillRect(-4, -10, 2.2, 1.1);
      ctx.fillRect(-1, -8, 2.4, 1.1);

      // Round owl head
      ctx.fillStyle = "#182132";
      ctx.beginPath();
      ctx.arc(7.8, -11.4, 4.9, 0, Math.PI * 2);
      ctx.fill();

      // Friendly crisp white eye & soft slate beak
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(9.4, -12.0, 1.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(9.6, -12.0, 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.arc(9.25, -12.35, 0.32, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(12.2, -11.3);
      ctx.lineTo(14.5, -10.5);
      ctx.lineTo(12.1, -9.8);
      ctx.closePath();
      ctx.fill();

      // Near outstretched dark wing with soft silver feather bars
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.moveTo(1, -10);
      ctx.quadraticCurveTo(-8, -19 - wingLift, -22, -13 - wingLift * 1.15);
      ctx.quadraticCurveTo(-11, -6 - wingLift * 0.35, 3, -6.5);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = "rgba(148, 163, 184, 0.32)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-10, -13 - wingLift * 0.65);
      ctx.lineTo(-14, -12 - wingLift * 0.78);
      ctx.moveTo(-14, -11.5 - wingLift * 0.75);
      ctx.lineTo(-18, -10.5 - wingLift * 0.92);
      ctx.stroke();

      // Tucked talons
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(1, -3);
      ctx.lineTo(2.5, 0);
      ctx.moveTo(4, -3);
      ctx.lineTo(5.2, 0);
      ctx.stroke();
    } else {
      const jamBeat = simTime * 5.6 + 0.85;
      const jamBob = Math.abs(Math.sin(jamBeat)) * 1.45;
      const jamSway = Math.sin(jamBeat * 0.5) * 0.07;
      const breathe = jamBob * 0.55;

      // Ground shadow on snowy album art edge
      ctx.fillStyle = "rgba(15, 23, 42, 0.34)";
      ctx.beginPath();
      ctx.ellipse(0, 0.5, 6.8, 1.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Owl talons
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(-2.6, -1.5);
      ctx.lineTo(-3.2, 0.6);
      ctx.moveTo(2.6, -1.5);
      ctx.lineTo(3.2, 0.6);
      ctx.stroke();

      ctx.save();
      ctx.rotate(jamSway);

      // Tucked tail feathers mirrored outward to the right
      ctx.fillStyle = "#172033";
      ctx.beginPath();
      ctx.moveTo(3.5, -3);
      ctx.lineTo(7.5, 2.2);
      ctx.lineTo(2.5, 1.4);
      ctx.closePath();
      ctx.fill();

      // Plump midnight-ebony owl body (same exact silhouette as the white owl!)
      const bodyGrad = ctx.createRadialGradient(-1.5, -10, 1, 0, -8, 10);
      bodyGrad.addColorStop(0, "#334155");
      bodyGrad.addColorStop(0.58, "#172033");
      bodyGrad.addColorStop(1, "#090d16");
      ctx.fillStyle = bodyGrad;
      ctx.beginPath();
      ctx.ellipse(0, -8.2 + breathe * 0.4, 6.8, 8.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soft tucked wing arcs & delicate silver feather bars
      ctx.strokeStyle = "rgba(148, 163, 184, 0.32)";
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(-2.5, -7.8, 5.2, Math.PI * 0.65, Math.PI * 1.45);
      ctx.arc(2.5, -7.8, 5.2, -Math.PI * 0.45, Math.PI * 0.35);
      ctx.stroke();

      ctx.fillStyle = "rgba(148, 163, 184, 0.32)";
      ctx.fillRect(-4.2, -9.5, 1.8, 1);
      ctx.fillRect(2.4, -9.2, 1.8, 1);
      ctx.fillRect(-3.6, -6.4, 1.9, 1);
      ctx.fillRect(1.8, -6.2, 1.9, 1);

      // Round front-facing owl head (exact same geometry as the white owl!)
      ctx.save();
      ctx.translate(0, -15.6 + breathe);
      ctx.rotate(b.headTilt);

      const headGrad = ctx.createRadialGradient(-1.2, -1.6, 0.8, 0, 0, 5.6);
      headGrad.addColorStop(0, "#334155");
      headGrad.addColorStop(0.62, "#151e30");
      headGrad.addColorStop(1, "#0a0f1c");
      ctx.fillStyle = headGrad;
      ctx.beginPath();
      ctx.arc(0, 0, 5.4, 0, Math.PI * 2);
      ctx.fill();

      // Soft facial disc around eyes
      ctx.fillStyle = "rgba(51, 65, 85, 0.55)";
      ctx.beginPath();
      ctx.ellipse(0, 0.4, 4.3, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Friendly crisp white owl eyes (happy curved arcs when blinking!)
      if (b.blinking > 0) {
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1.05;
        ctx.beginPath();
        ctx.arc(-2.1, -0.1, 1.15, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(2.1, -0.1, 1.15, Math.PI * 1.12, Math.PI * 1.88);
        ctx.stroke();
      } else {
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(-2.1, -0.3, 1.6, 0, Math.PI * 2);
        ctx.arc(2.1, -0.3, 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#0f172a";
        ctx.beginPath();
        ctx.arc(-2.1, -0.3, 0.78, 0, Math.PI * 2);
        ctx.arc(2.1, -0.3, 0.78, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = "#e0f2fe";
        ctx.beginPath();
        ctx.arc(-2.48, -0.68, 0.36, 0, Math.PI * 2);
        ctx.arc(1.72, -0.68, 0.36, 0, Math.PI * 2);
        ctx.fill();
      }

      // Cute diamond owl beak
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(0, 0.4);
      ctx.lineTo(-1.1, 1.7);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(1.1, 1.7);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
      ctx.restore();
    }

    ctx.restore();
  }

  function getSnowYAt(barLedge, x) {
    if (!barLedge) return vh - 6;
    const bIdx = Math.min(
      barLedge.bins.length - 1,
      Math.max(0, Math.floor(((x - barLedge.left) / Math.max(1, barLedge.width)) * (barLedge.bins.length - 1)))
    );
    return barLedge.top - (barLedge.bins[bIdx] || 8) + 1;
  }

  function ensureSnowman(barLedge) {
    if (!barLedge || barLedge.width < 320) {
      snowman = null;
      return;
    }
    const anchorX = barLedge.left + barLedge.width * 0.62;
    if (!snowman) {
      snowman = {
        x: anchorX,
        state: "standing", // standing | knocked | rebuilding
        wobble: 0,
        wobbleVel: 0,
        rebuildProgress: 1,
        rebuildTimer: 0,
        baseSlump: 0,
        hatState: "on", // on | bonked_look_up | pickup_hat
        hatTimer: 0,
        hatPickupDur: 2.2,
        fallenHat: null
      };
    } else if (snowman.state === "standing" || snowman.state === "rebuilding") {
      snowman.x += (anchorX - snowman.x) * 0.15;
    }
  }

  function bonkSnowmanWithIcicle(barLedge, icicleX) {
    if (!snowman || snowman.state !== "standing" || snowman.hatState !== "on" || !barLedge) return;
    const groundY = getSnowYAt(barLedge, snowman.x);
    const side = icicleX <= snowman.x ? 1 : -1;
    spawnIceShatter(snowman.x, groundY - 39, 8);
    spawnPowderPuff(snowman.x, groundY - 37, side, 6, 0.85);
    snowman.wobbleVel += side * 4.2;
    snowman.hatState = "bonked_look_up";
    snowman.hatTimer = 2.8;
    snowman.fallenHat = {
      x: snowman.x,
      y: groundY - 40,
      vx: side * (25 + Math.random() * 8),
      vy: -102 - Math.random() * 18,
      rot: -0.07,
      vrot: side * 5.0,
      bounces: 0,
      landed: false,
      side,
      restX: snowman.x + side * 23,
      restY: groundY - 3
    };
    nextSnowmanIcicleAt = simTime + 32 + Math.random() * 22;
  }

  function knockOverSnowman(barLedge, pushDir) {
    if (!snowman || snowman.state !== "standing") return;
    const groundY = getSnowYAt(barLedge, snowman.x);
    const hadHatOn = snowman.hatState === "on";
    snowman.state = "knocked";
    snowman.rebuildTimer = 7.5 + Math.random() * 3.5;
    snowman.baseSlump = 1;
    snowman.hatState = "on";
    snowman.hatTimer = 0;
    snowman.fallenHat = null;

    spawnPowderPuff(snowman.x, groundY - 14, pushDir, 14, 1.45);
    spawnPowderPuff(snowman.x, groundY - 24, -pushDir, 6, 1.0);

    rollingBalls.push({
      kind: "torso",
      x: snowman.x + pushDir * 3,
      y: groundY - 18,
      r: 8.6,
      vx: pushDir * (72 + Math.random() * 26),
      vy: -62 - Math.random() * 24,
      rot: 0,
      bounces: 0,
      life: 9.0
    });

    rollingBalls.push({
      kind: "head",
      x: snowman.x + pushDir * 5,
      y: groundY - 31,
      r: 6.5,
      vx: pushDir * (102 + Math.random() * 34),
      vy: -115 - Math.random() * 32,
      rot: 0,
      bounces: 0,
      life: 9.0
    });

    if (hadHatOn) {
      rollingBalls.push({
        kind: "hat",
        x: snowman.x + pushDir * 2,
        y: groundY - 39,
        r: 6.0,
        vx: pushDir * (58 + Math.random() * 36),
        vy: -150 - Math.random() * 30,
        rot: 0,
        vrot: pushDir * 8.5,
        bounces: 0,
        life: 4.5
      });
    }
  }

  function updateAndDrawSnowman(dt, barLedge) {
    ensureSnowman(barLedge);

    for (let i = rollingBalls.length - 1; i >= 0; i--) {
      const b = rollingBalls[i];
      b.life -= dt;
      if (b.life <= 0 || !barLedge || b.x < barLedge.left - 55 || b.x > barLedge.right + 55) {
        rollingBalls.splice(i, 1);
        continue;
      }

      b.vy += 410 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      const groundY = getSnowYAt(barLedge, Math.min(barLedge.right, Math.max(barLedge.left, b.x)));
      if (b.y + b.r >= groundY) {
        b.y = groundY - b.r;
        if (Math.abs(b.vy) > 48 && b.bounces < 2) {
          b.vy = -b.vy * 0.42;
          b.bounces += 1;
          spawnPowderPuff(b.x, groundY, Math.sign(b.vx), 4, 0.75);
        } else {
          b.vy = 0;
          b.vx *= Math.pow(0.965, dt * 60);
          if (Math.abs(b.vx) < 22) b.vx = Math.sign(b.vx || 1) * 24;
          if (Math.random() < dt * 11) {
            spawnPowderPuff(b.x, groundY, -Math.sign(b.vx), 1, 0.38);
          }
        }
      }

      if (b.kind === "hat") {
        b.rot += (b.vrot || 6) * dt;
      } else {
        b.rot += (b.vx * dt) / Math.max(3, b.r);
      }

      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(b.rot);

      if (b.kind === "hat") {
        ctx.fillStyle = "#1b2232";
        ctx.fillRect(-7.5, 1.5, 15, 2.4);
        ctx.fillRect(-5.2, -6.5, 10.4, 8.2);
        ctx.fillStyle = "#e11d48";
        ctx.fillRect(-5.2, -0.8, 10.4, 2.2);
      } else {
        const g = ctx.createRadialGradient(-b.r * 0.3, -b.r * 0.3, b.r * 0.15, 0, 0, b.r);
        g.addColorStop(0, "#ffffff");
        g.addColorStop(0.75, "#e6f0fb");
        g.addColorStop(1, "#bdd2eb");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(0, 0, b.r, 0, Math.PI * 2);
        ctx.fill();

        if (b.kind === "torso") {
          ctx.fillStyle = "#1a202e";
          ctx.beginPath();
          ctx.arc(0, -2.5, 1.35, 0, Math.PI * 2);
          ctx.arc(0, 2.2, 1.35, 0, Math.PI * 2);
          ctx.fill();
        } else if (b.kind === "head") {
          ctx.fillStyle = "#1a202e";
          ctx.beginPath();
          ctx.arc(-2.2, -1.6, 1.05, 0, Math.PI * 2);
          ctx.arc(2.2, -1.6, 1.05, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#f97316";
          ctx.beginPath();
          ctx.moveTo(0, -0.2);
          ctx.lineTo(6.2, 0.9);
          ctx.lineTo(0, 1.8);
          ctx.closePath();
          ctx.fill();
        }
      }
      ctx.restore();
    }

    if (!snowman || !barLedge) return;
    const groundY = getSnowYAt(barLedge, snowman.x);

    // Smoothly spawn Mrs. Snowwoman beside Mr. Snowman so they dance together on Lyrics Stage!
    const coupleTarget = isStageMode ? 1 : 0;
    snowCouple.blend += (coupleTarget - snowCouple.blend) * Math.min(1, dt * (isStageMode ? 2.4 : 2.8));
    if (Math.abs(snowCouple.blend - coupleTarget) < 0.005) snowCouple.blend = coupleTarget;

    if (isStageMode) {
      if (snowman.state === "knocked") {
        snowman.state = "rebuilding";
        snowman.rebuildProgress = 0.25;
      }
      if (snowman.hatState !== "on") {
        snowman.hatState = "on";
        snowman.fallenHat = null;
      }
      if (snowCouple.blend > 0.12 && !snowCouple.spawnedPuff) {
        snowCouple.spawnedPuff = true;
        spawnPowderPuff(snowman.x + 17, groundY - 12, 1, 9, 0.95);
      }
    } else if (snowCouple.blend < 0.04) {
      snowCouple.spawnedPuff = false;
    }

    if (snowman.state === "knocked") {
      snowman.rebuildTimer -= dt;
      snowman.baseSlump = Math.max(0, snowman.baseSlump - dt * 0.16);
      if (snowman.baseSlump > 0.02) {
        ctx.save();
        ctx.translate(snowman.x, groundY);
        ctx.fillStyle = `rgba(232, 242, 252, ${(0.88 * snowman.baseSlump).toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(0, -3.5 * snowman.baseSlump, 12.5, 6.5 * snowman.baseSlump + 2, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (snowman.rebuildTimer <= 0) {
        snowman.state = "rebuilding";
        snowman.rebuildProgress = 0;
        spawnPowderPuff(snowman.x, groundY - 12, 0, 10, 1.05);
      }
      return;
    }

    if (snowman.state === "rebuilding") {
      snowman.rebuildProgress = Math.min(1, snowman.rebuildProgress + dt * (isStageMode ? 2.6 : 1.45));
      if (snowman.rebuildProgress >= 1) {
        snowman.state = "standing";
        snowman.wobble = 0.08;
      }
    }

    if (Math.abs(snowman.wobble) > 0.001 || Math.abs(snowman.wobbleVel) > 0.001) {
      snowman.wobbleVel += -snowman.wobble * 56 * dt;
      snowman.wobbleVel *= Math.pow(0.86, dt * 60);
      snowman.wobble += snowman.wobbleVel * dt;
    }

    // Update fallen top hat physics & snowman's startled look-up -> hat-pickup gag!
    let pickupLean = 0;
    let pickupProgress = 0;
    let hatWorldDraw = null;

    if (snowman.state === "standing" && snowman.hatState !== "on" && snowman.fallenHat) {
      const fh = snowman.fallenHat;
      if (!fh.landed) {
        fh.vy += 420 * dt;
        fh.x += fh.vx * dt;
        // Keep the popped hat neatly within arm's reach beside the snowman
        const minX = snowman.x - 26;
        const maxX = snowman.x + 26;
        if (fh.x < minX) {
          fh.x = minX;
          fh.vx *= -0.25;
        } else if (fh.x > maxX) {
          fh.x = maxX;
          fh.vx *= -0.25;
        }
        fh.y += fh.vy * dt;
        fh.rot += fh.vrot * dt;

        const hatGroundY = getSnowYAt(barLedge, Math.min(barLedge.right, Math.max(barLedge.left, fh.x)));
        if (fh.y >= hatGroundY - 2) {
          fh.y = hatGroundY - 2;
          if (Math.abs(fh.vy) > 45 && fh.bounces < 1) {
            fh.vy = -fh.vy * 0.34;
            fh.vx *= 0.45;
            fh.bounces += 1;
            spawnPowderPuff(fh.x, hatGroundY, fh.side, 4, 0.55);
          } else {
            fh.vy = 0;
            fh.vx = 0;
            fh.landed = true;
            fh.rot = fh.side * 0.36;
            fh.restX = fh.x;
            fh.restY = fh.y;
          }
        }
      }

      if (snowman.hatState === "bonked_look_up") {
        snowman.hatTimer -= dt;
        hatWorldDraw = { x: fh.x, y: fh.y, rot: fh.rot };
        if (snowman.hatTimer <= 0 && fh.landed) {
          snowman.hatState = "pickup_hat";
          snowman.hatTimer = 0;
        }
      } else if (snowman.hatState === "pickup_hat") {
        snowman.hatTimer += dt;
        pickupProgress = Math.min(1, snowman.hatTimer / snowman.hatPickupDur);

        if (pickupProgress < 0.42) {
          const t = pickupProgress / 0.42;
          const e = t * t * (3 - 2 * t);
          pickupLean = fh.side * 0.24 * e;
          hatWorldDraw = { x: fh.restX, y: fh.restY, rot: fh.rot };
        } else if (pickupProgress < 0.86) {
          const t = (pickupProgress - 0.42) / 0.44;
          const e = t * t * (3 - 2 * t);
          pickupLean = fh.side * 0.24 * (1 - e);
          const ctrlX = snowman.x + fh.side * 22;
          const ctrlY = groundY - 46;
          const endX = snowman.x;
          const endY = groundY - 42;
          const inv = 1 - e;
          hatWorldDraw = {
            x: inv * inv * fh.restX + 2 * inv * e * ctrlX + e * e * endX,
            y: inv * inv * fh.restY + 2 * inv * e * ctrlY + e * e * endY,
            rot: fh.rot * (1 - e) + -0.07 * e
          };
        } else {
          const t = (pickupProgress - 0.86) / 0.14;
          const e = t * t * (3 - 2 * t);
          pickupLean = 0;
          hatWorldDraw = {
            x: snowman.x,
            y: groundY - 42 + 4 * e,
            rot: -0.07
          };
        }

        if (pickupProgress >= 1) {
          snowman.hatState = "on";
          snowman.fallenHat = null;
          snowman.wobbleVel += -fh.side * 1.45;
          spawnPowderPuff(snowman.x, groundY - 38, 0, 4, 0.55);
          hatWorldDraw = null;
        }
      }
    }

    const scale = snowman.state === "rebuilding"
      ? 0.25 + 0.75 * (1 - Math.pow(1 - snowman.rebuildProgress, 3))
      : 1;

    const coupleE = snowCouple.blend * snowCouple.blend * (3 - 2 * snowCouple.blend);
    const isDancingCouple = coupleE > 0.02 && snowman.state === "standing";
    const dancePhase = simTime * 4.5;
    const manDanceHop = isDancingCouple ? Math.abs(Math.sin(dancePhase)) * 3.8 * coupleE : 0;
    const manDanceSway = isDancingCouple ? Math.sin(dancePhase) * 0.115 * coupleE : 0;
    const manShiftX = isDancingCouple ? -9.5 * coupleE + Math.sin(dancePhase * 0.5) * 2.2 * coupleE : 0;
    const manX = snowman.x + manShiftX;
    const manGroundY = getSnowYAt(barLedge, manX);

    if (isDancingCouple && coupleE > 0.65) {
      snowCouple.noteTimer -= dt;
      if (snowCouple.noteTimer <= 0) {
        snowCouple.noteTimer = 1.65 + Math.random() * 1.05;
        spawnOwlMusicNote(snowman.x + 3 + (Math.random() - 0.5) * 14, manGroundY - 44);
      }
    }

    ctx.save();
    ctx.translate(manX, manGroundY - manDanceHop);
    ctx.rotate(snowman.wobble + pickupLean + manDanceSway);
    ctx.scale(scale, scale);

    ctx.fillStyle = "rgba(86, 114, 152, 0.3)";
    ctx.beginPath();
    ctx.ellipse(0, 1 + manDanceHop, Math.max(8, 13 - manDanceHop * 0.45), 3, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawBall = (cy, r) => {
      const g = ctx.createRadialGradient(-r * 0.32, cy - r * 0.32, r * 0.12, 0, cy, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.72, "#eaf2fc");
      g.addColorStop(1, "#c2d6ee");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };

    drawBall(-8.5, 11.2);

    // Twig arms react expressively: dancing waltz with Mrs. Snowwoman, startled raise, or hat pickup!
    const isLookingUp = snowman.hatState === "bonked_look_up";
    const isPickingHat = snowman.hatState === "pickup_hat" && snowman.fallenHat;
    const hatSide = snowman.fallenHat ? snowman.fallenHat.side : 1;
    const waltzLift = Math.sin(dancePhase) * 3.2;

    ctx.strokeStyle = "#6b4730";
    ctx.lineWidth = 1.65;
    ctx.lineCap = "round";
    ctx.beginPath();

    // Left arm
    if (isPickingHat && hatSide < 0 && hatWorldDraw) {
      const localX = hatWorldDraw.x - snowman.x;
      const localY = hatWorldDraw.y - groundY;
      ctx.moveTo(-7.5, -20);
      ctx.lineTo(Math.max(-23, Math.min(-8, localX + 3)), Math.min(-3, Math.max(-40, localY - 2)));
    } else if (isLookingUp) {
      ctx.moveTo(-7.5, -20);
      ctx.lineTo(-16.2, -31.5);
      ctx.moveTo(-13.5, -28);
      ctx.lineTo(-17.8, -33.8);
    } else if (isDancingCouple && coupleE > 0.35) {
      ctx.moveTo(-7.5, -20);
      ctx.lineTo(-16.5, -28.5 + waltzLift);
      ctx.moveTo(-13.2, -25.8 + waltzLift * 0.65);
      ctx.lineTo(-17.5, -31.5 + waltzLift);
    } else {
      ctx.moveTo(-7.5, -20);
      ctx.lineTo(-17, -26);
      ctx.moveTo(-13.5, -24);
      ctx.lineTo(-16.5, -29);
    }

    // Right arm (reaches warmly to hold Mrs. Snowwoman's hand while dancing!)
    if (isPickingHat && hatSide > 0 && hatWorldDraw) {
      const localX = hatWorldDraw.x - snowman.x;
      const localY = hatWorldDraw.y - groundY;
      ctx.moveTo(7.5, -20);
      ctx.lineTo(Math.min(23, Math.max(8, localX - 3)), Math.min(-3, Math.max(-40, localY - 2)));
    } else if (isLookingUp) {
      ctx.moveTo(7.5, -20);
      ctx.lineTo(16.2, -31.0);
      ctx.moveTo(13.5, -27.5);
      ctx.lineTo(17.8, -33.2);
    } else if (isDancingCouple && coupleE > 0.35) {
      ctx.moveTo(7.5, -20);
      ctx.lineTo(14.2, -21.8 - waltzLift * 0.45);
    } else {
      ctx.moveTo(7.5, -20);
      ctx.lineTo(17, -25.5);
      ctx.moveTo(13.5, -23.5);
      ctx.lineTo(16.8, -28.5);
    }
    ctx.stroke();

    drawBall(-21, 8.6);
    drawBall(-32, 6.5);

    // Cozy fluttering crimson scarf
    const scarfWave = Math.sin(simTime * 4.5 + windX * 2) * 2.2;
    ctx.fillStyle = "#e11d48";
    ctx.beginPath();
    ctx.roundRect(-6.8, -27.2, 13.6, 3.6, 1.8);
    ctx.fill();
    ctx.strokeStyle = "#f43f5e";
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(4.2, -25.5);
    ctx.quadraticCurveTo(9 + windX * 4, -22 + scarfWave, 10.5 + windX * 6, -16.5 + scarfWave * 0.7);
    ctx.stroke();

    ctx.fillStyle = "#1a202e";
    ctx.beginPath();
    ctx.arc(0, -21.2, 1.3, 0, Math.PI * 2);
    ctx.arc(0, -16.6, 1.3, 0, Math.PI * 2);
    ctx.fill();

    // Eyes & expression shift upward when bonked by an icicle, glance toward hat, or look happily toward Snow Woman
    const eyeShiftY = isLookingUp ? -2.2 : (isPickingHat && pickupProgress < 0.55 ? 0.9 : 0);
    const eyeShiftX = isPickingHat && pickupProgress < 0.55 ? hatSide * 1.1 : isDancingCouple ? 0.65 * coupleE : 0;

    ctx.beginPath();
    ctx.arc(-2.3 + eyeShiftX, -33.5 + eyeShiftY, 1.05, 0, Math.PI * 2);
    ctx.arc(2.3 + eyeShiftX, -33.5 + eyeShiftY, 1.05, 0, Math.PI * 2);
    ctx.fill();

    if (isLookingUp) {
      // Surprised tiny "o" mouth while staring straight up at the sky
      ctx.strokeStyle = "#1a202e";
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(0, -29.8, 1.3, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      for (let m = -2; m <= 2; m++) {
        ctx.beginPath();
        ctx.arc(m * 1.45, -29.5 - (m * m) * 0.12, 0.58, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Carrot nose tilts upward when looking at the sky
    ctx.fillStyle = "#f97316";
    ctx.beginPath();
    if (isLookingUp) {
      ctx.moveTo(0, -33.4);
      ctx.lineTo(5.6, -35.8);
      ctx.lineTo(0, -31.6);
    } else {
      ctx.moveTo(0, -32.2);
      ctx.lineTo(6.6, -31.0);
      ctx.lineTo(0, -30.2);
    }
    ctx.closePath();
    ctx.fill();

    // Draw top hat on head only when hatState === "on"
    if (snowman.hatState === "on") {
      ctx.save();
      ctx.translate(0, -38);
      ctx.rotate(-0.07 + (isDancingCouple ? Math.sin(dancePhase) * 0.08 * coupleE : 0));
      ctx.fillStyle = "#181e2c";
      ctx.fillRect(-8, -1, 16, 2.3);
      ctx.fillRect(-5.2, -9.2, 10.4, 8.6);
      ctx.fillStyle = "#e11d48";
      ctx.fillRect(-5.2, -3.1, 10.4, 2.1);
      ctx.restore();
    }

    ctx.restore();

    // Draw Mrs. Snowwoman spawning & dancing hand-in-hand beside Mr. Snowman on Lyrics Stage!
    if (coupleE > 0.015) {
      const womanX = snowman.x + 16.5 * coupleE + Math.sin(dancePhase * 0.5) * 2.2 * coupleE;
      const womanGroundY = getSnowYAt(barLedge, womanX);
      drawSnowwoman(womanX, womanGroundY, coupleE, dancePhase);
    }

    // Render the dropped / being-picked-up top hat in world space
    if (hatWorldDraw) {
      ctx.save();
      ctx.translate(hatWorldDraw.x, hatWorldDraw.y);
      ctx.rotate(hatWorldDraw.rot);
      ctx.fillStyle = "#181e2c";
      ctx.fillRect(-8, -1, 16, 2.3);
      ctx.fillRect(-5.2, -9.2, 10.4, 8.6);
      ctx.fillStyle = "#e11d48";
      ctx.fillRect(-5.2, -3.1, 10.4, 2.1);
      ctx.restore();
    }
  }

  function drawSnowwoman(wx, groundY, blend, dancePhase) {
    const hop = Math.abs(Math.sin(dancePhase + 0.32)) * 4.0 * blend;
    const sway = -Math.sin(dancePhase) * 0.12 * blend;
    const popScale = 0.25 + 0.75 * blend;
    const waltzLift = Math.sin(dancePhase) * 3.0;

    ctx.save();
    ctx.globalAlpha = Math.min(1, blend * 1.35);
    ctx.translate(wx, groundY - hop);
    ctx.rotate(sway);
    ctx.scale(popScale, popScale);

    // Soft snow shadow
    ctx.fillStyle = "rgba(86, 114, 152, 0.28)";
    ctx.beginPath();
    ctx.ellipse(0, 1 + hop, Math.max(7, 11.8 - hop * 0.45), 2.7, 0, 0, Math.PI * 2);
    ctx.fill();

    const drawBall = (cy, r) => {
      const g = ctx.createRadialGradient(-r * 0.3, cy - r * 0.3, r * 0.12, 0, cy, r);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.72, "#f3f6fe");
      g.addColorStop(1, "#cad9f0");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, cy, r, 0, Math.PI * 2);
      ctx.fill();
    };

    // Graceful tapered base snowball
    drawBall(-8.0, 10.2);

    // Twig arms: left arm holds Mr. Snowman's hand, right arm lifts in a graceful waltz!
    ctx.strokeStyle = "#6b4730";
    ctx.lineWidth = 1.55;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(-6.8, -19);
    ctx.lineTo(-13.8, -21.2 - waltzLift * 0.45);
    ctx.moveTo(6.8, -19);
    ctx.lineTo(15.6, -27.2 - waltzLift);
    ctx.moveTo(12.2, -24.6 - waltzLift * 0.65);
    ctx.lineTo(16.6, -30.2 - waltzLift);
    ctx.stroke();

    drawBall(-19.8, 7.8);
    drawBall(-30.0, 6.1);

    // Berry-rose knit scarf with fluttering ribbon tail
    const scarfWave = Math.sin(simTime * 4.8 + 1.2) * 2.1;
    ctx.fillStyle = "#db2777";
    ctx.beginPath();
    ctx.roundRect(-6.4, -25.6, 12.8, 3.4, 1.7);
    ctx.fill();
    ctx.strokeStyle = "#f472b6";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(-3.6, -24.0);
    ctx.quadraticCurveTo(-8.2, -20.6 + scarfWave, -9.2, -15.4 + scarfWave * 0.7);
    ctx.stroke();

    // Rose-pearl snow buttons
    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.arc(0, -19.8, 1.25, 0, Math.PI * 2);
    ctx.arc(0, -15.5, 1.25, 0, Math.PI * 2);
    ctx.fill();

    // Rosy cheeks
    ctx.fillStyle = "rgba(244, 114, 182, 0.36)";
    ctx.beginPath();
    ctx.ellipse(-3.2, -29.2, 1.35, 0.85, 0, 0, Math.PI * 2);
    ctx.ellipse(3.0, -29.2, 1.35, 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Eyes with cute eyelashes glancing warmly toward Mr. Snowman
    ctx.fillStyle = "#1a202e";
    ctx.beginPath();
    ctx.arc(-2.4, -31.5, 1.0, 0, Math.PI * 2);
    ctx.arc(1.9, -31.5, 1.0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#1a202e";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(-3.2, -32.2);
    ctx.lineTo(-4.1, -33.0);
    ctx.moveTo(2.7, -32.2);
    ctx.lineTo(3.6, -33.0);
    ctx.stroke();

    // Happy smile
    ctx.fillStyle = "#1a202e";
    for (let m = -2; m <= 2; m++) {
      ctx.beginPath();
      ctx.arc(m * 1.25 - 0.2, -27.8 - (m * m) * 0.12, 0.52, 0, Math.PI * 2);
      ctx.fill();
    }

    // Petite carrot nose pointing gently toward Mr. Snowman
    ctx.fillStyle = "#fb923c";
    ctx.beginPath();
    ctx.moveTo(-0.2, -30.4);
    ctx.lineTo(-5.8, -29.4);
    ctx.lineTo(-0.2, -28.6);
    ctx.closePath();
    ctx.fill();

    // Stylish berry-plum winter beret with fluffy pom-pom & tiny holly accent!
    ctx.save();
    ctx.translate(0.4, -35.2);
    ctx.rotate(0.12 - Math.sin(dancePhase) * 0.07);
    ctx.fillStyle = "#be185d";
    ctx.beginPath();
    ctx.ellipse(0, -1.6, 7.6, 3.8, -0.06, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f9a8d4";
    ctx.beginPath();
    ctx.roundRect(-6.2, -0.4, 12.4, 2.0, 1.0);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0.5, -5.6, 1.9, 0, Math.PI * 2);
    ctx.fill();
    // Tiny holly leaf + berry
    ctx.fillStyle = "#16a34a";
    ctx.beginPath();
    ctx.ellipse(4.5, -0.8, 1.9, 0.9, -0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f43f5e";
    ctx.beginPath();
    ctx.arc(3.6, -0.4, 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function pickBunnyOutcome() {
    const r = Math.random();
    let pick = r < 0.42 ? "jump" : r < 0.72 ? "trip" : "knock";
    if (pick === lastOutcome && Math.random() < 0.7) {
      const others = ["jump", "trip", "knock"].filter((o) => o !== lastOutcome);
      pick = others[Math.floor(Math.random() * others.length)];
    }
    lastOutcome = pick;
    return pick;
  }

  function updateAndDrawBunny(dt, barLedge) {
    if (!barLedge) {
      bunny = null;
      return;
    }

    // On Lyrics Stage: Mr. Rabbit stops jumping, sits facing the screen, and Mrs. Rabbit + 3 baby bunnies emerge from the snow burrow to dance with music notes!
    const familyTarget = isStageMode ? 1 : 0;
    bunnyFamily.blend += (familyTarget - bunnyFamily.blend) * Math.min(1, dt * (isStageMode ? 1.55 : 2.6));
    if (Math.abs(bunnyFamily.blend - familyTarget) < 0.005) bunnyFamily.blend = familyTarget;

    const maxSafeBurrow = snowman ? snowman.x - 110 : barLedge.left + barLedge.width * 0.34;
    const desiredBurrowX = Math.max(
      barLedge.left + 86,
      Math.min(barLedge.left + barLedge.width * 0.31, maxSafeBurrow)
    );
    bunnyFamily.burrowX = desiredBurrowX;

    if (isStageMode) {
      if (!bunny) {
        bunny = {
          x: desiredBurrowX - 24,
          dir: 1,
          state: "stage_family",
          stageFromX: desiredBurrowX - 24,
          stageMoveT: 1,
          hopPhase: 0,
          pauseTimer: 0,
          wiggleTime: 0,
          hopsUntilPause: 4,
          interactedSnowman: false,
          actionT: 0,
          actionDur: 0.8,
          startX: 0,
          targetX: 0,
          arcH: 48,
          jumpY: 0,
          rot: 0,
          knockedTriggered: false,
          blinkTimer: 1.8,
          blinking: 0
        };
      } else if (
        bunny.state !== "stage_family" &&
        bunny.state !== "carried" &&
        bunny.state !== "hangout" &&
        bunny.state !== "in_cabin"
      ) {
        bunny.state = "stage_family";
        bunny.stageFromX = Math.max(barLedge.left + 32, Math.min(barLedge.right - 32, bunny.x));
        bunny.stageMoveT = 0;
        bunny.hopPhase = 0;
        bunny.rot = 0;
      }
    } else if (bunny && bunny.state === "stage_family" && bunnyFamily.blend <= 0.02) {
      bunny.state = "hop";
      bunny.dir = 1;
      bunny.hopPhase = 0;
      bunny.interactedSnowman = false;
      bunnyFamily.puffsDone = [false, false, false, false];
    }

    if ((bunny && bunny.state === "stage_family") || bunnyFamily.blend > 0.01) {
      const bxTarget = desiredBurrowX - 24;
      if (bunny && bunny.state === "stage_family") {
        bunny.stageMoveT = Math.min(1, (bunny.stageMoveT ?? 1) + dt * 1.65);
        const mt = bunny.stageMoveT;
        const me = mt * mt * (3 - 2 * mt);
        bunny.x = (bunny.stageFromX ?? bxTarget) + (bxTarget - (bunny.stageFromX ?? bxTarget)) * me;

        bunny.blinkTimer = (bunny.blinkTimer ?? 2.0) - dt;
        if (bunny.blinkTimer <= 0) {
          bunny.blinking = 0.14;
          bunny.blinkTimer = 2.0 + Math.random() * 2.5;
        }
        if (bunny.blinking > 0) bunny.blinking = Math.max(0, bunny.blinking - dt);
      }

      const bBlend = bunnyFamily.blend;
      const burrowCenterX = desiredBurrowX + 14;
      const burrowGroundY = getSnowYAt(barLedge, burrowCenterX);

      // Draw cozy snow-burrow opening where Mrs. Rabbit & the babies emerge from the snow!
      if (bBlend > 0.03) {
        const holeAlpha = Math.min(1, bBlend * 1.8);
        const holeW = 28 * Math.min(1, bBlend * 1.6);
        ctx.save();
        ctx.globalAlpha = holeAlpha;
        ctx.fillStyle = "rgba(30, 48, 78, 0.56)";
        ctx.beginPath();
        ctx.ellipse(burrowCenterX, burrowGroundY + 0.5, holeW, 4.4, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "rgba(232, 243, 255, 0.92)";
        ctx.beginPath();
        ctx.ellipse(burrowCenterX - holeW * 0.78, burrowGroundY + 0.6, 8.5, 3.6, -0.1, 0, Math.PI * 2);
        ctx.ellipse(burrowCenterX + holeW * 0.78, burrowGroundY + 0.6, 8.5, 3.6, 0.1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      const beat = simTime * 5.4;

      // 1. Mr. Rabbit sitting front-facing, gently bobbing & dancing to the music!
      if (bunny && bunny.state === "stage_family") {
        const mrGroundY = getSnowYAt(barLedge, bunny.x);
        const mrBob = Math.abs(Math.sin(beat)) * 2.4;
        const mrSway = Math.sin(beat * 0.5) * 0.08;
        drawFrontFacingBunny(bunny.x, mrGroundY - mrBob, {
          jumpOffset: mrBob,
          scaleX: 1,
          scale: 1,
          swayRot: mrSway,
          earWiggle: Math.sin(beat) * 0.22,
          blinking: bunny.blinking > 0,
          showShadow: true,
          variant: "mr"
        });
      }

      // 2. Mrs. Rabbit & 3 Baby Bunnies popping up out of the snow burrow to sit & dance facing the screen!
      const familyCast = [
        { idx: 0, xOff: -3, start: 0.08, end: 0.52, scale: 0.95, variant: "mrs", scarfColor: "#db2777", scarfAccent: "#f9a8d4", phase: 0.55 },
        { idx: 1, xOff: 14, start: 0.28, end: 0.70, scale: 0.62, variant: "baby", scarfColor: "#38bdf8", scarfAccent: "#bae6fd", phase: 1.15 },
        { idx: 2, xOff: 26, start: 0.44, end: 0.84, scale: 0.56, variant: "baby", scarfColor: "#34d399", scarfAccent: "#a7f3d0", phase: 1.85 },
        { idx: 3, xOff: 37, start: 0.58, end: 0.96, scale: 0.52, variant: "baby", scarfColor: "#fbbf24", scarfAccent: "#fde68a", phase: 2.55 }
      ];

      for (const m of familyCast) {
        const raw = (bBlend - m.start) / Math.max(0.01, m.end - m.start);
        const prog = Math.max(0, Math.min(1, raw));
        if (prog <= 0.01) continue;

        const ease = 1 - Math.pow(1 - prog, 3);
        const mx = desiredBurrowX + m.xOff;
        const mGroundY = getSnowYAt(barLedge, mx);

        if (prog > 0.22 && !bunnyFamily.puffsDone[m.idx]) {
          bunnyFamily.puffsDone[m.idx] = true;
          spawnPowderPuff(mx, mGroundY, 0, m.variant === "mrs" ? 6 : 4, m.variant === "mrs" ? 0.78 : 0.55);
        }

        const riseOffset = (1 - ease) * 26 * m.scale;
        const danceBob = ease > 0.7 ? Math.abs(Math.sin(beat + m.phase)) * (m.variant === "baby" ? 2.8 : 2.3) : 0;
        const danceSway = ease > 0.7 ? Math.sin((beat + m.phase) * 0.5) * (m.variant === "baby" ? 0.12 : 0.09) : 0;

        // Clip cleanly at the snowbank top while emerging so they genuinely come up out of the ground!
        ctx.save();
        if (ease < 0.98) {
          ctx.beginPath();
          ctx.rect(mx - 22, mGroundY - 56, 44, 57);
          ctx.clip();
        }
        drawFrontFacingBunny(mx, mGroundY + riseOffset - danceBob, {
          jumpOffset: danceBob,
          scaleX: 1,
          scale: m.scale,
          swayRot: danceSway,
          earWiggle: Math.sin(beat + m.phase) * 0.26,
          blinking: Math.sin(simTime * 0.9 + m.phase * 3.1) > 0.965,
          showShadow: ease > 0.85,
          variant: m.variant,
          scarfColor: m.scarfColor,
          scarfAccent: m.scarfAccent
        });
        ctx.restore();
      }

      // Floating music notes dancing right over the bunny family's heads!
      if (isStageMode && bBlend > 0.52) {
        bunnyFamily.noteTimer -= dt;
        if (bunnyFamily.noteTimer <= 0) {
          bunnyFamily.noteTimer = 1.05 + Math.random() * 0.9;
          const noteX = desiredBurrowX - 18 + Math.random() * 54;
          spawnOwlMusicNote(noteX, burrowGroundY - 22);
        }
      }
      return;
    }

    if (!bunny) {
      if (simTime >= nextBunnyAt) {
        const dir = Math.random() < 0.5 ? 1 : -1;
        bunny = {
          x: dir === 1 ? barLedge.left - 18 : barLedge.right + 18,
          dir,
          state: "hop", // hop | pause | superjump | tumble | dizzy | recover | knockrun
          hopPhase: 0,
          pauseTimer: 0,
          wiggleTime: 0,
          hopsUntilPause: 3 + Math.floor(Math.random() * 4),
          interactedSnowman: false,
          actionT: 0,
          actionDur: 0.8,
          startX: 0,
          targetX: 0,
          arcH: 48,
          jumpY: 0,
          rot: 0,
          knockedTriggered: false
        };
      }
      return;
    }

    let jumpOffset = 0;
    let bodyRot = 0;
    let dizzyStars = false;

    if (
      !bunny.interactedSnowman &&
      bunny.state === "hop" &&
      snowman &&
      snowman.state === "standing"
    ) {
      const dist = (snowman.x - bunny.x) * bunny.dir;
      if (dist > 14 && dist < 54) {
        bunny.interactedSnowman = true;
        const outcome = pickBunnyOutcome();

        if (outcome === "jump") {
          bunny.state = "superjump";
          bunny.actionT = 0;
          bunny.actionDur = 0.92;
          bunny.startX = bunny.x;
          bunny.targetX = snowman.x + bunny.dir * 46;
          bunny.arcH = 58;
          const sy = getSnowYAt(barLedge, bunny.x);
          spawnPowderPuff(bunny.x, sy, -bunny.dir, 6, 1.0);
        } else if (outcome === "trip") {
          bunny.state = "tumble";
          bunny.actionT = 0;
          bunny.actionDur = 0.85;
          bunny.startX = bunny.x;
          bunny.targetX = snowman.x + bunny.dir * 38;
          bunny.arcH = 34;
          bunny.knockedTriggered = false;
        } else {
          bunny.state = "knockrun";
          bunny.actionT = 0;
          bunny.actionDur = 0.55;
          bunny.knockedTriggered = false;
        }
      }
    }

    if (bunny.state === "in_cabin") {
      // Warming up cozily inside the distant alpine cabin with the snowy owl!
      return;
    }

    if (bunny.state === "carried" || bunny.state === "hangout" || bunny.state === "cabin_greet") {
      // Positioned & coordinated by the Snowy Owl during the hangout / cabin visit sequence!
      const bx = bunny.x;
      const baseY = typeof bunny.y === "number" ? bunny.y : getSnowYAt(barLedge, bx);
      const isCarried = bunny.state === "carried";

      if (isCarried) {
        // When the owl is carrying the bunny at depth (or behind UI), updateAndDrawSnowOwl renders it scaled on the matching layer!
        if (owl && (owl.inBackground || (typeof owl.depthScale === "number" && owl.depthScale < 0.99))) {
          return;
        }
        const earWiggle = Math.sin(simTime * 10) * 0.24;
        const swayRot = Math.sin(simTime * 7.5) * 0.1;
        drawBunnySprite(bx, baseY, bunny.dir, {
          jumpOffset: 6,
          bodyRot: swayRot,
          dizzyStars: false,
          earWiggle,
          hopPhase: 0.5,
          showShadow: false
        });
        return;
      }

      // Celebratory jump-turn on landing so the bunny hops and turns to face the screen!
      const jumpDur = bunny.hangoutJumpDur || 0.56;
      bunny.hangoutJumpT = Math.min(1, (bunny.hangoutJumpT || 0) + dt / jumpDur);
      const p = bunny.hangoutJumpT;
      const jumpArc = p < 1 ? Math.sin(p * Math.PI) * 14 : 0;

      if (p >= 1 && !bunny.hangoutTurnLanded) {
        bunny.hangoutTurnLanded = true;
        spawnPowderPuff(bx, baseY, 0, 5, 0.75);
      }

      if (bunny.state === "cabin_greet") {
        bunny.greetTimer = (bunny.greetTimer ?? 1.8) - dt;
        if (bunny.greetTimer <= 0) {
          bunny.state = "hop";
          bunny.hopPhase = 0;
          return;
        }
      }

      // Cute occasional blink while facing the viewer
      bunny.blinkTimer = (bunny.blinkTimer ?? 1.8) - dt;
      if (bunny.blinkTimer <= 0) {
        bunny.blinking = 0.14;
        bunny.blinkTimer = 2.0 + Math.random() * 2.4;
      }
      if (bunny.blinking > 0) bunny.blinking = Math.max(0, bunny.blinking - dt);

      const earWiggle = Math.sin(simTime * 5.2) * 0.14;
      if (p < 0.46) {
        // First half of jump: narrow sideways profile as the bunny pivots toward the viewer
        const turnScale = Math.max(0.18, 1 - (p / 0.46) * 0.85);
        ctx.save();
        ctx.translate(bx, baseY - jumpArc);
        ctx.scale(turnScale, 1 + Math.sin(p * Math.PI) * 0.08);
        drawBunnySprite(0, 0, bunny.dir, {
          jumpOffset: jumpArc,
          bodyRot: -0.08 * bunny.dir,
          dizzyStars: false,
          earWiggle,
          hopPhase: p,
          showShadow: false
        });
        ctx.restore();
      } else {
        // Second half of jump & settled hangout: adorable front-facing bunny looking right at the user!
        const openScale = p < 1 ? Math.min(1, 0.22 + ((p - 0.46) / 0.54) * 0.78) : 1;
        drawFrontFacingBunny(bx, baseY - jumpArc, {
          jumpOffset: jumpArc,
          scaleX: openScale,
          earWiggle,
          blinking: bunny.blinking > 0,
          showShadow: true
        });
      }
      return;
    }

    if (bunny.state === "pause") {
      bunny.pauseTimer -= dt;
      bunny.wiggleTime += dt;
      if (bunny.pauseTimer <= 0) {
        bunny.state = "hop";
      }
    } else if (bunny.state === "hop") {
      bunny.hopPhase += dt * 2.85;
      bunny.x += bunny.dir * 58 * dt;
      jumpOffset = Math.sin(Math.min(1, bunny.hopPhase) * Math.PI) * 14;

      if (bunny.hopPhase >= 1) {
        bunny.hopPhase = 0;
        bunny.hopsUntilPause -= 1;
        const snowY = getSnowYAt(barLedge, bunny.x);
        spawnPowderPuff(bunny.x, snowY, -bunny.dir, 4);

        const farFromSnowman = !snowman || Math.abs(bunny.x - snowman.x) > 75;
        if (
          bunny.hopsUntilPause <= 0 &&
          farFromSnowman &&
          bunny.x > barLedge.left + 85 &&
          bunny.x < barLedge.right - 85
        ) {
          bunny.state = "pause";
          bunny.pauseTimer = 1.2 + Math.random() * 1.2;
          bunny.wiggleTime = 0;
          bunny.hopsUntilPause = 4 + Math.floor(Math.random() * 4);
        }
      }
    } else if (bunny.state === "superjump") {
      bunny.actionT += dt;
      const p = Math.min(1, bunny.actionT / bunny.actionDur);
      bunny.x = bunny.startX + (bunny.targetX - bunny.startX) * p;
      jumpOffset = Math.sin(p * Math.PI) * bunny.arcH;
      bodyRot = (0.5 - p) * -0.55;
      if (p >= 1) {
        bunny.state = "hop";
        bunny.hopPhase = 0;
        spawnPowderPuff(bunny.x, getSnowYAt(barLedge, bunny.x), -bunny.dir, 8, 1.1);
      }
    } else if (bunny.state === "tumble") {
      bunny.actionT += dt;
      const p = Math.min(1, bunny.actionT / bunny.actionDur);
      bunny.x = bunny.startX + (bunny.targetX - bunny.startX) * p;
      jumpOffset = Math.sin(p * Math.PI) * bunny.arcH;
      if (p > 0.36 && !bunny.knockedTriggered) {
        bunny.knockedTriggered = true;
        if (snowman && snowman.state === "standing") {
          snowman.wobbleVel = bunny.dir * 4.8;
          spawnPowderPuff(snowman.x, getSnowYAt(barLedge, snowman.x) - 22, bunny.dir, 7, 1.0);
        }
      }
      bodyRot = p < 0.36 ? -0.25 : (p - 0.36) * 14.5;
      if (p >= 1) {
        bunny.state = "dizzy";
        bunny.actionT = 0;
        bunny.actionDur = 1.15;
        spawnPowderPuff(bunny.x, getSnowYAt(barLedge, bunny.x), bunny.dir, 9, 1.15);
      }
    } else if (bunny.state === "dizzy") {
      bunny.actionT += dt;
      bunny.wiggleTime += dt;
      bodyRot = Math.PI + Math.sin(bunny.wiggleTime * 16) * 0.14;
      jumpOffset = 5;
      dizzyStars = true;
      if (bunny.actionT >= bunny.actionDur) {
        bunny.state = "recover";
        bunny.actionT = 0;
        bunny.actionDur = 0.38;
      }
    } else if (bunny.state === "recover") {
      bunny.actionT += dt;
      const p = Math.min(1, bunny.actionT / bunny.actionDur);
      jumpOffset = Math.sin(p * Math.PI) * 16;
      bodyRot = Math.PI * (1 - p);
      if (p >= 1) {
        bunny.state = "hop";
        bunny.hopPhase = 0;
        spawnPowderPuff(bunny.x, getSnowYAt(barLedge, bunny.x), 0, 5, 0.85);
      }
    } else if (bunny.state === "knockrun") {
      bunny.x += bunny.dir * 96 * dt;
      bunny.hopPhase += dt * 4.5;
      jumpOffset = Math.sin(Math.min(1, bunny.hopPhase % 1) * Math.PI) * 11;
      bodyRot = 0.14;
      if (snowman && Math.abs(bunny.x - snowman.x) < 16 && !bunny.knockedTriggered) {
        bunny.knockedTriggered = true;
        knockOverSnowman(barLedge, bunny.dir);
        bunny.state = "superjump";
        bunny.actionT = 0;
        bunny.actionDur = 0.5;
        bunny.startX = bunny.x;
        bunny.targetX = bunny.x + bunny.dir * 32;
        bunny.arcH = 22;
      } else if (!snowman || (snowman.x - bunny.x) * bunny.dir < -24) {
        bunny.state = "hop";
      }
    }

    if (
      (bunny.dir === 1 && bunny.x > barLedge.right + 30) ||
      (bunny.dir === -1 && bunny.x < barLedge.left - 30)
    ) {
      bunny = null;
      nextBunnyAt = simTime + 7.5 + Math.random() * 8;
      return;
    }

    const groundY = getSnowYAt(barLedge, bunny.x);
    const by = groundY - jumpOffset;
    const earWiggle =
      bunny.state === "pause" || bunny.state === "dizzy"
        ? Math.sin(bunny.wiggleTime * 13) * 0.28
        : -jumpOffset * 0.012;

    drawBunnySprite(bunny.x, by, bunny.dir, {
      jumpOffset,
      bodyRot,
      dizzyStars,
      earWiggle,
      hopPhase: bunny.hopPhase,
      showShadow: true
    });
  }

  function drawBunnySprite(bx, by, dir, opts, g = ctx) {
    const { jumpOffset, bodyRot, dizzyStars, earWiggle, hopPhase, showShadow } = opts;
    g.save();
    g.translate(bx, by);

    // Shadow on snow/perch surface
    if (showShadow) {
      g.fillStyle = "rgba(96, 126, 168, 0.28)";
      g.beginPath();
      g.ellipse(0, jumpOffset + 1, Math.max(3.5, 8.5 - jumpOffset * 0.12), 2.2, 0, 0, Math.PI * 2);
      g.fill();
    }

    g.scale(dir, 1);
    if (bodyRot) {
      g.translate(0, -7);
      g.rotate(bodyRot);
      g.translate(0, 7);
    }

    // Fluffy tail
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(-8.5, -5.5, 3.2, 0, Math.PI * 2);
    g.fill();

    // Body
    g.fillStyle = "#f4f8ff";
    g.beginPath();
    g.ellipse(-1, -6.5, 8.2, 5.8, jumpOffset > 2 ? -0.18 : 0, 0, Math.PI * 2);
    g.fill();

    // Paws
    g.fillStyle = "#e6eef9";
    g.beginPath();
    g.ellipse(-4.5, -1.6, 3.2, 1.8, 0, 0, Math.PI * 2);
    g.ellipse(4.8, -1.8, 2.4, 1.6, 0, 0, Math.PI * 2);
    g.fill();

    // Cozy matching crimson scarf around the bunny's neck with fluttering trailing tails!
    const scarfFlutter = Math.sin(simTime * 7.5 + hopPhase * 5) * 1.9 + (jumpOffset > 2 ? 1.8 : 0);
    g.strokeStyle = "#f43f5e";
    g.lineWidth = 2.2;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(2.4, -8.5);
    g.quadraticCurveTo(-4.2, -9.8 - scarfFlutter * 0.4, -10.5, -11.2 - scarfFlutter);
    g.stroke();
    g.strokeStyle = "#be123c";
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(2.0, -8.0);
    g.quadraticCurveTo(-3.5, -7.8 - scarfFlutter * 0.25, -8.6, -8.2 - scarfFlutter * 0.65);
    g.stroke();

    // Head
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(6.2, -11.2, 4.9, 0, Math.PI * 2);
    g.fill();

    // Scarf neck wrap (sits snugly at base of bunny's head/neck)
    g.fillStyle = "#e11d48";
    g.beginPath();
    g.ellipse(3.6, -8.4, 4.4, 1.75, -0.32, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fda4af";
    g.fillRect(2.1, -9.2, 1.2, 2.0);
    g.fillRect(4.5, -8.4, 1.2, 1.8);

    // Back ear (pokes up through the knit winter hat!)
    g.save();
    g.translate(3.8, -15.2);
    g.rotate(-0.22 + earWiggle * 0.7);
    g.fillStyle = "#e5eefb";
    g.beginPath();
    g.ellipse(0, -4.6, 1.8, 5.2, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Cozy knit winter beanie hat sitting atop the bunny's head (with ear holes!)
    g.save();
    g.translate(5.7, -14.2);
    g.rotate(-0.16);
    g.fillStyle = "#e11d48";
    g.beginPath();
    g.arc(0, 0.3, 4.7, Math.PI, 0, false);
    g.closePath();
    g.fill();
    g.strokeStyle = "#fda4af";
    g.lineWidth = 1.05;
    g.beginPath();
    g.arc(0, 0.3, 3.3, Math.PI * 1.15, Math.PI * 1.85, false);
    g.stroke();
    g.fillStyle = "#f8fafc";
    g.beginPath();
    g.roundRect(-5.0, -0.6, 10.0, 2.1, 1.0);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(-3.9, -3.5, 1.9, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Front ear (emerges cleanly through the hat with a tiny knit rim at its base!)
    g.save();
    g.translate(5.5, -15.5);
    g.rotate(-0.08 + earWiggle);
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.ellipse(0, -4.8, 1.9, 5.4, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#f9b4c4";
    g.beginPath();
    g.ellipse(0, -4.5, 0.9, 3.3, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#be123c";
    g.beginPath();
    g.ellipse(0, -0.3, 2.1, 0.85, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // Eye (X when dizzy)
    g.fillStyle = "#141a26";
    if (dizzyStars) {
      g.strokeStyle = "#141a26";
      g.lineWidth = 1.1;
      g.beginPath();
      g.moveTo(7.1, -12.7);
      g.lineTo(9.1, -10.8);
      g.moveTo(9.1, -12.7);
      g.lineTo(7.1, -10.8);
      g.stroke();
    } else {
      g.beginPath();
      g.arc(8.1, -11.8, 1.15, 0, Math.PI * 2);
      g.fill();
    }

    // Pink nose
    g.fillStyle = "#f48aa4";
    g.beginPath();
    g.arc(10.8, -10.6, 1.0, 0, Math.PI * 2);
    g.fill();

    g.restore();

    if (dizzyStars) {
      g.save();
      g.translate(bx, by - 24);
      for (let k = 0; k < 3; k++) {
        const ang = simTime * 6.5 + (k * Math.PI * 2) / 3;
        const sx = Math.cos(ang) * 10;
        const sy = Math.sin(ang) * 3.5;
        g.fillStyle = "rgba(253, 224, 71, 0.92)";
        g.beginPath();
        g.arc(sx, sy, 1.8, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
  }

  function drawFrontFacingBunny(bx, by, opts) {
    const {
      jumpOffset = 0,
      scaleX = 1,
      scale = 1,
      swayRot = 0,
      earWiggle = 0,
      blinking = false,
      showShadow = true,
      variant = "mr",
      scarfColor = "#e11d48",
      scarfAccent = "#fda4af"
    } = opts;
    const isMrs = variant === "mrs";
    const isBaby = variant === "baby";
    const breathe = Math.sin(simTime * 2.8) * 0.35;

    ctx.save();
    ctx.translate(bx, by);

    if (showShadow) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.3)";
      ctx.beginPath();
      ctx.ellipse(0, jumpOffset + 0.8, Math.max(3.0, (7.6 - jumpOffset * 0.16) * scale), 2.0 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    if (swayRot) ctx.rotate(swayRot);
    ctx.scale(scaleX * scale, scale);

    // Cozy sitting plump snowy-white body
    const bodyGrad = ctx.createRadialGradient(-1.2, -7.5, 1, 0, -6.2, 8.5);
    bodyGrad.addColorStop(0, "#ffffff");
    bodyGrad.addColorStop(0.8, isMrs ? "#fdf5fa" : "#f1f6fd");
    bodyGrad.addColorStop(1, isMrs ? "#e8d8ec" : "#d8e5f5");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.ellipse(0, -6.0 + breathe * 0.3, 6.8, 6.2, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cute tucked front paws resting forward
    ctx.fillStyle = "#e6eef9";
    ctx.beginPath();
    ctx.ellipse(-3.6, -1.2, 2.3, 1.5, 0.15, 0, Math.PI * 2);
    ctx.ellipse(3.6, -1.2, 2.3, 1.5, -0.15, 0, Math.PI * 2);
    ctx.fill();

    // Soft belly highlight
    ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
    ctx.beginPath();
    ctx.ellipse(0, -5.2, 3.6, 3.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Knit scarf wrapped across chest with two fluttering front tails
    const tailSway = Math.sin(simTime * 4.2) * 0.7;
    ctx.fillStyle = scarfColor;
    ctx.beginPath();
    ctx.roundRect(1.1 + tailSway * 0.35, -9.2, 2.1, isBaby ? 3.8 : 4.9, 1.0);
    ctx.fill();
    ctx.fillStyle = scarfAccent;
    ctx.beginPath();
    ctx.roundRect(-2.6 + tailSway * 0.25, -9.0, 2.0, isBaby ? 3.2 : 4.2, 1.0);
    ctx.fill();
    ctx.fillStyle = scarfColor;
    ctx.beginPath();
    ctx.ellipse(0, -9.6 + breathe * 0.4, 5.2, 1.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = scarfAccent;
    ctx.fillRect(-2.4, -10.5 + breathe * 0.4, 1.1, 1.8);
    ctx.fillRect(1.3, -10.5 + breathe * 0.4, 1.1, 1.8);

    // Round front-facing bunny head
    ctx.save();
    ctx.translate(0, -13.6 + breathe);

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.4, 4.9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mr. Rabbit wears his signature crimson winter beanie; Mrs. Rabbit wears a pretty pink ribbon bow; babies show fluffy snow-white ears!
    if (!isMrs && !isBaby) {
      ctx.fillStyle = "#e11d48";
      ctx.beginPath();
      ctx.arc(0, -1.8, 5.1, Math.PI, 0, false);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#fda4af";
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.arc(0, -1.8, 3.6, Math.PI * 1.12, Math.PI * 1.88, false);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(0, -6.9, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.roundRect(-5.4, -2.7, 10.8, 2.0, 1.0);
      ctx.fill();
    }

    // Left & right ears
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 2.5, -4.4);
      ctx.rotate(side * (isBaby ? 0.24 : 0.16) + earWiggle * side * 0.65);
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.ellipse(0, -4.6, 1.85, isBaby ? 4.5 : 5.1, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f9b4c4";
      ctx.beginPath();
      ctx.ellipse(0, -4.4, 0.88, isBaby ? 2.7 : 3.1, 0, 0, Math.PI * 2);
      ctx.fill();
      if (!isMrs && !isBaby) {
        ctx.fillStyle = "#be123c";
        ctx.beginPath();
        ctx.ellipse(0, -0.2, 2.0, 0.78, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Pretty rose-pink bow nestled between Mrs. Rabbit's ears!
    if (isMrs) {
      ctx.fillStyle = "#ec4899";
      ctx.beginPath();
      ctx.ellipse(-2.1, -4.6, 2.2, 1.35, -0.35, 0, Math.PI * 2);
      ctx.ellipse(2.1, -4.6, 2.2, 1.35, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f9a8d4";
      ctx.beginPath();
      ctx.arc(0, -4.5, 1.05, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rosy winter cheeks
    ctx.fillStyle = isMrs ? "rgba(244, 114, 182, 0.42)" : "rgba(244, 114, 182, 0.28)";
    ctx.beginPath();
    ctx.ellipse(-3.1, 1.4, 1.25, 0.8, 0, 0, Math.PI * 2);
    ctx.ellipse(3.1, 1.4, 1.25, 0.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // Expressive front-facing eyes (blink occasionally!)
    if (blinking) {
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(-2.9, 0.2);
      ctx.lineTo(-1.2, 0.2);
      ctx.moveTo(1.2, 0.2);
      ctx.lineTo(2.9, 0.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(-2.05, 0.1, isBaby ? 1.28 : 1.15, 0, Math.PI * 2);
      ctx.arc(2.05, 0.1, isBaby ? 1.28 : 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(-2.38, -0.25, 0.42, 0, Math.PI * 2);
      ctx.arc(1.72, -0.25, 0.42, 0, Math.PI * 2);
      ctx.fill();
      if (isMrs) {
        ctx.strokeStyle = "#1e293b";
        ctx.lineWidth = 0.72;
        ctx.beginPath();
        ctx.moveTo(-3.0, -0.5);
        ctx.lineTo(-3.9, -1.1);
        ctx.moveTo(3.0, -0.5);
        ctx.lineTo(3.9, -1.1);
        ctx.stroke();
      }
    }

    // Tiny pink nose & happy little :3 bunny mouth
    ctx.fillStyle = "#f472b6";
    ctx.beginPath();
    ctx.ellipse(0, 1.35, 0.95, 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.arc(-0.75, 2.05, 0.78, 0, Math.PI * 0.85);
    ctx.moveTo(0, 2.05);
    ctx.arc(0.75, 2.05, 0.78, Math.PI * 0.15, Math.PI);
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  function drawFlake(f, renderX) {
    if (f.layer === "near") {
      const sprite = getNearFlakeSprite();
      const diam = f.size * 2;
      const prevAlpha = ctx.globalAlpha;
      ctx.globalAlpha = Math.min(1, f.alpha * 1.1);
      ctx.drawImage(sprite, renderX - f.size, f.y - f.size, diam, diam);
      ctx.globalAlpha = prevAlpha;
    } else {
      ctx.fillStyle = `rgba(240, 247, 255, ${f.alpha.toFixed(2)})`;
      if (f.size >= 2.3) {
        ctx.beginPath();
        ctx.arc(renderX, f.y, f.size * 0.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const s = Math.round(f.size * 2) / 2;
        ctx.fillRect(Math.round(renderX), Math.round(f.y), s, s);
      }
    }
  }

  async function refreshWeather() {
    if (!weatherRegion) return;
    const now = Date.now();
    if (weather && now - weatherFetchedAt < 20 * 60 * 1000) return;
    weatherFetchedAt = now;
    const inv = window.__TAURI__?.core?.invoke;
    if (!inv) return;
    const targetRegion = weatherRegion;
    try {
      const wx = await inv("get_local_weather");
      if (targetRegion !== weatherRegion) return;
      if (wx && typeof wx.temp_f === "number") {
        weather = wx;
        if (active) {
          lastHudKey = "";
          syncTopBarReadout(true);
          if (weather.is_snowing && flakes.length < Math.round(BASE_FLAKES * 1.25)) {
            initFlakes();
          }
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

    if (ts < fastScanUntil || ts - lastScanTs > 900) {
      scanLedges();
      if (ts - lastScanTs > 900) {
        syncTopBarReadout(true);
        lastScanTs = ts;
      }
    }

    // Keep clouds, mountains, and snowfall calm and natural (never shifted by mouse movement)
    parallaxX = 0;

    const windScale = weather ? Math.min(1.5, Math.max(0.85, weather.wind_mph / 9.0)) : 1.05;
    windX =
      (Math.sin(simTime * 0.31) * 0.56 +
        Math.sin(simTime * 0.82 + 1.4) * 0.34 +
        Math.cos(simTime * 0.15) * 0.2) *
      windScale;

    ctx.clearRect(0, 0, vw, vh);
    bgCtx.clearRect(0, 0, vw, vh);

    const barLedge = ledges.find((l) => l.sel === ".transport-bar");
    const groundClipY = barLedge ? barLedge.top + 2 : vh;

    // ===== LAYER 1: BEHIND-UI BACKDROP CANVAS (Stars, Moon, Clouds, Sculpted Mountains + Cozy Cabin) =====
    // Strictly behind album artwork, Quick Picks, and cards so mountains NEVER clip UI content!
    bgCtx.save();
    bgCtx.beginPath();
    bgCtx.rect(0, 0, vw, groundClipY);
    bgCtx.clip();
    drawSkyAndClouds(bgCtx, dt);
    drawTravelingMoon(bgCtx, dt);
    drawBackgroundSnowField(bgCtx, barLedge, dt);
    bgCtx.restore();

    // ===== LAYER 3: INTERACTIVE FOREGROUND CANVAS (Snow, Ledges, Search Icicles, Snowman, Bunny, Owl) =====
    // Clip cleanly above the play-button toolbar so zero snow bleeds through it!
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, vw, groundClipY);
    ctx.clip();

    // 1. Far background snow layer (stops cleanly at the ground line)
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      if (f.layer !== "far") continue;
      const sway = Math.sin(simTime * f.swayFreq + f.phase) * f.swayAmp;
      f.x += (windX * 42 * f.depth + sway * 0.4) * dt;
      f.y += f.vy * dt;
      if (f.x < -30) f.x = vw + 24;
      else if (f.x > vw + 30) f.x = -24;

      const renderX = f.x + parallaxX * -14 * f.depth;
      if (f.y >= groundClipY - 2) {
        if (barLedge && renderX >= barLedge.left && renderX <= barLedge.right) {
          const bIdx = Math.min(
            barLedge.bins.length - 1,
            Math.max(0, Math.floor(((renderX - barLedge.left) / Math.max(1, barLedge.width)) * (barLedge.bins.length - 1)))
          );
          depositSnow(barLedge.bins, bIdx, 0.35, barLedge.maxH);
        }
        flakes[i] = spawnFlake(false);
        continue;
      }
      drawFlake(f, renderX);
    }

    // 2. Snow drifts on UI ledges (corner-shedding spindrift on cards + deeper ground snowbank above toolbar)
    for (const ledge of ledges) {
      const isGround = ledge.sel === ".transport-bar";
      relaxAndErode(ledge.bins, ledge.maxH, dt, ledge.left, ledge.top, isGround);
      drawDrift(ledge.left, ledge.top, ledge.width, ledge.bins, ledge.maxH, ledge.fadeAlpha ?? 1);
    }

    // Only draw bottom-edge floor drift if there is no transport bar present
    if (!barLedge && floorBins) {
      relaxAndErode(floorBins, 22, dt, 0, vh, true);
      drawDrift(0, vh, vw, floorBins, 22);
    }

    // 3. Search-bar-only growing, wiggling, breaking icicles + shattering shards
    updateAndDrawIcicles(dt, barLedge);

    // 4. Snowman (+ dancing Snow Woman on Lyrics Stage) & Snow Bunny (+ family burrow on Lyrics Stage)
    updateAndDrawSnowman(dt, barLedge);
    updateAndDrawBunny(dt, barLedge);

    // 5. Snowy Owl + Black Bird Lyrics Stage Duet + Music Notes + Owl & Bunny Hangout + billowing snow clouds
    updateAndDrawSnowOwl(dt, barLedge);
    updateAndDrawBlackBird(dt);
    updateAndDrawMusicNotes(dt);
    updateAndDrawSnowClouds(dt, groundClipY);

    // 8. Midground & Foreground bokeh snow — ALL stop and pile up on the ground snowbank above the toolbar
    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      if (f.layer === "far") continue;

      const prevY = f.y;
      const sway = Math.sin(simTime * f.swayFreq + f.phase) * f.swayAmp;
      f.x += (windX * 50 * f.depth + sway * 0.48) * dt;
      f.y += f.vy * dt;

      if (f.x < -36) f.x = vw + 28;
      else if (f.x > vw + 36) f.x = -28;

      const renderX =
        f.layer === "near"
          ? f.x + parallaxX * 26 * (f.depth - 0.8)
          : f.x + parallaxX * 5 * (f.depth - 0.5);

      let landed = false;
      if (f.layer === "mid") {
        for (let j = 0; j < ledges.length; j++) {
          const l = ledges[j];
          if (renderX >= l.left && renderX <= l.right) {
            const bIdx = Math.min(
              l.bins.length - 1,
              Math.max(0, Math.floor(((renderX - l.left) / l.width) * (l.bins.length - 1)))
            );
            const surfaceY = l.top - l.bins[bIdx];
            if (prevY <= surfaceY + 5 && f.y >= surfaceY) {
              const boost = l.sel === ".transport-bar" ? 1.45 : 1.0;
              depositSnow(l.bins, bIdx, (1.0 + f.size * 0.3) * boost, l.maxH);
              flakes[i] = spawnFlake(false);
              landed = true;
              break;
            }
          }
        }
      } else if (f.layer === "near" && barLedge) {
        // Foreground bokeh flakes also land & pile onto the bottom ground snowbank — never crossing the toolbar!
        const bIdx = Math.min(
          barLedge.bins.length - 1,
          Math.max(0, Math.floor(((renderX - barLedge.left) / Math.max(1, barLedge.width)) * (barLedge.bins.length - 1)))
        );
        const surfaceY = barLedge.top - barLedge.bins[bIdx];
        if (f.y >= surfaceY) {
          depositSnow(barLedge.bins, bIdx, 1.35 + f.size * 0.25, barLedge.maxH);
          flakes[i] = spawnFlake(false);
          landed = true;
        }
      }

      if (landed) continue;

      if (f.y >= groundClipY - 2) {
        if (barLedge) {
          const bIdx = Math.min(
            barLedge.bins.length - 1,
            Math.max(0, Math.floor(((renderX - barLedge.left) / Math.max(1, barLedge.width)) * (barLedge.bins.length - 1)))
          );
          depositSnow(barLedge.bins, bIdx, 1.15, barLedge.maxH);
        } else if (floorBins) {
          const bIdx = Math.min(
            floorBins.length - 1,
            Math.max(0, Math.floor((renderX / Math.max(1, vw)) * (floorBins.length - 1)))
          );
          depositSnow(floorBins, bIdx, 0.9, 22);
        }
        flakes[i] = spawnFlake(false);
        continue;
      }

      drawFlake(f, renderX);
    }

    // 9. Wind-blown powder puffs (stay above the toolbar ground line)
    for (let i = windParticles.length - 1; i >= 0; i--) {
      const p = windParticles[i];
      p.life -= dt;
      if (p.life <= 0) {
        windParticles.splice(i, 1);
        continue;
      }
      p.vx += windX * 26 * dt;
      p.vy += 42 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.y > groundClipY - 1) {
        windParticles.splice(i, 1);
        continue;
      }
      const a = Math.max(0, Math.min(0.9, (p.life / p.maxLife) * 0.9));
      ctx.fillStyle = `rgba(246, 251, 255, ${a.toFixed(2)})`;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }

    ctx.restore();

    mouseVx *= 0.82;
  }

  function start() {
    if (active) return;
    if (!ensureCanvas()) return;
    active = true;
    canvas.classList.add("active");
    bgCanvas.classList.add("active");
    if (!stars.length) initStars();
    if (!clouds.length) initClouds();
    scanLedges();
    if (!flakes.length) initFlakes();
    syncTopBarReadout(true);
    if (weatherRegion) refreshWeather();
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
    snowman = null;
    owl = null;
    owlPerches = [];
    rollingBalls = [];
    fallingIcicles = [];
    iceShards = [];
    snowClouds = [];
    chimneySmoke = [];
    shootingStar = null;
    cabinHitRect = null;
    cabinBeaconTimer = 0;
    cabinHovered = false;
    forceOwlBunnyCabinVisit = false;
    musicNotes = [];
    mountainHikers = null;
    summitFlag = null;
    isStageMode = false;
    stageArtPerch = null;
    fastScanUntil = 0;
    snowCouple = { blend: 0, noteTimer: 0.7, spawnedPuff: false };
    bunnyFamily = { blend: 0, noteTimer: 0.5, burrowX: 0, puffsDone: [false, false, false, false] };
    blackBird = null;
    nextStageBirdNoteAt = 0;
    setBrandJamming(false);
    document.body.style.cursor = "";
    syncTopBarReadout(false);
    if (canvas && ctx) {
      ctx.clearRect(0, 0, vw, vh);
      canvas.classList.remove("active");
    }
    if (bgCanvas && bgCtx) {
      bgCtx.clearRect(0, 0, vw, vh);
      bgCanvas.classList.remove("active");
    }
  }

  function syncTheme(themeName) {
    if (themeName === "WinterSnow") start();
    else stop();
  }

  function rescan() {
    if (active) lastScanTs = 0;
  }

  // Gently disturb snow caps on visible cards when the user shifts a carousel shelf left or right!
  function disruptCarousel(rowEl, dir = 1) {
    if (!active || !rowEl) return;
    fastScanUntil = performance.now() + 650;
    lastScanTs = 0;

    const rowRect = rowEl.getBoundingClientRect();
    const cards = rowEl.querySelectorAll(".card-art-wrap, .card-art");
    const inertiaDir = dir >= 0 ? -1 : 1;

    for (const el of cards) {
      const r = el.getBoundingClientRect();
      if (r.width < 20 || r.right < rowRect.left + 8 || r.left > rowRect.right - 8) continue;
      if (r.top < 20 || r.top > vh - 70) continue;

      const entry = ledgeCache.get(el);
      if (entry && entry.bins && entry.bins.length > 4) {
        const bins = entry.bins;
        const copy = new Float32Array(bins);
        const keep = 0.78 + Math.random() * 0.08; // Shed a subtle 14–22% powder
        for (let i = 1; i < bins.length - 1; i++) {
          const srcIdx = Math.min(bins.length - 1, Math.max(0, i - inertiaDir));
          bins[i] = Math.max(0.4, (copy[i] * 0.65 + copy[srcIdx] * 0.35) * keep);
        }
      }

      // Delicate powder wisps drifting slightly opposite to scroll movement (nothing crazy)
      const puffX = Math.max(rowRect.left + 12, Math.min(rowRect.right - 12, r.left + r.width * (0.28 + Math.random() * 0.44)));
      spawnPowderPuff(puffX, r.top - 1, inertiaDir * 0.6, 4 + Math.floor(Math.random() * 3), 0.52);
    }
  }

  function isPointInCabin(x, y, target) {
    if (!cabinHitRect) return false;
    if (
      target &&
      typeof target.closest === "function" &&
      target.closest(
        "button, a, input, select, textarea, .media-card, .qp-row, .explore-spot-card, .track-row, .nav-item, .playlist-item, .mood-chip, .search-pill, .transport-bar, .launcher-inner, .platform-card, .launcher-import-step"
      )
    ) {
      return false;
    }
    return (
      x >= cabinHitRect.x &&
      x <= cabinHitRect.x + cabinHitRect.w &&
      y >= cabinHitRect.y &&
      y <= cabinHitRect.y + cabinHitRect.h
    );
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
      const hit = isPointInCabin(e.clientX, e.clientY, e.target);
      if (hit !== cabinHovered) {
        cabinHovered = hit;
        document.body.style.cursor = hit ? "pointer" : "";
      }
    },
    { passive: true }
  );

  window.addEventListener("click", (e) => {
    if (!active || !cabinHitRect) return;
    if (!isPointInCabin(e.clientX, e.clientY, e.target)) return;

    // Secret cozy cabin signal: next owl scoops up the bunny and flies deep into the background to visit the glowing alpine cabin!
    forceOwlBunnyCabinVisit = true;
    cabinBeaconTimer = 2.0;
    window.dispatchEvent(new CustomEvent("freq-cabin-clicked"));

    // Celebratory puff of extra chimney smoke so the user gets immediate visual feedback
    for (let i = 0; i < 5; i++) {
      if (chimneySmoke.length < 34) {
        chimneySmoke.push({
          x: cabinHitRect.cx + 3.2 + (Math.random() - 0.5) * 2,
          y: cabinHitRect.cy - 6.8 - i * 1.4,
          vx: windX * 10 + (Math.random() - 0.5) * 8,
          vy: -13 - Math.random() * 6,
          r: 2.2 + Math.random() * 1.2,
          grow: 4.2 + Math.random() * 2.0,
          life: 2.4 + Math.random() * 1.2,
          maxLife: 3.6
        });
      }
    }

    if (!owl) {
      nextOwlAt = Math.min(nextOwlAt, simTime + 1.2);
    }
    if (!bunny) {
      nextBunnyAt = Math.min(nextBunnyAt, simTime + 0.25);
    }
  });

  window.addEventListener(
    "scroll",
    () => {
      if (active) lastScanTs = 0;
    },
    true
  );

  window.FreqWinterSnow = { syncTheme, syncWeatherRegion, start, stop, rescan, disruptCarousel };
})();
