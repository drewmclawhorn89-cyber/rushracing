# Project memory

## Product intent & audience

- Browser-based arcade racing game ("Apex Rush Racing"), Vite + React, self-booting from the app's index page.
- Features: main menu with cinematic car showcase, race setup (4 tracks: City Streets, Desert Highway, Mountain Pass, Coastal Raceway; weather, laps, AI opponents), garage with 8 cars (2 unlocked via race wins) with paint/wheel/spoiler customization and drag-to-rotate, arcade driving with drift physics, chase/cockpit cameras, photo mode, per-track online leaderboard, settings (volume, touch controls, online name).
- Progress (coins, unlocked cars, customizations) persists automatically between sessions.

## Brand personality & voice

- Game-oriented, competitive; leaderboard encourages replay and time improvement.
- Error messages are user-facing and written in plain language, not raw developer error codes.

## Visual design & UX direction

- Map/menu screen shows an "ONLINE" status indicator when the backend is reachable.
- Per-track leaderboard shows top 5 lap times; finish submissions ranked automatically, keyed by racer name, track, lap time.
- City Streets positioned as the most forgiving starter track.

## Decisions, constraints & rationale

- Backends: Supabase for leaderboard data (`race_records`); Firebase for Google sign-in auth.
- Supabase `race_records` table: `racer_name` max 20 chars; `track` limited to the four built-in tracks (DB-level validation); `lap_time` sanity limits enforced. RLS enabled — visitors can read/insert only, no edit/delete; verified end to end (submission, invalid rejection, tamper protection).
- Google sign-in: popup-first with automatic full-page redirect fallback, since popups are blocked in the preview's embedded frame. Requires the preview domain to be in Firebase console "Authorized domains"; if missing, the UI tells the user explicitly.
- Garage unlock gating: 2 cars locked behind race wins.
- Build tooling: prior esbuild/vite version conflict resolved by bumping `esbuild` to match pinned `vite`; build and type check pass.

## Open questions & assumptions

- Four built-in track identifiers assumed stable; DB schema validation depends on them not changing without a migration.
- Leaderboard starts empty (test entry removed during verification).
- Google sign-in completion may still depend on the user adding the preview domain to Firebase authorized domains; unconfirmed whether done.