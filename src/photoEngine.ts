import { RealWorld3DEngine } from './world3d';
import type { FortniteMatchState } from './fortniteEngine';

export interface Vec2 {
  x: number;
  z: number;
}

export interface TrackSample {
  pos: Vec2;
  tangent: Vec2;
  right: Vec2;
  curvature: number;
  signedCurvature: number;
  s: number;
}

export interface TrackProp {
  kind: 'building' | 'tree' | 'mesa' | 'stand' | 'lamp' | 'traffic' | 'cone' | 'tires' | 'barrel' | 'rockpile';
  x: number;
  z: number;
  s: number;
  lateral: number;
  w: number;
  h: number;
  color: string;
  accent?: string;
}

export interface BoostPad {
  id: number;
  x: number;
  z: number;
  s: number;
  idx: number;
  lateral: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
  w: number;
  len: number;
  activeFlash: number;
}

export interface CoinPickup {
  id: number;
  x: number;
  z: number;
  s: number;
  lateral: number;
  value: number;
  collected: boolean;
  respawnTimer: number;
  phase: number;
}

export interface TrackWorldData {
  def: any;
  samples: TrackSample[];
  sampleCount: number;
  totalLength: number;
  halfW: number;
  shoulder: number;
  pitS: number;
  isRain: boolean;
  weather: string;
  props: TrackProp[];
  hazards: TrackProp[];
  boostPads: BoostPad[];
  coinPickups: CoinPickup[];
  sampleProps: TrackProp[][];
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function damp(a: number, b: number, lambda: number, dt: number): number {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

function dampAngle(a: number, b: number, lambda: number, dt: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * (1 - Math.exp(-lambda * dt));
}

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
  };
}

export function buildSplineTrack(points: number[][], sampleCount = 600): { samples: TrackSample[]; totalLength: number } {
  const pts: Vec2[] = points.map((p) => ({ x: p[0], z: p[1] }));
  const n = pts.length;
  const denseCount = n * 40;
  const dense: Vec2[] = [];
  const cumLen: number[] = [0];

  for (let i = 0; i < denseCount; i++) {
    const u = (i / denseCount) * n;
    const seg = Math.floor(u) % n;
    const t = u - Math.floor(u);
    const p0 = pts[(seg - 1 + n) % n];
    const p1 = pts[seg];
    const p2 = pts[(seg + 1) % n];
    const p3 = pts[(seg + 2) % n];
    const pt = catmullRom(p0, p1, p2, p3, t);
    dense.push(pt);
    if (i > 0) {
      const prev = dense[i - 1];
      cumLen.push(cumLen[i - 1] + Math.hypot(pt.x - prev.x, pt.z - prev.z));
    }
  }
  const closeDist = Math.hypot(dense[0].x - dense[denseCount - 1].x, dense[0].z - dense[denseCount - 1].z);
  const totalLength = cumLen[denseCount - 1] + closeDist;
  dense.push(dense[0]);
  cumLen.push(totalLength);

  const spaced: Vec2[] = [];
  let cursor = 0;
  for (let i = 0; i < sampleCount; i++) {
    const target = (i / sampleCount) * totalLength;
    while (cursor < denseCount - 1 && cumLen[cursor + 1] < target) cursor++;
    const segLen = Math.max(1e-6, cumLen[cursor + 1] - cumLen[cursor]);
    const frac = clamp((target - cumLen[cursor]) / segLen, 0, 1);
    spaced.push({
      x: lerp(dense[cursor].x, dense[cursor + 1].x, frac),
      z: lerp(dense[cursor].z, dense[cursor + 1].z, frac)
    });
  }

  const samples: TrackSample[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const pPrev = spaced[(i - 1 + sampleCount) % sampleCount];
    const pCurr = spaced[i];
    const pNext = spaced[(i + 1) % sampleCount];
    const tx = pNext.x - pPrev.x;
    const tz = pNext.z - pPrev.z;
    const tLen = Math.hypot(tx, tz) || 1;
    const tan = { x: tx / tLen, z: tz / tLen };
    const right = { x: -tan.z, z: tan.x };

    const d1x = pCurr.x - pPrev.x;
    const d1z = pCurr.z - pPrev.z;
    const d1Len = Math.hypot(d1x, d1z) || 1;
    const d2x = pNext.x - pCurr.x;
    const d2z = pNext.z - pCurr.z;
    const d2Len = Math.hypot(d2x, d2z) || 1;
    const crossY = (d1x / d1Len) * (d2z / d2Len) - (d1z / d1Len) * (d2x / d2Len);

    samples.push({
      pos: { x: pCurr.x, z: pCurr.z },
      tangent: tan,
      right,
      curvature: Math.abs(crossY) * 18,
      signedCurvature: crossY * 18,
      s: i / sampleCount
    });
  }
  return { samples, totalLength };
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildTrackWorldData(trackDef: any, weather: string): TrackWorldData {
  const SAMPLE_COUNT = 600;
  const { samples, totalLength } = buildSplineTrack(trackDef.points, SAMPLE_COUNT);
  const halfW = trackDef.roadWidth * 0.5;
  const shoulder = 3.2;
  const isRain = weather === 'rain';
  const props: TrackProp[] = [];
  const sampleProps: TrackProp[][] = Array.from({ length: SAMPLE_COUNT }, () => []);
  const rng = seededRand(
    trackDef.id === 'city' ? 101 : trackDef.id === 'desert' ? 202 : trackDef.id === 'mountain' ? 303 : 404
  );

  const findNearest = (x: number, z: number) => {
    let best = 0;
    let bestD2 = Infinity;
    for (let i = 0; i < SAMPLE_COUNT; i += 2) {
      const dx = x - samples[i].pos.x;
      const dz = z - samples[i].pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = i;
      }
    }
    const s = samples[best];
    const lat = (x - s.pos.x) * s.right.x + (z - s.pos.z) * s.right.z;
    return { idx: best, d2: bestD2, lateral: lat };
  };

  const addProp = (p: TrackProp, idx: number) => {
    props.push(p);
    if (Math.abs(p.lateral) < 68) {
      sampleProps[(idx + SAMPLE_COUNT) % SAMPLE_COUNT].push(p);
    }
  };

  // Streetlamps
  const lampStep = 24;
  for (let i = 0; i < SAMPLE_COUNT; i += lampStep) {
    const samp = samples[i];
    const side = (i / lampStep) % 2 === 0 ? 1 : -1;
    const lat = side * (halfW + 4.2);
    addProp({
      kind: 'lamp',
      x: samp.pos.x + samp.right.x * lat,
      z: samp.pos.z + samp.right.z * lat,
      s: i / SAMPLE_COUNT,
      lateral: lat,
      w: 0.7,
      h: 7.5,
      color: '#475569',
      accent: weather === 'night' || weather === 'sunset' ? '#fde68a' : '#94a3b8'
    }, i);
  }

  if (trackDef.theme === 'city') {
    [45, 160, 290, 420].forEach((idx, k) => {
      const samp = samples[idx % SAMPLE_COUNT];
      const lat = halfW + 2.6;
      addProp({
        kind: 'traffic',
        x: samp.pos.x + samp.right.x * lat,
        z: samp.pos.z + samp.right.z * lat,
        s: idx / SAMPLE_COUNT,
        lateral: lat,
        w: 1.2,
        h: 6.8,
        color: '#1e293b',
        accent: k % 2 === 0 ? '#22c55e' : '#f59e0b'
      }, idx);
    });

    let placed = 0;
    for (let a = 0; a < 420 && placed < 95; a++) {
      const x = (rng() - 0.5) * 760;
      const z = (rng() - 0.5) * 760;
      const n = findNearest(x, z);
      if (n.d2 < (halfW + 17) ** 2) continue;
      const w = 16 + rng() * 20;
      const h = 24 + rng() * 64;
      const shade = Math.round(28 + rng() * 24);
      addProp({
        kind: 'building',
        x,
        z,
        s: n.idx / SAMPLE_COUNT,
        lateral: n.lateral,
        w,
        h,
        color: `rgb(${shade}, ${shade + 7}, ${shade + 18})`
      }, n.idx);
      placed++;
    }
  }

  if (trackDef.theme === 'mountain' || trackDef.theme === 'coastal') {
    let placed = 0;
    for (let a = 0; a < 700 && placed < 160; a++) {
      const x = (rng() - 0.5) * 880;
      const z = (rng() - 0.5) * 880;
      if (trackDef.theme === 'coastal' && z < -440) continue;
      const n = findNearest(x, z);
      if (n.d2 < (halfW + 8.5) ** 2) continue;
      const sc = 0.85 + rng() * 0.65;
      addProp({
        kind: 'tree',
        x,
        z,
        s: n.idx / SAMPLE_COUNT,
        lateral: n.lateral,
        w: 4.8 * sc,
        h: 9.5 * sc,
        color: trackDef.theme === 'coastal' ? '#1e5631' : '#1b4332'
      }, n.idx);
      placed++;
    }
  }

  if (trackDef.theme === 'desert') {
    let placed = 0;
    for (let a = 0; a < 280 && placed < 32; a++) {
      const x = (rng() - 0.5) * 960;
      const z = (rng() - 0.5) * 960;
      const n = findNearest(x, z);
      if (n.d2 < (halfW + 30) ** 2) continue;
      const sc = 0.8 + rng() * 1.2;
      addProp({
        kind: 'mesa',
        x,
        z,
        s: n.idx / SAMPLE_COUNT,
        lateral: n.lateral,
        w: 32 * sc,
        h: 26 * sc,
        color: '#8f4426'
      }, n.idx);
      placed++;
    }
  }

  if (trackDef.theme === 'coastal') {
    for (let g = 0; g < 3; g++) {
      const x = -40 + g * 65;
      const z = -346;
      const n = findNearest(x, z);
      addProp({
        kind: 'stand',
        x,
        z,
        s: n.idx / SAMPLE_COUNT,
        lateral: n.lateral,
        w: 42,
        h: 10,
        color: '#334155'
      }, n.idx);
    }
  }

  // On-track hazards that punish collisions (cones knock away, solids slam speed)
  let hSeed = 0;
  for (let i = 0; i < trackDef.id.length; i++) hSeed = (hSeed * 31 + trackDef.id.charCodeAt(i)) >>> 0;
  const hrng = seededRand(hSeed || 999);
  const hazards: TrackProp[] = [];
  const hazardKindsByTheme: Record<string, Array<'cone' | 'tires' | 'barrel' | 'rockpile'>> = {
    city: ['cone', 'cone', 'barrel', 'tires'],
    desert: ['rockpile', 'barrel', 'tires', 'cone'],
    mountain: ['rockpile', 'tires', 'cone', 'rockpile'],
    coastal: ['tires', 'barrel', 'cone', 'tires']
  };
  const hzKinds = hazardKindsByTheme[trackDef.theme] || ['cone', 'tires'];
  const hazardCount = 7 + Math.floor(hrng() * 4);
  const hzSpec = (kind: 'cone' | 'tires' | 'barrel' | 'rockpile') =>
    kind === 'cone' ? { w: 1.1, h: 1.0 }
      : kind === 'tires' ? { w: 2.4, h: 1.3 }
        : kind === 'barrel' ? { w: 1.5, h: 2.0 }
          : { w: 3.4, h: 1.8 };
  for (let attempt = 0; attempt < 80 && hazards.length < hazardCount; attempt++) {
    const idx = Math.floor((0.12 + hrng() * 0.74) * SAMPLE_COUNT) % SAMPLE_COUNT;
    const samp = samples[idx];
    const lat = (hrng() - 0.5) * 2 * (halfW * 0.55);
    const kind = hzKinds[Math.floor(hrng() * hzKinds.length)];
    const spec = hzSpec(kind);
    const baseX = samp.pos.x + samp.right.x * lat;
    const baseZ = samp.pos.z + samp.right.z * lat;
    let clash = false;
    for (const eh of hazards) {
      const dx = eh.x - baseX;
      const dz = eh.z - baseZ;
      if (dx * dx + dz * dz < 144) { clash = true; break; }
    }
    if (clash) continue;
    if (kind === 'cone') {
      // Cluster of three cones spaced along the racing line
      for (let cIdx = -1; cIdx <= 1; cIdx++) {
        hazards.push({
          kind: 'cone',
          x: baseX + samp.tangent.x * cIdx * 1.6,
          z: baseZ + samp.tangent.z * cIdx * 1.6,
          s: idx / SAMPLE_COUNT,
          lateral: lat,
          w: spec.w,
          h: spec.h,
          color: '#f97316'
        });
      }
    } else {
      hazards.push({
        kind,
        x: baseX,
        z: baseZ,
        s: idx / SAMPLE_COUNT,
        lateral: lat,
        w: spec.w,
        h: spec.h,
        color: kind === 'tires' ? '#1c1917' : kind === 'barrel' ? '#ea580c' : '#6b7280'
      });
    }
  }

  // On-track Boost Pads & Coin Pickups (avoiding start grid, pit lane, and hazards)
  const boostPads: BoostPad[] = [];
  const boostCount = 6;
  for (let b = 0; b < boostCount; b++) {
    const baseS = 0.11 + (b / boostCount) * 0.75;
    let bestIdx = Math.floor(baseS * SAMPLE_COUNT) % SAMPLE_COUNT;
    let placed = false;
    for (let shift = 0; shift < 28 && !placed; shift++) {
      const tryIdx = (bestIdx + (shift % 2 === 0 ? shift : -shift) + SAMPLE_COUNT) % SAMPLE_COUNT;
      const samp = samples[tryIdx];
      const latPattern = b % 3 === 0 ? 0 : b % 3 === 1 ? -halfW * 0.36 : halfW * 0.36;
      const px = samp.pos.x + samp.right.x * latPattern;
      const pz = samp.pos.z + samp.right.z * latPattern;
      let clash = false;
      for (const eh of hazards) {
        if ((eh.x - px) ** 2 + (eh.z - pz) ** 2 < 64) { clash = true; break; }
      }
      if (clash) continue;
      boostPads.push({
        id: boostPads.length,
        x: px,
        z: pz,
        s: tryIdx / SAMPLE_COUNT,
        idx: tryIdx,
        lateral: latPattern,
        tx: samp.tangent.x,
        tz: samp.tangent.z,
        rx: samp.right.x,
        rz: samp.right.z,
        w: 3.3,
        len: 7.4,
        activeFlash: 0
      });
      placed = true;
    }
  }

  const coinPickups: CoinPickup[] = [];
  const coinClusters = 6;
  for (let c = 0; c < coinClusters; c++) {
    const startFrac = 0.08 + (c / coinClusters) * 0.78;
    const baseIdx = Math.floor(startFrac * SAMPLE_COUNT) % SAMPLE_COUNT;
    const laneSign = c % 2 === 0 ? 1 : -1;
    const baseLat = laneSign * halfW * (0.28 + (c % 3) * 0.12);
    for (let k = 0; k < 3; k++) {
      const idx = (baseIdx + k * 4) % SAMPLE_COUNT;
      const samp = samples[idx];
      const lat = clamp(baseLat + (k - 1) * laneSign * -0.9, -halfW * 0.65, halfW * 0.65);
      const cx = samp.pos.x + samp.right.x * lat;
      const cz = samp.pos.z + samp.right.z * lat;
      let clash = false;
      for (const eh of hazards) {
        if ((eh.x - cx) ** 2 + (eh.z - cz) ** 2 < 20) { clash = true; break; }
      }
      for (const bp of boostPads) {
        if ((bp.x - cx) ** 2 + (bp.z - cz) ** 2 < 36) { clash = true; break; }
      }
      if (clash) continue;
      coinPickups.push({
        id: coinPickups.length,
        x: cx,
        z: cz,
        s: idx / SAMPLE_COUNT,
        lateral: lat,
        value: 50,
        collected: false,
        respawnTimer: 0,
        phase: (c * 3 + k) * 0.55
      });
    }
  }

  return {
    def: trackDef,
    samples,
    sampleCount: SAMPLE_COUNT,
    totalLength,
    halfW,
    shoulder,
    pitS: 0.92,
    isRain,
    weather,
    props,
    hazards,
    boostPads,
    coinPickups,
    sampleProps
  };
}

