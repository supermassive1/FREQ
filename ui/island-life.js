(() => {
  // ================= FREQ ISLAND LIFE — FRAMED LIVING BEACHFRONT THEME =================
  // Renders strictly inside the #main-view content pane, #lyrics-stage when Lyrics are open,
  // or full viewport on the Platform Launcher — always completely BEHIND the UI!
  //   - Tropical sky, glowing sun, drifting clouds, sunlit ocean swells
  //   - 3 moored boats tied to pilings/buoy + autonomous seagulls perching on boat tops
  //   - Playful harbor seal periodically popping up in the bay
  //   - Lapping shoreline waves & wet-sand tide zone + golden sand with shells & starfish
  //   - Both left & right palm trees with coconuts + periodic falling coconuts
  //   - Playful Island Monkey that climbs a palm tree, picks a coconut, and tosses it
  //     playfully near a seagull (ALWAYS missing safely into the ocean, never hurting any bird!)
  //   - Beachfront sandcastle knocked over by a scuttling crab or baby sea turtle waddling
  //     into the shallow surf and diving cleanly beneath the waves, then gently rebuilding!

  let bgCanvas = null;
  let bgCtx = null;
  let fgCanvas = null;
  let fgCtx = null;
  let resizeObserver = null;
  let rafId = null;
  let active = false;
  let dpr = 1;

  // Bounded viewport coordinates (relative to window)
  let rectLeft = 0;
  let rectTop = 0;
  let sw = 0;
  let sh = 0;
  let inStageMode = false;

  let simTime = 0;
  let lastFrameTs = 0;
  let reducedMotion = false;
  let mouseX = -9999;
  let mouseY = -9999;
  let parallaxX = 0;
  let targetParallaxX = 0;
  let lastHudKey = "";

  // Scene entities
  let clouds = [];
  let sandSpecks = [];
  let shells = [];
  let beachPebbles = [];
  let beachTreasures = []; // sand dollars & corked messages in a bottle
  let beachGrassTufts = [];
  let boats = [];
  let horizonShip = null; // persistent distant horizon steamship traveling east <-> west
  let shipSmokePuffs = [];
  let seagulls = [];
  let distantGulls = [];
  let seal = null;
  let nextSealAt = 4.5;
  let waterRipples = [];
  let waterSplashes = [];
  let sprayMotes = [];
  let palmTrees = [];
  let fallingCoconuts = [];
  let thrownCoconuts = [];
  let floatingCoconuts = [];
  let sandPuffs = [];
  let nextCoconutDropAt = 8.5;
  let palmShakeTimers = {};

  // Island Monkey state (climbs palms, strolls across the beach, collects sand dollars & messages in a bottle!)
  let monkey = null;
  let nextMonkeyAt = 6.5;

  // Sandcastle + Crab + Baby Sea Turtle state
  let castle = null;
  let activeCritter = null; // { kind: "crab" | "turtle", ... }
  let nextCritterKind = "turtle";
  let nextCritterAt = 5.5;
  let turtleTracks = [];
  let shoreWetness = 0.55;

  // 90-minute Day/Night Solar Cycle: 60 min Sun arc (sunrise -> zenith -> sunset) + 30 min Moonlit Night
  const DAY_DURATION_SEC = 3600;
  const NIGHT_DURATION_SEC = 1800;
  const CYCLE_DURATION_SEC = DAY_DURATION_SEC + NIGHT_DURATION_SEC;

  let cycleOffsetSec = 0;
  let nightStars = [];
  let wildlifeAlpha = 1;
  let weatherRegion = "";
  let weather = null;
  let weatherFetchedAt = 0;
  let readoutBound = false;
  let paperGrainPattern = null;

  function ensurePaperGrainPattern(c) {
    if (paperGrainPattern !== null) return paperGrainPattern;
    try {
      if (typeof document === "undefined" || !c || typeof c.createPattern !== "function") {
        paperGrainPattern = false;
        return null;
      }
      const tile = document.createElement("canvas");
      tile.width = 128;
      tile.height = 128;
      const tctx = tile.getContext && tile.getContext("2d");
      if (!tctx) {
        paperGrainPattern = false;
        return null;
      }
      // Ultra-fine warm cold-press print tooth (subtle light weave only — zero dark brown specks)
      let seed = 194711;
      const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 620; i++) {
        const x = nextRand() * 128;
        const y = nextRand() * 128;
        const light = nextRand() > 0.32;
        const a = 0.03 + nextRand() * 0.055;
        tctx.fillStyle = light
          ? `rgba(255, 252, 244, ${a.toFixed(3)})`
          : `rgba(128, 148, 168, ${(a * 0.55).toFixed(3)})`;
        tctx.fillRect(x, y, 1.0, 1.0);
      }
      // Whisper-fine horizontal watercolor paper weave
      tctx.strokeStyle = "rgba(255, 252, 246, 0.045)";
      tctx.lineWidth = 0.65;
      for (let f = 0; f < 22; f++) {
        const fx = nextRand() * 116;
        const fy = nextRand() * 128;
        const flen = 8 + nextRand() * 16;
        tctx.beginPath();
        tctx.moveTo(fx, fy);
        tctx.lineTo(fx + flen, fy + (nextRand() - 0.5) * 0.8);
        tctx.stroke();
      }
      paperGrainPattern = c.createPattern(tile, "repeat") || false;
      return paperGrainPattern || null;
    } catch {
      paperGrainPattern = false;
      return null;
    }
  }

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function smoothstep(edge0, edge1, x) {
    const t = clamp01((x - edge0) / Math.max(0.0001, edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function lerpRgb(c1, c2, t, alpha = 1) {
    const k = clamp01(t);
    const r = Math.round(c1[0] + (c2[0] - c1[0]) * k);
    const g = Math.round(c1[1] + (c2[1] - c1[1]) * k);
    const b = Math.round(c1[2] + (c2[2] - c1[2]) * k);
    return alpha < 1 ? `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})` : `rgb(${r}, ${g}, ${b})`;
  }

  function blendThree(dayRgb, goldenRgb, nightRgb, goldenAmt, nightAmt, alpha = 1) {
    const g = clamp01(goldenAmt);
    const n = clamp01(nightAmt);
    const mr = dayRgb[0] + (goldenRgb[0] - dayRgb[0]) * g;
    const mg = dayRgb[1] + (goldenRgb[1] - dayRgb[1]) * g;
    const mb = dayRgb[2] + (goldenRgb[2] - dayRgb[2]) * g;
    const r = Math.round(mr + (nightRgb[0] - mr) * n);
    const gr = Math.round(mg + (nightRgb[1] - mg) * n);
    const b = Math.round(mb + (nightRgb[2] - mb) * n);
    return alpha < 1 ? `rgba(${r}, ${gr}, ${b}, ${alpha.toFixed(3)})` : `rgb(${r}, ${gr}, ${b})`;
  }

  function getSolarState() {
    const now = new Date();
    const localSec =
      now.getHours() * 3600 +
      now.getMinutes() * 60 +
      now.getSeconds() +
      now.getMilliseconds() / 1000;
    const cycleSec = ((localSec + cycleOffsetSec) % CYCLE_DURATION_SEC + CYCLE_DURATION_SEC) % CYCLE_DURATION_SEC;
    const isDay = cycleSec < DAY_DURATION_SEC;
    const dayT = isDay ? cycleSec / DAY_DURATION_SEC : 1;
    const nightT = isDay ? 0 : (cycleSec - DAY_DURATION_SEC) / NIGHT_DURATION_SEC;

    // Smooth twilight transition at dawn & sunset so lighting never pops abruptly
    let nightness = 0;
    let golden = 0;
    if (isDay) {
      if (dayT < 0.08) {
        nightness = 0.48 * (1 - smoothstep(0.0, 0.08, dayT));
      } else if (dayT > 0.92) {
        nightness = 0.48 * smoothstep(0.92, 1.0, dayT);
      }
      const sunriseGlow = 1 - smoothstep(0.02, 0.16, dayT);
      const sunsetGlow = smoothstep(0.84, 0.98, dayT);
      golden = Math.max(sunriseGlow, sunsetGlow);
    } else {
      if (nightT < 0.10) {
        nightness = 0.48 + 0.52 * smoothstep(0.0, 0.10, nightT);
        golden = 0.55 * (1 - smoothstep(0.0, 0.10, nightT));
      } else if (nightT > 0.90) {
        nightness = 0.48 + 0.52 * (1 - smoothstep(0.90, 1.0, nightT));
        golden = 0.55 * smoothstep(0.90, 1.0, nightT);
      } else {
        nightness = 1;
        golden = 0;
      }
    }

    const sunAlt = isDay ? Math.sin(dayT * Math.PI) : 0;
    const moonAlt = !isDay ? Math.sin(nightT * Math.PI) : 0;
    const animalsRest = !isDay || nightness > 0.44;

    let phaseLabel = "Daylight Bay";
    if (!isDay) phaseLabel = "Moonlit Beach";
    else if (dayT < 0.13) phaseLabel = "Sunrise";
    else if (dayT < 0.36) phaseLabel = "Morning Sun";
    else if (dayT < 0.65) phaseLabel = "Midday Sun";
    else if (dayT < 0.86) phaseLabel = "Afternoon Sun";
    else phaseLabel = "Golden Sunset";

    return { isDay, dayT, nightT, sunAlt, moonAlt, nightness, golden, animalsRest, phaseLabel };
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
        }
      }
    } catch {
      // Keep clean solar sky readout if offline or disabled
    }
  }

  function checkReducedMotion() {
    try {
      return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch {
      return false;
    }
  }

  function renderSunIconSvg() {
    return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <defs>
        <radialGradient id="il-sun-g" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#fff7c2"/>
          <stop offset="65%" stop-color="#fbbf24"/>
          <stop offset="100%" stop-color="#f59e0b"/>
        </radialGradient>
      </defs>
      <circle cx="9" cy="9" r="4.4" fill="url(#il-sun-g)"/>
      <g stroke="#f59e0b" stroke-width="1.25" stroke-linecap="round" opacity="0.92">
        <line x1="9" y1="1.6" x2="9" y2="3.2"/>
        <line x1="9" y1="14.8" x2="9" y2="16.4"/>
        <line x1="1.6" y1="9" x2="3.2" y2="9"/>
        <line x1="14.8" y1="9" x2="16.4" y2="9"/>
        <line x1="3.8" y1="3.8" x2="4.9" y2="4.9"/>
        <line x1="13.1" y1="13.1" x2="14.2" y2="14.2"/>
        <line x1="14.2" y1="3.8" x2="13.1" y2="4.9"/>
        <line x1="4.9" y1="13.1" x2="3.8" y2="14.2"/>
      </g>
    </svg>`;
  }

  function renderNightMoonIconSvg() {
    return `<svg viewBox="0 0 18 18" width="18" height="18" aria-hidden="true">
      <path d="M12.6 11.9A5.4 5.4 0 0 1 6.7 3.8a5.6 5.6 0 1 0 7.6 7.5c-.5.3-1.1.5-1.7.6z" fill="#e2f1ff" stroke="rgba(186,230,253,0.7)" stroke-width="0.7"/>
      <circle cx="13.2" cy="4.4" r="0.85" fill="#bae6fd"/>
      <circle cx="14.9" cy="7.0" r="0.6" fill="#e0f2fe"/>
    </svg>`;
  }

  function onReadoutClick() {
    if (!active) return;
    window.dispatchEvent(new CustomEvent("freq-open-weather-settings"));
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
      wrap.classList.remove("il-weather-clickable");
      if (document.body.dataset.theme !== "WinterSnow") {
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
    wrap.classList.add("il-weather-clickable");

    const solar = getSolarState();
    let primary = solar.phaseLabel;
    let secondary = "Set Region · Settings";
    if (weatherRegion) {
      if (weather && typeof weather.temp_f === "number") {
        primary = `${weather.temp_f}°F · ${weather.condition}`;
        secondary = weather.city ? `${weather.city} · ${solar.phaseLabel}` : solar.phaseLabel;
      } else {
        primary = "Loading weather...";
        secondary = solar.phaseLabel;
      }
    }

    wrap.setAttribute(
      "title",
      weatherRegion
        ? `Regional weather (${weather?.city || weatherRegion}) — click to change or turn off in Settings`
        : "Optional regional weather is off — click to choose a region in Settings"
    );

    const iconKey = solar.isDay ? "sun" : "moon";
    const key = `${primary}|${secondary}|${iconKey}`;
    wrap.classList.remove("hidden");
    if (key === lastHudKey) return;
    lastHudKey = key;

    const iconEl = document.getElementById("ws-moon-icon");
    const priEl = document.getElementById("ws-sky-primary");
    const secEl = document.getElementById("ws-sky-secondary");
    if (iconEl) iconEl.innerHTML = solar.isDay ? renderSunIconSvg() : renderNightMoonIconSvg();
    if (priEl) priEl.textContent = primary;
    if (secEl) secEl.textContent = secondary;
  }

  function computeSceneBounds() {
    const launcherOpen = document.body && document.body.classList.contains("launcher-open");
    if (launcherOpen) {
      return {
        left: 0,
        top: 0,
        width: window.innerWidth,
        height: window.innerHeight,
        stage: false
      };
    }

    // Check if the full-screen Lyrics Stage is open (spans above the 76px bottom transport bar)
    const stageEl = document.getElementById("lyrics-stage");
    if (stageEl && !stageEl.classList.contains("hidden")) {
      const sr = stageEl.getBoundingClientRect();
      if (sr.width > 80 && sr.height > 80) {
        return {
          left: Math.round(sr.left),
          top: Math.round(sr.top),
          width: Math.round(sr.width),
          height: Math.round(sr.height),
          stage: true
        };
      }
    }

    // Standard player view: strictly framed inside #main-view
    const mainEl = document.getElementById("main-view");
    if (mainEl) {
      const r = mainEl.getBoundingClientRect();
      if (r.width > 80 && r.height > 80) {
        return {
          left: Math.round(r.left),
          top: Math.round(r.top),
          width: Math.round(r.width),
          height: Math.round(r.height),
          stage: false
        };
      }
    }

    return {
      left: 0,
      top: 0,
      width: window.innerWidth,
      height: window.innerHeight,
      stage: false
    };
  }

  function ensureCanvas() {
    if (!fgCanvas) {
      fgCanvas = document.getElementById("island-life-canvas");
      if (fgCanvas) fgCtx = fgCanvas.getContext("2d");
    }
    if (fgCanvas) fgCanvas.classList.remove("active");

    if (!bgCanvas) {
      bgCanvas = document.getElementById("island-life-bg-canvas");
      if (!bgCanvas && document.body) {
        bgCanvas = document.createElement("canvas");
        bgCanvas.id = "island-life-bg-canvas";
        bgCanvas.className = "island-life-bg-canvas";
        bgCanvas.setAttribute("aria-hidden", "true");
        document.body.insertBefore(bgCanvas, document.body.firstChild);
      }
      if (bgCanvas) bgCtx = bgCanvas.getContext("2d");
    }
    if (!bgCanvas || !bgCtx) return false;

    const bounds = computeSceneBounds();
    const newDpr = Math.min(window.devicePixelRatio || 1, 2);
    const sizeChanged = bounds.width !== sw || bounds.height !== sh || newDpr !== dpr;
    const posChanged = bounds.left !== rectLeft || bounds.top !== rectTop;

    if (bounds.stage !== inStageMode) {
      inStageMode = bounds.stage;
      bgCanvas.classList.toggle("in-stage", inStageMode);
    }

    rectLeft = bounds.left;
    rectTop = bounds.top;

    if (posChanged || sizeChanged) {
      bgCanvas.style.left = `${rectLeft}px`;
      bgCanvas.style.top = `${rectTop}px`;
    }

    if (sizeChanged) {
      dpr = newDpr;
      sw = bounds.width;
      sh = bounds.height;
      const tw = Math.max(1, Math.floor(sw * dpr));
      const th = Math.max(1, Math.floor(sh * dpr));
      bgCanvas.width = tw;
      bgCanvas.height = th;
      bgCanvas.style.width = `${sw}px`;
      bgCanvas.style.height = `${sh}px`;
      bgCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
      rebuildSceneLayout();
    }
    return sw > 0 && sh > 0;
  }

  function getHorizonY() {
    return Math.round(sh * 0.34);
  }

  function getShoreBaseY(x) {
    const nx = sw > 0 ? x / sw : 0.5;
    const coveCurve = Math.sin(nx * Math.PI) * Math.min(34, sh * 0.052);
    const undulation = Math.sin(nx * Math.PI * 3.0 + 0.5) * 5.5;
    return sh * 0.74 + coveCurve + undulation;
  }

  function getLiveSurfEdgeY(x, t) {
    const surge = Math.sin(t * 0.82) * 17;
    const ripple = Math.sin(x * 0.024 + t * 1.45) * 4.2 + Math.cos(x * 0.052 - t * 0.95) * 2.0;
    return getShoreBaseY(x) + 4 + surge + ripple;
  }

  function spawnWaterCoconut(x, y, vx, r, willSink = false) {
    if (floatingCoconuts.length > 8) floatingCoconuts.shift();
    floatingCoconuts.push({
      x,
      surfaceY: y,
      depth: 2.5, // initial plunge below surface
      vDepth: 26, // downward momentum into water
      vx: vx * 0.22 + (Math.random() > 0.5 ? 1 : -1) * (5.5 + Math.random() * 5.5),
      r,
      rot: Math.random() * Math.PI * 2,
      bobPhase: Math.random() * Math.PI * 2,
      age: 0,
      floatDuration: willSink ? 2.2 + Math.random() * 2.0 : 5.5 + Math.random() * 4.0,
      willSink,
      sinking: false,
      sinkProgress: 0,
      rippleTimer: 0.45,
      alpha: 1
    });
  }

  function makeCoconutCluster() {
    return [
      { ox: -8, oy: 5, r: 6.2, ripe: true, wiggle: 0, regrow: 0 },
      { ox: 2, oy: 9, r: 6.6, ripe: true, wiggle: 0, regrow: 0 },
      { ox: 10, oy: 5, r: 6.0, ripe: true, wiggle: 0, regrow: 0 },
      { ox: -3, oy: 13, r: 6.0, ripe: true, wiggle: 0, regrow: 0 },
      { ox: 7, oy: 12, r: 5.8, ripe: true, wiggle: 0, regrow: 0 }
    ];
  }

  function rebuildSceneLayout() {
    const horizonY = getHorizonY();
    const scaleFactor = Math.max(0.72, Math.min(1.06, Math.min(sw / 1180, sh / 700)));

    // 1. Drifting tropical cumulus clouds & twinkling night stars
    clouds = [];
    const cloudCount = Math.max(4, Math.min(8, Math.floor(sw / 195)));
    for (let i = 0; i < cloudCount; i++) {
      clouds.push({
        x: (i / cloudCount) * (sw + 220) - 110 + (Math.random() - 0.5) * 70,
        y: 26 + Math.random() * Math.max(48, horizonY * 0.55),
        scale: 0.62 + Math.random() * 0.75,
        speed: 4.0 + Math.random() * 6.5,
        opacity: 0.55 + Math.random() * 0.28,
        puffs: 3 + Math.floor(Math.random() * 3)
      });
    }

    nightStars = [];
    const starCount = Math.min(76, Math.max(36, Math.floor(sw / 18)));
    for (let i = 0; i < starCount; i++) {
      nightStars.push({
        x: Math.random() * sw,
        y: 8 + Math.random() * Math.max(50, horizonY * 0.86),
        r: 0.6 + Math.random() * 1.25,
        phase: Math.random() * Math.PI * 2,
        speed: 1.1 + Math.random() * 2.2,
        bright: Math.random() < 0.24
      });
    }

    // 2. Warm beachfront sand grain speckles & shells
    sandSpecks = [];
    const speckCount = Math.min(220, Math.max(100, Math.floor(sw / 6)));
    for (let i = 0; i < speckCount; i++) {
      const sx = Math.random() * sw;
      const base = getShoreBaseY(sx);
      const sy = base + 8 + Math.random() * Math.max(36, sh - base + 6);
      sandSpecks.push({
        x: sx,
        y: sy,
        r: 0.7 + Math.random() * 1.5,
        warm: Math.random() > 0.45,
        alpha: 0.14 + Math.random() * 0.22
      });
    }

    shells = [];
    const shellCount = Math.min(10, Math.max(5, Math.floor(sw / 160)));
    for (let i = 0; i < shellCount; i++) {
      const sx = sw * (0.11 + (i + 0.35) * (0.78 / shellCount));
      const sy = Math.min(sh - 14, getShoreBaseY(sx) + 22 + Math.random() * Math.max(22, sh * 0.12));
      shells.push({
        x: sx,
        y: sy,
        kind: i % 3 === 0 ? "starfish" : i % 2 === 0 ? "scallop" : "conch",
        scale: 0.78 + Math.random() * 0.42,
        rot: (Math.random() - 0.5) * 1.4
      });
    }

    // 2b. Smooth coastal beach pebbles scattered along the dry/wet shore margin
    beachPebbles = [];
    const pebbleCount = Math.min(28, Math.max(12, Math.floor(sw / 52)));
    for (let i = 0; i < pebbleCount; i++) {
      const px = sw * (0.04 + Math.random() * 0.92);
      const base = getShoreBaseY(px);
      const py = Math.min(sh - 8, base + 12 + Math.random() * Math.max(28, sh - base - 16));
      beachPebbles.push({
        x: px,
        y: py,
        rx: 2.0 + Math.random() * 3.1,
        ry: 1.2 + Math.random() * 1.8,
        rot: (Math.random() - 0.5) * 1.1,
        shade: i % 3
      });
    }

    // 2c. Foreground Beach Treasures — pearlescent sand dollars & corked messages in a bottle
    // Monkeys stroll across the sand to discover, pick up, and admire them!
    const prevTreasures = beachTreasures;
    const treasureSlots = [
      { xFrac: 0.21, kind: "sand_dollar", tideDepth: 0.42 },
      { xFrac: 0.35, kind: "bottle", tideDepth: 0.26 },
      { xFrac: 0.49, kind: "sand_dollar", tideDepth: 0.56 },
      { xFrac: 0.76, kind: "bottle", tideDepth: 0.32 },
      { xFrac: 0.85, kind: "sand_dollar", tideDepth: 0.48 }
    ];
    beachTreasures = treasureSlots.map((slot, idx) => {
      const tx = Math.max(82, Math.min(sw - 82, sw * slot.xFrac));
      const base = getShoreBaseY(tx);
      const sandDepth = Math.max(38, sh - base - 14);
      const ty = Math.min(sh - 18, base + 18 + sandDepth * slot.tideDepth);
      const prev = prevTreasures[idx];
      return {
        id: idx,
        kind: slot.kind,
        x: tx,
        y: ty,
        rot: prev ? prev.rot : (slot.kind === "bottle" ? (idx % 2 === 0 ? -0.34 : 0.28) : (idx * 0.7) % 1.2),
        scale: (slot.kind === "bottle" ? 0.96 : 0.92) * Math.max(0.82, Math.min(1.12, scaleFactor * 1.05)),
        collected: prev ? prev.collected : false,
        respawnTimer: prev ? prev.respawnTimer : 0,
        glintPhase: idx * 1.9 + 0.6
      };
    });

    // 2d. Swaying coastal dune grass & sea-oats tufts framing the lower beach edges
    beachGrassTufts = [];
    const grassPositions = [
      { xFrac: 0.025, yOff: 4, dir: 1, blades: 7, scale: 1.08 },
      { xFrac: 0.085, yOff: 2, dir: 1, blades: 6, scale: 0.92 },
      { xFrac: 0.145, yOff: 6, dir: 1, blades: 5, scale: 0.78 },
      { xFrac: 0.855, yOff: 6, dir: -1, blades: 5, scale: 0.80 },
      { xFrac: 0.915, yOff: 2, dir: -1, blades: 6, scale: 0.95 },
      { xFrac: 0.975, yOff: 4, dir: -1, blades: 7, scale: 1.10 }
    ];
    for (let i = 0; i < grassPositions.length; i++) {
      const gp = grassPositions[i];
      beachGrassTufts.push({
        x: sw * gp.xFrac,
        y: sh - gp.yOff,
        dir: gp.dir,
        blades: gp.blades,
        scale: gp.scale * Math.max(0.8, Math.min(1.1, scaleFactor * 1.05)),
        phase: i * 1.35 + 0.4
      });
    }

    // 2e. Persistent Distant Horizon Steamship (glides smoothly east <-> west along horizonY)
    if (!horizonShip) {
      horizonShip = {
        xFrac: 0.18,
        dir: 1, // 1 = heading east (right), -1 = heading west (left)
        speedFrac: 0.0058, // calm, tranquil distant ocean cruising speed
        bobPhase: 0.7,
        smokeTimer: 0.15,
        pauseTimer: 0
      };
    }

    // 3. Moored boats tied up out in the turquoise bay
    const waterSpan = Math.max(100, sh * 0.72 - horizonY);
    boats = [
      {
        id: "sailboat",
        kind: "sailboat",
        xFrac: 0.24,
        y: horizonY + waterSpan * 0.34,
        scale: Math.max(0.72, Math.min(1.0, sw / 1220)),
        phase: 0.4,
        moorSide: -1,
        moorDist: 52,
        hullColor: "#f8fafc",
        stripeColor: "#0284c7",
        trimColor: "#92400e",
        perchOffset: { x: 2, y: -56 },
        occupantId: null,
        wx: 0,
        wy: 0,
        tilt: 0,
        perchX: 0,
        perchY: 0
      },
      {
        id: "skiff",
        kind: "skiff",
        xFrac: 0.50,
        y: horizonY + waterSpan * 0.48,
        scale: Math.max(0.74, Math.min(1.02, sw / 1200)),
        phase: 2.1,
        moorSide: 1,
        moorDist: 46,
        hullColor: "#f59e0b",
        stripeColor: "#fef3c7",
        trimColor: "#78350f",
        perchOffset: { x: -13, y: -14 },
        occupantId: null,
        wx: 0,
        wy: 0,
        tilt: 0,
        perchX: 0,
        perchY: 0
      },
      {
        id: "cruiser",
        kind: "cruiser",
        xFrac: 0.74,
        y: horizonY + waterSpan * 0.31,
        scale: Math.max(0.72, Math.min(0.98, sw / 1240)),
        phase: 3.9,
        moorSide: 1,
        moorDist: 54,
        hullColor: "#f1f5f9",
        stripeColor: "#0284c7",
        trimColor: "#1e3a5f",
        perchOffset: { x: -4, y: -28 },
        occupantId: null,
        wx: 0,
        wy: 0,
        tilt: 0,
        perchX: 0,
        perchY: 0
      }
    ];
    updateBoatKinematics(simTime);

    // 4. Seagulls (soar + land directly on top of the moored boats)
    if (!seagulls.length) {
      for (let i = 0; i < 4; i++) {
        const startsPerched = i === 0;
        const b = startsPerched ? boats[0] : null;
        if (b) b.occupantId = i;
        seagulls.push({
          id: i,
          state: startsPerched ? "perched" : "soaring",
          x: startsPerched && b ? b.perchX : sw * (0.16 + i * 0.21),
          y: startsPerched && b ? b.perchY : horizonY * (0.36 + (i % 3) * 0.18),
          vx: (i % 2 === 0 ? 1 : -1) * (32 + Math.random() * 18),
          vy: 0,
          facing: i % 2 === 0 ? 1 : -1,
          wingPhase: Math.random() * Math.PI * 2,
          scale: 0.82 + Math.random() * 0.20,
          targetBoatIdx: startsPerched ? 0 : -1,
          stateTimer: startsPerched ? 5 + Math.random() * 5 : 2.2 + i * 2.0,
          headTurn: 0,
          gliding: false,
          dodgeLift: 0
        });
      }
    }

    distantGulls = [];
    for (let i = 0; i < 5; i++) {
      distantGulls.push({
        x: Math.random() * sw,
        y: horizonY * (0.26 + Math.random() * 0.56),
        speed: 9 + Math.random() * 12,
        dir: i % 2 === 0 ? 1 : -1,
        wingPhase: Math.random() * Math.PI * 2,
        scale: 0.40 + Math.random() * 0.30
      });
    }

    // 5. Inward-positioned Palm Trees — BOTH main palms now grow Coconuts!
    const s = scaleFactor;
    const leftBaseX = Math.max(46, sw * 0.048);
    const leftBaseY = Math.min(sh - 10, getShoreBaseY(leftBaseX) + Math.max(54, sh * 0.16));
    const rightBaseX = Math.min(sw - 42, sw * 0.945);
    const rightBaseY = Math.min(sh - 10, getShoreBaseY(rightBaseX) + Math.max(52, sh * 0.15));

    const prevLeftCoconuts = palmTrees[0]?.coconuts || makeCoconutCluster();
    const prevRightCoconuts = palmTrees[2]?.coconuts || makeCoconutCluster();

    palmTrees = [
      {
        id: "coconut-left",
        isCoconutTree: true,
        side: "left",
        baseX: leftBaseX,
        baseY: leftBaseY,
        ctrlX: leftBaseX + 26 * s,
        ctrlY: sh * 0.62,
        crownX: leftBaseX + 76 * s,
        crownY: Math.max(88, sh * 0.36),
        trunkBaseW: 19 * s,
        trunkTopW: 8.2 * s,
        frondCount: 10,
        frondLen: 98 * s,
        swayPhase: 0.3,
        swayAmp: 5.5 * s,
        coconuts: prevLeftCoconuts
      },
      {
        id: "palm-left-low",
        isCoconutTree: false,
        side: "left",
        baseX: Math.max(22, leftBaseX - 20 * s),
        baseY: Math.min(sh - 4, leftBaseY + 12),
        ctrlX: leftBaseX + 6 * s,
        ctrlY: sh * 0.78,
        crownX: leftBaseX + 38 * s,
        crownY: sh * 0.58,
        trunkBaseW: 13.5 * s,
        trunkTopW: 6.0 * s,
        frondCount: 8,
        frondLen: 72 * s,
        swayPhase: 1.8,
        swayAmp: 4.0 * s,
        coconuts: []
      },
      {
        id: "coconut-right",
        isCoconutTree: true,
        side: "right",
        baseX: rightBaseX,
        baseY: rightBaseY,
        ctrlX: rightBaseX - 24 * s,
        ctrlY: sh * 0.58,
        crownX: rightBaseX - 72 * s,
        crownY: Math.max(82, sh * 0.31),
        trunkBaseW: 18.5 * s,
        trunkTopW: 7.8 * s,
        frondCount: 10,
        frondLen: 96 * s,
        swayPhase: 2.7,
        swayAmp: 5.4 * s,
        coconuts: prevRightCoconuts
      }
    ];

    // 6. Beachfront Sandcastle
    const castleX = sw * 0.64;
    const castleShoreY = getShoreBaseY(castleX);
    const castleY = Math.min(sh - 24, castleShoreY + Math.max(42, (sh - castleShoreY) * 0.54));
    if (!castle) {
      castle = {
        x: castleX,
        y: castleY,
        scale: Math.max(0.84, Math.min(1.12, scaleFactor * 1.05)),
        state: "standing",
        integrity: 1,
        flagAngle: 0,
        stateTimer: 0
      };
    } else {
      castle.x = castleX;
      castle.y = castleY;
      castle.scale = Math.max(0.84, Math.min(1.12, scaleFactor * 1.05));
    }

    // 7. Sunlit coastal motes
    sprayMotes = [];
    const moteCount = Math.min(26, Math.max(14, Math.floor(sw / 54)));
    for (let i = 0; i < moteCount; i++) {
      sprayMotes.push({
        x: Math.random() * sw,
        y: Math.random() * sh,
        r: 1.0 + Math.random() * 1.9,
        vx: 7 + Math.random() * 12,
        vy: -2.5 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.14 + Math.random() * 0.24,
        warm: Math.random() > 0.45
      });
    }
  }

  function updateBoatKinematics(t) {
    for (const b of boats) {
      const baseX = sw * b.xFrac + parallaxX * 8;
      const heave = Math.sin(t * 1.35 + b.phase) * 3.4 + Math.cos(t * 0.72 + b.phase * 1.4) * 1.3;
      const driftX = Math.sin(t * 0.52 + b.phase) * 4.2;
      const tilt = Math.cos(t * 1.35 + b.phase) * 0.046 + Math.sin(t * 0.8 + b.phase) * 0.016;
      b.wx = baseX + driftX;
      b.wy = b.y + heave;
      b.tilt = tilt;

      const cosT = Math.cos(tilt);
      const sinT = Math.sin(tilt);
      const px = b.perchOffset.x * b.scale;
      const py = b.perchOffset.y * b.scale;
      b.perchX = b.wx + px * cosT - py * sinT;
      b.perchY = b.wy + px * sinT + py * cosT;
    }
  }

  function getPalmCrownPos(tree, t) {
    const breeze = Math.sin(t * 1.1 + tree.swayPhase) * tree.swayAmp
      + Math.sin(t * 2.3 + tree.swayPhase * 1.6) * (tree.swayAmp * 0.26);
    const shakeAmt = palmShakeTimers[tree.id] || 0;
    const shake = shakeAmt > 0 ? Math.sin(t * 32) * shakeAmt * 7.0 : 0;
    return {
      x: tree.crownX + breeze + shake,
      y: tree.crownY + Math.abs(breeze) * 0.14
    };
  }

  function getPalmTrunkPoint(tree, u, t) {
    const crown = getPalmCrownPos(tree, t);
    const inv = 1 - u;
    const x = inv * inv * tree.baseX + 2 * inv * u * tree.ctrlX + u * u * crown.x;
    const y = inv * inv * tree.baseY + 2 * inv * u * tree.ctrlY + u * u * crown.y;
    const tx = 2 * inv * (tree.ctrlX - tree.baseX) + 2 * u * (crown.x - tree.ctrlX);
    const ty = 2 * inv * (tree.ctrlY - tree.baseY) + 2 * u * (crown.y - tree.ctrlY);
    const ang = Math.atan2(ty, tx);
    return { x, y, ang };
  }

  function spawnRipple(x, y, maxR = 26, color = "rgba(255, 255, 255, 0.58)") {
    if (waterRipples.length > 28) waterRipples.shift();
    waterRipples.push({ x, y, r: 3, maxR, life: 1.0, color });
  }

  function spawnWaterSplash(x, y, count = 10) {
    spawnRipple(x, y, 30, "rgba(255, 255, 255, 0.85)");
    spawnRipple(x, y, 18, "rgba(186, 230, 253, 0.80)");
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.18 + Math.random() * 0.64);
      const spd = 38 + Math.random() * 68;
      waterSplashes.push({
        x: x + (Math.random() - 0.5) * 6,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 16,
        r: 1.6 + Math.random() * 2.2,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8
      });
    }
  }

  function spawnSandPuff(x, y, count = 11, spread = 1.0) {
    for (let i = 0; i < count; i++) {
      const ang = -Math.PI * (0.10 + Math.random() * 0.80);
      const spd = (24 + Math.random() * 64) * spread;
      sandPuffs.push({
        x: x + (Math.random() - 0.5) * 14 * spread,
        y: y + (Math.random() - 0.5) * 5,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 12,
        r: 1.4 + Math.random() * 2.6,
        life: 0.55 + Math.random() * 0.50,
        maxLife: 1.05,
        color: Math.random() > 0.35 ? "#f5d79b" : "#cfa05c"
      });
    }
  }

  function triggerCoconutDrop(forceTree = null, forceImmediate = false) {
    const coconutTrees = palmTrees.filter((t) => t.isCoconutTree && t.coconuts?.length);
    if (!coconutTrees.length) return;
    const tree = forceTree || coconutTrees[Math.floor(Math.random() * coconutTrees.length)];
    const ready = tree.coconuts.filter((c) => c.ripe && c.wiggle <= 0 && c.regrow <= 0);
    if (!ready.length) return;
    const chosen = ready[Math.floor(Math.random() * ready.length)];
    chosen.wiggle = forceImmediate ? 0.25 : 1.1;
    if (forceImmediate) palmShakeTimers[tree.id] = 0.6;
  }

  function pickBeachTreasureForMonkey(fromX) {
    const avail = beachTreasures.filter((t) => !t.collected);
    if (!avail.length) return null;
    // Prefer a treasure across the beach so the monkey takes a fun stroll along the sand!
    const sorted = [...avail].sort((a, b) => {
      const da = Math.abs(a.x - fromX);
      const db = Math.abs(b.x - fromX);
      const prefA = da > sw * 0.16 && da < sw * 0.68 ? 0 : 1;
      const prefB = db > sw * 0.16 && db < sw * 0.68 ? 0 : 1;
      return prefA - prefB || da - db;
    });
    return sorted[0];
  }

  function spawnMonkey(forcedTree = null) {
    if (monkey) return;
    const coconutTrees = palmTrees.filter((t) => t.isCoconutTree);
    if (!coconutTrees.length) return;
    const tree = forcedTree || coconutTrees[Math.floor(Math.random() * coconutTrees.length)];
    const startFromEdge = !forcedTree && Math.random() < 0.45;
    const startX = startFromEdge ? (tree.side === "left" ? -18 : sw + 18) : tree.baseX;
    const startY = Math.min(sh - 14, getShoreBaseY(Math.max(20, Math.min(sw - 20, tree.baseX))) + Math.max(46, sh * 0.13));
    monkey = {
      treeId: tree.id,
      state: startFromEdge ? "entering_beach" : "climbing",
      u: 0.04, // position along palm trunk Bezier (0 = base, 0.94 = crown)
      x: startX,
      y: startY,
      targetX: tree.baseX,
      targetY: tree.baseY,
      timer: 0,
      climbPhase: 0,
      walkPhase: 0,
      stepDustTimer: 0.2,
      holdingCoconut: false,
      carryingTreasure: null, // { kind: "sand_dollar" | "bottle" }
      targetTreasureId: -1,
      windup: 0,
      facing: tree.side === "left" ? 1 : -1,
      scale: Math.max(0.84, Math.min(1.06, sw / 1160)),
      targetGullId: -1,
      tripsDone: 0
    };
  }

  function launchSafeMonkeyCoconut(tree, m) {
    const crown = getPalmCrownPos(tree, simTime);
    const startX = crown.x + m.facing * 12;
    const startY = crown.y - 4;

    // Pick a seagull to playfully toss toward — ALWAYS missing safely underneath/past it
    // and splashing harmlessly into the turquoise ocean water (NEVER hits or hurts any seagull!)
    let targetGull = seagulls.find((g) => g.state === "perched" || g.state === "soaring") || seagulls[0];
    if (seagulls.length > 1) {
      // Prefer a seagull on the opposite half so the parabolic toss looks awesome across the bay
      const sorted = [...seagulls].sort((a, b) => Math.abs(b.x - startX) - Math.abs(a.x - startX));
      targetGull = sorted[0];
    }

    const horizonY = getHorizonY();
    const shoreY = getShoreBaseY(sw * 0.5);
    // Splash landing target is guaranteed to be open turquoise ocean water (between horizon + 45 and shore - 18)
    let splashX = targetGull
      ? Math.max(sw * 0.18, Math.min(sw * 0.82, targetGull.x + (startX < targetGull.x ? -34 : 34)))
      : sw * 0.5;
    let splashY = targetGull
      ? Math.max(horizonY + 55, Math.min(shoreY - 18, targetGull.y + 62))
      : horizonY + (shoreY - horizonY) * 0.55;

    // Flight duration for a smooth, readable comic lob
    const flightTime = 1.05 + Math.min(0.45, Math.abs(splashX - startX) / 900);
    const gravity = 460;
    const vx = (splashX - startX) / flightTime;
    const vy = (splashY - startY - 0.5 * gravity * flightTime * flightTime) / flightTime;

    // Give the targeted seagull a cute playful little upward hop/flutter so it stays miles clear!
    if (targetGull) {
      targetGull.dodgeLift = 1.0;
    }

    thrownCoconuts.push({
      x: startX,
      y: startY,
      vx,
      vy,
      gravity,
      rot: 0,
      vrot: m.facing * 9.5,
      r: 5.8,
      splashY,
      targetGullId: targetGull ? targetGull.id : -1,
      t: 0,
      maxT: flightTime + 0.15
    });

    // Shake the palm tree slightly from the toss
    palmShakeTimers[tree.id] = 0.45;
  }

  function spawnSeal(customX = null, customY = null) {
    const horizonY = getHorizonY();
    const minY = horizonY + Math.max(42, (sh * 0.70 - horizonY) * 0.42);
    const maxY = Math.min(sh * 0.68, horizonY + (sh * 0.70 - horizonY) * 0.78);
    const lanes = [0.36, 0.45, 0.62, 0.18];
    const laneX = sw * lanes[Math.floor(Math.random() * lanes.length)] + (Math.random() - 0.5) * 38;
    const sx = customX !== null ? customX : Math.max(96, Math.min(sw - 96, laneX));
    const sy = customY !== null ? customY : minY + Math.random() * Math.max(20, maxY - minY);

    seal = {
      x: sx,
      y: sy,
      state: "surfacing",
      progress: 0,
      timer: 0,
      dwellDuration: 4.2 + Math.random() * 3.2,
      lookDir: Math.random() > 0.5 ? 1 : -1,
      lookPhase: Math.random() * Math.PI * 2,
      blinkTimer: 1.4 + Math.random() * 1.8,
      blinking: 0,
      scale: 0.85 + Math.random() * 0.20
    };
    spawnRipple(sx, sy + 2, 32, "rgba(224, 249, 255, 0.68)");
    spawnRipple(sx, sy + 2, 18, "rgba(255, 255, 255, 0.75)");
  }

  function knockOverSandcastle(impactDir = 1) {
    if (!castle || castle.state !== "standing") return;
    castle.state = "crumbling";
    castle.stateTimer = 0;
    castle.knockDir = impactDir;
    spawnSandPuff(castle.x, castle.y - 12 * castle.scale, 22, 1.35);
    spawnSandPuff(castle.x - 10, castle.y - 6 * castle.scale, 10, 0.9);
    spawnSandPuff(castle.x + 10, castle.y - 6 * castle.scale, 10, 0.9);
  }

  function spawnBeachCritter(forcedKind = null) {
    if (!castle || activeCritter) return;
    const kind = forcedKind || nextCritterKind;
    nextCritterKind = kind === "crab" ? "turtle" : "crab";

    if (kind === "crab") {
      const fromLeft = Math.random() > 0.45;
      const startX = fromLeft ? Math.max(40, castle.x - Math.min(280, sw * 0.34)) : Math.min(sw - 40, castle.x + Math.min(240, sw * 0.28));
      const endX = fromLeft ? Math.min(sw - 30, castle.x + Math.min(230, sw * 0.26)) : Math.max(30, castle.x - Math.min(260, sw * 0.32));
      activeCritter = {
        kind: "crab",
        x: startX,
        y: castle.y + 4,
        dir: fromLeft ? 1 : -1,
        targetX: endX,
        speed: 44 + Math.random() * 14,
        legPhase: 0,
        snipTimer: 0,
        hitCastle: false,
        pauseTimer: 0,
        alpha: 0,
        leaving: false,
        scale: castle.scale
      };
    } else {
      // Baby sea turtle: waddles up sand through sandcastle -> splashes into shallows ->
      // swims briefly into shallow water -> dives DOWN beneath the surface and disappears!
      const startX = castle.x + (Math.random() - 0.5) * 22;
      const startY = Math.min(sh + 8, castle.y + Math.max(34, sh * 0.075));
      const shoreY = getShoreBaseY(castle.x);
      const safeDiveY = Math.max(getHorizonY() + 72, shoreY - 22);
      activeCritter = {
        kind: "turtle",
        state: "waddling", // waddling -> swimming -> diving
        x: startX,
        y: startY,
        targetX: castle.x + (Math.random() - 0.5) * 14,
        shoreY: shoreY + 3,
        diveY: safeDiveY,
        diveProgress: 0,
        speed: 24 + Math.random() * 6,
        flipperPhase: 0,
        trackTimer: 0,
        hitCastle: false,
        alpha: 0,
        scale: castle.scale
      };
    }
  }

  function updateSimulation(dt) {
    simTime += dt;
    parallaxX += (targetParallaxX - parallaxX) * Math.min(1, dt * 3.0);
    for (const k of Object.keys(palmShakeTimers)) {
      palmShakeTimers[k] = Math.max(0, palmShakeTimers[k] - dt);
    }

    // Gentle wave surge rhythm
    const waveCycle = (Math.sin(simTime * 0.82) + 1) * 0.5;
    if (waveCycle > 0.86) {
      shoreWetness = Math.min(1, shoreWetness + dt * 0.9);
    } else {
      shoreWetness = Math.max(0.28, shoreWetness - dt * 0.08);
    }

    // Clouds drift
    for (const c of clouds) {
      c.x += c.speed * dt;
      if (c.x > sw + 160) {
        c.x = -160;
        c.y = 26 + Math.random() * Math.max(46, getHorizonY() * 0.54);
      }
    }

    // Boats bobbing
    updateBoatKinematics(simTime);

    const solar = getSolarState();
    const isNightRest = solar.animalsRest;
    // Smoothly fade daytime gulls in/out at dawn & dusk
    const targetWildlifeAlpha = isNightRest ? 0 : 1;
    wildlifeAlpha += (targetWildlifeAlpha - wildlifeAlpha) * Math.min(1, dt * 1.4);

    // Periodically refresh top bar solar phase & opted-in regional weather
    if (Math.floor(simTime) !== Math.floor(simTime - dt)) {
      syncTopBarReadout(true);
      if (weatherRegion) refreshWeather();
    }

    // Distant horizon gulls (only active during daylight)
    for (const dg of distantGulls) {
      dg.x += dg.speed * dg.dir * dt;
      dg.wingPhase += dt * 4.2;
      if (dg.dir > 0 && dg.x > sw + 40) dg.x = -40;
      if (dg.dir < 0 && dg.x < -40) dg.x = sw + 40;
    }

    // Seagulls soaring & landing on boat tops (depart cleanly at nightfall)
    for (const g of seagulls) {
      g.stateTimer -= dt;
      if (g.dodgeLift > 0) {
        g.dodgeLift = Math.max(0, g.dodgeLift - dt * 1.4);
      }

      if (isNightRest && (g.state === "perched" || g.state === "approaching")) {
        const b = boats[g.targetBoatIdx];
        if (b && b.occupantId === g.id) b.occupantId = null;
        g.targetBoatIdx = -1;
        g.state = "takeoff";
        g.stateTimer = 1.4;
        g.vx = (g.x < sw * 0.5 ? -1 : 1) * 58;
        g.vy = -44;
        g.facing = g.vx >= 0 ? 1 : -1;
      }

      if (g.state === "soaring") {
        g.wingPhase += dt * (g.gliding ? 1.2 : 6.4);
        if (Math.random() < dt * 0.45) g.gliding = !g.gliding;
        g.x += g.vx * dt;
        g.y += Math.sin(simTime * 1.4 + g.id * 1.7) * 11 * dt;

        if (g.x < 36 && g.vx < 0) {
          g.vx = Math.abs(g.vx);
          g.facing = 1;
        } else if (g.x > sw - 36 && g.vx > 0) {
          g.vx = -Math.abs(g.vx);
          g.facing = -1;
        }
        const minSkyY = 26;
        const maxSkyY = Math.max(82, getHorizonY() * 0.90);
        if (g.y < minSkyY) g.y += 18 * dt;
        if (g.y > maxSkyY) g.y -= 18 * dt;

        if (!isNightRest && g.stateTimer <= 0) {
          const openIndices = boats
            .map((b, idx) => (b.occupantId === null ? idx : -1))
            .filter((idx) => idx >= 0);
          if (openIndices.length > 0) {
            const pick = openIndices[Math.floor(Math.random() * openIndices.length)];
            boats[pick].occupantId = g.id;
            g.targetBoatIdx = pick;
            g.state = "approaching";
            g.gliding = false;
            g.stateTimer = 10;
          } else {
            g.stateTimer = 3.0 + Math.random() * 3.0;
          }
        }
      } else if (g.state === "approaching") {
        const b = boats[g.targetBoatIdx];
        if (!b) {
          g.state = "soaring";
          g.stateTimer = 4;
          continue;
        }
        const dx = b.perchX - g.x;
        const dy = (b.perchY - 3) - g.y;
        const dist = Math.hypot(dx, dy);
        g.facing = dx >= 0 ? 1 : -1;

        const flaring = dist < 42;
        g.wingPhase += dt * (flaring ? 13.5 : 7.8);
        const speed = flaring ? Math.max(24, dist * 1.7) : Math.min(96, 46 + dist * 0.45);
        if (dist > 3.2) {
          g.x += (dx / dist) * speed * dt;
          g.y += (dy / dist) * speed * dt;
        } else {
          g.x = b.perchX;
          g.y = b.perchY;
          g.state = "perched";
          g.stateTimer = 6.5 + Math.random() * 8.0;
          g.headTurn = 0;
        }
      } else if (g.state === "perched") {
        const b = boats[g.targetBoatIdx];
        if (!b) {
          g.state = "soaring";
          continue;
        }
        const hopOffset = g.dodgeLift > 0 ? Math.sin(g.dodgeLift * Math.PI) * 14 : 0;
        g.x = b.perchX;
        g.y = b.perchY - hopOffset;
        if (Math.random() < dt * 0.55) g.facing = Math.random() > 0.5 ? 1 : -1;
        g.headTurn = Math.sin(simTime * 1.1 + g.id * 2.1) * 0.35;

        if (g.stateTimer <= 0) {
          b.occupantId = null;
          g.targetBoatIdx = -1;
          g.state = "takeoff";
          g.stateTimer = 1.6;
          g.vx = (Math.random() > 0.5 ? 1 : -1) * (40 + Math.random() * 22);
          g.vy = -42 - Math.random() * 14;
          g.facing = g.vx >= 0 ? 1 : -1;
        }
      } else if (g.state === "takeoff") {
        g.wingPhase += dt * 11.5;
        g.x += g.vx * dt;
        g.y += g.vy * dt;
        g.vy += 18 * dt;
        if (g.stateTimer <= 0 || g.y < getHorizonY() * 0.58) {
          g.state = "soaring";
          g.vy = 0;
          g.stateTimer = 4.5 + Math.random() * 6.5;
        }
      }
    }

    // Playful Harbor Seal popping up periodically (rests during night)
    if (!seal) {
      if (!isNightRest && simTime >= nextSealAt) spawnSeal();
    } else {
      seal.timer += dt;
      if (isNightRest && seal.state !== "diving") {
        seal.state = "diving";
        spawnRipple(seal.x, seal.y + 2, 24, "rgba(224, 242, 254, 0.55)");
      }
      if (seal.state === "surfacing") {
        seal.progress = Math.min(1, seal.progress + dt * 1.45);
        if (seal.progress >= 1) {
          seal.state = "looking";
          seal.timer = 0;
        }
      } else if (seal.state === "looking") {
        seal.blinkTimer -= dt;
        if (seal.blinkTimer <= 0) {
          seal.blinking = 0.16;
          seal.blinkTimer = 1.8 + Math.random() * 2.2;
        }
        if (seal.blinking > 0) seal.blinking = Math.max(0, seal.blinking - dt);
        if (Math.random() < dt * 0.4) {
          spawnRipple(seal.x, seal.y + 3, 20, "rgba(224, 249, 255, 0.42)");
        }
        if (seal.timer >= seal.dwellDuration) {
          seal.state = "diving";
          spawnRipple(seal.x, seal.y + 2, 28, "rgba(255, 255, 255, 0.65)");
        }
      } else if (seal.state === "diving") {
        seal.progress = Math.max(0, seal.progress - dt * 1.55);
        if (seal.progress <= 0) {
          seal = null;
          nextSealAt = simTime + 11 + Math.random() * 11;
        }
      }
    }

    // Expanding water ripples & splash droplets
    for (let i = waterRipples.length - 1; i >= 0; i--) {
      const rp = waterRipples[i];
      rp.life -= dt * 0.62;
      rp.r += (rp.maxR - rp.r) * Math.min(1, dt * 2.6);
      if (rp.life <= 0) waterRipples.splice(i, 1);
    }
    for (let i = waterSplashes.length - 1; i >= 0; i--) {
      const sp = waterSplashes[i];
      sp.vy += 260 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.life -= dt;
      if (sp.life <= 0) waterSplashes.splice(i, 1);
    }

    // Both Coconut Palm Trees periodic drop + regrow
    if (simTime >= nextCoconutDropAt) {
      triggerCoconutDrop(null, false);
      nextCoconutDropAt = simTime + 12 + Math.random() * 11;
    }
    for (const tree of palmTrees) {
      if (!tree.isCoconutTree || !tree.coconuts) continue;
      const crown = getPalmCrownPos(tree, simTime);
      for (const hc of tree.coconuts) {
        if (hc.regrow > 0) {
          hc.regrow = Math.max(0, hc.regrow - dt);
          if (hc.regrow === 0) hc.ripe = true;
        } else if (hc.wiggle > 0) {
          hc.wiggle -= dt;
          if (hc.wiggle <= 0) {
            hc.ripe = false;
            hc.regrow = 18 + Math.random() * 10;
            const landX = crown.x + hc.ox;
            const landingY = Math.min(sh - 16, Math.max(sh * 0.84, getShoreBaseY(landX) + 20));
            const driftDir = tree.side === "left" ? 1 : -1;
            fallingCoconuts.push({
              x: landX,
              y: crown.y + hc.oy,
              vx: driftDir * (14 + Math.random() * 26),
              vy: 20,
              rot: Math.random() * Math.PI * 2,
              vrot: driftDir * (3.4 + Math.random() * 2.8),
              r: hc.r,
              groundY: landingY,
              bounces: 0,
              settledTime: 0,
              alpha: 1
            });
          }
        }
      }
    }

    // Persistent Distant Horizon Steamship cruising smoothly east <-> west along the horizon line
    if (horizonShip) {
      if (horizonShip.pauseTimer > 0) {
        horizonShip.pauseTimer -= dt;
      } else {
        horizonShip.xFrac += horizonShip.dir * horizonShip.speedFrac * dt;
        if (horizonShip.xFrac > 1.09) {
          horizonShip.xFrac = 1.09;
          horizonShip.dir = -1;
          horizonShip.pauseTimer = 3.5 + Math.random() * 3.0;
        } else if (horizonShip.xFrac < -0.09) {
          horizonShip.xFrac = -0.09;
          horizonShip.dir = 1;
          horizonShip.pauseTimer = 3.5 + Math.random() * 3.0;
        }
      }
      horizonShip.smokeTimer -= dt;
      const shipX = horizonShip.xFrac * sw + parallaxX * 2.5;
      const shipVisible = shipX > -45 && shipX < sw + 45;
      if (shipVisible && horizonShip.smokeTimer <= 0) {
        horizonShip.smokeTimer = 0.42 + Math.random() * 0.24;
        if (shipSmokePuffs.length > 28) shipSmokePuffs.shift();
        const horizonY = getHorizonY();
        const sScale = Math.max(0.76, Math.min(1.08, sw / 1220));
        const bob = Math.sin(simTime * 1.05 + horizonShip.bobPhase) * 0.9;
        shipSmokePuffs.push({
          x: shipX - horizonShip.dir * 3.2 * sScale,
          y: horizonY + 1.5 + bob - 15.5 * sScale,
          vx: -horizonShip.dir * (6.5 + Math.random() * 4.5) + 4.2,
          vy: -(4.2 + Math.random() * 2.4),
          r: (2.1 + Math.random() * 1.1) * sScale,
          maxR: (7.8 + Math.random() * 4.2) * sScale,
          age: 0,
          maxAge: 5.8 + Math.random() * 2.6,
          alpha: 0.44 + Math.random() * 0.14
        });
      }
    }
    for (let i = shipSmokePuffs.length - 1; i >= 0; i--) {
      const sp = shipSmokePuffs[i];
      sp.age += dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.996;
      sp.vy *= 0.994;
      if (sp.age >= sp.maxAge) shipSmokePuffs.splice(i, 1);
    }

    // Gently replenish collected beach treasures (sand dollars & messages in a bottle) with the tide
    for (const tr of beachTreasures) {
      if (tr.collected) {
        tr.respawnTimer -= dt;
        if (tr.respawnTimer <= 0) {
          tr.collected = false;
          tr.rot = tr.kind === "bottle" ? (Math.random() > 0.5 ? -0.32 : 0.28) : Math.random() * 1.4;
        }
      }
    }

    // Playful Island Monkey state machine:
    // Climbs palm -> picks/tosses coconut -> climbs down -> walks across the sand ->
    // picks up a sand dollar or message in a bottle -> admires it -> carries it to another palm or
    // strolls naturally off into the coastal foliage (NEVER pops out of existence on open sand!)
    if (!monkey) {
      if (!isNightRest && simTime >= nextMonkeyAt) {
        spawnMonkey();
      }
    } else {
      const mTree = palmTrees.find((t) => t.id === monkey.treeId) || palmTrees.find((t) => t.isCoconutTree);
      if (!mTree) {
        monkey = null;
      } else {
        const onTrunk =
          monkey.state === "climbing" ||
          monkey.state === "picking" ||
          monkey.state === "winding" ||
          monkey.state === "cheering" ||
          monkey.state === "descending";

        if (isNightRest) {
          if (onTrunk && monkey.state !== "descending") {
            monkey.holdingCoconut = false;
            monkey.state = "descending";
            monkey.timer = 0;
          } else if (!onTrunk && monkey.state !== "exiting_beach") {
            monkey.state = "exiting_beach";
            monkey.timer = 0;
            const exitLeft = monkey.x < sw * 0.5;
            monkey.targetX = exitLeft ? -34 : sw + 34;
            monkey.targetY = Math.min(sh - 14, getShoreBaseY(exitLeft ? 20 : sw - 20) + Math.max(44, sh * 0.12));
          }
        }

        monkey.timer += dt;
        const moveMonkeyOnSand = (tx, ty, speed) => {
          const dx = tx - monkey.x;
          const dy = ty - monkey.y;
          const dist = Math.hypot(dx, dy);
          if (Math.abs(dx) > 1.5) monkey.facing = dx >= 0 ? 1 : -1;
          monkey.walkPhase += dt * (speed * 0.21);
          monkey.stepDustTimer -= dt;
          if (monkey.stepDustTimer <= 0 && dist > 14 && monkey.x > 8 && monkey.x < sw - 8) {
            monkey.stepDustTimer = 0.34 + Math.random() * 0.16;
            spawnSandPuff(monkey.x, monkey.y + 8 * monkey.scale, 2, 0.36);
          }
          if (dist <= speed * dt + 2.5) {
            monkey.x = tx;
            monkey.y = ty;
            return true;
          }
          monkey.x += (dx / dist) * speed * dt;
          monkey.y += (dy / dist) * speed * dt;
          // Keep monkey cleanly on the golden sand below the lapping surf line
          const minSandY = getShoreBaseY(Math.max(10, Math.min(sw - 10, monkey.x))) + 18;
          if (monkey.y < minSandY) monkey.y = minSandY;
          if (monkey.y > sh - 12) monkey.y = sh - 12;
          return false;
        };

        if (monkey.state === "entering_beach") {
          const arrived = moveMonkeyOnSand(mTree.baseX, mTree.baseY, 54);
          if (arrived) {
            monkey.u = 0.04;
            monkey.facing = mTree.side === "left" ? 1 : -1;
            monkey.state = "climbing";
            monkey.timer = 0;
          }
        } else if (monkey.state === "climbing") {
          monkey.climbPhase += dt * 13;
          monkey.u = Math.min(0.92, monkey.u + dt * 0.38);
          if (monkey.u >= 0.92) {
            monkey.state = "picking";
            monkey.timer = 0;
            palmShakeTimers[mTree.id] = 0.4;
          }
        } else if (monkey.state === "picking") {
          monkey.climbPhase += dt * 5;
          if (monkey.timer >= 0.75) {
            monkey.holdingCoconut = true;
            monkey.state = "winding";
            monkey.timer = 0;
            monkey.windup = 0;
          }
        } else if (monkey.state === "winding") {
          monkey.windup = Math.min(1, monkey.timer / 0.55);
          if (monkey.timer >= 0.58) {
            monkey.holdingCoconut = false;
            launchSafeMonkeyCoconut(mTree, monkey);
            monkey.state = "cheering";
            monkey.timer = 0;
          }
        } else if (monkey.state === "cheering") {
          monkey.climbPhase += dt * 10;
          if (monkey.timer >= 1.45) {
            monkey.state = "descending";
            monkey.timer = 0;
          }
        } else if (monkey.state === "descending") {
          monkey.climbPhase += dt * 14;
          monkey.u = Math.max(0.03, monkey.u - dt * 0.48);
          if (monkey.u <= 0.03) {
            const basePt = getPalmTrunkPoint(mTree, 0.03, simTime);
            monkey.x = basePt.x;
            monkey.y = Math.min(sh - 14, basePt.y + 4);
            monkey.timer = 0;
            if (isNightRest) {
              monkey.state = "exiting_beach";
              const exitLeft = mTree.side === "left";
              monkey.targetX = exitLeft ? -34 : sw + 34;
              monkey.targetY = monkey.y;
            } else {
              const treasure = pickBeachTreasureForMonkey(monkey.x);
              if (treasure) {
                monkey.targetTreasureId = treasure.id;
                monkey.targetX = treasure.x;
                monkey.targetY = treasure.y;
                monkey.state = "beach_walk";
              } else {
                const otherTree = palmTrees.find((t) => t.isCoconutTree && t.id !== mTree.id);
                if (otherTree) {
                  monkey.treeId = otherTree.id;
                  monkey.targetX = otherTree.baseX;
                  monkey.targetY = otherTree.baseY;
                  monkey.state = "beach_carry";
                } else {
                  monkey.state = "exiting_beach";
                  monkey.targetX = mTree.side === "left" ? -34 : sw + 34;
                  monkey.targetY = monkey.y;
                }
              }
            }
          }
        } else if (monkey.state === "beach_walk") {
          const treasure = beachTreasures.find((t) => t.id === monkey.targetTreasureId && !t.collected);
          if (!treasure) {
            monkey.state = "exiting_beach";
            monkey.targetX = monkey.x < sw * 0.5 ? -34 : sw + 34;
            monkey.targetY = monkey.y;
          } else {
            const approachX = treasure.x + (monkey.x < treasure.x ? -10 : 10);
            const arrived = moveMonkeyOnSand(approachX, treasure.y, 56);
            if (arrived) {
              monkey.facing = treasure.x >= monkey.x ? 1 : -1;
              monkey.state = "beach_pickup";
              monkey.timer = 0;
            }
          }
        } else if (monkey.state === "beach_pickup") {
          if (monkey.timer >= 0.65) {
            const treasure = beachTreasures.find((t) => t.id === monkey.targetTreasureId);
            if (treasure && !treasure.collected) {
              treasure.collected = true;
              treasure.respawnTimer = 24 + Math.random() * 14;
              monkey.carryingTreasure = { kind: treasure.kind };
              spawnSandPuff(treasure.x, treasure.y + 3, 7, 0.55);
            }
            monkey.state = "beach_admire";
            monkey.timer = 0;
          }
        } else if (monkey.state === "beach_admire") {
          monkey.climbPhase += dt * 8.5;
          if (monkey.timer >= 1.55) {
            monkey.tripsDone = (monkey.tripsDone || 0) + 1;
            const otherTree = palmTrees.find((t) => t.isCoconutTree && t.id !== monkey.treeId);
            if (otherTree && monkey.tripsDone < 2) {
              monkey.treeId = otherTree.id;
              monkey.targetX = otherTree.baseX;
              monkey.targetY = otherTree.baseY;
              monkey.state = "beach_carry";
              monkey.timer = 0;
            } else {
              const exitLeft = monkey.x < sw * 0.5;
              monkey.targetX = exitLeft ? -34 : sw + 34;
              monkey.targetY = Math.min(sh - 14, getShoreBaseY(exitLeft ? 20 : sw - 20) + Math.max(46, sh * 0.12));
              monkey.state = "exiting_beach";
              monkey.timer = 0;
            }
          }
        } else if (monkey.state === "beach_carry") {
          const destTree = palmTrees.find((t) => t.id === monkey.treeId) || mTree;
          const arrived = moveMonkeyOnSand(destTree.baseX, destTree.baseY, 58);
          if (arrived) {
            // Tucks the beach treasure safely at the base of the palm before climbing back up!
            monkey.carryingTreasure = null;
            monkey.u = 0.04;
            monkey.facing = destTree.side === "left" ? 1 : -1;
            monkey.state = "climbing";
            monkey.timer = 0;
          }
        } else if (monkey.state === "exiting_beach") {
          const arrived = moveMonkeyOnSand(monkey.targetX, monkey.targetY, 52);
          if (arrived || monkey.x < -28 || monkey.x > sw + 28) {
            monkey = null;
            nextMonkeyAt = simTime + 11 + Math.random() * 9;
          }
        }
      }
    }

    // Monkey's playful thrown coconuts (ALWAYS miss gulls safely and splash into the ocean!)
    for (let i = thrownCoconuts.length - 1; i >= 0; i--) {
      const tc = thrownCoconuts[i];
      tc.t += dt;
      tc.vy += tc.gravity * dt;
      tc.x += tc.vx * dt;
      tc.y += tc.vy * dt;
      tc.rot += tc.vrot * dt;

      // Safety guard: if any seagull happens to fly close to the coconut's arc, nudge the gull
      // playfully upward out of the way so no bird is EVER touched!
      for (const g of seagulls) {
        if (Math.hypot(tc.x - g.x, tc.y - g.y) < 34) {
          g.dodgeLift = 1.0;
          if (g.state === "soaring") g.y = Math.max(24, g.y - 24 * dt * 6);
        }
      }

      if (tc.y >= tc.splashY && tc.vy > 0) {
        spawnWaterSplash(tc.x, tc.splashY, 12);
        // After splashing in the bay, coconut bobs back up and floats on the swells (or slowly sinks)
        spawnWaterCoconut(tc.x, tc.splashY, tc.vx, tc.r, Math.random() < 0.38);
        thrownCoconuts.splice(i, 1);
      } else if (tc.t > tc.maxT || tc.x < -30 || tc.x > sw + 30 || tc.y > sh + 20) {
        thrownCoconuts.splice(i, 1);
      }
    }

    // Floating & sinking coconuts in the ocean/surf with buoyancy, wave bobbing, and current drift
    for (let i = floatingCoconuts.length - 1; i >= 0; i--) {
      const fc = floatingCoconuts[i];
      fc.age += dt;
      fc.x += fc.vx * dt;
      // Gentle water drag slowing horizontal drift to a steady coastal current
      const targetCurrent = fc.vx >= 0 ? 4.2 : -4.2;
      fc.vx += (targetCurrent - fc.vx) * Math.min(1, dt * 0.8);

      // Keep floating coconuts gently within the water zone (never climbing past horizon onto sky)
      const horizonLimit = getHorizonY() + 36;
      const shoreLimit = getLiveSurfEdgeY(fc.x, simTime) - 4;
      if (fc.surfaceY < horizonLimit) fc.surfaceY = horizonLimit;
      if (fc.surfaceY > shoreLimit) {
        // Gentle undertow pulls shoreline coconuts slightly back toward open shallow water
        fc.surfaceY += (shoreLimit - fc.surfaceY) * Math.min(1, dt * 3.5);
      }

      if (!fc.sinking) {
        // Spring-damper buoyancy: plunges briefly on impact, pops back up, and bobs with the ocean swell
        const waveBob = Math.sin(simTime * 2.4 + fc.bobPhase) * 2.1 + Math.cos(simTime * 1.15 + fc.x * 0.02) * 0.9;
        const targetDepth = 0.8 + waveBob * 0.45;
        const springAcc = (targetDepth - fc.depth) * 18 - fc.vDepth * 3.4;
        fc.vDepth += springAcc * dt;
        fc.depth += fc.vDepth * dt;
        fc.rot += (Math.cos(simTime * 2.4 + fc.bobPhase) * 0.6 + fc.vx * 0.04) * dt;

        fc.rippleTimer -= dt;
        if (fc.rippleTimer <= 0) {
          fc.rippleTimer = 0.95 + Math.random() * 0.85;
          spawnRipple(fc.x, fc.surfaceY + 1.5, 16, "rgba(224, 249, 255, 0.42)");
        }

        if (fc.age >= fc.floatDuration) {
          if (fc.willSink) {
            fc.sinking = true;
            spawnRipple(fc.x, fc.surfaceY + 1, 18, "rgba(255, 255, 255, 0.56)");
          } else {
            // Drifts peacefully away and fades into the distance or slowly submerges
            fc.alpha = Math.max(0, fc.alpha - dt * 0.42);
            fc.depth += dt * 1.4;
            if (fc.alpha <= 0) {
              floatingCoconuts.splice(i, 1);
              continue;
            }
          }
        }
      } else {
        // Sinking beneath the waves cleanly (submerges downward past the waterline and vanishes)
        fc.sinkProgress = Math.min(1, fc.sinkProgress + dt * 0.68);
        fc.depth += dt * 9.5;
        fc.vx *= Math.max(0, 1 - dt * 1.8);
        fc.rot += dt * 0.7;
        fc.alpha = Math.max(0, 1 - fc.sinkProgress);
        if (fc.sinkProgress >= 1) {
          floatingCoconuts.splice(i, 1);
          continue;
        }
      }

      if (fc.x < -24 || fc.x > sw + 24) {
        floatingCoconuts.splice(i, 1);
      }
    }

    // Falling & bouncing coconuts on the beach sand (transitions to floating/sinking if water reaches them!)
    for (let i = fallingCoconuts.length - 1; i >= 0; i--) {
      const c = fallingCoconuts[i];
      const liveSurfY = getLiveSurfEdgeY(c.x, simTime);

      if (c.bounces < 3) {
        c.vy += 660 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vrot * dt;

        // If it drops straight into the incoming surf before hitting dry sand, splash & float/sink!
        if (c.y >= Math.min(c.groundY, liveSurfY) && c.y <= liveSurfY + 4 && c.vy > 0 && c.groundY <= liveSurfY + 6) {
          spawnWaterSplash(c.x, c.y, 10);
          spawnWaterCoconut(c.x, c.y, c.vx, c.r, Math.random() < 0.35);
          fallingCoconuts.splice(i, 1);
          continue;
        }

        if (c.y >= c.groundY) {
          c.y = c.groundY;
          if (c.y <= liveSurfY + 3) {
            spawnWaterSplash(c.x, c.y, 10);
            spawnWaterCoconut(c.x, c.y, c.vx, c.r, Math.random() < 0.35);
            fallingCoconuts.splice(i, 1);
            continue;
          }
          spawnSandPuff(c.x, c.y + c.r * 0.6, c.bounces === 0 ? 12 : 5, 0.85);
          c.bounces += 1;
          c.vy = -Math.abs(c.vy) * (c.bounces === 1 ? 0.34 : 0.18);
          c.vx *= 0.66;
          c.vrot *= 0.55;
          if (Math.abs(c.vy) < 28) {
            c.bounces = 3;
            c.vy = 0;
          }
        }
      } else {
        // If a lapping wave washes up and reaches a resting shoreline coconut, float it out to sea!
        if (c.y <= liveSurfY + 4) {
          spawnRipple(c.x, c.y, 18, "rgba(255, 255, 255, 0.65)");
          spawnWaterCoconut(c.x, Math.min(c.y, liveSurfY - 2), c.vx, c.r, Math.random() < 0.35);
          fallingCoconuts.splice(i, 1);
          continue;
        }
        c.vx *= Math.max(0, 1 - dt * 2.4);
        c.x += c.vx * dt;
        c.rot += (c.vx / Math.max(5, c.r)) * dt;
        c.settledTime += dt;
        if (c.settledTime > 9.0) {
          c.alpha = Math.max(0, 1 - (c.settledTime - 9.0) / 2.5);
        }
        if (c.alpha <= 0) fallingCoconuts.splice(i, 1);
      }
    }

    // Sandcastle state machine
    if (castle) {
      castle.stateTimer += dt;
      if (castle.state === "crumbling") {
        castle.integrity = Math.max(0, castle.integrity - dt * 2.3);
        castle.flagAngle += dt * 4.2 * (castle.knockDir || 1);
        if (castle.integrity <= 0) {
          castle.state = "rubble";
          castle.stateTimer = 0;
        }
      } else if (castle.state === "rubble") {
        if (castle.stateTimer >= 8.5 && !activeCritter) {
          castle.state = "rebuilding";
          castle.stateTimer = 0;
          spawnSandPuff(castle.x, castle.y - 4, 10, 0.7);
        }
      } else if (castle.state === "rebuilding") {
        castle.integrity = Math.min(1, castle.integrity + dt * 0.95);
        castle.flagAngle *= Math.max(0, 1 - dt * 4.0);
        if (Math.random() < dt * 7) {
          spawnSandPuff(castle.x + (Math.random() - 0.5) * 26, castle.y - castle.integrity * 20, 2, 0.4);
        }
        if (castle.integrity >= 1) {
          castle.integrity = 1;
          castle.flagAngle = 0;
          castle.state = "standing";
          castle.stateTimer = 0;
        }
      }
    }

    // Crab & Baby Sea Turtle critter logic (rest cleanly during the 30-minute night phase)
    if (!activeCritter) {
      if (!isNightRest && castle && castle.state === "standing" && simTime >= nextCritterAt) {
        spawnBeachCritter();
      }
    } else if (activeCritter.kind === "crab") {
      const cr = activeCritter;
      if (isNightRest) cr.leaving = true;
      if (!cr.leaving) {
        cr.alpha = Math.min(1, cr.alpha + dt * 2.4);
      }
      if (cr.pauseTimer > 0) {
        cr.pauseTimer -= dt;
        cr.snipTimer += dt * 10;
      } else {
        cr.legPhase += dt * 18;
        cr.snipTimer += dt * 3.5;
        cr.x += cr.dir * cr.speed * dt;
        cr.y = castle.y + 4 + Math.sin(cr.legPhase * 0.35) * 1.4;

        if (!cr.hitCastle && Math.abs(cr.x - castle.x) < 18 * castle.scale) {
          cr.hitCastle = true;
          cr.pauseTimer = 0.7;
          knockOverSandcastle(cr.dir);
        }

        const done = cr.dir > 0 ? cr.x >= cr.targetX : cr.x <= cr.targetX;
        if (done) cr.leaving = true;
      }
      if (cr.leaving) {
        cr.alpha = Math.max(0, cr.alpha - dt * 2.2);
        if (cr.alpha <= 0) {
          activeCritter = null;
          nextCritterAt = simTime + 12 + Math.random() * 9;
        }
      }
    } else if (activeCritter.kind === "turtle") {
      const tu = activeCritter;
      // Refresh live shoreline bounds safely in case window resized
      const liveShoreY = getShoreBaseY(tu.x);
      const liveDiveY = Math.max(getHorizonY() + 68, liveShoreY - 22);

      if (tu.state === "waddling") {
        tu.alpha = Math.min(1, tu.alpha + dt * 2.4);
        tu.flipperPhase += dt * 7.2;
        const aimX = tu.hitCastle ? tu.targetX : castle.x;
        tu.x += Math.max(-18, Math.min(18, (aimX - tu.x) * 1.6)) * dt;
        const pushBoost = 0.72 + Math.max(0, Math.sin(tu.flipperPhase)) * 0.58;
        tu.y -= tu.speed * pushBoost * dt;

        tu.trackTimer -= dt;
        if (tu.trackTimer <= 0) {
          tu.trackTimer = 0.28;
          turtleTracks.push({ x: tu.x, y: tu.y + 5, life: 1.0 });
          if (turtleTracks.length > 22) turtleTracks.shift();
        }

        if (!tu.hitCastle && Math.hypot(tu.x - castle.x, tu.y - castle.y) < 19 * castle.scale) {
          tu.hitCastle = true;
          knockOverSandcastle(tu.x <= castle.x ? 1 : -1);
        }

        if (tu.y <= liveShoreY + 2) {
          tu.state = "swimming";
          spawnRipple(tu.x, tu.y, 24, "rgba(255, 255, 255, 0.78)");
        }
      } else if (tu.state === "swimming") {
        tu.flipperPhase += dt * 10.5;
        // Glide just a short natural distance into the shallow surf — NEVER near the horizon or sky!
        tu.y -= tu.speed * 1.05 * dt;
        if (Math.random() < dt * 3.2) {
          spawnRipple(tu.x, tu.y + 3, 18, "rgba(224, 249, 255, 0.52)");
        }
        if (tu.y <= liveDiveY) {
          tu.state = "diving";
          tu.diveProgress = 0;
          spawnRipple(tu.x, tu.y, 28, "rgba(255, 255, 255, 0.75)");
        }
      } else if (tu.state === "diving") {
        // Dives smoothly DOWNWARD beneath the ocean surface and disappears cleanly!
        tu.flipperPhase += dt * 9.0;
        tu.diveProgress = Math.min(1, tu.diveProgress + dt * 1.15);
        tu.y += 4 * dt; // Subtle downward sink into the water rather than rising up!
        tu.alpha = Math.max(0, 1 - tu.diveProgress);
        if (tu.diveProgress >= 1) {
          activeCritter = null;
          nextCritterAt = simTime + 12 + Math.random() * 9;
        }
      }
    }

    // Fade faint baby turtle tracks
    for (let i = turtleTracks.length - 1; i >= 0; i--) {
      turtleTracks[i].life -= dt * 0.14;
      if (turtleTracks[i].life <= 0) turtleTracks.splice(i, 1);
    }

    // Sand puffs
    for (let i = sandPuffs.length - 1; i >= 0; i--) {
      const p = sandPuffs[i];
      p.vy += 205 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) sandPuffs.splice(i, 1);
    }

    // Sunlit motes
    for (const m of sprayMotes) {
      m.x += m.vx * dt;
      m.y += (m.vy + Math.sin(simTime * 1.4 + m.phase) * 4.5) * dt;
      if (m.x > sw + 14) m.x = -14;
      if (m.y < -14) m.y = sh + 14;
      if (m.y > sh + 14) m.y = -14;
    }
  }

  // ================= SCENIC RENDERING =================

  function drawSkyAndSun(c, horizonY, solar) {
    const g = solar.golden;
    const n = solar.nightness;

    // Sky smoothly transitions: Clean Coastal Cerulean -> Sunlit Horizon -> Golden Sunset -> Starry Night
    const skyGrad = c.createLinearGradient(0, 0, 0, horizonY + 12);
    skyGrad.addColorStop(0, blendThree([42, 134, 198], [44, 68, 118], [9, 20, 42], g, n));
    skyGrad.addColorStop(0.45, blendThree([96, 180, 228], [156, 102, 134], [16, 36, 68], g, n));
    skyGrad.addColorStop(0.78, blendThree([172, 222, 244], [238, 140, 96], [24, 52, 86], g, n));
    skyGrad.addColorStop(0.94, blendThree([216, 240, 250], [250, 186, 120], [30, 62, 98], g, n));
    skyGrad.addColorStop(1, blendThree([236, 248, 254], [252, 214, 154], [34, 68, 104], g, n));
    c.fillStyle = skyGrad;
    c.fillRect(0, 0, sw, horizonY + 12);

    // Twinkling coastal night stars fade in gracefully during twilight & the 30-min night
    if (n > 0.22) {
      const starVis = smoothstep(0.22, 0.85, n);
      c.save();
      for (const st of nightStars) {
        const tw = 0.55 + 0.45 * Math.sin(simTime * st.speed + st.phase);
        const a = starVis * tw * (st.bright ? 0.92 : 0.62);
        c.fillStyle = st.bright ? `rgba(224, 242, 254, ${a.toFixed(3)})` : `rgba(255, 255, 255, ${a.toFixed(3)})`;
        c.beginPath();
        c.arc(st.x + parallaxX * 1.6, st.y, st.r, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // Clip sun & moon cleanly above the ocean horizon line so they genuinely rise & set into the sea!
    c.save();
    c.beginPath();
    c.rect(0, 0, sw, horizonY + 2);
    c.clip();

    // 1-Hour Sun Arc across the sky (East left -> Zenith center -> West right)
    if (solar.isDay) {
      const sunX = sw * (0.08 + solar.dayT * 0.84) + parallaxX * 5;
      const arcLift = Math.max(76, horizonY * 0.84);
      const sunY = horizonY + 12 - solar.sunAlt * arcLift;
      const haloR = Math.min(210, sw * 0.21) * (1 + g * 0.22);

      const halo = c.createRadialGradient(sunX, sunY, 8, sunX, sunY, haloR);
      halo.addColorStop(0, lerpRgb([255, 249, 224], [254, 226, 166], g, 0.88));
      halo.addColorStop(0.22, lerpRgb([252, 236, 182], [246, 162, 92], g, 0.44));
      halo.addColorStop(0.55, lerpRgb([248, 222, 160], [228, 112, 78], g, 0.16));
      halo.addColorStop(1, "rgba(248, 222, 160, 0)");
      c.fillStyle = halo;
      c.beginPath();
      c.arc(sunX, sunY, haloR, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = lerpRgb([255, 248, 226], [252, 206, 128], g);
      c.beginPath();
      c.arc(sunX, sunY, 19.5 + g * 3.2, 0, Math.PI * 2);
      c.fill();
    }

    // 30-Minute Moon Arc across the starry night sky
    if (!solar.isDay) {
      const moonX = sw * (0.14 + solar.nightT * 0.72) + parallaxX * 4;
      const moonLift = Math.max(68, horizonY * 0.76);
      const moonY = horizonY + 10 - solar.moonAlt * moonLift;
      const mHaloR = Math.min(160, sw * 0.16);
      const mHalo = c.createRadialGradient(moonX, moonY, 6, moonX, moonY, mHaloR);
      mHalo.addColorStop(0, "rgba(224, 242, 254, 0.45)");
      mHalo.addColorStop(0.35, "rgba(147, 197, 253, 0.16)");
      mHalo.addColorStop(1, "rgba(147, 197, 253, 0)");
      c.fillStyle = mHalo;
      c.beginPath();
      c.arc(moonX, moonY, mHaloR, 0, Math.PI * 2);
      c.fill();

      // Luminous coastal pearl moon
      const mDisc = c.createRadialGradient(moonX - 4, moonY - 4, 2, moonX, moonY, 17);
      mDisc.addColorStop(0, "#ffffff");
      mDisc.addColorStop(0.7, "#e2f1ff");
      mDisc.addColorStop(1, "#bae6fd");
      c.fillStyle = mDisc;
      c.beginPath();
      c.arc(moonX, moonY, 15.5, 0, Math.PI * 2);
      c.fill();

      // Subtle moon craters
      c.fillStyle = "rgba(125, 162, 198, 0.22)";
      c.beginPath();
      c.arc(moonX - 4.5, moonY - 2.5, 3.2, 0, Math.PI * 2);
      c.arc(moonX + 4.8, moonY + 3.2, 2.4, 0, Math.PI * 2);
      c.arc(moonX + 2.2, moonY - 5.2, 1.8, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    // Sculptural flat-bottomed gouache cumulus clouds (distinct warm cream tops + soft cool-slate undersides)
    for (const cl of clouds) {
      c.save();
      c.translate(cl.x + parallaxX * 3.5, cl.y);
      c.scale(cl.scale, cl.scale);
      c.globalAlpha = cl.opacity * (1 - n * 0.40);

      const drawCloudSilhouette = (yOff) => {
        c.beginPath();
        c.moveTo(-42, 10 + yOff);
        c.quadraticCurveTo(-48, 2 + yOff, -34, -2 + yOff);
        c.quadraticCurveTo(-28, -15 + yOff, -12, -13 + yOff);
        c.quadraticCurveTo(-2, -24 + yOff, 14, -15 + yOff);
        if (cl.puffs >= 4) {
          c.quadraticCurveTo(28, -19 + yOff, 34, -4 + yOff);
        }
        c.quadraticCurveTo(48, 0 + yOff, 42, 10 + yOff);
        c.closePath();
      };

      // Crisp sunlit cumulus gouache cloud body
      c.fillStyle = blendThree([254, 254, 252], [252, 218, 184], [48, 76, 112], g, n);
      drawCloudSilhouette(0);
      c.fill();

      // Clean painted underside shadow plane clipped neatly inside the cloud silhouette
      c.save();
      drawCloudSilhouette(0);
      c.clip();
      c.fillStyle = blendThree([198, 224, 240], [206, 142, 138], [24, 46, 76], g, n, 0.66);
      c.beginPath();
      c.moveTo(-48, 4);
      c.quadraticCurveTo(-18, 7, 6, 4);
      c.quadraticCurveTo(28, 7, 48, 3);
      c.lineTo(48, 16);
      c.lineTo(-48, 16);
      c.closePath();
      c.fill();
      c.restore();

      c.restore();
    }

    // Two-layer atmospheric coastal headland silhouettes (hand-painted depth on the horizon)
    c.save();
    c.fillStyle = blendThree([92, 148, 178], [108, 92, 122], [14, 32, 58], g, n, 0.28 + n * 0.16);
    c.beginPath();
    c.moveTo(0, horizonY + 2);
    c.quadraticCurveTo(sw * 0.09, horizonY - 26, sw * 0.19, horizonY - 12);
    c.quadraticCurveTo(sw * 0.26, horizonY - 4, sw * 0.33, horizonY + 2);
    c.closePath();
    c.fill();

    c.fillStyle = blendThree([64, 124, 152], [82, 72, 102], [10, 24, 48], g, n, 0.38 + n * 0.20);
    c.beginPath();
    c.moveTo(0, horizonY + 2);
    c.quadraticCurveTo(sw * 0.055, horizonY - 17, sw * 0.135, horizonY - 6);
    c.quadraticCurveTo(sw * 0.195, horizonY - 1, sw * 0.245, horizonY + 2);
    c.closePath();
    c.fill();
    c.restore();

    // Distant gulls (fade away during the 30-min night)
    if (wildlifeAlpha > 0.02) {
      c.save();
      c.globalAlpha = wildlifeAlpha;
      c.strokeStyle = lerpRgb([255, 252, 244], [254, 215, 170], g, 0.72);
      c.lineWidth = 1.2;
      c.lineCap = "round";
      for (const dg of distantGulls) {
        const flap = Math.sin(dg.wingPhase) * 3.0 * dg.scale;
        const span = 7.0 * dg.scale;
        c.beginPath();
        c.moveTo(dg.x - span, dg.y + flap);
        c.quadraticCurveTo(dg.x - span * 0.45, dg.y - 2.4 * dg.scale, dg.x, dg.y);
        c.quadraticCurveTo(dg.x + span * 0.45, dg.y - 2.4 * dg.scale, dg.x + span, dg.y + flap);
        c.stroke();
      }
      c.restore();
    }
  }

  function drawOcean(c, horizonY, solar) {
    const g = solar.golden;
    const n = solar.nightness;
    const oceanBottom = sh * 0.86;
    const seaGrad = c.createLinearGradient(0, horizonY, 0, oceanBottom);
    seaGrad.addColorStop(0, blendThree([26, 100, 138], [42, 76, 118], [9, 28, 52], g, n));
    seaGrad.addColorStop(0.28, blendThree([38, 132, 164], [58, 102, 142], [13, 42, 74], g, n));
    seaGrad.addColorStop(0.60, blendThree([64, 166, 184], [78, 132, 162], [18, 58, 92], g, n));
    seaGrad.addColorStop(0.84, blendThree([122, 198, 204], [128, 166, 182], [26, 74, 110], g, n));
    seaGrad.addColorStop(1, blendThree([176, 220, 214], [174, 196, 200], [36, 92, 128], g, n));
    c.fillStyle = seaGrad;
    c.fillRect(0, horizonY, sw, oceanBottom - horizonY);

    // Dynamic reflection shimmer path directly beneath the moving Sun (or silver Moon at night!)
    const bodyX = solar.isDay
      ? sw * (0.08 + solar.dayT * 0.84) + parallaxX * 5
      : sw * (0.14 + solar.nightT * 0.72) + parallaxX * 4;
    const shimmerStrength = solar.isDay ? 0.34 + g * 0.14 : 0.28 * Math.max(0.25, solar.moonAlt);
    c.save();
    for (let i = 0; i < 16; i++) {
      const frac = i / 15;
      const y = horizonY + 6 + frac * (sh * 0.40);
      const spread = 20 + frac * 92;
      const shimmerW = 12 + (1 - frac * 0.4) * 30 + Math.sin(simTime * 2.2 + i * 1.4) * 8;
      const sx = bodyX + Math.sin(simTime * 1.3 + i * 2.1) * spread * 0.34;
      const a = Math.max(0.03, shimmerStrength - frac * 0.15);
      c.fillStyle = solar.isDay
        ? lerpRgb([255, 252, 224], [254, 192, 118], g, a)
        : `rgba(216, 238, 255, ${a.toFixed(3)})`;
      c.beginPath();
      c.ellipse(sx, y, Math.max(5, shimmerW), 1.5 + frac * 1.3, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();

    // Rolling ocean swells
    c.save();
    const swellRows = 7;
    for (let r = 0; r < swellRows; r++) {
      const frac = r / (swellRows - 1);
      const baseY = horizonY + 16 + frac * (sh * 0.36);
      const amp = 1.8 + frac * 3.4;
      const speed = 0.55 + frac * 0.40;
      c.strokeStyle = r % 2 === 0
        ? blendThree([232, 248, 255], [255, 224, 186], [160, 210, 248], g, n, (0.14 + frac * 0.10) * (1 - n * 0.35))
        : blendThree([8, 72, 122], [28, 48, 86], [4, 14, 30], g, n, 0.10 + frac * 0.06);
      c.lineWidth = 1.1 + frac * 1.3;
      c.beginPath();
      for (let x = -16; x <= sw + 16; x += 26) {
        const wy = baseY + Math.sin(x * 0.015 + simTime * speed + r * 1.9) * amp;
        if (x === -16) c.moveTo(x, wy);
        else c.lineTo(x, wy);
      }
      c.stroke();
    }
    c.restore();

    // Expanding surface ripples
    c.save();
    for (const rp of waterRipples) {
      c.strokeStyle = rp.color;
      c.globalAlpha = Math.max(0, rp.life * (0.72 - n * 0.22));
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(rp.x, rp.y, rp.r, rp.r * 0.33, 0, 0, Math.PI * 2);
      c.stroke();
    }
    for (const sp of waterSplashes) {
      c.globalAlpha = Math.max(0, sp.life / sp.maxLife);
      c.fillStyle = n > 0.5 ? "#bae6fd" : "#f0f9ff";
      c.beginPath();
      c.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function drawMooredBoats(c, solar) {
    for (const b of boats) {
      const s = b.scale;
      const postX = b.wx + b.moorSide * b.moorDist * s;
      const postY = b.wy + 4 * s;
      const bowX = b.wx + b.moorSide * 26 * s;
      const bowY = b.wy - 4 * s;

      c.save();
      if (b.kind === "skiff") {
        const buoyBob = Math.sin(simTime * 1.8 + b.phase + 0.9) * 2.0;
        c.fillStyle = "rgba(7, 56, 92, 0.24)";
        c.beginPath();
        c.ellipse(postX, postY + 4 + buoyBob, 8.5 * s, 2.8 * s, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#ef4444";
        c.beginPath();
        c.arc(postX, postY - 1 + buoyBob, 5.2 * s, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#ffffff";
        c.fillRect(postX - 4.8 * s, postY - 2.2 * s + buoyBob, 9.6 * s, 2.3 * s);
      } else {
        c.fillStyle = "rgba(8, 50, 86, 0.24)";
        c.beginPath();
        c.ellipse(postX, postY + 3 * s, 7.5 * s, 2.5 * s, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#7c5538";
        c.beginPath();
        c.roundRect(postX - 3.4 * s, postY - 18 * s, 6.8 * s, 21 * s, 2 * s);
        c.fill();
        c.fillStyle = "#a37855";
        c.fillRect(postX - 2.4 * s, postY - 18 * s, 2.2 * s, 20 * s);
        c.strokeStyle = "#e6cfa8";
        c.lineWidth = 1.5 * s;
        c.beginPath();
        c.moveTo(postX - 3.6 * s, postY - 10.5 * s);
        c.lineTo(postX + 3.6 * s, postY - 9.5 * s);
        c.moveTo(postX - 3.6 * s, postY - 8 * s);
        c.lineTo(postX + 3.6 * s, postY - 7 * s);
        c.stroke();
      }

      const tieY = b.kind === "skiff" ? postY - 3 * s : postY - 9 * s;
      const midX = (postX + bowX) * 0.5;
      const midY = Math.max(tieY, bowY) + 8.5 * s + Math.sin(simTime * 1.4 + b.phase) * 1.5;
      c.strokeStyle = "rgba(238, 218, 178, 0.85)";
      c.lineWidth = 1.3 * s;
      c.beginPath();
      c.moveTo(postX, tieY);
      c.quadraticCurveTo(midX, midY, bowX, bowY);
      c.stroke();

      c.fillStyle = "rgba(6, 52, 88, 0.26)";
      c.beginPath();
      c.ellipse(b.wx, b.wy + 7 * s, 36 * s, 5.8 * s, 0, 0, Math.PI * 2);
      c.fill();

      c.translate(b.wx, b.wy);
      c.rotate(b.tilt);
      c.scale(s, s);

      if (b.kind === "sailboat") {
        c.strokeStyle = "#cbd5e1";
        c.lineWidth = 2.5;
        c.beginPath();
        c.moveTo(2, -10);
        c.lineTo(2, -55);
        c.stroke();
        c.strokeStyle = "rgba(226, 232, 240, 0.55)";
        c.lineWidth = 0.9;
        c.beginPath();
        c.moveTo(2, -52);
        c.lineTo(-32, -8);
        c.moveTo(2, -52);
        c.lineTo(31, -8);
        c.stroke();
        c.fillStyle = "#f8f4e8";
        c.strokeStyle = "#94a3b8";
        c.lineWidth = 0.8;
        c.beginPath();
        c.roundRect(2, -21, 25, 6.5, 3);
        c.fill();
        c.stroke();

        const flutter = Math.sin(simTime * 5.2 + b.phase) * 2.2;
        c.fillStyle = "#fb923c";
        c.beginPath();
        c.moveTo(2, -55);
        c.lineTo(13, -53 + flutter * 0.5);
        c.lineTo(2, -49.5);
        c.closePath();
        c.fill();

        c.fillStyle = "#e2f2f7";
        c.beginPath();
        c.moveTo(-22, -8);
        c.lineTo(-17, -16);
        c.lineTo(8, -16);
        c.lineTo(13, -8);
        c.closePath();
        c.fill();
        c.fillStyle = "#0c4a6e";
        c.beginPath();
        c.ellipse(-10, -12, 3.5, 2.0, 0, 0, Math.PI * 2);
        c.ellipse(0, -12, 3.5, 2.0, 0, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = b.hullColor;
        c.beginPath();
        c.moveTo(-36, -8);
        c.lineTo(35, -9);
        c.quadraticCurveTo(32, 4, 22, 6);
        c.lineTo(-26, 6);
        c.quadraticCurveTo(-34, 4, -36, -8);
        c.closePath();
        c.fill();
        c.strokeStyle = b.stripeColor;
        c.lineWidth = 2.6;
        c.beginPath();
        c.moveTo(-33, -1);
        c.lineTo(31, -1.5);
        c.stroke();
      } else if (b.kind === "skiff") {
        c.fillStyle = "#92400e";
        c.beginPath();
        c.ellipse(0, -9, 25, 4.5, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = b.hullColor;
        c.beginPath();
        c.moveTo(-28, -9);
        c.lineTo(29, -10);
        c.quadraticCurveTo(25, 3, 17, 5.5);
        c.lineTo(-19, 5.5);
        c.quadraticCurveTo(-26, 3, -28, -9);
        c.closePath();
        c.fill();
        c.strokeStyle = b.stripeColor;
        c.lineWidth = 2.2;
        c.beginPath();
        c.moveTo(-26, -3.5);
        c.lineTo(26, -4);
        c.stroke();
        c.strokeStyle = "#fde68a";
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(-14, -11);
        c.lineTo(14, -7.5);
        c.stroke();
      } else {
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.roundRect(-18, -28, 28, 3.6, 1.8);
        c.fill();
        c.fillStyle = "#0c4a6e";
        c.beginPath();
        c.moveTo(-16, -24.5);
        c.lineTo(8, -24.5);
        c.lineTo(15, -10);
        c.lineTo(-18, -10);
        c.closePath();
        c.fill();
        c.strokeStyle = "rgba(186, 230, 253, 0.72)";
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(6, -22);
        c.lineTo(11, -13);
        c.stroke();

        c.fillStyle = b.hullColor;
        c.beginPath();
        c.moveTo(-34, -10);
        c.lineTo(36, -11);
        c.quadraticCurveTo(34, 4, 24, 6);
        c.lineTo(-27, 6);
        c.quadraticCurveTo(-33, 4, -34, -10);
        c.closePath();
        c.fill();
        c.fillStyle = b.stripeColor;
        c.beginPath();
        c.moveTo(-32, -3);
        c.lineTo(33, -3.5);
        c.lineTo(29, 2.5);
        c.lineTo(-29, 2.5);
        c.closePath();
        c.fill();
      }

      // Cozy warm amber anchor/cabin lights turn on during twilight & night!
      const nightLamp = solar ? smoothstep(0.32, 0.75, solar.nightness) : 0;
      if (nightLamp > 0.02) {
        const lx = b.kind === "sailboat" ? 2 : b.kind === "cruiser" ? -3 : 0;
        const ly = b.kind === "sailboat" ? -53 : b.kind === "cruiser" ? -18 : -11;
        const glowR = b.kind === "sailboat" ? 16 : 14;
        const lg = c.createRadialGradient(lx, ly, 1, lx, ly, glowR);
        lg.addColorStop(0, `rgba(255, 241, 168, ${(0.95 * nightLamp).toFixed(2)})`);
        lg.addColorStop(0.45, `rgba(251, 191, 36, ${(0.34 * nightLamp).toFixed(2)})`);
        lg.addColorStop(1, "rgba(251, 191, 36, 0)");
        c.fillStyle = lg;
        c.beginPath();
        c.arc(lx, ly, glowR, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = `rgba(255, 247, 194, ${(0.95 * nightLamp).toFixed(2)})`;
        c.beginPath();
        c.arc(lx, ly, 2.2, 0, Math.PI * 2);
        c.fill();

        // Warm lantern reflection shimmering gently on the dark water beneath the hull
        c.fillStyle = `rgba(251, 191, 36, ${(0.20 * nightLamp).toFixed(2)})`;
        c.beginPath();
        c.ellipse(lx, 12, 10, 2.6, 0, 0, Math.PI * 2);
        c.fill();
      }

      c.strokeStyle = "rgba(240, 253, 255, 0.56)";
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(-28, 6.2);
      c.quadraticCurveTo(0, 7.6 + Math.sin(simTime * 2.8 + b.phase) * 1.0, 28, 6.2);
      c.stroke();
      c.restore();
    }
  }

  function drawSeal(c) {
    if (!seal || seal.progress <= 0.01) return;
    const s = seal.scale;
    const emerge = seal.progress;
    const bob = Math.sin(simTime * 3.1 + seal.lookPhase) * 1.4;
    const headShiftX = Math.sin(simTime * 0.9 + seal.lookPhase) * 2.3 * seal.lookDir;

    c.save();
    c.translate(seal.x, seal.y + bob);
    c.scale(s, s);

    c.save();
    c.beginPath();
    c.rect(-36, -42, 72, 44);
    c.clip();

    c.translate(0, (1 - emerge) * 24);
    const coatGrad = c.createRadialGradient(-3, -15, 2, 0, -8, 16);
    coatGrad.addColorStop(0, "#64748b");
    coatGrad.addColorStop(0.55, "#334155");
    coatGrad.addColorStop(1, "#1e293b");
    c.fillStyle = coatGrad;
    c.beginPath();
    c.ellipse(0, -4, 11.5, 12.5, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.ellipse(headShiftX * 0.6, -15.5, 9.2, 8.2, 0, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "rgba(226, 232, 240, 0.32)";
    c.beginPath();
    c.ellipse(headShiftX * 0.5 - 2, -20, 4.4, 2.0, -0.2, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "#94a3b8";
    c.beginPath();
    c.ellipse(headShiftX - 2.3, -12.8, 3.2, 2.4, 0, 0, Math.PI * 2);
    c.ellipse(headShiftX + 2.3, -12.8, 3.2, 2.4, 0, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "#0f172a";
    c.beginPath();
    c.ellipse(headShiftX, -14.1, 2.2, 1.5, 0, 0, Math.PI * 2);
    c.fill();

    if (seal.blinking > 0) {
      c.strokeStyle = "#0f172a";
      c.lineWidth = 1.3;
      c.beginPath();
      c.moveTo(headShiftX - 5.2, -16.8);
      c.lineTo(headShiftX - 2.4, -16.8);
      c.moveTo(headShiftX + 2.4, -16.8);
      c.lineTo(headShiftX + 5.2, -16.8);
      c.stroke();
    } else {
      c.fillStyle = "#090d16";
      c.beginPath();
      c.arc(headShiftX - 3.8, -16.9, 1.65, 0, Math.PI * 2);
      c.arc(headShiftX + 3.8, -16.9, 1.65, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(headShiftX - 4.3, -17.4, 0.55, 0, Math.PI * 2);
      c.arc(headShiftX + 3.3, -17.4, 0.55, 0, Math.PI * 2);
      c.fill();
    }

    c.strokeStyle = "rgba(226, 232, 240, 0.72)";
    c.lineWidth = 0.75;
    c.beginPath();
    c.moveTo(headShiftX - 4.5, -13.0);
    c.lineTo(headShiftX - 10.5, -13.6);
    c.moveTo(headShiftX - 4.5, -12.0);
    c.lineTo(headShiftX - 10.0, -11.4);
    c.moveTo(headShiftX + 4.5, -13.0);
    c.lineTo(headShiftX + 10.5, -13.6);
    c.moveTo(headShiftX + 4.5, -12.0);
    c.lineTo(headShiftX + 10.0, -11.4);
    c.stroke();
    c.restore();

    c.strokeStyle = `rgba(240, 253, 255, ${(0.72 * emerge).toFixed(2)})`;
    c.lineWidth = 1.8;
    c.beginPath();
    c.ellipse(0, 2, 13.5 * (0.6 + 0.4 * emerge), 3.6, 0, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawSeagulls(c) {
    if (wildlifeAlpha <= 0.02) return;
    c.save();
    c.globalAlpha = wildlifeAlpha;
    for (const g of seagulls) {
      c.save();
      c.translate(g.x, g.y);
      c.scale(g.facing * g.scale, g.scale);

      if (g.state === "perched") {
        c.strokeStyle = "#f59e0b";
        c.lineWidth = 1.4;
        c.beginPath();
        c.moveTo(-2, -1);
        c.lineTo(-2.5, -5.5);
        c.moveTo(2.2, -1);
        c.lineTo(2, -5.5);
        c.stroke();

        c.fillStyle = "#ffffff";
        c.beginPath();
        c.ellipse(0, -8.5, 8.2, 4.6, -0.15, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#cbd5e1";
        c.beginPath();
        c.ellipse(-1.4, -9.2, 6.8, 3.0, -0.1, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#1e293b";
        c.beginPath();
        c.moveTo(-6.5, -8.2);
        c.lineTo(-11.2, -6.2);
        c.lineTo(-6.8, -6.0);
        c.closePath();
        c.fill();

        c.save();
        c.translate(5.5, -13.2);
        c.rotate(g.headTurn * 0.25);
        c.fillStyle = "#ffffff";
        c.beginPath();
        c.arc(0, 0, 3.4, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#f59e0b";
        c.beginPath();
        c.moveTo(2.8, -0.8);
        c.lineTo(7.4, 0.4);
        c.lineTo(2.8, 1.4);
        c.closePath();
        c.fill();
        c.fillStyle = "#0f172a";
        c.beginPath();
        c.arc(1.2, -0.7, 0.8, 0, Math.PI * 2);
        c.fill();
        c.restore();
      } else {
        const flap = Math.sin(g.wingPhase);
        const wingLift = flap * 9.2;

        c.strokeStyle = "#cbd5e1";
        c.lineWidth = 2.5;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(-1, -2);
        c.quadraticCurveTo(-7, -8 - wingLift * 0.7, -14, -4 - wingLift * 0.9);
        c.stroke();

        c.fillStyle = "#ffffff";
        c.beginPath();
        c.ellipse(0, 0, 8.6, 3.0, 0, 0, Math.PI * 2);
        c.fill();

        c.fillStyle = "#f59e0b";
        c.beginPath();
        c.moveTo(7.8, -0.8);
        c.lineTo(12.0, 0.4);
        c.lineTo(7.8, 1.3);
        c.closePath();
        c.fill();

        c.strokeStyle = "#ffffff";
        c.lineWidth = 3.1;
        c.beginPath();
        c.moveTo(1, -1);
        c.quadraticCurveTo(-4, -9 - wingLift, -13, -3 - wingLift * 1.05);
        c.stroke();
        c.strokeStyle = "#1e293b";
        c.lineWidth = 2.0;
        c.beginPath();
        c.moveTo(-11, -4 - wingLift * 0.95);
        c.lineTo(-15.2, -2 - wingLift * 1.1);
        c.stroke();
      }
      c.restore();
    }
    c.restore();
  }

  function drawBeachfrontSandAndShoreSurf(c, solar) {
    const g = solar.golden;
    const n = solar.nightness;
    const sandTopMin = sh * 0.70;
    const sandGrad = c.createLinearGradient(0, sandTopMin, 0, sh);
    sandGrad.addColorStop(0, blendThree([228, 202, 154], [216, 170, 122], [112, 108, 100], g, n));
    sandGrad.addColorStop(0.32, blendThree([234, 210, 164], [220, 174, 126], [100, 98, 92], g, n));
    sandGrad.addColorStop(0.72, blendThree([220, 188, 134], [194, 146, 104], [84, 84, 82], g, n));
    sandGrad.addColorStop(1, blendThree([202, 166, 112], [172, 124, 88], [68, 70, 72], g, n));

    c.save();
    c.beginPath();
    c.moveTo(0, sh);
    for (let x = 0; x <= sw; x += 22) {
      c.lineTo(x, getShoreBaseY(x));
    }
    c.lineTo(sw, getShoreBaseY(sw));
    c.lineTo(sw, sh);
    c.closePath();
    c.fillStyle = sandGrad;
    c.fill();

    // Subtle hand-swept warm dune contour ribbons (breaks up flat gradient sand with gentle coastal relief)
    c.fillStyle = blendThree([196, 156, 102], [168, 118, 78], [58, 62, 68], g, n, 0.16);
    c.beginPath();
    c.moveTo(0, sh);
    for (let x = 0; x <= sw; x += 28) {
      const dy = getShoreBaseY(x) + 38 + Math.sin(x * 0.0085 + 0.8) * 14 + Math.cos(x * 0.019) * 5;
      c.lineTo(x, dy);
    }
    c.lineTo(sw, sh);
    c.closePath();
    c.fill();

    // Wet-sand tide band
    c.beginPath();
    for (let x = 0; x <= sw; x += 22) {
      const y = getShoreBaseY(x) - 2;
      if (x === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    for (let x = sw; x >= 0; x -= 22) {
      const wetDepth = 20 + Math.sin(x * 0.017 + 1.1) * 6;
      c.lineTo(x, getShoreBaseY(x) + wetDepth);
    }
    c.closePath();
    c.fillStyle = `rgba(136, 102, 62, ${(0.28 * shoreWetness).toFixed(3)})`;
    c.fill();

    // Sand grain speckles
    for (const sp of sandSpecks) {
      c.fillStyle = sp.warm
        ? `rgba(255, 248, 226, ${sp.alpha.toFixed(2)})`
        : `rgba(154, 112, 62, ${(sp.alpha * 0.75).toFixed(2)})`;
      c.beginPath();
      c.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
      c.fill();
    }

    // Faint baby sea turtle tracks
    for (const tr of turtleTracks) {
      c.fillStyle = `rgba(148, 104, 54, ${(tr.life * 0.34).toFixed(2)})`;
      c.beginPath();
      c.ellipse(tr.x - 5, tr.y, 2.4, 1.2, -0.35, 0, Math.PI * 2);
      c.ellipse(tr.x + 5, tr.y, 2.4, 1.2, 0.35, 0, Math.PI * 2);
      c.fill();
    }

    // Smooth coastal beach pebbles
    for (const pb of beachPebbles) {
      c.save();
      c.translate(pb.x, pb.y);
      c.rotate(pb.rot);
      c.fillStyle = "rgba(110, 74, 34, 0.20)";
      c.beginPath();
      c.ellipse(0.7, 1.0, pb.rx * 1.06, pb.ry * 0.95, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = pb.shade === 0 ? "#b8ad9f" : pb.shade === 1 ? "#8d8a84" : "#d6c5ae";
      c.beginPath();
      c.ellipse(0, 0, pb.rx, pb.ry, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "rgba(255, 252, 245, 0.35)";
      c.beginPath();
      c.ellipse(-pb.rx * 0.28, -pb.ry * 0.3, pb.rx * 0.42, pb.ry * 0.34, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Seashells, ridged scallops, conch shells & coral starfish (with soft sand shadows)
    for (const shl of shells) {
      c.save();
      c.translate(shl.x, shl.y);
      c.rotate(shl.rot);
      c.scale(shl.scale, shl.scale);
      if (shl.kind === "starfish") {
        c.fillStyle = "rgba(110, 70, 32, 0.24)";
        c.beginPath();
        c.ellipse(1.2, 2.0, 6.2, 3.8, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#ea7357";
        c.beginPath();
        for (let p = 0; p < 10; p++) {
          const ang = (p * Math.PI) / 5 - Math.PI / 2;
          const rad = p % 2 === 0 ? 7.2 : 3.0;
          const px = Math.cos(ang) * rad;
          const py = Math.sin(ang) * rad;
          if (p === 0) c.moveTo(px, py);
          else c.lineTo(px, py);
        }
        c.closePath();
        c.fill();
        c.fillStyle = "#fde4cf";
        c.beginPath();
        c.arc(0, 0, 1.35, 0, Math.PI * 2);
        c.fill();
      } else if (shl.kind === "scallop") {
        c.fillStyle = "rgba(110, 70, 32, 0.22)";
        c.beginPath();
        c.ellipse(1, 2.2, 4.8, 2.2, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#fff5e6";
        c.beginPath();
        c.arc(0, 0, 4.8, Math.PI, 0);
        c.lineTo(0, 3.8);
        c.closePath();
        c.fill();
        c.strokeStyle = "rgba(217, 165, 128, 0.55)";
        c.lineWidth = 0.7;
        for (let r = -2; r <= 2; r++) {
          c.beginPath();
          c.moveTo(0, 3.2);
          c.lineTo(r * 1.6, -3.8);
          c.stroke();
        }
      } else {
        c.fillStyle = "rgba(110, 70, 32, 0.22)";
        c.beginPath();
        c.ellipse(1, 2.0, 5.2, 2.4, 0, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#f7cfb6";
        c.beginPath();
        c.ellipse(0, 0, 5.2, 3.2, -0.15, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#ec9f86";
        c.beginPath();
        c.ellipse(1.2, 0.4, 2.5, 1.6, -0.15, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    }

    // Foreground Beach Treasures: Pearlescent Sand Dollars & Corked Messages in a Bottle
    for (const tr of beachTreasures) {
      if (tr.collected) continue;
      c.save();
      c.translate(tr.x, tr.y);
      c.rotate(tr.rot);
      c.scale(tr.scale, tr.scale);
      drawBeachTreasureObj(c, tr.kind, tr.glintPhase);
      c.restore();
    }

    // Translucent waves lapping gently onto the beachfront sand
    const drawShoreWave = (phaseOffset, liftScale, alphaBody, alphaFoam) => {
      const surge = Math.sin(simTime * 0.82 + phaseOffset);
      const surgePx = surge * liftScale;
      const foamAlpha = alphaFoam * (0.72 + (surge + 1) * 0.14);

      c.beginPath();
      c.moveTo(0, getShoreBaseY(0) - 24);
      for (let x = 0; x <= sw; x += 20) {
        const ripple =
          Math.sin(x * 0.024 + simTime * 1.45 + phaseOffset) * 4.2 +
          Math.cos(x * 0.052 - simTime * 0.95 + phaseOffset) * 2.0;
        c.lineTo(x, getShoreBaseY(x) + 4 + surgePx + ripple);
      }
      c.lineTo(sw, getShoreBaseY(sw) - 24);
      c.closePath();

      const surfGrad = c.createLinearGradient(0, sh * 0.68, 0, sh * 0.84);
      surfGrad.addColorStop(0, blendThree([68, 198, 240], [92, 156, 188], [24, 72, 112], g, n, alphaBody));
      surfGrad.addColorStop(0.74, blendThree([186, 236, 255], [218, 196, 178], [76, 130, 170], g, n, alphaBody * 0.84));
      surfGrad.addColorStop(1, blendThree([255, 255, 255], [255, 232, 206], [194, 224, 248], g, n, alphaFoam * 0.92));
      c.fillStyle = surfGrad;
      c.fill();

      c.strokeStyle = blendThree([255, 255, 255], [255, 236, 212], [204, 232, 252], g, n, foamAlpha * (1 - n * 0.28));
      c.lineWidth = 2.8;
      c.lineCap = "round";
      c.beginPath();
      for (let x = 0; x <= sw; x += 20) {
        const ripple =
          Math.sin(x * 0.024 + simTime * 1.45 + phaseOffset) * 4.2 +
          Math.cos(x * 0.052 - simTime * 0.95 + phaseOffset) * 2.0;
        const wy = getShoreBaseY(x) + 4 + surgePx + ripple;
        if (x === 0) c.moveTo(x, wy);
        else c.lineTo(x, wy);
      }
      c.stroke();
    };

    drawShoreWave(-1.35, 13, 0.36, 0.48);
    drawShoreWave(0, 17, 0.54, 0.82);
    c.restore();
  }

  function drawSandcastle(c) {
    if (!castle) return;
    const s = castle.scale;
    const k = castle.integrity;

    c.save();
    c.translate(castle.x, castle.y);
    c.scale(s, s);

    c.fillStyle = "rgba(138, 96, 48, 0.28)";
    c.beginPath();
    c.ellipse(1, 5, 28 + (1 - k) * 9, 6.5, 0, 0, Math.PI * 2);
    c.fill();

    if (k < 0.98) {
      const rubbleAlpha = Math.min(1, (1 - k) * 1.35);
      c.save();
      c.globalAlpha = rubbleAlpha;
      c.fillStyle = "#dfb36e";
      c.beginPath();
      c.moveTo(-30, 5);
      c.quadraticCurveTo(-18, -9, -4, -6);
      c.quadraticCurveTo(8, -11, 20, -4);
      c.quadraticCurveTo(28, 0, 32, 5);
      c.closePath();
      c.fill();
      c.fillStyle = "#f2d399";
      c.beginPath();
      c.ellipse(-8, -2, 10, 4.2, -0.15, 0, Math.PI * 2);
      c.ellipse(10, -1, 9, 3.8, 0.2, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    if (k > 0.04) {
      c.save();
      c.scale(1, Math.max(0.06, k));

      const wallGrad = c.createLinearGradient(-22, -14, 22, 4);
      wallGrad.addColorStop(0, "#f5da9f");
      wallGrad.addColorStop(0.55, "#e2b872");
      wallGrad.addColorStop(1, "#c8964e");
      c.fillStyle = wallGrad;
      c.beginPath();
      c.roundRect(-21, -13, 42, 17, 3);
      c.fill();

      const drawTurret = (tx, w, h) => {
        const tg = c.createLinearGradient(tx - w * 0.5, -h, tx + w * 0.5, 4);
        tg.addColorStop(0, "#f8e2b2");
        tg.addColorStop(0.6, "#e3b973");
        tg.addColorStop(1, "#c49149");
        c.fillStyle = tg;
        c.beginPath();
        c.moveTo(tx - w * 0.54, 4);
        c.lineTo(tx - w * 0.44, -h);
        c.lineTo(tx + w * 0.44, -h);
        c.lineTo(tx + w * 0.54, 4);
        c.closePath();
        c.fill();

        c.fillStyle = "#f6dda5";
        const bw = w * 0.26;
        c.fillRect(tx - w * 0.46, -h - 3.4, bw, 3.8);
        c.fillRect(tx - bw * 0.5, -h - 3.4, bw, 3.8);
        c.fillRect(tx + w * 0.46 - bw, -h - 3.4, bw, 3.8);
      };

      drawTurret(-18, 12, 22);
      drawTurret(18, 12, 22);
      drawTurret(0, 16, 30);

      c.fillStyle = "#8a5f2d";
      c.beginPath();
      c.arc(0, -1, 4.6, Math.PI, 0);
      c.lineTo(4.6, 4);
      c.lineTo(-4.6, 4);
      c.closePath();
      c.fill();

      c.fillStyle = "#9a6c36";
      c.fillRect(-19.5, -15, 2.8, 4.4);
      c.fillRect(16.7, -15, 2.8, 4.4);
      c.fillRect(-1.5, -21, 3.0, 4.8);
      c.restore();
    }

    c.save();
    const flagBaseY = k > 0.15 ? -32 * k : -4;
    const flagBaseX = k > 0.15 ? 0 : 9 * (castle.knockDir || 1);
    c.translate(flagBaseX, flagBaseY);
    c.rotate(k > 0.15 ? castle.flagAngle * 0.45 : (castle.knockDir || 1) * 1.18);
    c.strokeStyle = "#92400e";
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(0, 2);
    c.lineTo(0, -12);
    c.stroke();

    const wave = Math.sin(simTime * 5.8) * 1.5;
    c.fillStyle = "#f97316";
    c.beginPath();
    c.moveTo(0, -12);
    c.lineTo(10, -9.2 + wave * 0.5);
    c.lineTo(0, -6.5);
    c.closePath();
    c.fill();
    c.restore();
    c.restore();
  }

  function drawActiveCritter(c) {
    if (!activeCritter || activeCritter.alpha <= 0.01) return;
    const s = activeCritter.scale;

    c.save();
    c.globalAlpha = activeCritter.alpha;

    if (activeCritter.kind === "crab") {
      const cr = activeCritter;
      c.translate(cr.x, cr.y);
      c.scale(s, s);

      c.fillStyle = "rgba(120, 76, 36, 0.25)";
      c.beginPath();
      c.ellipse(0, 4, 13, 3.6, 0, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = "#dc2626";
      c.lineWidth = 1.8;
      c.lineCap = "round";
      for (const side of [-1, 1]) {
        for (let l = 0; l < 3; l++) {
          const swing = Math.sin(cr.legPhase + l * 1.9 + (side > 0 ? 0 : Math.PI)) * 2.4;
          const bx = side * (6 + l * 1.6);
          const by = -1 + l * 1.6;
          c.beginPath();
          c.moveTo(bx, by);
          c.lineTo(bx + side * 4.5, by - 1.5 + swing * 0.4);
          c.lineTo(bx + side * 7.2, by + 3.2 + swing * 0.5);
          c.stroke();
        }
      }

      const snip = Math.abs(Math.sin(cr.snipTimer)) * 0.45;
      for (const side of [-1, 1]) {
        c.save();
        c.translate(side * 8.5, -5.2);
        c.rotate(side * (-0.35 + snip * 0.3));
        c.strokeStyle = "#ef4444";
        c.lineWidth = 2.1;
        c.beginPath();
        c.moveTo(0, 0);
        c.lineTo(side * 4.5, -4.5);
        c.stroke();
        c.fillStyle = "#f97316";
        c.beginPath();
        c.arc(side * 5.8, -6.2, 3.6, side > 0 ? 0.4 : Math.PI - 0.4, side > 0 ? Math.PI * 1.7 : Math.PI * 0.6, side < 0);
        c.fill();
        c.restore();
      }

      const shellG = c.createRadialGradient(-2, -5, 1, 0, -2, 11);
      shellG.addColorStop(0, "#fb923c");
      shellG.addColorStop(0.55, "#ef4444");
      shellG.addColorStop(1, "#b91c1c");
      c.fillStyle = shellG;
      c.beginPath();
      c.ellipse(0, -2.5, 9.6, 6.2, 0, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = "#dc2626";
      c.lineWidth = 1.4;
      c.beginPath();
      c.moveTo(-3.2, -7.2);
      c.lineTo(-4.0, -10.8);
      c.moveTo(3.2, -7.2);
      c.lineTo(4.0, -10.8);
      c.stroke();
      c.fillStyle = "#0f172a";
      c.beginPath();
      c.arc(-4.0, -11.2, 1.5, 0, Math.PI * 2);
      c.arc(4.0, -11.2, 1.5, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#ffffff";
      c.beginPath();
      c.arc(-4.4, -11.6, 0.5, 0, Math.PI * 2);
      c.arc(3.6, -11.6, 0.5, 0, Math.PI * 2);
      c.fill();
    } else if (activeCritter.kind === "turtle") {
      const tu = activeCritter;
      const diveShrink = tu.state === "diving" ? 1 - tu.diveProgress * 0.35 : 1;
      c.translate(tu.x, tu.y);
      c.scale(s * diveShrink, s * diveShrink);

      const inWater = tu.state === "swimming" || tu.state === "diving";
      if (inWater) c.globalAlpha *= 0.82;

      c.fillStyle = inWater ? "rgba(6, 72, 112, 0.22)" : "rgba(120, 76, 36, 0.25)";
      c.beginPath();
      c.ellipse(0, 2, 10, 8, 0, 0, Math.PI * 2);
      c.fill();

      const strokeAng = Math.sin(tu.flipperPhase) * 0.52;
      c.fillStyle = "#4d7c0f";
      c.save();
      c.translate(-5.5, -2.5);
      c.rotate(-0.45 + strokeAng);
      c.beginPath();
      c.ellipse(-5.2, 0, 6.2, 2.3, -0.2, 0, Math.PI * 2);
      c.fill();
      c.restore();

      c.save();
      c.translate(5.5, -2.5);
      c.rotate(0.45 - strokeAng);
      c.beginPath();
      c.ellipse(5.2, 0, 6.2, 2.3, 0.2, 0, Math.PI * 2);
      c.fill();
      c.restore();

      c.beginPath();
      c.ellipse(-4.5, 6.5, 2.8, 1.8, 0.5, 0, Math.PI * 2);
      c.ellipse(4.5, 6.5, 2.8, 1.8, -0.5, 0, Math.PI * 2);
      c.fill();

      c.fillStyle = "#65a30d";
      c.beginPath();
      c.ellipse(0, -9.2, 3.6, 4.4, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#0f172a";
      c.beginPath();
      c.arc(-2.1, -10.5, 0.85, 0, Math.PI * 2);
      c.arc(2.1, -10.5, 0.85, 0, Math.PI * 2);
      c.fill();

      const shGrad = c.createRadialGradient(-1.5, -2, 1, 0, 0, 9);
      shGrad.addColorStop(0, "#84cc16");
      shGrad.addColorStop(0.55, "#3f6212");
      shGrad.addColorStop(1, "#1a2e05");
      c.fillStyle = shGrad;
      c.beginPath();
      c.ellipse(0, 0, 6.8, 8.2, 0, 0, Math.PI * 2);
      c.fill();

      c.strokeStyle = "rgba(217, 249, 157, 0.45)";
      c.lineWidth = 0.85;
      c.beginPath();
      c.moveTo(0, -6.5);
      c.lineTo(0, 6.5);
      c.moveTo(-4.8, -1.5);
      c.lineTo(4.8, -1.5);
      c.moveTo(-4.4, 2.6);
      c.lineTo(4.4, 2.6);
      c.stroke();

      // Gentle translucent sky-blue water surface sheen washing over the turtle as it dives under!
      if (tu.state === "diving") {
        c.fillStyle = `rgba(56, 189, 248, ${(tu.diveProgress * 0.55).toFixed(2)})`;
        c.beginPath();
        c.ellipse(0, 0, 12, 11, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    c.restore();
  }

  function drawBeachTreasureObj(c, kind, glintPhase = 0) {
    if (kind === "sand_dollar") {
      // Soft ground shadow
      c.fillStyle = "rgba(104, 68, 30, 0.26)";
      c.beginPath();
      c.ellipse(1.2, 2.0, 6.8, 5.4, 0, 0, Math.PI * 2);
      c.fill();
      // Pearlescent ivory sand dollar disc
      const sdg = c.createRadialGradient(-1.5, -1.5, 0.8, 0, 0, 6.6);
      sdg.addColorStop(0, "#fffdf8");
      sdg.addColorStop(0.75, "#f3ebdb");
      sdg.addColorStop(1, "#d8cab2");
      c.fillStyle = sdg;
      c.beginPath();
      c.ellipse(0, 0, 6.6, 5.6, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "rgba(182, 164, 134, 0.55)";
      c.lineWidth = 0.8;
      c.stroke();
      // Classic 5-petal star motif etched in the center
      c.fillStyle = "rgba(164, 144, 114, 0.72)";
      for (let p = 0; p < 5; p++) {
        const a = (p * Math.PI * 2) / 5 - Math.PI / 2;
        c.save();
        c.rotate(a);
        c.beginPath();
        c.ellipse(0, -2.5, 0.9, 2.0, 0, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    } else {
      // Corked Message in a Bottle resting on the golden shore!
      c.fillStyle = "rgba(96, 62, 28, 0.25)";
      c.beginPath();
      c.ellipse(1.0, 3.4, 9.6, 3.2, 0, 0, Math.PI * 2);
      c.fill();

      // Sea-green translucent glass body
      c.fillStyle = "rgba(94, 206, 188, 0.62)";
      c.strokeStyle = "rgba(220, 252, 245, 0.78)";
      c.lineWidth = 0.9;
      c.beginPath();
      c.roundRect(-8.5, -3.6, 12.2, 7.2, 2.6);
      c.fill();
      c.stroke();

      // Bottle neck
      c.fillStyle = "rgba(94, 206, 188, 0.72)";
      c.beginPath();
      c.roundRect(3.2, -1.9, 4.6, 3.8, 1.0);
      c.fill();
      c.stroke();

      // Rolled parchment message scroll tucked inside with tiny twine tie
      c.fillStyle = "#f5e3bc";
      c.beginPath();
      c.roundRect(-6.4, -1.7, 7.8, 3.4, 1.1);
      c.fill();
      c.strokeStyle = "#b45309";
      c.lineWidth = 0.9;
      c.beginPath();
      c.moveTo(-2.5, -1.7);
      c.lineTo(-2.5, 1.7);
      c.stroke();

      // Cork stopper in the neck
      c.fillStyle = "#a16230";
      c.beginPath();
      c.roundRect(7.0, -1.5, 2.4, 3.0, 0.6);
      c.fill();

      // Glass highlight + gentle sunlit sparkle glint
      c.strokeStyle = "rgba(255, 255, 255, 0.72)";
      c.lineWidth = 1.0;
      c.beginPath();
      c.moveTo(-6.5, -2.2);
      c.lineTo(1.8, -2.2);
      c.stroke();

      const glint = Math.pow(Math.max(0, Math.sin(simTime * 2.2 + glintPhase)), 8);
      if (glint > 0.15) {
        c.fillStyle = `rgba(255, 253, 232, ${(glint * 0.9).toFixed(2)})`;
        c.beginPath();
        c.arc(-3.5, -2.5, 1.8 * glint, 0, Math.PI * 2);
        c.fill();
      }
    }
  }

  function drawHorizonShip(c, horizonY, solar) {
    if (!horizonShip) return;
    const shipX = horizonShip.xFrac * sw + parallaxX * 2.5;
    if (shipX < -60 || shipX > sw + 60) return;

    const s = Math.max(0.76, Math.min(1.08, sw / 1220));
    const bob = Math.sin(simTime * 1.05 + horizonShip.bobPhase) * 0.9;
    const pitch = Math.cos(simTime * 0.9 + horizonShip.bobPhase) * 0.018;
    const shipY = horizonY + 1.5 + bob;
    const g = solar.golden;
    const n = solar.nightness;

    c.save();

    // 1. Drifting smokestack steam/smoke puffs rising gently into the horizon sky
    for (const sp of shipSmokePuffs) {
      const t = sp.age / sp.maxAge;
      const rad = sp.r + (sp.maxR - sp.r) * Math.pow(t, 0.72);
      const fade = Math.sin(Math.min(1, t * 4.5) * Math.PI * 0.5) * (1 - t);
      const alpha = sp.alpha * fade;
      if (alpha <= 0.01) continue;
      c.fillStyle = blendThree([238, 245, 252], [250, 214, 186], [142, 168, 200], g, n, alpha);
      c.beginPath();
      c.arc(sp.x, sp.y, rad, 0, Math.PI * 2);
      c.fill();
    }

    // 2. Soft horizon wake shimmer trailing gently behind the stern
    const wakeLen = 34 * s;
    const wakeGrad = c.createLinearGradient(
      shipX - horizonShip.dir * 16 * s,
      shipY,
      shipX - horizonShip.dir * (16 * s + wakeLen),
      shipY
    );
    wakeGrad.addColorStop(0, blendThree([244, 252, 255], [255, 232, 204], [156, 198, 230], g, n, 0.56));
    wakeGrad.addColorStop(1, "rgba(255, 255, 255, 0)");
    c.strokeStyle = wakeGrad;
    c.lineWidth = 1.6 * s;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(shipX - horizonShip.dir * 14 * s, shipY + 0.8);
    c.lineTo(shipX - horizonShip.dir * (16 * s + wakeLen), shipY + 1.1);
    c.stroke();

    // 3. Distant ocean liner / steamer silhouette with atmospheric horizon haze
    c.translate(shipX, shipY);
    c.rotate(pitch);
    c.scale(horizonShip.dir * s, s);
    c.globalAlpha = 0.86;

    // Steel hull
    c.fillStyle = blendThree([38, 56, 78], [52, 42, 54], [18, 30, 48], g, n);
    c.beginPath();
    c.moveTo(-22, -4.2);
    c.lineTo(22.5, -4.6);
    c.lineTo(18.5, 0.8);
    c.lineTo(-19.5, 0.8);
    c.closePath();
    c.fill();

    // Classic red waterline boot stripe
    c.fillStyle = blendThree([164, 58, 52], [156, 62, 52], [68, 32, 40], g, n);
    c.fillRect(-19.2, -0.8, 37.8, 1.5);

    // Crisp cream-white deckhouse & bridge superstructure
    c.fillStyle = blendThree([236, 243, 250], [244, 214, 188], [110, 134, 162], g, n);
    c.fillRect(-13.5, -8.2, 24.5, 4.0);
    c.fillRect(-7.5, -11.0, 14.5, 2.9);

    // Signature smokestack funnel (crimson band + dark charcoal crown)
    c.fillStyle = blendThree([196, 68, 58], [192, 82, 56], [88, 42, 48], g, n);
    c.beginPath();
    c.moveTo(-4.8, -11.0);
    c.lineTo(-0.4, -11.0);
    c.lineTo(-1.2, -16.4);
    c.lineTo(-5.4, -16.4);
    c.closePath();
    c.fill();
    c.fillStyle = blendThree([28, 36, 48], [38, 30, 38], [14, 20, 32], g, n);
    c.fillRect(-5.4, -16.4, 4.3, 1.8);

    // Delicate fore & aft masts
    c.strokeStyle = blendThree([100, 122, 148], [134, 108, 102], [72, 92, 118], g, n);
    c.lineWidth = 0.85;
    c.beginPath();
    c.moveTo(11.5, -4.6);
    c.lineTo(11.5, -14.5);
    c.moveTo(-14.5, -4.4);
    c.lineTo(-14.5, -12.6);
    c.stroke();

    // Warm glowing porthole cabins & tiny masthead light at golden hour / night
    const lightGlow = Math.max(n, g * 0.65);
    if (lightGlow > 0.14) {
      c.fillStyle = `rgba(255, 224, 138, ${(lightGlow * 0.92).toFixed(2)})`;
      for (let p = -10; p <= 8; p += 4.5) {
        c.fillRect(p, -6.9, 1.5, 1.1);
      }
      c.fillStyle = `rgba(255, 245, 205, ${(lightGlow * 0.88).toFixed(2)})`;
      c.beginPath();
      c.arc(11.5, -14.8, 1.0, 0, Math.PI * 2);
      c.fill();
    }

    c.restore();
  }

  function drawBeachGrassTufts(c) {
    c.save();
    for (const tuft of beachGrassTufts) {
      const sway = Math.sin(simTime * 1.65 + tuft.phase) * 4.2;
      c.save();
      c.translate(tuft.x, tuft.y);
      c.scale(tuft.scale, tuft.scale);
      for (let i = 0; i < tuft.blades; i++) {
        const frac = tuft.blades > 1 ? i / (tuft.blades - 1) - 0.5 : 0;
        const h = 24 + (1 - Math.abs(frac)) * 18 + (i % 2) * 5;
        const lean = (frac * 26 + tuft.dir * 8) + sway * (0.65 + (i % 3) * 0.18);
        c.strokeStyle = i % 2 === 0 ? "#466734" : "#678242";
        c.lineWidth = 1.9 - Math.abs(frac) * 0.45;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(frac * 12, 2);
        c.quadraticCurveTo(frac * 14 + lean * 0.45, -h * 0.58, frac * 14 + lean, -h);
        c.stroke();
        // Delicate sun-bleached sea-oat tip on taller blades
        if (i % 2 === 1) {
          c.fillStyle = "#d9be7a";
          c.beginPath();
          c.ellipse(frac * 14 + lean, -h - 1.5, 1.5, 3.2, lean * 0.025, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.restore();
    }
    c.restore();
  }

  function drawMonkey(c) {
    if (!monkey) return;
    const onTrunk =
      monkey.state === "climbing" ||
      monkey.state === "picking" ||
      monkey.state === "winding" ||
      monkey.state === "cheering" ||
      monkey.state === "descending";

    let drawX = monkey.x;
    let drawY = monkey.y;
    if (onTrunk) {
      const tree = palmTrees.find((t) => t.id === monkey.treeId);
      if (!tree) return;
      const pt = getPalmTrunkPoint(tree, monkey.u, simTime);
      drawX = pt.x;
      drawY = pt.y;
    }

    const s = monkey.scale;
    const facing = monkey.facing;
    const walking =
      monkey.state === "entering_beach" ||
      monkey.state === "beach_walk" ||
      monkey.state === "beach_carry" ||
      monkey.state === "exiting_beach";
    const crouching = monkey.state === "beach_pickup";
    const admiring = monkey.state === "beach_admire";

    c.save();
    c.translate(drawX, drawY);

    // Soft sand shadow beneath the monkey whenever it's strolling/exploring on the beach
    if (!onTrunk) {
      c.fillStyle = "rgba(96, 62, 24, 0.28)";
      c.beginPath();
      c.ellipse(0, 12.5 * s, 9.5 * s, 3.2 * s, 0, 0, Math.PI * 2);
      c.fill();
    }

    c.scale(facing * s, s);

    const climbWiggle = (monkey.state === "climbing" || monkey.state === "descending")
      ? Math.sin(monkey.climbPhase) * 3.2
      : 0;
    const stride = walking ? Math.sin(monkey.walkPhase) * 5.2 : 0;
    const walkBounce = walking ? Math.abs(Math.sin(monkey.walkPhase)) * 2.6 : 0;
    const cheerHop = (monkey.state === "cheering" || admiring)
      ? Math.abs(Math.sin(monkey.climbPhase * 0.7)) * 4.2
      : 0;
    const crouchDrop = crouching ? 3.8 : 0;

    c.translate(onTrunk ? 2 : 0, -cheerHop - walkBounce + crouchDrop);
    if (crouching) {
      c.rotate(0.24);
    } else if (walking) {
      c.rotate(0.08);
    }

    // Expressive curly monkey tail
    const tailWag = Math.sin(simTime * 6.5 + (walking ? monkey.walkPhase * 0.6 : monkey.climbPhase * 0.4)) * 4.2;
    c.strokeStyle = "#6b3d1e";
    c.lineWidth = 2.6;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(-5, 5);
    c.bezierCurveTo(-15, 7 + tailWag, -20, -4 + tailWag, -14, -9 + tailWag * 0.6);
    c.stroke();

    // Back leg (striding on beach or gripping palm trunk)
    c.strokeStyle = "#5c3216";
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(-3, 5);
    if (onTrunk) {
      c.lineTo(-7, 11 - climbWiggle * 0.5);
    } else {
      c.lineTo(-2 - stride, 12.5 - Math.max(0, -stride * 0.25));
    }
    c.stroke();

    // Warm chestnut torso + tan belly
    c.fillStyle = "#7c4521";
    c.beginPath();
    c.ellipse(0, 1, 7.2, 9.2, -0.1, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#e6be92";
    c.beginPath();
    c.ellipse(2.2, 1.8, 4.2, 6.2, -0.05, 0, Math.PI * 2);
    c.fill();

    // Front leg
    c.strokeStyle = "#7c4521";
    c.lineWidth = 3.2;
    c.beginPath();
    c.moveTo(2, 6);
    if (onTrunk) {
      c.lineTo(-2, 13 + climbWiggle * 0.5);
    } else {
      c.lineTo(2 + stride, 12.5 - Math.max(0, stride * 0.25));
    }
    c.stroke();

    // Cute monkey head & round ears
    c.save();
    c.translate(1.5, -10.5);
    // Ears
    c.fillStyle = "#7c4521";
    c.beginPath();
    c.arc(-6.4, -0.5, 3.0, 0, Math.PI * 2);
    c.arc(6.0, -0.5, 3.0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#e6be92";
    c.beginPath();
    c.arc(-6.4, -0.5, 1.7, 0, Math.PI * 2);
    c.arc(6.0, -0.5, 1.7, 0, Math.PI * 2);
    c.fill();

    // Head base
    c.fillStyle = "#7c4521";
    c.beginPath();
    c.arc(0, 0, 6.6, 0, Math.PI * 2);
    c.fill();
    // Tan face mask & muzzle
    c.fillStyle = "#ecc9a1";
    c.beginPath();
    c.ellipse(1.5, 1.6, 5.0, 4.1, 0, 0, Math.PI * 2);
    c.arc(-1.2, -1.6, 2.4, 0, Math.PI * 2);
    c.arc(2.6, -1.6, 2.4, 0, Math.PI * 2);
    c.fill();
    // Expressive eyes
    c.fillStyle = "#111827";
    c.beginPath();
    c.arc(-0.5, -1.6, 1.15, 0, Math.PI * 2);
    c.arc(3.0, -1.6, 1.15, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.arc(-0.8, -2.0, 0.4, 0, Math.PI * 2);
    c.arc(2.7, -2.0, 0.4, 0, Math.PI * 2);
    c.fill();
    // Cheeky smile
    c.strokeStyle = "#5c3216";
    c.lineWidth = 1.0;
    c.beginPath();
    c.arc(1.5, 1.8, 2.2, 0.15, Math.PI - 0.15);
    c.stroke();
    c.restore();

    // Arm + held coconut / beach treasure (sand dollar or message in a bottle!)
    c.strokeStyle = "#7c4521";
    c.lineWidth = 3.1;
    c.beginPath();
    if (monkey.state === "winding") {
      // Wind-up arm pulling coconut back before tossing!
      const backAng = -0.5 - monkey.windup * 1.45;
      const hx = 2 + Math.cos(backAng) * 11;
      const hy = -4 + Math.sin(backAng) * 11;
      c.moveTo(2, -3);
      c.lineTo(hx, hy);
      c.stroke();
      if (monkey.holdingCoconut) {
        c.fillStyle = "#5c3317";
        c.beginPath();
        c.arc(hx, hy, 5.2, 0, Math.PI * 2);
        c.fill();
      }
    } else if (monkey.state === "cheering") {
      const waveY = -12 + Math.sin(monkey.climbPhase) * 3.5;
      c.moveTo(3, -3);
      c.lineTo(10, waveY);
      c.stroke();
    } else if (crouching) {
      // Reaching down to scoop up a sand dollar or message in a bottle from the sand
      c.moveTo(3, -2);
      c.lineTo(10.5, 7.5);
      c.stroke();
    } else if (admiring) {
      // Holding the discovered sand dollar or message in a bottle proudly overhead!
      const liftY = -13.5 + Math.sin(monkey.climbPhase * 0.9) * 2.0;
      c.moveTo(3, -3);
      c.lineTo(9.5, liftY);
      c.stroke();
      if (monkey.carryingTreasure) {
        c.save();
        c.translate(10.5, liftY - 2.2);
        c.scale(0.86, 0.86);
        drawBeachTreasureObj(c, monkey.carryingTreasure.kind, simTime * 1.5);
        c.restore();
      }
    } else if (!onTrunk) {
      // Swinging arm while walking along the beach (carrying treasure if found!)
      const hx = monkey.carryingTreasure ? 8.5 : 3 - stride * 0.8;
      const hy = monkey.carryingTreasure ? -2.5 : 4.5;
      c.moveTo(2.5, -2.5);
      c.lineTo(hx, hy);
      c.stroke();
      if (monkey.carryingTreasure) {
        c.save();
        c.translate(hx + 1.2, hy - 0.5);
        c.rotate(-0.18);
        c.scale(0.78, 0.78);
        drawBeachTreasureObj(c, monkey.carryingTreasure.kind, simTime);
        c.restore();
      }
    } else {
      c.moveTo(2, -3);
      c.lineTo(-4, -9 + climbWiggle * 0.6);
      c.stroke();
    }

    c.restore();
  }

  function drawPalmTree(c, tree, solar) {
    const crown = getPalmCrownPos(tree, simTime);
    const steps = 22;
    const g = solar ? solar.golden : 0;
    const n = solar ? solar.nightness : 0;
    const inwardDir = tree.side === "left" ? 1 : -1;

    // Precompute smooth organic trunk silhouette with flared root buttress & natural bark contour
    const spinePts = [];
    const leftPts = [];
    const rightPts = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const inv = 1 - u;
      const px = inv * inv * tree.baseX + 2 * inv * u * tree.ctrlX + u * u * crown.x;
      const py = inv * inv * tree.baseY + 2 * inv * u * tree.ctrlY + u * u * crown.y;

      const tx = 2 * inv * (tree.ctrlX - tree.baseX) + 2 * u * (crown.x - tree.ctrlX);
      const ty = 2 * inv * (tree.ctrlY - tree.baseY) + 2 * u * (crown.y - tree.ctrlY);
      const tlen = Math.hypot(tx, ty) || 1;
      const ux = tx / tlen;
      const uy = ty / tlen;
      const nx = -uy;
      const ny = ux;

      // Natural flared palm base + slight irregular botanical ring swell (hand-drawn feel)
      const rootFlare = Math.pow(Math.max(0, 1 - u * 4.2), 2.3) * (tree.trunkBaseW * 0.52);
      const ringUndul = Math.sin(u * Math.PI * 24 + tree.swayPhase) * (0.4 + (1 - u) * 0.42);
      const halfW = (tree.trunkBaseW * (1 - u) + tree.trunkTopW * u) * 0.5 + rootFlare * 0.5 + ringUndul;

      spinePts.push({ x: px, y: py, ux, uy, nx, ny, halfW, u });
      leftPts.push({ x: px + nx * halfW, y: py + ny * halfW });
      rightPts.push({ x: px - nx * halfW, y: py - ny * halfW });
    }

    c.save();

    // 1. Hand-painted gouache cast shadow on the beach sand (crisp warm umber silhouette, not muddy airbrush!)
    const shadowAlpha = 0.24 * (1 - n * 0.42);
    c.save();
    c.fillStyle = `rgba(98, 66, 36, ${shadowAlpha.toFixed(3)})`;
    c.beginPath();
    c.moveTo(tree.baseX - tree.trunkBaseW * 0.9, tree.baseY + 2.5);
    c.quadraticCurveTo(
      tree.baseX + inwardDir * tree.trunkBaseW * 2.2,
      tree.baseY - 1.5,
      tree.baseX + inwardDir * tree.trunkBaseW * 4.6,
      tree.baseY + 5.5
    );
    c.quadraticCurveTo(
      tree.baseX + inwardDir * tree.trunkBaseW * 2.1,
      tree.baseY + 12.0,
      tree.baseX - tree.trunkBaseW * 0.9,
      tree.baseY + 7.5
    );
    c.closePath();
    c.fill();

    // Tight grounded contact shadow right under the root collar
    c.fillStyle = `rgba(68, 42, 20, ${(0.36 * (1 - n * 0.35)).toFixed(3)})`;
    c.beginPath();
    c.ellipse(tree.baseX + inwardDir * 3, tree.baseY + 4.8, tree.trunkBaseW * 1.18, 4.4, inwardDir * 0.04, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // 2. Hand-painted cel/gouache trunk (sun-warmed driftwood umber planes + crisp botanical bark rings)
    const buildTrunkPath = () => {
      c.beginPath();
      c.moveTo(leftPts[0].x, leftPts[0].y);
      for (let i = 1; i <= steps; i++) {
        c.lineTo(leftPts[i].x, leftPts[i].y);
      }
      c.quadraticCurveTo(crown.x, crown.y - tree.trunkTopW * 0.3, rightPts[steps].x, rightPts[steps].y);
      for (let i = steps - 1; i >= 0; i--) {
        c.lineTo(rightPts[i].x, rightPts[i].y);
      }
      c.quadraticCurveTo(tree.baseX, tree.baseY + 6.5, leftPts[0].x, leftPts[0].y);
      c.closePath();
    };

    // Base sunlit driftwood-cinnamon tone
    buildTrunkPath();
    c.fillStyle = "#8e664b";
    c.fill();

    // Clip painted gouache value planes & hand-inked curved bark rings inside the trunk silhouette
    c.save();
    buildTrunkPath();
    c.clip();

    // Painterly stepped shadow plane on the outer shaded half of the trunk (distinct hand-painted form!)
    const outerPts = tree.side === "left" ? leftPts : rightPts;
    const innerPts = tree.side === "left" ? rightPts : leftPts;
    c.fillStyle = "#5f3f2d";
    c.beginPath();
    c.moveTo(outerPts[0].x, outerPts[0].y);
    for (let i = 1; i <= steps; i++) {
      c.lineTo(outerPts[i].x, outerPts[i].y);
    }
    for (let i = steps; i >= 0; i--) {
      const sp = spinePts[i];
      // Wavy hand-painted shadow terminator slightly past center
      const shift = Math.sin(i * 1.15 + tree.swayPhase) * 0.8 + sp.halfW * 0.08;
      const sx = sp.x + (tree.side === "left" ? sp.nx : -sp.nx) * shift;
      const sy = sp.y + (tree.side === "left" ? sp.ny : -sp.ny) * shift;
      c.lineTo(sx, sy);
    }
    c.closePath();
    c.fill();

    // Warm sunlit honey-ochre highlight band painted cleanly along the bay-facing edge
    c.fillStyle = "#b58d6b";
    c.beginPath();
    c.moveTo(innerPts[0].x, innerPts[0].y);
    for (let i = 1; i <= steps; i++) {
      c.lineTo(innerPts[i].x, innerPts[i].y);
    }
    for (let i = steps; i >= 0; i--) {
      const sp = spinePts[i];
      const bx = sp.x + (tree.side === "left" ? -sp.nx : sp.nx) * (sp.halfW * 0.56);
      const by = sp.y + (tree.side === "left" ? -sp.ny : sp.ny) * (sp.halfW * 0.56);
      c.lineTo(bx, by);
    }
    c.closePath();
    c.fill();

    // Hand-drawn curved elliptical bark-ring scars (slight organic spacing & weight variation)
    for (let i = 1; i < steps; i++) {
      const sp = spinePts[i];
      const lp = leftPts[i];
      const rp = rightPts[i];
      const jitter = Math.sin(i * 2.7 + tree.swayPhase) * 1.1;
      const bow = sp.halfW * 0.46;
      const ctrlX = sp.x - sp.ux * (bow + jitter);
      const ctrlY = sp.y - sp.uy * (bow + jitter);

      // Subtle shaded collar step right below the bark ring
      if (i % 2 === 0) {
        c.strokeStyle = "rgba(52, 31, 19, 0.24)";
        c.lineWidth = Math.max(1.4, 2.2 - sp.u * 0.8);
        c.beginPath();
        c.moveTo(lp.x - sp.ux * 0.9, lp.y - sp.uy * 0.9);
        c.quadraticCurveTo(ctrlX - sp.ux * 1.1, ctrlY - sp.uy * 1.1, rp.x - sp.ux * 0.9, rp.y - sp.uy * 0.9);
        c.stroke();
      }

      // Crisp warm-sepia ink ring line
      c.strokeStyle = "rgba(56, 34, 20, 0.42)";
      c.lineWidth = Math.max(0.95, 1.35 - sp.u * 0.35);
      c.beginPath();
      c.moveTo(lp.x, lp.y);
      c.quadraticCurveTo(ctrlX, ctrlY, rp.x, rp.y);
      c.stroke();

      // Short sunlit gouache dab on the sunny half of the ring lip
      c.strokeStyle = "rgba(236, 204, 162, 0.30)";
      c.lineWidth = 0.95;
      c.beginPath();
      c.moveTo(ctrlX + sp.ux * 1.4, ctrlY + sp.uy * 1.4);
      c.lineTo(innerPts[i].x + sp.ux * 1.4, innerPts[i].y + sp.uy * 1.4);
      c.stroke();
    }

    // Grounded dark root-base shadow wash where the trunk rises out of the sand
    const baseShadeGrad = c.createLinearGradient(tree.baseX, tree.baseY + 6, spinePts[5].x, spinePts[5].y);
    baseShadeGrad.addColorStop(0, "rgba(44, 26, 14, 0.46)");
    baseShadeGrad.addColorStop(0.55, "rgba(56, 34, 18, 0.16)");
    baseShadeGrad.addColorStop(1, "rgba(56, 34, 18, 0)");
    c.fillStyle = baseShadeGrad;
    c.fillRect(
      Math.min(tree.baseX, crown.x) - 60,
      Math.min(tree.baseY, crown.y) - 20,
      Math.abs(crown.x - tree.baseX) + 120,
      Math.abs(tree.baseY - crown.y) + 50
    );

    // Canopy overhang cast shadow darkening the upper trunk tucked under the fronds & coconuts
    const topRef = spinePts[Math.max(0, steps - 5)];
    const crownShadeGrad = c.createLinearGradient(crown.x, crown.y, topRef.x, topRef.y);
    crownShadeGrad.addColorStop(0, "rgba(26, 38, 22, 0.56)");
    crownShadeGrad.addColorStop(0.6, "rgba(38, 30, 18, 0.18)");
    crownShadeGrad.addColorStop(1, "rgba(38, 30, 18, 0)");
    c.fillStyle = crownShadeGrad;
    c.fillRect(
      Math.min(tree.baseX, crown.x) - 60,
      Math.min(tree.baseY, crown.y) - 20,
      Math.abs(crown.x - tree.baseX) + 120,
      Math.abs(tree.baseY - crown.y) + 50
    );

    c.restore();

    // Subtle hand-inked botanical contour outline along the shaded side of the trunk
    c.strokeStyle = "rgba(52, 31, 18, 0.42)";
    c.lineWidth = 1.25;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(outerPts[0].x, outerPts[0].y);
    for (let i = 1; i <= steps; i++) {
      c.lineTo(outerPts[i].x, outerPts[i].y);
    }
    c.stroke();

    // 3. Hand-painted beachfront sand mound anchoring the root base into the dune
    const bermCol = blendThree([216, 182, 128], [190, 142, 98], [82, 82, 80], g, n);
    const bermHi = blendThree([234, 206, 158], [212, 166, 118], [96, 96, 94], g, n);
    const bermW = tree.trunkBaseW * 1.46;
    c.fillStyle = bermCol;
    c.beginPath();
    c.moveTo(tree.baseX - bermW, tree.baseY + 7);
    c.quadraticCurveTo(tree.baseX - bermW * 0.25, tree.baseY - 2.2, tree.baseX + bermW * 0.15, tree.baseY + 0.5);
    c.quadraticCurveTo(tree.baseX + bermW * 0.65, tree.baseY + 2.5, tree.baseX + bermW, tree.baseY + 7);
    c.quadraticCurveTo(tree.baseX, tree.baseY + 11.2, tree.baseX - bermW, tree.baseY + 7);
    c.closePath();
    c.fill();

    c.fillStyle = bermHi;
    c.beginPath();
    c.moveTo(tree.baseX - bermW * 0.65, tree.baseY + 4.8);
    c.quadraticCurveTo(tree.baseX - bermW * 0.1, tree.baseY - 0.8, tree.baseX + bermW * 0.55, tree.baseY + 4.4);
    c.quadraticCurveTo(tree.baseX, tree.baseY + 5.8, tree.baseX - bermW * 0.65, tree.baseY + 4.8);
    c.closePath();
    c.fill();

    // Small organic tufts of dune grass growing right out of the root collar
    const baseTuftSway = Math.sin(simTime * 1.65 + tree.swayPhase) * 1.5;
    c.strokeStyle = "#486933";
    c.lineWidth = 1.6;
    c.lineCap = "round";
    for (let b = -1; b <= 1; b++) {
      const bx = tree.baseX + b * (tree.trunkBaseW * 0.54) + (b === 0 ? 2 : 0);
      const by = tree.baseY + 5.4;
      c.beginPath();
      c.moveTo(bx, by);
      c.quadraticCurveTo(bx + b * 4.5 + baseTuftSway * 0.4, by - 6.8, bx + b * 7.5 + baseTuftSway, by - 12.0 + Math.abs(b) * 1.5);
      c.stroke();
    }

    // 4. Hand-Illustrated Painterly Palm Fronds (asymmetrical curated silhouettes + warm sun-baked olive/sage gouache!)
    // Avoids repeating mathematical football ovals — instead paints bold sweeping slit palm blades with organic wind gaps!
    const drawPainterlyFrond = (baseAngle, ang, len, droop, seedIdx, bladeScale, shadeCol, bodyCol, hiCol, ribCol) => {
      const midX = crown.x + Math.cos(ang) * len * 0.52;
      const midY = crown.y + Math.sin(ang) * len * 0.52 - len * 0.16;
      const tipX = crown.x + Math.cos(ang) * len;
      const tipY = crown.y + Math.sin(ang) * len + len * droop;

      // Lock upper leaflet side to the frond's fixed rest direction so wind sway near vertical NEVER flips leaves!
      const frondSide = Math.cos(baseAngle) >= 0 ? -1 : 1;

      // Deterministic organic per-blade variation (so each frond looks hand-sketched, never robotic)
      const jitter = (n) => Math.sin(seedIdx * 11.7 + n * 4.3) * 0.16;

      c.save();

      // Lower drooping shaded palm fingers (hanging naturally with gravity beneath the curved rachis)
      const lowerCount = 11;
      for (let k = 1; k <= lowerCount; k++) {
        // Occasional small wind-split gap for organic hand-drawn rhythm
        if ((k === 5 && seedIdx % 3 === 0) || (k === 8 && seedIdx % 4 === 1)) continue;
        const u = k / (lowerCount + 1);
        const inv = 1 - u;
        const sx = inv * inv * crown.x + 2 * inv * u * midX + u * u * tipX;
        const sy = inv * inv * crown.y + 2 * inv * u * midY + u * u * tipY;
        const tx = 2 * inv * (midX - crown.x) + 2 * u * (tipX - midX);
        const ty = 2 * inv * (midY - crown.y) + 2 * u * (tipY - midY);
        const localAng = Math.atan2(ty, tx);
        const env = Math.sin(Math.pow(u, 0.82) * Math.PI);
        const lLen = env * (27 * bladeScale * (len / 94)) * (1 + jitter(k));
        if (lLen < 4.5) continue;

        // Droop downward + sweep slightly along frond tip
        const dirX = Math.cos(localAng) * 0.42;
        const dirY = Math.sin(localAng) * 0.35 + 0.92;
        const dLen = Math.hypot(dirX, dirY) || 1;
        const dx = dirX / dLen;
        const dy = dirY / dLen;
        const lx = sx + dx * lLen;
        const ly = sy + dy * lLen;
        const w = Math.max(2.6, lLen * 0.20);

        c.fillStyle = u < 0.32 ? shadeCol : (k % 3 === 0 ? bodyCol : shadeCol);
        c.beginPath();
        c.moveTo(sx - Math.cos(localAng) * 2.2, sy - Math.sin(localAng) * 2.2);
        c.quadraticCurveTo((sx + lx) * 0.5 + dy * w, (sy + ly) * 0.5 - dx * w, lx, ly);
        c.quadraticCurveTo((sx + lx) * 0.5 - dy * w * 0.4, (sy + ly) * 0.5 + dx * w * 0.4, sx + Math.cos(localAng) * 2.5, sy + Math.sin(localAng) * 2.5);
        c.closePath();
        c.fill();
      }

      // Upper sunlit overarching palm fingers (warmer olive & sunlit chartreuse-sage gouache)
      const upperCount = 10;
      for (let k = 1; k <= upperCount; k++) {
        if (k === 6 && seedIdx % 2 === 1) continue;
        const u = k / (upperCount + 1);
        const inv = 1 - u;
        const sx = inv * inv * crown.x + 2 * inv * u * midX + u * u * tipX;
        const sy = inv * inv * crown.y + 2 * inv * u * midY + u * u * tipY;
        const tx = 2 * inv * (midX - crown.x) + 2 * u * (tipX - midX);
        const ty = 2 * inv * (midY - crown.y) + 2 * u * (tipY - midY);
        const localAng = Math.atan2(ty, tx);
        const env = Math.sin(Math.pow(u, 0.85) * Math.PI);
        const lLen = env * (23 * bladeScale * (len / 94)) * (1 + jitter(k + 19));
        if (lLen < 4.5) continue;

        const perp = localAng + Math.PI * 0.5 * frondSide;
        const dirX = Math.cos(perp) * 0.76 + Math.cos(localAng) * 0.52;
        const dirY = Math.sin(perp) * 0.76 + Math.sin(localAng) * 0.52 + 0.16;
        const dLen = Math.hypot(dirX, dirY) || 1;
        const dx = dirX / dLen;
        const dy = dirY / dLen;
        const lx = sx + dx * lLen;
        const ly = sy + dy * lLen + lLen * 0.16;
        const w = Math.max(2.5, lLen * 0.21);

        c.fillStyle = u < 0.25 ? shadeCol : (k % 3 === 1 ? hiCol : bodyCol);
        c.beginPath();
        c.moveTo(sx - Math.cos(localAng) * 2.0, sy - Math.sin(localAng) * 2.0);
        c.quadraticCurveTo((sx + lx) * 0.5 - dy * w, (sy + ly) * 0.5 + dx * w, lx, ly);
        c.quadraticCurveTo((sx + lx) * 0.5 + dy * w * 0.45, (sy + ly) * 0.5 - dx * w * 0.45, sx + Math.cos(localAng) * 2.4, sy + Math.sin(localAng) * 2.4);
        c.closePath();
        c.fill();
      }

      // Painterly curved midrib spine (botanical dark-olive anchor shifting into sunlit sage-gold)
      c.strokeStyle = ribCol;
      c.lineWidth = Math.max(1.8, 2.4 * bladeScale);
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(crown.x, crown.y);
      c.quadraticCurveTo(midX, midY, tipX, tipY);
      c.stroke();

      c.restore();
    };

    // Curated asymmetrical hand-composed frond layouts (top fronds angled clearly off vertical so leaves never flip)
    const backFronds = tree.frondCount >= 9
      ? [
          { a: -2.92, l: 0.94, d: 0.44 },
          { a: -2.28, l: 0.88, d: 0.36 },
          { a: -1.26, l: 0.86, d: 0.32 },
          { a: -0.58, l: 0.95, d: 0.38 },
          { a: 0.28, l: 0.90, d: 0.46 }
        ]
      : [
          { a: -2.85, l: 0.92, d: 0.44 },
          { a: -1.96, l: 0.86, d: 0.34 },
          { a: -0.82, l: 0.90, d: 0.38 },
          { a: 0.22, l: 0.86, d: 0.45 }
        ];

    const frontFronds = tree.frondCount >= 9
      ? [
          { a: -3.08, l: 0.84, d: 0.50, hi: false },
          { a: -2.62, l: 1.04, d: 0.42, hi: true },
          { a: -2.06, l: 0.92, d: 0.32, hi: false },
          { a: -1.80, l: 0.80, d: 0.28, hi: true },
          { a: -1.04, l: 0.96, d: 0.30, hi: true },
          { a: -0.34, l: 1.02, d: 0.40, hi: false },
          { a: 0.12, l: 0.92, d: 0.46, hi: true },
          { a: 0.52, l: 0.76, d: 0.52, hi: false }
        ]
      : [
          { a: -2.96, l: 0.86, d: 0.48, hi: false },
          { a: -2.35, l: 0.98, d: 0.38, hi: true },
          { a: -1.82, l: 0.84, d: 0.30, hi: true },
          { a: -0.78, l: 0.94, d: 0.34, hi: false },
          { a: -0.14, l: 0.96, d: 0.42, hi: true },
          { a: 0.40, l: 0.80, d: 0.50, hi: false }
        ];

    // Layer 1: Deep shaded pine-olive rear fronds
    for (let f = 0; f < backFronds.length; f++) {
      const bf = backFronds[f];
      const sway = Math.sin(simTime * 1.25 + tree.swayPhase + f * 1.15) * 0.06;
      drawPainterlyFrond(
        bf.a,
        bf.a + sway,
        tree.frondLen * bf.l,
        bf.d,
        f + 3,
        1.04,
        "#1f361d",
        "#2f4d28",
        "#426534",
        "#4c6936"
      );
    }

    // Crisp hand-painted crown heart foliage cluster (no blurry radial circle!)
    c.fillStyle = "#22391f";
    c.beginPath();
    c.ellipse(crown.x, crown.y + 3, tree.trunkTopW * 1.55, tree.trunkTopW * 1.15, 0, 0, Math.PI * 2);
    c.fill();

    // Layer 2: Hand-painted coconuts tucked under the canopy
    if (tree.isCoconutTree && tree.coconuts) {
      for (const hc of tree.coconuts) {
        if (!hc.ripe) continue;
        const wig = hc.wiggle > 0 ? Math.sin(simTime * 38) * 2.8 : 0;
        const cx = crown.x + hc.ox + wig;
        const cy = crown.y + hc.oy;
        c.fillStyle = "#5c3924";
        c.beginPath();
        c.arc(cx, cy, hc.r, 0, Math.PI * 2);
        c.fill();
        // Warm gouache sunlit crescent on upper-left of coconut
        c.fillStyle = "#8a5c3c";
        c.beginPath();
        c.arc(cx - hc.r * 0.22, cy - hc.r * 0.22, hc.r * 0.56, 0, Math.PI * 2);
        c.fill();
        c.fillStyle = "#3f5b28";
        c.beginPath();
        c.ellipse(cx, cy - hc.r * 0.72, hc.r * 0.44, 1.9, 0, 0, Math.PI * 2);
        c.fill();
      }
    }

    // Layer 3: Sunlit olive-sage & warm chartreuse foreground fronds
    for (let f = 0; f < frontFronds.length; f++) {
      const ff = frontFronds[f];
      const sway = Math.sin(simTime * 1.45 + tree.swayPhase + f * 0.85) * 0.075;
      drawPainterlyFrond(
        ff.a,
        ff.a + sway,
        tree.frondLen * ff.l,
        ff.d,
        f + 21,
        1.0,
        ff.hi ? "#305028" : "#274322",
        ff.hi ? "#56793e" : "#446632",
        ff.hi ? "#8fa855" : "#708e45",
        ff.hi ? "#a8b86a" : "#7c9650"
      );
    }

    c.restore();
  }

  function drawCoastalBushes(c) {
    // Hand-drawn sweeping tropical fern & coastal sea-grape leaves (replaces geometric ovals!)
    const drawCornerFoliage = (anchorX, anchorY, dir) => {
      const breeze = Math.sin(simTime * 1.35 + (dir > 0 ? 0.3 : 2.1)) * 2.4;
      c.save();
      c.translate(anchorX, anchorY);

      const drawTropicalLeaf = (ox, oy, ang, len, wid, col, veinCol) => {
        const a = ang + breeze * 0.012;
        const tipX = ox + Math.cos(a) * len;
        const tipY = oy + Math.sin(a) * len;
        const nx = -Math.sin(a);
        const ny = Math.cos(a);
        const mx = (ox + tipX) * 0.5;
        const my = (oy + tipY) * 0.5;

        c.fillStyle = col;
        c.beginPath();
        c.moveTo(ox, oy);
        c.quadraticCurveTo(mx + nx * wid, my + ny * wid, tipX, tipY);
        c.quadraticCurveTo(mx - nx * wid * 0.85, my - ny * wid * 0.85, ox, oy);
        c.closePath();
        c.fill();

        c.strokeStyle = veinCol;
        c.lineWidth = 1.1;
        c.lineCap = "round";
        c.beginPath();
        c.moveTo(ox, oy);
        c.quadraticCurveTo(mx + nx * wid * 0.12, my + ny * wid * 0.12, tipX - Math.cos(a) * 4, tipY - Math.sin(a) * 4);
        c.stroke();
      };

      const baseAng = dir > 0 ? -Math.PI * 0.25 : -Math.PI * 0.75;
      // Back shaded broad coastal leaves
      drawTropicalLeaf(dir * 2, 4, baseAng - dir * 0.65, 58, 17, "#21381f", "#34522d");
      drawTropicalLeaf(dir * 18, 6, baseAng - dir * 0.22, 64, 18, "#294525", "#3f6234");
      drawTropicalLeaf(dir * 38, 8, baseAng + dir * 0.18, 54, 15, "#264123", "#3a5b31");
      drawTropicalLeaf(dir * 58, 10, baseAng + dir * 0.42, 42, 12, "#2f4e29", "#4b703a");

      // Sunlit front arching sage-olive leaves
      drawTropicalLeaf(dir * 6, 2, baseAng - dir * 0.48, 48, 13, "#496c37", "#7e9b52");
      drawTropicalLeaf(dir * 26, 4, baseAng - dir * 0.04, 50, 14, "#5a7d41", "#92ab5d");
      drawTropicalLeaf(dir * 48, 7, baseAng + dir * 0.28, 38, 11, "#4e703a", "#859f54");

      // Hand-painted warm coral-terracotta hibiscus blooms (painterly organic petals)
      const blooms = [
        { x: dir * 22 + breeze * 0.45, y: -22, r: 5.2, col: "#d6684f" },
        { x: dir * 48 + breeze * 0.55, y: -11, r: 4.4, col: "#e09056" },
        { x: dir * 13 + breeze * 0.35, y: -9, r: 4.1, col: "#de8678" }
      ];
      for (let bi = 0; bi < blooms.length; bi++) {
        const fl = blooms[bi];
        c.fillStyle = fl.col;
        for (let p = 0; p < 5; p++) {
          const a = (p * Math.PI * 2) / 5 + bi * 0.7;
          const px = fl.x + Math.cos(a) * fl.r * 0.68;
          const py = fl.y + Math.sin(a) * fl.r * 0.68;
          c.beginPath();
          c.ellipse(px, py, fl.r * 0.62, fl.r * 0.46, a, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = "#f2d68a";
        c.beginPath();
        c.arc(fl.x, fl.y, 1.55, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    };

    drawCornerFoliage(0, sh, 1);
    drawCornerFoliage(sw, sh, -1);
  }

  function drawCoconutObj(c, x, y, r, rot) {
    c.save();
    c.translate(x, y);
    c.rotate(rot);
    const cg = c.createRadialGradient(-1.5, -1.5, 1, 0, 0, r);
    cg.addColorStop(0, "#a16230");
    cg.addColorStop(0.65, "#5c3317");
    cg.addColorStop(1, "#3b1e0c");
    c.fillStyle = cg;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "#291407";
    c.beginPath();
    c.arc(-1.8, -1.4, 1.0, 0, Math.PI * 2);
    c.arc(1.7, -1.5, 1.0, 0, Math.PI * 2);
    c.arc(0.0, 1.3, 1.1, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawFloatingCoconuts(c) {
    for (const fc of floatingCoconuts) {
      if (fc.alpha <= 0.01) continue;
      const waterY = fc.surfaceY + Math.sin(simTime * 2.4 + fc.bobPhase) * 1.4;
      const cocoY = waterY + fc.depth;

      c.save();
      c.globalAlpha = fc.alpha;

      // Subtle underwater submerged tint/shadow beneath the waterline
      c.fillStyle = "rgba(8, 56, 86, 0.28)";
      c.beginPath();
      c.ellipse(fc.x, waterY + 2.4, fc.r * 1.05, 3.0, 0, 0, Math.PI * 2);
      c.fill();

      // Clip above the water surface line so the lower half stays authentically submerged as it bobs/sinks
      c.save();
      c.beginPath();
      c.rect(fc.x - fc.r * 2.2, waterY - fc.r * 2.6, fc.r * 4.4, fc.r * 2.6 + 1.4);
      c.clip();
      drawCoconutObj(c, fc.x, cocoY, fc.r, fc.rot);
      c.restore();

      // Translucent submerged lower tint visible through clear shallow turquoise water
      if (fc.depth < fc.r * 1.5) {
        c.save();
        c.globalAlpha = fc.alpha * 0.34;
        c.beginPath();
        c.rect(fc.x - fc.r * 2.2, waterY + 1.2, fc.r * 4.4, fc.r * 2.4);
        c.clip();
        drawCoconutObj(c, fc.x, cocoY, fc.r, fc.rot);
        c.restore();
      }

      // Glistening foam waterline ring hugging the floating coconut
      const ringScale = fc.sinking ? Math.max(0.2, 1 - fc.sinkProgress * 0.85) : 1;
      c.strokeStyle = `rgba(240, 253, 255, ${(0.76 * ringScale).toFixed(2)})`;
      c.lineWidth = 1.4;
      c.beginPath();
      c.ellipse(fc.x, waterY + 1.2, fc.r * 1.15 * ringScale, 2.4 * ringScale, 0, 0, Math.PI * 2);
      c.stroke();

      c.restore();
    }
  }

  function drawCoconutsAndPuffs(c) {
    for (const p of sandPuffs) {
      c.save();
      c.globalAlpha = Math.max(0, p.life / p.maxLife);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    for (const tc of thrownCoconuts) {
      drawCoconutObj(c, tc.x, tc.y, tc.r, tc.rot);
    }

    for (const co of fallingCoconuts) {
      c.save();
      c.globalAlpha = co.alpha;

      const heightAbove = Math.max(0, co.groundY - co.y);
      if (heightAbove < 85) {
        const sFactor = 1 - heightAbove / 85;
        c.fillStyle = `rgba(92, 58, 24, ${(0.34 * sFactor).toFixed(2)})`;
        c.beginPath();
        c.ellipse(co.x, co.groundY + co.r * 0.72, co.r * (0.7 + 0.45 * sFactor), 2.5, 0, 0, Math.PI * 2);
        c.fill();
      }
      drawCoconutObj(c, co.x, co.y, co.r, co.rot);
      c.restore();
    }
  }

  function drawSunlitMotes(c) {
    c.save();
    for (const m of sprayMotes) {
      const pulse = 0.65 + 0.35 * Math.sin(simTime * 2.1 + m.phase);
      c.fillStyle = m.warm
        ? `rgba(255, 247, 205, ${(m.alpha * pulse).toFixed(3)})`
        : `rgba(224, 242, 254, ${(m.alpha * pulse).toFixed(3)})`;
      c.beginPath();
      c.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function renderFrame(ts) {
    if (!active) return;
    rafId = requestAnimationFrame(renderFrame);

    if (document.hidden) {
      lastFrameTs = ts;
      return;
    }

    if (!ensureCanvas()) return;

    const dt = lastFrameTs ? Math.min(0.05, (ts - lastFrameTs) / 1000) : 0.016;
    lastFrameTs = ts;

    updateSimulation(reducedMotion ? dt * 0.25 : dt);

    const horizonY = getHorizonY();
    const solar = getSolarState();
    bgCtx.clearRect(0, 0, sw, sh);

    drawSkyAndSun(bgCtx, horizonY, solar);
    drawOcean(bgCtx, horizonY, solar);
    drawHorizonShip(bgCtx, horizonY, solar);
    drawMooredBoats(bgCtx, solar);
    drawSeal(bgCtx);
    drawSeagulls(bgCtx);
    drawBeachfrontSandAndShoreSurf(bgCtx, solar);
    drawFloatingCoconuts(bgCtx);
    drawSandcastle(bgCtx);
    drawActiveCritter(bgCtx);
    for (const tree of palmTrees) {
      drawPalmTree(bgCtx, tree, solar);
    }
    drawMonkey(bgCtx);
    drawCoastalBushes(bgCtx);
    drawBeachGrassTufts(bgCtx);
    drawCoconutsAndPuffs(bgCtx);

    // Subtle atmospheric twilight/moonlit veil over foliage & beach props at dusk/night
    if (solar.nightness > 0.04) {
      bgCtx.save();
      const veilGrad = bgCtx.createLinearGradient(0, 0, 0, sh);
      veilGrad.addColorStop(0, `rgba(6, 18, 38, ${(solar.nightness * 0.14).toFixed(3)})`);
      veilGrad.addColorStop(0.55, `rgba(8, 22, 46, ${(solar.nightness * 0.24).toFixed(3)})`);
      veilGrad.addColorStop(1, `rgba(6, 18, 38, ${(solar.nightness * 0.42).toFixed(3)})`);
      bgCtx.fillStyle = veilGrad;
      bgCtx.fillRect(0, 0, sw, sh);
      bgCtx.restore();
    }

    drawSunlitMotes(bgCtx);

    // Subtle print tooth over ocean, beach, and palms ONLY — keeps the sky 100% crisp and spotless
    const grain = ensurePaperGrainPattern(bgCtx);
    if (grain) {
      bgCtx.save();
      bgCtx.globalAlpha = 0.14;
      bgCtx.fillStyle = grain;
      bgCtx.fillRect(0, horizonY, sw, Math.max(0, sh - horizonY));
      bgCtx.restore();
    }
  }

  function attachObserver() {
    if (resizeObserver || typeof ResizeObserver === "undefined") return;
    const mainEl = document.getElementById("main-view");
    const stageEl = document.getElementById("lyrics-stage");
    resizeObserver = new ResizeObserver(() => {
      if (active) ensureCanvas();
    });
    if (mainEl) resizeObserver.observe(mainEl);
    if (stageEl) resizeObserver.observe(stageEl);
  }

  function detachObserver() {
    if (resizeObserver) {
      resizeObserver.disconnect();
      resizeObserver = null;
    }
  }

  function start() {
    if (active) {
      ensureCanvas();
      return;
    }
    reducedMotion = checkReducedMotion();
    if (!ensureCanvas()) return;
    active = true;
    lastFrameTs = 0;
    bgCanvas.classList.add("active");
    if (fgCanvas) fgCanvas.classList.remove("active");
    attachObserver();
    syncTopBarReadout(true);
    if (weatherRegion) refreshWeather();
    rafId = requestAnimationFrame(renderFrame);
  }

  function stop() {
    detachObserver();
    if (!active) {
      if (fgCanvas) fgCanvas.classList.remove("active");
      if (bgCanvas) {
        bgCanvas.classList.remove("active");
        bgCanvas.classList.remove("in-stage");
      }
      return;
    }
    active = false;
    inStageMode = false;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    fallingCoconuts = [];
    thrownCoconuts = [];
    floatingCoconuts = [];
    sandPuffs = [];
    waterRipples = [];
    waterSplashes = [];
    turtleTracks = [];
    shipSmokePuffs = [];
    seal = null;
    activeCritter = null;
    monkey = null;
    syncTopBarReadout(false);
    if (fgCanvas && fgCtx) {
      fgCtx.clearRect(0, 0, sw, sh);
      fgCanvas.classList.remove("active");
    }
    if (bgCanvas && bgCtx) {
      bgCtx.clearRect(0, 0, sw, sh);
      bgCanvas.classList.remove("active");
      bgCanvas.classList.remove("in-stage");
    }
  }

  function syncTheme(themeName) {
    if (themeName === "IslandLife") start();
    else stop();
  }

  function rescan() {
    if (active) ensureCanvas();
  }

  window.addEventListener("resize", () => {
    if (active) ensureCanvas();
  });

  window.addEventListener(
    "mousemove",
    (e) => {
      if (!active) return;
      mouseX = e.clientX - rectLeft;
      mouseY = e.clientY - rectTop;
      targetParallaxX = sw > 0 ? Math.max(-1, Math.min(1, (mouseX / sw - 0.5) * 2)) : 0;
    },
    { passive: true }
  );

  // Playful Easter eggs when clicking open beach areas (never intercepts UI buttons/cards)
  window.addEventListener("click", (e) => {
    if (!active) return;
    if (
      e.target &&
      typeof e.target.closest === "function" &&
      e.target.closest(
        "button, a, input, select, textarea, .card, .media-card, .qp-row, .explore-spot-card, .track-row, .nav-item, .playlist-item, .mood-chip, .search-pill, .transport-bar, .launcher-inner, .platform-card, .modal-box, .stage-pill-group, .stage-drawer, .stage-hud"
      )
    ) {
      return;
    }
    const lx = e.clientX - rectLeft;
    const ly = e.clientY - rectTop;
    if (lx < 0 || ly < 0 || lx > sw || ly > sh) return;

    const solar = getSolarState();
    // Click near the sandcastle to immediately send a crab or baby turtle (daytime only!)
    if (!solar.animalsRest && castle && Math.hypot(lx - castle.x, ly - castle.y) < 55) {
      if (castle.state === "standing" && !activeCritter) spawnBeachCritter();
      return;
    }
    // Click near either coconut palm crown to drop a coconut, or near trunk base to summon the monkey (daytime only!)
    for (const tree of palmTrees) {
      if (!tree.isCoconutTree) continue;
      const crown = getPalmCrownPos(tree, simTime);
      if (Math.hypot(lx - crown.x, ly - crown.y) < 88) {
        triggerCoconutDrop(tree, true);
        return;
      }
      if (!solar.animalsRest && !monkey && Math.hypot(lx - tree.baseX, ly - tree.baseY) < 75) {
        spawnMonkey(tree);
        return;
      }
    }
    // Click open bay water to summon the harbor seal (daytime only!)
    const horizonY = getHorizonY();
    if (!solar.animalsRest && !seal && ly > horizonY + 14 && ly < sh * 0.70) {
      spawnSeal(lx, ly);
    }
  });

  window.FreqIslandLife = {
    syncTheme,
    syncWeatherRegion,
    start,
    stop,
    rescan,
    dropCoconut: () => triggerCoconutDrop(null, true),
    triggerCritter: () => spawnBeachCritter(),
    triggerMonkey: () => spawnMonkey(),
    getSolarState,
    setCycleOffsetSec: (sec) => {
      cycleOffsetSec = Number(sec) || 0;
      lastHudKey = "";
      if (active) syncTopBarReadout(true);
    }
  };
})();
