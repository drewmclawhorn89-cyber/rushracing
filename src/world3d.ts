import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { TrackWorldData, TrackSample, TrackRamp } from './photoEngine';

export interface ProjectedScreenPoint {
  sx: number;
  sy: number;
  depth: number;
  visible: boolean;
  scalePxPerMeter: number;
}

export interface World3DCameraPose {
  camX: number;
  camY: number;
  camZ: number;
  lookX: number;
  lookY: number;
  lookZ: number;
  fovDeg: number;
  rollRad?: number;
}

interface SkidSegment {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

// ============================================================================
// PROCEDURAL PHOTOREALISTIC PBR TEXTURE GENERATORS
// ============================================================================

function createAsphaltTextures(isRain: boolean, isNight: boolean) {
  const W = 512;
  const H = 512;
  const [albedoC, aCtx] = makeCanvas(W, H);
  const [bumpC, bCtx] = makeCanvas(W, H);
  const [roughC, rCtx] = makeCanvas(W, H);
  const rng = seededRand(4217);

  // Base dark asphalt tone
  const baseL = isRain ? 24 : isNight ? 28 : 44;
  aCtx.fillStyle = `rgb(${baseL}, ${baseL + 2}, ${baseL + 6})`;
  aCtx.fillRect(0, 0, W, H);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, W, H);

  const baseR = isRain ? 92 : 215;
  rCtx.fillStyle = `rgb(${baseR},${baseR},${baseR})`;
  rCtx.fillRect(0, 0, W, H);

