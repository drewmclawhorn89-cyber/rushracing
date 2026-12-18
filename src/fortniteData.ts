// ============================================================================
// FORTNITE PROGRESSION, RARITY, BATTLE PASS, LOCKER, ITEM SHOP & QUESTS
// ============================================================================

export type RarityId = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic';

export interface RarityMeta {
  id: RarityId;
  label: string;
  color: string;
  bgGrad: string;
  border: string;
  dmgMult: number;
}

export const RARITIES: Record<RarityId, RarityMeta> = {
  common: {
    id: 'common',
    label: 'Common',
    color: '#cbd5e1',
    bgGrad: 'linear-gradient(155deg, rgba(148,163,184,0.34), rgba(51,65,85,0.72))',
    border: '#94a3b8',
    dmgMult: 1.0
  },
  uncommon: {
    id: 'uncommon',
    label: 'Uncommon',
    color: '#4ade80',
    bgGrad: 'linear-gradient(155deg, rgba(34,197,94,0.38), rgba(20,83,45,0.76))',
    border: '#22c55e',
    dmgMult: 1.18
  },
  rare: {
    id: 'rare',
    label: 'Rare',
    color: '#38bdf8',
    bgGrad: 'linear-gradient(155deg, rgba(14,165,233,0.42), rgba(12,74,110,0.78))',
    border: '#0ea5e9',
    dmgMult: 1.38
  },
  epic: {
    id: 'epic',
    label: 'Epic',
    color: '#c084fc',
    bgGrad: 'linear-gradient(155deg, rgba(168,85,247,0.44), rgba(88,28,135,0.80))',
    border: '#a855f7',
    dmgMult: 1.62
  },
  legendary: {
    id: 'legendary',
    label: 'Legendary',
    color: '#fbbf24',
    bgGrad: 'linear-gradient(155deg, rgba(245,158,11,0.46), rgba(120,53,15,0.82))',
    border: '#f59e0b',
    dmgMult: 1.9
  },
  mythic: {
    id: 'mythic',
    label: 'Mythic',
    color: '#fde047',
    bgGrad: 'linear-gradient(155deg, rgba(250,204,21,0.52), rgba(161,98,7,0.84))',
    border: '#fde047',
    dmgMult: 2.25
  }
};

export const RARITY_ORDER: RarityId[] = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic'];

export function getNextRarity(r: RarityId): RarityId {
  const idx = RARITY_ORDER.indexOf(r);
  if (idx < 0 || idx >= RARITY_ORDER.length - 1) return 'mythic';
  return RARITY_ORDER[idx + 1];
}

export function getCarRarity(pi: number): RarityMeta {
  if (pi >= 980) return RARITIES.mythic;
  if (pi >= 900) return RARITIES.legendary;
  if (pi >= 820) return RARITIES.epic;
  if (pi >= 740) return RARITIES.rare;
  if (pi >= 680) return RARITIES.uncommon;
  return RARITIES.common;
}

export interface LockerTrail {
  id: string;
  name: string;
  desc: string;
  rarity: RarityId;
  color: string;
  glow: string;
  cost: number;
  bpTier?: number;
}

export const LOCKER_TRAILS: LockerTrail[] = [
  { id: 'trail_nitro', name: 'Nitro Plasma', desc: 'Classic blue superheated exhaust plume.', rarity: 'common', color: '#38bdf8', glow: 'rgba(56,189,248,0.85)', cost: 0 },
  { id: 'trail_slurp', name: 'Slurp Stream', desc: 'Bio-luminescent cyan Slurp droplets.', rarity: 'rare', color: '#06b6d4', glow: 'rgba(6,182,212,0.9)', cost: 600, bpTier: 2 },
  { id: 'trail_storm', name: 'Storm Surge', desc: 'Crackling violet supercell lightning arcs.', rarity: 'epic', color: '#a855f7', glow: 'rgba(168,85,247,0.92)', cost: 900, bpTier: 5 },
  { id: 'trail_solar', name: 'Solar Flare', desc: 'Molten gold-orange jet afterburner.', rarity: 'legendary', color: '#f97316', glow: 'rgba(249,115,22,0.92)', cost: 1200, bpTier: 8 },
  { id: 'trail_midas', name: 'Midas Gold', desc: 'Liquid 24k gold dust & sparks.', rarity: 'mythic', color: '#fde047', glow: 'rgba(250,204,21,0.95)', cost: 1800, bpTier: 10 }
];

export interface LockerEmote {
  id: string;
  name: string;
  desc: string;
  rarity: RarityId;
  badge: string;
  cost: number;
  bpTier?: number;
}