const IMAGE_URLS = {
  bg_city: '/src/assets/images/bg_city_panorama.jpg',
  bg_desert: '/src/assets/images/bg_desert_highway_1795015213465.jpg',
  bg_mountain: '/src/assets/images/bg_mountain_pass_1795015213670.jpg',
  bg_coastal: '/src/assets/images/bg_coastal_raceway_1795015213884.jpg',
  studio_gt: '/src/assets/images/car_studio_gt_1795015214339.jpg',
  studio_muscle: '/src/assets/images/car_studio_muscle_1795015216206.jpg',
  studio_hyper: '/src/assets/images/car_studio_hyper_1795015214608.jpg',
  chase_gt: '/src/assets/images/car_chase_rear_1795015216397.jpg',
  chase_muscle: '/src/assets/images/car_chase_muscle.jpg',
  chase_hyper: '/src/assets/images/car_chase_hyper.jpg',
  top_raw: '/src/assets/images/car_topdown_real_1795015215132.jpg',
  cockpit_raw: '/src/assets/images/cockpit_interior_1795015216001.jpg'
} as const;

type CarClassKey = 'gt' | 'muscle' | 'hyper';

interface ChaseCutoutProfile {
  leftTireX: number;
  rightTireX: number;
  bottomCutY: number;
  featherStartY: number;
  diffY: number;
  diffX1: number;
  diffX2: number;
  cropX: number;
  cropY: number;
  cropW: number;
  cropH: number;
  bgMaxC: number;
  floorMaxC: number;
}

const CHASE_PROFILES: Record<CarClassKey, ChaseCutoutProfile> = {
  gt: {
    leftTireX: 0.182,
    rightTireX: 0.818,
    bottomCutY: 0.766,
    featherStartY: 0.742,
    diffY: 0.715,
    diffX1: 0.305,
    diffX2: 0.695,
    cropX: 0.175,
    cropY: 0.22,
    cropW: 0.65,
    cropH: 0.55,
    bgMaxC: 84,
    floorMaxC: 92
  },
  muscle: {
    leftTireX: 0.158,
    rightTireX: 0.842,
    bottomCutY: 0.858,
    featherStartY: 0.836,
    diffY: 0.79,
    diffX1: 0.275,
    diffX2: 0.725,
    cropX: 0.148,
    cropY: 0.21,
    cropW: 0.704,
    cropH: 0.654,
    bgMaxC: 86,
    floorMaxC: 112
  },
  hyper: {
    leftTireX: 0.162,
    rightTireX: 0.838,
    bottomCutY: 0.812,
    featherStartY: 0.79,
    diffY: 0.755,
    diffX1: 0.275,
    diffX2: 0.725,
    cropX: 0.152,
    cropY: 0.295,
    cropW: 0.696,
    cropH: 0.525,
    bgMaxC: 86,
    floorMaxC: 96
  }
};

