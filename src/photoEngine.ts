import { RealWorld3DEngine, DirtBike3DRenderer, type BikeRenderState } from './world3d';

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
  y: number;
  slope: number;
}

export interface TrackProp {
  kind: 'building' | 'tree' | 'mesa' | 'stand' | 'lamp' | 'traffic' | 'cone' | 'tires' | 'barrel' | 'rockpile';
  x: number;
  z: number;
  y?: number;
  s: number;
  lateral: number;
  w: number;
  h: number;
  color: string;
  accent?: string;
}

export type TrackRampKind = 'kicker' | 'tabletop' | 'bridge' | 'whoops';

export interface TrackRamp {
  id: number;
  kind: TrackRampKind;
  s: number;
  idx: number;
  lateral: number;
  halfWidth: number;
  length: number;
  height: number;
  bumps: number;
  x: number;
  z: number;
  baseY: number;
  tx: number;
  tz: number;
  rx: number;
  rz: number;
}

export interface BoostPad {
  id: number;
  x: number;
  z: number;
  y: number;
  slope: number;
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
  baseY: number;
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
  ramps: TrackRamp[];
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

function hashSeedString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1337;
}

export function evaluateRampHeightAt(
  ramp: Pick<TrackRamp, 'kind' | 'length' | 'height' | 'bumps'>,
  along: number
): { h: number; slope: number } {
  const L = ramp.length;
  const halfL = L * 0.5;
  if (along < -halfL || along > halfL) return { h: 0, slope: 0 };
  const u = (along + halfL) / L; // 0 (entry) -> 1 (exit)
  const H = ramp.height;

  if (ramp.kind === 'kicker') {
    // Concave kicker rising to launch lip at u = 0.90, then sharp dropoff
    if (u <= 0.90) {
      const t = u / 0.90;
      const curve = t * t * (1.28 - 0.28 * t);
      const dCurve = t * (2.56 - 0.84 * t);
      return {
        h: H * curve,
        slope: (H * dCurve) / (0.90 * L)
      };
    }
    const fall = 1 - (u - 0.90) / 0.10;
    return {
      h: Math.max(0, H * fall),
      slope: -H / (0.10 * L)
    };
  }

  if (ramp.kind === 'tabletop') {
    if (u < 0.28) {
      const t = u / 0.28;
      const smooth = 0.5 - 0.5 * Math.cos(Math.PI * t);
      const dSmooth = 0.5 * Math.PI * Math.sin(Math.PI * t);
      return {
        h: H * smooth,
        slope: (H * dSmooth) / (0.28 * L)
      };
    }
    if (u <= 0.72) {
      return { h: H, slope: 0 };
    }
    const t = (u - 0.72) / 0.28;
    const smooth = 0.5 + 0.5 * Math.cos(Math.PI * t);
    const dSmooth = -0.5 * Math.PI * Math.sin(Math.PI * t);
    return {
      h: H * smooth,
      slope: (H * dSmooth) / (0.28 * L)
    };
  }

  if (ramp.kind === 'bridge') {
    const val = 0.5 * (1 - Math.cos(2 * Math.PI * u));
    const dVal = Math.PI * Math.sin(2 * Math.PI * u);
    return {
      h: H * val,
      slope: (H * dVal) / L
    };
  }

  // 'whoops' — rhythmic speed rollers
  const bumps = Math.max(2, ramp.bumps || 3);
  const env = Math.sin(Math.PI * u);
  const dEnv = Math.PI * Math.cos(Math.PI * u);
  const wave = 0.5 * (1 - Math.cos(2 * Math.PI * bumps * u));
  const dWave = Math.PI * bumps * Math.sin(2 * Math.PI * bumps * u);
  return {
    h: H * env * wave,
    slope: (H * (dEnv * wave + env * dWave)) / L
  };
}

export function sampleTrackSurface(
  track: TrackWorldData,
  x: number,
  z: number,
  hintIdx = -1
): { roadY: number; surfaceY: number; roadSlope: number; surfaceSlope: number; lateral: number; idx: number; s: number; onRamp: TrackRamp | null } {
  const samps = track.samples;
  const N = track.sampleCount;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  if (hintIdx >= 0) {
    for (let off = -28; off <= 28; off++) {
      const idx = (hintIdx + off + N) % N;
      const dx = x - samps[idx].pos.x;
      const dz = z - samps[idx].pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = idx;
      }
    }
  }
  if (bestDistSq > 1600 || hintIdx < 0) {
    bestDistSq = Infinity;
    for (let i = 0; i < N; i++) {
      const dx = x - samps[i].pos.x;
      const dz = z - samps[i].pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
  }

  const sCurr = samps[bestIdx];
  const sPrev = samps[(bestIdx - 1 + N) % N];
  const sNext = samps[(bestIdx + 1) % N];
  const segLen = Math.max(0.5, track.totalLength / N);
  const dx = x - sCurr.pos.x;
  const dz = z - sCurr.pos.z;
  const alongSeg = dx * sCurr.tangent.x + dz * sCurr.tangent.z;
  const lateral = dx * sCurr.right.x + dz * sCurr.right.z;

  const tFrac = clamp(alongSeg / segLen, -1, 1);
  const roadY = tFrac >= 0
    ? lerp(sCurr.y, sNext.y, tFrac)
    : lerp(sCurr.y, sPrev.y, -tFrac);
  const roadSlope = tFrac >= 0
    ? lerp(sCurr.slope, sNext.slope, tFrac)
    : lerp(sCurr.slope, sPrev.slope, -tFrac);

  let surfaceY = roadY;
  let surfaceSlope = roadSlope;
  let onRamp: TrackRamp | null = null;

  if (track.ramps && track.ramps.length > 0) {
    for (let i = 0; i < track.ramps.length; i++) {
      const ramp = track.ramps[i];
      const rx = x - ramp.x;
      const rz = z - ramp.z;
      const along = rx * ramp.tx + rz * ramp.tz;
      if (Math.abs(along) > ramp.length * 0.52) continue;
      const across = rx * ramp.rx + rz * ramp.rz;
      if (Math.abs(across) > ramp.halfWidth + 0.45) continue;

      const ev = evaluateRampHeightAt(ramp, along);
      const edgeTaper = Math.abs(across) > ramp.halfWidth
        ? clamp(1 - (Math.abs(across) - ramp.halfWidth) / 0.45, 0, 1)
        : 1;
      const candY = roadY + ev.h * edgeTaper;
      if (candY > surfaceY) {
        surfaceY = candY;
        surfaceSlope = roadSlope + ev.slope * edgeTaper;
        onRamp = ramp;
      }
    }
  }

  return {
    roadY,
    surfaceY,
    roadSlope,
    surfaceSlope,
    lateral,
    idx: bestIdx,
    s: bestIdx / N,
    onRamp
  };
}

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x: 0.5 * ((2 * p1.x) + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    z: 0.5 * ((2 * p1.z) + (-p0.z + p2.z) * t + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * t2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * t3)
  };
}

