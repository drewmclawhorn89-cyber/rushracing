import { RarityId, RARITIES, getNextRarity } from './fortniteData';

export type BuildMaterial = 'wood' | 'brick' | 'metal';
export type BuildKind = 'wall' | 'ramp' | 'pad';

export interface FortniteLootItem {
  id: number;
  kind: 'chest' | 'slurp' | 'supply_drop';
  x: number;
  y: number;
  z: number;
  targetY: number;
  rarity: RarityId;
  opened: boolean;
  respawnTimer: number;
  phase: number;
}

export interface FortniteBuildStructure {
  id: number;
  kind: BuildKind;
  material: BuildMaterial;
  x: number;
  z: number;
  heading: number;
  hp: number;
  maxHp: number;
  ownerIsPlayer: boolean;
  age: number;
}

export interface FortniteProjectile {
  id: number;
  kind: 'bullet' | 'rocket';
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  rarity: RarityId;
  ownerName: string;
  ownerIsPlayer: boolean;
  ownerRef: any;
  life: number;
  maxLife: number;
}

export interface FortniteExplosion {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  age: number;
  maxAge: number;
  color: string;
}

export interface FloatingDamageText {
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  age: number;
  maxAge: number;
  big?: boolean;
}

export interface KillFeedItem {
  id: number;
  text: string;
  isPlayer: boolean;
  age: number;
}

export interface FortniteBattleBus {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  timer: number;
  duration: number;
  dropped: boolean;
}

export interface FortniteStormState {
  active: boolean;
  phase: number;
  maxPhases: number;
  centerX: number;
  centerZ: number;
  currentRadius: number;
  targetRadius: number;
  startRadius: number;
  state: 'waiting' | 'shrinking';
  timer: number;
  dps: number;
  playerInStorm: boolean;
  lightningFlash: number;
}

export interface FortniteMatchState {
  enabled: boolean;
  activeSlot: number; // 1: Turret, 2: Rocket, 3: Shockwave Jump, 4: Shield Potion, 5: Medkit
  weaponRarity: RarityId;
  rockets: number;
  shieldPotions: number;
  medkits: number;
  materials: Record<BuildMaterial, number>;
  activeMaterial: BuildMaterial;
  fireCooldown: number;
  rocketCooldown: number;
  jumpCooldown: number;
  buildCooldown: number;
  healFlash: number;
  shieldFlash: number;
  damageFlash: number;
  hitmarkerTimer: number;
  hitmarkerColor: string;
  emoteTimer: number;
  emoteLabel: string;
  aliveCount: number;
  totalContenders: number;
  elims: number;
  victoryRoyale: boolean;
  eliminated: boolean;
  placement: number;
  storm: FortniteStormState;
  bus: FortniteBattleBus;
  loot: FortniteLootItem[];
  builds: FortniteBuildStructure[];
  projectiles: FortniteProjectile[];
  explosions: FortniteExplosion[];
  damageTexts: FloatingDamageText[];
  killFeed: KillFeedItem[];
  supplyDropTimer: number;
  nextEntityId: number;
}

export interface FortniteEventCallbacks {
  onSound: (sound: string, intensity?: number) => void;
  onBanner: (text: string, isPositive?: boolean, duration?: number) => void;
  onQuestProgress: (statKey: string, delta?: number) => void;
  onPlayerElimination: (victimName: string, weaponLabel: string, distanceM: number) => void;
  onMatchEnd: (victory: boolean, placement: number) => void;
  onAwardVbucks: (amount: number, xp: number) => void;
}

export function createEmptyFortniteState(): FortniteMatchState {
  return {
    enabled: false,
    activeSlot: 1,
    weaponRarity: 'common',
    rockets: 6,
    shieldPotions: 2,
    medkits: 1,
    materials: { wood: 120, brick: 80, metal: 60 },
    activeMaterial: 'wood',
    fireCooldown: 0,
    rocketCooldown: 0,
    jumpCooldown: 0,
    buildCooldown: 0,
    healFlash: 0,
    shieldFlash: 0,
    damageFlash: 0,
    hitmarkerTimer: 0,
    hitmarkerColor: '#ffffff',
    emoteTimer: 0,
    emoteLabel: '',
    aliveCount: 16,
    totalContenders: 16,
    elims: 0,
    victoryRoyale: false,
    eliminated: false,
    placement: 16,
    storm: {
      active: false,
      phase: 1,
      maxPhases: 4,
      centerX: 0,
      centerZ: 0,
      currentRadius: 520,
      targetRadius: 340,
      startRadius: 520,
      state: 'waiting',
      timer: 18,
      dps: 3,
      playerInStorm: false,
      lightningFlash: 0
    },
    bus: {
      active: false,
      x: 0,
      y: 44,
      z: 0,
      vx: 0,
      vz: 0,
      heading: 0,
      timer: 0,
      duration: 4.5,
      dropped: true
    },
    loot: [],
    builds: [],
    projectiles: [],
    explosions: [],
    damageTexts: [],
    killFeed: [],
    supplyDropTimer: 22,
    nextEntityId: 1
  };
}

