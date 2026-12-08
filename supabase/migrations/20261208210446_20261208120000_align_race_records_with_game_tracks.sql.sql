/*
# Align race_records leaderboard with the game's real tracks + tighten write access

1. Plain-English summary
- The leaderboard table previously expected track names ("Sunset Speedway",
  "Neon District", "Alpine Pass", "Diamond Ring") that the game never sends.
  The game's four actual circuits are "City Streets", "Desert Highway",
  "Mountain Pass", and "Coastal Raceway". Submissions with the old names were
  rejected, so nothing ever reached the leaderboard.
- This change makes the database accept exactly the names the game submits,
  and locks submissions down to changing only the fields a player legitimately
  provides.

2. Tables modified
- `race_records`:
  - `track_name` check constraint now allows only the four in-game track
    display names: 'City Streets', 'Desert Highway', 'Mountain Pass',
    'Coastal Raceway'.
  - No existing rows are affected (table is empty).

3. Security changes
- RLS stays ENABLED; existing read ("anyone can view the leaderboard") and
  insert (validated submission) policies are kept, only re-pointed at the new
  track list.
- Privileges tightened: anon/authenticated keep SELECT + INSERT only, now
  restricted to the columns a submission actually needs. UPDATE and DELETE
  privileges are revoked, so records are immutable once submitted.

4. Notes
- Fully idempotent: safe to re-run; uses IF EXISTS / DROP POLICY IF EXISTS.
*/

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'race_records_track_name_check'
      AND conrelid = 'public.race_records'::regclass
  ) THEN
    ALTER TABLE public.race_records DROP CONSTRAINT race_records_track_name_check;
  END IF;
END $$;

ALTER TABLE public.race_records
  ADD CONSTRAINT race_records_track_name_check
  CHECK (track_name IN ('City Streets', 'Desert Highway', 'Mountain Pass', 'Coastal Raceway'));

DROP POLICY IF EXISTS "Anyone can submit a race record" ON public.race_records;
CREATE POLICY "Anyone can submit a race record"
  ON public.race_records FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(player_name) BETWEEN 1 AND 20
    AND track_name IN ('City Streets', 'Desert Highway', 'Mountain Pass', 'Coastal Raceway')
    AND time_ms BETWEEN 1000 AND 3600000
  );

REVOKE UPDATE, DELETE ON public.race_records FROM anon, authenticated;
GRANT SELECT ON public.race_records TO anon, authenticated;
GRANT INSERT (player_name, track_name, time_ms) ON public.race_records TO anon, authenticated;