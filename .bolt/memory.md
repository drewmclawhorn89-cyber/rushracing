# Project memory

## Product intent & audience

- Browser-based arcade racing game ("Apex Rush Racing"), Vite + React, self-booting from the app's index page.
- Features: main menu with cinematic car showcase, race setup, garage with 8 cars (2 unlocked via race wins) with paint/wheel/spoiler customization and drag-to-rotate, arcade driving with drift physics, chase/cockpit cameras, photo mode, per-track online leaderboard, settings (volume, touch controls, online name).
- Progress (coins, unlocked cars, customizations) persists automatically between sessions.
- Track roster expanded to 20 circuits: the original four (City Streets, Desert Highway, Mountain Pass, Coastal Raceway) plus 16 new ones reusing the four environment themes — City style: Neon District, Harbor Docks, Downtown Rush, Velocity Speedway; Desert: Canyon Run, Dune Sprint, Oasis Circuit, Airfield Strip; Mountain: Summit Climb, Pine Ridge, Alpine Village; Coastal: Bay Bridge Loop, Cliffside Crest, Marina Nights, Stormline.

## Brand personality & voice

- Game-oriented, competitive; leaderboard encourages replay and time improvement.
- Error messages are user-facing and written in plain language, not raw developer error codes.

## Visual design & UX direction

- Menu screen shows an "ONLINE" status indicator when the backend is reachable.
- Leaderboard screen has tabs: personal times, Google-scope times, and an "Online Rivals" tab (fastest drivers per track). Online tab shows a plain-language message if records can't load (usually backend console settings, not app bugs).
- Per-track online leaderboard shows top 5 lap times, ranked automatically, keyed by racer name, track, lap time.
- Race setup: track picker reflows to a flowing grid to accommodate 20 track cards (no longer a two-column layout). All track lists (setup, leaderboard tabs, online rooms) are generated from the track definitions, so adding tracks auto-propagates everywhere.
- City Streets positioned as the most forgiving starter track.

## Decisions, constraints & rationale

- Track engine renders by theme, so new maps reuse the four environment styles with unique shapes per circuit.
- Backends: Supabase for leaderboard data (`race_records`); Firebase for Google sign-in auth.
- Supabase `race_records`: `racer_name` max 20 chars; `lap_time` sanity limits. RLS enabled — visitors can read/insert only, no edit/delete. Track validation was widened from 4 hardcoded names to accept all 20 circuits, otherwise new-track lap submissions would be silently rejected.
- The game auto-submits every lap time under the player's driver name.
- Google sign-in: popup-first with automatic full-page redirect fallback, since popups are blocked in the preview's embedded frame. Requires the preview domain in Firebase console "Authorized domains"; if missing, the UI says so explicitly.
- Garage unlock gating: 2 cars locked behind race wins.
- Build tooling: prior esbuild/vite version conflict resolved by bumping `esbuild` to match pinned `vite`; build and type check pass.

## Open questions & assumptions

- The 20 track identifiers are now load-bearing in DB validation; adding/renaming tracks requires updating the Supabase check constraint too.
- New tracks verified by build/type check only — not playtested; handling of the new circuits (e.g. Velocity Speedway's long straights) is unconfirmed.
- Existing player progress preserved; new tracks start with empty leaderboards.
- Unconfirmed whether the preview domain has been added to Firebase authorized domains; sign-in/online-tab failures may stem from that console setting.