export function initBattleRoyaleMatch(
  state: FortniteMatchState,
  trackData: any,
  cars: any[],
  enabled: boolean
) {
  const fresh = createEmptyFortniteState();
  Object.assign(state, fresh);
  state.enabled = enabled;

  // Ensure every car has vertical jump physics + combat HP/Shield properties
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    c.y = 0;
    c.vy = 0;
    c.hp = 100;
    c.maxHp = 100;
    c.shield = enabled ? (c.isPlayer ? 50 : 40 + Math.floor(Math.random() * 45)) : 0;
    c.maxShield = 100;
    c.eliminated = false;
    c.weaponRarity = c.isPlayer ? 'uncommon' : (['common', 'uncommon', 'rare'] as RarityId[])[i % 3];
    c.aiFireCooldown = 1.8 + Math.random() * 2.5;
    c.airtime = 0;
  }

  if (!enabled || !trackData || !trackData.samples || trackData.samples.length === 0) {
    return;
  }

  state.weaponRarity = 'uncommon';
  state.totalContenders = cars.length;
  state.aliveCount = cars.length;
  state.placement = cars.length;

  // Compute track bounding center & radius for Storm
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const s of trackData.samples) {
    if (s.pos.x < minX) minX = s.pos.x;
    if (s.pos.x > maxX) maxX = s.pos.x;
    if (s.pos.z < minZ) minZ = s.pos.z;
    if (s.pos.z > maxZ) maxZ = s.pos.z;
  }
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const maxSpan = Math.max(maxX - minX, maxZ - minZ) * 0.62;
  const startRad = Math.max(360, maxSpan + 90);

  // Pick a random point on the circuit for final storm circle so players keep driving through live track
  const focusSample = trackData.samples[Math.floor(Math.random() * trackData.samples.length)];
  state.storm = {
    active: true,
    phase: 1,
    maxPhases: 4,
    centerX: cx * 0.55 + focusSample.pos.x * 0.45,
    centerZ: cz * 0.55 + focusSample.pos.z * 0.45,
    currentRadius: startRad,
    startRadius: startRad,
    targetRadius: Math.max(190, startRad * 0.58),
    state: 'waiting',
    timer: 16,
    dps: 3.5,
    playerInStorm: false,
    lightningFlash: 0
  };

  // Spawn Battle Bus overhead flying past the starting line
  const st = trackData.samples[0];
  const bx = st.pos.x - st.tangent.x * 95;
  const bz = st.pos.z - st.tangent.z * 95;
  state.bus = {
    active: true,
    x: bx,
    y: 42,
    z: bz,
    vx: st.tangent.x * 46,
    vz: st.tangent.z * 46,
    heading: Math.atan2(st.tangent.x, st.tangent.z),
    timer: 0,
    duration: 5.5,
    dropped: false
  };

  // Populate Golden Loot Chests & Blue Slurp Shield Barrels around the circuit
  const N = trackData.samples.length;
  const halfW = trackData.halfW || 9;
  const chestCount = 12;
  const slurpCount = 14;
  for (let i = 0; i < chestCount; i++) {
    const idx = Math.floor(((i + 0.4) / chestCount) * N) % N;
    const samp = trackData.samples[idx];
    const side = (i % 2 === 0 ? 1 : -1) * halfW * 0.55;
    state.loot.push({
      id: state.nextEntityId++,
      kind: 'chest',
      x: samp.pos.x + samp.right.x * side,
      y: 0,
      z: samp.pos.z + samp.right.z * side,
      targetY: 0,
      rarity: i % 4 === 0 ? 'epic' : i % 2 === 0 ? 'rare' : 'uncommon',
      opened: false,
      respawnTimer: 0,
      phase: i * 1.1
    });
  }
  for (let i = 0; i < slurpCount; i++) {
    const idx = Math.floor(((i + 0.72) / slurpCount) * N) % N;
    const samp = trackData.samples[idx];
    const side = (i % 2 === 0 ? -1 : 1) * halfW * 0.42;
    state.loot.push({
      id: state.nextEntityId++,
      kind: 'slurp',
      x: samp.pos.x + samp.right.x * side,
      y: 0,
      z: samp.pos.z + samp.right.z * side,
      targetY: 0,
      rarity: 'rare',
      opened: false,
      respawnTimer: 0,
      phase: i * 0.85
    });
  }
}