export const LOCKER_EMOTES: LockerEmote[] = [
  { id: 'emote_fanfare', name: 'Victory Fanfare', desc: 'Golden crown fireworks & heroic brass chord.', rarity: 'common', badge: '👑', cost: 0 },
  { id: 'emote_boogie', name: 'Boogie Groove', desc: 'Disco shockwave & funky synth riff.', rarity: 'rare', badge: '🪩', cost: 500, bpTier: 4 },
  { id: 'emote_horn', name: 'Battle Bus Horn', desc: 'Iconic airhorn blast & blue flare burst.', rarity: 'epic', badge: '🚌', cost: 800, bpTier: 7 },
  { id: 'emote_crown', name: 'Crowning Achievement', desc: 'Displays your live Victory Crown count in gold.', rarity: 'legendary', badge: '🏆', cost: 1200, bpTier: 9 }
];

export interface LockerWeaponMod {
  id: string;
  name: string;
  desc: string;
  rarity: RarityId;
  cost: number;
  fireRateMult: number;
  dmgMult: number;
  ramMult: number;
}

export const LOCKER_WEAPON_MODS: LockerWeaponMod[] = [
  { id: 'mod_turret', name: 'Tactical Roof Turret', desc: 'Balanced 30mm automatic roof-mounted cannon.', rarity: 'common', cost: 0, fireRateMult: 1.0, dmgMult: 1.0, ramMult: 1.0 },
  { id: 'mod_minigun', name: 'Gatling Shredder', desc: '+28% turret fire rate for relentless suppression.', rarity: 'epic', cost: 1100, fireRateMult: 1.28, dmgMult: 0.94, ramMult: 1.0 },
  { id: 'mod_cowcatcher', name: 'Spiked Cow Catcher', desc: 'Heavy steel ram bumper — +55% collision damage.', rarity: 'rare', cost: 850, fireRateMult: 0.95, dmgMult: 1.0, ramMult: 1.55 },
  { id: 'mod_railgun', name: 'Mythic Heavy Cannon', desc: '+24% direct hit damage on turrets & rockets.', rarity: 'mythic', cost: 1900, fireRateMult: 0.96, dmgMult: 1.24, ramMult: 1.15 }
];

export interface BattlePassTier {
  tier: number;
  xpRequired: number;
  title: string;
  subtitle: string;
  rarity: RarityId;
  rewardType: 'vbucks' | 'trail' | 'emote' | 'finish' | 'mod' | 'car';
  rewardId: string;
  amount?: number;
  swatch?: string;
}

export const BATTLE_PASS_TIERS: BattlePassTier[] = [
  { tier: 1, xpRequired: 0, title: '300 V-Bucks', subtitle: 'Starter Drop Bonus', rarity: 'uncommon', rewardType: 'vbucks', rewardId: 'bp_vb_1', amount: 300 },
  { tier: 2, xpRequired: 800, title: 'Slurp Stream', subtitle: 'Boost Contrail', rarity: 'rare', rewardType: 'trail', rewardId: 'trail_slurp', swatch: '#06b6d4' },
  { tier: 3, xpRequired: 1700, title: 'Tactical Matte Olive', subtitle: 'Vehicle Wrap', rarity: 'uncommon', rewardType: 'finish', rewardId: 'bp_wrap_olive', swatch: '#4d7c0f' },
  { tier: 4, xpRequired: 2700, title: 'Boogie Groove', subtitle: 'Victory Emote', rarity: 'rare', rewardType: 'emote', rewardId: 'emote_boogie' },
  { tier: 5, xpRequired: 3900, title: 'Storm Surge', subtitle: 'Lightning Boost Trail', rarity: 'epic', rewardType: 'trail', rewardId: 'trail_storm', swatch: '#a855f7' },
  { tier: 6, xpRequired: 5200, title: '500 V-Bucks', subtitle: 'Battle Pass Stash', rarity: 'epic', rewardType: 'vbucks', rewardId: 'bp_vb_6', amount: 500 },
  { tier: 7, xpRequired: 6700, title: 'Battle Bus Horn', subtitle: 'Iconic Emote', rarity: 'epic', rewardType: 'emote', rewardId: 'emote_horn' },
  { tier: 8, xpRequired: 8400, title: 'Solar Flare', subtitle: 'Afterburner Trail', rarity: 'legendary', rewardType: 'trail', rewardId: 'trail_solar', swatch: '#f97316' },
  { tier: 9, xpRequired: 10300, title: 'Crowning Achievement', subtitle: 'Legendary Emote', rarity: 'legendary', rewardType: 'emote', rewardId: 'emote_crown' },
  { tier: 10, xpRequired: 12500, title: 'Midas Gold + 1,000 V-Bucks', subtitle: 'Mythic Tier 10 Pack', rarity: 'mythic', rewardType: 'trail', rewardId: 'trail_midas', amount: 1000, swatch: '#fde047' }
];

export interface FortniteQuest {
  id: string;
  category: 'DAILY' | 'SEASON';
  title: string;
  desc: string;
  statKey: 'elims' | 'boostPads' | 'stormsSurvived' | 'buildsPlaced' | 'chestsOpened' | 'jumps' | 'wins';
  target: number;
  xpReward: number;
  vbucksReward: number;
}