function getCarClassFromBodyType(bodyType?: string): CarClassKey {
  if (bodyType === 'muscle' || bodyType === 'viper') return 'muscle';
  if (bodyType === 'super' || bodyType === 'hyper') return 'hyper';
  return 'gt';
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3
    ? clean.split('').map((c) => c + c).join('')
    : clean.padEnd(6, '0');
  const num = parseInt(full, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function extractChaseCarCanvas(img: HTMLImageElement, carClass: CarClassKey): HTMLCanvasElement {
  const prof = CHASE_PROFILES[carClass];
  const w = img.naturalWidth || 1200;
  const h = img.naturalHeight || 896;
  const [c, ctx] = createCanvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const isBgPixel = (idx: number, x: number, y: number, refR: number, refG: number, refB: number): boolean => {
    const r = d[idx];
    const g = d[idx + 1];
    const b = d[idx + 2];
    const maxc = Math.max(r, g, b);
    const minc = Math.min(r, g, b);
    const maxAllowed = y >= h * 0.62 ? prof.floorMaxC : prof.bgMaxC;
    if (maxc >= maxAllowed || maxc - minc > 18) return false;
    // Preserve deep black tires & diffuser inside car footprint once below top fender line
    if (y >= h * 0.54 && x >= w * prof.leftTireX && x <= w * prof.rightTireX && maxc < 30) return false;
    // Preserve dark carbon wing, roof & rear glass inside car silhouette
    if (carClass === 'hyper' && y >= h * 0.34 && x >= w * 0.21 && x <= w * 0.79 && maxc < 38) return false;
    const nDist = Math.abs(r - refR) + Math.abs(g - refG) + Math.abs(b - refB);
    return nDist < (y < h * 0.58 ? 22 : 40);
  };

  const seedPixel = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    const maxc = Math.max(d[idx], d[idx + 1], d[idx + 2]);
    if (maxc < prof.floorMaxC + 8) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x += 2) {
    seedPixel(x, 0);
    seedPixel(x, h - 1);
  }
  for (let y = 0; y < h; y += 2) {
    seedPixel(0, y);
    seedPixel(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p / w) | 0;
    const idx = p * 4;
    const r = d[idx], g = d[idx + 1], b = d[idx + 2];
    d[idx + 3] = 0;

    const tryPush = (nx: number, ny: number) => {
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) return;
      const np = ny * w + nx;
      if (visited[np]) return;
      if (isBgPixel(np * 4, nx, ny, r, g, b)) {
        visited[np] = 1;
        queue[tail++] = np;
      }
    };

    tryPush(x + 1, y);
    tryPush(x - 1, y);
    tryPush(x, y + 1);
    tryPush(x, y - 1);
  }

  // Clean concrete studio floor below tire contact line & under diffuser gap
  const leftTireX = Math.floor(w * prof.leftTireX);
  const rightTireX = Math.floor(w * prof.rightTireX);
  const bottomCutY = Math.floor(h * prof.bottomCutY);
  const featherStartY = Math.floor(h * prof.featherStartY);
  const diffY = Math.floor(h * prof.diffY);
  const diffX1 = Math.floor(w * prof.diffX1);
  const diffX2 = Math.floor(w * prof.diffX2);

  for (let y = Math.floor(h * 0.58); y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] === 0) continue;
      if (y > bottomCutY || x < leftTireX || x > rightTireX) {
        d[idx + 3] = 0;
      } else if (y > diffY && x >= diffX1 && x <= diffX2) {
        const lum = (d[idx] + d[idx + 1] + d[idx + 2]) / 3;
        if (lum > 28) d[idx + 3] = 0;
      } else if (y > featherStartY) {
        const t = (y - featherStartY) / Math.max(1, bottomCutY - featherStartY);
        d[idx + 3] = Math.round(d[idx + 3] * clamp(1 - t * 0.85, 0, 1));
      }
    }
  }

  // Anti-alias outer silhouette border pixels by 1px soft feather to eliminate dark halo against bright sky
  const alphaCopy = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) alphaCopy[i] = d[i * 4 + 3];
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x;
      if (alphaCopy[p] > 0) {
        if (
          alphaCopy[p - 1] === 0 ||
          alphaCopy[p + 1] === 0 ||
          alphaCopy[p - w] === 0 ||
          alphaCopy[p + w] === 0
        ) {
          d[p * 4 + 3] = Math.round(alphaCopy[p] * 0.55);
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  const cropX = Math.floor(w * prof.cropX);
  const cropY = Math.floor(h * prof.cropY);
  const cropW = Math.floor(w * prof.cropW);
  const cropH = Math.floor(h * prof.cropH);
  const [out, octx] = createCanvas(cropW, cropH);
  octx.drawImage(c, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}

function extractTopDownCarCanvas(img: HTMLImageElement): HTMLCanvasElement {
  const w = img.naturalWidth || 1024;
  const h = img.naturalHeight || 1024;
  const [c, ctx] = createCanvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const seedBg = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    if (Math.max(d[idx], d[idx + 1], d[idx + 2]) < 95) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < w; x++) {
    seedBg(x, 0);
    seedBg(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    seedBg(0, y);
    seedBg(w - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p / w) | 0;
    const idx = p * 4;
    const r = d[idx], g = d[idx + 1], b = d[idx + 2];
    d[idx + 3] = 0;

    const tryPush = (nx: number, ny: number) => {
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) return;
      const np = ny * w + nx;
      if (visited[np]) return;
      const ni = np * 4;
      const nr = d[ni], ng = d[ni + 1], nb = d[ni + 2];
      const maxc = Math.max(nr, ng, nb);
      const minc = Math.min(nr, ng, nb);
      if (maxc < 86 && maxc > 24 && (maxc - minc) < 16) {
        const diff = Math.abs(nr - r) + Math.abs(ng - g) + Math.abs(nb - b);
        if (diff < 32) {
          visited[np] = 1;
          queue[tail++] = np;
        }
      }
    };

    tryPush(x + 1, y);
    tryPush(x - 1, y);
    tryPush(x, y + 1);
    tryPush(x, y - 1);
  }

  ctx.putImageData(imgData, 0, 0);
  const cropX = Math.floor(w * 0.25);
  const cropY = Math.floor(h * 0.04);
  const cropW = Math.floor(w * 0.50);
  const cropH = Math.floor(h * 0.91);
  const [out, octx] = createCanvas(cropW, cropH);
  octx.drawImage(c, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
  return out;
}

function extractCockpitOverlay(img: HTMLImageElement): HTMLCanvasElement {
  const w = img.naturalWidth || 1376;
  const h = img.naturalHeight || 768;
  const [c, ctx] = createCanvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const pushIfWhite = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    const r = d[idx], g = d[idx + 1], b = d[idx + 2];
    const maxc = Math.max(r, g, b);
    const minc = Math.min(r, g, b);
    if (minc > 190 && maxc - minc < 32) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  pushIfWhite(Math.floor(w * 0.5), 4);
  pushIfWhite(Math.floor(w * 0.35), Math.floor(h * 0.25));
  pushIfWhite(4, Math.floor(h * 0.52));
  pushIfWhite(15, Math.floor(h * 0.70));

  while (head < tail) {
    const p = queue[head++];
    const x = p % w;
    const y = (p / w) | 0;
    const idx = p * 4;
    const lum = (d[idx] + d[idx + 1] + d[idx + 2]) / 3;
    d[idx + 3] = lum > 205 ? 0 : Math.round(((205 - lum) / 45) * 180);
    pushIfWhite(x + 1, y);
    pushIfWhite(x - 1, y);
    pushIfWhite(x, y + 1);
    pushIfWhite(x, y - 1);
  }

  // De-fringe any bright white halo pixels bordering the transparent windshield opening
  for (let pass = 0; pass < 2; pass++) {
    const alphaSnap = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) alphaSnap[i] = d[i * 4 + 3];
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const p = y * w + x;
        if (alphaSnap[p] === 0) continue;
        const nearTrans =
          alphaSnap[p - 1] < 40 ||
          alphaSnap[p + 1] < 40 ||
          alphaSnap[p - w] < 40 ||
          alphaSnap[p + w] < 40;
        if (nearTrans) {
          const idx = p * 4;
          const lum = (d[idx] + d[idx + 1] + d[idx + 2]) / 3;
          if (lum > 145) {
            d[idx + 3] = 0;
          } else {
            d[idx] = Math.round(d[idx] * 0.65);
            d[idx + 1] = Math.round(d[idx + 1] * 0.65);
            d[idx + 2] = Math.round(d[idx + 2] * 0.65);
            d[idx + 3] = Math.round(d[idx + 3] * 0.72);
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

// Clearcoat-preserving metallic automotive paint tinting + environment lighting match
function buildTintedSprite(
  base: HTMLCanvasElement,
  hexColor: string,
  isGhost = false,
  weather = 'sunny'
): HTMLCanvasElement {
  const w = base.width;
  const h = base.height;
  const [c, ctx] = createCanvas(w, h);
  ctx.drawImage(base, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  if (isGhost) {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const lum = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) / 255;
      d[i] = Math.round(34 + lum * 45);
      d[i + 1] = Math.round(185 + lum * 65);
      d[i + 2] = Math.round(230 + lum * 25);
      d[i + 3] = Math.round(d[i + 3] * 0.52);
    }
    ctx.putImageData(imgData, 0, 0);
    return c;
  }

  const [tr, tg, tb] = hexToRgb(hexColor);
  const isNight = weather === 'night';
  const isSunset = weather === 'sunset';
  const isRain = weather === 'rain';

  // Environmental light multiplier & sky clearcoat bounce
  const envR = isNight ? 0.56 : isSunset ? 1.12 : isRain ? 0.82 : 1.02;
  const envG = isNight ? 0.62 : isSunset ? 0.94 : isRain ? 0.86 : 1.01;
  const envB = isNight ? 0.78 : isSunset ? 0.84 : isRain ? 0.94 : 0.99;

  for (let y = 0; y < h; y++) {
    const vNorm = y / h; // 0 = roof/sky-facing clearcoat, 1 = bottom tires/road bounce
    const skyReflect = Math.pow(clamp(1 - vNorm * 1.45, 0, 1), 2);
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (d[i + 3] === 0) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const maxc = Math.max(r, g, b);
      const minc = Math.min(r, g, b);
      const sat = maxc > 0 ? (maxc - minc) / maxc : 0;

      // Preserve glowing red taillights at full intensity even at night!
      if (r > 130 && r - b > 55 && r - g > 30) {
        if (isNight) {
          d[i] = Math.min(255, Math.round(r * 1.15));
        }
        continue;
      }

      // Tint silver-white metallic paint panels while keeping dark tires, carbon diffuser, and tinted glass untouched
      if (maxc > 74 && sat < 0.24) {
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const shade = Math.pow(lum, 0.94);
        // Glossy Fresnel clearcoat specular reflection on curved body contours
        const spec = lum > 0.82 ? Math.pow((lum - 0.82) / 0.18, 1.35) * (isRain ? 135 : 110) : 0;
        const mix = clamp((maxc - 74) / 58, 0, 1);

        // Sky-facing clearcoat glint tint
        const skyR = isSunset ? 255 : isNight ? 90 : isRain ? 185 : 225;
        const skyG = isSunset ? 182 : isNight ? 120 : isRain ? 200 : 238;
        const skyB = isSunset ? 138 : isNight ? 180 : isRain ? 220 : 255;
        const coatAmt = skyReflect * (isRain ? 0.22 : isSunset ? 0.18 : 0.12) * lum;

        const baseR = tr * shade * 1.12 * envR + spec * envR;
        const baseG = tg * shade * 1.12 * envG + spec * envG;
        const baseB = tb * shade * 1.12 * envB + spec * envB;

        const nr = clamp(lerp(baseR, skyR, coatAmt), 0, 255);
        const ng = clamp(lerp(baseG, skyG, coatAmt), 0, 255);
        const nb = clamp(lerp(baseB, skyB, coatAmt), 0, 255);

        d[i] = Math.round(lerp(r * envR, nr, mix));
        d[i + 1] = Math.round(lerp(g * envG, ng, mix));
        d[i + 2] = Math.round(lerp(b * envB, nb, mix));
      } else {
        // Subtle atmospheric lighting match on tires/trim/glass
        d[i] = Math.min(255, Math.round(r * lerp(1, envR, 0.55)));
        d[i + 1] = Math.min(255, Math.round(g * lerp(1, envG, 0.55)));
        d[i + 2] = Math.min(255, Math.round(b * lerp(1, envB, 0.55)));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

function buildTintedStudioCanvas(img: HTMLImageElement, studioKey: string, hexColor: string): HTMLCanvasElement {
  const w = img.naturalWidth || 1376;
  const h = img.naturalHeight || 768;
  const [c, ctx] = createCanvas(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;

  const [tr, tg, tb] = hexToRgb(hexColor);
  const cx = studioKey === 'studio_hyper' ? 0.50 : 0.52;
  const cy = studioKey === 'studio_hyper' ? 0.54 : 0.49;
  const rx = 0.37;
  const ry = studioKey === 'studio_hyper' ? 0.21 : 0.23;

  for (let y = Math.floor(h * 0.26); y < Math.floor(h * 0.77); y++) {
    const yn = (y / h - cy) / ry;
    const yn2 = yn * yn;
    if (yn2 > 1.2) continue;

    for (let x = Math.floor(w * 0.13); x < Math.floor(w * 0.90); x++) {
      const xn = (x / w - cx) / rx;
      const dist2 = xn * xn + yn2;
      if (dist2 > 1.0) continue;

      const idx = (y * w + x) * 4;
      const r = d[idx], g = d[idx + 1], b = d[idx + 2];
      const maxc = Math.max(r, g, b);
      const minc = Math.min(r, g, b);
      const sat = maxc > 0 ? (maxc - minc) / maxc : 0;

      if (maxc > 78 && sat < 0.20) {
        const mask = clamp((1.0 - dist2) * 3.5, 0, 1);
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const shade = Math.pow(lum, 0.90);
        const spec = lum > 0.84 ? Math.pow((lum - 0.84) / 0.16, 1.3) * 165 : 0;
        const mix = clamp((maxc - 78) / 56, 0, 1) * mask;
        const nr = clamp(tr * shade * 1.15 + spec, 0, 255);
        const ng = clamp(tg * shade * 1.15 + spec, 0, 255);
        const nb = clamp(tb * shade * 1.15 + spec, 0, 255);
        d[idx] = Math.round(lerp(r, nr, mix));
        d[idx + 1] = Math.round(lerp(g, ng, mix));
        d[idx + 2] = Math.round(lerp(b, nb, mix));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

export class RealLifeRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  world3d: RealWorld3DEngine;
  width = window.innerWidth;
  height = window.innerHeight;
  dpr = 1;

  rawImages: Record<string, HTMLImageElement> = {};
  chaseBases: Record<CarClassKey, HTMLCanvasElement | null> = {
    gt: null,
    muscle: null,
    hyper: null
  };
  topBase: HTMLCanvasElement | null = null;
  cockpitOverlay: HTMLCanvasElement | null = null;
  spriteCache = new Map<string, HTMLCanvasElement>();
  studioCache = new Map<string, HTMLCanvasElement>();

  rainDrops: Array<{ x: number; y: number; len: number; spd: number }> = [];
  windshieldDrops: Array<{ x: number; y: number; r: number; vy: number; vx: number }> = [];
  smoothCamYaw: number | null = null;
  smoothFov = 55;
  smoothRoll = 0;
  skidTick = 0;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.world3d = new RealWorld3DEngine();
    this.resize();
    this.initRain();
    this.preloadAssets();
  }

  initRain() {
    this.rainDrops = Array.from({ length: 240 }, () => ({
      x: Math.random(),
      y: Math.random(),
      len: 16 + Math.random() * 28,
      spd: 1.55 + Math.random() * 1.05
    }));
    this.windshieldDrops = Array.from({ length: 58 }, () => ({
      x: 0.08 + Math.random() * 0.84,
      y: Math.random() * 0.56,
      r: 1.6 + Math.random() * 3.1,
      vy: 0.06 + Math.random() * 0.14,
      vx: (Math.random() - 0.5) * 0.04
    }));
  }

  preloadAssets() {
    (Object.entries(IMAGE_URLS) as Array<[string, string]>).forEach(([key, url]) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.rawImages[key] = img;
        if (key === 'chase_gt') {
          this.chaseBases.gt = extractChaseCarCanvas(img, 'gt');
          this.spriteCache.clear();
        } else if (key === 'chase_muscle') {
          this.chaseBases.muscle = extractChaseCarCanvas(img, 'muscle');
          this.spriteCache.clear();
        } else if (key === 'chase_hyper') {
          this.chaseBases.hyper = extractChaseCarCanvas(img, 'hyper');
          this.spriteCache.clear();
        } else if (key === 'top_raw') {
          this.topBase = extractTopDownCarCanvas(img);
          this.spriteCache.clear();
        } else if (key === 'cockpit_raw') {
          this.cockpitOverlay = extractCockpitOverlay(img);
        } else if (key.startsWith('studio_')) {
          this.studioCache.clear();
        }
      };
      img.src = url;
    });
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const parent = this.canvas.parentElement;
    const vw = window.visualViewport?.width || window.innerWidth;
    const vh = window.visualViewport?.height || window.innerHeight;
    this.width = Math.max(1, Math.round(parent?.clientWidth || vw));
    this.height = Math.max(1, Math.round(parent?.clientHeight || vh));
    this.canvas.width = Math.max(1, Math.floor(this.width * this.dpr));
    this.canvas.height = Math.max(1, Math.floor(this.height * this.dpr));
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.world3d.resize(this.width, this.height, this.dpr);
  }

  getCarSprite(
    kind: 'chase' | 'top',
    colorHex: string,
    isGhost = false,
    carClass: CarClassKey = 'gt',
    weather = 'sunny'
  ): HTMLCanvasElement | null {
    const base =
      kind === 'top'
        ? this.topBase
        : (this.chaseBases[carClass] || this.chaseBases.gt);
    if (!base) return null;
    const key = `${kind}:${carClass}:${isGhost ? 'ghost' : colorHex}:${weather}`;
    let cached = this.spriteCache.get(key);
    if (!cached) {
      if (this.spriteCache.size > 64) this.spriteCache.clear();
      cached = buildTintedSprite(base, colorHex, isGhost, weather);
      this.spriteCache.set(key, cached);
    }
    return cached;
  }

  getStudioShowcaseImage(studioKey: string, colorHex: string): HTMLCanvasElement | HTMLImageElement | null {
    const img = this.rawImages[studioKey];
    if (!img || !img.complete || img.naturalWidth === 0) return null;
    const key = `${studioKey}:${colorHex}`;
    let cached = this.studioCache.get(key);
    if (!cached) {
      cached = buildTintedStudioCanvas(img, studioKey, colorHex);
      if (this.studioCache.size > 24) this.studioCache.clear();
      this.studioCache.set(key, cached);
    }
    return cached;
  }

  updateRain(dt: number, isRain: boolean) {
    if (!isRain) return;
    for (let i = 0; i < this.rainDrops.length; i++) {
      const d = this.rainDrops[i];
      d.y += d.spd * dt;
      d.x -= d.spd * 0.14 * dt;
      if (d.y > 1.05) {
        d.y = -0.05;
        d.x = Math.random();
      }
      if (d.x < -0.05) d.x += 1.1;
    }
    for (let i = 0; i < this.windshieldDrops.length; i++) {
      const w = this.windshieldDrops[i];
      w.y -= w.vy * dt * 0.55; // airflow pushes drops up the windshield at speed
      w.x += w.vx * dt;
      if (w.y < 0.02 || w.x < 0.04 || w.x > 0.96) {
        w.y = 0.44 + Math.random() * 0.16;
        w.x = 0.10 + Math.random() * 0.80;
      }
    }
  }

  drawStudioShowcase(
    carDef: any,
    custom: any,
    weather: string,
    orbitYaw: number,
    orbitDist: number,
    isMenu: boolean,
    nowSec: number,
    orbitPitch = 0.28
  ) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.fillStyle = '#090a0f';
    ctx.fillRect(0, 0, W, H);

    const carClass = getCarClassFromBodyType(carDef?.bodyType);
    const studioKey =
      carClass === 'muscle'
        ? 'studio_muscle'
        : carClass === 'hyper'
          ? 'studio_hyper'
          : 'studio_gt';

    const color = (custom && custom.color) || carDef.defaultColor;
    const spoiler = (custom && custom.spoiler) || 'street';
    const wheels = (custom && custom.wheels) || '5spoke';
    const studioImg = this.getStudioShowcaseImage(studioKey, color);

    const yawDelta = Math.atan2(Math.sin(orbitYaw - 0.8), Math.cos(orbitYaw - 0.8));
    const rearBlend = !isMenu ? clamp((Math.abs(yawDelta) - 0.75) / 0.45, 0, 1) : 0;

    if (studioImg && rearBlend < 0.99) {
      const iw = studioImg.width;
      const ih = studioImg.height;
      const baseScale = Math.max(W / iw, H / ih);
      const minZoom = isMenu ? 1.04 + Math.sin(nowSec * 0.35) * 0.025 : 1.14;
      const zoom = isMenu ? minZoom : clamp(1.52 - (orbitDist - 4.2) * 0.055, minZoom, 1.52);
      const dw = iw * baseScale * zoom;
      const dh = ih * baseScale * zoom;
      const maxPanX = Math.max(0, (dw - W) * 0.48);
      const maxPanY = Math.max(0, (dh - H) * 0.48);
      const panX = isMenu
        ? Math.sin(nowSec * 0.25) * Math.min(28, maxPanX)
        : clamp(Math.sin(yawDelta) * maxPanX * 1.4, -maxPanX, maxPanX);
      const panY = isMenu
        ? 0
        : clamp((orbitPitch - 0.28) * maxPanY * 1.6, -maxPanY, maxPanY);
      const dx = (W - dw) * 0.5 + panX + (isMenu ? W * 0.08 : 0);
      const dy = (H - dh) * 0.5 - panY;

      ctx.save();
      ctx.globalAlpha = 1 - rearBlend;
      ctx.drawImage(studioImg, dx, dy, dw, dh);
      ctx.restore();
    } else if (!studioImg) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#18181b');
      g.addColorStop(1, '#09090b');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }

    // Rear Garage Angle Showcase (displays painted Rear Widebody/Muscle/Hyper + live Spoiler & Floor Reflection)
    if (rearBlend > 0.01) {
      ctx.save();
      ctx.globalAlpha = rearBlend;
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0a0d13');
      bg.addColorStop(0.55, '#131722');
      bg.addColorStop(0.58, '#1a1e28');
      bg.addColorStop(1, '#080a0f');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Overhead diffused softbox studio light strip
      const lg = ctx.createLinearGradient(0, H * 0.07, 0, H * 0.16);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(248,250,252,0.82)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(W * 0.22, H * 0.08, W * 0.56, H * 0.05);

      const scaleZoom = clamp(1.35 - (orbitDist - 4.2) * 0.06, 0.75, 1.45);
      const unitScale = H * 0.175 * scaleZoom;
      this.drawRearCarSprite(
        W * 0.5,
        H * 0.72,
        unitScale,
        color,
        false,
        true,
        false,
        '',
        0,
        0,
        spoiler,
        wheels,
        true,
        carClass,
        'sunny'
      );
      ctx.restore();
    }

    if (!isMenu && rearBlend < 0.99) {
      ctx.save();
      ctx.globalAlpha = 1 - rearBlend;
      const ringGrad = ctx.createRadialGradient(W * 0.5, H * 0.73, W * 0.08, W * 0.5, H * 0.73, W * 0.34);
      ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      ringGrad.addColorStop(0.82, 'rgba(255, 42, 85, 0.12)');
      ringGrad.addColorStop(0.92, 'rgba(255, 255, 255, 0.16)');
      ringGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.74, W * 0.33, H * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (!isMenu) {
      const wheelLabel = wheels === '5spoke' ? '5-SPOKE SPORT' : wheels === 'mesh' ? 'MULTI-SPOKE MESH' : wheels === 'deep' ? 'DEEP DISH DRIFT' : 'CARBON AERO';
      const wingLabel = spoiler === 'none' ? 'STOCK LIP' : spoiler === 'street' ? 'STREET WING' : spoiler === 'gt' ? 'GT CARBON WING' : 'DUCKTAIL';
      const angleLabel = rearBlend > 0.5 ? 'REAR STUDIO' : 'AUTOSHOW 3/4';
      ctx.save();
      ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 8;
      ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${angleLabel}   ·   ${wingLabel}   ·   ${wheelLabel}`, W * 0.5, H - 72);
      ctx.restore();
    }

    if (weather === 'sunset') {
      const sGrad = ctx.createLinearGradient(0, 0, W, H);
      sGrad.addColorStop(0, 'rgba(255, 112, 67, 0.16)');
      sGrad.addColorStop(1, 'rgba(12, 16, 28, 0.28)');
      ctx.fillStyle = sGrad;
      ctx.fillRect(0, 0, W, H);
    } else if (weather === 'night') {
      ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
      ctx.fillRect(0, 0, W, H);
    } else if (weather === 'rain') {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.28)';
      ctx.fillRect(0, 0, W, H);
      this.drawScreenRain(0.35);
    }

    const vig = ctx.createLinearGradient(0, 0, W, 0);
    vig.addColorStop(0, isMenu ? 'rgba(8, 9, 12, 0.88)' : 'rgba(8, 9, 12, 0.52)');
    vig.addColorStop(0.45, 'rgba(8, 9, 12, 0.04)');
    vig.addColorStop(1, 'rgba(8, 9, 12, 0.52)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  drawScreenRain(alpha = 0.28) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.save();
    // Soft background drizzle layer
    ctx.strokeStyle = `rgba(210, 226, 244, ${alpha * 0.48})`;
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    for (let i = 0; i < this.rainDrops.length; i += 2) {
      const r = this.rainDrops[i];
      const x = r.x * W;
      const y = r.y * H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - r.len * 0.14, y + r.len * 0.78);
    }
    ctx.stroke();
    // Finer foreground rain streaks
    ctx.strokeStyle = `rgba(226, 238, 252, ${alpha * 0.65})`;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    for (let i = 1; i < this.rainDrops.length; i += 2) {
      const r = this.rainDrops[i];
      const x = r.x * W;
      const y = r.y * H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - r.len * 0.2, y + r.len * 1.15);
    }
    ctx.stroke();
    ctx.restore();
  }

  renderRaceScene(params: {
    track: TrackWorldData;
    player: any;
    cars: any[];
    remotes: Map<string, any>;
    ghostCar: { x: number; z: number; h: number; color: string } | null;
    smokeData: any[];
    cameraMode: number; // 0 = Real Chase, 1 = Real Cockpit POV, 2 = Aerial Drone 3D
    isPhoto: boolean;
    photoFov: number;
    photoTilt: number;
    orbitYaw: number;
    orbitPitch?: number;
    orbitDist: number;
    keys: { brake: boolean; drift: boolean; left: boolean; right: boolean };
    fortnite?: FortniteMatchState | null;
    trailColor?: string;
  }) {
    const { track, player } = params;
    if (!track || !player) return;

    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const nowSec = performance.now() * 0.001;

    ctx.save();
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, W, H);

    // Optional Photo Mode roll transform
    if (params.isPhoto && params.photoTilt !== 0) {
      ctx.translate(W * 0.5, H * 0.5);
      ctx.rotate((params.photoTilt * Math.PI) / 180);
      ctx.translate(-W * 0.5, -H * 0.5);
    }

    // Stamp realistic rubber skid marks into 3D asphalt during drifts / hard braking
    if (this.world3d.available && !params.isPhoto) {
      this.skidTick++;
      if (this.skidTick % 2 === 0) {
        for (let i = 0; i < params.cars.length; i++) {
          const c = params.cars[i];
          if (c.eliminated || (c.y || 0) > 0.35) continue;
          if ((c.drifting || (c.braking && Math.abs(c.speed) > 28)) && Math.abs(c.speed) > 10) {
            this.world3d.addSkidMark(c.x, c.z, c.heading, c.drifting ? 0.85 : 0.45);
          }
        }
      }
    }

    if (params.cameraMode === 2) {
      this.renderAerialDrone3D(params, nowSec);
    } else {
      this.renderPhotorealistic3DChaseOrCockpit(params, nowSec);
    }

    // Rain atmosphere + refracted cockpit windshield droplets
    if (track.isRain) {
      this.drawScreenRain(params.cameraMode === 1 ? 0.22 : 0.44);
      if (params.cameraMode === 1 && !params.isPhoto) {
        ctx.save();
        for (let i = 0; i < this.windshieldDrops.length; i++) {
          const d = this.windshieldDrops[i];
          const dx = d.x * W;
          const dy = d.y * H;
          ctx.fillStyle = 'rgba(226, 238, 252, 0.34)';
          ctx.beginPath();
          ctx.ellipse(dx, dy, d.r, d.r * 1.55, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
          ctx.beginPath();
          ctx.arc(dx - d.r * 0.28, dy - d.r * 0.35, Math.max(0.6, d.r * 0.32), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Fortnite Combat Reticle, Hitmarker, Floating Damage Numbers, Storm Vignette & Victory Fireworks
    if (params.fortnite && !params.isPhoto) {
      this.drawFortnitePostOverlay(params.fortnite, nowSec);
    }

    ctx.restore();
  }

  private renderPhotorealistic3DChaseOrCockpit(
    params: {
      track: TrackWorldData;
      player: any;
      cars: any[];
      remotes: Map<string, any>;
      ghostCar: { x: number; z: number; h: number; color: string } | null;
      smokeData: any[];
      cameraMode: number;
      isPhoto: boolean;
      photoFov: number;
      orbitYaw: number;
      orbitPitch?: number;
      orbitDist: number;
      keys: { brake: boolean; drift: boolean; left: boolean; right: boolean };
      fortnite?: FortniteMatchState | null;
      trailColor?: string;
    },
    nowSec: number
  ) {
    const { track, player, cars, remotes, ghostCar, smokeData, cameraMode } = params;
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const weather = track.weather;
    const isNight = weather === 'night';
    const isRain = weather === 'rain';
    const isSunset = weather === 'sunset';
    const isCockpit = cameraMode === 1 && !params.isPhoto;

    const bgKey =
      track.def.theme === 'desert' ? 'bg_desert'
        : track.def.theme === 'mountain' ? 'bg_mountain'
          : track.def.theme === 'coastal' ? 'bg_coastal' : 'bg_city';
    const bgImg = this.rawImages[bgKey] || null;

    // 1. TRUE 3D CAMERA POSE (Dynamic speed FOV + weight transfer + smooth corner follow)
    const currentYaw = this.smoothCamYaw ?? player.heading;
    const nextYaw = dampAngle(currentYaw, player.heading, 14, 1 / 60);
    this.smoothCamYaw = nextYaw;

    const isBoosted = Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0);
    const speedNorm = clamp(Math.abs(player.speed || 0) / 86, 0, 1);
    const targetFov = params.isPhoto
      ? clamp(params.photoFov, 26, 86)
      : isCockpit
        ? 56 + speedNorm * 8 + (isBoosted ? 6 : 0)
        : 52 + speedNorm * 9 + (isBoosted ? 7 : 0);
    this.smoothFov = damp(this.smoothFov, targetFov, 7, 1 / 60);

    const targetRoll = params.isPhoto
      ? 0
      : clamp((player.latSpeedVisual || 0) * 0.42 + (params.keys.right ? -0.012 : params.keys.left ? 0.012 : 0), -0.03, 0.03);
    this.smoothRoll = damp(this.smoothRoll, targetRoll, 9, 1 / 60);

    let camX: number;
    let camY: number;
    let camZ: number;
    let lookX: number;
    let lookY: number;
    let lookZ: number;
    let camYaw: number;

    if (params.isPhoto) {
      const pitch = clamp(params.orbitPitch ?? 0.22, 0.05, 0.95);
      const dist = clamp(params.orbitDist, 4.2, 16);
      camYaw = params.orbitYaw;
      const horiz = Math.cos(pitch) * dist;
      camY = 0.85 + Math.sin(pitch) * dist;
      camX = player.x - Math.sin(camYaw) * horiz;
      camZ = player.z - Math.cos(camYaw) * horiz;
      lookX = player.x;
      lookY = 0.95;
      lookZ = player.z;
    } else if (isCockpit) {
      camYaw = player.heading;
      const roadVib = Math.sin(nowSec * 36) * Math.min(0.025, speedNorm * 0.025);
      const pJumpY = player.y || 0;
      camX = player.x + Math.sin(camYaw) * 0.55;
      camZ = player.z + Math.cos(camYaw) * 0.55;
      camY = 1.54 + pJumpY + roadVib;
      lookX = camX + Math.sin(camYaw) * 42;
      lookY = 0.65 + pJumpY * 0.85;
      lookZ = camZ + Math.cos(camYaw) * 42;
    } else {
      const driftOffset = clamp((player.latSpeedVisual || 0) * 1.6, -0.09, 0.09);
      const pJumpY = player.y || 0;
      camYaw = nextYaw + driftOffset;
      const camDist = 6.2 + speedNorm * 0.45 + (isBoosted ? 0.55 : 0) + Math.min(2.2, pJumpY * 0.32);
      const roadVib = Math.sin(nowSec * 32) * Math.min(0.03, speedNorm * 0.03);
      camX = player.x - Math.sin(camYaw) * camDist;
      camZ = player.z - Math.cos(camYaw) * camDist;
      camY = 2.38 + pJumpY * 0.65 + roadVib;
      lookX = player.x + Math.sin(camYaw) * 28;
      lookY = 1.25 + pJumpY * 0.5;
      lookZ = player.z + Math.cos(camYaw) * 28;
    }

    // 2. RENDER PHOTOREALISTIC 3D WEBGL PBR WORLD
    if (this.world3d.available) {
      this.world3d.ensureTrackBuilt(track, bgImg);
      this.world3d.renderWorld(
        track,
        { camX, camY, camZ, lookX, lookY, lookZ, fovDeg: this.smoothFov, rollRad: this.smoothRoll },
        player.x,
        player.z,
        player.heading,
        nowSec,
        params.fortnite
      );
      ctx.drawImage(this.world3d.renderer.domElement, 0, 0, W, H);
    }

    const isBR = Boolean(params.fortnite && params.fortnite.enabled);

    // 3. COMPOSITE PHOTOREALISTIC CARS & VOLUMETRIC SMOKE / RAIN SPRAY IN EXACT 3D CAMERA SPACE
    const drawList: Array<{ z: number; fn: () => void }> = [];

    const oppList: Array<{
      x: number;
      y: number;
      z: number;
      h: number;
      color: string;
      name: string;
      carClass: CarClassKey;
      isGhost?: boolean;
      braking?: boolean;
      nitroActive?: boolean;
      drifting?: boolean;
      speed?: number;
      showTag?: boolean;
      spoiler?: string;
      wheels?: string;
      roll?: number;
      hpRatio?: number;
      shieldRatio?: number;
    }> = [];

    cars.forEach((c) => {
      if (c === player || c.eliminated) return;
      oppList.push({
        x: c.x,
        y: c.y || 0,
        z: c.z,
        h: c.heading,
        color: c.colorHex || c.carDef.defaultColor,
        name: c.name,
        carClass: getCarClassFromBodyType(c.carDef?.bodyType),
        braking: c.braking,
        nitroActive: Boolean(c.nitroActive || (c.boostPadTimer || 0) > 0),
        drifting: Boolean(c.drifting),
        speed: Math.abs(c.speed || 0),
        showTag: isBR,
        spoiler: c.spoiler || 'street',
        wheels: c.wheels || '5spoke',
        roll: clamp(c.latSpeedVisual || 0, -0.045, 0.045),
        hpRatio: isBR ? clamp((c.hp ?? 100) / (c.maxHp || 100), 0, 1) : undefined,
        shieldRatio: isBR ? clamp((c.shield ?? 0) / (c.maxShield || 100), 0, 1) : undefined
      });
    });

    remotes.forEach((r) => {
      oppList.push({
        x: r.x,
        y: r.y || 0,
        z: r.z,
        h: r.heading,
        color: r.colorHex || r.carDef.defaultColor,
        name: r.name,
        carClass: getCarClassFromBodyType(r.carDef?.bodyType),
        braking: r.braking,
        nitroActive: r.nitroActive,
        drifting: Boolean(r.drifting),
        speed: 45,
        showTag: true,
        spoiler: r.spoiler || 'street',
        wheels: r.wheels || '5spoke',
        roll: clamp((r.targetSteer || 0) * 0.045, -0.045, 0.045)
      });
    });

    if (ghostCar) {
      oppList.push({
        x: ghostCar.x,
        y: 0,
        z: ghostCar.z,
        h: ghostCar.h,
        color: '#06b6d4',
        name: 'GHOST',
        carClass: getCarClassFromBodyType(player.carDef?.bodyType),
        isGhost: true
      });
    }

    if (params.isPhoto) {
      oppList.push({
        x: player.x,
        y: player.y || 0,
        z: player.z,
        h: player.heading,
        color: player.colorHex || player.carDef.defaultColor,
        name: '',
        carClass: getCarClassFromBodyType(player.carDef?.bodyType),
        braking: params.keys.brake || params.keys.drift,
        nitroActive: isBoosted,
        drifting: Boolean(player.drifting),
        speed: Math.abs(player.speed || 0),
        spoiler: player.spoiler || 'street',
        wheels: player.wheels || '5spoke',
        roll: clamp(player.latSpeedVisual || 0, -0.045, 0.045)
      });
    }

    for (let i = 0; i < oppList.length; i++) {
      const opp = oppList[i];
      const proj = this.world3d.projectWorldPoint(opp.x, 0, opp.z);
      if (!proj.visible || proj.depth > 250 || proj.sx < -280 || proj.sx > W + 280) continue;

      let yawDiff = opp.h - camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      // Distance atmospheric haze matching 3D fog
      const fogFade = clamp((proj.depth - 55) / 210, 0, 0.55);

      drawList.push({
        z: proj.depth,
        fn: () => {
          // Wet rain tire spray mist behind moving opponent cars
          if (isRain && !opp.isGhost && (opp.speed || 0) > 18 && proj.depth < 95 && opp.y < 0.4) {
            this.drawRainSpray(proj.sx, proj.sy, proj.scalePxPerMeter, clamp((opp.speed || 0) / 70, 0.2, 1));
          }
          ctx.save();
          if (fogFade > 0.02) ctx.globalAlpha = 1 - fogFade * 0.35;
          this.drawRearCarSprite(
            proj.sx,
            proj.sy,
            proj.scalePxPerMeter * 0.94,
            opp.color,
            !!opp.isGhost,
            !!opp.braking,
            !!opp.nitroActive,
            opp.showTag ? opp.name : '',
            (opp.roll || 0) + clamp(Math.sin(yawDiff) * 0.032, -0.035, 0.035),
            0,
            opp.spoiler || 'street',
            opp.wheels || '5spoke',
            isRain || isNight,
            opp.carClass,
            weather,
            opp.y,
            opp.hpRatio,
            opp.shieldRatio,
            isBR,
            undefined
          );
          ctx.restore();
        }
      });
    }

    // Volumetric tire smoke puffs projected in 3D
    for (let i = 0; i < smokeData.length; i++) {
      const sm = smokeData[i];
      if (!sm.active) continue;
      const proj = this.world3d.projectWorldPoint(sm.x, sm.y, sm.z);
      if (!proj.visible || proj.depth > 150) continue;
      drawList.push({
        z: proj.depth,
        fn: () => {
          const t = sm.life / sm.maxLife;
          const r = Math.max(3, sm.scale * proj.scalePxPerMeter * (0.72 + t * 0.9));
          const alpha = (1 - t) * (isNight ? 0.24 : 0.38);
          const sg = ctx.createRadialGradient(proj.sx, proj.sy, r * 0.1, proj.sx, proj.sy, r);
          sg.addColorStop(0, isSunset ? `rgba(248, 224, 210, ${alpha})` : `rgba(228, 234, 242, ${alpha})`);
          sg.addColorStop(1, 'rgba(226, 232, 240, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(proj.sx, proj.sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    drawList.sort((a, b) => b.z - a.z);
    for (let i = 0; i < drawList.length; i++) drawList[i].fn();

    // 4. OPTICAL SUN LENS FLARE (Sunny & Golden Hour Sunset)
    if (!isNight && !isRain) {
      const sunWorldX = player.x + (isSunset ? 420 : 280);
      const sunWorldY = isSunset ? 115 : 290;
      const sunWorldZ = player.z + (isSunset ? 360 : 240);
      const sunProj = this.world3d.projectWorldPoint(sunWorldX, sunWorldY, sunWorldZ);
      if (sunProj.visible && sunProj.sx > -W * 0.15 && sunProj.sx < W * 1.15 && sunProj.sy > -H * 0.2 && sunProj.sy < H * 0.72) {
        this.drawOpticalSunFlare(sunProj.sx, sunProj.sy, isSunset);
      }
    }

    // 5. FOREGROUND PLAYER CAR (Chase) OR REAL-LIFE COCKPIT POV
    if (params.isPhoto || player.eliminated) return;

    const steerRoll =
      (params.keys.right ? 0.032 : params.keys.left ? -0.032 : 0) +
      clamp(player.latSpeedVisual || 0, -0.045, 0.045);
    const bounce = (player.y || 0) > 0.15 ? 0 : Math.sin(nowSec * 36) * Math.min(2.2, Math.abs(player.speed || 0) * 0.025);

    if (isCockpit) {
      // Subtle curved windshield reflection glare across top of view
      const glassGrad = ctx.createLinearGradient(0, 0, 0, H * 0.34);
      glassGrad.addColorStop(0, isNight ? 'rgba(148, 163, 184, 0.10)' : isSunset ? 'rgba(255, 200, 150, 0.14)' : 'rgba(224, 242, 254, 0.12)');
      glassGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = glassGrad;
      ctx.fillRect(0, 0, W, H * 0.34);

      if (this.cockpitOverlay) {
        const img = this.cockpitOverlay;
        const sc = Math.max(W / img.width, H / img.height) * 1.05;
        const dw = img.width * sc;
        const dh = img.height * sc;
        const steerShift = params.keys.left ? 16 : params.keys.right ? -16 : 0;
        ctx.save();
        ctx.translate(W * 0.5 + steerShift, H * 0.60 + bounce * 0.75);
        ctx.rotate(steerRoll * 0.48);
        ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
        ctx.restore();
      }
    } else {
      const pProj = this.world3d.projectWorldPoint(player.x, 0, player.z);
      const carX = clamp(pProj.sx, W * 0.35, W * 0.65) + (params.keys.left ? -10 : params.keys.right ? 10 : 0);
      const carY = clamp(pProj.sy, H * 0.84, H * 0.925) + bounce;
      const pScale = clamp(pProj.scalePxPerMeter || (H * 0.175), H * 0.12, H * 0.25);
      const isBraking = params.keys.brake || params.keys.drift;
      const pColor = player.colorHex || player.carDef.defaultColor;
      const pClass = getCarClassFromBodyType(player.carDef?.bodyType);

      // Rain water-spray rooster tails kicked up behind rear tires
      if (isRain && speedNorm > 0.18 && (player.y || 0) < 0.35) {
        this.drawRainSpray(carX, carY, pScale, speedNorm);
      }

      // Billowing multi-puff tire smoke behind rear wheels when drifting
      if (player.drifting && (player.y || 0) < 0.35) {
        for (const side of [-1, 1]) {
          for (let puff = 0; puff < 2; puff++) {
            const sx = carX + side * pScale * (0.85 + puff * 0.22) + (Math.random() - 0.5) * 8;
            const sy = carY - pScale * (0.08 + puff * 0.14);
            const r = pScale * (0.48 + puff * 0.26);
            const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
            sg.addColorStop(0, isNight ? 'rgba(180, 195, 215, 0.30)' : 'rgba(236, 240, 246, 0.42)');
            sg.addColorStop(1, 'rgba(226, 232, 240, 0)');
            ctx.fillStyle = sg;
            ctx.beginPath();
            ctx.arc(sx, sy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      this.drawRearCarSprite(
        carX,
        carY,
        pScale * 0.96,
        pColor,
        false,
        isBraking,
        isBoosted,
        '',
        steerRoll,
        bounce,
        player.spoiler || 'street',
        player.wheels || '5spoke',
        isRain || isNight,
        pClass,
        weather,
        player.y || 0,
        undefined,
        isBR ? clamp((player.shield ?? 0) / (player.maxShield || 100), 0, 1) : undefined,
        isBR,
        params.trailColor
      );
    }

    // 6. CINEMATIC OPTICAL LENS VIGNETTE & SUBTLE HIGH-SPEED PERIPHERAL BLUR
    const vigAlpha = 0.28 + speedNorm * 0.18 + (isBoosted ? 0.14 : 0);
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.52, Math.min(W, H) * 0.34, W * 0.5, H * 0.52, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.72, `rgba(6, 10, 18, ${vigAlpha * 0.35})`);
    vig.addColorStop(1, `rgba(4, 7, 14, ${vigAlpha})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Chromatic nitro surge rim glow matching equipped Boost Trail
    if (isBoosted) {
      const nVig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.42, W * 0.5, H * 0.5, Math.max(W, H) * 0.76);
      nVig.addColorStop(0, 'rgba(0, 229, 255, 0)');
      nVig.addColorStop(1, params.trailColor ? `${params.trailColor}26` : 'rgba(0, 185, 255, 0.14)');
      ctx.fillStyle = nVig;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private drawRainSpray(cx: number, baseY: number, scale: number, intensity: number) {
    const ctx = this.ctx;
    ctx.save();
    for (const side of [-1, 1]) {
      const sx = cx + side * scale * 0.88;
      const sy = baseY - scale * 0.14;
      const r = scale * (0.55 + intensity * 0.52);
      const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
      sg.addColorStop(0, `rgba(203, 218, 236, ${0.26 * intensity})`);
      sg.addColorStop(0.55, `rgba(148, 168, 192, ${0.12 * intensity})`);
      sg.addColorStop(1, 'rgba(148, 168, 192, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(sx, sy - r * 0.18, r * 0.75, r * 1.05, side * 0.18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawOpticalSunFlare(sunX: number, sunY: number, isSunset: boolean) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const sunR = Math.max(110, W * (isSunset ? 0.24 : 0.18));

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Core solar bloom
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 3, sunX, sunY, sunR);
    sunGrad.addColorStop(0, isSunset ? 'rgba(255, 245, 224, 0.72)' : 'rgba(255, 252, 242, 0.62)');
    sunGrad.addColorStop(0.18, isSunset ? 'rgba(255, 165, 86, 0.34)' : 'rgba(255, 232, 165, 0.20)');
    sunGrad.addColorStop(0.55, isSunset ? 'rgba(255, 108, 52, 0.08)' : 'rgba(255, 225, 180, 0.04)');
    sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
    ctx.fill();

    // Subtle horizontal anamorphic streak
    const streak = ctx.createLinearGradient(sunX - sunR * 1.4, sunY, sunX + sunR * 1.4, sunY);
    streak.addColorStop(0, 'rgba(255,255,255,0)');
    streak.addColorStop(0.5, isSunset ? 'rgba(255, 196, 130, 0.22)' : 'rgba(255, 246, 225, 0.14)');
    streak.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = streak;
    ctx.fillRect(sunX - sunR * 1.4, sunY - 3, sunR * 2.8, 6);

    // Optical camera lens ghost discs opposite center
    const dx = W * 0.5 - sunX;
    const dy = H * 0.5 - sunY;
    const ghosts = [
      { t: 0.45, r: 22, col: isSunset ? 'rgba(255, 160, 90, 0.08)' : 'rgba(186, 230, 253, 0.07)' },
      { t: 0.92, r: 36, col: isSunset ? 'rgba(255, 120, 140, 0.06)' : 'rgba(254, 240, 138, 0.05)' },
      { t: 1.48, r: 16, col: 'rgba(125, 211, 252, 0.07)' }
    ];
    for (const g of ghosts) {
      const gx = sunX + dx * g.t;
      const gy = sunY + dy * g.t;
      ctx.fillStyle = g.col;
      ctx.beginPath();
      ctx.arc(gx, gy, g.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawRearCarSprite(
    cx: number,
    baseY: number,
    unitScale: number,
    colorHex: string,
    isGhost: boolean,
    braking: boolean,
    nitroActive: boolean,
    label: string,
    rollRad: number,
    bouncePx: number,
    spoilerStyle = 'street',
    _wheelStyle = '5spoke',
    wetAsphalt = false,
    carClass: CarClassKey = 'gt',
    weather = 'sunny',
    altitudeMeters = 0,
    hpRatio?: number,
    shieldRatio?: number,
    combatArmed = false,
    trailColor?: string
  ) {
    const ctx = this.ctx;
    const sprite = this.getCarSprite('chase', colorHex, isGhost, carClass, weather);
    const widthMult = carClass === 'hyper' ? 2.48 : carClass === 'muscle' ? 2.40 : 2.34;
    const carW = clamp(unitScale * widthMult, 10, 580);
    const aspect = sprite ? sprite.height / sprite.width : 0.65;
    const carH = carW * aspect;
    if (carW < 8) return;

    const liftPx = Math.max(0, altitudeMeters) * unitScale * 0.68;
    const shadowScale = clamp(1 - altitudeMeters * 0.08, 0.45, 1);

    ctx.save();
    ctx.translate(cx, baseY + bouncePx);

    // 1. Live mirrored wet-asphalt reflection beneath car in Rain / Night / Studio
    if (!isGhost && wetAsphalt && sprite && carW > 36 && altitudeMeters < 0.4) {
      ctx.save();
      ctx.translate(0, -carH * 0.01);
      ctx.scale(1, -0.34);
      ctx.globalAlpha = weather === 'rain' ? 0.24 : 0.16;
      ctx.drawImage(sprite, -carW * 0.5, -carH, carW, carH);
      ctx.restore();
    }

    // 2. Multi-layered Ambient Occlusion Contact Shadow grounded directly on the asphalt
    if (!isGhost) {
      ctx.save();
      ctx.globalAlpha = shadowScale;
      const outerSh = ctx.createRadialGradient(0, -carH * 0.02, carW * 0.08, 0, -carH * 0.02, carW * 0.62 * shadowScale);
      outerSh.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
      outerSh.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
      outerSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = outerSh;
      ctx.beginPath();
      ctx.ellipse(0, -carH * 0.02, carW * 0.58 * shadowScale, carH * 0.16 * shadowScale, 0, 0, Math.PI * 2);
      ctx.fill();

      if (altitudeMeters < 0.4) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.beginPath();
        ctx.ellipse(-carW * 0.36, -carH * 0.01, carW * 0.14, carH * 0.045, 0, 0, Math.PI * 2);
        ctx.ellipse(carW * 0.36, -carH * 0.01, carW * 0.14, carH * 0.045, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if ((braking || wetAsphalt) && altitudeMeters < 0.6) {
        const refAlpha = braking ? (wetAsphalt ? 0.46 : 0.22) : 0.16;
        const refGrad = ctx.createRadialGradient(0, carH * 0.06, 2, 0, carH * 0.06, carW * 0.48);
        refGrad.addColorStop(0, `rgba(255, 38, 48, ${refAlpha})`);
        refGrad.addColorStop(0.55, `rgba(220, 28, 38, ${refAlpha * 0.45})`);
        refGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = refGrad;
        ctx.beginPath();
        ctx.ellipse(0, carH * 0.06, carW * 0.46, carH * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Apply vertical jump lift & roll to car body
    if (liftPx > 0.2) ctx.translate(0, -liftPx);
    if (rollRad) ctx.rotate(rollRad);

    // 3. Draw Photorealistic Multi-Class Rear Car Body
    if (sprite) {
      ctx.drawImage(sprite, -carW * 0.5, -carH, carW, carH);
    } else {
      ctx.fillStyle = isGhost ? 'rgba(6, 182, 212, 0.5)' : colorHex;
      ctx.fillRect(-carW * 0.45, -carH * 0.85, carW * 0.9, carH * 0.8);
    }

    // 3b. Subtle Slurp / Shield Energy Rim Aura in Battle Royale when shield > 0
    if (!isGhost && shieldRatio && shieldRatio > 0.05 && carW > 24) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const shG = ctx.createRadialGradient(0, -carH * 0.45, carW * 0.18, 0, -carH * 0.45, carW * 0.58);
      shG.addColorStop(0, 'rgba(56, 189, 248, 0)');
      shG.addColorStop(0.75, `rgba(56, 189, 248, ${0.12 * shieldRatio})`);
      shG.addColorStop(1, 'rgba(14, 165, 233, 0)');
      ctx.fillStyle = shG;
      ctx.beginPath();
      ctx.ellipse(0, -carH * 0.46, carW * 0.56, carH * 0.52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 3c. Tactical Roof-Mounted Combat Turret in Battle Royale
    if (!isGhost && combatArmed && carW > 32) {
      const ty = -carH * 0.92;
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = Math.max(1, carW * 0.008);
      ctx.beginPath();
      ctx.roundRect(-carW * 0.11, ty - carH * 0.08, carW * 0.22, carH * 0.10, 3);
      ctx.fill();
      ctx.stroke();
      // Twin dark gun barrels
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-carW * 0.045, ty - carH * 0.18, carW * 0.025, carH * 0.12);
      ctx.fillRect(carW * 0.02, ty - carH * 0.18, carW * 0.025, carH * 0.12);
    }

    // 4. Sculpted GT Carbon Fiber Wing upgrade
    if (!isGhost && carW > 46 && spoilerStyle === 'gt' && carClass !== 'hyper') {
      const wingY = carClass === 'muscle' ? -carH * 0.80 : -carH * 0.94;
      const strutH = carH * 0.13;
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-carW * 0.20, wingY, carW * 0.024, strutH);
      ctx.fillRect(carW * 0.176, wingY, carW * 0.024, strutH);
      const wg = ctx.createLinearGradient(0, wingY - carH * 0.04, 0, wingY + carH * 0.03);
      wg.addColorStop(0, '#475569');
      wg.addColorStop(0.35, '#181c24');
      wg.addColorStop(1, '#090b10');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.roundRect(-carW * 0.43, wingY - carH * 0.038, carW * 0.86, Math.max(3, carH * 0.052), 2);
      ctx.fill();
      ctx.fillStyle = '#111827';
      ctx.fillRect(-carW * 0.445, wingY - carH * 0.068, carW * 0.024, carH * 0.095);
      ctx.fillRect(carW * 0.421, wingY - carH * 0.068, carW * 0.024, carH * 0.095);
    }

    // 5. Realistic LED Taillight / Brake Light Bloom
    if ((braking || weather === 'night') && !isGhost) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const intensity = braking ? 1.0 : 0.42;
      const ly = carClass === 'muscle' ? -carH * 0.61 : carClass === 'hyper' ? -carH * 0.59 : -carH * 0.53;
      const lxOff = carClass === 'muscle' ? 0.32 : carClass === 'hyper' ? 0.34 : 0.31;

      for (const side of [-1, 1]) {
        const lx = side * carW * lxOff;
        const r = carW * (braking ? 0.17 : 0.11);
        const tg = ctx.createRadialGradient(lx, ly, 1, lx, ly, r);
        tg.addColorStop(0, `rgba(255, 110, 100, ${0.95 * intensity})`);
        tg.addColorStop(0.35, `rgba(255, 36, 48, ${0.52 * intensity})`);
        tg.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(lx, ly, r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (carClass === 'muscle' || carClass === 'hyper') {
        const barG = ctx.createLinearGradient(-carW * 0.40, ly, carW * 0.40, ly);
        barG.addColorStop(0, 'rgba(255, 30, 40, 0)');
        barG.addColorStop(0.2, `rgba(255, 50, 60, ${0.58 * intensity})`);
        barG.addColorStop(0.5, `rgba(255, 95, 85, ${0.72 * intensity})`);
        barG.addColorStop(0.8, `rgba(255, 50, 60, ${0.58 * intensity})`);
        barG.addColorStop(1, 'rgba(255, 30, 40, 0)');
        ctx.fillStyle = barG;
        ctx.fillRect(-carW * 0.40, ly - Math.max(2, carH * 0.025), carW * 0.80, Math.max(4, carH * 0.05));
      }
      ctx.restore();
    }

    // 6. Multi-Layered Exhaust / Boost Trail Flames (supports Locker Boost Trail color!)
    if ((nitroActive || altitudeMeters > 0.25) && !isGhost) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const tips =
        carClass === 'hyper'
          ? [-0.07, -0.022, 0.022, 0.07]
          : carClass === 'muscle'
            ? [-0.27, -0.20, 0.20, 0.27]
            : [-0.29, -0.22, 0.22, 0.29];
      const ey = carClass === 'hyper' ? -carH * 0.17 : carClass === 'muscle' ? -carH * 0.15 : -carH * 0.17;
      const midCol = trailColor || '#38bdf8';
      for (const tx of tips) {
        const ex = tx * carW;
        const r = carW * (0.052 + Math.random() * 0.036);
        const fg = ctx.createRadialGradient(ex, ey, 1, ex, ey, r * 1.45);
        fg.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        fg.addColorStop(0.38, midCol);
        fg.addColorStop(1, 'rgba(37, 99, 235, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(ex, ey, r * 0.95, r * 1.4, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      const bounceG = ctx.createRadialGradient(0, carH * 0.04, 2, 0, carH * 0.04, carW * 0.44);
      bounceG.addColorStop(0, trailColor ? `${trailColor}66` : 'rgba(56, 189, 248, 0.36)');
      bounceG.addColorStop(1, 'rgba(37, 99, 235, 0)');
      ctx.fillStyle = bounceG;
      ctx.beginPath();
      ctx.ellipse(0, carH * 0.04, carW * 0.40, carH * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 7. Enemy Name Tag + Fortnite Shield (Blue) & Health (Green) Bars
    if ((label || hpRatio !== undefined) && carW > 20) {
      const barW = clamp(carW * 0.65, 58, 96);
      const topY = -carH - (combatArmed ? 34 : 26);
      if (label) {
        ctx.fillStyle = 'rgba(8, 12, 22, 0.82)';
        ctx.fillRect(-barW * 0.5, topY, barW, 17);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
        ctx.strokeRect(-barW * 0.5, topY, barW, 17);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label.slice(0, 14), 0, topY + 8.5);
      }
      if (hpRatio !== undefined) {
        const barY = topY + 19;
        // Shield bar (blue)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fillRect(-barW * 0.5, barY, barW, 4);
        if (shieldRatio && shieldRatio > 0) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(-barW * 0.5, barY, barW * shieldRatio, 4);
        }
        // Health bar (green)
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fillRect(-barW * 0.5, barY + 5, barW, 5);
        ctx.fillStyle = hpRatio > 0.35 ? '#22c55e' : '#ef4444';
        ctx.fillRect(-barW * 0.5, barY + 5, barW * hpRatio, 5);
      }
    }

    ctx.restore();
  }

  private renderAerialDrone3D(
    params: {
      track: TrackWorldData;
      player: any;
      cars: any[];
      remotes: Map<string, any>;
      ghostCar: { x: number; z: number; h: number; color: string } | null;
      smokeData: any[];
      isPhoto: boolean;
      orbitDist: number;
      keys: { brake: boolean; drift: boolean };
      fortnite?: FortniteMatchState | null;
      trailColor?: string;
    },
    nowSec: number
  ) {
    const { track, player, cars, remotes, ghostCar, smokeData } = params;
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const isNight = track.weather === 'night';

    const bgKey =
      track.def.theme === 'desert' ? 'bg_desert'
        : track.def.theme === 'mountain' ? 'bg_mountain'
          : track.def.theme === 'coastal' ? 'bg_coastal' : 'bg_city';
    const bgImg = this.rawImages[bgKey] || null;

    // Position real 3D camera high above & slightly behind player for true cinematic helicopter/drone perspective
    const altitude = params.isPhoto
      ? clamp(params.orbitDist * 5.2, 26, 84)
      : clamp(42 + Math.abs(player.speed || 0) * 0.22, 42, 62);
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    const camX = player.x - fx * 18;
    const camZ = player.z - fz * 18;
    const lookX = player.x + fx * 12;
    const lookZ = player.z + fz * 12;

    if (this.world3d.available) {
      this.world3d.ensureTrackBuilt(track, bgImg);
      this.world3d.renderWorld(
        track,
        { camX, camY: altitude, camZ, lookX, lookY: 0, lookZ, fovDeg: 50, rollRad: 0 },
        player.x,
        player.z,
        player.heading,
        nowSec,
        params.fortnite
      );
      ctx.drawImage(this.world3d.renderer.domElement, 0, 0, W, H);
    }

    // Tire smoke in 3D drone space
    for (let i = 0; i < smokeData.length; i++) {
      const sm = smokeData[i];
      if (!sm.active) continue;
      const proj = this.world3d.projectWorldPoint(sm.x, sm.y, sm.z);
      if (!proj.visible) continue;
      const t = sm.life / sm.maxLife;
      const r = Math.max(2, sm.scale * proj.scalePxPerMeter * (0.9 + t * 1.4));
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - t) * 0.34})`;
      ctx.beginPath();
      ctx.arc(proj.sx, proj.sy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawTopCar = (
      x: number,
      z: number,
      heading: number,
      color: string,
      isGhost: boolean,
      braking: boolean,
      nitro: boolean,
      tag: string
    ) => {
      const proj = this.world3d.projectWorldPoint(x, 0.25, z);
      if (!proj.visible || proj.sx < -100 || proj.sx > W + 100 || proj.sy < -100 || proj.sy > H + 100) return;
      const sp = this.getCarSprite('top', color, isGhost, 'gt', track.weather);
      const pxPerM = proj.scalePxPerMeter;
      const wPx = clamp(2.55 * pxPerM, 10, 96);
      const hPx = clamp(4.9 * pxPerM, 18, 185);
      const relHeading = -(heading - player.heading);

      ctx.save();
      ctx.translate(proj.sx, proj.sy);
      ctx.rotate(relHeading);

      if (isNight && !isGhost) {
        const bg = ctx.createLinearGradient(0, -hPx * 0.4, 0, -hPx * 3.8);
        bg.addColorStop(0, 'rgba(255, 244, 214, 0.38)');
        bg.addColorStop(1, 'rgba(255, 244, 214, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(-wPx * 0.32, -hPx * 0.42);
        ctx.lineTo(-wPx * 2.1, -hPx * 3.8);
        ctx.lineTo(wPx * 2.1, -hPx * 3.8);
        ctx.lineTo(wPx * 0.32, -hPx * 0.42);
        ctx.closePath();
        ctx.fill();
      }

      if (!isGhost) {
        ctx.fillStyle = 'rgba(0,0,0,0.52)';
        ctx.beginPath();
        ctx.ellipse(wPx * 0.14, hPx * 0.08, wPx * 0.56, hPx * 0.53, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (sp) {
        ctx.drawImage(sp, -wPx * 0.5, -hPx * 0.5, wPx, hPx);
      } else {
        ctx.fillStyle = isGhost ? 'rgba(6, 182, 212, 0.5)' : color;
        ctx.fillRect(-wPx * 0.42, -hPx * 0.44, wPx * 0.84, hPx * 0.88);
      }

      if (braking && !isGhost) {
        ctx.fillStyle = 'rgba(255, 50, 50, 0.95)';
        ctx.fillRect(-wPx * 0.36, hPx * 0.42, wPx * 0.22, hPx * 0.08);
        ctx.fillRect(wPx * 0.14, hPx * 0.42, wPx * 0.22, hPx * 0.08);
      }
      if (nitro && !isGhost) {
        ctx.fillStyle = params.trailColor || 'rgba(56, 189, 248, 0.95)';
        ctx.beginPath();
        ctx.arc(-wPx * 0.18, hPx * 0.54, wPx * 0.14, 0, Math.PI * 2);
        ctx.arc(wPx * 0.18, hPx * 0.54, wPx * 0.14, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (tag) {
        ctx.save();
        ctx.fillStyle = 'rgba(8,9,12,0.8)';
        ctx.fillRect(proj.sx - 40, proj.sy - hPx * 0.65 - 18, 80, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag.slice(0, 12), proj.sx, proj.sy - hPx * 0.65 - 9);
        ctx.restore();
      }
    };

    if (ghostCar) drawTopCar(ghostCar.x, ghostCar.z, ghostCar.h, '#06b6d4', true, false, false, '');
    cars.forEach((c) => {
      if (c !== player && !c.eliminated) {
        drawTopCar(
          c.x,
          c.z,
          c.heading,
          c.colorHex || c.carDef.defaultColor,
          false,
          !!c.braking,
          !!(c.nitroActive || (c.boostPadTimer || 0) > 0),
          params.fortnite?.enabled ? c.name : ''
        );
      }
    });
    remotes.forEach((r) => {
      drawTopCar(r.x, r.z, r.heading, r.colorHex || r.carDef.defaultColor, false, !!r.braking, !!r.nitroActive, r.name);
    });
    if (!player.eliminated) {
      drawTopCar(
        player.x,
        player.z,
        player.heading,
        player.colorHex || player.carDef.defaultColor,
        false,
        params.keys.brake || params.keys.drift,
        Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0),
        ''
      );
    }
  }

  private drawFortnitePostOverlay(fortnite: FortniteMatchState, nowSec: number) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    // 1. Photorealistic Purple Storm Screen-Edge Vignette & Lightning Static
    if (fortnite.enabled && fortnite.storm.playerInStorm) {
      const pulse = 0.24 + Math.sin(nowSec * 5.2) * 0.06 + fortnite.storm.lightningFlash * 0.16;
      const sg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.25, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
      sg.addColorStop(0, 'rgba(109, 40, 217, 0.05)');
      sg.addColorStop(0.65, `rgba(124, 58, 237, ${pulse * 0.7})`);
      sg.addColorStop(1, `rgba(76, 29, 149, ${Math.min(0.85, pulse * 1.65)})`);
      ctx.fillStyle = sg;
      ctx.fillRect(0, 0, W, H);
    }

    // 2. Shield / Heal / Damage Screen-Edge Pulses
    if (fortnite.damageFlash > 0.02) {
      const dg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.35, W * 0.5, H * 0.5, Math.max(W, H) * 0.74);
      dg.addColorStop(0, 'rgba(239, 68, 68, 0)');
      dg.addColorStop(1, `rgba(239, 68, 68, ${fortnite.damageFlash * 0.42})`);
      ctx.fillStyle = dg;
      ctx.fillRect(0, 0, W, H);
    }
    if (fortnite.shieldFlash > 0.02) {
      const shg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.38, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      shg.addColorStop(0, 'rgba(56, 189, 248, 0)');
      shg.addColorStop(1, `rgba(56, 189, 248, ${fortnite.shieldFlash * 0.36})`);
      ctx.fillStyle = shg;
      ctx.fillRect(0, 0, W, H);
    }
    if (fortnite.healFlash > 0.02) {
      const hg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.38, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      hg.addColorStop(0, 'rgba(34, 197, 94, 0)');
      hg.addColorStop(1, `rgba(34, 197, 94, ${fortnite.healFlash * 0.34})`);
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, W, H);
    }

    // 3. Floating 3D-Projected Fortnite Damage Numbers
    if (fortnite.damageTexts.length > 0 && this.world3d.available) {
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const dtItem of fortnite.damageTexts) {
        const proj = this.world3d.projectWorldPoint(dtItem.x, dtItem.y, dtItem.z);
        if (!proj.visible) continue;
        const alpha = clamp(1 - dtItem.age / dtItem.maxAge, 0, 1);
        ctx.globalAlpha = alpha;
        ctx.font = dtItem.big ? '900 26px "Barlow Condensed", sans-serif' : '800 20px "Barlow Condensed", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
        ctx.strokeText(dtItem.text, proj.sx, proj.sy);
        ctx.fillStyle = dtItem.color;
        ctx.fillText(dtItem.text, proj.sx, proj.sy);
      }
      ctx.restore();
    }

    // 4. Tactical Center Crosshair & Hitmarker in Battle Royale
    if (fortnite.enabled && !fortnite.victoryRoyale && !fortnite.eliminated) {
      const cx = W * 0.5;
      const cy = H * 0.45;
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.72)';
      ctx.lineWidth = 2;
      const gap = 7;
      const arm = 10;
      ctx.beginPath();
      ctx.moveTo(cx - gap - arm, cy); ctx.lineTo(cx - gap, cy);
      ctx.moveTo(cx + gap, cy); ctx.lineTo(cx + gap + arm, cy);
      ctx.moveTo(cx, cy - gap - arm); ctx.lineTo(cx, cy - gap);
      ctx.moveTo(cx, cy + gap); ctx.lineTo(cx, cy + gap + arm);
      ctx.stroke();

      ctx.fillStyle = '#fde047';
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fill();

      // Dynamic Hitmarker X
      if (fortnite.hitmarkerTimer > 0) {
        const hm = 14;
        ctx.strokeStyle = fortnite.hitmarkerColor || '#fde047';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(cx - hm, cy - hm); ctx.lineTo(cx - 5, cy - 5);
        ctx.moveTo(cx + hm, cy - hm); ctx.lineTo(cx + 5, cy - 5);
        ctx.moveTo(cx - hm, cy + hm); ctx.lineTo(cx - 5, cy + 5);
        ctx.moveTo(cx + hm, cy + hm); ctx.lineTo(cx + 5, cy + 5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Emote Celebration / Victory Royale Golden Fireworks
    if (fortnite.emoteTimer > 0 || fortnite.victoryRoyale) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const count = fortnite.victoryRoyale ? 18 : 10;
      for (let i = 0; i < count; i++) {
        const ang = (i / count) * Math.PI * 2 + nowSec * 1.4;
        const dist = (fortnite.victoryRoyale ? 170 : 110) + Math.sin(nowSec * 5 + i) * 35;
        const fx = W * 0.5 + Math.cos(ang) * dist;
        const fy = H * 0.34 + Math.sin(ang) * dist * 0.52;
        const r = 10 + (i % 3) * 6;
        const fg = ctx.createRadialGradient(fx, fy, 1, fx, fy, r);
        fg.addColorStop(0, '#fef08a');
        fg.addColorStop(0.5, i % 2 === 0 ? 'rgba(56, 189, 248, 0.7)' : 'rgba(250, 204, 21, 0.7)');
        fg.addColorStop(1, 'rgba(250, 204, 21, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(fx, fy, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (fortnite.emoteTimer > 0 && fortnite.emoteLabel) {
        ctx.save();
        ctx.font = '900 28px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.lineWidth = 4;
        ctx.strokeText(fortnite.emoteLabel, W * 0.5, H * 0.24);
        ctx.fillText(fortnite.emoteLabel, W * 0.5, H * 0.24);
        ctx.restore();
      }
    }
  }
}