export function buildSplineTrack(
  points: number[][],
  sampleCount = 600,
  elevOpts?: { amplitude: number; seed: number }
): { samples: TrackSample[]; totalLength: number } {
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

  // Smooth C1 periodic elevation profile (y = 0, slope = 0 cleanly at start/finish grid!)
  const elevAmp = elevOpts?.amplitude ?? 12;
  const erng = seededRand(elevOpts?.seed ?? 4242);
  const p1 = erng() * Math.PI * 2;
  const p2 = erng() * Math.PI * 2;
  const p3 = erng() * Math.PI * 2;
  const p4 = erng() * Math.PI * 2;
  const rawY: number[] = [];
  for (let i = 0; i < sampleCount; i++) {
    const s = i / sampleCount;
    // Grid-flattening window guarantees level start/finish & pit exit while carving hills everywhere else
    const win = Math.pow(Math.sin(Math.PI * s), 1.7);
    const wave =
      0.52 +
      0.24 * Math.sin(2 * Math.PI * s + p1) +
      0.22 * Math.cos(4 * Math.PI * s + p2) +
      0.16 * Math.sin(6 * Math.PI * s + p3) +
      0.11 * Math.cos(8 * Math.PI * s + p4);
    const hVal = Math.max(0, win * elevAmp * Math.max(0.08, wave));
    rawY.push(hVal);
  }

  const ds = Math.max(0.5, totalLength / sampleCount);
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

    const yPrev = rawY[(i - 1 + sampleCount) % sampleCount];
    const yNext = rawY[(i + 1) % sampleCount];
    const slope = (yNext - yPrev) / (2 * ds);

    samples.push({
      pos: { x: pCurr.x, z: pCurr.z },
      tangent: tan,
      right,
      curvature: Math.abs(crossY) * 18,
      signedCurvature: crossY * 18,
      s: i / sampleCount,
      y: rawY[i],
      slope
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
  const elevAmp =
    trackDef.theme === 'mountain' ? 20
      : trackDef.theme === 'desert' ? 14
        : trackDef.theme === 'coastal' ? 12
          : 9.5;
  const elevSeed = hashSeedString(String(trackDef.id || 'city'));
  const { samples, totalLength } = buildSplineTrack(trackDef.points, SAMPLE_COUNT, {
    amplitude: elevAmp,
    seed: elevSeed
  });
  const halfW = trackDef.roadWidth * 0.5;
  const shoulder = 3.2;
  const isRain = weather === 'rain';
  const props: TrackProp[] = [];
  const sampleProps: TrackProp[][] = Array.from({ length: SAMPLE_COUNT }, () => []);
  const rng = seededRand(elevSeed);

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

  // Streetlamps seated cleanly at track elevation
  const lampStep = 24;
  for (let i = 0; i < SAMPLE_COUNT; i += lampStep) {
    const samp = samples[i];
    const side = (i / lampStep) % 2 === 0 ? 1 : -1;
    const lat = side * (halfW + 4.2);
    addProp({
      kind: 'lamp',
      x: samp.pos.x + samp.right.x * lat,
      z: samp.pos.z + samp.right.z * lat,
      y: samp.y,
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
        y: samp.y,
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
          const hzIdx = (idx + cIdx + SAMPLE_COUNT) % SAMPLE_COUNT;
          hazards.push({
            kind: 'cone',
            x: baseX + samp.tangent.x * cIdx * 1.6,
            z: baseZ + samp.tangent.z * cIdx * 1.6,
            y: samples[hzIdx].y,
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
          y: samp.y,
          s: idx / SAMPLE_COUNT,
          lateral: lat,
          w: spec.w,
          h: spec.h,
          color: kind === 'tires' ? '#1c1917' : kind === 'barrel' ? '#ea580c' : '#6b7280'
        });
      }
    }

  // On-track Jump Ramps, Tabletops, Sky Arch Bridges & Rhythm Whoops
  const ramps: TrackRamp[] = [];
  const rampSlots: Array<{ targetS: number; kind: TrackRampKind }> = [
    { targetS: 0.16, kind: 'kicker' },
    { targetS: 0.30, kind: 'tabletop' },
    { targetS: 0.45, kind: 'bridge' },
    { targetS: 0.60, kind: 'whoops' },
    { targetS: 0.75, kind: 'kicker' },
    { targetS: 0.84, kind: 'tabletop' }
  ];
  for (let rI = 0; rI < rampSlots.length; rI++) {
    const slot = rampSlots[rI];
    const centerIdx = Math.floor(slot.targetS * SAMPLE_COUNT) % SAMPLE_COUNT;
    let bestIdx = centerIdx;
    let bestCurv = Infinity;
    for (let shift = -20; shift <= 20; shift++) {
      const candIdx = (centerIdx + shift + SAMPLE_COUNT) % SAMPLE_COUNT;
      const candS = candIdx / SAMPLE_COUNT;
      if (candS < 0.09 || candS > 0.86) continue;
      // Score lower curvature sections so ramps sit cleanly on fast straightaways/sweepers
      const localMaxCurv = Math.max(
        samples[candIdx].curvature,
        samples[(candIdx - 3 + SAMPLE_COUNT) % SAMPLE_COUNT].curvature,
        samples[(candIdx + 3) % SAMPLE_COUNT].curvature
      );
      if (localMaxCurv < bestCurv) {
        bestCurv = localMaxCurv;
        bestIdx = candIdx;
      }
    }
    const samp = samples[bestIdx];
    const kind = slot.kind;
    const laneChoices = [0, -halfW * 0.25, halfW * 0.25];
    const lateral = (kind === 'bridge' || kind === 'whoops')
      ? 0
      : laneChoices[(rI + (elevSeed % 3)) % laneChoices.length];
    const halfWidth = kind === 'bridge'
      ? halfW * 0.72
      : kind === 'whoops'
        ? halfW * 0.62
        : kind === 'tabletop'
          ? Math.min(halfW * 0.56, 5.2)
          : Math.min(halfW * 0.44, 4.2);
    const length = kind === 'bridge'
      ? 34
      : kind === 'tabletop'
        ? 28
        : kind === 'whoops'
          ? 26
          : 15;
    const height = kind === 'bridge'
      ? 3.4
      : kind === 'tabletop'
        ? 2.85
        : kind === 'whoops'
          ? 1.05
          : 2.65;
    const ramp: TrackRamp = {
      id: ramps.length,
      kind,
      s: bestIdx / SAMPLE_COUNT,
      idx: bestIdx,
      lateral,
      halfWidth,
      length,
      height,
      bumps: kind === 'whoops' ? 3 : 1,
      x: samp.pos.x + samp.right.x * lateral,
      z: samp.pos.z + samp.right.z * lateral,
      baseY: samp.y,
      tx: samp.tangent.x,
      tz: samp.tangent.z,
      rx: samp.right.x,
      rz: samp.right.z
    };
    ramps.push(ramp);
  }

  // Filter out any hazards that collide with a ramp footprint
  for (let hI = hazards.length - 1; hI >= 0; hI--) {
    const eh = hazards[hI];
    const clashRamp = ramps.some((rp) => {
      const dx = eh.x - rp.x;
      const dz = eh.z - rp.z;
      const along = dx * rp.tx + dz * rp.tz;
      const across = dx * rp.rx + dz * rp.rz;
      return Math.abs(along) < rp.length * 0.65 + 4 && Math.abs(across) < rp.halfWidth + 2.2;
    });
    if (clashRamp) hazards.splice(hI, 1);
  }

  // On-track Boost Pads & Coin Pickups (including launch pads before kickers + floating sky coins!)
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
      for (const rp of ramps) {
        const dx = px - rp.x;
        const dz = pz - rp.z;
        const along = dx * rp.tx + dz * rp.tz;
        const across = dx * rp.rx + dz * rp.rz;
        if (Math.abs(along) < rp.length * 0.55 + 4 && Math.abs(across) < rp.halfWidth + 2.2) {
          clash = true;
          break;
        }
      }
      if (clash) continue;
      boostPads.push({
        id: boostPads.length,
        x: px,
        z: pz,
        y: samp.y,
        slope: samp.slope,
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

  // Place launch boost pads directly ahead of kicker jumps for arcade mega-air!
  for (const rp of ramps) {
    if (rp.kind !== 'kicker') continue;
    const approachDist = rp.length * 0.5 + 5.5;
    const px = rp.x - rp.tx * approachDist;
    const pz = rp.z - rp.tz * approachDist;
    const roadY = samples[rp.idx].y - samples[rp.idx].slope * approachDist;
    boostPads.push({
      id: boostPads.length,
      x: px,
      z: pz,
      y: Math.max(0, roadY),
      slope: samples[rp.idx].slope,
      s: rp.s,
      idx: rp.idx,
      lateral: rp.lateral,
      tx: rp.tx,
      tz: rp.tz,
      rx: rp.rx,
      rz: rp.rz,
      w: Math.min(3.5, rp.halfWidth * 1.3),
      len: 7.2,
      activeFlash: 0
    });
  }

  const coinPickups: CoinPickup[] = [];
  // 1) Aerial coin arcs floating high above kickers, tabletops, and bridges!
  for (const rp of ramps) {
    if (rp.kind === 'whoops') continue;
    const arcCount = rp.kind === 'kicker' ? 3 : 3;
    for (let k = 0; k < arcCount; k++) {
      const along = rp.kind === 'kicker'
        ? rp.length * 0.5 + 3.5 + k * 4.8
        : (k - 1) * 5.2;
      const arcBoost = rp.kind === 'kicker'
        ? (rp.height + 1.4 + Math.sin(((k + 0.5) / arcCount) * Math.PI) * 1.4)
        : (rp.height + 0.9);
      const cx = rp.x + rp.tx * along;
      const cz = rp.z + rp.tz * along;
      const approxY = Math.max(0, rp.baseY + samples[rp.idx].slope * along) + arcBoost;
      coinPickups.push({
        id: coinPickups.length,
        x: cx,
        z: cz,
        baseY: approxY,
        s: rp.s,
        lateral: rp.lateral,
        value: 75,
        collected: false,
        respawnTimer: 0,
        phase: (rp.id * 3 + k) * 0.5
      });
    }
  }

  // 2) Road gold coin lines
  const coinClusters = 5;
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
      for (const rp of ramps) {
        const dx = cx - rp.x;
        const dz = cz - rp.z;
        const along = dx * rp.tx + dz * rp.tz;
        const across = dx * rp.rx + dz * rp.rz;
        if (Math.abs(along) < rp.length * 0.55 + 3 && Math.abs(across) < rp.halfWidth + 1.8) {
          clash = true;
          break;
        }
      }
      if (clash) continue;
      coinPickups.push({
        id: coinPickups.length,
        x: cx,
        z: cz,
        baseY: samp.y + 1.05,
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
    ramps,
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
  bike3d: DirtBike3DRenderer;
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
  smoothCamY: number | null = null;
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
    this.bike3d = new DirtBike3DRenderer();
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
    this.bike3d.resize(this.width, this.height, this.dpr);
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

    const isBike = carDef?.bodyType === 'dirtbike';
    const color = (custom && custom.color) || carDef.defaultColor;
    const spoiler = (custom && custom.spoiler) || 'street';
    const wheels = (custom && custom.wheels) || '5spoke';

    if (isBike) {
      // Dark architectural Autoshow Studio Backdrop + overhead softbox strip + 3D Bike Turntable
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#07090d');
      bg.addColorStop(0.56, '#141925');
      bg.addColorStop(0.62, '#1b202c');
      bg.addColorStop(1, '#06080c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const lg = ctx.createLinearGradient(0, H * 0.06, 0, H * 0.16);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(248,250,252,0.75)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = lg;
      ctx.fillRect(W * 0.24, H * 0.08, W * 0.52, H * 0.05);

      if (this.bike3d.available) {
        this.bike3d.renderBikeStudio(ctx, W, H, carDef, custom, weather, orbitYaw, orbitDist, isMenu, nowSec, orbitPitch);
      } else {
        this.drawDirtBikeFallback(W * (isMenu && W >= 960 ? 0.62 : 0.5), H * 0.72, Math.min(H * 0.16, W * 0.24), color, false, false, false, '');
      }

      if (!isMenu && W > 960) {
        const rimLabel = wheels === '5spoke' ? 'BRUSHED ALLOY' : wheels === 'mesh' ? 'GOLD EXCEL' : wheels === 'deep' ? 'CRIMSON PRO' : 'STEALTH CARBON';
        const kitLabel = spoiler === 'none' ? 'STOCK ENDURO' : spoiler === 'street' ? 'FACTORY MX' : spoiler === 'gt' ? 'DUAL EXHAUST + GUARDS' : 'BAJA RALLY';
        ctx.save();
        ctx.fillStyle = 'rgba(248, 250, 252, 0.86)';
        ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
        ctx.shadowBlur = 8;
        ctx.font = '700 11px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`360° MOTO STUDIO   ·   ${kitLabel}   ·   ${rimLabel}`, W * 0.5, H - 72);
        ctx.restore();
      }
    } else {
      const carClass = getCarClassFromBodyType(carDef?.bodyType);
      const studioKey =
        carClass === 'muscle'
          ? 'studio_muscle'
          : carClass === 'hyper'
            ? 'studio_hyper'
            : 'studio_gt';

      const studioImg = this.getStudioShowcaseImage(studioKey, color);

      const yawDelta = Math.atan2(Math.sin(orbitYaw - 0.8), Math.cos(orbitYaw - 0.8));
      const rearBlend = !isMenu ? clamp((Math.abs(yawDelta) - 0.75) / 0.45, 0, 1) : 0;

      if (studioImg && rearBlend < 0.99) {
        const iw = studioImg.width;
        const ih = studioImg.height;
        const isPortrait = W < H * 0.95;
        const coverScale = Math.max(W / iw, H / ih);
        const containScale = Math.min(W / iw, H / ih);
        const baseScale = isPortrait ? Math.max(coverScale * 0.58, containScale * 1.18) : coverScale;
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
        const dx = (W - dw) * 0.5 + panX + (isMenu && W >= 960 ? W * 0.08 : 0);
        const dy = (H - dh) * 0.5 - panY + (isPortrait && !isMenu ? -H * 0.04 : 0);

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
        const unitScale = Math.min(H * 0.175, W * 0.22) * scaleZoom;
        this.drawRearCarSprite(
          W * 0.5,
          H * (W <= 960 ? 0.62 : 0.72),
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

      if (!isMenu && W > 960) {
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
    ghostCar: { x: number; y?: number; z: number; h: number; color: string } | null;
    smokeData: any[];
    cameraMode: number; // 0 = Real Chase, 1 = Real Cockpit POV, 2 = Aerial Drone 3D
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

    // Stamp realistic rubber skid marks into 3D asphalt during drifts / hard braking (only when grounded!)
    if (this.world3d.available && !params.isPhoto) {
      this.skidTick++;
      if (this.skidTick % 2 === 0) {
        for (let i = 0; i < params.cars.length; i++) {
          const c = params.cars[i];
          if (!c.airborne && (c.drifting || (c.braking && Math.abs(c.speed) > 28)) && Math.abs(c.speed) > 10) {
            this.world3d.addSkidMark(c.x, c.y || 0, c.z, c.heading, c.drifting ? 0.85 : 0.45, c.carDef?.bodyType === 'dirtbike');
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

    ctx.restore();
  }

  private renderPhotorealistic3DChaseOrCockpit(
    params: {
      track: TrackWorldData;
      player: any;
      cars: any[];
      remotes: Map<string, any>;
      ghostCar: { x: number; y?: number; z: number; h: number; color: string } | null;
      smokeData: any[];
      cameraMode: number;
      isPhoto: boolean;
      photoFov: number;
      orbitYaw: number;
      orbitPitch?: number;
      orbitDist: number;
      keys: { brake: boolean; drift: boolean; left: boolean; right: boolean };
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
    const playerIsBike = player.carDef?.bodyType === 'dirtbike';

    const bgKey =
      track.def.theme === 'desert' ? 'bg_desert'
        : track.def.theme === 'mountain' ? 'bg_mountain'
          : track.def.theme === 'coastal' ? 'bg_coastal' : 'bg_city';
    const bgImg = this.rawImages[bgKey] || null;

    // 1. TRUE 3D CAMERA POSE (Dynamic speed FOV + hill/ramp elevation + weight transfer + bike lean)
    const currentYaw = this.smoothCamYaw ?? player.heading;
    const nextYaw = dampAngle(currentYaw, player.heading, 14, 1 / 60);
    this.smoothCamYaw = nextYaw;

    const playerY = Number(player.y || 0);
    const playerSurf = sampleTrackSurface(track, player.x, player.z, player.trackIdx ?? -1);
    const playerGroundY = player.groundY ?? playerSurf.surfaceY;
    const targetCamBaseY = isCockpit ? playerY : lerp(playerGroundY, playerY, 0.72);
    const smoothBaseY = this.smoothCamY === null ? targetCamBaseY : damp(this.smoothCamY, targetCamBaseY, isCockpit ? 18 : 11, 1 / 60);
    this.smoothCamY = smoothBaseY;

    const isBoosted = Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0);
    const speedNorm = clamp(Math.abs(player.speed || 0) / 86, 0, 1);
    const aspect = Math.max(0.35, W / Math.max(1, H));
    const isPortrait = aspect < 0.95;
    const portraitFovBoost = aspect < 1.1 ? clamp((1.1 - aspect) * 30, 0, 21) : 0;
    const targetFov = params.isPhoto
      ? clamp(params.photoFov + portraitFovBoost * 0.65, 26, 92)
      : isCockpit
        ? (playerIsBike ? 64 : 56) + speedNorm * 8 + (isBoosted ? 6 : 0) + portraitFovBoost * 0.65
        : 52 + speedNorm * 9 + (isBoosted ? 7 : 0) + portraitFovBoost;
    this.smoothFov = damp(this.smoothFov, targetFov, 7, 1 / 60);

    const targetRoll = params.isPhoto
      ? 0
      : playerIsBike
        ? clamp(-(player.leanVisual || 0) * (isCockpit ? 0.42 : 0.16), -0.22, 0.22)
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
      const dist = clamp(params.orbitDist * (isPortrait ? 1.18 : 1), 4.2, 18);
      camYaw = params.orbitYaw;
      const horiz = Math.cos(pitch) * dist;
      camY = playerY + 0.85 + Math.sin(pitch) * dist;
      camX = player.x - Math.sin(camYaw) * horiz;
      camZ = player.z - Math.cos(camYaw) * horiz;
      lookX = player.x;
      lookY = playerY + 0.95;
      lookZ = player.z;
    } else if (isCockpit) {
      camYaw = player.heading;
      const roadVib = player.airborne ? 0 : Math.sin(nowSec * 36) * Math.min(0.025, speedNorm * 0.025);
      const fwdOff = playerIsBike ? 0.34 : 0.55;
      camX = player.x + Math.sin(camYaw) * fwdOff;
      camZ = player.z + Math.cos(camYaw) * fwdOff;
      camY = playerY + (playerIsBike ? 1.62 : 1.54) + roadVib;
      lookX = camX + Math.sin(camYaw) * 42;
      lookZ = camZ + Math.cos(camYaw) * 42;
      const aheadSurf = sampleTrackSurface(track, camX + Math.sin(camYaw) * 24, camZ + Math.cos(camYaw) * 24, player.trackIdx ?? -1);
      const cockpitPitchShift = clamp((player.pitchVisual || 0) * 14, -7.5, 9.5);
      lookY = lerp(playerY, aheadSurf.roadY, 0.65) + (playerIsBike ? 0.72 : 0.65) + cockpitPitchShift;
    } else {
      const driftOffset = clamp((player.latSpeedVisual || 0) * 1.6, -0.09, 0.09);
      camYaw = nextYaw + driftOffset;
      const airScale = player.airborne ? 1 + clamp((playerY - playerGroundY) * 0.04, 0, 0.16) : 1;
      const camDist = ((playerIsBike ? 5.1 : 6.2) + speedNorm * 0.45 + (isBoosted ? 0.52 : 0)) * (isPortrait ? 1.14 : 1) * airScale;
      const roadVib = player.airborne ? 0 : Math.sin(nowSec * 32) * Math.min(0.03, speedNorm * 0.03);
      camX = player.x - Math.sin(camYaw) * camDist;
      camZ = player.z - Math.cos(camYaw) * camDist;
      const behindSurf = sampleTrackSurface(track, camX, camZ, player.trackIdx ?? -1);
      const minClearY = Math.max(smoothBaseY, behindSurf.roadY + 0.6 - (playerIsBike ? 2.12 : 2.38));
      camY = minClearY + (playerIsBike ? 2.12 : 2.38) + (isPortrait ? 0.34 : 0) + roadVib;
      lookX = player.x + Math.sin(camYaw) * 28;
      lookZ = player.z + Math.cos(camYaw) * 28;
      const aheadSurf = sampleTrackSurface(track, player.x + Math.sin(camYaw) * 20, player.z + Math.cos(camYaw) * 20, player.trackIdx ?? -1);
      lookY = lerp(smoothBaseY, aheadSurf.roadY, 0.45) + (playerIsBike ? 1.08 : 1.25);
    }

    // 2. RENDER PHOTOREALISTIC 3D WEBGL PBR WORLD
    if (this.world3d.available) {
      this.world3d.ensureTrackBuilt(track, bgImg);
      this.world3d.renderWorld(
        track,
        { camX, camY, camZ, lookX, lookY, lookZ, fovDeg: this.smoothFov, rollRad: this.smoothRoll },
        player.x,
        playerY,
        player.z,
        player.heading,
        nowSec,
        playerIsBike
      );
      ctx.drawImage(this.world3d.renderer.domElement, 0, 0, W, H);
    }

    // 3. COMPOSITE PHOTOREALISTIC VEHICLES & VOLUMETRIC SMOKE / RAIN SPRAY IN EXACT 3D CAMERA SPACE
    const drawList: Array<{ z: number; fn: () => void }> = [];

    const oppList: Array<{
      x: number;
      y: number;
      groundY: number;
      z: number;
      h: number;
      color: string;
      name: string;
      carClass: CarClassKey;
      isBike: boolean;
      lean: number;
      pitch: number;
      steer: number;
      wheelSpin: number;
      isGhost?: boolean;
      braking?: boolean;
      nitroActive?: boolean;
      drifting?: boolean;
      speed?: number;
      showTag?: boolean;
      spoiler?: string;
      wheels?: string;
      roll?: number;
    }> = [];

    cars.forEach((c) => {
      if (c === player) return;
      const cy = Number(c.y || 0);
      const cg = c.groundY ?? sampleTrackSurface(track, c.x, c.z, c.trackIdx ?? -1).surfaceY;
      oppList.push({
        x: c.x,
        y: cy,
        groundY: cg,
        z: c.z,
        h: c.heading,
        color: c.colorHex || c.carDef.defaultColor,
        name: c.name,
        carClass: getCarClassFromBodyType(c.carDef?.bodyType),
        isBike: c.carDef?.bodyType === 'dirtbike',
        lean: c.leanVisual || 0,
        pitch: c.pitchVisual || 0,
        steer: c.steerVisual || 0,
        wheelSpin: c.wheelSpin || 0,
        braking: c.braking,
        nitroActive: Boolean(c.nitroActive || (c.boostPadTimer || 0) > 0),
        drifting: Boolean(c.drifting),
        speed: Math.abs(c.speed || 0),
        showTag: false,
        spoiler: c.spoiler || 'street',
        wheels: c.wheels || '5spoke',
        roll: clamp(c.latSpeedVisual || 0, -0.045, 0.045)
      });
    });

    remotes.forEach((r) => {
      const rSurf = sampleTrackSurface(track, r.x, r.z, r.trackIdx ?? -1);
      const ry = Number(r.y ?? rSurf.surfaceY);
      oppList.push({
        x: r.x,
        y: ry,
        groundY: rSurf.surfaceY,
        z: r.z,
        h: r.heading,
        color: r.colorHex || r.carDef.defaultColor,
        name: r.name,
        carClass: getCarClassFromBodyType(r.carDef?.bodyType),
        isBike: r.carDef?.bodyType === 'dirtbike',
        lean: clamp((r.targetSteer || 0) * 0.42, -0.5, 0.5),
        pitch: r.nitroActive ? 0.14 : r.braking ? -0.10 : clamp(rSurf.surfaceSlope * 0.85, -0.25, 0.25),
        steer: r.steerVisual || 0,
        wheelSpin: nowSec * Math.max(8, Math.abs(r.speed || 35) * 0.9),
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
      const gSurf = sampleTrackSurface(track, ghostCar.x, ghostCar.z);
      oppList.push({
        x: ghostCar.x,
        y: typeof ghostCar.y === 'number' ? ghostCar.y : gSurf.surfaceY,
        groundY: gSurf.surfaceY,
        z: ghostCar.z,
        h: ghostCar.h,
        color: '#06b6d4',
        name: 'GHOST',
        carClass: getCarClassFromBodyType(player.carDef?.bodyType),
        isBike: playerIsBike,
        lean: 0,
        pitch: clamp(gSurf.surfaceSlope * 0.85, -0.25, 0.25),
        steer: 0,
        wheelSpin: nowSec * 14,
        spoiler: player.spoiler || 'street',
        wheels: player.wheels || '5spoke',
        isGhost: true
      });
    }

    if (params.isPhoto) {
      oppList.push({
        x: player.x,
        y: playerY,
        groundY: playerGroundY,
        z: player.z,
        h: player.heading,
        color: player.colorHex || player.carDef.defaultColor,
        name: '',
        carClass: getCarClassFromBodyType(player.carDef?.bodyType),
        isBike: playerIsBike,
        lean: player.leanVisual || 0,
        pitch: player.pitchVisual || 0,
        steer: player.steerVisual || 0,
        wheelSpin: player.wheelSpin || 0,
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
      const proj = this.world3d.projectWorldPoint(opp.x, opp.y, opp.z);
      if (!proj.visible || proj.depth > 250 || proj.sx < -280 || proj.sx > W + 280) continue;
      const gProj = this.world3d.projectWorldPoint(opp.x, opp.groundY, opp.z);
      const airGapPx = Math.max(0, gProj.sy - proj.sy);
      const oppAirH = Math.max(0, opp.y - opp.groundY);

      let yawDiff = opp.h - camYaw;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;

      // Distance atmospheric haze matching 3D fog
      const fogFade = clamp((proj.depth - 55) / 210, 0, 0.55);

      drawList.push({
        z: proj.depth,
        fn: () => {
          // Wet rain tire spray mist behind moving opponent vehicles (grounded)
          if (isRain && !opp.isGhost && oppAirH < 0.25 && (opp.speed || 0) > 18 && proj.depth < 95) {
            this.drawRainSpray(gProj.sx, gProj.sy, gProj.scalePxPerMeter, clamp((opp.speed || 0) / 70, 0.2, 1), opp.isBike);
          }

          if (opp.isBike) {
            ctx.save();
            if (fogFade > 0.02) ctx.globalAlpha = 1 - fogFade * 0.35;
            const shScale = gProj.scalePxPerMeter * Math.max(0.45, 1 - oppAirH * 0.08);
            this.drawBikeGroundShadow(gProj.sx, gProj.sy, shScale, !!opp.braking && oppAirH < 0.2, !!opp.isGhost, isRain || isNight);
            if (this.bike3d.available) {
              const bikeState: BikeRenderState = {
                x: opp.x,
                y: opp.y,
                z: opp.z,
                heading: opp.h,
                lean: opp.lean,
                pitch: opp.pitch,
                steer: opp.steer,
                wheelSpin: opp.wheelSpin,
                colorHex: opp.color,
                wheelStyle: opp.wheels || '5spoke',
                kitStyle: opp.spoiler || 'street',
                braking: !!opp.braking,
                nitroActive: !!opp.nitroActive,
                isGhost: !!opp.isGhost,
                isNight,
                isRain,
                isSunset
              };
              this.bike3d.renderBikeInRace(this.world3d.camera, ctx, W, H, bikeState, nowSec);
            } else {
              this.drawDirtBikeFallback(proj.sx, proj.sy, proj.scalePxPerMeter, opp.color, !!opp.isGhost, !!opp.braking, !!opp.nitroActive, '');
            }
            if (opp.showTag && opp.name && proj.scalePxPerMeter > 10) {
              const tagY = proj.sy - proj.scalePxPerMeter * 1.95 - 16;
              ctx.fillStyle = 'rgba(8, 10, 16, 0.78)';
              ctx.fillRect(proj.sx - 48, tagY - 10, 96, 20);
              ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
              ctx.strokeRect(proj.sx - 48, tagY - 10, 96, 20);
              ctx.fillStyle = '#f8fafc';
              ctx.font = '700 11px system-ui, sans-serif';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(opp.name.slice(0, 14), proj.sx, tagY);
            }
            ctx.restore();
            return;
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
            (isRain || isNight) && oppAirH < 0.2,
            opp.carClass,
            weather,
            airGapPx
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

    // 5. FOREGROUND PLAYER VEHICLE (Chase) OR REAL-LIFE COCKPIT / HANDLEBAR POV
    if (params.isPhoto) return;

    const steerRoll =
      (params.keys.right ? 0.032 : params.keys.left ? -0.032 : 0) +
      clamp(player.latSpeedVisual || 0, -0.045, 0.045);
    const bounce = Math.sin(nowSec * 36) * Math.min(2.2, Math.abs(player.speed || 0) * 0.025);

    if (isCockpit) {
      if (playerIsBike) {
        this.drawBikeHandlebarPOV(W, H, player, params.keys, isNight, isSunset, isRain, nowSec, bounce);
      } else {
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
      }
    } else if (playerIsBike) {
      const pProj = this.world3d.projectWorldPoint(player.x, playerY, player.z);
      const pgProj = this.world3d.projectWorldPoint(player.x, playerGroundY, player.z);
      const airH = Math.max(0, playerY - playerGroundY);
      const bikeX = clamp(pProj.sx, W * 0.35, W * 0.65);
      const bikeY = clamp(pProj.sy, H * (player.airborne ? 0.45 : isPortrait ? 0.66 : 0.72), H * (isPortrait ? 0.78 : 0.88)) + (player.airborne ? 0 : bounce * 0.5);
      const gShadowY = clamp(pgProj.sy, H * (isPortrait ? 0.66 : 0.72), H * (isPortrait ? 0.86 : 0.93));
      const baseScale = Math.min(H, W * 1.28);
      const pScale = clamp(pProj.scalePxPerMeter || (baseScale * 0.175), baseScale * 0.12, baseScale * 0.25);
      const isBraking = params.keys.brake || params.keys.drift;
      const pColor = player.colorHex || player.carDef.defaultColor;

      if (isRain && !player.airborne && speedNorm > 0.18) {
        this.drawRainSpray(bikeX, bikeY, pScale, speedNorm, true);
      }

      if (player.drifting && !player.airborne) {
        for (let puff = 0; puff < 3; puff++) {
          const sx = bikeX + (Math.random() - 0.5) * 14;
          const sy = bikeY - pScale * (0.08 + puff * 0.15);
          const r = pScale * (0.36 + puff * 0.22);
          const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
          sg.addColorStop(0, isNight ? 'rgba(180, 195, 215, 0.30)' : 'rgba(236, 240, 246, 0.44)');
          sg.addColorStop(1, 'rgba(226, 232, 240, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.arc(sx, sy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      this.drawBikeGroundShadow(bikeX, gShadowY, pScale * Math.max(0.45, 1 - airH * 0.08), isBraking && airH < 0.2, false, (isRain || isNight) && airH < 0.2);
      if (this.bike3d.available) {
        const bikeState: BikeRenderState = {
          x: player.x,
          y: playerY,
          z: player.z,
          heading: player.heading,
          lean: player.leanVisual || 0,
          pitch: player.pitchVisual || 0,
          steer: player.steerVisual || 0,
          wheelSpin: player.wheelSpin || 0,
          colorHex: pColor,
          wheelStyle: player.wheels || '5spoke',
          kitStyle: player.spoiler || 'street',
          braking: isBraking,
          nitroActive: isBoosted,
          isGhost: false,
          isNight,
          isRain,
          isSunset
        };
        this.bike3d.renderBikeInRace(this.world3d.camera, ctx, W, H, bikeState, nowSec);
      } else {
        this.drawDirtBikeFallback(bikeX, bikeY, pScale, pColor, false, isBraking, isBoosted, '');
      }
    } else {
      const pProj = this.world3d.projectWorldPoint(player.x, playerY, player.z);
      const pgProj = this.world3d.projectWorldPoint(player.x, playerGroundY, player.z);
      const airH = Math.max(0, playerY - playerGroundY);
      const carX = clamp(pProj.sx, W * 0.35, W * 0.65) + (params.keys.left ? -10 : params.keys.right ? 10 : 0);
      const airScreenLift = clamp(pgProj.sy - pProj.sy, 0, H * 0.32);
      const groundCarY = clamp(pgProj.sy, H * (isPortrait ? 0.72 : 0.84), H * (isPortrait ? 0.81 : 0.925));
      const carY = (player.airborne ? groundCarY - airScreenLift : clamp(pProj.sy, H * (isPortrait ? 0.72 : 0.84), H * (isPortrait ? 0.81 : 0.925)) + bounce);
      const baseScale = Math.min(H, W * 1.28);
      const pScale = clamp(pProj.scalePxPerMeter || (baseScale * 0.175), baseScale * 0.12, baseScale * 0.25);
      const isBraking = params.keys.brake || params.keys.drift;
      const pColor = player.colorHex || player.carDef.defaultColor;
      const pClass = getCarClassFromBodyType(player.carDef?.bodyType);

      // Rain water-spray rooster tails kicked up behind rear tires (only when on track)
      if (isRain && !player.airborne && speedNorm > 0.18) {
        this.drawRainSpray(carX, carY, pScale, speedNorm);
      }

      // Billowing multi-puff tire smoke behind rear wheels when drifting
      if (player.drifting && !player.airborne) {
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
        player.airborne ? 0 : bounce,
        player.spoiler || 'street',
        player.wheels || '5spoke',
        (isRain || isNight) && airH < 0.2,
        pClass,
        weather,
        airScreenLift
      );
    }

    // 6. CINEMATIC OPTICAL LENS VIGNETTE & SUBTLE HIGH-SPEED PERIPHERAL BLUR (No cartoon anime lines!)
    const vigAlpha = 0.28 + speedNorm * 0.18 + (isBoosted ? 0.14 : 0);
    const vig = ctx.createRadialGradient(W * 0.5, H * 0.52, Math.min(W, H) * 0.34, W * 0.5, H * 0.52, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.72, `rgba(6, 10, 18, ${vigAlpha * 0.35})`);
    vig.addColorStop(1, `rgba(4, 7, 14, ${vigAlpha})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);

    // Subtle chromatic nitro surge rim glow on screen edges when boosting
    if (isBoosted) {
      const nVig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.42, W * 0.5, H * 0.5, Math.max(W, H) * 0.76);
      nVig.addColorStop(0, 'rgba(0, 229, 255, 0)');
      nVig.addColorStop(1, 'rgba(0, 185, 255, 0.12)');
      ctx.fillStyle = nVig;
      ctx.fillRect(0, 0, W, H);
    }
  }

  private drawBikeGroundShadow(cx: number, baseY: number, scale: number, braking: boolean, isGhost: boolean, wetAsphalt: boolean) {
    if (isGhost || scale < 4) return;
    const ctx = this.ctx;
    ctx.save();
    const shW = Math.max(10, scale * 0.62);
    const shH = Math.max(3, scale * 0.22);
    const outer = ctx.createRadialGradient(cx, baseY, shW * 0.1, cx, baseY, shW);
    outer.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
    outer.addColorStop(0.6, 'rgba(0, 0, 0, 0.32)');
    outer.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = outer;
    ctx.beginPath();
    ctx.ellipse(cx, baseY, shW, shH, 0, 0, Math.PI * 2);
    ctx.fill();

    if (braking || wetAsphalt) {
      const alpha = braking ? (wetAsphalt ? 0.45 : 0.22) : 0.14;
      const rg = ctx.createRadialGradient(cx, baseY + shH * 0.3, 1, cx, baseY + shH * 0.3, shW * 0.75);
      rg.addColorStop(0, `rgba(255, 38, 48, ${alpha})`);
      rg.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.ellipse(cx, baseY + shH * 0.3, shW * 0.75, shH * 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDirtBikeFallback(
    cx: number,
    baseY: number,
    scale: number,
    colorHex: string,
    isGhost: boolean,
    braking: boolean,
    nitroActive: boolean,
    tag: string
  ) {
    const ctx = this.ctx;
    const h = clamp(scale * 1.65, 16, 360);
    const w = h * 0.44;
    ctx.save();
    ctx.translate(cx, baseY);
    if (isGhost) ctx.globalAlpha = 0.55;
    // Rear tire
    ctx.fillStyle = isGhost ? '#22d3ee' : '#18181b';
    ctx.beginPath();
    ctx.roundRect(-w * 0.14, -h * 0.46, w * 0.28, h * 0.46, 4);
    ctx.fill();
    // Fender + body + rider silhouette
    ctx.fillStyle = isGhost ? '#06b6d4' : colorHex;
    ctx.beginPath();
    ctx.roundRect(-w * 0.28, -h * 0.72, w * 0.56, h * 0.32, 6);
    ctx.fill();
    // Rider jersey + helmet
    ctx.fillStyle = isGhost ? '#67e8f9' : '#1e293b';
    ctx.beginPath();
    ctx.roundRect(-w * 0.38, -h * 0.92, w * 0.76, h * 0.30, 8);
    ctx.fill();
    ctx.fillStyle = isGhost ? '#a5f3fc' : colorHex;
    ctx.beginPath();
    ctx.arc(0, -h * 0.98, w * 0.22, 0, Math.PI * 2);
    ctx.fill();
    if (braking && !isGhost) {
      ctx.fillStyle = '#ff2a55';
      ctx.fillRect(-w * 0.16, -h * 0.55, w * 0.32, h * 0.05);
    }
    if (nitroActive && !isGhost) {
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(w * 0.22, -h * 0.42, w * 0.10, 0, Math.PI * 2);
      ctx.fill();
    }
    if (tag) {
      ctx.fillStyle = 'rgba(8, 10, 16, 0.78)';
      ctx.fillRect(-44, -h - 24, 88, 18);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag.slice(0, 14), 0, -h - 15);
    }
    ctx.restore();
  }

  private drawBikeHandlebarPOV(
    W: number,
    H: number,
    player: any,
    keys: { brake: boolean; drift: boolean; left: boolean; right: boolean },
    isNight: boolean,
    isSunset: boolean,
    isRain: boolean,
    _nowSec: number,
    bounce: number
  ) {
    const ctx = this.ctx;
    const color = player.colorHex || player.carDef?.defaultColor || '#22c55e';
    const kit = player.spoiler || 'street';
    const wheelStyle = player.wheels || '5spoke';
    const lean = player.leanVisual || 0;
    const steer = player.steerVisual || 0;
    const barW = Math.min(W * 0.88, H * 1.48);
    const pivX = W * 0.5;
    const pivY = H * 0.86 + bounce;

    // Subtle MX helmet goggles tint rim around outer edges
    const rim = ctx.createRadialGradient(W * 0.5, H * 0.48, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, Math.max(W, H) * 0.76);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(0.75, isNight ? 'rgba(6, 12, 24, 0.16)' : isSunset ? 'rgba(255, 165, 95, 0.08)' : isRain ? 'rgba(148, 163, 184, 0.08)' : 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(5, 7, 11, 0.72)');
    ctx.fillStyle = rim;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    ctx.translate(pivX, pivY);
    ctx.rotate(lean * 0.36 + steer * 0.14);

    // 1. Baja Rally Windscreen (when 'ducktail' rally kit selected)
    if (kit === 'ducktail') {
      const wsG = ctx.createLinearGradient(0, -H * 0.34, 0, -H * 0.08);
      wsG.addColorStop(0, 'rgba(186, 230, 253, 0.20)');
      wsG.addColorStop(1, 'rgba(15, 23, 42, 0.45)');
      ctx.fillStyle = wsG;
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.42)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-barW * 0.16, -H * 0.33, barW * 0.32, H * 0.24, 18);
      ctx.fill();
      ctx.stroke();
    }

    // 2. High Front MX Fender peeking ahead below bars
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-barW * 0.075, -H * 0.03);
    ctx.lineTo(-barW * 0.045, -H * 0.145);
    ctx.lineTo(barW * 0.045, -H * 0.145);
    ctx.lineTo(barW * 0.075, -H * 0.03);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(-barW * 0.015, -H * 0.14, barW * 0.03, H * 0.10);

    // 3. Wrap-Around Handguards (on 'gt' and 'ducktail' kits)
    if (kit === 'gt' || kit === 'ducktail') {
      for (const side of [-1, 1]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(side === -1 ? -barW * 0.46 : barW * 0.28, -H * 0.065, barW * 0.18, H * 0.075, 10);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }

    // 4. Forged Fork Caps & CNC Triple Clamp
    const forkCol = wheelStyle === 'mesh' ? '#f59e0b' : wheelStyle === 'deep' ? '#ef4444' : wheelStyle === 'aero' ? '#334155' : '#94a3b8';
    ctx.fillStyle = '#181c24';
    ctx.beginPath();
    ctx.roundRect(-barW * 0.15, -H * 0.045, barW * 0.30, H * 0.11, 10);
    ctx.fill();
    for (const side of [-1, 1]) {
      ctx.fillStyle = forkCol;
      ctx.beginPath();
      ctx.arc(side * barW * 0.105, -H * 0.005, H * 0.032, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Compact Digital MX Lap/Gear Display above Triple Clamp
    ctx.fillStyle = '#090d14';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-barW * 0.065, -H * 0.095, barW * 0.13, H * 0.065, 6);
    ctx.fill();
    ctx.stroke();
    const mph = Math.round(Math.abs(player.speed || 0) * 2.55);
    ctx.fillStyle = '#38bdf8';
    ctx.font = `800 ${Math.max(12, Math.round(H * 0.028))}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${mph}`, 0, -H * 0.062);

    // 6. Tapered Pro-Taper MX Handlebar Tube
    const barGrad = ctx.createLinearGradient(0, -H * 0.02, 0, H * 0.045);
    barGrad.addColorStop(0, '#cbd5e1');
    barGrad.addColorStop(0.5, '#475569');
    barGrad.addColorStop(1, '#1e293b');
    ctx.strokeStyle = barGrad;
    ctx.lineWidth = Math.max(14, H * 0.028);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-barW * 0.45, H * 0.015);
    ctx.lineTo(-barW * 0.16, -H * 0.018);
    ctx.lineTo(barW * 0.16, -H * 0.018);
    ctx.lineTo(barW * 0.45, H * 0.015);
    ctx.stroke();

    // Color-matched MX Crossbar Pad
    ctx.fillStyle = color;
    ctx.strokeStyle = '#090b10';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-barW * 0.085, -H * 0.036, barW * 0.17, H * 0.048, 8);
    ctx.fill();
    ctx.stroke();

    // Brake / Clutch Levers + Rubber Waffle Grips
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(side * barW * 0.25, -H * 0.008);
      ctx.quadraticCurveTo(side * barW * 0.34, -H * 0.032, side * barW * 0.42, (keys.brake && side === 1) ? -H * 0.008 : -H * 0.025);
      ctx.stroke();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.roundRect(side === -1 ? -barW * 0.46 : barW * 0.30, -H * 0.016, barW * 0.16, H * 0.056, 8);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawRainSpray(cx: number, baseY: number, scale: number, intensity: number, singleCenter = false) {
    const ctx = this.ctx;
    ctx.save();
    const sides = singleCenter ? [0] : [-1, 1];
    for (const side of sides) {
      const sx = cx + side * scale * 0.88;
      const sy = baseY - scale * 0.14;
      const r = scale * (singleCenter ? 0.45 + intensity * 0.42 : 0.55 + intensity * 0.52);
      const sg = ctx.createRadialGradient(sx, sy, 2, sx, sy, r);
      sg.addColorStop(0, `rgba(203, 218, 236, ${0.28 * intensity})`);
      sg.addColorStop(0.55, `rgba(148, 168, 192, ${0.13 * intensity})`);
      sg.addColorStop(1, 'rgba(148, 168, 192, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(sx, sy - r * 0.18, r * 0.72, r * 1.15, side * 0.18, 0, Math.PI * 2);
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
    airGapPx = 0
  ) {
    const ctx = this.ctx;
    const sprite = this.getCarSprite('chase', colorHex, isGhost, carClass, weather);
    const widthMult = carClass === 'hyper' ? 2.48 : carClass === 'muscle' ? 2.40 : 2.34;
    const carW = clamp(unitScale * widthMult, 10, 580);
    const aspect = sprite ? sprite.height / sprite.width : 0.65;
    const carH = carW * aspect;
    if (carW < 8) return;

    // Grounded contact shadow drawn separately underneath so airborne vehicles float cleanly above their shadow
    if (!isGhost && airGapPx > 4) {
      const shrink = clamp(1 - airGapPx * 0.0025, 0.52, 1);
      const alphaScale = clamp(1 - airGapPx * 0.003, 0.35, 1);
      const gShY = baseY + bouncePx + airGapPx;
      const gSh = ctx.createRadialGradient(cx, gShY - carH * 0.02, carW * 0.06, cx, gShY - carH * 0.02, carW * 0.62 * shrink);
      gSh.addColorStop(0, `rgba(0, 0, 0, ${0.72 * alphaScale})`);
      gSh.addColorStop(0.55, `rgba(0, 0, 0, ${0.34 * alphaScale})`);
      gSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = gSh;
      ctx.beginPath();
      ctx.ellipse(cx, gShY - carH * 0.02, carW * 0.56 * shrink, carH * 0.15 * shrink, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(cx, baseY + bouncePx);
    if (rollRad) ctx.rotate(rollRad);

    // 1. Live mirrored wet-asphalt reflection beneath car in Rain / Night / Studio
    if (!isGhost && wetAsphalt && airGapPx <= 4 && sprite && carW > 36) {
      ctx.save();
      ctx.translate(0, -carH * 0.01);
      ctx.scale(1, -0.34);
      ctx.globalAlpha = weather === 'rain' ? 0.24 : 0.16;
      ctx.drawImage(sprite, -carW * 0.5, -carH, carW, carH);
      ctx.restore();
    }

    // 2. Multi-layered Ambient Occlusion Contact Shadow grounded directly under tires & chassis
    if (!isGhost && airGapPx <= 4) {
      const outerSh = ctx.createRadialGradient(0, -carH * 0.02, carW * 0.08, 0, -carH * 0.02, carW * 0.62);
      outerSh.addColorStop(0, 'rgba(0, 0, 0, 0.78)');
      outerSh.addColorStop(0.55, 'rgba(0, 0, 0, 0.42)');
      outerSh.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = outerSh;
      ctx.beginPath();
      ctx.ellipse(0, -carH * 0.02, carW * 0.58, carH * 0.16, 0, 0, Math.PI * 2);
      ctx.fill();

      // Tight dark tire contact patches
      ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
      ctx.beginPath();
      ctx.ellipse(-carW * 0.36, -carH * 0.01, carW * 0.14, carH * 0.045, 0, 0, Math.PI * 2);
      ctx.ellipse(carW * 0.36, -carH * 0.01, carW * 0.14, carH * 0.045, 0, 0, Math.PI * 2);
      ctx.fill();

      // Crimson brake-light reflection pool on asphalt behind rear bumper
      if (braking || wetAsphalt) {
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
    }

    // 3. Draw Photorealistic Multi-Class Rear Car Body
    if (sprite) {
      ctx.drawImage(sprite, -carW * 0.5, -carH, carW, carH);
    } else {
      ctx.fillStyle = isGhost ? 'rgba(6, 182, 212, 0.5)' : colorHex;
      ctx.fillRect(-carW * 0.45, -carH * 0.85, carW * 0.9, carH * 0.8);
    }

    // 4. Sculpted GT Carbon Fiber Wing upgrade (only when GT wing explicitly fitted on non-hyper cars)
    if (!isGhost && carW > 46 && spoilerStyle === 'gt' && carClass !== 'hyper') {
      const wingY = carClass === 'muscle' ? -carH * 0.80 : -carH * 0.94;
      const strutH = carH * 0.13;
      // CNC aluminum swan-neck struts
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(-carW * 0.20, wingY, carW * 0.024, strutH);
      ctx.fillRect(carW * 0.176, wingY, carW * 0.024, strutH);
      // Carbon airfoil with clearcoat top specular highlight
      const wg = ctx.createLinearGradient(0, wingY - carH * 0.04, 0, wingY + carH * 0.03);
      wg.addColorStop(0, '#475569');
      wg.addColorStop(0.35, '#181c24');
      wg.addColorStop(1, '#090b10');
      ctx.fillStyle = wg;
      ctx.beginPath();
      ctx.roundRect(-carW * 0.43, wingY - carH * 0.038, carW * 0.86, Math.max(3, carH * 0.052), 2);
      ctx.fill();
      // Endplates
      ctx.fillStyle = '#111827';
      ctx.fillRect(-carW * 0.445, wingY - carH * 0.068, carW * 0.024, carH * 0.095);
      ctx.fillRect(carW * 0.421, wingY - carH * 0.068, carW * 0.024, carH * 0.095);
    }

    // 5. Realistic LED Taillight / Brake Light Bloom + Anamorphic Streak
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

      // Continuous horizontal LED lightbar glow for Muscle & Hypercar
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

    // 6. Multi-Layered Exhaust Backfire / Nitro Flames aligned to class exhaust tips
    if (nitroActive && !isGhost) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const tips =
        carClass === 'hyper'
          ? [-0.07, -0.022, 0.022, 0.07]
          : carClass === 'muscle'
            ? [-0.27, -0.20, 0.20, 0.27]
            : [-0.29, -0.22, 0.22, 0.29];
      const ey = carClass === 'hyper' ? -carH * 0.17 : carClass === 'muscle' ? -carH * 0.15 : -carH * 0.17;
      for (const tx of tips) {
        const ex = tx * carW;
        const r = carW * (0.048 + Math.random() * 0.032);
        const fg = ctx.createRadialGradient(ex, ey, 1, ex, ey, r * 1.4);
        fg.addColorStop(0, 'rgba(245, 252, 255, 0.98)');
        fg.addColorStop(0.35, 'rgba(56, 189, 248, 0.85)');
        fg.addColorStop(0.7, 'rgba(37, 99, 235, 0.42)');
        fg.addColorStop(1, 'rgba(37, 99, 235, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.ellipse(ex, ey, r * 0.95, r * 1.35, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Asphalt blue flame bounce under rear diffuser
      const bounceG = ctx.createRadialGradient(0, carH * 0.04, 2, 0, carH * 0.04, carW * 0.42);
      bounceG.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
      bounceG.addColorStop(1, 'rgba(37, 99, 235, 0)');
      ctx.fillStyle = bounceG;
      ctx.beginPath();
      ctx.ellipse(0, carH * 0.04, carW * 0.40, carH * 0.12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (label && carW > 24) {
      ctx.fillStyle = 'rgba(8, 10, 16, 0.78)';
      ctx.fillRect(-48, -carH - 26, 96, 20);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
      ctx.strokeRect(-48, -carH - 26, 96, 20);
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 14), 0, -carH - 16);
    }

    ctx.restore();
  }

  private renderAerialDrone3D(
    params: {
      track: TrackWorldData;
      player: any;
      cars: any[];
      remotes: Map<string, any>;
      ghostCar: { x: number; y?: number; z: number; h: number; color: string } | null;
      smokeData: any[];
      isPhoto: boolean;
      orbitDist: number;
      keys: { brake: boolean; drift: boolean };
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
    const playerY = Number(player.y || 0);
    const altitude = playerY + (params.isPhoto
      ? clamp(params.orbitDist * 5.2, 26, 84)
      : clamp(42 + Math.abs(player.speed || 0) * 0.22, 42, 62));
    const fx = Math.sin(player.heading);
    const fz = Math.cos(player.heading);
    const camX = player.x - fx * 18;
    const camZ = player.z - fz * 18;
    const lookX = player.x + fx * 12;
    const lookZ = player.z + fz * 12;

    const playerIsBike = player.carDef?.bodyType === 'dirtbike';
    if (this.world3d.available) {
      this.world3d.ensureTrackBuilt(track, bgImg);
      this.world3d.renderWorld(
        track,
        { camX, camY: altitude, camZ, lookX, lookY: playerY, lookZ, fovDeg: 50, rollRad: 0 },
        player.x,
        playerY,
        player.z,
        player.heading,
        nowSec,
        playerIsBike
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

    const drawTopVehicle = (
      x: number,
      y: number,
      z: number,
      heading: number,
      color: string,
      isGhost: boolean,
      braking: boolean,
      nitro: boolean,
      tag: string,
      isBike: boolean,
      lean = 0,
      pitch = 0,
      steer = 0,
      wheelSpin = 0,
      wheels = '5spoke',
      spoiler = 'street'
    ) => {
      const proj = this.world3d.projectWorldPoint(x, y + 0.25, z);
      if (!proj.visible || proj.sx < -100 || proj.sx > W + 100 || proj.sy < -100 || proj.sy > H + 100) return;
      const pxPerM = proj.scalePxPerMeter;

      if (isBike) {
        this.drawBikeGroundShadow(proj.sx, proj.sy, pxPerM, braking, isGhost, isNight || track.isRain);
        if (this.bike3d.available) {
          this.bike3d.renderBikeInRace(
            this.world3d.camera,
            ctx,
            W,
            H,
            {
              x,
              y,
              z,
              heading,
              lean,
              pitch,
              steer,
              wheelSpin,
              colorHex: color,
              wheelStyle: wheels,
              kitStyle: spoiler,
              braking,
              nitroActive: nitro,
              isGhost,
              isNight,
              isRain: track.isRain,
              isSunset: track.weather === 'sunset'
            },
            nowSec
          );
        } else {
          this.drawDirtBikeFallback(proj.sx, proj.sy, pxPerM, color, isGhost, braking, nitro, '');
        }
        if (tag) {
          ctx.save();
          ctx.fillStyle = 'rgba(8,9,12,0.8)';
          ctx.fillRect(proj.sx - 40, proj.sy - pxPerM * 1.9 - 18, 80, 18);
          ctx.fillStyle = '#f8fafc';
          ctx.font = '700 11px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tag.slice(0, 12), proj.sx, proj.sy - pxPerM * 1.9 - 9);
          ctx.restore();
        }
        return;
      }

      const sp = this.getCarSprite('top', color, isGhost, 'gt', track.weather);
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
        ctx.fillStyle = 'rgba(56, 189, 248, 0.95)';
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

    if (ghostCar) {
      const gSurf = sampleTrackSurface(track, ghostCar.x, ghostCar.z);
      drawTopVehicle(
        ghostCar.x,
        typeof ghostCar.y === 'number' ? ghostCar.y : gSurf.surfaceY,
        ghostCar.z,
        ghostCar.h,
        '#06b6d4',
        true,
        false,
        false,
        '',
        playerIsBike,
        0,
        0,
        0,
        nowSec * 14,
        player.wheels || '5spoke',
        player.spoiler || 'street'
      );
    }
    cars.forEach((c) => {
      if (c !== player) {
        drawTopVehicle(
          c.x,
          Number(c.y || 0),
          c.z,
          c.heading,
          c.colorHex || c.carDef.defaultColor,
          false,
          !!c.braking,
          !!(c.nitroActive || (c.boostPadTimer || 0) > 0),
          '',
          c.carDef?.bodyType === 'dirtbike',
          c.leanVisual || 0,
          c.pitchVisual || 0,
          c.steerVisual || 0,
          c.wheelSpin || 0,
          c.wheels || '5spoke',
          c.spoiler || 'street'
        );
      }
    });
    remotes.forEach((r) => {
      const rSurf = sampleTrackSurface(track, r.x, r.z, r.trackIdx ?? -1);
      drawTopVehicle(
        r.x,
        Number(r.y ?? rSurf.surfaceY),
        r.z,
        r.heading,
        r.colorHex || r.carDef.defaultColor,
        false,
        !!r.braking,
        !!r.nitroActive,
        r.name,
        r.carDef?.bodyType === 'dirtbike',
        clamp((r.targetSteer || 0) * 0.42, -0.5, 0.5),
        r.nitroActive ? 0.14 : r.braking ? -0.10 : 0,
        r.steerVisual || 0,
        nowSec * Math.max(8, Math.abs(r.speed || 35) * 0.9),
        r.wheels || '5spoke',
        r.spoiler || 'street'
      );
    });
    drawTopVehicle(
      player.x,
      playerY,
      player.z,
      player.heading,
      player.colorHex || player.carDef.defaultColor,
      false,
      params.keys.brake || params.keys.drift,
      Boolean(player.nitroActive || (player.boostPadTimer || 0) > 0),
      '',
      playerIsBike,
      player.leanVisual || 0,
      player.pitchVisual || 0,
      player.steerVisual || 0,
      player.wheelSpin || 0,
      player.wheels || '5spoke',
      player.spoiler || 'street'
    );
  }
}
