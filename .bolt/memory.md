# Project memory

## Product intent & audience

- Browser-based arcade racing game ("Apex Rush Racing"), Vite + React, self-booting from the app's index page.
- Features: main menu with cinematic car showcase, race setup, garage with 18 cars (unlock via free / race wins / coins) with paint/wheel/spoiler customization and drag-to-rotate, arcade driving with drift physics, chase/cockpit cameras, photo mode, per-track online leaderboard, settings (volume, touch controls, online name).
- Progress (coins, unlocked cars, customizations) persists automatically between sessions.
- Track roster: 20 circuits — four original environments (City Streets, Desert Highway, Mountain Pass, Coastal Raceway) plus 16 reusing those themes (Neon District, Harbor Docks, Downtown Rush, Velocity Speedway; Canyon Run, Dune Sprint, Oasis Circuit, Airfield Strip; Summit Climb, Pine Ridge, Alpine Village; Bay Bridge Loop, Cliffside Crest, Marina Nights, Stormline).
- On-track hazards (racing-game style obstacles) punish sloppy driving on every circuit.

## Brand personality & voice

- Game-oriented, competitive; leaderboard encourages replay and time improvement.
- Error messages are user-facing plain language, not raw developer error codes.
- Hazard hit feedback is playful/dramatic: themed banner (e.g. "TIRE STACK!"), crash sound, debris smoke.

## Visual design & UX direction

- "ONLINE" status indicator on the menu when the backend is reachable.
- Leaderboard tabs: personal times, Google-scope times, "Online Rivals" (fastest drivers per track); plain-language message if records can't load (usually backend console settings).
- Per-track leaderboard shows top 5 lap times, keyed by racer name, track, lap time.
- Race setup track picker is a flowing grid sized for 20 track cards; all track lists (setup, leaderboard, online rooms) derive from track definitions and auto-propagate.
- Garage, race setup car picker, and performance ratings all derive from the car roster — new cars appear automatically; menu copy states the car count and must be kept in sync.
- City Streets positioned as the most forgiving starter track.
- Hazards render in all three camera views alongside track props.

## Decisions, constraints & rationale

- Hazard system added to all tracks: cone clusters, tire stacks, barrels, rock piles — themed per environment (cones/barrels in city; rocks/tire stacks in desert/mountains).
- Each track gets 7–10 hazards placed randomly along the middle of the circuit, skipping the start/finish area; layouts reshuffle per session to prevent memorization.
- Hazard severity tiers: cones barely slow you (small debris/dent); tire stacks and barrels cause big speed loss, lateral shove, real damage; rock piles are hardest hit and most damage (desert/mountain tracks have more).
- Hitting a hazard: speed scrub, car jolt, damage to the damage meter (damage reduces top speed), crash sound, controller rumble, debris smoke.
- Garage expanded from 8 to 18 cars via a plain list in index page code (bodyType, stats, default paint, unlock fields).
  - Coins: Kurogane Silhouette (1,200), Ralliart Lancer EVO (1,500), Kurogane Skyline R34 (2,200), Toyota Supra A90 (2,600), Acura NSX Type R (3,400), Scuderia F8 Tributo (4,800).
  - Race wins: Hachi-Roku GT86 (3), Mazdarati RX-7 FD (5), Stuttgart 911 GT3 RS (8), Koenig Jesko Absolut (12, ultimate prize).
- Three unlock styles supported by roster schema: free, race wins, coins.
- Track engine renders by theme; maps reuse the four environment styles with unique shapes per circuit.
- Backends: Supabase for leaderboard data (`race_records`); Firebase for Google sign-in auth.
- Supabase `race_records`: `racer_name` max 20 chars; `lap_time` sanity limits; RLS read/insert only. Track validation accepts all 20 circuits, else lap submissions are silently rejected.
- Game auto-submits every lap time under the player's driver name.
- Google sign-in: popup-first with full-page redirect fallback (popups blocked in embedded preview frame); preview domain must be in Firebase "Authorized domains", and the UI states this explicitly if sign-in fails.
- Garage unlock gating: race-win cars require wins; coin cars require accumulated coins.
- Build tooling: esbuild bumped to match pinned vite; build and type check pass. Console errors in diagnostics came from preview live-reload, not the game.

## Open questions & assumptions

- User asked for 20 new cars but 10 were added (garage is 18 total); may need 10 more to fully satisfy the original request.
- New cars verified by build/type check only — not playtested; stats and handling feel unconfirmed.
- Hazard placement/tuning (counts, severity, damage values) unplaytested; may need balancing.
- The 20 track identifiers are load-bearing in DB validation; adding/renaming tracks requires updating the Supabase check constraint.
- Existing player progress preserved; new tracks and cars start fresh (coin cars purchasable, win-gated cars need new wins).
- Unconfirmed whether the preview domain is in Firebase authorized domains; sign-in/online-tab failures may stem from that console setting.