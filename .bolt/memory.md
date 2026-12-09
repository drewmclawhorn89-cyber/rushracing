# Project memory

## Product intent & audience

- Browser-based arcade racing game ("Apex Rush Racing"), Vite + React, self-booting from the app's index page.
- Features: main menu with cinematic car showcase, race setup (4 tracks: City Streets, Desert Highway, Mountain Pass, Coastal Raceway; weather, laps, AI opponents), garage with 8 cars (2 unlocked via race wins) with paint/wheel/spoiler customization and drag-to-rotate, arcade driving with drift physics, chase/cockpit cameras, photo mode, per-track online leaderboard, settings (volume, touch controls, online name).
- Progress (coins, unlocked cars, customizations) persists automatically between sessions.

## Brand personality & voice

- Game-oriented, competitive; leaderboard encourages replay and time improvement.
- Error messages are user-facing and written in plain language, not raw developer error codes.

## Visual design & UX direction

- Menu screen shows an "ONLINE" status indicator when the backend is reachable.
- Leaderboard screen has tabs: personal times, Google-scope times, and an "Online Rivals" tab (fastest drivers per track). Online tab shows a plain-language message if records can't load (usually backend console settings, not app bugs).
- Per-track online leaderboard shows top 5 lap times, ranked automatically, keyed by racer name, track, lap time.
- City Streets positioned as the most forgiving starter track.

## Decisions, constraints & rationale

- Backends: Supabase for leaderboard data (`race_records`); Firebase for Google sign-in auth.
- Supabase `race_records`: `racer_name` max 20 chars; `track` limited to the four built-in tracks (DB-level validation); `lap_time` sanity limits. RLS enabled — visitors can read/insert only, no edit/delete. Verified end to end (write, read, invalid rejection, tamper protection); test entry removed.
- DB track names were fixed once to match the game's actual circuits (mismatch previously caused silent submission rejections). The game auto-submits every lap time under the player's driver name.
- Google sign-in: popup-first with automatic full-page redirect fallback, since popups are blocked in the preview's embedded frame. Requires the preview domain in Firebase console "Authorized domains"; if missing, the UI says so explicitly.
- Garage unlock gating: 2 cars locked behind race wins.
- Build tooling: prior esbuild/vite version conflict resolved by bumping `esbuild` to match pinned `vite`; build and type check pass.

## Open questions & assumptions

- Four built-in track identifiers assumed stable; DB schema validation depends on them not changing without a migration.
- Unconfirmed whether the preview domain has been added to Firebase authorized domains; sign-in/online-tab failures may stem from that console setting.