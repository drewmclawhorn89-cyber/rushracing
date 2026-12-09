/*
# Allow all 20 in-game tracks in the online leaderboard

1. Plain-English summary
- The game now ships 20 circuits (the original 4 plus 16 new ones: Neon
  District, Harbor Docks, Downtown Rush, Canyon Run, Dune Sprint, Oasis
  Circuit, Summit Climb, Pine Ridge, Alpine Village, Bay Bridge Loop,
  Cliffside Crest, Marina Nights, Velocity Speedway, Airfield Strip,
  Stormline).
- The leaderboard database previously accepted only the original 4 track
  names, so lap times set on the new 16 would have been silently rejected.
  Both the table check and the insert policy now accept all 20 display names.

2. Tables modified
- `race_records`:
  - `track_name` check constraint widened to the 20 in-game track names.

3. Security changes
- RLS stays ENABLED. The insert policy is re-created with the same validation
  (name 1-20 chars, valid track, lap time 1s-1h) but with the full track list.
- Read/insert grants are re-asserted; UPDATE/DELETE remain revoked, so records
  stay immutable once submitted.

4. Notes
- Idempotent: safe to re-run on an existing database.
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
  CHECK (track_name IN (
    'City Streets', 'Desert Highway', 'Mountain Pass', 'Coastal Raceway',
    'Neon District', 'Harbor Docks', 'Downtown Rush',
    'Canyon Run', 'Dune Sprint', 'Oasis Circuit',
    'Summit Climb', 'Pine Ridge', 'Alpine Village',
    'Bay Bridge Loop', 'Cliffside Crest', 'Marina Nights',
    'Velocity Speedway', 'Airfield Strip', 'Stormline'
  ));

DROP POLICY IF EXISTS "Anyone can submit a race record" ON public.race_records;
CREATE POLICY "Anyone can submit a race record"
  ON public.race_records FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    char_length(player_name) BETWEEN 1 AND 20
    AND track_name IN (
      'City Streets', 'Desert Highway', 'Mountain Pass', 'Coastal Raceway',
      'Neon District', 'Harbor Docks', 'Downtown Rush',
      'Canyon Run', 'Dune Sprint', 'Oasis Circuit',
      'Summit Climb', 'Pine Ridge', 'Alpine Village',
      'Bay Bridge Loop', 'Cliffside Crest', 'Marina Nights',
      'Velocity Speedway', 'Airfield Strip', 'Stormline'
    )
    AND time_ms BETWEEN 1000 AND 3600000
  );

GRANT SELECT ON public.race_records TO anon, authenticated;
GRANT INSERT (player_name, track_name, time_ms) ON public.race_records TO anon, authenticated;