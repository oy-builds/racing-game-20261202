[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/oy-builds/racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/oy-builds/racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

# NEON APEX — Midnight Circuit

A complete, original top-down arcade racing game that plays offline in a desktop browser from its own static files. Race 3 laps of a neon street circuit at night against three rival drivers — NOVA, COMET and PULSE — on a track with a long start straight, a tight hairpin, an S-curve section and a sweeping final corner.

- **Drive:** W/↑ accelerate, S/↓ brake and reverse, A/D or ←/→ steer, SPACE handbrake-drift through corners.
- **Race:** 3 laps, live position (1st–4th), lap timer, best lap, speedometer in km/h, minimap, and a checkered finish line. Win the race and the results screen shows the full order with total and best-lap times.
- **Feel:** drifting throws tire smoke and skid marks, scraping the neon barriers sparks, off-track running kicks up dust, and a synthesized engine hum follows your speed. Rubber-band rivals keep the field close for the whole race.
- **Play:** open `game/index.html` in desktop Chrome (or serve `game/` with any static server). No network requests, no build step.

Built with plain JavaScript and Canvas 2D. `main.ts` (Node 22) copies `game/` and `screenshots/` to `/output` and writes `/output/dossier.json` with `buildDossier` from `vendor/makefun-game.ts`.