  // Subtle asphalt blotches & weathered variation
  for (let i = 0; i < 95; i++) {
    const x = rng() * W;
    const y = rng() * H;
    const rx = 18 + rng() * 68;
    const ry = 28 + rng() * 110;
    const delta = (rng() - 0.5) * 18;
    const c = Math.max(12, Math.min(82, baseL + delta));
    const g = aCtx.createRadialGradient(x, y, 2, x, y, Math.max(rx, ry));
    g.addColorStop(0, `rgba(${c}, ${c + 2}, ${c + 5}, 0.22)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = g;
    aCtx.fillRect(x - rx, y - ry, rx * 2, ry * 2);
  }

  // Fine mineral aggregate stone grain (albedo + bump)
  const aImg = aCtx.getImageData(0, 0, W, H);
  const bImg = bCtx.getImageData(0, 0, W, H);
  const ad = aImg.data;
  const bd = bImg.data;
  for (let i = 0; i < W * H; i++) {
    const n1 = (rng() - 0.5) * 26;
    const sparkle = rng() > 0.985 ? 24 : 0;
    const idx = i * 4;
    ad[idx] = Math.max(8, Math.min(255, ad[idx] + n1 + sparkle));
    ad[idx + 1] = Math.max(8, Math.min(255, ad[idx + 1] + n1 + sparkle));
    ad[idx + 2] = Math.max(10, Math.min(255, ad[idx + 2] + n1 + sparkle + 2));

    const bv = Math.max(0, Math.min(255, 128 + n1 * 3.4));
    bd[idx] = bv;
    bd[idx + 1] = bv;
    bd[idx + 2] = bv;
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle dual rubberized racing grooves (left and right tire paths)
  for (const gx of [W * 0.30, W * 0.44, W * 0.56, W * 0.70]) {
    const gg = aCtx.createLinearGradient(gx - 34, 0, gx + 34, 0);
    gg.addColorStop(0, 'rgba(8, 10, 14, 0)');
    gg.addColorStop(0.5, isRain ? 'rgba(6, 8, 12, 0.32)' : 'rgba(10, 12, 16, 0.26)');
    gg.addColorStop(1, 'rgba(8, 10, 14, 0)');
    aCtx.fillStyle = gg;
    aCtx.fillRect(gx - 34, 0, 68, H);
  }

  // Organic longitudinal tar-seal cracks
  aCtx.strokeStyle = 'rgba(10, 12, 16, 0.48)';
  aCtx.lineWidth = 1.6;
  bCtx.strokeStyle = 'rgba(40, 40, 40, 0.7)';
  bCtx.lineWidth = 2.0;
  for (let c = 0; c < 4; c++) {
    let cx = W * (0.18 + rng() * 0.64);
    aCtx.beginPath();
    bCtx.beginPath();
    aCtx.moveTo(cx, 0);
    bCtx.moveTo(cx, 0);
    for (let y = 16; y <= H; y += 16) {
      cx += (rng() - 0.5) * 7;
      aCtx.lineTo(cx, y);
      bCtx.lineTo(cx, y);
    }
    aCtx.stroke();
    bCtx.stroke();
  }

  // Crisp painted FIA white track-limit lines near edges
  const drawWeatheredLine = (x: number, w: number, color: string, alpha: number) => {
    aCtx.save();
    aCtx.globalAlpha = alpha;
    aCtx.fillStyle = color;
    aCtx.fillRect(x, 0, w, H);
    // Subtle rubber scuffing across paint
    aCtx.globalAlpha = 0.16;
    for (let k = 0; k < 24; k++) {
      aCtx.fillStyle = '#181c24';
      aCtx.fillRect(x, rng() * H, w, 2 + rng() * 6);
    }
    aCtx.restore();
  };
  drawWeatheredLine(W * 0.032, W * 0.018, '#f1f5f9', 0.88);
  drawWeatheredLine(W * 0.950, W * 0.018, '#f1f5f9', 0.88);

  // Subtle dashed center lane line
  aCtx.save();
  aCtx.fillStyle = isNight ? 'rgba(226, 232, 240, 0.42)' : 'rgba(241, 245, 249, 0.36)';
  for (let y = 24; y < H; y += 128) {
    aCtx.fillRect(W * 0.494, y, W * 0.012, 62);
  }
  aCtx.restore();

  // Rain puddle roughness mask (mirror-smooth puddles with damp surrounding asphalt)
  if (isRain) {
    for (let p = 0; p < 28; p++) {
      const px = rng() * W;
      const py = rng() * H;
      const rx = 24 + rng() * 64;
      const ry = 42 + rng() * 120;
      const pg = rCtx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
      pg.addColorStop(0, 'rgba(14, 14, 14, 0.92)');
      pg.addColorStop(0.55, 'rgba(32, 32, 32, 0.65)');
      pg.addColorStop(1, 'rgba(92, 92, 92, 0)');
      rCtx.fillStyle = pg;
      rCtx.beginPath();
      rCtx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
      rCtx.fill();
    }
  } else {
    // Subtle sheen variation along tire tracks on dry road
    for (const gx of [W * 0.36, W * 0.64]) {
      const rg = rCtx.createLinearGradient(gx - 42, 0, gx + 42, 0);
      rg.addColorStop(0, 'rgba(215,215,215,0)');
      rg.addColorStop(0.5, 'rgba(165,165,165,0.55)');
      rg.addColorStop(1, 'rgba(215,215,215,0)');
      rCtx.fillStyle = rg;
      rCtx.fillRect(gx - 42, 0, 84, H);
    }
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpC);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = 4;

  return { map, bumpMap, roughnessMap };
}

function createCurbTexture(colA: string, colB: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  const rng = seededRand(881);
  ctx.fillStyle = colA;
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = colB;
  ctx.fillRect(0, 128, 128, 128);

  // Concrete bevel shading & tire rubber scuffs
  const grad = ctx.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.34)');
  grad.addColorStop(0.22, 'rgba(255,255,255,0.12)');
  grad.addColorStop(0.82, 'rgba(0,0,0,0.08)');
  grad.addColorStop(1, 'rgba(0,0,0,0.38)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 256);

  // Joint grooves
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.fillRect(0, 0, 128, 3);
  ctx.fillRect(0, 126, 128, 4);

  // Grime & rubber marks
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = `rgba(15, 18, 24, ${0.06 + rng() * 0.14})`;
    ctx.fillRect(rng() * 128, rng() * 256, 6 + rng() * 22, 2 + rng() * 5);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createTerrainTexture(theme: string, isNight: boolean, isSunset: boolean): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const S = 512;
  const [c, ctx] = makeCanvas(S, S);
  const [bc, bCtx] = makeCanvas(S, S);
  const rng = seededRand(theme === 'desert' ? 301 : theme === 'mountain' ? 401 : theme === 'coastal' ? 501 : 201);

  if (theme === 'city') {
    ctx.fillStyle = isNight ? '#151922' : '#2c313b';
    ctx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, S, S);

    // Concrete plaza tiles & sidewalk seams
    ctx.strokeStyle = isNight ? 'rgba(8,10,15,0.55)' : 'rgba(20,24,32,0.45)';
    ctx.lineWidth = 2;
    for (let g = 0; g < S; g += 64) {
      ctx.beginPath();
      ctx.moveTo(g, 0); ctx.lineTo(g, S);
      ctx.moveTo(0, g); ctx.lineTo(S, g);
      ctx.stroke();

      bCtx.strokeStyle = '#404040';
      bCtx.beginPath();
      bCtx.moveTo(g, 0); bCtx.lineTo(g, S);
      bCtx.moveTo(0, g); bCtx.lineTo(S, g);
      bCtx.stroke();
    }
    for (let i = 0; i < 420; i++) {
      const shade = isNight ? 18 + rng() * 16 : 36 + rng() * 24;
      ctx.fillStyle = `rgba(${shade}, ${shade + 3}, ${shade + 8}, 0.25)`;
      ctx.fillRect(rng() * S, rng() * S, 8 + rng() * 32, 8 + rng() * 32);
    }
  } else if (theme === 'desert') {
    ctx.fillStyle = isNight ? '#2a1c14' : isSunset ? '#965632' : '#ad6d41';
    ctx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, S, S);

    // Wind-rippled sand & red earth patches
    for (let i = 0; i < 160; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 14 + rng() * 52;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const warm = rng() > 0.5;
      g.addColorStop(0, warm ? 'rgba(194, 128, 76, 0.28)' : 'rgba(104, 52, 28, 0.26)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Desert pebbles & dry scrub dots
    for (let i = 0; i < 900; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const sz = 1 + rng() * 3.5;
      const scrub = rng() > 0.94;
      ctx.fillStyle = scrub ? 'rgba(64, 78, 42, 0.65)' : `rgba(${70 + rng() * 75}, ${42 + rng() * 45}, ${24 + rng() * 25}, 0.45)`;
      ctx.beginPath();
      ctx.arc(x, y, scrub ? sz * 1.9 : sz, 0, Math.PI * 2);
      ctx.fill();
      bCtx.fillStyle = scrub ? '#b8b8b8' : '#a0a0a0';
      bCtx.fillRect(x, y, sz, sz);
    }
  } else {
    // Mountain & Coastal realistic turf / alpine ground
    ctx.fillStyle = isNight ? '#0e1b13' : theme === 'coastal' ? '#365536' : '#28452a';
    ctx.fillRect(0, 0, S, S);
    bCtx.fillStyle = '#808080';
    bCtx.fillRect(0, 0, S, S);

    for (let i = 0; i < 180; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 18 + rng() * 64;
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      const patch = rng();
      g.addColorStop(
        0,
        patch > 0.65
          ? 'rgba(78, 108, 54, 0.26)'
          : patch > 0.3
            ? 'rgba(32, 54, 30, 0.28)'
            : 'rgba(84, 76, 62, 0.24)'
      );
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // Fine grass blades & rock flecks
    for (let i = 0; i < 1800; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const h = 3 + rng() * 6;
      ctx.fillStyle = rng() > 0.5 ? 'rgba(92, 128, 62, 0.34)' : 'rgba(22, 42, 24, 0.38)';
      ctx.fillRect(x, y, 1.5, h);
      bCtx.fillStyle = rng() > 0.5 ? '#9c9c9c' : '#646464';
      bCtx.fillRect(x, y, 2, h);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(42, 42);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const bumpMap = new THREE.CanvasTexture(bc);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(42, 42);

  return { map, bumpMap };
}

function createBuildingFacadeTextures(variant: number, isNight: boolean, isSunset: boolean) {
  const W = 512;
  const H = 1024;
  const [ac, aCtx] = makeCanvas(W, H);
  const [ec, eCtx] = makeCanvas(W, H);
  const [rc, rCtx] = makeCanvas(W, H);
  const rng = seededRand(900 + variant * 137);

  // Structural concrete/steel frame tone
  const frameColors = ['#1f2633', '#29303d', '#19202b'];
  const glassTints = ['#1b2f45', '#20323f', '#252d3c'];
  aCtx.fillStyle = frameColors[variant % frameColors.length];
  aCtx.fillRect(0, 0, W, H);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, W, H);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, W, H);

  const cols = variant === 0 ? 14 : variant === 1 ? 12 : 16;
  const rows = variant === 0 ? 32 : variant === 1 ? 26 : 36;
  const padX = variant === 2 ? 5 : 7;
  const padY = variant === 2 ? 6 : 8;
  const cellW = W / cols;
  const cellH = H / rows;

  for (let r = 0; r < rows; r++) {
    const isMechFloor = r > 0 && r % 11 === 0;
    const floorLitBias = rng();
    // Subtle architectural spandrel ledge between floors
    aCtx.fillStyle = 'rgba(0,0,0,0.28)';
    aCtx.fillRect(0, r * cellH, W, 2);

    for (let c = 0; c < cols; c++) {
      const x = c * cellW + padX * 0.5;
      const y = r * cellH + padY * 0.5;
      const w = cellW - padX;
      const h = cellH - padY;

      if (isMechFloor) {
        aCtx.fillStyle = '#11151d';
        aCtx.fillRect(x, y, w, h);
        continue;
      }

      const gGrad = aCtx.createLinearGradient(x, y, x, y + h);
      gGrad.addColorStop(0, isSunset ? '#495870' : glassTints[variant % glassTints.length]);
      gGrad.addColorStop(0.55, '#111a26');
      gGrad.addColorStop(1, '#1b2a3c');
      aCtx.fillStyle = gGrad;
      aCtx.fillRect(x, y, w, h);

      rCtx.fillStyle = '#242424';
      rCtx.fillRect(x, y, w, h);

      const litChance = isNight ? 0.40 : isSunset ? 0.28 : 0.06;
      const isLit = rng() < litChance * (0.45 + floorLitBias * 0.95);
      if (isLit) {
        const warm = rng() > 0.30;
        const lum = 0.48 + rng() * 0.50;
        const litCol = warm
          ? `rgba(${Math.round(255 * lum)}, ${Math.round(212 * lum)}, ${Math.round(138 * lum)}, 1)`
          : `rgba(${Math.round(182 * lum)}, ${Math.round(220 * lum)}, ${Math.round(255 * lum)}, 1)`;
        eCtx.fillStyle = litCol;
        eCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
        eCtx.fillStyle = 'rgba(0,0,0,0.34)';
        eCtx.fillRect(x + 1, y + h * 0.55, w - 2, h * 0.44);

        aCtx.fillStyle = warm ? 'rgba(253, 224, 150, 0.30)' : 'rgba(186, 230, 253, 0.24)';
        aCtx.fillRect(x + 1, y + 1, w - 2, h - 2);
      }
    }
  }

  const map = new THREE.CanvasTexture(ac);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const emissiveMap = new THREE.CanvasTexture(ec);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(rc);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap, roughnessMap };
}

function createRealisticTreeCardTexture(kind: 'pine' | 'palm'): THREE.CanvasTexture {
  const W = 256;
  const H = 384;
  const [c, ctx] = makeCanvas(W, H);
  const rng = seededRand(kind === 'pine' ? 777 : 888);
  ctx.clearRect(0, 0, W, H);

  if (kind === 'pine') {
    // Realistic furrowed cedar/pine trunk
    const trunkGrad = ctx.createLinearGradient(W * 0.45, 0, W * 0.55, 0);
    trunkGrad.addColorStop(0, '#2a1d15');
    trunkGrad.addColorStop(0.5, '#4b3324');
    trunkGrad.addColorStop(1, '#1e140e');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(W * 0.46, H * 0.99);
    ctx.lineTo(W * 0.485, H * 0.14);
    ctx.lineTo(W * 0.515, H * 0.14);
    ctx.lineTo(W * 0.54, H * 0.99);
    ctx.closePath();
    ctx.fill();

    // Organic layered pine boughs & needle clusters (bottom to top)
    const tiers = 16;
    for (let t = 0; t < tiers; t++) {
      const frac = t / (tiers - 1); // 0 = bottom, 1 = top
      const ty = H * (0.86 - frac * 0.78);
      const spread = W * (0.44 * (1 - frac * 0.84) + 0.05);
      const boughs = 10 + Math.round((1 - frac) * 14);
      for (let b = 0; b < boughs; b++) {
        const side = (b / Math.max(1, boughs - 1)) * 2 - 1;
        const bx = W * 0.5 + side * spread * (0.35 + rng() * 0.68);
        const by = ty + Math.abs(side) * (10 + rng() * 14) + (rng() - 0.5) * 10;
        const rx = 10 + (1 - frac * 0.6) * 16 + rng() * 10;
        const ry = 7 + (1 - frac * 0.5) * 8 + rng() * 5;
        // Directional sunlight: warm sunlit highlight on upper-right, deep shadow below
        const lit = clamp01(0.25 + frac * 0.4 + side * 0.25 + (rng() - 0.5) * 0.25);
        const rCol = Math.round(18 + lit * 44);
        const gCol = Math.round(42 + lit * 68);
        const bCol = Math.round(24 + lit * 28);
        ctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
        ctx.beginPath();
        ctx.ellipse(bx, by, rx, ry, side * 0.35, 0, Math.PI * 2);
        ctx.fill();

        // Fine pine needle tufts around bough silhouette
        for (let n = 0; n < 5; n++) {
          const ang = rng() * Math.PI * 2;
          ctx.fillRect(bx + Math.cos(ang) * rx * 0.85, by + Math.sin(ang) * ry * 0.85, 3, 2);
        }
      }
    }
  } else {
    // Mediterranean coastal palm / cypress mix
    const trunkGrad = ctx.createLinearGradient(W * 0.44, 0, W * 0.56, 0);
    trunkGrad.addColorStop(0, '#3e2f23');
    trunkGrad.addColorStop(0.5, '#6e5642');
    trunkGrad.addColorStop(1, '#2b2018');
    ctx.fillStyle = trunkGrad;
    ctx.beginPath();
    ctx.moveTo(W * 0.45, H * 0.99);
    ctx.quadraticCurveTo(W * 0.47, H * 0.58, W * 0.49, H * 0.28);
    ctx.lineTo(W * 0.53, H * 0.28);
    ctx.quadraticCurveTo(W * 0.52, H * 0.58, W * 0.55, H * 0.99);
    ctx.closePath();
    ctx.fill();

    // Sweeping arched palm fronds with individual leaflets
    const cx = W * 0.51;
    const cy = H * 0.29;
    const frondAngles = [-2.55, -2.05, -1.55, -1.05, -0.55, -0.1, 0.38, -2.95, 0.72];
    for (let f = 0; f < frondAngles.length; f++) {
      const ang = frondAngles[f];
      const len = 76 + (f % 3) * 18;
      const ex = cx + Math.cos(ang) * len;
      const ey = cy + Math.sin(ang) * len * 0.78 + 24;
      const mx = (cx + ex) * 0.5;
      const my = Math.min(cy, ey) - 20;

      ctx.strokeStyle = '#3b6429';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      for (let s = 0.14; s <= 0.96; s += 0.075) {
        const px = (1 - s) * (1 - s) * cx + 2 * (1 - s) * s * mx + s * s * ex;
        const py = (1 - s) * (1 - s) * cy + 2 * (1 - s) * s * my + s * s * ey;
        const leafLen = Math.sin(s * Math.PI) * 28 + 6;
        const lit = 0.35 + (f % 4) * 0.16;
        ctx.strokeStyle = `rgb(${Math.round(32 + lit * 48)}, ${Math.round(78 + lit * 68)}, ${Math.round(28 + lit * 22)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + (Math.cos(ang) >= 0 ? 5 : -5), py + leafLen);
        ctx.stroke();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createChevronSignTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#111827';
  ctx.beginPath();
  ctx.moveTo(22, 16);
  ctx.lineTo(66, 16);
  ctx.lineTo(106, 64);
  ctx.lineTo(66, 112);
  ctx.lineTo(22, 112);
  ctx.lineTo(62, 64);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#111827';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGantryBannerTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(1024, 192);
  const bg = ctx.createLinearGradient(0, 0, 0, 192);
  bg.addColorStop(0, '#0f172a');
  bg.addColorStop(0.5, '#182032');
  bg.addColorStop(1, '#090d16');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1024, 192);

  // Subtle racing accent stripes
  ctx.fillStyle = '#ff2a55';
  ctx.fillRect(0, 0, 1024, 12);
  ctx.fillStyle = '#00e5ff';
  ctx.fillRect(0, 180, 1024, 12);

  // Checkered flank accents
  for (let r = 0; r < 6; r++) {
    for (let k = 0; k < 4; k++) {
      ctx.fillStyle = (r + k) % 2 === 0 ? '#f8fafc' : '#0f172a';
      ctx.fillRect(24 + k * 24, 24 + r * 24, 24, 24);
      ctx.fillRect(904 + k * 24, 24 + r * 24, 24, 24);
    }
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 84px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('RUSH RACING', 512, 96);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createMesaTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const rng = seededRand(1234);
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, '#b56038');
  g.addColorStop(0.25, '#8f4426');
  g.addColorStop(0.42, '#c07144');
  g.addColorStop(0.62, '#7c371d');
  g.addColorStop(0.82, '#9c4f2d');
  g.addColorStop(1, '#662f1a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  // Sedimentary geological strata
  for (let y = 0; y < 256; y += 6) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(235, 165, 115, 0.14)' : 'rgba(42, 16, 8, 0.18)';
    ctx.fillRect(0, y, 256, 2 + rng() * 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createGlowDiscTexture(innerColor: string, midColor: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.38, midColor);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCheckeredStripTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 64);
  const cols = 16;
  const rows = 4;
  const cw = 256 / cols;
  const ch = 64 / rows;
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      ctx.fillStyle = (r + k) % 2 === 0 ? '#e8edf2' : '#11141a';
      ctx.fillRect(k * cw, r * ch, cw, ch);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function createBoostPadTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 256);
  ctx.fillStyle = '#071324';
  ctx.fillRect(0, 0, 128, 256);
  ctx.strokeStyle = '#00e5ff';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 248);

  for (let i = 0; i < 3; i++) {
    const y = 52 + i * 74;
    const grad = ctx.createLinearGradient(0, y - 24, 0, y + 24);
    grad.addColorStop(0, '#e0f2fe');
    grad.addColorStop(0.5, '#00e5ff');
    grad.addColorStop(1, '#0284c7');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(64, y - 28);
    ctx.lineTo(108, y + 8);
    ctx.lineTo(108, y + 26);
    ctx.lineTo(64, y - 8);
    ctx.lineTo(20, y + 26);
    ctx.lineTo(20, y + 8);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createRampSurfaceTexture(kind: TrackRamp['kind']): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 512);
  if (kind === 'kicker') {
    const grad = ctx.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, '#f97316');
    grad.addColorStop(0.55, '#ea580c');
    grad.addColorStop(1, '#1e293b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 512);
    // Side hazard curbs
    for (let y = 0; y < 512; y += 64) {
      ctx.fillStyle = (y / 64) % 2 === 0 ? '#facc15' : '#0f172a';
      ctx.fillRect(0, y, 22, 64);
      ctx.fillRect(234, y, 22, 64);
    }
    // Launch chevron arrows pointing toward lip (v=0 is top/exit, wait v runs bottom->top)
    for (let i = 0; i < 4; i++) {
      const cy = 80 + i * 110;
      ctx.fillStyle = i === 0 ? '#fef08a' : 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.moveTo(128, cy - 36);
      ctx.lineTo(206, cy + 20);
      ctx.lineTo(206, cy + 44);
      ctx.lineTo(128, cy - 12);
      ctx.lineTo(50, cy + 44);
      ctx.lineTo(50, cy + 20);
      ctx.closePath();
      ctx.fill();
    }
  } else if (kind === 'tabletop') {
    ctx.fillStyle = '#272c36';
    ctx.fillRect(0, 0, 256, 512);
    for (let y = 0; y < 512; y += 48) {
      ctx.fillStyle = (y / 48) % 2 === 0 ? '#f97316' : '#f8fafc';
      ctx.fillRect(0, y, 20, 48);
      ctx.fillRect(236, y, 20, 48);
    }
    // Grip treads and launch/landing markers
    ctx.fillStyle = 'rgba(250, 204, 21, 0.78)';
    for (let y = 24; y < 512; y += 84) {
      ctx.fillRect(46, y, 164, 10);
    }
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(36, 130, 184, 14);
    ctx.fillRect(36, 368, 184, 14);
  } else if (kind === 'bridge') {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, 256, 512);
    // Steel expansion ribs
    for (let y = 0; y < 512; y += 32) {
      ctx.fillStyle = y % 64 === 0 ? '#475569' : '#1e293b';
      ctx.fillRect(16, y, 224, 6);
    }
    // Crisp yellow highway bridge edge lines & dashed center
    ctx.fillStyle = '#facc15';
    ctx.fillRect(14, 0, 10, 512);
    ctx.fillRect(232, 0, 10, 512);
    ctx.fillStyle = '#e2e8f0';
    for (let y = 16; y < 512; y += 64) {
      ctx.fillRect(123, y, 10, 36);
    }
  } else {
    // Whoops supercross rollers
    ctx.fillStyle = '#5c3c24';
    ctx.fillRect(0, 0, 256, 512);
    for (let y = 0; y < 512; y += 44) {
      ctx.fillStyle = (y / 44) % 2 === 0 ? 'rgba(251, 146, 60, 0.35)' : 'rgba(30, 20, 14, 0.42)';
      ctx.fillRect(20, y, 216, 22);
      ctx.fillStyle = (y / 44) % 2 === 0 ? '#f97316' : '#f8fafc';
      ctx.fillRect(0, y, 16, 44);
      ctx.fillRect(240, y, 16, 44);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function evalRampLocalHeight(ramp: TrackRamp, along: number): number {
  const L = ramp.length;
  const halfL = L * 0.5;
  if (along < -halfL || along > halfL) return 0;
  const u = (along + halfL) / L;
  const H = ramp.height;
  if (ramp.kind === 'kicker') {
    if (u <= 0.90) {
      const t = u / 0.90;
      return H * t * t * (1.28 - 0.28 * t);
    }
    return Math.max(0, H * (1 - (u - 0.90) / 0.10));
  }
  if (ramp.kind === 'tabletop') {
    if (u < 0.28) {
      const t = u / 0.28;
      return H * (0.5 - 0.5 * Math.cos(Math.PI * t));
    }
    if (u <= 0.72) return H;
    const t = (u - 0.72) / 0.28;
    return H * (0.5 + 0.5 * Math.cos(Math.PI * t));
  }
  if (ramp.kind === 'bridge') {
    return H * 0.5 * (1 - Math.cos(2 * Math.PI * u));
  }
  const bumps = Math.max(2, ramp.bumps || 3);
  return H * Math.sin(Math.PI * u) * 0.5 * (1 - Math.cos(2 * Math.PI * bumps * u));
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ============================================================================
// SPLINE RIBBON GEOMETRY BUILDER
// ============================================================================

function buildRibbonGeometry(
  samples: TrackSample[],
  latLeft: number,
  latRight: number,
  yLeft: number,
  yRight: number,
  uScale: number,
  vRepeatMeters: number,
  totalLength: number
): THREE.BufferGeometry {
  const N = samples.length;
  const positions = new Float32Array((N + 1) * 2 * 3);
  const normals = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const lx = s.pos.x + s.right.x * latLeft;
    const lz = s.pos.z + s.right.z * latLeft;
    const rx = s.pos.x + s.right.x * latRight;
    const rz = s.pos.z + s.right.z * latRight;

    const vi = i * 2;
    positions[vi * 3] = lx;
    positions[vi * 3 + 1] = s.y + yLeft;
    positions[vi * 3 + 2] = lz;

    positions[(vi + 1) * 3] = rx;
    positions[(vi + 1) * 3 + 1] = s.y + yRight;
    positions[(vi + 1) * 3 + 2] = rz;

    normals[vi * 3] = 0; normals[vi * 3 + 1] = 1; normals[vi * 3 + 2] = 0;
    normals[(vi + 1) * 3] = 0; normals[(vi + 1) * 3 + 1] = 1; normals[(vi + 1) * 3 + 2] = 0;

    const vCoord = (i / N) * (totalLength / vRepeatMeters);
    uvs[vi * 2] = 0;
    uvs[vi * 2 + 1] = vCoord;
    uvs[(vi + 1) * 2] = uScale;
    uvs[(vi + 1) * 2 + 1] = vCoord;

    if (i < N) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildWallRibbonGeometry(
  samples: TrackSample[],
  lat: number,
  yBottom: number,
  yTop: number,
  facingSign: 1 | -1
): THREE.BufferGeometry {
  const N = samples.length;
  const positions = new Float32Array((N + 1) * 2 * 3);
  const normals = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const x = s.pos.x + s.right.x * lat;
    const z = s.pos.z + s.right.z * lat;

    const vi = i * 2;
    positions[vi * 3] = x;
    positions[vi * 3 + 1] = s.y + yBottom;
    positions[vi * 3 + 2] = z;

    positions[(vi + 1) * 3] = x;
    positions[(vi + 1) * 3 + 1] = s.y + yTop;
    positions[(vi + 1) * 3 + 2] = z;

    const nx = s.right.x * facingSign;
    const nz = s.right.z * facingSign;
    normals[vi * 3] = nx; normals[vi * 3 + 1] = 0.12; normals[vi * 3 + 2] = nz;
    normals[(vi + 1) * 3] = nx; normals[(vi + 1) * 3 + 1] = 0.12; normals[(vi + 1) * 3 + 2] = nz;

    uvs[vi * 2] = i * 0.25; uvs[vi * 2 + 1] = 0;
    uvs[(vi + 1) * 2] = i * 0.25; uvs[(vi + 1) * 2 + 1] = 1;

    if (i < N) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      if (facingSign > 0) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

function buildEmbankmentGeometry(
  samples: TrackSample[],
  latTop: number,
  latBottom: number,
  yTopOffset: number,
  yBottomAbs: number,
  facingSign: 1 | -1
): THREE.BufferGeometry {
  const N = samples.length;
  const positions = new Float32Array((N + 1) * 2 * 3);
  const uvs = new Float32Array((N + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= N; i++) {
    const s = samples[i % N];
    const xt = s.pos.x + s.right.x * latTop;
    const zt = s.pos.z + s.right.z * latTop;
    const xb = s.pos.x + s.right.x * latBottom;
    const zb = s.pos.z + s.right.z * latBottom;

    const vi = i * 2;
    positions[vi * 3] = xb;
    positions[vi * 3 + 1] = yBottomAbs;
    positions[vi * 3 + 2] = zb;

    positions[(vi + 1) * 3] = xt;
    positions[(vi + 1) * 3 + 1] = s.y + yTopOffset;
    positions[(vi + 1) * 3 + 2] = zt;

    uvs[vi * 2] = i * 0.2; uvs[vi * 2 + 1] = 0;
    uvs[(vi + 1) * 2] = i * 0.2; uvs[(vi + 1) * 2 + 1] = 1;

    if (i < N) {
      const a = vi;
      const b = vi + 1;
      const c = vi + 2;
      const d = vi + 3;
      if (facingSign > 0) {
        indices.push(a, b, c, b, d, c);
      } else {
        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ============================================================================
// MAIN THREE.JS PBR REAL-LIFE 3D WORLD ENGINE
// ============================================================================

export class RealWorld3DEngine {
  available = false;
  renderer!: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  camera!: THREE.PerspectiveCamera;
  worldGroup!: THREE.Group;

  sunLight!: THREE.DirectionalLight;
  hemiLight!: THREE.HemisphereLight;
  headlightLeft!: THREE.SpotLight;
  headlightRight!: THREE.SpotLight;
  headlightTarget!: THREE.Object3D;

  skyDome: THREE.Mesh | null = null;
  oceanMesh: THREE.Mesh | null = null;
  oceanNormalTex: THREE.CanvasTexture | null = null;

  boostPadMeshes: Array<{ id: number; mat: THREE.MeshStandardMaterial }> = [];
  coinMeshes: Array<{ id: number; mesh: THREE.Mesh; baseY: number; phase: number }> = [];
  skidMarks: SkidSegment[] = [];
  skidGeo: THREE.PlaneGeometry | null = null;

  currentTrackKey = '';
  currentBgTexKey = '';
  pmremGen: THREE.PMREMGenerator | null = null;
  envRT: THREE.WebGLRenderTarget | null = null;

  width = 1280;
  height = 720;
  dpr = 1;
  private tempVec = new THREE.Vector3();

  constructor() {
    try {
      const canvas = document.createElement('canvas');
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true
      });
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.12;
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.35, 1600);
      this.worldGroup = new THREE.Group();
      this.scene.add(this.worldGroup);

      this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 0.9);
      this.scene.add(this.hemiLight);

      this.sunLight = new THREE.DirectionalLight(0xfff5e4, 2.4);
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.width = 1024;
      this.sunLight.shadow.mapSize.height = 1024;
      this.sunLight.shadow.camera.near = 5;
      this.sunLight.shadow.camera.far = 260;
      const d = 82;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0005;
      this.scene.add(this.sunLight);
      this.scene.add(this.sunLight.target);

      // Night headlights
      this.headlightTarget = new THREE.Object3D();
      this.scene.add(this.headlightTarget);
      this.headlightLeft = new THREE.SpotLight(0xfff4d6, 0, 120, Math.PI * 0.24, 0.55, 1.1);
      this.headlightRight = new THREE.SpotLight(0xfff4d6, 0, 120, Math.PI * 0.24, 0.55, 1.1);
      this.headlightLeft.target = this.headlightTarget;
      this.headlightRight.target = this.headlightTarget;
      this.scene.add(this.headlightLeft, this.headlightRight);

      this.pmremGen = new THREE.PMREMGenerator(this.renderer);
      this.skidGeo = new THREE.PlaneGeometry(0.42, 1.65);
      this.skidGeo.rotateX(-Math.PI / 2);

      this.available = true;
    } catch {
      this.available = false;
    }
  }

  resize(width: number, height: number, dpr: number) {
    if (!this.available) return;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = Math.min(dpr, 1.5); // crisp and fast 60fps
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  private buildEnvironmentReflection(weather: string) {
    if (!this.pmremGen) return;
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    const envScene = new THREE.Scene();
    const isNight = weather === 'night';
    const isSunset = weather === 'sunset';
    const isRain = weather === 'rain';

    const skyGeo = new THREE.SphereGeometry(40, 24, 16);
    const [sc, sctx] = makeCanvas(256, 128);
    const sg = sctx.createLinearGradient(0, 0, 0, 128);
    if (isNight) {
      sg.addColorStop(0, '#040814');
      sg.addColorStop(0.5, '#13203d');
      sg.addColorStop(0.65, '#1e293b');
      sg.addColorStop(1, '#090c14');
    } else if (isSunset) {
      sg.addColorStop(0, '#1e2959');
      sg.addColorStop(0.42, '#b45348');
      sg.addColorStop(0.54, '#ffab66');
      sg.addColorStop(0.66, '#402620');
      sg.addColorStop(1, '#141218');
    } else if (isRain) {
      sg.addColorStop(0, '#2c3a4c');
      sg.addColorStop(0.5, '#64748b');
      sg.addColorStop(0.65, '#334155');
      sg.addColorStop(1, '#141920');
    } else {
      sg.addColorStop(0, '#1e5bb8');
      sg.addColorStop(0.46, '#93c5fd');
      sg.addColorStop(0.54, '#e0f2fe');
      sg.addColorStop(0.66, '#475569');
      sg.addColorStop(1, '#1e242c');
    }
    sctx.fillStyle = sg;
    sctx.fillRect(0, 0, 256, 128);

    // Bright solar hotspot in env map for realistic specular glint on wet asphalt & steel
    if (!isNight) {
      const sunG = sctx.createRadialGradient(168, isSunset ? 62 : 44, 2, 168, isSunset ? 62 : 44, 34);
      sunG.addColorStop(0, isRain ? 'rgba(226,232,240,0.65)' : 'rgba(255,250,235,1.0)');
      sunG.addColorStop(0.4, isSunset ? 'rgba(255,150,70,0.6)' : 'rgba(255,244,210,0.35)');
      sunG.addColorStop(1, 'rgba(255,255,255,0)');
      sctx.fillStyle = sunG;
      sctx.fillRect(120, 10, 96, 96);
    }

    const envTex = new THREE.CanvasTexture(sc);
    envTex.colorSpace = THREE.SRGBColorSpace;
    const skyMat = new THREE.MeshBasicMaterial({ map: envTex, side: THREE.BackSide });
    envScene.add(new THREE.Mesh(skyGeo, skyMat));

    this.envRT = this.pmremGen.fromScene(envScene, 0.02);
    this.scene.environment = this.envRT.texture;

    skyGeo.dispose();
    skyMat.dispose();
    envTex.dispose();
  }

  private clearWorld() {
    while (this.worldGroup.children.length > 0) {
      const child = this.worldGroup.children[0];
      this.worldGroup.remove(child);
      child.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (m.geometry && m.geometry !== this.skidGeo) m.geometry.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((mat) => {
            if (mat) mat.dispose();
          });
        }
      });
    }
    this.boostPadMeshes = [];
    this.coinMeshes = [];
    this.skidMarks = [];
    this.skyDome = null;
    this.oceanMesh = null;
    this.oceanNormalTex = null;
  }

  ensureTrackBuilt(track: TrackWorldData, bgImage: HTMLImageElement | null) {
    if (!this.available) return;
    const bgReady = Boolean(bgImage && bgImage.complete && bgImage.naturalWidth > 0);
    const trackKey = `${track.def.id}:${track.weather}:${track.hazards.length}:${track.boostPads.length}:${track.ramps?.length || 0}`;
    if (this.currentTrackKey === trackKey) {
      if (bgReady && this.currentBgTexKey !== trackKey) {
        this.updateSkyDomeTexture(track, bgImage!);
        this.currentBgTexKey = trackKey;
      }
      return;
    }

    this.clearWorld();
    this.currentTrackKey = trackKey;
    this.currentBgTexKey = bgReady ? trackKey : '';

    const weather = track.weather;
    const isNight = weather === 'night';
    const isSunset = weather === 'sunset';
    const isRain = weather === 'rain';
    const theme = track.def.theme;

    // 1. Lighting, Tone Mapping, Environment & Aerial Fog
    this.buildEnvironmentReflection(weather);

    if (isNight) {
      this.renderer.toneMappingExposure = 1.18;
      this.scene.background = new THREE.Color(0x040916);
      this.scene.fog = new THREE.FogExp2(0x090f1d, 0.0034);
      this.hemiLight.color.setHex(0x3b5998);
      this.hemiLight.groundColor.setHex(0x0c111d);
      this.hemiLight.intensity = 0.78;
      this.sunLight.color.setHex(0x8bb4ff);
      this.sunLight.intensity = 0.75;
    } else if (isSunset) {
      this.renderer.toneMappingExposure = 1.14;
      this.scene.background = new THREE.Color(0x1e214d);
      this.scene.fog = new THREE.FogExp2(0xc4755e, 0.0020);
      this.hemiLight.color.setHex(0xffb480);
      this.hemiLight.groundColor.setHex(0x362228);
      this.hemiLight.intensity = 0.94;
      this.sunLight.color.setHex(0xff9b54);
      this.sunLight.intensity = 2.85;
    } else if (isRain) {
      this.renderer.toneMappingExposure = 1.10;
      this.scene.background = new THREE.Color(0x283546);
      this.scene.fog = new THREE.FogExp2(0x475569, 0.0031);
      this.hemiLight.color.setHex(0xa8b8cc);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 1.12;
      this.sunLight.color.setHex(0xcbd5e1);
      this.sunLight.intensity = 1.40;
    } else {
      this.renderer.toneMappingExposure = 1.12;
      this.scene.background = new THREE.Color(0x1b4ea6);
      this.scene.fog = new THREE.FogExp2(theme === 'desert' ? 0xdcc4a6 : 0xbdd7ee, 0.00165);
      this.hemiLight.color.setHex(0xdbeafe);
      this.hemiLight.groundColor.setHex(theme === 'desert' ? 0x6b4226 : 0x2f3e2e);
      this.hemiLight.intensity = 0.98;
      this.sunLight.color.setHex(0xfff5e2);
      this.sunLight.intensity = 2.60;
    }

    // 2. 360° Seamless Closed Photographic Sky Sphere (zero zenith seam!)
    const skyGeo = new THREE.SphereGeometry(950, 48, 32);
    const skyMat = new THREE.MeshBasicMaterial({
      side: THREE.BackSide,
      fog: false,
      depthWrite: false,
      color: isNight ? 0x4b5f88 : isRain ? 0x8ea1b5 : isSunset ? 0xffd2b8 : 0xffffff
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.renderOrder = -10;
    this.worldGroup.add(this.skyDome);
    if (bgReady && bgImage) {
      this.updateSkyDomeTexture(track, bgImage);
    } else {
      this.applyFallbackSkyTexture(weather);
    }

    // 3. Textured PBR Terrain Ground Plane
    const terrainTex = createTerrainTexture(theme, isNight, isSunset);
    const groundGeo = new THREE.PlaneGeometry(2600, 2600);
    groundGeo.rotateX(-Math.PI / 2);
    const groundMat = new THREE.MeshStandardMaterial({
      map: terrainTex.map,
      bumpMap: terrainTex.bumpMap,
      bumpScale: theme === 'city' ? 0.12 : 0.45,
      roughness: isRain ? 0.58 : 0.92,
      metalness: 0.02
    });
    const groundMesh = new THREE.Mesh(groundGeo, groundMat);
    groundMesh.position.y = -0.14;
    groundMesh.receiveShadow = true;
    this.worldGroup.add(groundMesh);

    // Coastal shimmering ocean water bay
    if (theme === 'coastal') {
      const [wc, wctx] = makeCanvas(256, 256);
      wctx.fillStyle = '#808080';
      wctx.fillRect(0, 0, 256, 256);
      const wrng = seededRand(555);
      for (let i = 0; i < 360; i++) {
        wctx.fillStyle = wrng() > 0.5 ? 'rgba(220,220,220,0.22)' : 'rgba(40,40,40,0.22)';
        wctx.fillRect(wrng() * 256, wrng() * 256, 16 + wrng() * 34, 2 + wrng() * 4);
      }
      this.oceanNormalTex = new THREE.CanvasTexture(wc);
      this.oceanNormalTex.wrapS = THREE.RepeatWrapping;
      this.oceanNormalTex.wrapT = THREE.RepeatWrapping;
      this.oceanNormalTex.repeat.set(36, 36);

      const oceanGeo = new THREE.PlaneGeometry(2600, 1400);
      oceanGeo.rotateX(-Math.PI / 2);
      const oceanMat = new THREE.MeshStandardMaterial({
        color: isNight ? 0x06192c : isRain ? 0x1e3a4c : isSunset ? 0x0e4f70 : 0x0b6fa4,
        bumpMap: this.oceanNormalTex,
        bumpScale: 0.35,
        roughness: 0.16,
        metalness: 0.62,
        envMapIntensity: 1.45
      });
      this.oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
      this.oceanMesh.position.set(0, -0.06, -1080);
      this.worldGroup.add(this.oceanMesh);
    }

    // 4. Spline-Swept Photorealistic Asphalt Road + Runoff Shoulders + 3D Curbs + Guardrails
    const samps = track.samples;
    const halfW = track.halfW;
    const shoulder = track.shoulder;
    const curbW = Math.max(0.95, halfW * 0.12);
    const totalLen = track.totalLength;

    // Outer shoulder apron
    const shoulderGeo = buildRibbonGeometry(samps, -halfW - shoulder, halfW + shoulder, -0.04, -0.04, 1, 14, totalLen);
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: theme === 'desert' ? 0x6f4a32 : theme === 'city' ? 0x3b4250 : 0x434a54,
      roughness: isRain ? 0.45 : 0.9,
      metalness: 0.05
    });
    const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
    shoulderMesh.receiveShadow = true;
    this.worldGroup.add(shoulderMesh);

    // Main PBR Asphalt Road
    const asphaltTex = createAsphaltTextures(isRain, isNight);
    const roadGeo = buildRibbonGeometry(samps, -halfW, halfW, 0.015, 0.015, 1, 18, totalLen);
    const roadMat = new THREE.MeshStandardMaterial({
      map: asphaltTex.map,
      bumpMap: asphaltTex.bumpMap,
      bumpScale: isRain ? 0.07 : 0.16,
      roughnessMap: asphaltTex.roughnessMap,
      roughness: isRain ? 0.84 : 0.92,
      metalness: isRain ? 0.28 : 0.05,
      envMapIntensity: isRain ? 1.85 : isNight ? 0.85 : 0.55
    });
    const roadMesh = new THREE.Mesh(roadGeo, roadMat);
    roadMesh.receiveShadow = true;
    this.worldGroup.add(roadMesh);

    // Left & Right 3D Beveled Rumble Curbs
    const curbTex = createCurbTexture(track.def.curbColors[0], track.def.curbColors[1]);
    const curbMat = new THREE.MeshStandardMaterial({
      map: curbTex,
      roughness: isRain ? 0.35 : 0.78,
      metalness: 0.04
    });
    const leftCurbGeo = buildRibbonGeometry(samps, -halfW - curbW, -halfW + 0.04, 0.10, 0.025, 1, 5.2, totalLen);
    const rightCurbGeo = buildRibbonGeometry(samps, halfW - 0.04, halfW + curbW, 0.025, 0.10, 1, 5.2, totalLen);
    const leftCurb = new THREE.Mesh(leftCurbGeo, curbMat);
    const rightCurb = new THREE.Mesh(rightCurbGeo, curbMat);
    leftCurb.receiveShadow = true;
    rightCurb.receiveShadow = true;
    this.worldGroup.add(leftCurb, rightCurb);

    // Subtle Painted Racing Line (clean, realistic translucent tarmac guide)
    const lineSamps = samps;
    const N = samps.length;
    const guidePositions: number[] = [];
    const guideColors: number[] = [];
    const guideIndices: number[] = [];
    const lineHalf = Math.max(0.32, halfW * 0.055);
    for (let i = 0; i <= N; i++) {
      const idx = i % N;
      const s = lineSamps[idx];
      const peakCurv = Math.max(
        s.curvature,
        lineSamps[(idx + 4) % N].curvature,
        lineSamps[(idx + 8) % N].curvature * 0.9
      );
      const apexBias = Math.max(-halfW * 0.35, Math.min(halfW * 0.35, -lineSamps[(idx + 3) % N].signedCurvature * halfW * 0.36));
      const lx = s.pos.x + s.right.x * (apexBias - lineHalf);
      const lz = s.pos.z + s.right.z * (apexBias - lineHalf);
      const rx = s.pos.x + s.right.x * (apexBias + lineHalf);
      const rz = s.pos.z + s.right.z * (apexBias + lineHalf);
      guidePositions.push(lx, s.y + 0.036, lz, rx, s.y + 0.036, rz);

      const cr = peakCurv >= 0.44 ? 0.96 : peakCurv >= 0.22 ? 0.96 : 0.15;
      const cg = peakCurv >= 0.44 ? 0.24 : peakCurv >= 0.22 ? 0.65 : 0.78;
      const cb = peakCurv >= 0.44 ? 0.24 : peakCurv >= 0.22 ? 0.12 : 0.54;
      guideColors.push(cr, cg, cb, cr, cg, cb);

      if (i < N) {
        const vi = i * 2;
        guideIndices.push(vi, vi + 1, vi + 2, vi + 1, vi + 3, vi + 2);
      }
    }
    const guideGeo = new THREE.BufferGeometry();
    guideGeo.setAttribute('position', new THREE.Float32BufferAttribute(guidePositions, 3));
    guideGeo.setAttribute('color', new THREE.Float32BufferAttribute(guideColors, 3));
    guideGeo.setIndex(guideIndices);
    const guideMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.28,
      depthWrite: false
    });
    this.worldGroup.add(new THREE.Mesh(guideGeo, guideMat));

    // Continuous 3D Armco Steel W-Beam Guardrails & Concrete Base + Embankment Skirts
    const railOffset = halfW + shoulder - 0.15;
    const concreteMat = new THREE.MeshStandardMaterial({
      color: 0x737b86,
      roughness: 0.88,
      metalness: 0.05,
      side: THREE.DoubleSide
    });
    const steelRailMat = new THREE.MeshStandardMaterial({
      color: 0xc8d1de,
      roughness: isRain ? 0.22 : 0.34,
      metalness: 0.82,
      envMapIntensity: 1.35,
      side: THREE.DoubleSide
    });
    const embankmentMat = new THREE.MeshStandardMaterial({
      color: theme === 'city' ? 0x475569 : theme === 'desert' ? 0x854d2d : 0x354a30,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide
    });
    const skirtFlare = theme === 'city' ? 1.2 : 5.5;
    const leftBank = new THREE.Mesh(buildEmbankmentGeometry(samps, -railOffset, -railOffset - skirtFlare, -0.02, -0.65, -1), embankmentMat);
    const rightBank = new THREE.Mesh(buildEmbankmentGeometry(samps, railOffset, railOffset + skirtFlare, -0.02, -0.65, 1), embankmentMat);
    leftBank.receiveShadow = true;
    rightBank.receiveShadow = true;

    // Concrete jersey barrier base + galvanized upper steel rail on both sides
    this.worldGroup.add(
      leftBank,
      rightBank,
      new THREE.Mesh(buildWallRibbonGeometry(samps, -railOffset, -0.08, 0.52, 1), concreteMat),
      new THREE.Mesh(buildWallRibbonGeometry(samps, railOffset, -0.08, 0.52, -1), concreteMat),
      new THREE.Mesh(buildWallRibbonGeometry(samps, -railOffset + 0.04, 0.52, 0.96, 1), steelRailMat),
      new THREE.Mesh(buildWallRibbonGeometry(samps, railOffset - 0.04, 0.52, 0.96, -1), steelRailMat)
    );

    // Instanced Steel Guardrail Posts + Outer Corner Chevron Boards
    const postGeo = new THREE.BoxGeometry(0.16, 1.02, 0.16);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.7 });
    const postStep = 4;
    const postCount = Math.floor(N / postStep) * 2;
    const postInst = new THREE.InstancedMesh(postGeo, postMat, postCount);
    const dummy = new THREE.Object3D();
    let pIdx = 0;

    const chevronPlacements: Array<{ x: number; y: number; z: number; yaw: number }> = [];
    for (let i = 0; i < N; i += postStep) {
      const s = samps[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      for (const side of [-1, 1]) {
        if (pIdx < postCount) {
          dummy.position.set(s.pos.x + s.right.x * side * (railOffset + 0.12), s.y + 0.5, s.pos.z + s.right.z * side * (railOffset + 0.12));
          dummy.rotation.set(0, yaw, 0);
          dummy.updateMatrix();
          postInst.setMatrixAt(pIdx++, dummy.matrix);
        }
      }
      // Corner chevron warning boards on outer apex of sharp bends
      if (i % 8 === 0 && s.curvature > 0.25) {
        const outerSide = s.signedCurvature > 0 ? -1 : 1;
        chevronPlacements.push({
          x: s.pos.x + s.right.x * outerSide * (railOffset + 0.5),
          y: s.y,
          z: s.pos.z + s.right.z * outerSide * (railOffset + 0.5),
          yaw: Math.atan2(-s.tangent.x, -s.tangent.z)
        });
      }
    }
    postInst.instanceMatrix.needsUpdate = true;
    this.worldGroup.add(postInst);

    if (chevronPlacements.length > 0) {
      const chevTex = createChevronSignTexture();
      const chevGeo = new THREE.BoxGeometry(1.15, 1.15, 0.12);
      const chevMat = new THREE.MeshStandardMaterial({
        map: chevTex,
        roughness: 0.32,
        metalness: 0.2,
        emissive: isNight ? new THREE.Color(0x4a3b08) : new THREE.Color(0x000000)
      });
      const chevInst = new THREE.InstancedMesh(chevGeo, chevMat, chevronPlacements.length);
      chevronPlacements.forEach((cp, idx) => {
        dummy.position.set(cp.x, cp.y + 1.45, cp.z);
        dummy.rotation.set(0, cp.yaw, 0);
        dummy.updateMatrix();
        chevInst.setMatrixAt(idx, dummy.matrix);
      });
      chevInst.instanceMatrix.needsUpdate = true;
      this.worldGroup.add(chevInst);
    }

    // 5. Checkered Start/Finish Line + Pit Repair Lane + 3D Steel Truss Gantry
    this.buildStartGantryAndPit(track, isNight);

    // 6. 3D Jumps, Bridges, Tabletops & Whoops Rhythm Rollers
    this.buildRamps3D(track, isNight);

    // 7. Recessed Glowing Boost Pads & Spinning 3D Gold Coins
    this.buildBoostPadsAndCoins(track, isNight);

    // 8. Realistic 3D Roadside Architecture & Foliage Props
    this.buildProps3D(track, isNight, isSunset);

    // 9. Realistic 3D On-Track Hazards
    this.buildHazards3D(track);
  }

  private buildRamps3D(track: TrackWorldData, isNight: boolean) {
    if (!track.ramps || track.ramps.length === 0) return;
    const N = track.sampleCount;
    const segLen = Math.max(0.5, track.totalLength / N);

    const sampleSplineAtS = (sVal: number) => {
      const wrappedS = ((sVal % 1) + 1) % 1;
      const f = wrappedS * N;
      const i0 = Math.floor(f) % N;
      const i1 = (i0 + 1) % N;
      const a = f - Math.floor(f);
      const p0 = track.samples[i0];
      const p1 = track.samples[i1];
      return {
        x: p0.pos.x + (p1.pos.x - p0.pos.x) * a,
        z: p0.pos.z + (p1.pos.z - p0.pos.z) * a,
        y: p0.y + (p1.y - p0.y) * a,
        rx: p0.right.x + (p1.right.x - p0.right.x) * a,
        rz: p0.right.z + (p1.right.z - p0.right.z) * a,
        tx: p0.tangent.x + (p1.tangent.x - p0.tangent.x) * a,
        tz: p0.tangent.z + (p1.tangent.z - p0.tangent.z) * a
      };
    };

    const sideMatSteel = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.42,
      metalness: 0.72,
      side: THREE.DoubleSide
    });
    const sideMatDirt = new THREE.MeshStandardMaterial({
      color: 0x5c3c24,
      roughness: 0.92,
      metalness: 0.04,
      side: THREE.DoubleSide
    });
    const railGlowMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: new THREE.Color(isNight ? 0xf59e0b : 0x78350f),
      emissiveIntensity: isNight ? 1.15 : 0.32,
      roughness: 0.3
    });

    const texCache: Record<string, THREE.CanvasTexture> = {};

    for (const ramp of track.ramps) {
      if (!texCache[ramp.kind]) texCache[ramp.kind] = createRampSurfaceTexture(ramp.kind);
      const deckMat = new THREE.MeshStandardMaterial({
        map: texCache[ramp.kind],
        emissiveMap: ramp.kind === 'kicker' ? texCache[ramp.kind] : null,
        emissive: ramp.kind === 'kicker' ? new THREE.Color(0x9a3412) : new THREE.Color(0x000000),
        emissiveIntensity: isNight ? 0.55 : 0.14,
        roughness: ramp.kind === 'whoops' ? 0.88 : 0.48,
        metalness: ramp.kind === 'whoops' ? 0.05 : 0.32
      });

      const steps = ramp.kind === 'whoops' ? 32 : ramp.kind === 'bridge' ? 28 : 20;
      const latL = ramp.lateral - ramp.halfWidth;
      const latR = ramp.lateral + ramp.halfWidth;

      const topPos: number[] = [];
      const topUvs: number[] = [];
      const topIdx: number[] = [];

      const sidePos: number[] = [];
      const sideUvs: number[] = [];
      const sideIdx: number[] = [];

      const spinePts: Array<{ cx: number; cy: number; cz: number; lx: number; lz: number; rx: number; rz: number; h: number }> = [];

      for (let k = 0; k <= steps; k++) {
        const frac = k / steps;
        const along = -ramp.length * 0.5 + frac * ramp.length;
        const sSample = ramp.s + along / Math.max(1, segLen * N);
        const sp = sampleSplineAtS(sSample);
        const h = evalRampLocalHeight(ramp, along);
        const topY = sp.y + h + 0.03;
        const botY = sp.y - 0.12;

        const lx = sp.x + sp.rx * latL;
        const lz = sp.z + sp.rz * latL;
        const rx = sp.x + sp.rx * latR;
        const rz = sp.z + sp.rz * latR;

        spinePts.push({ cx: sp.x + sp.rx * ramp.lateral, cy: topY, cz: sp.z + sp.rz * ramp.lateral, lx, lz, rx, rz, h });

        topPos.push(lx, topY, lz, rx, topY, rz);
        const vCoord = (1 - frac) * (ramp.kind === 'bridge' ? 3.5 : ramp.kind === 'whoops' ? 3.0 : 1.0);
        topUvs.push(0, vCoord, 1, vCoord);
        if (k < steps) {
          const a = k * 2;
          topIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }

        // Left & right side skirt quads
        const base = k * 4;
        sidePos.push(
          lx, botY, lz,
          lx, topY, lz,
          rx, botY, rz,
          rx, topY, rz
        );
        sideUvs.push(frac * 4, 0, frac * 4, 1, frac * 4, 0, frac * 4, 1);
        if (k < steps) {
          // Left wall
          sideIdx.push(base, base + 4, base + 1, base + 1, base + 4, base + 5);
          // Right wall
          sideIdx.push(base + 2, base + 3, base + 6, base + 3, base + 7, base + 6);
        }
      }

      const topGeo = new THREE.BufferGeometry();
      topGeo.setAttribute('position', new THREE.Float32BufferAttribute(topPos, 3));
      topGeo.setAttribute('uv', new THREE.Float32BufferAttribute(topUvs, 2));
      topGeo.setIndex(topIdx);
      topGeo.computeVertexNormals();
      const topMesh = new THREE.Mesh(topGeo, deckMat);
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;

      const sideGeo = new THREE.BufferGeometry();
      sideGeo.setAttribute('position', new THREE.Float32BufferAttribute(sidePos, 3));
      sideGeo.setAttribute('uv', new THREE.Float32BufferAttribute(sideUvs, 2));
      sideGeo.setIndex(sideIdx);
      sideGeo.computeVertexNormals();
      const sideMesh = new THREE.Mesh(sideGeo, ramp.kind === 'whoops' ? sideMatDirt : sideMatSteel);
      sideMesh.castShadow = true;
      sideMesh.receiveShadow = true;

      this.worldGroup.add(topMesh, sideMesh);

      // Visual accent markers: glowing side rails on bridges/tabletops & launch lip beacons on kickers
      if (ramp.kind === 'kicker' || ramp.kind === 'tabletop' || ramp.kind === 'bridge') {
        const edgeIndices = ramp.kind === 'kicker'
          ? [steps - 2]
          : ramp.kind === 'tabletop'
            ? [Math.floor(steps * 0.28), Math.floor(steps * 0.72)]
            : [Math.floor(steps * 0.25), Math.floor(steps * 0.5), Math.floor(steps * 0.75)];
        const postG = new THREE.BoxGeometry(0.24, 0.95, 0.24);
        for (const ei of edgeIndices) {
          const pt = spinePts[Math.min(spinePts.length - 1, Math.max(0, ei))];
          for (const [px, pz] of [[pt.lx, pt.lz], [pt.rx, pt.rz]]) {
            const beacon = new THREE.Mesh(postG, railGlowMat);
            beacon.position.set(px, pt.cy + 0.45, pz);
            beacon.castShadow = true;
            this.worldGroup.add(beacon);
          }
        }
      }
    }
  }

  private buildStartGantryAndPit(track: TrackWorldData, isNight: boolean) {
    const st = track.samples[0];
    const halfW = track.halfW;
    const yaw = Math.atan2(st.tangent.x, st.tangent.z);

    // Checkered Start/Finish paint strip flush on asphalt
    const checkTex = createCheckeredStripTexture();
    const checkGeo = new THREE.PlaneGeometry(halfW * 1.96, 3.6);
    checkGeo.rotateX(-Math.PI / 2);
    const checkMat = new THREE.MeshStandardMaterial({
      map: checkTex,
      roughness: 0.7,
      polygonOffset: true,
      polygonOffsetFactor: -1
    });
    const checkMesh = new THREE.Mesh(checkGeo, checkMat);
    checkMesh.position.set(st.pos.x, st.y + 0.035, st.pos.z);
    checkMesh.rotation.order = 'YXZ';
    checkMesh.rotation.y = yaw;
    checkMesh.rotation.x = -Math.atan(st.slope || 0);
    checkMesh.receiveShadow = true;
    this.worldGroup.add(checkMesh);

    // Pit Repair Zone painted strip
    const pitIdx = Math.floor(track.pitS * track.sampleCount);
    const pitS = track.samples[pitIdx];
    const pitGeo = new THREE.PlaneGeometry(halfW * 0.44, 34);
    pitGeo.rotateX(-Math.PI / 2);
    const pitMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: isNight ? new THREE.Color(0x064e3b) : new THREE.Color(0x000000),
      transparent: true,
      opacity: 0.58,
      roughness: 0.65
    });
    const pitMesh = new THREE.Mesh(pitGeo, pitMat);
    pitMesh.position.set(
      pitS.pos.x + pitS.right.x * (halfW * 0.74),
      pitS.y + 0.036,
      pitS.pos.z + pitS.right.z * (halfW * 0.74)
    );
    pitMesh.rotation.order = 'YXZ';
    pitMesh.rotation.y = Math.atan2(pitS.tangent.x, pitS.tangent.z);
    pitMesh.rotation.x = -Math.atan(pitS.slope || 0);
    this.worldGroup.add(pitMesh);

    // 3D Steel-Truss Start/Finish Gantry
    const gantry = new THREE.Group();
    gantry.position.set(st.pos.x, st.y, st.pos.z);
    gantry.rotation.y = yaw;

    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.35,
      metalness: 0.85
    });
    const darkMetalMat = new THREE.MeshStandardMaterial({
      color: 0x181c24,
      roughness: 0.45,
      metalness: 0.75
    });

    const span = halfW + 2.2;
    const pillarGeo = new THREE.BoxGeometry(0.9, 8.6, 0.9);
    const leftPillar = new THREE.Mesh(pillarGeo, steelMat);
    leftPillar.position.set(-span, 4.3, 0);
    leftPillar.castShadow = true;
    const rightPillar = new THREE.Mesh(pillarGeo, steelMat);
    rightPillar.position.set(span, 4.3, 0);
    rightPillar.castShadow = true;

    const beamGeo = new THREE.BoxGeometry(span * 2 + 1.4, 2.0, 1.35);
    const bannerTex = createGantryBannerTexture();
    const bannerMat = new THREE.MeshStandardMaterial({
      map: bannerTex,
      emissiveMap: bannerTex,
      emissive: new THREE.Color(isNight ? 0xdbeafe : 0x475569),
      emissiveIntensity: isNight ? 0.85 : 0.25,
      roughness: 0.35,
      metalness: 0.25
    });
    const beamMesh = new THREE.Mesh(beamGeo, [
      darkMetalMat, darkMetalMat, darkMetalMat, darkMetalMat, bannerMat, bannerMat
    ]);
    beamMesh.position.set(0, 7.6, 0);
    beamMesh.castShadow = true;

    // Illuminated FIA Starting Light Pods beneath beam
    const podGeo = new THREE.BoxGeometry(0.58, 0.72, 0.42);
    const lightGeo = new THREE.SphereGeometry(0.18, 10, 10);
    const redGlowMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });
    for (let k = -2; k <= 2; k++) {
      const pod = new THREE.Mesh(podGeo, darkMetalMat);
      pod.position.set(k * 1.45, 6.25, 0.25);
      const bulb = new THREE.Mesh(lightGeo, redGlowMat);
      bulb.position.set(k * 1.45, 6.25, 0.48);
      gantry.add(pod, bulb);
    }

    gantry.add(leftPillar, rightPillar, beamMesh);
    this.worldGroup.add(gantry);
  }

  private buildBoostPadsAndCoins(track: TrackWorldData, isNight: boolean) {
    // Boost Pads
    if (track.boostPads.length > 0) {
      const padTex = createBoostPadTexture();
      for (const pad of track.boostPads) {
        const geo = new THREE.PlaneGeometry(pad.w, pad.len);
        geo.rotateX(-Math.PI / 2);
        const mat = new THREE.MeshStandardMaterial({
          map: padTex,
          emissiveMap: padTex,
          emissive: new THREE.Color(0x00e5ff),
          emissiveIntensity: isNight ? 1.65 : 1.05,
          roughness: 0.2,
          metalness: 0.6,
          polygonOffset: true,
          polygonOffsetFactor: -2
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(pad.x, (pad.y || 0) + 0.055, pad.z);
        mesh.rotation.order = 'YXZ';
        mesh.rotation.y = Math.atan2(pad.tx, pad.tz);
        mesh.rotation.x = -Math.atan(pad.slope || 0);
        this.worldGroup.add(mesh);
        this.boostPadMeshes.push({ id: pad.id, mat });
      }
    }

    // Spinning 3D Gold Coins
    if (track.coinPickups.length > 0) {
      const coinGeo = new THREE.CylinderGeometry(0.68, 0.68, 0.16, 20);
      coinGeo.rotateX(Math.PI / 2);
      const coinMat = new THREE.MeshStandardMaterial({
        color: 0xfbbf24,
        emissive: new THREE.Color(0x92400e),
        emissiveIntensity: isNight ? 0.75 : 0.3,
        roughness: 0.18,
        metalness: 0.92,
        envMapIntensity: 1.8
      });
      for (const coin of track.coinPickups) {
        const coinY = coin.baseY || 1.05;
        const mesh = new THREE.Mesh(coinGeo, coinMat);
        mesh.position.set(coin.x, coinY, coin.z);
        mesh.castShadow = true;
        this.worldGroup.add(mesh);
        this.coinMeshes.push({ id: coin.id, mesh, baseY: coinY, phase: coin.phase });
      }
    }
  }

  private buildProps3D(track: TrackWorldData, isNight: boolean, isSunset: boolean) {
    const theme = track.def.theme;
    const rng = seededRand(track.def.id.length * 733 + 19);

    // Pre-create shared building materials (3 glass curtain-wall skyscraper variants)
    const buildingMats: THREE.MeshStandardMaterial[] = [];
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.85, metalness: 0.15 });
    if (theme === 'city') {
      for (let v = 0; v < 3; v++) {
        const tex = createBuildingFacadeTextures(v, isNight, isSunset);
        buildingMats.push(
          new THREE.MeshStandardMaterial({
            map: tex.map,
            emissiveMap: tex.emissiveMap,
            emissive: new THREE.Color(isNight ? 0xffe8b6 : isSunset ? 0xffd79a : 0x334155),
            emissiveIntensity: isNight ? 1.45 : isSunset ? 0.85 : 0.15,
            roughnessMap: tex.roughnessMap,
            roughness: 0.75,
            metalness: 0.42,
            envMapIntensity: 1.25
          })
        );
      }
    }

    // Tree crossed-card materials
    let treeCardMat: THREE.MeshStandardMaterial | null = null;
    if (theme === 'mountain' || theme === 'coastal') {
      const treeTex = createRealisticTreeCardTexture(theme === 'coastal' ? 'palm' : 'pine');
      treeCardMat = new THREE.MeshStandardMaterial({
        map: treeTex,
        alphaTest: 0.42,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.02
      });
    }

    // Desert mesa material
    const mesaMat = theme === 'desert'
      ? new THREE.MeshStandardMaterial({
          map: createMesaTexture(),
          roughness: 0.94,
          metalness: 0.02
        })
      : null;

    // Streetlamp shared materials
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.82 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: isNight || isSunset ? 0xfff0b8 : 0xe2e8f0 });
    const haloTex = createGlowDiscTexture('rgba(255, 240, 185, 0.85)', 'rgba(255, 198, 105, 0.22)');
    const poolTex = createGlowDiscTexture('rgba(255, 224, 152, 0.36)', 'rgba(255, 196, 105, 0.10)');
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    for (let i = 0; i < track.props.length; i++) {
      const pr = track.props[i];
      if (pr.kind === 'building') {
        const mat = buildingMats[i % buildingMats.length];
        const depth = pr.w * (0.78 + rng() * 0.44);
        const geo = new THREE.BoxGeometry(pr.w, pr.h, depth);
        const bMesh = new THREE.Mesh(geo, [mat, mat, roofMat, roofMat, mat, mat]);
        bMesh.position.set(pr.x, pr.h * 0.5 - 0.1, pr.z);
        bMesh.castShadow = true;
        bMesh.receiveShadow = true;
        this.worldGroup.add(bMesh);

        // Architectural setback crown / rooftop mechanical penthouse on tall towers
        if (pr.h > 44) {
          const topH = 4 + rng() * 6;
          const topGeo = new THREE.BoxGeometry(pr.w * 0.62, topH, depth * 0.62);
          const topMesh = new THREE.Mesh(topGeo, roofMat);
          topMesh.position.set(pr.x, pr.h + topH * 0.5 - 0.1, pr.z);
          this.worldGroup.add(topMesh);
          if (isNight || isSunset) {
            const beacon = new THREE.Mesh(
              new THREE.SphereGeometry(0.45, 6, 6),
              new THREE.MeshBasicMaterial({ color: 0xff2a55 })
            );
            beacon.position.set(pr.x, pr.h + topH + 1.2, pr.z);
            this.worldGroup.add(beacon);
          }
        }
      } else if (pr.kind === 'tree' && treeCardMat) {
        const treeGroup = new THREE.Group();
        const cardW = pr.w * 1.65;
        const cardH = pr.h * 1.25;
        const pGeo = new THREE.PlaneGeometry(cardW, cardH);
        const c1 = new THREE.Mesh(pGeo, treeCardMat);
        c1.position.y = cardH * 0.48;
        c1.castShadow = true;
        const c2 = new THREE.Mesh(pGeo, treeCardMat);
        c2.position.y = cardH * 0.48;
        c2.rotation.y = Math.PI * 0.5;
        c2.castShadow = true;
        const c3 = new THREE.Mesh(pGeo, treeCardMat);
        c3.position.y = cardH * 0.48;
        c3.rotation.y = Math.PI * 0.25;
        treeGroup.add(c1, c2, c3);
        treeGroup.position.set(pr.x, -0.1, pr.z);
        treeGroup.rotation.y = rng() * Math.PI;
        this.worldGroup.add(treeGroup);
      } else if (pr.kind === 'mesa' && mesaMat) {
        const mesaGroup = new THREE.Group();
        const baseGeo = new THREE.CylinderGeometry(pr.w * 0.34, pr.w * 0.62, pr.h * 0.68, 7);
        const topGeo = new THREE.CylinderGeometry(pr.w * 0.24, pr.w * 0.36, pr.h * 0.34, 7);
        const baseMesh = new THREE.Mesh(baseGeo, mesaMat);
        baseMesh.position.y = pr.h * 0.34 - 0.2;
        baseMesh.castShadow = true;
        baseMesh.receiveShadow = true;
        const topMesh = new THREE.Mesh(topGeo, mesaMat);
        topMesh.position.y = pr.h * 0.84 - 0.2;
        topMesh.castShadow = true;
        mesaGroup.add(baseMesh, topMesh);
        mesaGroup.position.set(pr.x, 0, pr.z);
        mesaGroup.rotation.y = rng() * Math.PI;
        this.worldGroup.add(mesaGroup);
      } else if (pr.kind === 'stand') {
        const standGroup = new THREE.Group();
        const deckMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
        const steelSupportMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.75 });
        const roofCanopyMat = new THREE.MeshStandardMaterial({ color: 0xdbe2ea, roughness: 0.42, metalness: 0.28 });
        for (let tier = 0; tier < 4; tier++) {
          const tMesh = new THREE.Mesh(new THREE.BoxGeometry(pr.w, 1.4, 2.2), deckMat);
          tMesh.position.set(0, 0.7 + tier * 1.4, -tier * 2.0);
          tMesh.castShadow = true;
          tMesh.receiveShadow = true;
          standGroup.add(tMesh);
        }
        // Rear concrete/steel structural wind wall
        const backWall = new THREE.Mesh(new THREE.BoxGeometry(pr.w, 8.8, 0.5), deckMat);
        backWall.position.set(0, 4.4, -7.2);
        backWall.castShadow = true;
        standGroup.add(backWall);

        // Steel support pillars connecting tiers to roof canopy
        const pillarCols = 5;
        const pillarGeo = new THREE.BoxGeometry(0.45, 9.1, 0.45);
        for (let k = 0; k < pillarCols; k++) {
          const px = -pr.w * 0.46 + (k / (pillarCols - 1)) * pr.w * 0.92;
          const backCol = new THREE.Mesh(pillarGeo, steelSupportMat);
          backCol.position.set(px, 4.55, -7.0);
          backCol.castShadow = true;
          const frontBrace = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 8.5), steelSupportMat);
          frontBrace.position.set(px, 8.85, -3.2);
          standGroup.add(backCol, frontBrace);
        }

        const canopy = new THREE.Mesh(new THREE.BoxGeometry(pr.w + 2, 0.5, 9.6), roofCanopyMat);
        canopy.position.set(0, 9.15, -3.2);
        canopy.castShadow = true;
        standGroup.add(canopy);
        standGroup.position.set(pr.x, 0, pr.z);
        this.worldGroup.add(standGroup);
      } else if (pr.kind === 'lamp') {
        const sampIdx = Math.floor(pr.s * track.sampleCount) % track.sampleCount;
        const samp = track.samples[sampIdx];
        const inward = pr.lateral > 0 ? -1 : 1;
        const groundY = pr.y ?? samp.y ?? 0;
        const lampGroup = new THREE.Group();
        lampGroup.position.set(pr.x, groundY, pr.z);

        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.19, pr.h, 8), poleMat);
        pole.position.y = pr.h * 0.5;
        pole.castShadow = true;
        lampGroup.add(pole);

        // Cantilever arm reaching over the road shoulder
        const armLen = 3.1;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(armLen, 0.14, 0.14), poleMat);
        arm.position.set(samp.right.x * inward * armLen * 0.5, pr.h - 0.1, samp.right.z * inward * armLen * 0.5);
        arm.rotation.y = Math.atan2(samp.right.z, samp.right.x);
        lampGroup.add(arm);

        const lx = samp.right.x * inward * armLen;
        const lz = samp.right.z * inward * armLen;
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.22, 0.45), poleMat);
        head.position.set(lx, pr.h - 0.18, lz);
        const emitter = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.08, 0.36), bulbMat);
        emitter.position.set(lx, pr.h - 0.30, lz);
        lampGroup.add(head, emitter);

        if (isNight || isSunset) {
          const haloMat = new THREE.SpriteMaterial({
            map: haloTex,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            opacity: isNight ? 0.92 : 0.48
          });
          const halo = new THREE.Sprite(haloMat);
          halo.position.set(lx, pr.h - 0.32, lz);
          halo.scale.set(4.5, 4.5, 1);
          lampGroup.add(halo);

          // Ground light pool cast onto asphalt beneath lamp
          const poolGeo = new THREE.PlaneGeometry(15.5, 15.5);
          poolGeo.rotateX(-Math.PI / 2);
          const pool = new THREE.Mesh(poolGeo, poolMat);
          pool.position.set(lx, 0.06, lz);
          pool.rotation.order = 'YXZ';
          pool.rotation.y = Math.atan2(samp.tangent.x, samp.tangent.z);
          pool.rotation.x = -Math.atan(samp.slope || 0);
          lampGroup.add(pool);
        }

        this.worldGroup.add(lampGroup);
      } else if (pr.kind === 'traffic') {
        const tg = new THREE.Group();
        tg.position.set(pr.x, pr.y ?? 0, pr.z);
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, pr.h, 8), poleMat);
        pole.position.y = pr.h * 0.5;
        const housing = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, 1.85, 0.65),
          new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.6 })
        );
        housing.position.y = pr.h - 0.85;
        const sigColor = pr.accent === '#22c55e' ? 0x22c55e : 0xf59e0b;
        const lens = new THREE.Mesh(
          new THREE.SphereGeometry(0.22, 8, 8),
          new THREE.MeshBasicMaterial({ color: sigColor })
        );
        lens.position.set(0, pr.h - 1.25, 0.32);
        tg.add(pole, housing, lens);
        this.worldGroup.add(tg);
      }
    }
  }

  private buildHazards3D(track: TrackWorldData) {
    const coneOrangeMat = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.42 });
    const whiteReflMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x334155, roughness: 0.25 });
    const rubberMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.88 });
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.94, flatShading: true });

    for (const hz of track.hazards) {
      const g = new THREE.Group();
      g.position.set(hz.x, (hz.y ?? 0) + 0.02, hz.z);

      if (hz.kind === 'cone') {
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.08, 0.68), rubberMat);
        base.position.y = 0.04;
        const body = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.92, 12), coneOrangeMat);
        body.position.y = 0.50;
        body.castShadow = true;
        const band = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.16, 0.22, 12), whiteReflMat);
        band.position.y = 0.62;
        g.add(base, body, band);
      } else if (hz.kind === 'tires') {
        const tireGeo = new THREE.TorusGeometry(0.55, 0.23, 10, 18);
        tireGeo.rotateX(Math.PI / 2);
        for (let t = 0; t < 3; t++) {
          const tire = new THREE.Mesh(tireGeo, t === 1 ? whiteReflMat : rubberMat);
          tire.position.y = 0.23 + t * 0.42;
          tire.castShadow = true;
          g.add(tire);
        }
      } else if (hz.kind === 'barrel') {
        const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 1.35, 16), coneOrangeMat);
        drum.position.y = 0.68;
        drum.castShadow = true;
        const stripe1 = new THREE.Mesh(new THREE.CylinderGeometry(0.485, 0.495, 0.24, 16), whiteReflMat);
        stripe1.position.y = 0.92;
        const stripe2 = new THREE.Mesh(new THREE.CylinderGeometry(0.505, 0.515, 0.22, 16), whiteReflMat);
        stripe2.position.y = 0.46;
        g.add(drum, stripe1, stripe2);
      } else if (hz.kind === 'rockpile') {
        const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), rockMat);
        r1.scale.set(1.2, 0.72, 1.0);
        r1.position.set(0, 0.52, 0);
        r1.castShadow = true;
        const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.68, 0), rockMat);
        r2.position.set(0.72, 0.36, 0.25);
        r2.castShadow = true;
        const r3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.56, 0), rockMat);
        r3.position.set(-0.68, 0.30, -0.18);
        r3.castShadow = true;
        g.add(r1, r2, r3);
      }
      this.worldGroup.add(g);
    }
  }

  private applyFallbackSkyTexture(weather: string) {
    if (!this.skyDome) return;
    const [c, ctx] = makeCanvas(512, 256);
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    if (weather === 'night') {
      g.addColorStop(0, '#020617');
      g.addColorStop(0.55, '#0f172a');
      g.addColorStop(1, '#1e293b');
    } else if (weather === 'sunset') {
      g.addColorStop(0, '#1e1b4b');
      g.addColorStop(0.48, '#9d174d');
      g.addColorStop(0.75, '#fb923c');
      g.addColorStop(1, '#431407');
    } else if (weather === 'rain') {
      g.addColorStop(0, '#1e293b');
      g.addColorStop(0.6, '#475569');
      g.addColorStop(1, '#334155');
    } else {
      g.addColorStop(0, '#1d4ed8');
      g.addColorStop(0.58, '#7dd3fc');
      g.addColorStop(0.82, '#e0f2fe');
      g.addColorStop(1, '#94a3b8');
    }
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = this.skyDome.material as THREE.MeshBasicMaterial;
    if (mat.map) mat.map.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
  }

  private updateSkyDomeTexture(track: TrackWorldData, img: HTMLImageElement) {
    if (!this.skyDome) return;
    const W = 2048;
    const H = 1024;
    const [c, ctx] = makeCanvas(W, H);
    const weather = track.weather;
    const isNight = weather === 'night';
    const isSunset = weather === 'sunset';
    const isRain = weather === 'rain';

    // Full equirectangular sky-to-fog vertical gradient (y=0 zenith, y=512 horizon, y=1024 nadir)
    const fogHex = isNight ? '#090f1d' : isSunset ? '#c4755e' : isRain ? '#475569' : track.def.theme === 'desert' ? '#dcc4a6' : '#bdd7ee';
    const skyG = ctx.createLinearGradient(0, 0, 0, H);
    if (isNight) {
      skyG.addColorStop(0, '#020612');
      skyG.addColorStop(0.32, '#071022');
      skyG.addColorStop(0.49, '#0f1c33');
      skyG.addColorStop(0.54, fogHex);
      skyG.addColorStop(1, fogHex);
    } else if (isSunset) {
      skyG.addColorStop(0, '#14193d');
      skyG.addColorStop(0.28, '#4a2b56');
      skyG.addColorStop(0.43, '#b85058');
      skyG.addColorStop(0.50, '#f49b5c');
      skyG.addColorStop(0.55, fogHex);
      skyG.addColorStop(1, fogHex);
    } else if (isRain) {
      skyG.addColorStop(0, '#1e293b');
      skyG.addColorStop(0.35, '#334155');
      skyG.addColorStop(0.50, '#526277');
      skyG.addColorStop(0.55, fogHex);
      skyG.addColorStop(1, fogHex);
    } else {
      skyG.addColorStop(0, '#164699');
      skyG.addColorStop(0.30, '#3b82d6');
      skyG.addColorStop(0.46, '#93c5fd');
      skyG.addColorStop(0.52, fogHex);
      skyG.addColorStop(1, fogHex);
    }
    ctx.fillStyle = skyG;
    ctx.fillRect(0, 0, W, H);

    // Seamless mirrored photographic panorama mapped right above equator (horizon = y 0.50 * H)
    const srcCropBottom = track.def.theme === 'city' ? 0.96 : track.def.theme === 'desert' ? 0.45 : track.def.theme === 'mountain' ? 0.52 : 0.42;
    const srcH = Math.floor(img.naturalHeight * srcCropBottom);
    const halfW = W * 0.5;
    const drawTop = H * 0.22;
    const drawH = H * 0.30; // ends cleanly at H * 0.52 right at horizon

    ctx.save();
    ctx.globalAlpha = isNight ? 0.42 : isRain ? 0.46 : 0.92;
    ctx.drawImage(img, 0, 0, img.naturalWidth, srcH, 0, drawTop, halfW, drawH);
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(img, 0, 0, img.naturalWidth, srcH, 0, drawTop, halfW, drawH);
    ctx.restore();

    // Soft top fade so upper edge of panorama melts smoothly into zenith sky (no hard line!)
    const topFadeCol = isNight ? 'rgba(4, 9, 22, 1)' : isSunset ? 'rgba(42, 34, 72, 1)' : isRain ? 'rgba(38, 50, 66, 1)' : 'rgba(34, 102, 196, 1)';
    const topFadeZero = topFadeCol.replace(', 1)', ', 0)');
    const topBlend = ctx.createLinearGradient(0, drawTop, 0, drawTop + H * 0.09);
    topBlend.addColorStop(0, topFadeCol);
    topBlend.addColorStop(1, topFadeZero);
    ctx.fillStyle = topBlend;
    ctx.fillRect(0, drawTop - 2, W, H * 0.095);

    // Soft lower horizon haze band melting panorama directly into distance fog (eliminates coastal seam!)
    const fogRgb = isNight ? '9, 15, 29' : isSunset ? '196, 117, 94' : isRain ? '71, 85, 105' : track.def.theme === 'desert' ? '220, 196, 166' : '189, 215, 238';
    const lowerBlend = ctx.createLinearGradient(0, H * 0.46, 0, H * 0.53);
    lowerBlend.addColorStop(0, `rgba(${fogRgb}, 0)`);
    lowerBlend.addColorStop(1, `rgba(${fogRgb}, 1)`);
    ctx.fillStyle = lowerBlend;
    ctx.fillRect(0, H * 0.46, W, H * 0.08);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = 4;

    const mat = this.skyDome.material as THREE.MeshBasicMaterial;
    if (mat.map) mat.map.dispose();
    mat.map = tex;
    mat.needsUpdate = true;
  }

  addSkidMark(x: number, y: number, z: number, heading: number, intensity = 0.55, isBike = false) {
    if (!this.available || !this.skidGeo) return;
    const rx = -Math.cos(heading);
    const rz = Math.sin(heading);
    const offsets = isBike ? [0] : [-0.88, 0.88];
    for (const side of offsets) {
      if (this.skidMarks.length >= 160) {
        const oldest = this.skidMarks.shift()!;
        this.worldGroup.remove(oldest.mesh);
        oldest.mat.dispose();
      }
      const mat = new THREE.MeshBasicMaterial({
        color: 0x090b0f,
        transparent: true,
        opacity: Math.min(0.52, intensity * 0.48),
        depthWrite: false
      });
      const mesh = new THREE.Mesh(this.skidGeo, mat);
      mesh.position.set(x + rx * side, y + 0.042, z + rz * side);
      mesh.rotation.y = heading;
      if (isBike) mesh.scale.set(0.55, 1, 1);
      this.worldGroup.add(mesh);
      this.skidMarks.push({ mesh, mat, age: 0 });
    }
  }

  renderWorld(
    track: TrackWorldData,
    pose: World3DCameraPose,
    playerX: number,
    playerY: number,
    playerZ: number,
    playerHeading: number,
    nowSec: number,
    playerIsBike = false
  ) {
    if (!this.available) return;

    const isNight = track.weather === 'night';
    const isSunset = track.weather === 'sunset';

    // Update camera
    this.camera.fov = pose.fovDeg;
    this.camera.aspect = this.width / this.height;
    this.camera.position.set(pose.camX, pose.camY, pose.camZ);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(pose.lookX, pose.lookY, pose.lookZ);
    if (pose.rollRad) {
      this.camera.rotateZ(pose.rollRad);
    }
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);

    // Keep closed sky sphere centered on camera so zenith and horizon wrap seamlessly everywhere
    if (this.skyDome) {
      this.skyDome.position.set(pose.camX, pose.camY, pose.camZ);
    }

    // Keep directional sunlight shadow frustum locked tightly around player for razor-sharp shadows everywhere
    const sunOffX = isSunset ? 62 : 42;
    const sunOffY = isSunset ? 28 : 74;
    const sunOffZ = isSunset ? 54 : 36;
    this.sunLight.position.set(playerX + sunOffX, playerY + sunOffY, playerZ + sunOffZ);
    this.sunLight.target.position.set(playerX, playerY, playerZ);
    this.sunLight.target.updateMatrixWorld();

    // Night vehicle headlights projecting real light onto textured 3D road
    if (isNight) {
      const fx = Math.sin(playerHeading);
      const fz = Math.cos(playerHeading);
      const rx = -Math.cos(playerHeading);
      const rz = Math.sin(playerHeading);
      if (playerIsBike) {
        this.headlightLeft.position.set(playerX + fx * 1.15, playerY + 1.02, playerZ + fz * 1.15);
        this.headlightTarget.position.set(playerX + fx * 26, playerY + 0.1, playerZ + fz * 26);
        this.headlightTarget.updateMatrixWorld();
        this.headlightLeft.intensity = 42;
        this.headlightRight.intensity = 0;
      } else {
        this.headlightLeft.position.set(playerX + fx * 1.9 - rx * 0.72, playerY + 0.92, playerZ + fz * 1.9 - rz * 0.72);
        this.headlightRight.position.set(playerX + fx * 1.9 + rx * 0.72, playerY + 0.92, playerZ + fz * 1.9 + rz * 0.72);
        this.headlightTarget.position.set(playerX + fx * 28, playerY + 0.1, playerZ + fz * 28);
        this.headlightTarget.updateMatrixWorld();
        this.headlightLeft.intensity = 34;
        this.headlightRight.intensity = 34;
      }
    } else {
      this.headlightLeft.intensity = 0;
      this.headlightRight.intensity = 0;
    }

    // Animate ocean water ripples
    if (this.oceanNormalTex) {
      this.oceanNormalTex.offset.set(nowSec * 0.015, nowSec * 0.022);
    }

    // Animate boost pad glow pulse
    for (let i = 0; i < this.boostPadMeshes.length; i++) {
      const bp = this.boostPadMeshes[i];
      const pad = track.boostPads[i];
      const flash = pad ? pad.activeFlash || 0 : 0;
      bp.mat.emissiveIntensity = (isNight ? 1.4 : 0.9) + Math.sin(nowSec * 6.5 + i) * 0.25 + flash * 1.5;
    }

    // Animate spinning gold coins & sync collected state
    for (let i = 0; i < this.coinMeshes.length; i++) {
      const cm = this.coinMeshes[i];
      const data = track.coinPickups[i];
      if (!data || data.collected) {
        cm.mesh.visible = false;
      } else {
        cm.mesh.visible = true;
        cm.mesh.rotation.y = nowSec * 3.2 + cm.phase;
        cm.mesh.position.y = cm.baseY + Math.sin(nowSec * 3.8 + cm.phase) * 0.16;
      }
    }

    // Slowly fade old skid marks
    for (let i = this.skidMarks.length - 1; i >= 0; i--) {
      const sk = this.skidMarks[i];
      sk.age += 1 / 60;
      if (sk.age > 9) {
        sk.mat.opacity = Math.max(0, sk.mat.opacity - 0.008);
        if (sk.mat.opacity <= 0.01) {
          this.worldGroup.remove(sk.mesh);
          sk.mat.dispose();
          this.skidMarks.splice(i, 1);
        }
      }
    }

    this.renderer.render(this.scene, this.camera);
  }

  projectWorldPoint(wx: number, wy: number, wz: number): ProjectedScreenPoint {
    this.tempVec.set(wx, wy, wz);
    const camSpace = this.tempVec.clone().applyMatrix4(this.camera.matrixWorldInverse);
    const depth = -camSpace.z; // positive in front of camera
    this.tempVec.project(this.camera);

    const sx = (this.tempVec.x * 0.5 + 0.5) * this.width;
    const sy = (-this.tempVec.y * 0.5 + 0.5) * this.height;
    const focalPx = (this.height * 0.5) / Math.tan((this.camera.fov * Math.PI) / 360);
    const scalePxPerMeter = depth > 0.2 ? focalPx / depth : 0;

    return {
      sx,
      sy,
      depth,
      visible: depth > 0.6 && depth < 320,
      scalePxPerMeter
    };
  }
}