export function triggerCarJump(
  car: any,
  state: FortniteMatchState,
  cb: FortniteEventCallbacks,
  strength = 13.5
): boolean {
  if (!car || car.eliminated) return false;
  if ((car.y || 0) > 0.25) return false;
  if (car.isPlayer && state.jumpCooldown > 0) return false;

  car.vy = strength;
  car.y = 0.08;
  if (car.isPlayer) {
    state.jumpCooldown = 1.65;
    cb.onSound('jump', 1.0);
    cb.onQuestProgress('jumps', 1);
  }
  return true;
}

export function placeBuildStructure(
  kind: BuildKind,
  player: any,
  state: FortniteMatchState,
  cb: FortniteEventCallbacks
): boolean {
  if (!player || player.eliminated || state.buildCooldown > 0) return false;
  const mat = state.activeMaterial;
  const cost = 20;
  if ((state.materials[mat] || 0) < cost) {
    cb.onBanner(`NEED 20 ${mat.toUpperCase()} TO BUILD!`, false, 1.2);
    return false;
  }

  state.materials[mat] -= cost;
  state.buildCooldown = 0.28;
  const fx = Math.sin(player.heading);
  const fz = Math.cos(player.heading);
  // Wall spawns behind/in front tactically; Ramp spawns right ahead so you can launch off it!
  const distAhead = kind === 'ramp' ? 11.5 : kind === 'pad' ? 7.5 : -6.5;
  const maxHp = mat === 'metal' ? 240 : mat === 'brick' ? 160 : 100;

  if (state.builds.length >= 24) {
    state.builds.shift();
  }

  state.builds.push({
    id: state.nextEntityId++,
    kind,
    material: mat,
    x: player.x + fx * distAhead,
    z: player.z + fz * distAhead,
    heading: player.heading,
    hp: maxHp,
    maxHp,
    ownerIsPlayer: true,
    age: 0
  });

  cb.onSound('build', 1.0);
  cb.onQuestProgress('buildsPlaced', 1);
  const label = kind === 'wall' ? 'TACTICAL WALL BUILT' : kind === 'ramp' ? 'LAUNCH RAMP DEPLOYED!' : 'SHIELD REPAIR PAD BUILT!';
  cb.onBanner(label, true, 1.05);
  return true;
}

export function useConsumableSlot(
  slot: 4 | 5,
  player: any,
  state: FortniteMatchState,
  cb: FortniteEventCallbacks
): boolean {
  if (!state.enabled || !player || player.eliminated) return false;
  if (slot === 4) {
    if (state.shieldPotions <= 0 || player.shield >= player.maxShield) {
      cb.onBanner(state.shieldPotions <= 0 ? 'NO SHIELD POTIONS!' : 'SHIELD FULL!', false, 1.0);
      return false;
    }
    state.shieldPotions--;
    player.shield = Math.min(player.maxShield, player.shield + 50);
    state.shieldFlash = 0.7;
    cb.onSound('slurp', 1.0);
    cb.onBanner('+50 SHIELD POTION!', true, 1.1);
    return true;
  } else {
    if (state.medkits <= 0 || (player.hp >= player.maxHp && (player.damage || 0) <= 0)) {
      cb.onBanner(state.medkits <= 0 ? 'NO MEDKITS!' : 'HEALTH FULL!', false, 1.0);
      return false;
    }
    state.medkits--;
    player.hp = Math.min(player.maxHp, player.hp + 60);
    player.damage = 0;
    state.healFlash = 0.7;
    cb.onSound('heal', 1.0);
    cb.onBanner('+60 HP MEDKIT REPAIRED!', true, 1.1);
    return true;
  }
}