export const FORTNITE_QUESTS: FortniteQuest[] = [
  { id: 'q_elims_3', category: 'DAILY', title: 'Eliminate Opponents', desc: 'Score 3 eliminations in Battle Royale.', statKey: 'elims', target: 3, xpReward: 650, vbucksReward: 250 },
  { id: 'q_boost_5', category: 'DAILY', title: 'Hit Turbo Boost Pads', desc: 'Trigger 5 glowing boost pads in any mode.', statKey: 'boostPads', target: 5, xpReward: 450, vbucksReward: 150 },
  { id: 'q_build_3', category: 'DAILY', title: 'Tactical Architect', desc: 'Build 3 Walls, Ramps, or Shield Pads.', statKey: 'buildsPlaced', target: 3, xpReward: 500, vbucksReward: 200 },
  { id: 'q_chest_2', category: 'DAILY', title: 'Loot Hunter', desc: 'Open 2 Golden Loot Chests or Supply Drops.', statKey: 'chestsOpened', target: 2, xpReward: 550, vbucksReward: 200 },
  { id: 'q_jump_5', category: 'SEASON', title: 'Rocket Aerialist', desc: 'Launch 5 Thruster Jumps or Ramp Jumps.', statKey: 'jumps', target: 5, xpReward: 600, vbucksReward: 250 },
  { id: 'q_storm_2', category: 'SEASON', title: 'Storm Survivor', desc: 'Survive 2 shrinking Storm phases.', statKey: 'stormsSurvived', target: 2, xpReward: 800, vbucksReward: 350 },
  { id: 'q_win_1', category: 'SEASON', title: 'Victory Royale', desc: 'Claim 1st Place or Victory Royale.', statKey: 'wins', target: 1, xpReward: 1200, vbucksReward: 500 }
];

export interface FortniteSaveSlice {
  crowns: number;
  elimsTotal: number;
  bpClaimed: number[];
  equippedTrail: string;
  equippedEmote: string;
  equippedMod: string;
  questProgress: Record<string, number>;
  questClaimed: string[];
}

export function createDefaultFortniteSave(): FortniteSaveSlice {
  return {
    crowns: 0,
    elimsTotal: 0,
    bpClaimed: [],
    equippedTrail: 'trail_nitro',
    equippedEmote: 'emote_fanfare',
    equippedMod: 'mod_turret',
    questProgress: {
      elims: 0,
      boostPads: 0,
      stormsSurvived: 0,
      buildsPlaced: 0,
      chestsOpened: 0,
      jumps: 0,
      wins: 0
    },
    questClaimed: []
  };
}

export function ensureFortniteSave(saveData: any): FortniteSaveSlice {
  const def = createDefaultFortniteSave();
  if (!saveData.fortnite || typeof saveData.fortnite !== 'object') {
    saveData.fortnite = def;
  } else {
    saveData.fortnite = {
      ...def,
      ...saveData.fortnite,
      bpClaimed: Array.isArray(saveData.fortnite.bpClaimed) ? saveData.fortnite.bpClaimed : [],
      questProgress: { ...def.questProgress, ...(saveData.fortnite.questProgress || {}) },
      questClaimed: Array.isArray(saveData.fortnite.questClaimed) ? saveData.fortnite.questClaimed : []
    };
  }
  return saveData.fortnite;
}

export function getBattlePassLevel(xp: number): { level: number; currentXp: number; nextLevelXp: number; pct: number; tier: number } {
  const level = Math.max(1, Math.floor(xp / 1000) + 1);
  const currentXp = xp % 1000;
  const nextLevelXp = 1000;
  const pct = Math.min(100, (currentXp / nextLevelXp) * 100);
  let tier = 1;
  for (const t of BATTLE_PASS_TIERS) {
    if (xp >= t.xpRequired) tier = t.tier;
  }
  return { level, currentXp, nextLevelXp, pct, tier };
}

export function getShopCountdownText(): string {
  const now = new Date();
  const nextMidnight = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0));
  const diffSec = Math.max(0, Math.floor((nextMidnight.getTime() - now.getTime()) / 1000));
  const h = Math.floor(diffSec / 3600);
  const m = Math.floor((diffSec % 3600) / 60);
  const s = diffSec % 60;
  return `${String(h).padStart(2, '0')}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
}

export const FORTNITE_BOT_NAMES = [
  'ShadowSniper99', 'ApexDrift_FN', 'TiltedTurbo', 'SlurpBandit', 'StormChaserX',
  'MidasTouch_77', 'RiftWalker', 'ZeroBuildPro', 'VictoryHawk', 'NitroViper',
  'PeelySpeed', 'OmegaRacer', 'LlamaKing', 'SkyDropper', 'ValkyrieGT'
];
