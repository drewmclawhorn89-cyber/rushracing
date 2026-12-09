import { createClient } from '@supabase/supabase-js';

export const GAME_TRACKS = [
  'City Streets', 'Desert Highway', 'Mountain Pass', 'Coastal Raceway',
  'Neon District', 'Harbor Docks', 'Downtown Rush',
  'Canyon Run', 'Dune Sprint', 'Oasis Circuit',
  'Summit Climb', 'Pine Ridge', 'Alpine Village',
  'Bay Bridge Loop', 'Cliffside Crest', 'Marina Nights',
  'Velocity Speedway', 'Airfield Strip', 'Stormline'
] as const;

export type GameTrack = (typeof GAME_TRACKS)[number];

export type RaceRecord = {
  id: string;
  player_name: string;
  track_name: GameTrack;
  time_ms: number;
  created_at: string;
};

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

let client: ReturnType<typeof createClient> | null = null;

function getClient() {
  if (!supabaseUrl || !supabaseAnonKey) return null;
  if (!client) client = createClient(supabaseUrl, supabaseAnonKey);
  return client;
}

export function isLeaderboardConfigured(): boolean {
  return Boolean(getClient());
}

export async function fetchTopTrackRecords(trackName: GameTrack, limit = 5): Promise<RaceRecord[]> {
  const db = getClient();
  if (!db) throw new Error('Leaderboard is not configured.');
  const { data, error } = await db
    .from('race_records')
    .select('id, player_name, track_name, time_ms, created_at')
    .eq('track_name', trackName)
    .order('time_ms', { ascending: true })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []) as RaceRecord[];
}

export async function submitTrackRecord(input: {
  playerName: string;
  trackName: GameTrack;
  timeMs: number;
}): Promise<void> {
  const db = getClient();
  if (!db) throw new Error('Leaderboard is not configured.');
  const playerName = input.playerName.trim().slice(0, 20);
  if (!playerName) throw new Error('A player name is required.');
  if (!GAME_TRACKS.includes(input.trackName)) throw new Error(`Unknown track: ${input.trackName}`);
  if (!Number.isFinite(input.timeMs) || input.timeMs < 1000 || input.timeMs > 3600000) {
    throw new Error('Invalid lap time.');
  }
  const { error } = await db
    .from('race_records')
    .insert([
      {
        player_name: playerName,
        track_name: input.trackName,
        time_ms: Math.round(input.timeMs)
      }
    ] as never[]);
  if (error) throw new Error(error.message);
}