export function fireWeapon(
  shooter: any,
  kind: 'bullet' | 'rocket',
  state: FortniteMatchState,
  cb: FortniteEventCallbacks,
  weaponMod: { fireRateMult: number; dmgMult: number } = { fireRateMult: 1, dmgMult: 1 },
  cars: any[] = []
): boolean {
  if (!state.enabled || !shooter || shooter.eliminated) return false;

  if (shooter.isPlayer) {
    if (kind === 'bullet' && state.fireCooldown > 0) return false;
    if (kind === 'rocket') {
      if (state.rocketCooldown > 0) return false;
      if (state.rockets <= 0) {
        cb.onBanner('OUT OF ROCKETS — SWITCH TO [1] TURRET!', false, 1.1);
        return false;
      }
      state.rockets--;
      state.rocketCooldown = 1.05 / weaponMod.fireRateMult;
    } else {
      state.fireCooldown = 0.14 / weaponMod.fireRateMult;
    }
  }

  const rarity: RarityId = shooter.isPlayer ? state.weaponRarity : (shooter.weaponRarity || 'common');
  const rarityMult = RARITIES[rarity]?.dmgMult || 1.0;

  // Soft auto-aim cone toward nearest rival ahead so high-speed driving combat feels crisp & fair!
  let fx = Math.sin(shooter.heading);
  let fz = Math.cos(shooter.heading);
  let aimY = 0;

  if (cars.length > 1) {
    let bestScore = Infinity;
    let bestTarget: any = null;
    for (const c of cars) {
      if (c === shooter || c.eliminated) continue;
      const dx = c.x - shooter.x;
      const dz = c.z - shooter.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 4 || dist > 115) continue;
      const dot = (dx * fx + dz * fz) / dist;
      const coneMin = shooter.isPlayer ? 0.86 : 0.92;
      if (dot > coneMin && dist < bestScore) {
        bestScore = dist;
        bestTarget = c;
      }
    }
    if (bestTarget) {
      const leadT = bestScore / (kind === 'rocket' ? 115 : 190);
      const tx = bestTarget.x + (bestTarget.vx || 0) * leadT * 0.45 - shooter.x;
      const tz = bestTarget.z + (bestTarget.vz || 0) * leadT * 0.45 - shooter.z;
      const ty = ((bestTarget.y || 0) + 0.9) - ((shooter.y || 0) + 1.15);
      const len = Math.hypot(tx, tz) || 1;
      fx = tx / len;
      fz = tz / len;
      aimY = ty / len;
    }
  }

  const speed = kind === 'rocket' ? 118 : 195;
  const baseDmg = kind === 'rocket' ? 54 : 18;
  const damage = Math.round(baseDmg * rarityMult * (shooter.isPlayer ? weaponMod.dmgMult : 0.72));

  state.projectiles.push({
    id: state.nextEntityId++,
    kind,
    x: shooter.x + fx * 2.9,
    y: (shooter.y || 0) + 1.18,
    z: shooter.z + fz * 2.9,
    vx: fx * speed + (shooter.vx || 0) * 0.25,
    vy: aimY * speed,
    vz: fz * speed + (shooter.vz || 0) * 0.25,
    damage,
    rarity,
    ownerName: shooter.name || 'Driver',
    ownerIsPlayer: Boolean(shooter.isPlayer),
    ownerRef: shooter,
    life: 0,
    maxLife: kind === 'rocket' ? 2.4 : 1.15
  });

  if (shooter.isPlayer) {
    cb.onSound(kind === 'rocket' ? 'rocket' : 'gun', 1.0);
  }
  return true;
}

