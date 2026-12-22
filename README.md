# lantern-gp-kart-20261222

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/rosyidaibnu-ai/lantern-gp-kart-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/rosyidaibnu-ai/lantern-gp-kart-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Lantern GP — The Ember Coast Kart Cup.** A pseudo-3D kart racer at dusk: eight karts on a lantern-lit coastal circuit, three laps, a checkered gantry and grandstands, glowing item boxes (ember pepper boost, bubble shield, ink splash, lantern magnet), drift-to-boost cornering, a paved lantern-cut shortcut through the cove hairpin, seven AI rivals with racing lines and comeback items, live standings, a minimap, and a synthesized engine — all in static files, no network, no build step.

## Controls

- **⬆/W** accelerate · **⬇/S** brake · **⬅➡/A D** steer (or hold the mouse left/right; centre floors it)
- **Touch:** one thumb steers, the other holds the centre for gas; two thumbs down drifts, a top-of-screen tap fires your item
- **SHIFT + steer** drift — release a charged drift for a boost
- **SPACE** use your item · **P** pause · **M** mute · **R** restart · **ENTER** start

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

## Layout

- `game/index.html` — the page; everything under `game/` is the game
- `game/src/config.js` — tuning constants, roster, palette
- `game/src/track.js` — the Ember Coast circuit, scenery, shortcut, minimap outline
- `game/src/karts.js` — player physics, AI rivals, laps and standings
- `game/src/items.js` — item-box lottery and item effects
- `game/src/render.js` — pseudo-3D road, karts, scenery and HUD
- `game/src/audio.js` — procedural WebAudio engine and effects
- `game/src/input.js` — keyboard and mouse driving
- `game/src/main.js` — boot, fixed-step loop, screen flow
- `game/src/shots.js` — staged screenshot scenes (`?shot=grid|race|drift|finish`)
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output` with `dossier.json`

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
