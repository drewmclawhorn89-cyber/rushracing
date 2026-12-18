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
  bg_city: '/src/assets/images/bg_city_streets_1795015212726.jpg',
  bg_desert: '/src/assets/images/bg_desert_highway_1795015213465.jpg',
  bg_mountain: '/src/assets/images/bg_mountain_pass_1795015213670.jpg',
  bg_coastal: '/src/assets/images/bg_coastal_raceway_1795015213884.jpg',
  studio_gt: '/src/assets/images/car_studio_gt_1795015214339.jpg',
  studio_muscle: '/src/assets/images/car_studio_muscle_1795015216206.jpg',
  studio_hyper: '/src/assets/images/car_studio_hyper_1795015214608.jpg',
  chase_raw: '/src/assets/images/car_chase_rear_1795015216397.jpg',
  top_raw: '/src/assets/images/car_topdown_real_1795015215132.jpg',
  cockpit_raw: '/src/assets/images/cockpit_interior_1795015216001.jpg'
} as const;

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

function extractChaseCarCanvas(img: HTMLImageElement): HTMLCanvasElement {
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
    // Studio wall & floor are neutral dark-to-mid slate; pearl car body is bright (maxc >= 90),
    // red taillights have high R-B chroma, and tires inside tire box are ultra-dark (maxc < 22)
    if (maxc >= 82 || maxc - minc > 20) return false;
    // Preserve deep black tires & diffuser inside car footprint once below top fender line
    if (y >= h * 0.56 && x >= w * 0.197 && x <= w * 0.803 && maxc < 26) return false;
    const nDist = Math.abs(r - refR) + Math.abs(g - refG) + Math.abs(b - refB);
    return nDist < 36;
  };

  const seedPixel = (x: number, y: number) => {
    if (x < 0 || x >= w || y < 0 || y >= h) return;
    const p = y * w + x;
    if (visited[p]) return;
    const idx = p * 4;
    const maxc = Math.max(d[idx], d[idx + 1], d[idx + 2]);
    if (maxc < 85) {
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
  const leftTireX = Math.floor(w * 0.196);
  const rightTireX = Math.floor(w * 0.804);
  const bottomCutY = Math.floor(h * 0.766);
  const diffX1 = Math.floor(w * 0.305);
  const diffX2 = Math.floor(w * 0.695);

  for (let y = Math.floor(h * 0.60); y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (d[idx + 3] === 0) continue;
      if (y > bottomCutY || x < leftTireX || x > rightTireX) {
        d[idx + 3] = 0;
      } else if (y > Math.floor(h * 0.715) && x >= diffX1 && x <= diffX2) {
        const lum = (d[idx] + d[idx + 1] + d[idx + 2]) / 3;
        if (lum > 24) d[idx + 3] = 0;
      } else if (y > Math.floor(h * 0.742)) {
        const t = (y - h * 0.742) / (bottomCutY - h * 0.742);
        d[idx + 3] = Math.round(d[idx + 3] * clamp(1 - t * 0.85, 0, 1));
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);
  // Tight crop around car silhouette
  const cropX = Math.floor(w * 0.185);
  const cropY = Math.floor(h * 0.22);
  const cropW = Math.floor(w * 0.63);
  const cropH = Math.floor(h * 0.55);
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
      // Top-down car studio background is neutral medium-dark gray (38..78), while car is silver (>95) or black shadow/trim (<30)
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
    d[idx + 3] = lum > 224 ? 0 : Math.round(((224 - lum) / 34) * 185);
    pushIfWhite(x + 1, y);
    pushIfWhite(x - 1, y);
    pushIfWhite(x, y + 1);
    pushIfWhite(x, y - 1);
  }

  ctx.putImageData(imgData, 0, 0);
  return c;
}

function buildTintedSprite(base: HTMLCanvasElement, hexColor: string, isGhost = false): HTMLCanvasElement {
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
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    const r = d[i], g = d[i + 1], b = d[i + 2];
    const maxc = Math.max(r, g, b);
    const minc = Math.min(r, g, b);
    const sat = maxc > 0 ? (maxc - minc) / maxc : 0;
    // Tint silver-white metallic paint panels while keeping red taillights, dark tires, and glass untouched
    if (maxc > 76 && sat < 0.24) {
      const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
      const shade = Math.pow(lum, 0.92);
      const spec = lum > 0.88 ? (lum - 0.88) * 140 : 0;
      const mix = clamp((maxc - 76) / 65, 0, 1);
      const nr = clamp(tr * shade * 1.12 + spec, 0, 255);
      const ng = clamp(tg * shade * 1.12 + spec, 0, 255);
      const nb = clamp(tb * shade * 1.12 + spec, 0, 255);
      d[i] = Math.round(lerp(r, nr, mix));
      d[i + 1] = Math.round(lerp(g, ng, mix));
      d[i + 2] = Math.round(lerp(b, nb, mix));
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
  // Elliptical mask localized tightly over the car body in each studio shot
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

      // Only recolor neutral silver/white bodywork, leaving studio floor/walls/glass/lights untouched
      if (maxc > 78 && sat < 0.20) {
        const mask = clamp((1.0 - dist2) * 3.5, 0, 1);
        const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
        const shade = Math.pow(lum, 0.90);
        const spec = lum > 0.86 ? (lum - 0.86) * 165 : 0;
        const mix = clamp((maxc - 78) / 58, 0, 1) * mask;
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

interface CamPt3 {
  x: number;
  z: number;
}

// Clip a 3D XZ ground quad against near plane z >= zNear using Sutherland-Hodgman
function clipPolygonNearZ(poly: CamPt3[], zNear: number): CamPt3[] {
  const out: CamPt3[] = [];
  const len = poly.length;
  for (let i = 0; i < len; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % len];
    const aIn = a.z >= zNear;
    const bIn = b.z >= zNear;
    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = (zNear - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, z: zNear });
    } else if (!aIn && bIn) {
      const t = (zNear - a.z) / (b.z - a.z);
      out.push({ x: a.x + (b.x - a.x) * t, z: zNear });
      out.push(b);
    }
  }
  return out;
}

export class RealLifeRenderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width = window.innerWidth;
  height = window.innerHeight;
  dpr = 1;

  rawImages: Record<string, HTMLImageElement> = {};
  chaseBase: HTMLCanvasElement | null = null;
  topBase: HTMLCanvasElement | null = null;
  cockpitOverlay: HTMLCanvasElement | null = null;
  spriteCache = new Map<string, HTMLCanvasElement>();
  studioCache = new Map<string, HTMLCanvasElement>();

  rainDrops: Array<{ x: number; y: number; len: number; spd: number }> = [];
  windshieldDrops: Array<{ x: number; y: number; r: number; vy: number }> = [];
  smoothCamYaw: number | null = null;

  constructor(container: HTMLElement) {
    this.canvas = document.createElement('canvas');
    this.canvas.style.display = 'block';
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    container.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.resize();
    this.initRain();
    this.preloadAssets();
  }

  initRain() {
    this.rainDrops = Array.from({ length: 180 }, () => ({
      x: Math.random(),
      y: Math.random(),
      len: 14 + Math.random() * 22,
      spd: 1.4 + Math.random() * 0.9
    }));
    this.windshieldDrops = Array.from({ length: 45 }, () => ({
      x: 0.1 + Math.random() * 0.8,
      y: Math.random() * 0.55,
      r: 1.5 + Math.random() * 2.8,
      vy: 0.08 + Math.random() * 0.14
    }));
  }

  preloadAssets() {
    (Object.entries(IMAGE_URLS) as Array<[string, string]>).forEach(([key, url]) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.rawImages[key] = img;
        if (key === 'chase_raw') {
          this.chaseBase = extractChaseCarCanvas(img);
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
  }

  getCarSprite(kind: 'chase' | 'top', colorHex: string, isGhost = false): HTMLCanvasElement | null {
    const base = kind === 'chase' ? this.chaseBase : this.topBase;
    if (!base) return null;
    const key = `${kind}:${isGhost ? 'ghost' : colorHex}`;
    let cached = this.spriteCache.get(key);
    if (!cached) {
      cached = buildTintedSprite(base, colorHex, isGhost);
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
      d.x -= d.spd * 0.12 * dt;
      if (d.y > 1.05) {
        d.y = -0.05;
        d.x = Math.random();
      }
      if (d.x < -0.05) d.x += 1.1;
    }
    for (let i = 0; i < this.windshieldDrops.length; i++) {
      const w = this.windshieldDrops[i];
      w.y += w.vy * dt;
      if (w.y > 0.62) {
        w.y = 0.02 + Math.random() * 0.1;
        w.x = 0.12 + Math.random() * 0.76;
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

    const studioKey =
      carDef.bodyType === 'muscle' || carDef.bodyType === 'viper'
        ? 'studio_muscle'
        : carDef.bodyType === 'super' || carDef.bodyType === 'hyper'
          ? 'studio_hyper'
          : 'studio_gt';

    const color = (custom && custom.color) || carDef.defaultColor;
    const spoiler = (custom && custom.spoiler) || 'street';
    const wheels = (custom && custom.wheels) || '5spoke';
    const studioImg = this.getStudioShowcaseImage(studioKey, color);

    // Angle-driven view selection in Garage: default Front 3/4 studio, drag left/right past 0.85 rad to inspect Rear Widebody + Spoiler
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

    // Rear Garage Angle Showcase (displays painted Rear Widebody + live Spoiler & Wheel accents)
    if (rearBlend > 0.01) {
      ctx.save();
      ctx.globalAlpha = rearBlend;
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0c0f16');
      bg.addColorStop(0.56, '#141923');
      bg.addColorStop(0.58, '#1b1f29');
      bg.addColorStop(1, '#090b10');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Overhead studio light reflection strip
      const lg = ctx.createLinearGradient(0, H * 0.08, 0, H * 0.16);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(248,250,252,0.72)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(W * 0.26, H * 0.09, W * 0.48, H * 0.045);

      const scaleZoom = clamp(1.35 - (orbitDist - 4.2) * 0.06, 0.75, 1.45);
      const unitScale = H * 0.17 * scaleZoom;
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
        wheels
      );
      ctx.restore();
    }

    // Subtle Forza Autoshow turntable ring on studio floor
    if (!isMenu && rearBlend < 0.99) {
      ctx.save();
      ctx.globalAlpha = 1 - rearBlend;
      const ringGrad = ctx.createRadialGradient(W * 0.5, H * 0.73, W * 0.08, W * 0.5, H * 0.73, W * 0.34);
      ringGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
      ringGrad.addColorStop(0.82, 'rgba(255, 42, 85, 0.14)');
      ringGrad.addColorStop(0.92, 'rgba(255, 255, 255, 0.18)');
      ringGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = ringGrad;
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.74, W * 0.33, H * 0.085, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Garage active customization caption (clean unboxed Forza Autoshow typography)
    if (!isMenu) {
      const wheelLabel = wheels === '5spoke' ? '5-SPOKE SPORT' : wheels === 'mesh' ? 'MULTI-SPOKE MESH' : wheels === 'deep' ? 'DEEP DISH DRIFT' : 'CARBON AERO';
      const wingLabel = spoiler === 'none' ? 'STOCK LIP' : spoiler === 'street' ? 'STREET WING' : spoiler === 'gt' ? 'GT CARBON WING' : 'DUCKTAIL';
      const angleLabel = rearBlend > 0.5 ? 'REAR WIDEBODY' : 'AUTOSHOW 3/4';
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

    // Weather mood grading + dramatic studio vignette
    if (weather === 'sunset') {
      const sGrad = ctx.createLinearGradient(0, 0, W, H);
      sGrad.addColorStop(0, 'rgba(255, 92, 53, 0.18)');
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
    vig.addColorStop(0, isMenu ? 'rgba(8, 9, 12, 0.88)' : 'rgba(8, 9, 12, 0.56)');
    vig.addColorStop(0.45, 'rgba(8, 9, 12, 0.06)');
    vig.addColorStop(1, 'rgba(8, 9, 12, 0.56)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
  }

  drawScreenRain(alpha = 0.45) {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    ctx.save();
    ctx.strokeStyle = `rgba(203, 213, 225, ${alpha})`;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < this.rainDrops.length; i++) {
      const r = this.rainDrops[i];
      const x = r.x * W;
      const y = r.y * H;
      ctx.moveTo(x, y);
      ctx.lineTo(x - r.len * 0.14, y + r.len);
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
    cameraMode: number; // 0 = Real Chase, 1 = Real Cockpit POV, 2 = Aerial Drone 2D
    isPhoto: boolean;
    photoFov: number;
    photoTilt: number;
    orbitYaw: number;
    orbitPitch?: number;
    orbitDist: number;
    keys: { brake: boolean; drift: boolean; left: boolean; right: boolean };
  }) {
    const { track, player } = params;
    if (!track || !player) return;

    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    ctx.save();
    ctx.fillStyle = '#090b10';
    ctx.fillRect(0, 0, W, H);

    // Optional Photo Mode roll transform
    if (params.isPhoto && params.photoTilt !== 0) {
      ctx.translate(W * 0.5, H * 0.5);
      ctx.rotate((params.photoTilt * Math.PI) / 180);
      ctx.translate(-W * 0.5, -H * 0.5);
    }

    if (params.cameraMode === 2) {
      this.renderTopDownDrone(params);
    } else {
      this.renderRealRoadPerspective(params);
    }

    if (track.isRain) {
      this.drawScreenRain(params.cameraMode === 1 ? 0.25 : 0.45);
      if (params.cameraMode === 1) {
        ctx.save();
        ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
        for (let i = 0; i < this.windshieldDrops.length; i++) {
          const d = this.windshieldDrops[i];
          ctx.beginPath();
          ctx.ellipse(d.x * W, d.y * H, d.r, d.r * 1.45, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private renderRealRoadPerspective(params: {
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
  }) {
    const { track, player, cars, remotes, ghostCar, smokeData, cameraMode } = params;
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const weather = track.weather;
    const isNight = weather === 'night';
    const isRain = weather === 'rain';
    const isSunset = weather === 'sunset';
    const isCockpit = cameraMode === 1 && !params.isPhoto;

    // 1. TRUE 3D CAMERA POSE (Chase / Cockpit / Photo Orbit)
    const currentYaw = this.smoothCamYaw ?? player.heading;
    const nextYaw = dampAngle(currentYaw, player.heading, 16, 1 / 60);
    this.smoothCamYaw = nextYaw;

    let camX: number;
    let camZ: number;
    let camHeight: number;
    let camYaw: number;
    let horizonY: number;
    let fovScale: number;
    let focalY: number;

    const photoZoom = params.isPhoto ? clamp(52 / Math.max(25, params.photoFov), 0.58, 2.05) : 1.0;

    if (params.isPhoto) {
      const pitch = clamp(params.orbitPitch ?? 0.25, 0.06, 0.95);
      const dist = clamp(params.orbitDist, 4.2, 14);
      camYaw = params.orbitYaw;
      const horiz = Math.cos(pitch) * dist;
      camHeight = 0.85 + Math.sin(pitch) * dist;
      camX = player.x - Math.sin(camYaw) * horiz;
      camZ = player.z - Math.cos(camYaw) * horiz;
      horizonY = H * (0.43 + (pitch - 0.25) * 0.24);
      fovScale = W * 0.80 * photoZoom;
      focalY = H * 1.18 * photoZoom;
    } else if (isCockpit) {
      camYaw = player.heading;
      camX = player.x + Math.sin(camYaw) * 0.35;
      camZ = player.z + Math.cos(camYaw) * 0.35;
      camHeight = 1.38;
      horizonY = H * 0.41;
      const isBoosted = Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0);
      const nitroKick = isBoosted ? 1.07 : 1.0;
      fovScale = W * 0.88 * nitroKick;
      focalY = H * 1.24 * nitroKick;
    } else {
      const driftOffset = clamp((player.latSpeedVisual || 0) * 1.4, -0.07, 0.07);
      camYaw = nextYaw + driftOffset;
      const isBoosted = Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0);
      const camDist = isBoosted ? 6.9 : 6.35;
      camX = player.x - Math.sin(camYaw) * camDist;
      camZ = player.z - Math.cos(camYaw) * camDist;
      camHeight = 2.62;
      horizonY = H * 0.42;
      const nitroKick = isBoosted ? 1.08 : 1.0;
      fovScale = W * 0.80 * nitroKick;
      focalY = H * 1.18 * nitroKick;
    }

    const camFwdX = Math.sin(camYaw);
    const camFwdZ = Math.cos(camYaw);
    const camRightX = -Math.cos(camYaw);
    const camRightZ = Math.sin(camYaw);

    const toCam = (wx: number, wz: number): CamPt3 => {
      const dx = wx - camX;
      const dz = wz - camZ;
      return {
        x: dx * camRightX + dz * camRightZ,
        z: dx * camFwdX + dz * camFwdZ
      };
    };

    const projectPt = (cx: number, cy: number, cz: number) => ({
      sx: W * 0.5 + (cx / cz) * fovScale,
      sy: horizonY + ((camHeight - cy) / cz) * focalY
    });

    // 2. REAL-LIFE PHOTOGRAPHIC HORIZON BACKDROP (Seam-free 360° pan)
    const bgKey =
      track.def.theme === 'desert' ? 'bg_desert'
        : track.def.theme === 'mountain' ? 'bg_mountain'
          : track.def.theme === 'coastal' ? 'bg_coastal' : 'bg_city';
    const bgImg = this.rawImages[bgKey];

    const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY + 12);
    if (isNight) {
      skyGrad.addColorStop(0, '#020617');
      skyGrad.addColorStop(1, '#0f172a');
    } else if (isRain) {
      skyGrad.addColorStop(0, '#1e293b');
      skyGrad.addColorStop(1, '#475569');
    } else if (isSunset) {
      skyGrad.addColorStop(0, '#1e1b4b');
      skyGrad.addColorStop(0.55, '#9d174d');
      skyGrad.addColorStop(1, '#fb923c');
    } else {
      skyGrad.addColorStop(0, '#1d4ed8');
      skyGrad.addColorStop(1, '#bae6fd');
    }
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, W, horizonY + 14);

    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      const skyH = Math.max(80, horizonY + 32);
      const scale = Math.max(W / bgImg.naturalWidth, skyH / (bgImg.naturalHeight * 0.62));
      const tileW = bgImg.naturalWidth * scale;
      const tileH = bgImg.naturalHeight * scale;
      const doubleW = tileW * 2;
      const panRatio = (((-camYaw / (Math.PI * 2)) % 1) + 1) % 1;
      const offsetX = -panRatio * doubleW;
      const drawY = horizonY + 18 - tileH * 0.56;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, horizonY + 16);
      ctx.clip();
      ctx.globalAlpha = isNight ? 0.44 : isRain ? 0.68 : 0.95;

      for (let x = offsetX; x < W; x += doubleW) {
        ctx.drawImage(bgImg, x, drawY, tileW, tileH);
        ctx.save();
        ctx.translate(x + doubleW, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(bgImg, 0, drawY, tileW, tileH);
        ctx.restore();
      }
      ctx.restore();
    }

    // Horizon atmospheric haze + Forza solar bloom
    const hazeGrad = ctx.createLinearGradient(0, horizonY - 52, 0, horizonY + 22);
    hazeGrad.addColorStop(0, 'rgba(0,0,0,0)');
    hazeGrad.addColorStop(
      1,
      isNight ? 'rgba(11, 18, 32, 0.90)' : isRain ? 'rgba(71, 85, 105, 0.82)' : isSunset ? 'rgba(220, 115, 88, 0.64)' : 'rgba(199, 223, 247, 0.58)'
    );
    ctx.fillStyle = hazeGrad;
    ctx.fillRect(0, horizonY - 52, W, 76);

    if (!isNight && !isRain) {
      const sunYaw = 0.72;
      let sunDelta = sunYaw - camYaw;
      while (sunDelta > Math.PI) sunDelta -= Math.PI * 2;
      while (sunDelta < -Math.PI) sunDelta += Math.PI * 2;
      if (Math.abs(sunDelta) < 1.15) {
        const sunX = W * 0.5 + Math.tan(sunDelta) * fovScale * 0.65;
        const sunY = horizonY - (isSunset ? H * 0.055 : H * 0.14);
        const sunR = Math.max(120, W * (isSunset ? 0.28 : 0.22));
        const sunGrad = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, sunR);
        sunGrad.addColorStop(0, isSunset ? 'rgba(255, 243, 214, 0.72)' : 'rgba(255, 252, 240, 0.55)');
        sunGrad.addColorStop(0.22, isSunset ? 'rgba(251, 146, 60, 0.34)' : 'rgba(253, 224, 71, 0.18)');
        sunGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = sunGrad;
        ctx.beginPath();
        ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. PERSPECTIVE TERRAIN GROUND BASE
    const groundGrad = ctx.createLinearGradient(0, horizonY, 0, H);
    if (isNight) {
      groundGrad.addColorStop(0, '#0a0f18');
      groundGrad.addColorStop(1, '#06090f');
    } else if (track.def.theme === 'desert') {
      groundGrad.addColorStop(0, isSunset ? '#733d21' : '#8e512d');
      groundGrad.addColorStop(1, isSunset ? '#592e18' : '#733e21');
    } else if (track.def.theme === 'city') {
      groundGrad.addColorStop(0, '#181c24');
      groundGrad.addColorStop(1, '#11141b');
    } else {
      groundGrad.addColorStop(0, '#1f3623');
      groundGrad.addColorStop(1, '#142618');
    }
    ctx.fillStyle = groundGrad;
    ctx.fillRect(0, horizonY, W, H - horizonY);

    // Coastal ocean bay on horizon when looking North
    if (track.def.theme === 'coastal' && Math.cos(camYaw) < 0.35) {
      const bayTop = horizonY;
      const bayBottom = horizonY + (H - horizonY) * 0.14;
      const bayGrad = ctx.createLinearGradient(0, bayTop, 0, bayBottom);
      bayGrad.addColorStop(0, isNight ? 'rgba(7, 25, 45, 0.7)' : 'rgba(14, 116, 144, 0.45)');
      bayGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bayGrad;
      ctx.fillRect(0, bayTop, W, bayBottom - bayTop);
    }

    // 4. TRUE 3D CAMERA-SPACE ROAD RENDERING (Near-Plane Clipped + Depth Sorted)
    const samps = track.samples;
    const N = track.sampleCount;
    const halfW = track.halfW;
    const shoulder = track.shoulder;
    const curbW = halfW * 0.11;
    const lineW = Math.max(0.28, halfW * 0.032);
    const Z_NEAR = 0.85;
    const MAX_DIST = 310;
    const MAX_DIST2 = MAX_DIST * MAX_DIST;

    interface RoadQuad {
      idx: number;
      midZ: number;
      a: TrackSample;
      b: TrackSample;
    }

    const visibleQuads: RoadQuad[] = [];
    for (let i = 0; i < N; i++) {
      const a = samps[i];
      const b = samps[(i + 1) % N];
      const d2a = (a.pos.x - camX) ** 2 + (a.pos.z - camZ) ** 2;
      const d2b = (b.pos.x - camX) ** 2 + (b.pos.z - camZ) ** 2;
      if (d2a > MAX_DIST2 && d2b > MAX_DIST2) continue;

      const caZ = (a.pos.x - camX) * camFwdX + (a.pos.z - camZ) * camFwdZ;
      const cbZ = (b.pos.x - camX) * camFwdX + (b.pos.z - camZ) * camFwdZ;
      if (caZ < -12 && cbZ < -12) continue;
      visibleQuads.push({ idx: i, midZ: (caZ + cbZ) * 0.5, a, b });
    }

    visibleQuads.sort((q1, q2) => q2.midZ - q1.midZ);

    const drawClippedRibbon = (
      a: TrackSample,
      b: TrackSample,
      latLeft: number,
      latRight: number,
      fillStyle: string
    ) => {
      const poly: CamPt3[] = [
        toCam(a.pos.x + a.right.x * latLeft, a.pos.z + a.right.z * latLeft),
        toCam(a.pos.x + a.right.x * latRight, a.pos.z + a.right.z * latRight),
        toCam(b.pos.x + b.right.x * latRight, b.pos.z + b.right.z * latRight),
        toCam(b.pos.x + b.right.x * latLeft, b.pos.z + b.right.z * latLeft)
      ];
      const clipped = clipPolygonNearZ(poly, Z_NEAR);
      if (clipped.length < 3) return;
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      for (let k = 0; k < clipped.length; k++) {
        const pt = projectPt(clipped[k].x, 0, clipped[k].z);
        if (k === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.closePath();
      ctx.fill();
    };

    for (let qi = 0; qi < visibleQuads.length; qi++) {
      const q = visibleQuads[qi];
      const { a, b, idx } = q;
      const stripBand = Math.floor(idx / 2) % 2 === 0;
      const fogT = clamp((q.midZ - 45) / 245, 0, 0.72);

      // Shoulder / Guardrail base
      drawClippedRibbon(a, b, -halfW - shoulder, halfW + shoulder, stripBand ? '#475569' : '#334155');

      // Left & Right Curbs
      const curbCol = stripBand ? track.def.curbColors[0] : track.def.curbColors[1];
      drawClippedRibbon(a, b, -halfW - curbW, -halfW, curbCol);
      drawClippedRibbon(a, b, halfW, halfW + curbW, curbCol);

      // Asphalt surface + subtle rubberized racing groove
      const asphaltCol = isRain
        ? (stripBand ? '#181e28' : '#141922')
        : isNight
          ? (stripBand ? '#151821' : '#12151d')
          : (stripBand ? '#272b35' : '#222630');
      drawClippedRibbon(a, b, -halfW, halfW, asphaltCol);
      drawClippedRibbon(a, b, -halfW * 0.42, halfW * 0.42, 'rgba(8, 10, 14, 0.22)');

      // Rain wet specular streak
      if (isRain && stripBand) {
        drawClippedRibbon(a, b, -halfW * 0.52, halfW * 0.52, 'rgba(148, 163, 184, 0.11)');
      }

      // Forza-style Dynamic Driving Line & Braking Zones (Green -> Amber -> Red before corners)
      const peakCurv = Math.max(
        a.curvature,
        samps[(idx + 4) % N].curvature,
        samps[(idx + 8) % N].curvature * 0.9
      );
      if (stripBand && q.midZ < 175) {
        const apexBias = clamp(-samps[(idx + 3) % N].signedCurvature * halfW * 0.35, -halfW * 0.32, halfW * 0.32);
        const lineHalf = Math.max(0.45, halfW * 0.085);
        const drivingLineCol = peakCurv >= 0.44
          ? 'rgba(239, 68, 68, 0.72)'
          : peakCurv >= 0.22
            ? 'rgba(245, 158, 11, 0.54)'
            : 'rgba(16, 185, 129, 0.28)';
        drawClippedRibbon(a, b, apexBias - lineHalf, apexBias + lineHalf, drivingLineCol);
      }

      // Green Pit Repair Lane at s in [0.89, 0.95]
      const sFrac = idx / N;
      if (Math.abs(sFrac - track.pitS) < 0.032) {
        drawClippedRibbon(a, b, halfW * 0.56, halfW * 0.96, 'rgba(16, 185, 129, 0.45)');
      }

      // Crisp white FIA track-limit lines
      drawClippedRibbon(a, b, -halfW + lineW * 0.6, -halfW + lineW * 1.6, 'rgba(248, 250, 252, 0.78)');
      drawClippedRibbon(a, b, halfW - lineW * 1.6, halfW - lineW * 0.6, 'rgba(248, 250, 252, 0.78)');

      // Checkered Start / Finish line
      if (idx <= 1 || idx >= N - 2) {
        const sqCount = 12;
        for (let sq = 0; sq < sqCount; sq++) {
          const l0 = -halfW + (sq / sqCount) * halfW * 2;
          const l1 = -halfW + ((sq + 1) / sqCount) * halfW * 2;
          drawClippedRibbon(a, b, l0, l1, (sq + idx) % 2 === 0 ? '#f8fafc' : '#09090b');
        }
      }

      // Atmospheric haze on distant asphalt
      if (fogT > 0.12) {
        const fogCol = isNight
          ? `rgba(11, 18, 32, ${fogT * 0.55})`
          : isSunset
            ? `rgba(194, 106, 90, ${fogT * 0.36})`
            : `rgba(186, 210, 235, ${fogT * 0.34})`;
        drawClippedRibbon(a, b, -halfW - shoulder, halfW + shoulder, fogCol);
      }
    }

    // 4B. FLUSH ON-TRACK BOOST PADS (Glowing neon speed strips + animated chevrons)
    const nowSec = performance.now() * 0.001;
    const drawWorldFlatPoly = (pts: Vec2[], yHeight: number, fillStyle: string) => {
      const camPoly = pts.map((p) => toCam(p.x, p.z));
      const clipped = clipPolygonNearZ(camPoly, Z_NEAR);
      if (clipped.length < 3) return;
      ctx.fillStyle = fillStyle;
      ctx.beginPath();
      for (let k = 0; k < clipped.length; k++) {
        const pt = projectPt(clipped[k].x, yHeight, clipped[k].z);
        if (k === 0) ctx.moveTo(pt.sx, pt.sy);
        else ctx.lineTo(pt.sx, pt.sy);
      }
      ctx.closePath();
      ctx.fill();
    };

    if (track.boostPads && track.boostPads.length) {
      for (let i = 0; i < track.boostPads.length; i++) {
        const pad = track.boostPads[i];
        const cp = toCam(pad.x, pad.z);
        if (cp.z < -8 || cp.z > 210) continue;
        const hw = pad.w * 0.5;
        const hl = pad.len * 0.5;
        const flashBoost = clamp(pad.activeFlash || 0, 0, 1);

        const padPt = (u: number, v: number): Vec2 => ({
          x: pad.x + pad.rx * u + pad.tx * v,
          z: pad.z + pad.rz * u + pad.tz * v
        });

        // Outer neon cyan glow rim
        drawWorldFlatPoly(
          [padPt(-hw - 0.25, -hl - 0.25), padPt(hw + 0.25, -hl - 0.25), padPt(hw + 0.25, hl + 0.25), padPt(-hw - 0.25, hl + 0.25)],
          0.02,
          `rgba(0, 229, 255, ${0.42 + flashBoost * 0.45})`
        );
        // Dark metallic pad plate
        drawWorldFlatPoly(
          [padPt(-hw, -hl), padPt(hw, -hl), padPt(hw, hl), padPt(-hw, hl)],
          0.03,
          'rgba(8, 22, 42, 0.92)'
        );
        // Three forward-scrolling glowing chevrons
        for (let c = 0; c < 3; c++) {
          const pulse = 0.5 + 0.5 * Math.sin(nowSec * 9 - c * 1.45);
          const vBase = -hl * 0.62 + c * (pad.len * 0.28);
          const chevDepth = pad.len * 0.16;
          const chevThick = 0.45;
          const chevCol = flashBoost > 0.1
            ? `rgba(224, 242, 254, ${0.85 + flashBoost * 0.15})`
            : `rgba(${Math.round(40 + pulse * 180)}, ${Math.round(225 + pulse * 30)}, 255, ${0.58 + pulse * 0.42})`;

          // Left chevron wing
          drawWorldFlatPoly(
            [
              padPt(-hw * 0.78, vBase - chevThick),
              padPt(0, vBase + chevDepth - chevThick),
              padPt(0, vBase + chevDepth + chevThick),
              padPt(-hw * 0.78, vBase + chevThick)
            ],
            0.04,
            chevCol
          );
          // Right chevron wing
          drawWorldFlatPoly(
            [
              padPt(0, vBase + chevDepth - chevThick),
              padPt(hw * 0.78, vBase - chevThick),
              padPt(hw * 0.78, vBase + chevThick),
              padPt(0, vBase + chevDepth + chevThick)
            ],
            0.04,
            chevCol
          );
        }
      }
    }

    // 5. WORLD-SPACE PROPS, START GANTRY, COINS, OPPONENTS & SMOKE (ALL TRUE 3D CAMERA PROJECTED)
    const drawList: Array<{ z: number; fn: () => void }> = [];

    // Start / Finish Gantry Pillars
    const st = samps[0];
    const gL = toCam(st.pos.x - st.right.x * (halfW + 1.4), st.pos.z - st.right.z * (halfW + 1.4));
    const gR = toCam(st.pos.x + st.right.x * (halfW + 1.4), st.pos.z + st.right.z * (halfW + 1.4));
    if (gL.z > 1.2 && gR.z > 1.2 && gL.z < 260) {
      const midZ = (gL.z + gR.z) * 0.5;
      drawList.push({
        z: midZ,
        fn: () => {
          const pL = projectPt(gL.x, 0, gL.z);
          const pR = projectPt(gR.x, 0, gR.z);
          const topL = projectPt(gL.x, 7.8, gL.z);
          const topR = projectPt(gR.x, 7.8, gR.z);
          const pilW = Math.max(4, (fovScale / midZ) * 0.95);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(pL.sx - pilW * 0.5, topL.sy, pilW, pL.sy - topL.sy);
          ctx.fillRect(pR.sx - pilW * 0.5, topR.sy, pilW, pR.sy - topR.sy);
          const barH = Math.max(8, (focalY / midZ) * 1.7);
          ctx.fillStyle = '#181b24';
          ctx.beginPath();
          ctx.moveTo(topL.sx - pilW * 0.6, topL.sy);
          ctx.lineTo(topR.sx + pilW * 0.6, topR.sy);
          ctx.lineTo(topR.sx + pilW * 0.6, topR.sy + barH);
          ctx.lineTo(topL.sx - pilW * 0.6, topL.sy + barH);
          ctx.closePath();
          ctx.fill();
          if (barH > 14) {
            const midX = (topL.sx + topR.sx) * 0.5;
            const midY = (topL.sy + topR.sy) * 0.5 + barH * 0.5;
            ctx.fillStyle = '#f59e0b';
            ctx.font = `800 ${Math.max(9, Math.round(barH * 0.62))}px system-ui, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('RUSH RACING', midX, midY);
          }
        }
      });
    }

    // Roadside Props (buildings, trees, mesas, lamps, traffic lights, grandstands)
    for (let i = 0; i < track.props.length; i++) {
      const pr = track.props[i];
      const cp = toCam(pr.x, pr.z);
      if (cp.z < 1.8 || cp.z > 275) continue;
      const basePt = projectPt(cp.x, 0, cp.z);
      const pw = Math.max(2, (pr.w / cp.z) * fovScale);
      const ph = Math.max(4, (pr.h / cp.z) * focalY);
      if (basePt.sx + pw < -60 || basePt.sx - pw > W + 60) continue;

      drawList.push({
        z: cp.z,
        fn: () => {
          const px = basePt.sx;
          const py = basePt.sy;
          if (pr.kind === 'lamp') {
            ctx.fillStyle = '#334155';
            ctx.fillRect(px - Math.max(1, pw * 0.25), py - ph, Math.max(2, pw * 0.5), ph);
            ctx.fillStyle = pr.accent || '#fde68a';
            const br = Math.max(2, pw * 0.7);
            ctx.beginPath();
            ctx.arc(px, py - ph, br, 0, Math.PI * 2);
            ctx.fill();
            if (isNight || isSunset) {
              const halo = ctx.createRadialGradient(px, py - ph, 1, px, py - ph, br * 5.5);
              halo.addColorStop(0, 'rgba(253, 230, 138, 0.35)');
              halo.addColorStop(1, 'rgba(253, 230, 138, 0)');
              ctx.fillStyle = halo;
              ctx.beginPath();
              ctx.arc(px, py - ph, br * 5.5, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (pr.kind === 'traffic') {
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(px - pw * 0.18, py - ph, Math.max(2, pw * 0.36), ph);
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(px - pw * 0.6, py - ph, pw * 1.2, ph * 0.26);
            ctx.fillStyle = pr.accent || '#22c55e';
            ctx.beginPath();
            ctx.arc(px, py - ph * 0.87, Math.max(2, pw * 0.28), 0, Math.PI * 2);
            ctx.fill();
          } else if (pr.kind === 'tree') {
            ctx.fillStyle = '#4a3525';
            ctx.fillRect(px - pw * 0.1, py - ph * 0.35, Math.max(2, pw * 0.2), ph * 0.35);
            ctx.fillStyle = isNight ? '#0d2617' : pr.color;
            ctx.beginPath();
            ctx.moveTo(px, py - ph);
            ctx.lineTo(px - pw * 0.55, py - ph * 0.25);
            ctx.lineTo(px + pw * 0.55, py - ph * 0.25);
            ctx.closePath();
            ctx.fill();
          } else if (pr.kind === 'building' || pr.kind === 'stand') {
            ctx.fillStyle = isNight ? '#111827' : pr.color;
            ctx.fillRect(px - pw * 0.5, py - ph, pw, ph);
            if (pr.kind === 'building' && (isNight || isSunset) && pw > 14) {
              ctx.fillStyle = 'rgba(253, 224, 71, 0.28)';
              const cols = Math.max(2, Math.floor(pw / 10));
              const rows = Math.max(3, Math.floor(ph / 14));
              for (let r = 1; r < rows; r += 2) {
                for (let c = 0; c < cols; c++) {
                  if ((r + c) % 2 === 0) {
                    ctx.fillRect(px - pw * 0.42 + c * ((pw * 0.84) / cols), py - ph + r * (ph / rows), pw * 0.12, ph * 0.04);
                  }
                }
              }
            }
          } else if (pr.kind === 'mesa') {
            ctx.fillStyle = isNight ? '#2b160e' : pr.color;
            ctx.beginPath();
            ctx.moveTo(px - pw * 0.5, py);
            ctx.lineTo(px - pw * 0.32, py - ph);
            ctx.lineTo(px + pw * 0.32, py - ph);
            ctx.lineTo(px + pw * 0.5, py);
            ctx.closePath();
            ctx.fill();
          }
        }
      });
    }

    // Track Hazards (cones, tire stacks, barrels, rock piles)
    for (let i = 0; i < track.hazards.length; i++) {
      const hz = track.hazards[i];
      const cp = toCam(hz.x, hz.z);
      if (cp.z < 2.2 || cp.z > 190) continue;
      const basePt = projectPt(cp.x, 0, cp.z);
      const pw = Math.max(2, (hz.w / cp.z) * fovScale);
      const ph = Math.max(3, (hz.h / cp.z) * focalY);
      if (basePt.sx + pw < -40 || basePt.sx - pw > W + 40) continue;

      drawList.push({
        z: cp.z,
        fn: () => {
          const px = basePt.sx;
          const py = basePt.sy;
          if (hz.kind === 'cone') {
            ctx.fillStyle = '#ea580c';
            ctx.beginPath();
            ctx.moveTo(px, py - ph);
            ctx.lineTo(px - pw * 0.5, py);
            ctx.lineTo(px + pw * 0.5, py);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(px - pw * 0.3, py - ph * 0.55, pw * 0.6, Math.max(1.5, ph * 0.16));
          } else if (hz.kind === 'tires') {
            const tiers = 3;
            for (let tI = 0; tI < tiers; tI++) {
              const tW = pw * (1 - tI * 0.16);
              const tH = ph / tiers;
              ctx.fillStyle = tI % 2 === 0 ? '#1c1917' : '#27272a';
              ctx.beginPath();
              ctx.ellipse(px, py - tH * (tI + 0.5), tW * 0.5, tH * 0.55, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (hz.kind === 'barrel') {
            ctx.fillStyle = '#ea580c';
            ctx.fillRect(px - pw * 0.5, py - ph, pw, ph);
            ctx.fillStyle = '#f8fafc';
            ctx.fillRect(px - pw * 0.5, py - ph * 0.62, pw, Math.max(1.5, ph * 0.16));
            ctx.fillStyle = '#9a3412';
            ctx.beginPath();
            ctx.ellipse(px, py - ph, pw * 0.5, ph * 0.1, 0, 0, Math.PI * 2);
            ctx.fill();
          } else if (hz.kind === 'rockpile') {
            const rocks = [[-0.3, 0.62, 0.45], [0.25, 0.85, 0.36], [0.02, 1, 0.3]];
            for (const [ox, oScale, oy] of rocks) {
              ctx.fillStyle = `rgb(${100 + ox * 20 | 0}, ${104 + ox * 18 | 0}, ${112 + ox * 16 | 0})`;
              ctx.beginPath();
              ctx.ellipse(px + pw * ox, py - ph * oy * 0.55, pw * oScale * 0.5, ph * oScale * 0.5, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        }
      });
    }

    // Floating Spinning Coin Pickups
    if (track.coinPickups && track.coinPickups.length) {
      for (let i = 0; i < track.coinPickups.length; i++) {
        const coin = track.coinPickups[i];
        if (coin.collected) continue;
        const cp = toCam(coin.x, coin.z);
        if (cp.z < 1.8 || cp.z > 200) continue;
        const bobY = 0.98 + Math.sin(nowSec * 3.8 + coin.phase) * 0.18;
        const coinPt = projectPt(cp.x, bobY, cp.z);
        const groundPt = projectPt(cp.x, 0, cp.z);
        const rad = Math.max(4, (0.72 / cp.z) * fovScale);
        if (coinPt.sx + rad < -40 || coinPt.sx - rad > W + 40) continue;

        drawList.push({
          z: cp.z,
          fn: () => {
            const spin = Math.cos(nowSec * 3.6 + coin.phase);
            const rx = Math.max(rad * 0.18, Math.abs(spin) * rad);

            // Ground shadow & subtle golden reflection
            ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
            ctx.beginPath();
            ctx.ellipse(groundPt.sx, groundPt.sy, rad * 0.72, Math.max(1.5, rad * 0.22), 0, 0, Math.PI * 2);
            ctx.fill();

            // Outer golden glow
            const glow = ctx.createRadialGradient(coinPt.sx, coinPt.sy, rad * 0.1, coinPt.sx, coinPt.sy, rad * 1.9);
            glow.addColorStop(0, 'rgba(251, 191, 36, 0.42)');
            glow.addColorStop(1, 'rgba(251, 191, 36, 0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(coinPt.sx, coinPt.sy, rad * 1.9, 0, Math.PI * 2);
            ctx.fill();

            // 3D rim thickness when edge-on
            const thickness = (1 - Math.abs(spin)) * rad * 0.28;
            if (thickness > 0.6) {
              ctx.fillStyle = '#b45309';
              ctx.beginPath();
              ctx.ellipse(coinPt.sx + (spin >= 0 ? -thickness : thickness), coinPt.sy, rx, rad, 0, 0, Math.PI * 2);
              ctx.fill();
            }

            // Main gold coin face
            const faceGrad = ctx.createLinearGradient(coinPt.sx - rx, coinPt.sy - rad, coinPt.sx + rx, coinPt.sy + rad);
            faceGrad.addColorStop(0, '#fef08a');
            faceGrad.addColorStop(0.45, '#f59e0b');
            faceGrad.addColorStop(1, '#b45309');
            ctx.fillStyle = faceGrad;
            ctx.beginPath();
            ctx.ellipse(coinPt.sx, coinPt.sy, rx, rad, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = '#fde047';
            ctx.lineWidth = Math.max(1, rad * 0.12);
            ctx.stroke();

            if (rx > rad * 0.42 && rad > 7) {
              ctx.strokeStyle = 'rgba(146, 64, 14, 0.55)';
              ctx.lineWidth = Math.max(1, rad * 0.08);
              ctx.beginPath();
              ctx.ellipse(coinPt.sx, coinPt.sy, rx * 0.72, rad * 0.72, 0, 0, Math.PI * 2);
              ctx.stroke();

              if (rad > 11) {
                ctx.fillStyle = '#78350f';
                ctx.font = `900 ${Math.round(rad * 0.92)}px system-ui, sans-serif`;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.save();
                ctx.translate(coinPt.sx, coinPt.sy + 0.5);
                ctx.scale(Math.max(0.28, Math.abs(spin)), 1);
                ctx.fillText('$', 0, 0);
                ctx.restore();
              }
            }
          }
        });
      }
    }

    // Collect Opponent Cars (AI + Online Remotes + Ghost),
    const oppList: Array<{
      x: number;
      z: number;
      h: number;
      color: string;
      name: string;
      isGhost?: boolean;
      braking?: boolean;
      nitroActive?: boolean;
      showTag?: boolean;
      spoiler?: string;
      wheels?: string;
      roll?: number;
    }> = [];

    cars.forEach((c) => {
      if (c === player) return;
      oppList.push({
        x: c.x,
        z: c.z,
        h: c.heading,
        color: c.colorHex || c.carDef.defaultColor,
        name: c.name,
        braking: c.braking,
        nitroActive: Boolean(c.nitroActive || (c.boostPadTimer || 0) > 0),
        showTag: false,
        spoiler: c.spoiler || 'street',
        wheels: c.wheels || '5spoke',
        roll: clamp(c.latSpeedVisual || 0, -0.04, 0.04)
      });
    });

    remotes.forEach((r) => {
      oppList.push({
        x: r.x,
        z: r.z,
        h: r.heading,
        color: r.colorHex || r.carDef.defaultColor,
        name: r.name,
        braking: r.braking,
        nitroActive: r.nitroActive,
        showTag: true,
        spoiler: r.spoiler || 'street',
        wheels: r.wheels || '5spoke',
        roll: clamp((r.targetSteer || 0) * 0.04, -0.04, 0.04)
      });
    });

    if (ghostCar) {
      oppList.push({
        x: ghostCar.x,
        z: ghostCar.z,
        h: ghostCar.h,
        color: '#06b6d4',
        name: 'GHOST',
        isGhost: true
      });
    }

    // In Photo Mode, also project the player car through the world camera so orbiting works smoothly
    if (params.isPhoto) {
      oppList.push({
        x: player.x,
        z: player.z,
        h: player.heading,
        color: player.colorHex || player.carDef.defaultColor,
        name: '',
        braking: params.keys.brake || params.keys.drift,
        nitroActive: Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0),
        spoiler: player.spoiler || 'street',
        wheels: player.wheels || '5spoke',
        roll: clamp(player.latSpeedVisual || 0, -0.04, 0.04)
      });
    }

    oppList.forEach((opp) => {
      const cp = toCam(opp.x, opp.z);
      if (cp.z < 1.6 || cp.z > 240) return;
      const pt = projectPt(cp.x, 0, cp.z);
      const scale = fovScale / cp.z;
      if (pt.sx < -220 || pt.sx > W + 220) return;

      let yawDiff = opp.h - camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      drawList.push({
        z: cp.z,
        fn: () =>
          this.drawRearCarSprite(
            pt.sx,
            pt.sy,
            scale * 0.92,
            opp.color,
            !!opp.isGhost,
            !!opp.braking,
            !!opp.nitroActive,
            opp.showTag ? opp.name : '',
            (opp.roll || 0) + clamp(Math.sin(yawDiff) * 0.03, -0.03, 0.03),
            0,
            opp.spoiler || 'street',
            opp.wheels || '5spoke'
          )
      });
    });

    // Smoke puffs in true camera space
    for (let i = 0; i < smokeData.length; i++) {
      const sm = smokeData[i];
      if (!sm.active) continue;
      const cp = toCam(sm.x, sm.z);
      if (cp.z < 1.4 || cp.z > 160) continue;
      const pt = projectPt(cp.x, sm.y, cp.z);
      const scale = fovScale / cp.z;
      drawList.push({
        z: cp.z,
        fn: () => {
          const t = sm.life / sm.maxLife;
          ctx.fillStyle = `rgba(226, 232, 240, ${(1 - t) * 0.36})`;
          ctx.beginPath();
          ctx.arc(pt.sx, pt.sy, Math.max(2, sm.scale * scale * 0.72), 0, Math.PI * 2);
          ctx.fill();
        }
      });
    }

    drawList.sort((a, b) => b.z - a.z);
    for (let i = 0; i < drawList.length; i++) drawList[i].fn();

    // 6. NIGHT HEADLIGHT BEAM CONE ON ASPHALT
    if (isNight && !params.isPhoto) {
      ctx.save();
      const beamGrad = ctx.createRadialGradient(W * 0.5, H * 0.85, 20, W * 0.5, horizonY + 80, W * 0.45);
      beamGrad.addColorStop(0, 'rgba(255, 244, 214, 0.28)');
      beamGrad.addColorStop(0.6, 'rgba(255, 244, 214, 0.08)');
      beamGrad.addColorStop(1, 'rgba(255, 244, 214, 0)');
      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(W * 0.32, H);
      ctx.lineTo(W * 0.20, horizonY + 12);
      ctx.lineTo(W * 0.80, horizonY + 12);
      ctx.lineTo(W * 0.68, H);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 7. FOREGROUND PLAYER CAR OR REAL-LIFE COCKPIT OVERLAY
    if (params.isPhoto) return;

    const steerRoll = (params.keys.right ? 0.032 : params.keys.left ? -0.032 : 0) + clamp(player.latSpeedVisual || 0, -0.04, 0.04);
    const bounce = Math.sin(performance.now() * 0.038) * Math.min(2.6, player.speed * 0.032);

    if (isCockpit) {
      if (this.cockpitOverlay) {
        const img = this.cockpitOverlay;
        const sc = Math.max(W / img.width, H / img.height) * 1.03;
        const dw = img.width * sc;
        const dh = img.height * sc;
        const steerShift = params.keys.left ? 14 : params.keys.right ? -14 : 0;
        ctx.save();
        ctx.translate(W * 0.5 + steerShift, H * 0.5 + bounce * 0.8);
        ctx.rotate(steerRoll * 0.45);
        ctx.drawImage(img, -dw * 0.5, -dh * 0.5, dw, dh);
        ctx.restore();
      }
    } else {
      // Player car projected at its real world distance ahead of chase camera (~6.35m)
      const pCam = toCam(player.x, player.z);
      const pZ = Math.max(4.8, pCam.z);
      const pScale = fovScale / pZ;
      const pPt = projectPt(pCam.x, 0, pZ);
      const carX = pPt.sx + (params.keys.left ? -8 : params.keys.right ? 8 : 0);
      const carY = clamp(pPt.sy, H * 0.83, H * 0.91) + bounce;
      const isBraking = params.keys.brake || params.keys.drift;
      const pColor = player.colorHex || player.carDef.defaultColor;

      if (player.drifting) {
        for (const side of [-1, 1]) {
          const sx = carX + side * pScale * 0.92;
          const sy = carY - pScale * 0.08;
          const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, pScale * 0.62);
          sg.addColorStop(0, 'rgba(226, 232, 240, 0.42)');
          sg.addColorStop(1, 'rgba(226, 232, 240, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sx, sy, pScale * 0.62, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      this.drawRearCarSprite(
        carX,
        carY,
        pScale * 0.92,
        pColor,
        false,
        isBraking,
        Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0),
        '',
        steerRoll,
        bounce,
        player.spoiler || 'street',
        player.wheels || '5spoke',
        isRain || isNight
      );
    }

    // 8. HIGH-SPEED FORZA PERIPHERAL MOTION STREAKS
    const playerBoosted = Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0);
    const speedRatio = clamp((player.speed - 38) / 48, 0, 1);
    if (speedRatio > 0.05 || playerBoosted) {
      const intensity = playerBoosted ? Math.max(0.68, speedRatio) : speedRatio * 0.55;
      const cx = W * 0.5;
      const cy = horizonY;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < 22; i++) {
        const ang = (i / 22) * Math.PI * 2 + (performance.now() * 0.0007);
        const rInner = Math.max(W, H) * (0.36 - intensity * 0.06);
        const rOuter = Math.max(W, H) * 0.72;
        ctx.strokeStyle = playerBoosted && i % 3 === 0
          ? `rgba(56, 189, 248, ${intensity * 0.28})`
          : `rgba(248, 250, 252, ${intensity * 0.14})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * rInner, cy + Math.sin(ang) * rInner * 0.72);
        ctx.lineTo(cx + Math.cos(ang) * rOuter, cy + Math.sin(ang) * rOuter * 0.72);
        ctx.stroke();
      }
      ctx.restore();
    }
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
    wheelStyle = '5spoke',
    wetAsphalt = false
  ) {
    const ctx = this.ctx;
    const sprite = this.getCarSprite('chase', colorHex, isGhost);
    const carW = clamp(unitScale * 2.35, 10, 560);
    const aspect = sprite ? sprite.height / sprite.width : 0.65;
    const carH = carW * aspect;
    if (carW < 8) return;

    ctx.save();
    ctx.translate(cx, baseY + bouncePx);
    if (rollRad) ctx.rotate(rollRad);

    // Contact shadow grounded directly under tires
    if (!isGhost) {
      const shGrad = ctx.createRadialGradient(0, -carH * 0.04, carW * 0.1, 0, -carH * 0.04, carW * 0.56);
      shGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
      shGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0.32)');
      shGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = shGrad;
      ctx.beginPath();
      ctx.ellipse(0, -carH * 0.04, carW * 0.54, carH * 0.14, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crimson brake-light reflection on wet/night asphalt behind tires
      if (braking || wetAsphalt) {
        const refAlpha = braking ? (wetAsphalt ? 0.42 : 0.24) : 0.14;
        const refGrad = ctx.createRadialGradient(0, carH * 0.05, 2, 0, carH * 0.05, carW * 0.44);
        refGrad.addColorStop(0, `rgba(239, 68, 68, ${refAlpha})`);
        refGrad.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = refGrad;
        ctx.beginPath();
        ctx.ellipse(0, carH * 0.05, carW * 0.42, carH * 0.12, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (sprite) {
      ctx.drawImage(sprite, -carW * 0.5, -carH, carW, carH);
    } else {
      ctx.fillStyle = isGhost ? 'rgba(6, 182, 212, 0.5)' : colorHex;
      ctx.fillRect(-carW * 0.45, -carH * 0.85, carW * 0.9, carH * 0.8);
    }

    // Customized Rear Spoiler visual overlay (GT Carbon Wing / Ducktail / Stock Lip)
    if (!isGhost && carW > 38) {
      if (spoilerStyle === 'gt') {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-carW * 0.21, -carH * 0.90, carW * 0.032, carH * 0.14);
        ctx.fillRect(carW * 0.178, -carH * 0.90, carW * 0.032, carH * 0.14);
        ctx.fillStyle = '#111827';
        ctx.fillRect(-carW * 0.44, -carH * 0.95, carW * 0.88, Math.max(3, carH * 0.055));
        ctx.fillStyle = '#334155';
        ctx.fillRect(-carW * 0.45, -carH * 0.99, carW * 0.032, carH * 0.11);
        ctx.fillRect(carW * 0.418, -carH * 0.99, carW * 0.032, carH * 0.11);
      } else if (spoilerStyle === 'ducktail') {
        ctx.fillStyle = colorHex;
        ctx.beginPath();
        ctx.moveTo(-carW * 0.33, -carH * 0.68);
        ctx.lineTo(-carW * 0.28, -carH * 0.77);
        ctx.lineTo(carW * 0.28, -carH * 0.77);
        ctx.lineTo(carW * 0.33, -carH * 0.68);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Subtle wheel rim accent bar inside rear wheel arches when close
    if (!isGhost && carW > 95 && wheelStyle !== '5spoke') {
      ctx.fillStyle = wheelStyle === 'deep' ? 'rgba(245, 158, 11, 0.55)'
        : wheelStyle === 'mesh' ? 'rgba(226, 232, 240, 0.45)'
          : 'rgba(15, 23, 42, 0.65)';
      ctx.fillRect(-carW * 0.47, -carH * 0.22, carW * 0.025, carH * 0.14);
      ctx.fillRect(carW * 0.445, -carH * 0.22, carW * 0.025, carH * 0.14);
    }

    // Taillight / Brake glow flares
    if (braking && !isGhost) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const lx = side * carW * 0.31;
        const ly = -carH * 0.53;
        const tg = ctx.createRadialGradient(lx, ly, 1, lx, ly, carW * 0.15);
        tg.addColorStop(0, 'rgba(255, 70, 70, 0.95)');
        tg.addColorStop(0.45, 'rgba(239, 68, 68, 0.45)');
        tg.addColorStop(1, 'rgba(239, 68, 68, 0)');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.arc(lx, ly, carW * 0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Twin Nitro exhaust flames
    if (nitroActive && !isGhost) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const side of [-1, 1]) {
        const ex = side * carW * 0.28;
        const ey = -carH * 0.17;
        const r = carW * (0.08 + Math.random() * 0.04);
        const fg = ctx.createRadialGradient(ex, ey, 1, ex, ey, r);
        fg.addColorStop(0, 'rgba(224, 242, 254, 0.98)');
        fg.addColorStop(0.45, 'rgba(56, 189, 248, 0.82)');
        fg.addColorStop(1, 'rgba(37, 99, 235, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(ex, ey, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (label && carW > 24) {
      ctx.fillStyle = 'rgba(8, 9, 12, 0.78)';
      ctx.fillRect(-46, -carH - 26, 92, 20);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.strokeRect(-46, -carH - 26, 92, 20);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 14), 0, -carH - 16);
    }

    ctx.restore();
  }

  private renderTopDownDrone(params: {
    track: TrackWorldData;
    player: any;
    cars: any[];
    remotes: Map<string, any>;
    ghostCar: { x: number; z: number; h: number; color: string } | null;
    smokeData: any[];
    isPhoto: boolean;
    orbitDist: number;
    keys: { brake: boolean; drift: boolean };
  }) {
    const { track, player, cars, remotes, ghostCar, smokeData } = params;
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;
    const isNight = track.weather === 'night';
    const isRain = track.isRain;
    const pxPerM = params.isPhoto ? clamp(95 / params.orbitDist, 7, 22) : clamp(13.5 - player.speed * 0.035, 8.5, 13.5);

    ctx.fillStyle = isNight
      ? '#090e17'
      : track.def.theme === 'desert' ? '#7b4929' : track.def.theme === 'city' ? '#1b1f27' : '#213a26';
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(W * 0.5, H * 0.62);
    // Rotate world so player heading always points UP (-Y)
    ctx.rotate(player.heading - Math.PI);
    ctx.scale(pxPerM, pxPerM);
    ctx.translate(-player.x, -player.z);

    // Coastal bay
    if (track.def.theme === 'coastal') {
      ctx.fillStyle = isNight ? '#0a1f33' : '#0369a1';
      ctx.fillRect(-1000, -1200, 2000, 750);
    }

    const samps = track.samples;
    const N = track.sampleCount;

    // Outer shoulder/guardrail ribbon
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < N; i += 2) {
      if (i === 0) ctx.moveTo(samps[i].pos.x, samps[i].pos.z);
      else ctx.lineTo(samps[i].pos.x, samps[i].pos.z);
    }
    ctx.closePath();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = (track.halfW + track.shoulder) * 2;
    ctx.stroke();

    // Asphalt road ribbon
    ctx.strokeStyle = isRain ? '#151922' : '#21252e';
    ctx.lineWidth = track.halfW * 2;
    ctx.stroke();

    // Center dashed line
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.72)';
    ctx.lineWidth = 0.4;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();

    // Green pit strip
    const pitIdx = Math.floor(track.pitS * N);
    const pitSamp = samps[pitIdx];
    ctx.save();
    ctx.translate(pitSamp.pos.x + pitSamp.right.x * (track.halfW - 1.8), pitSamp.pos.z + pitSamp.right.z * (track.halfW - 1.8));
    ctx.rotate(Math.atan2(pitSamp.tangent.x, -pitSamp.tangent.z));
    ctx.fillStyle = 'rgba(16, 185, 129, 0.55)';
    ctx.fillRect(-2, -18, 4, 36);
    ctx.restore();

    // Start/Finish checkered line
    const st = samps[0];
    ctx.save();
    ctx.translate(st.pos.x, st.pos.z);
    ctx.rotate(Math.atan2(st.tangent.x, -st.tangent.z));
    for (let q = -6; q < 6; q++) {
      ctx.fillStyle = q % 2 === 0 ? '#f8fafc' : '#09090b';
      ctx.fillRect((q / 6) * track.halfW, -1.2, track.halfW / 6, 1.2);
      ctx.fillStyle = q % 2 !== 0 ? '#f8fafc' : '#09090b';
      ctx.fillRect((q / 6) * track.halfW, 0, track.halfW / 6, 1.2);
    }
    ctx.restore();

    // Scenery props
    const viewRad = Math.max(W, H) / pxPerM + 60;
    for (let i = 0; i < track.props.length; i++) {
      const pr = track.props[i];
      if (Math.abs(pr.x - player.x) > viewRad || Math.abs(pr.z - player.z) > viewRad) continue;
      if (pr.kind === 'building' || pr.kind === 'stand') {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(pr.x - pr.w * 0.5 + 1.5, pr.z - pr.w * 0.5 + 1.5, pr.w, pr.w);
        ctx.fillStyle = pr.color;
        ctx.fillRect(pr.x - pr.w * 0.5, pr.z - pr.w * 0.5, pr.w, pr.w);
      } else if (pr.kind === 'tree') {
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(pr.x, pr.z, pr.w * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else if (pr.kind === 'mesa') {
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(pr.x, pr.z, pr.w * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Boost Pads (top-down drone view)
    const droneNow = performance.now() * 0.001;
    if (track.boostPads) {
      for (let i = 0; i < track.boostPads.length; i++) {
        const pad = track.boostPads[i];
        if (Math.abs(pad.x - player.x) > viewRad || Math.abs(pad.z - player.z) > viewRad) continue;
        ctx.save();
        ctx.translate(pad.x, pad.z);
        ctx.rotate(Math.atan2(pad.tx, -pad.tz));
        ctx.fillStyle = (pad.activeFlash || 0) > 0.1 ? 'rgba(224, 242, 254, 0.85)' : 'rgba(6, 182, 212, 0.55)';
        ctx.fillRect(-pad.w * 0.54, -pad.len * 0.52, pad.w * 1.08, pad.len * 1.04);
        ctx.fillStyle = 'rgba(8, 22, 42, 0.92)';
        ctx.fillRect(-pad.w * 0.48, -pad.len * 0.48, pad.w * 0.96, pad.len * 0.96);
        for (let c = 0; c < 3; c++) {
          const cy = pad.len * 0.28 - c * (pad.len * 0.26);
          const pulse = 0.55 + 0.45 * Math.sin(droneNow * 9 - c * 1.45);
          ctx.strokeStyle = `rgba(103, 232, 249, ${pulse})`;
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          ctx.moveTo(-pad.w * 0.34, cy + 0.85);
          ctx.lineTo(0, cy - 0.6);
          ctx.lineTo(pad.w * 0.34, cy + 0.85);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Coin Pickups (top-down drone view)
    if (track.coinPickups) {
      for (let i = 0; i < track.coinPickups.length; i++) {
        const coin = track.coinPickups[i];
        if (coin.collected) continue;
        if (Math.abs(coin.x - player.x) > viewRad || Math.abs(coin.z - player.z) > viewRad) continue;
        ctx.fillStyle = 'rgba(251, 191, 36, 0.35)';
        ctx.beginPath();
        ctx.arc(coin.x, coin.z, 1.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(coin.x, coin.z, 0.78, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 0.2;
        ctx.stroke();
      }
    }

    // Track hazards
    for (let i = 0; i < track.hazards.length; i++) {
      const hz = track.hazards[i];
      if (Math.abs(hz.x - player.x) > viewRad || Math.abs(hz.z - player.z) > viewRad) continue;
      if (hz.kind === 'cone') {
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(hz.x, hz.z, hz.w * 0.55, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(hz.x, hz.z, hz.w * 0.28, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.kind === 'tires') {
        ctx.fillStyle = '#1c1917';
        ctx.beginPath();
        ctx.arc(hz.x, hz.z, hz.w * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(hz.x, hz.z, hz.w * 0.18, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.kind === 'barrel') {
        ctx.fillStyle = '#ea580c';
        ctx.beginPath();
        ctx.arc(hz.x, hz.z, hz.w * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.arc(hz.x, hz.z, hz.w * 0.26, 0, Math.PI * 2);
        ctx.fill();
      } else if (hz.kind === 'rockpile') {
        ctx.fillStyle = '#71717a';
        ctx.beginPath();
        ctx.arc(hz.x, hz.z, hz.w * 0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#a1a1aa';
        ctx.beginPath();
        ctx.arc(hz.x - hz.w * 0.12, hz.z - hz.w * 0.1, hz.w * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Tire smoke
    smokeData.forEach((sm) => {
      if (!sm.active) return;
      const t = sm.life / sm.maxLife;
      ctx.fillStyle = `rgba(226, 232, 240, ${(1 - t) * 0.35})`;
      ctx.beginPath();
      ctx.arc(sm.x, sm.z, sm.scale * (0.9 + t * 1.4), 0, Math.PI * 2);
      ctx.fill();
    });

    const drawTopCar = (x: number, z: number, heading: number, color: string, isGhost: boolean, braking: boolean, nitro: boolean, tag: string) => {
      const sp = this.getCarSprite('top', color, isGhost);
      ctx.save();
      ctx.translate(x, z);
      ctx.rotate(-heading + Math.PI);

      if (isNight && !isGhost) {
        const bg = ctx.createLinearGradient(0, -2, 0, -26);
        bg.addColorStop(0, 'rgba(255, 244, 214, 0.38)');
        bg.addColorStop(1, 'rgba(255, 244, 214, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(-0.8, -2.0);
        ctx.lineTo(-5.5, -26);
        ctx.lineTo(5.5, -26);
        ctx.lineTo(0.8, -2.0);
        ctx.closePath();
        ctx.fill();
      }

      if (!isGhost) {
        ctx.fillStyle = 'rgba(0,0,0,0.48)';
        ctx.beginPath();
        ctx.ellipse(0.35, 0.35, 1.35, 2.55, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (sp) {
        ctx.drawImage(sp, -1.25, -2.4, 2.5, 4.8);
      } else {
        ctx.fillStyle = isGhost ? 'rgba(6, 182, 212, 0.5)' : color;
        ctx.fillRect(-1.0, -2.1, 2.0, 4.2);
      }

      if (braking && !isGhost) {
        ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
        ctx.fillRect(-0.85, 2.05, 0.45, 0.28);
        ctx.fillRect(0.40, 2.05, 0.45, 0.28);
      }
      if (nitro && !isGhost) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
        ctx.beginPath();
        ctx.arc(-0.42, 2.55, 0.32, 0, Math.PI * 2);
        ctx.arc(0.42, 2.55, 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      if (tag) {
        ctx.save();
        ctx.translate(x, z);
        ctx.rotate(-(player.heading - Math.PI));
        ctx.fillStyle = 'rgba(8,9,12,0.8)';
        ctx.fillRect(-4.5, -5.2, 9, 2.2);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 1.35px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag.slice(0, 12), 0, -4.1);
        ctx.restore();
      }
    };

    if (ghostCar) drawTopCar(ghostCar.x, ghostCar.z, ghostCar.h, '#06b6d4', true, false, false, '');
    cars.forEach((c) => {
      if (c !== player) drawTopCar(c.x, c.z, c.heading, c.colorHex || c.carDef.defaultColor, false, !!c.braking, !!(c.nitroActive || (c.boostPadTimer || 0) > 0), '');
    });
    remotes.forEach((r) => {
      drawTopCar(r.x, r.z, r.heading, r.colorHex || r.carDef.defaultColor, false, !!r.braking, !!r.nitroActive, r.name);
    });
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

    ctx.restore();
  }
}