// ============================================================================
// COMPOSITE 3D PBR DIRT BIKE & ARTICULATED RIDER RENDERER (RACE + SHOWROOM)
// ============================================================================

export interface BikeRenderState {
  x: number;
  y?: number;
  z: number;
  heading: number;
  lean: number;       // positive = leaning left (+X)
  pitch: number;      // positive = front wheelie up
  steer: number;      // positive = steering left
  wheelSpin: number;
  colorHex: string;
  wheelStyle: string;
  kitStyle: string;
  braking: boolean;
  nitroActive: boolean;
  isGhost: boolean;
  isNight: boolean;
  isRain: boolean;
  isSunset: boolean;
}

export class DirtBike3DRenderer {
  available = false;
  renderer!: THREE.WebGLRenderer;
  scene!: THREE.Scene;
  camera!: THREE.PerspectiveCamera;
  keyLight!: THREE.DirectionalLight;
  rimLight!: THREE.DirectionalLight;
  hemiLight!: THREE.HemisphereLight;
  envRT: THREE.WebGLRenderTarget | null = null;

  bikeRoot!: THREE.Group;
  leanGroup!: THREE.Group;
  pitchGroup!: THREE.Group;
  frontForkGroup!: THREE.Group;
  frontWheelGroup!: THREE.Group;
  rearWheelGroup!: THREE.Group;
  riderHeadGroup!: THREE.Group;
  dualExhaustGroup!: THREE.Group;
  handguardsGroup!: THREE.Group;
  rallyWindscreenMesh!: THREE.Mesh;
  nitroFlameMesh!: THREE.Mesh;
  studioGroup!: THREE.Group;
  studioRingMat!: THREE.MeshBasicMaterial;

