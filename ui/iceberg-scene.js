(() => {
  // ================= FREQ GENRE ICEBERG — ILLUSTRATED LIVING OCEAN SCENE =================
  // Hand-crafted painterly canvas illustration matching FREQ's Island Life art direction:
  //   - Sunlit coastal-arctic sky, drifting clouds, gliding seagulls & floating music notes
  //   - Monumental faceted iceberg rising above a shimmering animated waterline
  //   - Seamless depth transition (NO harsh dividing lines) from sunlit turquoise to abyssal trench
  //   - Depth-accurate sea life: shallow fish school, mid-depth sea turtle & glowing jellyfish,
  //     deep-water giant squid, abyssal anglerfish with glowing lure, and sunken seabed skeleton

  let activeCanvas = null;
  let ctx = null;
  let resizeObserver = null;
  let rafId = null;
  let dpr = 1;
  let sw = 0;
  let sh = 0;
  let simTime = 0;
  let lastTs = 0;
  let reducedMotion = false;
  let paperGrain = null;

  let clouds = [];
  let gulls = [];
  let fishSchool = [];
  let jellyfish = [];
  let bubbles = [];
  let plankton = [];
  let notes = [];
  let turtle = null;
  let squid = null;
  let angler = null;
  let seaMonster = null;

  function clamp01(v) {
    return Math.max(0, Math.min(1, v));
  }

  function ensurePaperGrain(c) {
    if (paperGrain !== null) return paperGrain;
    try {
      const tile = document.createElement("canvas");
      tile.width = 128;
      tile.height = 128;
      const tctx = tile.getContext("2d");
      if (!tctx) {
        paperGrain = false;
        return null;
      }
      let seed = 418923;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      for (let i = 0; i < 520; i++) {
        const x = rand() * 128;
        const y = rand() * 128;
        const a = 0.02 + rand() * 0.04;
        tctx.fillStyle = rand() > 0.35
          ? `rgba(255, 252, 245, ${a.toFixed(3)})`
          : `rgba(140, 185, 220, ${(a * 0.6).toFixed(3)})`;
        tctx.fillRect(x, y, 1, 1);
      }
      paperGrain = c.createPattern(tile, "repeat") || false;
      return paperGrain || null;
    } catch {
      paperGrain = false;
      return null;
    }
  }

  function initEntities() {
    // Deterministic seeded PRNG so the scene composition is balanced & thoughtful every time
    let seed = 90217;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };

    clouds = [
      { xFrac: 0.14, yFrac: 0.065, scale: 0.95, speed: 5.5, puffs: 4, alpha: 0.72 },
      { xFrac: 0.48, yFrac: 0.042, scale: 0.74, speed: 3.8, puffs: 3, alpha: 0.56 },
      { xFrac: 0.80, yFrac: 0.088, scale: 1.05, speed: 4.8, puffs: 4, alpha: 0.68 },
      { xFrac: 0.95, yFrac: 0.135, scale: 0.64, speed: 6.2, puffs: 3, alpha: 0.46 }
    ];

    gulls = [
      { xFrac: 0.24, yFrac: 0.095, dir: 1, speed: 14, scale: 0.92, phase: 0.4 },
      { xFrac: 0.31, yFrac: 0.072, dir: 1, speed: 11, scale: 0.72, phase: 2.1 },
      { xFrac: 0.74, yFrac: 0.115, dir: -1, speed: 13, scale: 0.84, phase: 4.0 }
    ];

    // Cohesive school of fish strictly in the sunlit shallow band (27% - 37% depth)
    fishSchool = [];
    const schoolCount = 11;
    for (let i = 0; i < schoolCount; i++) {
      const col = i % 4;
      const row = Math.floor(i / 4);
      fishSchool.push({
        ox: (col - 1.5) * 26 + (rand() - 0.5) * 14,
        oy: (row - 1) * 15 + (rand() - 0.5) * 9,
        size: 6.5 + rand() * 3.8,
        phase: rand() * Math.PI * 2,
        tint: i % 3
      });
    }

    // Translucent jellyfish in the twilight mid-water (44% - 62% depth)
    jellyfish = [
      { xFrac: 0.11, yFrac: 0.49, scale: 1.05, phase: 0.2, hue: "cyan" },
      { xFrac: 0.16, yFrac: 0.57, scale: 0.74, phase: 2.5, hue: "violet" },
      { xFrac: 0.87, yFrac: 0.54, scale: 0.92, phase: 4.3, hue: "cyan" }
    ];

    // Serene mid-water sea turtle (42% - 48% depth)
    turtle = {
      xFrac: 0.82,
      yFrac: 0.435,
      dir: -1,
      speed: 11.5,
      scale: 0.95,
      phase: 1.1
    };

    // Shadowy deep-water giant squid (66% - 73% depth)
    squid = {
      xFrac: 0.84,
      yFrac: 0.685,
      dir: -1,
      speed: 7.5,
      scale: 1.02,
      phase: 0.8
    };

    // Spooky abyssal anglerfish cruising the trench (82% - 88% depth)
    angler = {
      xFrac: 0.17,
      yFrac: 0.855,
      dir: 1,
      speed: 6.2,
      scale: 1.08,
      phase: 0.3
    };

    // Slithering mythic abyssal sea monster that glides periodically across the deep trench
    seaMonster = {
      cycleSec: 34,        // Appears every ~34s (active ~15s, lurks in shadows ~19s)
      activeSec: 15.5,
      initialDelaySec: 3.5 // First graceful sighting arrives quickly, then returns periodically
    };

    // Gentle rising underwater bubbles (concentrated upper-to-mid water)
    bubbles = [];
    for (let i = 0; i < 28; i++) {
      bubbles.push({
        xFrac: 0.06 + rand() * 0.88,
        yFrac: 0.25 + rand() * 0.66,
        r: 1.4 + rand() * 3.1,
        speed: 7 + rand() * 14,
        wobble: rand() * Math.PI * 2,
        alpha: 0.16 + rand() * 0.26
      });
    }

    // Subtle bioluminescent plankton motes in the lower half
    plankton = [];
    for (let i = 0; i < 36; i++) {
      plankton.push({
        xFrac: 0.04 + rand() * 0.92,
        yFrac: 0.56 + rand() * 0.41,
        r: 0.9 + rand() * 1.7,
        phase: rand() * Math.PI * 2,
        speed: 0.6 + rand() * 1.4,
        warm: rand() < 0.28
      });
    }

    // Thoughtfully placed delicate music notes (sparse & graceful across depths)
    notes = [
      { xFrac: 0.20, yFrac: 0.145, kind: "double", scale: 0.95, phase: 0.3, zone: "sky" },
      { xFrac: 0.78, yFrac: 0.155, kind: "single", scale: 0.82, phase: 1.9, zone: "sky" },
      { xFrac: 0.13, yFrac: 0.315, kind: "single", scale: 0.90, phase: 3.1, zone: "shallow" },
      { xFrac: 0.84, yFrac: 0.335, kind: "double", scale: 0.86, phase: 4.6, zone: "shallow" },
      { xFrac: 0.21, yFrac: 0.525, kind: "single", scale: 0.88, phase: 1.2, zone: "mid" },
      { xFrac: 0.79, yFrac: 0.610, kind: "double", scale: 0.80, phase: 5.0, zone: "mid" },
      { xFrac: 0.14, yFrac: 0.755, kind: "single", scale: 0.82, phase: 2.7, zone: "deep" },
      { xFrac: 0.74, yFrac: 0.895, kind: "double", scale: 0.92, phase: 0.8, zone: "abyss" }
    ];
  }

  function drawSkyAndSun(c, w, h, waterY, t) {
    // Warm luminous Island-Life-inspired sky transitioning to arctic horizon mist
    const skyGrad = c.createLinearGradient(0, 0, 0, waterY);
    skyGrad.addColorStop(0.0, "#3b88d4");
    skyGrad.addColorStop(0.45, "#6fb9ed");
    skyGrad.addColorStop(0.82, "#b5e2fa");
    skyGrad.addColorStop(1.0, "#ddf3ff");
    c.fillStyle = skyGrad;
    c.fillRect(0, 0, w, waterY + 2);

    // Soft warm sunlight bloom on upper-left sky
    const sunX = w * 0.16;
    const sunY = waterY * 0.30;
    const sunGlow = c.createRadialGradient(sunX, sunY, 6, sunX, sunY, w * 0.34);
    sunGlow.addColorStop(0.0, "rgba(255, 250, 228, 0.88)");
    sunGlow.addColorStop(0.18, "rgba(255, 244, 210, 0.36)");
    sunGlow.addColorStop(0.55, "rgba(195, 236, 255, 0.10)");
    sunGlow.addColorStop(1.0, "rgba(195, 236, 255, 0)");
    c.fillStyle = sunGlow;
    c.fillRect(0, 0, w, waterY);

    // Soft painted sun disc
    c.save();
    c.fillStyle = "rgba(255, 252, 238, 0.92)";
    c.beginPath();
    c.arc(sunX, sunY, Math.max(14, Math.min(24, w * 0.022)), 0, Math.PI * 2);
    c.fill();
    c.restore();

    // Drifting painterly clouds
    for (const cl of clouds) {
      const cx = ((cl.xFrac * w + t * cl.speed) % (w + 220)) - 110;
      const cy = cl.yFrac * h;
      const s = cl.scale * Math.max(0.75, Math.min(1.15, w / 980));
      c.save();
      c.translate(cx, cy);
      c.scale(s, s);
      const puffGrad = c.createLinearGradient(0, -24, 0, 18);
      puffGrad.addColorStop(0, `rgba(255, 254, 250, ${cl.alpha})`);
      puffGrad.addColorStop(1, `rgba(205, 234, 252, ${(cl.alpha * 0.72).toFixed(3)})`);
      c.fillStyle = puffGrad;
      c.beginPath();
      c.arc(-34, 4, 18, 0, Math.PI * 2);
      c.arc(-10, -6, 25, 0, Math.PI * 2);
      c.arc(18, -2, 21, 0, Math.PI * 2);
      if (cl.puffs >= 4) c.arc(40, 6, 15, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Gliding coastal seagulls above the peak
    for (const g of gulls) {
      const gx = ((g.xFrac * w + t * g.speed * g.dir + w * 4) % (w + 120)) - 60;
      const gy = g.yFrac * h + Math.sin(t * 1.4 + g.phase) * 5;
      const flap = Math.sin(t * 3.8 + g.phase) * 4.5;
      const s = g.scale * Math.max(0.78, Math.min(1.08, w / 960));
      c.save();
      c.translate(gx, gy);
      c.scale(g.dir * s, s);
      c.strokeStyle = "rgba(24, 54, 86, 0.72)";
      c.lineWidth = 1.9;
      c.lineCap = "round";
      c.beginPath();
      c.moveTo(-11, -1 + flap * 0.7);
      c.quadraticCurveTo(-5, -6 - flap * 0.5, 0, 0);
      c.quadraticCurveTo(5, -6 - flap * 0.5, 11, -1 + flap * 0.7);
      c.stroke();
      c.restore();
    }
  }

  function drawOceanColumn(c, w, h, waterY, t) {
    // Seamless continuous ocean column from bright turquoise surface down to abyssal trench
    const oceanGrad = c.createLinearGradient(0, waterY, 0, h);
    oceanGrad.addColorStop(0.0, "#1da7cc");
    oceanGrad.addColorStop(0.11, "#117ea9");
    oceanGrad.addColorStop(0.28, "#0b5486");
    oceanGrad.addColorStop(0.50, "#07305c");
    oceanGrad.addColorStop(0.72, "#041936");
    oceanGrad.addColorStop(0.88, "#030c1c");
    oceanGrad.addColorStop(1.0, "#02050d");
    c.fillStyle = oceanGrad;
    c.fillRect(0, waterY, w, h - waterY);

    // Volumetric sunlit rays slanting gently down from the sunlit left surface
    c.save();
    c.globalCompositeOperation = "screen";
    const rayCount = 6;
    for (let i = 0; i < rayCount; i++) {
      const rx = w * (0.12 + i * 0.145) + Math.sin(t * 0.35 + i * 1.3) * 14;
      const topW = 28 + (i % 3) * 18;
      const spread = 95 + (i % 2) * 55;
      const rayH = (h - waterY) * (0.36 + (i % 3) * 0.08);
      const pulse = 0.07 + 0.03 * Math.sin(t * 0.8 + i * 1.7);
      const rayGrad = c.createLinearGradient(rx, waterY, rx + spread * 0.5, waterY + rayH);
      rayGrad.addColorStop(0.0, `rgba(145, 240, 255, ${pulse.toFixed(3)})`);
      rayGrad.addColorStop(0.55, `rgba(56, 189, 248, ${(pulse * 0.42).toFixed(3)})`);
      rayGrad.addColorStop(1.0, "rgba(14, 116, 144, 0)");
      c.fillStyle = rayGrad;
      c.beginPath();
      c.moveTo(rx - topW * 0.5, waterY);
      c.lineTo(rx + topW * 0.5, waterY);
      c.lineTo(rx + spread, waterY + rayH);
      c.lineTo(rx + spread - topW * 2.1, waterY + rayH);
      c.closePath();
      c.fill();
    }
    c.restore();
  }

  function drawIceberg(c, w, h, waterY, t) {
    const cx = w * 0.50;
    const iceW = Math.min(w * 0.58, 560);
    const halfTop = iceW * 0.36;
    const halfSub = iceW * 0.54;
    const peakY = h * 0.055;
    const keelY = h * 0.815;

    // Gentle vertical bobbing imperceptibly breathes life into the massive berg
    const bob = Math.sin(t * 0.55) * 1.8;

    // 1. SUBMERGED ICEBERG MASS (drawn beneath waterline waves)
    c.save();
    c.translate(0, bob);

    // Outer underwater silhouette polygon (dramatic faceted glacier widening below surface)
    const subOutline = [
      [cx - halfTop * 0.94, waterY],
      [cx - halfSub * 0.82, waterY + (keelY - waterY) * 0.14],
      [cx - halfSub * 0.96, waterY + (keelY - waterY) * 0.34],
      [cx - halfSub * 0.78, waterY + (keelY - waterY) * 0.56],
      [cx - halfSub * 0.58, waterY + (keelY - waterY) * 0.74],
      [cx - halfSub * 0.28, waterY + (keelY - waterY) * 0.91],
      [cx - halfSub * 0.04, keelY],
      [cx + halfSub * 0.24, waterY + (keelY - waterY) * 0.87],
      [cx + halfSub * 0.48, waterY + (keelY - waterY) * 0.69],
      [cx + halfSub * 0.74, waterY + (keelY - waterY) * 0.52],
      [cx + halfSub * 0.90, waterY + (keelY - waterY) * 0.28],
      [cx + halfSub * 0.72, waterY + (keelY - waterY) * 0.12],
      [cx + halfTop * 0.92, waterY]
    ];

    // Subtle underwater ambient aura behind the submerged ice
    const subAura = c.createRadialGradient(cx, waterY + (keelY - waterY) * 0.32, 30, cx, waterY + (keelY - waterY) * 0.42, halfSub * 1.45);
    subAura.addColorStop(0, "rgba(56, 206, 245, 0.20)");
    subAura.addColorStop(0.55, "rgba(14, 116, 178, 0.09)");
    subAura.addColorStop(1, "rgba(4, 24, 52, 0)");
    c.fillStyle = subAura;
    c.beginPath();
    c.ellipse(cx, waterY + (keelY - waterY) * 0.40, halfSub * 1.32, (keelY - waterY) * 0.58, 0, 0, Math.PI * 2);
    c.fill();

    // Base submerged ice body fill
    const subGrad = c.createLinearGradient(cx - halfSub * 0.5, waterY, cx + halfSub * 0.4, keelY);
    subGrad.addColorStop(0.0, "#46cbe9");
    subGrad.addColorStop(0.24, "#1e8ec1");
    subGrad.addColorStop(0.52, "#115790");
    subGrad.addColorStop(0.78, "#0a3363");
    subGrad.addColorStop(1.0, "#051936");
    c.fillStyle = subGrad;
    c.beginPath();
    subOutline.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
    c.closePath();
    c.fill();

    // Clip to submerged silhouette for crystalline facets & caustic shimmer
    c.save();
    c.clip();

    // Bright sunlit left submerged planes
    const leftPlane = c.createLinearGradient(cx - halfSub, waterY, cx, keelY * 0.92);
    leftPlane.addColorStop(0, "rgba(165, 243, 252, 0.55)");
    leftPlane.addColorStop(0.38, "rgba(56, 189, 248, 0.30)");
    leftPlane.addColorStop(0.75, "rgba(14, 116, 178, 0.14)");
    leftPlane.addColorStop(1, "rgba(6, 36, 74, 0.04)");
    c.fillStyle = leftPlane;
    c.beginPath();
    c.moveTo(cx - halfTop * 0.94, waterY);
    c.lineTo(cx - halfSub * 0.96, waterY + (keelY - waterY) * 0.34);
    c.lineTo(cx - halfSub * 0.28, waterY + (keelY - waterY) * 0.91);
    c.lineTo(cx - halfSub * 0.05, waterY + (keelY - waterY) * 0.54);
    c.lineTo(cx - halfSub * 0.18, waterY + (keelY - waterY) * 0.22);
    c.lineTo(cx - halfTop * 0.08, waterY);
    c.closePath();
    c.fill();

    // Mid-center glowing ice ridge facet
    const ridgePlane = c.createLinearGradient(cx, waterY, cx + halfSub * 0.15, keelY);
    ridgePlane.addColorStop(0, "rgba(186, 244, 255, 0.38)");
    ridgePlane.addColorStop(0.42, "rgba(34, 168, 224, 0.24)");
    ridgePlane.addColorStop(1, "rgba(5, 25, 55, 0.08)");
    c.fillStyle = ridgePlane;
    c.beginPath();
    c.moveTo(cx - halfTop * 0.08, waterY);
    c.lineTo(cx - halfSub * 0.18, waterY + (keelY - waterY) * 0.22);
    c.lineTo(cx + halfSub * 0.06, waterY + (keelY - waterY) * 0.62);
    c.lineTo(cx - halfSub * 0.04, keelY);
    c.lineTo(cx + halfSub * 0.26, waterY + (keelY - waterY) * 0.72);
    c.lineTo(cx + halfSub * 0.30, waterY + (keelY - waterY) * 0.26);
    c.lineTo(cx + halfTop * 0.28, waterY);
    c.closePath();
    c.fill();

    // Deep shaded right submerged planes
    const rightShade = c.createLinearGradient(cx + halfSub * 0.1, waterY, cx + halfSub, keelY);
    rightShade.addColorStop(0, "rgba(8, 56, 98, 0.34)");
    rightShade.addColorStop(0.55, "rgba(4, 26, 58, 0.56)");
    rightShade.addColorStop(1, "rgba(2, 10, 26, 0.78)");
    c.fillStyle = rightShade;
    c.beginPath();
    c.moveTo(cx + halfTop * 0.28, waterY);
    c.lineTo(cx + halfSub * 0.30, waterY + (keelY - waterY) * 0.26);
    c.lineTo(cx + halfSub * 0.06, waterY + (keelY - waterY) * 0.62);
    c.lineTo(cx - halfSub * 0.04, keelY);
    c.lineTo(cx + halfSub * 0.95, waterY + (keelY - waterY) * 0.52);
    c.lineTo(cx + halfTop * 0.95, waterY);
    c.closePath();
    c.fill();

    // Crisp internal ice facet lines & glowing turquoise rim cracks
    c.strokeStyle = "rgba(186, 246, 255, 0.22)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(cx - halfTop * 0.08, waterY);
    c.lineTo(cx - halfSub * 0.18, waterY + (keelY - waterY) * 0.22);
    c.lineTo(cx - halfSub * 0.05, waterY + (keelY - waterY) * 0.54);
    c.lineTo(cx - halfSub * 0.28, waterY + (keelY - waterY) * 0.91);
    c.moveTo(cx - halfSub * 0.18, waterY + (keelY - waterY) * 0.22);
    c.lineTo(cx - halfSub * 0.72, waterY + (keelY - waterY) * 0.38);
    c.moveTo(cx + halfTop * 0.28, waterY);
    c.lineTo(cx + halfSub * 0.30, waterY + (keelY - waterY) * 0.26);
    c.lineTo(cx + halfSub * 0.06, waterY + (keelY - waterY) * 0.62);
    c.lineTo(cx + halfSub * 0.48, waterY + (keelY - waterY) * 0.69);
    c.stroke();

    // Shimmering caustic light ribbons dancing gently on upper submerged ice
    c.strokeStyle = "rgba(210, 250, 255, 0.22)";
    c.lineWidth = 2.0;
    for (let k = 0; k < 5; k++) {
      const cy = waterY + 26 + k * 24;
      const shift = Math.sin(t * 1.15 + k * 1.1) * 14;
      c.beginPath();
      c.moveTo(cx - halfSub * 0.62 + shift, cy);
      c.quadraticCurveTo(cx - halfSub * 0.15 + shift * 0.6, cy - 6, cx + halfSub * 0.22 - shift * 0.5, cy + 4);
      c.stroke();
    }

    c.restore(); // end submerged clip

    // 2. ABOVE-WATER SNOW & GLACIAL PEAK (iconic asymmetric twin ridge inspired by reference)
    const peakLeftX = cx - halfTop * 0.42;
    const peakLeftY = waterY - (waterY - peakY) * 0.66;
    const peakMainX = cx + halfTop * 0.04;
    const peakMainY = peakY;
    const peakRightShoulderX = cx + halfTop * 0.52;
    const peakRightShoulderY = waterY - (waterY - peakY) * 0.44;
    const saddleX = cx - halfTop * 0.16;
    const saddleY = waterY - (waterY - peakY) * 0.42;

    const topOutline = [
      [cx - halfTop * 0.94, waterY + 2],
      [cx - halfTop * 0.68, waterY - (waterY - peakY) * 0.36],
      [peakLeftX, peakLeftY],
      [saddleX, saddleY],
      [peakMainX, peakMainY],
      [cx + halfTop * 0.30, waterY - (waterY - peakY) * 0.58],
      [peakRightShoulderX, peakRightShoulderY],
      [cx + halfTop * 0.78, waterY - (waterY - peakY) * 0.22],
      [cx + halfTop * 0.92, waterY + 2]
    ];

    // Base bright glacier snow silhouette
    const snowBase = c.createLinearGradient(cx - halfTop, peakY, cx + halfTop, waterY);
    snowBase.addColorStop(0.0, "#ffffff");
    snowBase.addColorStop(0.55, "#e2f3ff");
    snowBase.addColorStop(1.0, "#a6d4f2");
    c.fillStyle = snowBase;
    c.beginPath();
    topOutline.forEach(([x, y], i) => (i === 0 ? c.moveTo(x, y) : c.lineTo(x, y)));
    c.closePath();
    c.fill();

    // Clip to above-water peak for painterly sunlit & shaded facets
    c.save();
    c.clip();

    // Sunlit warm snow left face of main spire
    c.fillStyle = "#ffffff";
    c.beginPath();
    c.moveTo(peakMainX, peakMainY);
    c.lineTo(saddleX, saddleY);
    c.lineTo(cx - halfTop * 0.26, waterY + 4);
    c.lineTo(cx + halfTop * 0.08, waterY + 4);
    c.lineTo(cx + halfTop * 0.02, waterY - (waterY - peakY) * 0.48);
    c.closePath();
    c.fill();

    // Sunlit left sub-peak face
    c.fillStyle = "#f9fdff";
    c.beginPath();
    c.moveTo(peakLeftX, peakLeftY);
    c.lineTo(cx - halfTop * 0.94, waterY + 4);
    c.lineTo(cx - halfTop * 0.38, waterY + 4);
    c.lineTo(cx - halfTop * 0.40, waterY - (waterY - peakY) * 0.32);
    c.closePath();
    c.fill();

    // Cool glacial blue shaded right face of main spire
    const shadeRight = c.createLinearGradient(peakMainX, peakMainY, cx + halfTop * 0.85, waterY);
    shadeRight.addColorStop(0, "#b8dff7");
    shadeRight.addColorStop(0.55, "#83bee6");
    shadeRight.addColorStop(1, "#62a6d8");
    c.fillStyle = shadeRight;
    c.beginPath();
    c.moveTo(peakMainX, peakMainY);
    c.lineTo(cx + halfTop * 0.02, waterY - (waterY - peakY) * 0.48);
    c.lineTo(cx + halfTop * 0.08, waterY + 4);
    c.lineTo(cx + halfTop * 0.95, waterY + 4);
    c.lineTo(peakRightShoulderX, peakRightShoulderY);
    c.lineTo(cx + halfTop * 0.30, waterY - (waterY - peakY) * 0.58);
    c.closePath();
    c.fill();

    // Shaded right face of left sub-peak
    c.fillStyle = "rgba(125, 184, 224, 0.72)";
    c.beginPath();
    c.moveTo(peakLeftX, peakLeftY);
    c.lineTo(cx - halfTop * 0.40, waterY - (waterY - peakY) * 0.32);
    c.lineTo(cx - halfTop * 0.26, waterY + 4);
    c.lineTo(saddleX, saddleY);
    c.closePath();
    c.fill();

    // Soft turquoise reflection cast upward from the water onto the snow base
    const bounce = c.createLinearGradient(0, waterY - 26, 0, waterY + 2);
    bounce.addColorStop(0, "rgba(72, 206, 232, 0)");
    bounce.addColorStop(1, "rgba(56, 198, 228, 0.34)");
    c.fillStyle = bounce;
    c.fillRect(cx - halfTop, waterY - 26, halfTop * 2, 30);

    c.restore(); // end top clip

    // Subtle crisp edge line on sunlit crest
    c.strokeStyle = "rgba(255, 255, 255, 0.72)";
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(cx - halfTop * 0.92, waterY);
    c.lineTo(cx - halfTop * 0.68, waterY - (waterY - peakY) * 0.36);
    c.lineTo(peakLeftX, peakLeftY);
    c.moveTo(saddleX, saddleY);
    c.lineTo(peakMainX, peakMainY);
    c.stroke();

    c.restore(); // end bob

    // 3. SHIMMERING ANIMATED WATERLINE COLLAR (wraps gently across the iceberg waist)
    c.save();
    // Translucent surface meniscus wave ribbon
    const surfaceGrad = c.createLinearGradient(0, waterY - 5, 0, waterY + 14);
    surfaceGrad.addColorStop(0.0, "rgba(218, 250, 255, 0.75)");
    surfaceGrad.addColorStop(0.35, "rgba(78, 212, 238, 0.42)");
    surfaceGrad.addColorStop(1.0, "rgba(17, 126, 169, 0)");
    c.fillStyle = surfaceGrad;
    c.beginPath();
    c.moveTo(0, waterY + 14);
    for (let x = 0; x <= w; x += 24) {
      const wy = waterY + Math.sin(x * 0.014 + t * 1.35) * 2.6 + Math.cos(x * 0.031 - t * 0.9) * 1.2;
      c.lineTo(x, wy);
    }
    c.lineTo(w, waterY + 14);
    c.closePath();
    c.fill();

    // Crisp luminous waterline highlight stroke
    c.strokeStyle = "rgba(235, 253, 255, 0.78)";
    c.lineWidth = 1.7;
    c.beginPath();
    for (let x = 0; x <= w; x += 20) {
      const wy = waterY + Math.sin(x * 0.014 + t * 1.35) * 2.4 + Math.cos(x * 0.031 - t * 0.9) * 1.1;
      if (x === 0) c.moveTo(x, wy);
      else c.lineTo(x, wy);
    }
    c.stroke();

    // Delicate white sea-foam where water laps the iceberg edges
    c.fillStyle = "rgba(244, 253, 255, 0.65)";
    for (let i = -3; i <= 3; i++) {
      const fx = cx + i * (halfTop * 0.27) + Math.sin(t * 1.6 + i) * 4;
      const fy = waterY + 1.5 + Math.cos(t * 1.4 + i * 1.3) * 1.4;
      c.beginPath();
      c.ellipse(fx, fy, 13 + (i % 2) * 5, 2.2, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.restore();
  }

  function drawFishSchool(c, w, h, t) {
    // Graceful cohesive school in the upper sunlit water (29% - 37%)
    const leadX = ((w * 0.18 + t * 18) % (w + 260)) - 130;
    const leadY = h * 0.325 + Math.sin(t * 0.7) * 10;

    for (const f of fishSchool) {
      const fx = leadX + f.ox + Math.sin(t * 2.2 + f.phase) * 3.5;
      const fy = leadY + f.oy + Math.cos(t * 1.9 + f.phase) * 3.0;
      const tailSwing = Math.sin(t * 6.5 + f.phase) * 2.4;
      const s = f.size;

      c.save();
      c.translate(fx, fy);
      const colors = ["rgba(186, 244, 255, 0.78)", "rgba(125, 218, 244, 0.72)", "rgba(220, 250, 255, 0.70)"];
      c.fillStyle = colors[f.tint];
      // Sleek fish body
      c.beginPath();
      c.ellipse(0, 0, s, s * 0.44, 0, 0, Math.PI * 2);
      c.fill();
      // Forked tail
      c.beginPath();
      c.moveTo(-s * 0.8, 0);
      c.lineTo(-s * 1.45, -s * 0.42 + tailSwing * 0.35);
      c.lineTo(-s * 1.25, tailSwing * 0.2);
      c.lineTo(-s * 1.45, s * 0.42 + tailSwing * 0.35);
      c.closePath();
      c.fill();
      // Tiny eye
      c.fillStyle = "rgba(8, 32, 56, 0.75)";
      c.beginPath();
      c.arc(s * 0.48, -s * 0.08, 1.05, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  }

  function drawSeaTurtle(c, w, h, t) {
    if (!turtle) return;
    const span = w + 180;
    const raw = (turtle.xFrac * w + t * turtle.speed * turtle.dir) % span;
    const tx = (raw < 0 ? raw + span : raw) - 90;
    const ty = turtle.yFrac * h + Math.sin(t * 0.9 + turtle.phase) * 7;
    const stroke = Math.sin(t * 1.8 + turtle.phase);
    const s = turtle.scale * Math.max(0.82, Math.min(1.08, w / 960));

    c.save();
    c.translate(tx, ty);
    c.scale(turtle.dir * s, s);
    c.rotate(Math.sin(t * 0.9 + turtle.phase) * 0.06);

    // Back flipper
    c.fillStyle = "rgba(38, 128, 138, 0.62)";
    c.beginPath();
    c.ellipse(-18, 7 - stroke * 2, 8, 3.6, -0.45, 0, Math.PI * 2);
    c.fill();

    // Front sweeping flipper
    c.fillStyle = "rgba(56, 168, 168, 0.74)";
    c.save();
    c.translate(4, 6);
    c.rotate(0.4 + stroke * 0.34);
    c.beginPath();
    c.ellipse(0, 7, 5.2, 13, 0.25, 0, Math.PI * 2);
    c.fill();
    c.restore();

    // Head
    c.fillStyle = "rgba(74, 184, 178, 0.76)";
    c.beginPath();
    c.ellipse(22, 1, 7.5, 4.8, -0.1, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(6, 28, 46, 0.8)";
    c.beginPath();
    c.arc(25, -0.6, 1.2, 0, Math.PI * 2);
    c.fill();

    // Domed illustrated shell with subtle scute highlight
    const shellGrad = c.createLinearGradient(-16, -12, 14, 10);
    shellGrad.addColorStop(0, "rgba(74, 180, 174, 0.82)");
    shellGrad.addColorStop(1, "rgba(22, 86, 106, 0.84)");
    c.fillStyle = shellGrad;
    c.beginPath();
    c.ellipse(0, 0, 19, 11.5, -0.05, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = "rgba(165, 240, 236, 0.35)";
    c.lineWidth = 1.1;
    c.beginPath();
    c.ellipse(-2, -2, 11, 6, -0.05, 0, Math.PI * 2);
    c.stroke();
    c.restore();
  }

  function drawJellyfish(c, w, h, t) {
    for (const j of jellyfish) {
      const jx = j.xFrac * w + Math.sin(t * 0.45 + j.phase) * 10;
      const jy = j.yFrac * h + Math.sin(t * 0.85 + j.phase) * 12;
      const pulse = Math.sin(t * 1.9 + j.phase);
      const bellW = (14 + pulse * 1.8) * j.scale;
      const bellH = (11.5 - pulse * 1.2) * j.scale;
      const baseColor = j.hue === "violet" ? "192, 148, 255" : "116, 224, 255";

      c.save();
      c.translate(jx, jy);

      // Soft bioluminescent glow
      const glow = c.createRadialGradient(0, 0, 2, 0, 2, bellW * 2.1);
      glow.addColorStop(0, `rgba(${baseColor}, 0.24)`);
      glow.addColorStop(1, `rgba(${baseColor}, 0)`);
      c.fillStyle = glow;
      c.beginPath();
      c.arc(0, 2, bellW * 2.1, 0, Math.PI * 2);
      c.fill();

      // Trailing translucent tendrils
      c.strokeStyle = `rgba(${baseColor}, 0.42)`;
      c.lineWidth = 1.25;
      c.lineCap = "round";
      for (let k = -2; k <= 2; k++) {
        const tx = k * (bellW * 0.26);
        const len = (24 + (2 - Math.abs(k)) * 8) * j.scale;
        c.beginPath();
        c.moveTo(tx, bellH * 0.15);
        c.bezierCurveTo(
          tx + Math.sin(t * 2.1 + j.phase + k) * 5,
          len * 0.42,
          tx - Math.sin(t * 1.9 + j.phase + k) * 6,
          len * 0.78,
          tx + Math.sin(t * 1.6 + j.phase + k) * 4,
          len
        );
        c.stroke();
      }

      // Translucent dome bell
      const bellGrad = c.createRadialGradient(0, -bellH * 0.3, 1, 0, 0, bellW);
      bellGrad.addColorStop(0, `rgba(235, 250, 255, 0.65)`);
      bellGrad.addColorStop(0.6, `rgba(${baseColor}, 0.45)`);
      bellGrad.addColorStop(1, `rgba(${baseColor}, 0.18)`);
      c.fillStyle = bellGrad;
      c.beginPath();
      c.ellipse(0, 0, bellW, bellH, 0, Math.PI, 0, false);
      c.quadraticCurveTo(0, bellH * 0.32, -bellW, 0);
      c.closePath();
      c.fill();
      c.restore();
    }
  }

  function drawGiantSquid(c, w, h, t) {
    if (!squid) return;
    const span = w + 260;
    const raw = (squid.xFrac * w + t * squid.speed * squid.dir) % span;
    const sx = (raw < 0 ? raw + span : raw) - 130;
    const sy = squid.yFrac * h + Math.sin(t * 0.65 + squid.phase) * 8;
    const s = squid.scale * Math.max(0.8, Math.min(1.08, w / 980));

    c.save();
    c.translate(sx, sy);
    c.scale(squid.dir * s, s);
    c.rotate(Math.sin(t * 0.6 + squid.phase) * 0.05);

    // Trailing dark silhouette tentacles
    c.strokeStyle = "rgba(44, 78, 128, 0.56)";
    c.lineCap = "round";
    for (let i = 0; i < 6; i++) {
      const yOff = (i - 2.5) * 3.2;
      const len = i === 1 || i === 4 ? 64 : 44;
      c.lineWidth = i === 1 || i === 4 ? 2.2 : 1.7;
      c.beginPath();
      c.moveTo(-16, yOff);
      c.bezierCurveTo(
        -16 - len * 0.38,
        yOff + Math.sin(t * 1.6 + i) * 7,
        -16 - len * 0.72,
        yOff - Math.cos(t * 1.4 + i) * 8,
        -16 - len,
        yOff + Math.sin(t * 1.2 + i * 1.4) * 6
      );
      c.stroke();
    }

    // Torpedo mantle & tail fins
    const bodyGrad = c.createLinearGradient(-16, -12, 42, 12);
    bodyGrad.addColorStop(0, "rgba(56, 98, 152, 0.62)");
    bodyGrad.addColorStop(1, "rgba(24, 52, 92, 0.68)");
    c.fillStyle = bodyGrad;
    c.beginPath();
    c.moveTo(-18, -7);
    c.quadraticCurveTo(10, -14, 42, 0);
    c.quadraticCurveTo(10, 14, -18, 7);
    c.closePath();
    c.fill();

    // Diamond dorsal fins near tip
    c.beginPath();
    c.moveTo(24, -7);
    c.lineTo(39, -15);
    c.lineTo(44, 0);
    c.lineTo(39, 15);
    c.lineTo(24, 7);
    c.closePath();
    c.fill();

    // Subtle glowing amber eye
    c.fillStyle = "rgba(253, 224, 155, 0.72)";
    c.beginPath();
    c.arc(-11, -1.5, 2.3, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "rgba(6, 12, 24, 0.9)";
    c.beginPath();
    c.arc(-11.4, -1.5, 1.1, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawAnglerfish(c, w, h, t) {
    if (!angler) return;
    const span = w + 220;
    const raw = (angler.xFrac * w + t * angler.speed * angler.dir) % span;
    const ax = (raw < 0 ? raw + span : raw) - 110;
    const ay = angler.yFrac * h + Math.sin(t * 0.95 + angler.phase) * 7;
    const s = angler.scale * Math.max(0.84, Math.min(1.12, w / 960));
    const lureGlowPulse = 0.78 + 0.22 * Math.sin(t * 2.7);
    const tailWag = Math.sin(t * 3.1) * 4;

    c.save();
    c.translate(ax, ay);
    c.scale(angler.dir * s, s);

    // Bioluminescent lure halo illuminating the abyssal dark around the jaw
    const lureX = 40;
    const lureY = -12 + Math.sin(t * 2.1) * 2.5;
    const halo = c.createRadialGradient(lureX, lureY, 2, lureX, lureY, 54);
    halo.addColorStop(0.0, `rgba(186, 255, 242, ${(0.82 * lureGlowPulse).toFixed(3)})`);
    halo.addColorStop(0.24, `rgba(56, 224, 218, ${(0.34 * lureGlowPulse).toFixed(3)})`);
    halo.addColorStop(0.65, `rgba(14, 116, 144, ${(0.10 * lureGlowPulse).toFixed(3)})`);
    halo.addColorStop(1.0, "rgba(4, 16, 34, 0)");
    c.fillStyle = halo;
    c.beginPath();
    c.arc(lureX, lureY, 54, 0, Math.PI * 2);
    c.fill();

    // Jagged tail fin
    c.fillStyle = "#111c30";
    c.beginPath();
    c.moveTo(-26, 0);
    c.lineTo(-42, -12 + tailWag * 0.5);
    c.lineTo(-37, tailWag * 0.3);
    c.lineTo(-42, 12 + tailWag * 0.5);
    c.closePath();
    c.fill();

    // Bulbous deep-sea angler body
    const bodyGrad = c.createRadialGradient(14, -4, 4, -2, 2, 34);
    bodyGrad.addColorStop(0, "#243b58");
    bodyGrad.addColorStop(0.55, "#152338");
    bodyGrad.addColorStop(1, "#0a1220");
    c.fillStyle = bodyGrad;
    c.beginPath();
    c.moveTo(-28, -2);
    c.bezierCurveTo(-22, -24, 14, -24, 26, -6);
    c.lineTo(15, 2);
    c.lineTo(29, 7);
    c.bezierCurveTo(22, 22, -14, 22, -28, 4);
    c.closePath();
    c.fill();

    // Subtle dorsal & pectoral fins
    c.fillStyle = "#182942";
    c.beginPath();
    c.ellipse(-4, 7, 7, 4, 0.35 + Math.sin(t * 4.2) * 0.25, 0, Math.PI * 2);
    c.fill();

    // Gaping dark mouth interior
    c.fillStyle = "#040811";
    c.beginPath();
    c.moveTo(11, 2);
    c.lineTo(27, -4);
    c.lineTo(28, 8);
    c.closePath();
    c.fill();

    // Translucent needle-like angler teeth catching the lure's aqua glow
    c.strokeStyle = "rgba(215, 250, 248, 0.85)";
    c.lineWidth = 1.25;
    c.beginPath();
    // Upper fangs
    c.moveTo(17, -1); c.lineTo(19, 4.5);
    c.moveTo(22, -3); c.lineTo(23.5, 3);
    c.moveTo(26, -4); c.lineTo(26.5, 1.5);
    // Lower fangs
    c.moveTo(16, 6.5); c.lineTo(18.5, 1.5);
    c.moveTo(21, 7.5); c.lineTo(22.5, 2.5);
    c.moveTo(26, 8); c.lineTo(26.5, 3.2);
    c.stroke();

    // Pale eerie eye
    c.fillStyle = "rgba(186, 240, 245, 0.85)";
    c.beginPath();
    c.arc(14, -7.5, 2.8, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#040812";
    c.beginPath();
    c.arc(14.7, -7.5, 1.3, 0, Math.PI * 2);
    c.fill();

    // Arched illicium fishing stalk
    c.strokeStyle = "rgba(110, 175, 200, 0.72)";
    c.lineWidth = 1.6;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(12, -16);
    c.bezierCurveTo(22, -34, 38, -28, lureX, lureY);
    c.stroke();

    // Glowing bioluminescent esca bulb
    c.fillStyle = "#e6fffb";
    c.beginPath();
    c.arc(lureX, lureY, 4.2, 0, Math.PI * 2);
    c.fill();
    c.restore();
  }

  function drawAbyssalSeabedAndSkeleton(c, w, h, t) {
    const floorBase = h * 0.945;

    // Distant rocky trench ridge silhouette
    c.fillStyle = "#040914";
    c.beginPath();
    c.moveTo(0, h);
    c.lineTo(0, floorBase - 14);
    c.quadraticCurveTo(w * 0.16, floorBase - 34, w * 0.34, floorBase - 10);
    c.quadraticCurveTo(w * 0.54, floorBase + 4, w * 0.74, floorBase - 24);
    c.quadraticCurveTo(w * 0.90, floorBase - 36, w, floorBase - 14);
    c.lineTo(w, h);
    c.closePath();
    c.fill();

    // Foreground undulating abyssal sand & dark silt floor
    const sandGrad = c.createLinearGradient(0, floorBase - 6, 0, h);
    sandGrad.addColorStop(0, "#0b1628");
    sandGrad.addColorStop(1, "#040812");
    c.fillStyle = sandGrad;
    c.beginPath();
    c.moveTo(0, h);
    c.lineTo(0, floorBase + 6);
    c.bezierCurveTo(w * 0.25, floorBase - 8, w * 0.52, floorBase + 14, w * 0.78, floorBase - 4);
    c.quadraticCurveTo(w * 0.91, floorBase - 10, w, floorBase + 4);
    c.lineTo(w, h);
    c.closePath();
    c.fill();

    // Subtle weathered sunken anchor on bottom-left seabed
    c.save();
    const ancX = w * 0.14;
    const ancY = floorBase + 8;
    c.translate(ancX, ancY);
    c.rotate(-0.42);
    c.strokeStyle = "rgba(86, 118, 152, 0.45)";
    c.lineWidth = 3.2;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(0, -18);
    c.lineTo(0, 14);
    c.moveTo(-10, -10);
    c.lineTo(10, -10);
    c.moveTo(-15, 6);
    c.quadraticCurveTo(0, 20, 15, 6);
    c.stroke();
    c.beginPath();
    c.arc(0, -21, 3.6, 0, Math.PI * 2);
    c.stroke();
    c.restore();

    // Illustrated Sunken Skeleton resting peacefully on bottom-right seabed
    c.save();
    const skX = w * 0.81;
    const skY = floorBase + 4;
    const s = Math.max(0.84, Math.min(1.12, w / 960));
    c.translate(skX, skY);
    c.scale(s, s);

    // Subtle misty abyssal light pool so the skeleton reads clearly without breaking atmosphere
    const skGlow = c.createRadialGradient(0, -6, 4, 0, -4, 58);
    skGlow.addColorStop(0, "rgba(120, 186, 218, 0.14)");
    skGlow.addColorStop(1, "rgba(4, 10, 22, 0)");
    c.fillStyle = skGlow;
    c.beginPath();
    c.ellipse(0, -4, 58, 30, 0, 0, Math.PI * 2);
    c.fill();

    const boneFill = "rgba(198, 216, 228, 0.78)";
    const boneShade = "rgba(130, 158, 182, 0.66)";

    // Spine & ribcage half-nestled in seabed silt
    c.strokeStyle = boneShade;
    c.lineWidth = 2.6;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(-2, -10);
    c.quadraticCurveTo(10, -4, 24, 3);
    c.stroke();

    // Ribs
    c.strokeStyle = boneFill;
    c.lineWidth = 2.0;
    for (let r = 0; r < 4; r++) {
      const rx = 2 + r * 5.2;
      const ry = -8 + r * 2.5;
      c.beginPath();
      c.arc(rx, ry + 5, 7.5 - r * 0.6, -Math.PI * 0.78, Math.PI * 0.12);
      c.stroke();
    }

    // Resting arm & leg bones
    c.strokeStyle = boneFill;
    c.lineWidth = 2.4;
    c.beginPath();
    c.moveTo(-6, -2);
    c.lineTo(-22, 6);
    c.moveTo(24, 3);
    c.lineTo(40, 8);
    c.moveTo(26, 5);
    c.lineTo(36, 12);
    c.stroke();

    // Iconic tilted skull with expressive dark sockets
    c.save();
    c.translate(-10, -14);
    c.rotate(-0.24);
    c.fillStyle = boneFill;
    c.beginPath();
    c.arc(0, 0, 9.2, 0, Math.PI * 2);
    c.fill();
    // Cheekbone / jaw
    c.fillRect(-5.2, 4.5, 10.4, 5.2);
    // Eye sockets & nose cavity
    c.fillStyle = "#081222";
    c.beginPath();
    c.arc(-3.2, 0.5, 2.3, 0, Math.PI * 2);
    c.arc(3.2, 0.5, 2.3, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.moveTo(0, 2.6);
    c.lineTo(-1.3, 5.2);
    c.lineTo(1.3, 5.2);
    c.closePath();
    c.fill();
    // Little teeth notches
    c.strokeStyle = "#081222";
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(-2.5, 7.5); c.lineTo(-2.5, 9.8);
    c.moveTo(0, 7.5); c.lineTo(0, 9.8);
    c.moveTo(2.5, 7.5); c.lineTo(2.5, 9.8);
    c.stroke();
    c.restore();

    // Tiny gentle bubble escaping from the seabed near the skeleton
    const bubY = -24 - ((t * 12) % 34);
    const bubAlpha = clamp01(1 - Math.abs(bubY + 41) / 22) * 0.45;
    c.strokeStyle = `rgba(175, 232, 255, ${bubAlpha.toFixed(3)})`;
    c.lineWidth = 1;
    c.beginPath();
    c.arc(-14 + Math.sin(t * 2) * 2.5, bubY, 2.2, 0, Math.PI * 2);
    c.stroke();

    c.restore();
  }

  function drawAbyssalSeaMonster(c, w, h, t) {
    if (!seaMonster) return;
    const shifted = t - seaMonster.initialDelaySec;
    if (shifted < 0) return;

    const cycleIdx = Math.floor(shifted / seaMonster.cycleSec);
    const localT = shifted % seaMonster.cycleSec;
    if (localT > seaMonster.activeSec) return;

    const progress = clamp01(localT / seaMonster.activeSec);
    const dir = cycleIdx % 2 === 0 ? 1 : -1;
    const s = Math.max(0.76, Math.min(1.14, w / 940));
    const segCount = 26;
    const segStep = 13.5 * s;
    const totalLen = segCount * segStep;

    // Glide from outside one edge of the abyss completely through to the opposite edge
    const startX = dir > 0 ? -totalLen * 0.25 : w + totalLen * 0.25;
    const endX = dir > 0 ? w + totalLen * 1.15 : -totalLen * 1.15;
    const headX = startX + (endX - startX) * progress;
    const baseY = h * (cycleIdx % 2 === 0 ? 0.895 : 0.912);

    // Gentle fade as the leviathan emerges from and recedes back into the abyssal gloom
    const edgeFade = clamp01(progress * 7.5) * clamp01((1 - progress) * 7.5);
    const alpha = 0.90 * edgeFade;
    if (alpha <= 0.01) return;

    // Compute sinuous S-curve spine points from head (i=0) to tapered tail (i=segCount)
    const pts = [];
    for (let i = 0; i <= segCount; i++) {
      const frac = i / segCount;
      const waveAmp = (11 + frac * 17) * s;
      const px = headX - dir * i * segStep;
      const py =
        baseY +
        Math.sin(t * 2.35 - i * 0.38) * waveAmp +
        Math.cos(t * 1.05 + i * 0.16) * (4.5 * s);
      // Muscular neck/torso tapering smoothly to a whip-like finned tail
      const r =
        (i === 0
          ? 12.5
          : i < 4
            ? 11.5 + i * 1.2
            : 15.6 * Math.pow(1 - (frac - 0.12) / 0.92, 0.88)) * s;
      pts.push({ x: px, y: py, r: Math.max(1.8 * s, r) });
    }

    c.save();
    c.globalAlpha = alpha;

    // Subtle deep-sea aura following the serpent so it reads mysteriously against the dark trench
    const aura = c.createRadialGradient(
      pts[2].x,
      pts[2].y,
      6 * s,
      pts[5].x,
      pts[5].y,
      155 * s
    );
    aura.addColorStop(0, "rgba(45, 212, 191, 0.13)");
    aura.addColorStop(0.55, "rgba(14, 116, 144, 0.06)");
    aura.addColorStop(1, "rgba(4, 12, 24, 0)");
    c.fillStyle = aura;
    c.beginPath();
    c.ellipse(pts[5].x, pts[5].y, 165 * s, 54 * s, 0, 0, Math.PI * 2);
    c.fill();

    // Flowing translucent scalloped dorsal fin ridge along the upper spine
    c.beginPath();
    for (let i = 1; i < pts.length - 1; i++) {
      const p = pts[i];
      const finH = (6 + Math.sin(i * 0.95) * 4.5) * (1 - (i / pts.length) * 0.65) * s;
      const fx = p.x;
      const fy = p.y - p.r - finH;
      if (i === 1) c.moveTo(p.x, p.y - p.r * 0.7);
      c.quadraticCurveTo(fx, fy, pts[i + 1].x, pts[i + 1].y - pts[i + 1].r * 0.72);
    }
    for (let i = pts.length - 2; i >= 1; i--) {
      c.lineTo(pts[i].x, pts[i].y);
    }
    c.closePath();
    const finGrad = c.createLinearGradient(0, baseY - 36 * s, 0, baseY + 12 * s);
    finGrad.addColorStop(0, "rgba(94, 234, 212, 0.44)");
    finGrad.addColorStop(0.6, "rgba(19, 78, 94, 0.56)");
    finGrad.addColorStop(1, "rgba(8, 28, 44, 0.35)");
    c.fillStyle = finGrad;
    c.fill();

    // Tail fluke fin at the end of the serpent
    const tailTip = pts[pts.length - 1];
    const tailPrev = pts[pts.length - 3];
    const tailAng = Math.atan2(tailTip.y - tailPrev.y, tailTip.x - tailPrev.x);
    c.save();
    c.translate(tailTip.x, tailTip.y);
    c.rotate(tailAng);
    c.fillStyle = "rgba(45, 212, 191, 0.38)";
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(14 * s, -12 * s, 26 * s, -4 * s);
    c.quadraticCurveTo(14 * s, 0, 24 * s, 10 * s);
    c.quadraticCurveTo(10 * s, 9 * s, 0, 0);
    c.fill();
    c.restore();

    // Build upper and lower body contour polygon for seamless painterly serpent body
    const upper = [];
    const lower = [];
    for (let i = 0; i < pts.length; i++) {
      const curr = pts[i];
      const next = pts[Math.min(pts.length - 1, i + 1)];
      const prev = pts[Math.max(0, i - 1)];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      // Normal perpendicular to spine
      let nx = -dy / len;
      let ny = dx / len;
      if (ny > 0) {
        nx = -nx;
        ny = -ny;
      }
      upper.push({ x: curr.x + nx * curr.r, y: curr.y + ny * curr.r });
      lower.push({ x: curr.x - nx * curr.r * 0.88, y: curr.y - ny * curr.r * 0.88 });
    }

    const bodyGrad = c.createLinearGradient(0, baseY - 26 * s, 0, baseY + 26 * s);
    bodyGrad.addColorStop(0.0, "#194d60");
    bodyGrad.addColorStop(0.45, "#0d2b3e");
    bodyGrad.addColorStop(1.0, "#071726");
    c.fillStyle = bodyGrad;
    c.beginPath();
    c.moveTo(upper[0].x, upper[0].y);
    for (let i = 1; i < upper.length; i++) {
      c.lineTo(upper[i].x, upper[i].y);
    }
    for (let i = lower.length - 1; i >= 0; i--) {
      c.lineTo(lower[i].x, lower[i].y);
    }
    c.closePath();
    c.fill();

    // Subtle ventral belly sheen & scaly rib highlights
    c.strokeStyle = "rgba(103, 232, 249, 0.20)";
    c.lineWidth = 1.4 * s;
    c.beginPath();
    for (let i = 1; i < upper.length - 2; i++) {
      if (i === 1) c.moveTo(upper[i].x, upper[i].y);
      else c.lineTo(upper[i].x, upper[i].y);
    }
    c.stroke();

    // Bioluminescent abyssal markings pulsing softly along the monster's flanks
    for (let i = 2; i < pts.length - 3; i += 2) {
      const p = pts[i];
      const pulse = 0.32 + 0.42 * (0.5 + 0.5 * Math.sin(t * 3.1 - i * 0.55));
      c.fillStyle = `rgba(94, 234, 212, ${pulse.toFixed(3)})`;
      c.beginPath();
      c.arc(p.x, p.y - p.r * 0.14, Math.max(1.2, p.r * 0.17), 0, Math.PI * 2);
      c.fill();
    }

    // Sculpted sea-serpent head with curved crest horn, jaw, whiskers & glowing abyssal eye
    const head = pts[0];
    const neck = pts[2];
    const headAng = Math.atan2(head.y - neck.y, head.x - neck.x);
    c.save();
    c.translate(head.x, head.y);
    c.rotate(headAng);
    if (dir < 0) {
      c.scale(1, -1);
    }

    // Flowing sensory whisker barbels trailing from snout
    c.strokeStyle = "rgba(94, 234, 212, 0.52)";
    c.lineWidth = 1.4 * s;
    c.lineCap = "round";
    const whiskWave = Math.sin(t * 4.2) * 5 * s;
    c.beginPath();
    c.moveTo(14 * s, 4 * s);
    c.quadraticCurveTo(2 * s, 14 * s + whiskWave, -18 * s, 16 * s - whiskWave * 0.6);
    c.moveTo(10 * s, 6 * s);
    c.quadraticCurveTo(-4 * s, 18 * s - whiskWave * 0.7, -24 * s, 20 * s + whiskWave * 0.4);
    c.stroke();

    // Swept dorsal head horns / crest
    c.fillStyle = "#164e63";
    c.beginPath();
    c.moveTo(-4 * s, -9 * s);
    c.quadraticCurveTo(-18 * s, -22 * s, -26 * s, -15 * s);
    c.quadraticCurveTo(-14 * s, -11 * s, -8 * s, -4 * s);
    c.closePath();
    c.fill();

    // Upper skull & tapered snout
    const headGrad = c.createLinearGradient(-10 * s, -14 * s, 22 * s, 10 * s);
    headGrad.addColorStop(0, "#1d5b70");
    headGrad.addColorStop(0.55, "#0f3348");
    headGrad.addColorStop(1, "#081c2b");
    c.fillStyle = headGrad;
    c.beginPath();
    c.moveTo(-12 * s, -10 * s);
    c.quadraticCurveTo(4 * s, -15 * s, 22 * s, -4 * s);
    c.quadraticCurveTo(26 * s, 0, 21 * s, 4 * s);
    c.lineTo(6 * s, 5 * s);
    c.lineTo(15 * s, 9 * s);
    c.quadraticCurveTo(2 * s, 13 * s, -11 * s, 8 * s);
    c.closePath();
    c.fill();

    // Subtle gleaming teeth along the jaw
    c.fillStyle = "rgba(218, 246, 255, 0.72)";
    for (let k = 0; k < 3; k++) {
      const tx = (11 + k * 3.4) * s;
      c.beginPath();
      c.moveTo(tx, 3.6 * s);
      c.lineTo(tx + 1.2 * s, 6.4 * s);
      c.lineTo(tx + 2.4 * s, 3.6 * s);
      c.closePath();
      c.fill();
    }

    // Haunting glowing deep-sea eye
    const eyeGlow = c.createRadialGradient(6 * s, -4.5 * s, 0.5, 6 * s, -4.5 * s, 11 * s);
    eyeGlow.addColorStop(0, "rgba(165, 243, 252, 0.95)");
    eyeGlow.addColorStop(0.4, "rgba(45, 212, 191, 0.42)");
    eyeGlow.addColorStop(1, "rgba(45, 212, 191, 0)");
    c.fillStyle = eyeGlow;
    c.beginPath();
    c.arc(6 * s, -4.5 * s, 11 * s, 0, Math.PI * 2);
    c.fill();

    c.fillStyle = "#e0f2fe";
    c.beginPath();
    c.ellipse(6 * s, -4.5 * s, 3.2 * s, 2.0 * s, -0.15, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = "#042f2e";
    c.beginPath();
    c.ellipse(6.5 * s, -4.5 * s, 0.9 * s, 1.9 * s, 0, 0, Math.PI * 2);
    c.fill();

    c.restore();

    // Soft trail of abyssal bubbles kicked up behind the monster
    for (let b = 0; b < 5; b++) {
      const idx = Math.min(pts.length - 1, 8 + b * 4);
      const bp = pts[idx];
      const by = bp.y - ((t * 18 + b * 11) % 24) * s;
      const ba = (0.28 - b * 0.04) * edgeFade;
      c.strokeStyle = `rgba(153, 246, 228, ${Math.max(0.04, ba).toFixed(3)})`;
      c.lineWidth = 1;
      c.beginPath();
      c.arc(bp.x - dir * 8 * s, by, (1.6 + (b % 2) * 1.1) * s, 0, Math.PI * 2);
      c.stroke();
    }

    c.restore();
  }

  function drawBubblesPlanktonAndNotes(c, w, h, waterY, t) {
    // Rising underwater bubbles
    for (const b of bubbles) {
      const bx = b.xFrac * w + Math.sin(t * 1.4 + b.wobble) * 5;
      const travel = h - waterY - 24;
      const rawY = (b.yFrac * h - waterY - t * b.speed) % travel;
      const by = waterY + 12 + (rawY < 0 ? rawY + travel : rawY);
      const fade = clamp01((by - waterY) / 36) * clamp01((h - by) / 80);
      c.save();
      c.strokeStyle = `rgba(195, 242, 255, ${(b.alpha * fade).toFixed(3)})`;
      c.lineWidth = 1;
      c.beginPath();
      c.arc(bx, by, b.r, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = `rgba(240, 252, 255, ${(b.alpha * 0.7 * fade).toFixed(3)})`;
      c.beginPath();
      c.arc(bx - b.r * 0.3, by - b.r * 0.3, b.r * 0.28, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }

    // Soft bioluminescent plankton motes in the lower half
    for (const p of plankton) {
      const px = p.xFrac * w + Math.sin(t * 0.5 + p.phase) * 7;
      const py = p.yFrac * h + Math.cos(t * 0.4 + p.phase) * 5;
      const twinkle = 0.22 + 0.45 * (0.5 + 0.5 * Math.sin(t * p.speed + p.phase));
      c.fillStyle = p.warm
        ? `rgba(216, 180, 254, ${twinkle.toFixed(3)})`
        : `rgba(103, 232, 249, ${twinkle.toFixed(3)})`;
      c.beginPath();
      c.arc(px, py, p.r, 0, Math.PI * 2);
      c.fill();
    }

    // Thoughtfully placed hand-drawn vector musical notes across sky & ocean depths
    for (const n of notes) {
      const nx = n.xFrac * w + Math.sin(t * 0.7 + n.phase) * 6;
      const ny = n.yFrac * h + Math.cos(t * 0.9 + n.phase) * 5;
      const tilt = Math.sin(t * 0.8 + n.phase) * 0.14;
      const s = n.scale * Math.max(0.84, Math.min(1.08, w / 980));

      let color = "rgba(255, 255, 255, 0.52)";
      if (n.zone === "sky") color = "rgba(28, 88, 138, 0.40)";
      else if (n.zone === "shallow") color = "rgba(205, 250, 255, 0.48)";
      else if (n.zone === "mid") color = "rgba(155, 224, 255, 0.42)";
      else if (n.zone === "deep") color = "rgba(165, 198, 255, 0.36)";
      else if (n.zone === "abyss") color = "rgba(130, 244, 232, 0.50)";

      c.save();
      c.translate(nx, ny);
      c.rotate(tilt);
      c.scale(s, s);
      c.fillStyle = color;
      c.strokeStyle = color;
      c.lineWidth = 1.9;
      c.lineCap = "round";
      c.lineJoin = "round";

      if (n.kind === "single") {
        // Eighth note ♪
        c.beginPath();
        c.ellipse(-2, 6, 4.2, 3.0, -0.35, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(1.5, 5);
        c.lineTo(1.5, -10);
        c.quadraticCurveTo(8.5, -8, 7.5, -1.5);
        c.stroke();
      } else {
        // Beamed eighth notes ♫
        c.beginPath();
        c.ellipse(-6.5, 6.5, 3.8, 2.7, -0.35, 0, Math.PI * 2);
        c.ellipse(5.5, 4.5, 3.8, 2.7, -0.35, 0, Math.PI * 2);
        c.fill();
        c.beginPath();
        c.moveTo(-3.2, 5.5);
        c.lineTo(-3.2, -9.5);
        c.lineTo(8.8, -11.5);
        c.lineTo(8.8, 3.5);
        c.stroke();
        c.lineWidth = 2.6;
        c.beginPath();
        c.moveTo(-3.2, -9.5);
        c.lineTo(8.8, -11.5);
        c.stroke();
      }
      c.restore();
    }
  }

  let lastDrawTs = 0;

  function renderFrame(ts) {
    if (!activeCanvas || !ctx || !document.body.contains(activeCanvas)) {
      stop();
      return;
    }
    if (document.hidden) {
      lastTs = 0;
      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
      return;
    }
    if (!reducedMotion && lastDrawTs && ts - lastDrawTs < 30) {
      rafId = requestAnimationFrame(renderFrame);
      return;
    }
    lastDrawTs = ts;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (!reducedMotion) {
      simTime += dt;
    }

    const w = sw;
    const h = sh;
    if (w > 20 && h > 20) {
      const waterY = h * 0.22;
      ctx.save();
      ctx.scale(dpr, dpr);

      drawSkyAndSun(ctx, w, h, waterY, simTime);
      drawOceanColumn(ctx, w, h, waterY, simTime);
      drawIceberg(ctx, w, h, waterY, simTime);
      drawFishSchool(ctx, w, h, simTime);
      drawSeaTurtle(ctx, w, h, simTime);
      drawJellyfish(ctx, w, h, simTime);
      drawGiantSquid(ctx, w, h, simTime);
      drawAnglerfish(ctx, w, h, simTime);
      drawAbyssalSeaMonster(ctx, w, h, simTime);
      drawAbyssalSeabedAndSkeleton(ctx, w, h, simTime);
      drawBubblesPlanktonAndNotes(ctx, w, h, waterY, simTime);

      // Tactile Island-Life cold-press watercolor print grain across the sky & upper water
      const grain = ensurePaperGrain(ctx);
      if (grain) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = grain;
        ctx.fillRect(0, 0, w, h * 0.65);
        ctx.restore();
      }

      ctx.restore();
    }

    if (!reducedMotion) {
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function resizeCanvas() {
    if (!activeCanvas) return;
    const rect = activeCanvas.getBoundingClientRect();
    sw = Math.max(320, Math.round(rect.width));
    sh = Math.max(820, Math.round(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    activeCanvas.width = Math.round(sw * dpr);
    activeCanvas.height = Math.round(sh * dpr);
    if (reducedMotion && ctx) {
      renderFrame(performance.now());
    }
  }

  function stop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (resizeObserver) {
      try { resizeObserver.disconnect(); } catch {}
      resizeObserver = null;
    }
    activeCanvas = null;
    ctx = null;
    lastTs = 0;
  }

  function mount(canvasEl) {
    stop();
    if (!canvasEl) return;
    activeCanvas = canvasEl;
    ctx = canvasEl.getContext("2d");
    if (!ctx) return;
    reducedMotion = Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    initEntities();
    resizeCanvas();

    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => resizeCanvas());
      resizeObserver.observe(canvasEl);
    }
    lastTs = 0;
    rafId = requestAnimationFrame(renderFrame);
  }

  window.FreqIcebergScene = { mount, stop };
})();