export function applyCombatDamage(
  target: any,
  rawDamage: number,
  attackerName: string,
  attackerIsPlayer: boolean,
  weaponLabel: string,
  state: FortniteMatchState,
  cb: FortniteEventCallbacks,
  sourceX?: number,
  sourceZ?: number
) {
  if (!target || target.eliminated || rawDamage <= 0) return;

  const dmg = Math.max(1, Math.round(rawDamage));
  let shieldBroken = false;
  let hitShield = false;

  if (target.shield > 0) {
    hitShield = true;
    const absorbed = Math.min(target.shield, dmg);
    target.shield -= absorbed;
    const rem = dmg - absorbed;
    if (target.shield <= 0) {
      target.shield = 0;
      shieldBroken = true;
    }
    if (rem > 0) {
      target.hp = Math.max(0, target.hp - rem);
    }
  } else {
    target.hp = Math.max(0, target.hp - dmg);
  }

  // Sync visual car damage indicator
  target.damage = Math.min(100, Math.round((1 - target.hp / (target.maxHp || 100)) * 85));

  if (attackerIsPlayer && !target.isPlayer) {
    state.hitmarkerTimer = 0.22;
    state.hitmarkerColor = shieldBroken ? '#38bdf8' : hitShield ? '#60a5fa' : '#fde047';
    cb.onSound(shieldBroken ? 'shield_break' : 'hitmarker', 1.0);
    state.damageTexts.push({
      x: target.x + (Math.random() - 0.5) * 1.2,
      y: (target.y || 0) + 2.4,
      z: target.z + (Math.random() - 0.5) * 1.2,
      text: shieldBroken ? `-${dmg} CRACK!` : `-${dmg}`,
      color: hitShield ? '#38bdf8' : '#fef08a',
      age: 0,
      maxAge: 0.95,
      big: shieldBroken || dmg >= 45
    });
  }

  if (target.isPlayer) {
    state.damageFlash = Math.min(1, state.damageFlash + (shieldBroken ? 0.85 : 0.45));
    if (shieldBroken) cb.onSound('shield_break', 0.9);
  }

  if (target.hp <= 0 && !target.eliminated) {
    target.eliminated = true;
    target.vx *= 0.2;
    target.vz *= 0.2;
    target.speed = 0;

    // Big photorealistic explosion on elimination
    state.explosions.push({
      id: state.nextEntityId++,
      x: target.x,
      y: (target.y || 0) + 1.2,
      z: target.z,
      radius: 10.5,
      age: 0,
      maxAge: 0.9,
      color: '#f97316'
    });

    // Drop a Slurp loot orb where the opponent was eliminated
    state.loot.push({
      id: state.nextEntityId++,
      kind: 'slurp',
      x: target.x,
      y: 0,
      z: target.z,
      targetY: 0,
      rarity: 'epic',
      opened: false,
      respawnTimer: 0,
      phase: Math.random() * 6
    });

    const distM = sourceX != null && sourceZ != null
      ? Math.round(Math.hypot(target.x - sourceX, target.z - sourceZ))
      : 28;

    state.killFeed.unshift({
      id: state.nextEntityId++,
      text: `⚡ ${attackerName} eliminated ${target.name} (${weaponLabel} · ${distM}m)`,
      isPlayer: attackerIsPlayer || target.isPlayer,
      age: 0
    });
    if (state.killFeed.length > 5) state.killFeed.pop();

    if (attackerIsPlayer && !target.isPlayer) {
      state.elims++;
      state.materials.wood = Math.min(999, state.materials.wood + 50);
      state.materials.brick = Math.min(999, state.materials.brick + 35);
      state.materials.metal = Math.min(999, state.materials.metal + 25);
      state.rockets = Math.min(16, state.rockets + 2);
      state.shieldPotions = Math.min(4, state.shieldPotions + 1);
      cb.onSound('elim', 1.0);
      cb.onPlayerElimination(target.name, weaponLabel, distM);
      cb.onQuestProgress('elims', 1);
      cb.onAwardVbucks(75, 160);
      cb.onBanner(`ELIMINATED ${target.name.toUpperCase()}! (+75 V-BUCKS)`, true, 1.8);
    }

    if (target.isPlayer && !state.victoryRoyale) {
      state.eliminated = true;
      state.placement = Math.max(2, state.aliveCount);
      cb.onSound('explosion', 1.0);
      cb.onMatchEnd(false, state.placement);
    }
  }
}