  paintMat!: THREE.MeshPhysicalMaterial;
  rimMat!: THREE.MeshStandardMaterial;
  jerseyAccentMat!: THREE.MeshStandardMaterial;
  tailLightMat!: THREE.MeshStandardMaterial;
  headLightMat!: THREE.MeshStandardMaterial;
  flameMat!: THREE.MeshBasicMaterial;
  ghostMat!: THREE.MeshStandardMaterial;
  solidMaterialMap = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  showingGhost = false;

  bufW = 1280;
  bufH = 720;
  renderScale = 1;
  private projVec = new THREE.Vector3();

  constructor() {
    try {
      const isSoftwareGl = (() => {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      })();

      const canvas = document.createElement('canvas');
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true
      });
      this.renderer.setPixelRatio(1);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.shadowMap.enabled = !isSoftwareGl;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.autoClear = false;

      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.2, 600);

      const pmrem = new THREE.PMREMGenerator(this.renderer);
      this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
      this.scene.environment = this.envRT.texture;
      pmrem.dispose();

      this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x334155, 1.1);
      this.keyLight = new THREE.DirectionalLight(0xfff5e4, 2.5);
      this.keyLight.position.set(6, 11, 7);
      this.keyLight.castShadow = !isSoftwareGl;
      this.keyLight.shadow.mapSize.width = 512;
      this.keyLight.shadow.mapSize.height = 512;
      this.keyLight.shadow.camera.near = 1;
      this.keyLight.shadow.camera.far = 28;
      this.keyLight.shadow.camera.left = -3.2;
      this.keyLight.shadow.camera.right = 3.2;
      this.keyLight.shadow.camera.top = 3.2;
      this.keyLight.shadow.camera.bottom = -3.2;
      this.keyLight.shadow.bias = -0.0005;

      this.rimLight = new THREE.DirectionalLight(0x93c5fd, 1.2);
      this.rimLight.position.set(-6, 5, -7);

      this.scene.add(this.hemiLight, this.keyLight, this.keyLight.target, this.rimLight);

      this.buildStudioStage();
      this.buildDirtBikeRig();

      this.available = true;
    } catch {
      this.available = false;
    }
  }

  resize(width: number, height: number, dpr: number) {
    if (!this.available) return;
    this.renderScale = Math.min(Math.max(1, dpr), 1.5);
    this.bufW = Math.max(2, Math.round(width * this.renderScale));
    this.bufH = Math.max(2, Math.round(height * this.renderScale));
    this.renderer.setSize(this.bufW, this.bufH, false);
  }

  private buildStudioStage() {
    this.studioGroup = new THREE.Group();
    const floorGeo = new THREE.CircleGeometry(4.4, 48);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x10141c,
      roughness: 0.42,
      metalness: 0.35,
      envMapIntensity: 1.1
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;

    const ringGeo = new THREE.RingGeometry(2.15, 2.25, 64);
    ringGeo.rotateX(-Math.PI / 2);
    this.studioRingMat = new THREE.MeshBasicMaterial({
      color: 0xff2a55,
      transparent: true,
      opacity: 0.72
    });
    const ring = new THREE.Mesh(ringGeo, this.studioRingMat);
    ring.position.y = 0.008;

    const outerRingGeo = new THREE.RingGeometry(2.65, 2.68, 64);
    outerRingGeo.rotateX(-Math.PI / 2);
    const outerRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.36
    });
    const outerRing = new THREE.Mesh(outerRingGeo, outerRingMat);
    outerRing.position.y = 0.006;

    this.studioGroup.add(floor, ring, outerRing);
    this.studioGroup.visible = false;
    this.scene.add(this.studioGroup);
  }

  private makeKnobbyWheel(tireRadius: number, tubeRadius: number, rimMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.92, metalness: 0.04 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.32, metalness: 0.85 });
    const discMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.92 });
    const spokeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.9 });

    const tireGeo = new THREE.TorusGeometry(tireRadius - tubeRadius, tubeRadius, 12, 26);
    tireGeo.rotateY(Math.PI / 2);
    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    g.add(tire);

    // Knobby dirt tread lugs around the tire circumference
    const lugGeo = new THREE.BoxGeometry(tubeRadius * 1.48, 0.036, 0.056);
    const lugCount = 16;
    for (let i = 0; i < lugCount; i++) {
      const ang = (i / lugCount) * Math.PI * 2;
      const lug = new THREE.Mesh(lugGeo, tireMat);
      const r = tireRadius - 0.008;
      lug.position.set(0, Math.cos(ang) * r, Math.sin(ang) * r);
      lug.rotation.x = ang;
      g.add(lug);
    }

    const rimR = tireRadius - tubeRadius * 1.75;
    const rimGeo = new THREE.TorusGeometry(rimR, 0.025, 10, 24);
    rimGeo.rotateY(Math.PI / 2);
    g.add(new THREE.Mesh(rimGeo, rimMat));

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.14, 12), hubMat);
    hub.rotation.z = Math.PI / 2;
    g.add(hub);

    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR * 0.62, rimR * 0.62, 0.012, 16), discMat);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = 0.065;
    g.add(disc);

    const spokeGeo = new THREE.CylinderGeometry(0.007, 0.007, rimR * 1.94, 5);
    for (let s = 0; s < 6; s++) {
      const sp = new THREE.Mesh(spokeGeo, spokeMat);
      sp.rotation.x = (s / 6) * Math.PI;
      g.add(sp);
    }

    return g;
  }

  private buildDirtBikeRig() {
    this.bikeRoot = new THREE.Group();
    this.leanGroup = new THREE.Group();
    this.pitchGroup = new THREE.Group();
    this.bikeRoot.add(this.leanGroup);
    this.leanGroup.add(this.pitchGroup);

    this.paintMat = new THREE.MeshPhysicalMaterial({
      color: 0x22c55e,
      roughness: 0.22,
      metalness: 0.12,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1
    });
    this.rimMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.24,
      metalness: 0.88
    });
    this.jerseyAccentMat = new THREE.MeshStandardMaterial({
      color: 0x22c55e,
      roughness: 0.62,
      metalness: 0.08
    });
    this.tailLightMat = new THREE.MeshStandardMaterial({
      color: 0x991b1b,
      emissive: new THREE.Color(0x500707),
      emissiveIntensity: 0.7,
      roughness: 0.2
    });
    this.headLightMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: new THREE.Color(0xfef9c3),
      emissiveIntensity: 0.35,
      roughness: 0.12
    });
    this.flameMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.9
    });
    this.ghostMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: new THREE.Color(0x06b6d4),
      emissiveIntensity: 0.5,
      transparent: true,
      opacity: 0.45,
      roughness: 0.3
    });

    const frameMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.86 });
    const engineMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.74 });
    const darkTrimMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.82, metalness: 0.12 });
    const forkGoldMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.18, metalness: 0.90 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.12, metalness: 0.96 });
    const exhaustTiMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.26, metalness: 0.88 });
    const springMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35, metalness: 0.4 });
    const plateMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.05 });

    // 1. Rear Wheel (z = -0.74, y = 0.36)
    this.rearWheelGroup = this.makeKnobbyWheel(0.36, 0.088, this.rimMat);
    this.rearWheelGroup.position.set(0, 0.36, -0.74);
    this.pitchGroup.add(this.rearWheelGroup);

    // 2. Swingarm & Monoshock
    for (const side of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.075, 0.72), frameMat);
      arm.position.set(side * 0.125, 0.41, -0.42);
      arm.rotation.x = -0.14;
      arm.castShadow = true;
      this.pitchGroup.add(arm);
    }
    const shock = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.34, 10), springMat);
    shock.position.set(0, 0.62, -0.34);
    shock.rotation.x = 0.52;
    this.pitchGroup.add(shock);

    // 3. Perimeter Frame, Engine Block & Skid Plate
    for (const side of [-1, 1]) {
      const spar = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.09, 0.68), frameMat);
      spar.position.set(side * 0.135, 0.78, 0.12);
      spar.rotation.x = -0.42;
      spar.castShadow = true;
      this.pitchGroup.add(spar);

      const subframe = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.05, 0.68), frameMat);
      subframe.position.set(side * 0.11, 0.79, -0.46);
      subframe.rotation.x = 0.24;
      this.pitchGroup.add(subframe);
    }
    const crankcase = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.26, 0.34), engineMat);
    crankcase.position.set(0, 0.46, 0.02);
    crankcase.castShadow = true;
    const cylinder = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.24, 0.20), engineMat);
    cylinder.position.set(0, 0.64, 0.11);
    cylinder.rotation.x = 0.18;
    const skidPlate = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.36), frameMat);
    skidPlate.position.set(0, 0.31, 0.08);
    skidPlate.rotation.x = 0.22;
    this.pitchGroup.add(crankcase, cylinder, skidPlate);

    // 4. Swept Titanium Exhaust Header & Rear Silencer(s)
    const pipeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 0.68, 0.21),
      new THREE.Vector3(-0.14, 0.56, 0.32),
      new THREE.Vector3(-0.16, 0.44, 0.06),
      new THREE.Vector3(-0.15, 0.64, -0.34),
      new THREE.Vector3(-0.16, 0.84, -0.68)
    ]);
    const headerMesh = new THREE.Mesh(new THREE.TubeGeometry(pipeCurve, 22, 0.028, 8, false), exhaustTiMat);
    this.pitchGroup.add(headerMesh);

    const mufflerGeo = new THREE.CylinderGeometry(0.056, 0.048, 0.42, 10);
    mufflerGeo.rotateX(Math.PI / 2 - 0.30);
    const mufflerR = new THREE.Mesh(mufflerGeo, exhaustTiMat);
    mufflerR.position.set(-0.165, 0.89, -0.80);
    mufflerR.castShadow = true;
    const mTipR = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.06, 10), darkTrimMat);
    mTipR.rotation.x = Math.PI / 2 - 0.30;
    mTipR.position.set(-0.165, 0.945, -0.98);
    this.pitchGroup.add(mufflerR, mTipR);

    this.dualExhaustGroup = new THREE.Group();
    const mufflerL = new THREE.Mesh(mufflerGeo, exhaustTiMat);
    mufflerL.position.set(0.165, 0.89, -0.80);
    const mTipL = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.06, 10), darkTrimMat);
    mTipL.rotation.x = Math.PI / 2 - 0.30;
    mTipL.position.set(0.165, 0.945, -0.98);
    this.dualExhaustGroup.add(mufflerL, mTipL);
    this.pitchGroup.add(this.dualExhaustGroup);

    // Exhaust Nitro Flame cone
    const flameGeo = new THREE.ConeGeometry(0.075, 0.46, 10);
    flameGeo.rotateX(-Math.PI / 2);
    this.nitroFlameMesh = new THREE.Mesh(flameGeo, this.flameMat);
    this.nitroFlameMesh.position.set(-0.165, 0.99, -1.20);
    this.nitroFlameMesh.visible = false;
    this.pitchGroup.add(this.nitroFlameMesh);

    // 5. Fuel Tank, Radiator Shrouds, MX Seat, Side Plates & High Rear Fender
    const tank = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.20, 0.40), this.paintMat);
    tank.position.set(0, 0.96, 0.22);
    tank.rotation.x = 0.24;
    tank.castShadow = true;
    this.pitchGroup.add(tank);

    for (const side of [-1, 1]) {
      const shroud = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.24, 0.42), this.paintMat);
      shroud.position.set(side * 0.175, 0.86, 0.26);
      shroud.rotation.y = side * 0.16;
      shroud.rotation.x = 0.28;
      shroud.castShadow = true;
      this.pitchGroup.add(shroud);

      const numPlate = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.17, 0.40), plateMat);
      numPlate.position.set(side * 0.14, 0.86, -0.48);
      numPlate.rotation.x = -0.22;
      this.pitchGroup.add(numPlate);
    }

    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.11, 0.72), darkTrimMat);
    seat.position.set(0, 0.94, -0.22);
    seat.rotation.x = -0.06;
    seat.castShadow = true;
    this.pitchGroup.add(seat);

    const rearFender = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.045, 0.54), this.paintMat);
    rearFender.position.set(0, 0.96, -0.78);
    rearFender.rotation.x = -0.32;
    rearFender.castShadow = true;
    this.pitchGroup.add(rearFender);

    const tailLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.05), this.tailLightMat);
    tailLight.position.set(0, 0.97, -1.03);
    this.pitchGroup.add(tailLight);

    // 6. Articulated Front Steering Fork, Handlebars & Front 21" Wheel
    this.frontForkGroup = new THREE.Group();
    this.frontForkGroup.position.set(0, 0.88, 0.44);

    // Rake forward slightly around X
    const forkAssembly = new THREE.Group();
    forkAssembly.rotation.x = -0.36;
    this.frontForkGroup.add(forkAssembly);

    for (const side of [-1, 1]) {
      const upperTube = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.030, 0.56, 10), forkGoldMat);
      upperTube.position.set(side * 0.11, 0.0, 0.04);
      upperTube.castShadow = true;
      const lowerStanchion = new THREE.Mesh(new THREE.CylinderGeometry(0.023, 0.022, 0.48, 10), chromeMat);
      lowerStanchion.position.set(side * 0.11, -0.36, 0.04);
      forkAssembly.add(upperTube, lowerStanchion);
    }

    const clampTop = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.04, 0.11), engineMat);
    clampTop.position.set(0, 0.24, 0.04);
    const clampBot = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.04, 0.11), engineMat);
    clampBot.position.set(0, 0.04, 0.04);
    forkAssembly.add(clampTop, clampBot);

    // High Front MX Fender + Front Number Plate + LED Headlight
    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.038, 0.46), this.paintMat);
    frontFender.position.set(0, -0.02, 0.27);
    frontFender.rotation.x = 0.26;
    frontFender.castShadow = true;
    const frontPlate = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.23, 0.04), plateMat);
    frontPlate.position.set(0, 0.16, 0.11);
    const headlightLens = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.09, 0.03), this.headLightMat);
    headlightLens.position.set(0, 0.16, 0.13);
    forkAssembly.add(frontFender, frontPlate, headlightLens);

    // Baja Rally Windscreen (shown on 'ducktail' kit)
    this.rallyWindscreenMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.24, 0.025),
      new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.42, roughness: 0.1 })
    );
    this.rallyWindscreenMesh.position.set(0, 0.36, 0.11);
    this.rallyWindscreenMesh.rotation.x = -0.25;
    forkAssembly.add(this.rallyWindscreenMesh);

    // Tapered MX Handlebars & Grips
    const barCenter = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.78, 8), frameMat);
    barCenter.rotation.z = Math.PI / 2;
    barCenter.position.set(0, 0.32, 0.02);
    const barPad = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.20, 8), this.paintMat);
    barPad.rotation.z = Math.PI / 2;
    barPad.position.set(0, 0.32, 0.02);
    forkAssembly.add(barCenter, barPad);

    for (const side of [-1, 1]) {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.14, 8), darkTrimMat);
      grip.rotation.z = Math.PI / 2;
      grip.position.set(side * 0.34, 0.32, 0.01);
      forkAssembly.add(grip);
    }

    // Wrap-around Handguards (shown on 'gt' and 'ducktail' kits)
    this.handguardsGroup = new THREE.Group();
    for (const side of [-1, 1]) {
      const hg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.075, 0.06), this.paintMat);
      hg.position.set(side * 0.34, 0.32, 0.06);
      hg.rotation.y = side * -0.22;
      this.handguardsGroup.add(hg);
    }
    forkAssembly.add(this.handguardsGroup);

    // Front 21" Wheel positioned at bottom of fork stanchions
    this.frontWheelGroup = this.makeKnobbyWheel(0.39, 0.078, this.rimMat);
    this.frontWheelGroup.position.set(0, -0.58, 0.05);
    forkAssembly.add(this.frontWheelGroup);

    this.pitchGroup.add(this.frontForkGroup);

    // 7. Articulated Motocross Rider
    const riderGroup = new THREE.Group();
    const gearMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.72, metalness: 0.08 });
    const bootMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.55, metalness: 0.25 });
    const goggleMat = new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, roughness: 0.12, metalness: 0.85, clearcoat: 1.0 });

    // Pelvis & leaning attack torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.50, 0.24), gearMat);
    torso.position.set(0, 1.24, -0.14);
    torso.rotation.x = 0.42;
    torso.castShadow = true;

    const chestArmor = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.26, 0.26), this.jerseyAccentMat);
    chestArmor.position.set(0, 1.31, -0.10);
    chestArmor.rotation.x = 0.42;
    riderGroup.add(torso, chestArmor);

    // Arms reaching cleanly from shoulders to handlebar grips
    for (const side of [-1, 1]) {
      const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.34, 8), this.jerseyAccentMat);
      upperArm.position.set(side * 0.25, 1.34, 0.05);
      upperArm.rotation.x = 1.08;
      upperArm.rotation.z = side * 0.28;
      upperArm.castShadow = true;

      const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.036, 0.32, 8), gearMat);
      forearm.position.set(side * 0.32, 1.23, 0.29);
      forearm.rotation.x = 1.28;
      forearm.rotation.z = side * 0.08;

      // Legs hugging tank shrouds + MX boots on footpegs
      const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.42, 8), gearMat);
      thigh.position.set(side * 0.19, 0.86, -0.02);
      thigh.rotation.x = 0.96;
      thigh.rotation.z = side * 0.16;
      thigh.castShadow = true;

      const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.060, 0.050, 0.42, 8), bootMat);
      shin.position.set(side * 0.22, 0.56, 0.01);
      shin.rotation.x = -0.32;
      shin.castShadow = true;

      const bootFoot = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.09, 0.23), bootMat);
      bootFoot.position.set(side * 0.22, 0.37, 0.02);

      riderGroup.add(upperArm, forearm, thigh, shin, bootFoot);
    }

    // Rider MX Helmet + Peak Visor + Goggles
    this.riderHeadGroup = new THREE.Group();
    this.riderHeadGroup.position.set(0, 1.59, 0.04);

    const helmetShell = new THREE.Mesh(new THREE.SphereGeometry(0.165, 16, 14), this.paintMat);
    helmetShell.scale.set(0.95, 1.04, 1.15);
    helmetShell.castShadow = true;

    const chinGuard = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.14), darkTrimMat);
    chinGuard.position.set(0, -0.06, 0.14);

    const peakVisor = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.025, 0.18), darkTrimMat);
    peakVisor.position.set(0, 0.12, 0.15);
    peakVisor.rotation.x = 0.24;

    const goggles = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.072, 0.07), goggleMat);
    goggles.position.set(0, 0.03, 0.165);

    this.riderHeadGroup.add(helmetShell, chinGuard, peakVisor, goggles);
    riderGroup.add(this.riderHeadGroup);

    this.pitchGroup.add(riderGroup);
    this.scene.add(this.bikeRoot);

    // Cache original materials so ghost hologram swaps cleanly without leaking
    this.bikeRoot.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        this.solidMaterialMap.set(m, m.material);
      }
    });
  }

  private applyBikeState(st: BikeRenderState, nowSec: number) {
    if (this.showingGhost !== st.isGhost) {
      this.showingGhost = st.isGhost;
      this.bikeRoot.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          if (st.isGhost) {
            m.material = this.ghostMat;
          } else {
            const orig = this.solidMaterialMap.get(m);
            if (orig) m.material = orig;
          }
        }
      });
    }

    this.paintMat.color.set(st.colorHex || '#22c55e');
    this.jerseyAccentMat.color.set(st.colorHex || '#22c55e');

    if (st.wheelStyle === 'mesh') {
      this.rimMat.color.setHex(0xf59e0b); // Factory Gold Excel
    } else if (st.wheelStyle === 'deep') {
      this.rimMat.color.setHex(0xef4444); // Crimson Anodized
    } else if (st.wheelStyle === 'aero') {
      this.rimMat.color.setHex(0x18181b); // Stealth Carbon
    } else {
      this.rimMat.color.setHex(0xd1d5db); // Brushed Alloy
    }

    this.dualExhaustGroup.visible = st.kitStyle === 'gt';
    this.handguardsGroup.visible = st.kitStyle === 'gt' || st.kitStyle === 'ducktail';
    this.rallyWindscreenMesh.visible = st.kitStyle === 'ducktail';

    this.tailLightMat.emissiveIntensity = st.braking ? 3.5 : st.isNight ? 1.2 : 0.35;
    this.headLightMat.emissiveIntensity = st.isNight ? 3.2 : 0.4;

    if (st.nitroActive && !st.isGhost) {
      this.nitroFlameMesh.visible = true;
      const pulse = 0.82 + Math.sin(nowSec * 48) * 0.28;
      this.nitroFlameMesh.scale.set(pulse, pulse, 0.9 + Math.random() * 0.55);
      this.flameMat.color.setHex(Math.random() > 0.3 ? 0x38bdf8 : 0xf97316);
    } else {
      this.nitroFlameMesh.visible = false;
    }

    // Transforms: forward = +Z, left = +X
    this.bikeRoot.position.set(st.x, st.y ?? 0, st.z);
    this.bikeRoot.rotation.set(0, st.heading, 0);
    this.leanGroup.rotation.z = -st.lean;
    this.pitchGroup.rotation.x = -st.pitch;
    this.frontForkGroup.rotation.y = st.steer * 0.42;
    this.riderHeadGroup.rotation.y = st.steer * 0.22;
    this.frontWheelGroup.rotation.x = st.wheelSpin;
    this.rearWheelGroup.rotation.x = st.wheelSpin;

    // Weather-matched PBR lighting
    if (st.isNight) {
      this.hemiLight.color.setHex(0x3b5998);
      this.hemiLight.groundColor.setHex(0x0c111d);
      this.hemiLight.intensity = 0.95;
      this.keyLight.color.setHex(0x93c5fd);
      this.keyLight.intensity = 1.45;
      this.renderer.toneMappingExposure = 1.22;
    } else if (st.isSunset) {
      this.hemiLight.color.setHex(0xffb480);
      this.hemiLight.groundColor.setHex(0x362228);
      this.hemiLight.intensity = 1.05;
      this.keyLight.color.setHex(0xff9b54);
      this.keyLight.intensity = 2.7;
      this.renderer.toneMappingExposure = 1.14;
    } else if (st.isRain) {
      this.hemiLight.color.setHex(0xa8b8cc);
      this.hemiLight.groundColor.setHex(0x1e293b);
      this.hemiLight.intensity = 1.15;
      this.keyLight.color.setHex(0xcbd5e1);
      this.keyLight.intensity = 1.75;
      this.renderer.toneMappingExposure = 1.1;
    } else {
      this.hemiLight.color.setHex(0xdbeafe);
      this.hemiLight.groundColor.setHex(0x334155);
      this.hemiLight.intensity = 1.08;
      this.keyLight.color.setHex(0xfff5e4);
      this.keyLight.intensity = 2.55;
      this.renderer.toneMappingExposure = 1.14;
    }
  }

  renderBikeInRace(
    mainCamera: THREE.PerspectiveCamera,
    targetCtx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    st: BikeRenderState,
    nowSec: number
  ) {
    if (!this.available || viewW < 2 || viewH < 2) return;

    const by = st.y ?? 0;
    this.studioGroup.visible = false;
    this.applyBikeState(st, nowSec);
    this.keyLight.position.set(st.x + 8, by + 12, st.z + 7);
    this.keyLight.target.position.set(st.x, by + 0.5, st.z);
    this.keyLight.target.updateMatrixWorld();

    // Project 8 corners of generous bike bounding volume to get exact screen scissor rect
    mainCamera.updateMatrixWorld(true);
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let anyBehind = false;

    const sinH = Math.sin(st.heading);
    const cosH = Math.cos(st.heading);
    for (const lx of [-1.05, 1.05]) {
      for (const ly of [-0.08, 2.05]) {
        for (const lz of [-1.55, 1.45]) {
          const wx = st.x + lx * cosH + lz * sinH;
          const wz = st.z - lx * sinH + lz * cosH;
          this.projVec.set(wx, by + ly, wz);
          const camZ = this.projVec.clone().applyMatrix4(mainCamera.matrixWorldInverse).z;
          if (camZ > -0.25) { anyBehind = true; continue; }
          this.projVec.project(mainCamera);
          const sx = (this.projVec.x * 0.5 + 0.5) * viewW;
          const sy = (-this.projVec.y * 0.5 + 0.5) * viewH;
          if (sx < minX) minX = sx;
          if (sx > maxX) maxX = sx;
          if (sy < minY) minY = sy;
          if (sy > maxY) maxY = sy;
        }
      }
    }

    if (!isFinite(minX) || anyBehind && (maxX - minX) < 4) return;
    const pad = 12;
    const s = this.renderScale;
    const pxX = Math.max(0, Math.floor((minX - pad) * s));
    const pxY = Math.max(0, Math.floor((minY - pad) * s));
    const pxR = Math.min(this.bufW, Math.ceil((maxX + pad) * s));
    const pxB = Math.min(this.bufH, Math.ceil((maxY + pad) * s));
    const pxW = pxR - pxX;
    const pxH = pxB - pxY;
    if (pxW < 4 || pxH < 4) return;

    const glY = this.bufH - pxB;

    this.camera.fov = mainCamera.fov;
    this.camera.near = mainCamera.near;
    this.camera.far = mainCamera.far;
    this.camera.aspect = viewW / viewH;
    this.camera.position.copy(mainCamera.position);
    this.camera.quaternion.copy(mainCamera.quaternion);
    this.camera.setViewOffset(this.bufW, this.bufH, pxX, pxY, pxW, pxH);
    this.camera.updateProjectionMatrix();

    this.renderer.setScissorTest(true);
    this.renderer.setViewport(pxX, glY, pxW, pxH);
    this.renderer.setScissor(pxX, glY, pxW, pxH);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setScissorTest(false);
    this.camera.clearViewOffset();

    targetCtx.drawImage(
      this.renderer.domElement,
      pxX, pxY, pxW, pxH,
      pxX / s, pxY / s, pxW / s, pxH / s
    );
  }

  renderBikeStudio(
    targetCtx: CanvasRenderingContext2D,
    viewW: number,
    viewH: number,
    bikeDef: any,
    custom: any,
    weather: string,
    orbitYaw: number,
    orbitDist: number,
    isMenu: boolean,
    nowSec: number,
    orbitPitch: number
  ) {
    if (!this.available || viewW < 2 || viewH < 2) return;

    const color = (custom && custom.color) || bikeDef.defaultColor || '#22c55e';
    const wheels = (custom && custom.wheels) || '5spoke';
    const spoiler = (custom && custom.spoiler) || 'street';

    this.studioGroup.visible = true;
    this.studioRingMat.color.set(color);

    this.applyBikeState({
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      lean: isMenu ? 0.08 : 0.05,
      pitch: 0,
      steer: isMenu ? 0.14 : 0.10,
      wheelSpin: 0,
      colorHex: color,
      wheelStyle: wheels,
      kitStyle: spoiler,
      braking: false,
      nitroActive: false,
      isGhost: false,
      isNight: weather === 'night',
      isRain: weather === 'rain',
      isSunset: weather === 'sunset'
    }, nowSec);

    this.keyLight.position.set(4.5, 7.5, 5.5);
    this.keyLight.target.position.set(0, 0.7, 0);
    this.keyLight.target.updateMatrixWorld();

    const yaw = isMenu ? 0.68 + Math.sin(nowSec * 0.28) * 0.14 : orbitYaw;
    const pitch = isMenu ? 0.22 : Math.max(0.06, Math.min(0.85, orbitPitch));
    const aspect = Math.max(0.35, viewW / Math.max(1, viewH));
    const portraitScale = aspect < 1.15 ? Math.min(1.85, Math.max(1, 1.15 / Math.max(0.48, aspect))) : 1;
    const dist = (isMenu ? 3.55 : Math.max(2.35, Math.min(6.4, orbitDist * 0.52))) * (aspect < 1 ? (1 + (portraitScale - 1) * 0.65) : 1);
    const horiz = Math.cos(pitch) * dist;

    this.camera.clearViewOffset();
    this.camera.fov = aspect < 1 ? Math.min(64, Math.max(44, 44 * Math.pow(portraitScale, 0.36))) : 44;
    this.camera.aspect = aspect;
    this.camera.position.set(Math.sin(yaw) * horiz, 0.72 + Math.sin(pitch) * dist, Math.cos(yaw) * horiz);
    this.camera.up.set(0, 1, 0);
    // Offset camera target slightly left on wide menu screens; center cleanly on narrow/portrait layouts
    const menuOffsetX = isMenu && viewW >= 960 ? -0.45 : 0;
    const targetY = isMenu && aspect < 0.9 ? 0.88 : 0.74;
    this.camera.lookAt(menuOffsetX, targetY, 0);
    this.camera.updateProjectionMatrix();

    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, this.bufW, this.bufH);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);

    targetCtx.drawImage(this.renderer.domElement, 0, 0, this.bufW, this.bufH, 0, 0, viewW, viewH);
  }
}