export function stepFortniteSystem(
  dt: number,
  state: FortniteMatchState,
  trackData: any,
  player: any,
  cars: any[],
  raceActive: boolean,
  weaponMod: { fireRateMult: number; dmgMult: number; ramMult: number },
  cb: FortniteEventCallbacks
) {
  // Always step vertical jump physics for all cars (works in Battle Royale, Rocket Race, Free Roam!)
  if (state.jumpCooldown > 0) state.jumpCooldown = Math.max(0, state.jumpCooldown - dt);
  if (state.buildCooldown > 0) state.buildCooldown = Math.max(0, state.buildCooldown - dt);
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.y > 0 || c.vy > 0) {
      c.vy = (c.vy || 0) - 31.5 * dt;
      c.y = (c.y || 0) + c.vy * dt;
      c.airtime = (c.airtime || 0) + dt;
      if (c.y <= 0) {
        c.y = 0;
        c.vy = 0;
        if (c.isPlayer && c.airtime > 0.45) {
          cb.onSound('land', Math.min(1, c.airtime * 0.65));
          // Landing boost micro-surge like Rocket Racing!
          c.nitro = Math.min(100, (c.nitro || 0) + 12);
        }
        c.airtime = 0;
      }
    }
  }

  // Update visual timers
  if (state.fireCooldown > 0) state.fireCooldown = Math.max(0, state.fireCooldown - dt);
  if (state.rocketCooldown > 0) state.rocketCooldown = Math.max(0, state.rocketCooldown - dt);
  if (state.healFlash > 0) state.healFlash = Math.max(0, state.healFlash - dt * 1.4);
  if (state.shieldFlash > 0) state.shieldFlash = Math.max(0, state.shieldFlash - dt * 1.4);
  if (state.damageFlash > 0) state.damageFlash = Math.max(0, state.damageFlash - dt * 1.8);
  if (state.hitmarkerTimer > 0) state.hitmarkerTimer = Math.max(0, state.hitmarkerTimer - dt);
  if (state.emoteTimer > 0) state.emoteTimer = Math.max(0, state.emoteTimer - dt);

  // Check build structures even in Free Roam!
  for (let i = state.builds.length - 1; i >= 0; i--) {
    const b = state.builds[i];
    b.age += dt;
    if (b.hp <= 0 || b.age > 90) {
      state.builds.splice(i, 1);
      continue;
    }
    const bfx = Math.sin(b.heading);
    const bfz = Math.cos(b.heading);
    const brx = Math.cos(b.heading);
    const brz = -Math.sin(b.heading);

    for (let j = 0; j < cars.length; j++) {
      const c = cars[j];
      if (c.eliminated) continue;
      const dx = c.x - b.x;
      const dz = c.z - b.z;
      const along = dx * bfx + dz * bfz;
      const across = dx * brx + dz * brz;
      if (Math.abs(along) < 3.4 && Math.abs(across) < 3.8) {
        if (b.kind === 'ramp' && (c.y || 0) < 1.2) {
          c.vy = Math.max(c.vy || 0, 16.5 + Math.min(6, (c.speed || 0) * 0.08));
          c.y = Math.max(c.y || 0, 0.3);
          if (c.isPlayer) {
            cb.onSound('jump', 1.0);
            cb.onBanner('RAMP LAUNCH! AIRTIME!', true, 1.0);
            cb.onQuestProgress('jumps', 1);
          }
        } else if (b.kind === 'pad' && (c.y || 0) < 1.5) {
          if (state.enabled) {
            c.shield = Math.min(c.maxShield || 100, (c.shield || 0) + 18 * dt);
            c.hp = Math.min(c.maxHp || 100, (c.hp || 0) + 12 * dt);
          }
          c.nitro = Math.min(100, (c.nitro || 0) + 35 * dt);
        } else if (b.kind === 'wall' && (c.y || 0) < 2.8) {
          // Cars smash through or bounce off enemy walls!
          if (!c.isPlayer || !b.ownerIsPlayer) {
            c.vx *= 0.45;
            c.vz *= 0.45;
            b.hp -= 55 * (c.isPlayer ? weaponMod.ramMult : 1);
            if (b.hp <= 0) {
              state.explosions.push({
                id: state.nextEntityId++,
                x: b.x,
                y: 1.5,
                z: b.z,
                radius: 4.5,
                age: 0,
                maxAge: 0.45,
                color: '#cbd5e1'
              });
              if (c.isPlayer) cb.onSound('explosion', 0.55);
            }
          }
        }
      }
    }
  }

  if (!state.enabled) return;

  // Battle Bus flyover update
  if (state.bus.active) {
    state.bus.timer += dt;
    state.bus.x += state.bus.vx * dt;
    state.bus.z += state.bus.vz * dt;
    if (state.bus.timer >= state.bus.duration) {
      state.bus.active = false;
      state.bus.dropped = true;
    }
  }

  // Fade kill feed & floating damage texts
  for (let i = state.killFeed.length - 1; i >= 0; i--) {
    state.killFeed[i].age += dt;
    if (state.killFeed[i].age > 7.5) state.killFeed.splice(i, 1);
  }
  for (let i = state.damageTexts.length - 1; i >= 0; i--) {
    const t = state.damageTexts[i];
    t.age += dt;
    t.y += dt * 3.2;
    if (t.age >= t.maxAge) state.damageTexts.splice(i, 1);
  }
  for (let i = state.explosions.length - 1; i >= 0; i--) {
    state.explosions[i].age += dt;
    if (state.explosions[i].age >= state.explosions[i].maxAge) {
      state.explosions.splice(i, 1);
    }
  }

  if (!raceActive || state.victoryRoyale || state.eliminated) return;

  // 1. Storm Phase Simulation
  const st = state.storm;
  if (st.active) {
    if (st.lightningFlash > 0) st.lightningFlash = Math.max(0, st.lightningFlash - dt * 2.8);
    if (Math.random() < dt * 0.45) st.lightningFlash = 0.7 + Math.random() * 0.3;

    st.timer -= dt;
    if (st.state === 'waiting') {
      if (st.timer <= 0) {
        st.state = 'shrinking';
        st.startRadius = st.currentRadius;
        st.timer = 22;
        cb.onSound('storm', 1.0);
        cb.onBanner(`⚡ STORM CLOSING — PHASE ${st.phase}!`, false, 2.2);
      }
    } else {
      const shrinkDuration = 22;
      const frac = Math.min(1, Math.max(0, 1 - st.timer / shrinkDuration));
      st.currentRadius = st.startRadius + (st.targetRadius - st.startRadius) * frac;
      if (st.timer <= 0) {
        st.currentRadius = st.targetRadius;
        cb.onQuestProgress('stormsSurvived', 1);
        if (st.phase < st.maxPhases) {
          st.phase++;
          st.state = 'waiting';
          st.timer = 14;
          st.dps += 3.0;
          st.targetRadius = Math.max(42, st.currentRadius * 0.56);
          cb.onBanner(`SAFE ZONE UPDATED — PHASE ${st.phase}`, true, 1.8);
        } else {
          st.timer = 999;
        }
      }
    }

    // Apply Storm Damage to cars outside Safe Zone
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.eliminated) continue;
      const distFromCenter = Math.hypot(c.x - st.centerX, c.z - st.centerZ);
      const inStorm = distFromCenter > st.currentRadius;
      if (c.isPlayer) st.playerInStorm = inStorm;
      if (inStorm) {
        // Storm bypasses shield directly to HP (authentic Fortnite mechanic!)
        c.hp = Math.max(0, c.hp - st.dps * dt);
        if (c.isPlayer) {
          state.damageFlash = Math.max(state.damageFlash, 0.25);
        }
        if (c.hp <= 0) {
          applyCombatDamage(c, 5, 'The Storm', false, 'Storm', state, cb);
        }
      }
    }
  }

  // 2. Sky Supply Drop Spawner
  state.supplyDropTimer -= dt;
  if (state.supplyDropTimer <= 0 && trackData && trackData.samples.length > 0) {
    state.supplyDropTimer = 28;
    // Pick a track point inside the storm circle
    let chosen = trackData.samples[Math.floor(Math.random() * trackData.samples.length)];
    for (let tries = 0; tries < 20; tries++) {
      const cand = trackData.samples[Math.floor(Math.random() * trackData.samples.length)];
      if (Math.hypot(cand.pos.x - st.centerX, cand.pos.z - st.centerZ) < st.currentRadius * 0.85) {
        chosen = cand;
        break;
      }
    }
    state.loot.push({
      id: state.nextEntityId++,
      kind: 'supply_drop',
      x: chosen.pos.x,
      y: 55,
      z: chosen.pos.z,
      targetY: 0,
      rarity: 'mythic',
      opened: false,
      respawnTimer: 0,
      phase: 0
    });
    cb.onSound('supply_drop', 1.0);
    cb.onBanner('📦 SUPPLY DROP INBOUND! FOLLOW THE BLUE FLARE!', true, 2.5);
  }

  // 3. Loot & Supply Drop Updates + Pickups
  for (let i = 0; i < state.loot.length; i++) {
    const item = state.loot[i];
    if (item.opened) {
      if (item.kind !== 'supply_drop') {
        item.respawnTimer -= dt;
        if (item.respawnTimer <= 0) item.opened = false;
      }
      continue;
    }
    if (item.y > item.targetY) {
      item.y = Math.max(item.targetY, item.y - 9.5 * dt);
    }

    if (player && !player.eliminated && item.y <= 2.2) {
      const dist = Math.hypot(player.x - item.x, player.z - item.z);
      if (dist < 4.2) {
        item.opened = true;
        item.respawnTimer = 26;
        if (item.kind === 'slurp') {
          player.shield = Math.min(player.maxShield, player.shield + 35);
          player.nitro = Math.min(100, (player.nitro || 0) + 40);
          state.materials.wood = Math.min(999, state.materials.wood + 30);
          state.materials.brick = Math.min(999, state.materials.brick + 20);
          state.shieldFlash = 0.55;
          cb.onSound('slurp', 1.0);
          cb.onBanner('+35 SLURP SHIELD & +50 MATS!', true, 1.2);
        } else if (item.kind === 'chest') {
          state.weaponRarity = getNextRarity(state.weaponRarity);
          state.rockets = Math.min(16, state.rockets + 3);
          state.shieldPotions = Math.min(4, state.shieldPotions + 1);
          state.materials.wood = Math.min(999, state.materials.wood + 40);
          state.materials.brick = Math.min(999, state.materials.brick + 30);
          state.materials.metal = Math.min(999, state.materials.metal + 25);
          cb.onSound('chest', 1.0);
          cb.onQuestProgress('chestsOpened', 1);
          cb.onAwardVbucks(40, 80);
          cb.onBanner(`CHEST OPENED! ${RARITIES[state.weaponRarity].label.toUpperCase()} LOADOUT!`, true, 1.6);
        } else if (item.kind === 'supply_drop') {
          state.weaponRarity = 'mythic';
          player.shield = player.maxShield;
          player.hp = player.maxHp;
          player.damage = 0;
          state.rockets = Math.min(16, state.rockets + 6);
          state.shieldPotions = Math.min(4, state.shieldPotions + 2);
          state.medkits = Math.min(3, state.medkits + 1);
          state.materials.metal = Math.min(999, state.materials.metal + 100);
          state.shieldFlash = 0.85;
          cb.onSound('chest', 1.0);
          cb.onQuestProgress('chestsOpened', 1);
          cb.onAwardVbucks(200, 350);
          cb.onBanner('👑 MYTHIC SUPPLY DROP SECURED! +200 V-BUCKS!', true, 2.4);
        }
      }
    }
  }

  // 4. AI Combat Decision Loop (bots shoot each other and the player!)
  for (let i = 0; i < cars.length; i++) {
    const bot = cars[i];
    if (bot.isPlayer || bot.eliminated) continue;
    bot.aiFireCooldown = (bot.aiFireCooldown || 1.5) - dt;
    if (bot.aiFireCooldown <= 0) {
      bot.aiFireCooldown = 0.55 + Math.random() * 0.95;
      const fx = Math.sin(bot.heading);
      const fz = Math.cos(bot.heading);
      let hasTarget = false;
      for (let j = 0; j < cars.length; j++) {
        const other = cars[j];
        if (other === bot || other.eliminated) continue;
        const dx = other.x - bot.x;
        const dz = other.z - bot.z;
        const d = Math.hypot(dx, dz);
        if (d > 6 && d < 82 && (dx * fx + dz * fz) / d > 0.91) {
          hasTarget = true;
          break;
        }
      }
      if (hasTarget) {
        const useRocket = Math.random() < 0.14;
        fireWeapon(bot, useRocket ? 'rocket' : 'bullet', state, cb, { fireRateMult: 1, dmgMult: 1 }, cars);
      }
    }
  }

  // 5. Step Projectiles & Collisions (vs Cars & Built Walls)
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;

    let hit = p.life >= p.maxLife || p.y < 0.05;

    // Check Built Walls
    if (!hit) {
      for (let bI = 0; bI < state.builds.length; bI++) {
        const b = state.builds[bI];
        if (b.kind !== 'wall' || b.hp <= 0) continue;
        const dx = p.x - b.x;
        const dz = p.z - b.z;
        if (dx * dx + dz * dz < 14 && p.y < 3.6) {
          b.hp -= p.kind === 'rocket' ? p.damage * 2.2 : p.damage;
          hit = true;
          if (p.ownerIsPlayer) {
            state.hitmarkerTimer = 0.16;
            state.hitmarkerColor = '#cbd5e1';
          }
          break;
        }
      }
    }

    // Check Cars
    if (!hit) {
      for (let cI = 0; cI < cars.length; cI++) {
        const c = cars[cI];
        if (c === p.ownerRef || c.eliminated) continue;
        const dx = p.x - c.x;
        const dz = p.z - c.z;
        const dy = p.y - ((c.y || 0) + 1.0);
        const hitR = p.kind === 'rocket' ? 3.2 : 2.55;
        if (dx * dx + dz * dz < hitR * hitR && Math.abs(dy) < 2.2) {
          hit = true;
          const label = p.kind === 'rocket' ? `${RARITIES[p.rarity].label} Rocket` : `${RARITIES[p.rarity].label} Turret`;
          applyCombatDamage(c, p.damage, p.ownerName, p.ownerIsPlayer, label, state, cb, p.ownerRef?.x, p.ownerRef?.z);
          break;
        }
      }
    }

    if (hit) {
      if (p.kind === 'rocket') {
        state.explosions.push({
          id: state.nextEntityId++,
          x: p.x,
          y: Math.max(0.5, p.y),
          z: p.z,
          radius: 9.0,
          age: 0,
          maxAge: 0.72,
          color: '#fb923c'
        });
        if (p.ownerIsPlayer || (player && Math.hypot(player.x - p.x, player.z - p.z) < 55)) {
          cb.onSound('explosion', 0.9);
        }
        // Splash damage in 9m radius
        for (let cI = 0; cI < cars.length; cI++) {
          const c = cars[cI];
          if (c === p.ownerRef || c.eliminated) continue;
          const dist = Math.hypot(c.x - p.x, c.z - p.z);
          if (dist < 9.5 && dist > 2.8) {
            const splash = Math.round(p.damage * (1 - dist / 10.5) * 0.65);
            if (splash > 2) {
              applyCombatDamage(c, splash, p.ownerName, p.ownerIsPlayer, 'Rocket Splash', state, cb, p.ownerRef?.x, p.ownerRef?.z);
            }
          }
        }
      }
      state.projectiles.splice(i, 1);
    }
  }

  // 6. Count Alive Contenders & Trigger VICTORY ROYALE!
  let alive = 0;
  for (let i = 0; i < cars.length; i++) {
    if (!cars[i].eliminated) alive++;
  }
  state.aliveCount = alive;
  if (player && !player.eliminated && alive <= 1 && state.totalContenders > 1) {
    state.victoryRoyale = true;
    state.placement = 1;
    cb.onSound('victory_royale', 1.0);
    cb.onQuestProgress('wins', 1);
    cb.onMatchEnd(true, 1);
  }
}
