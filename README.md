# lantern-gp-kart-20261222

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/rosyidaibnu-ai/lantern-gp-kart-20261222/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/rosyidaibnu-ai/lantern-gp-kart-20261222/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Lantern GP — The Ember Coast Kart Cup.** A pseudo-3D kart racer at last light: eight karts on a lantern-lit coastal circuit, three laps, a checkered gantry, grandstands, a lighthouse and festival bunting. Drift through the cliff sweeper until the sparks turn gold, draft in a rival's wake for a slipstream boost, grab glowing item boxes, and hunt the paved lantern-cut shortcut through the cove hairpin.

## The race

- **Grid & laps** — two-wide starting grid under the gantry, 3 laps, lap counter, live standings tower, gap readouts, minimap with the shortcut picked out in gold, best-lap timing and a podium finish with confetti.
- **Drift boost, two tiers** — hold SHIFT and steer: blue sparks at 0.8s, gold at 1.7s. Release for the boost you earned; gold is a super boost.
- **Items that swing races** — ember pepper (boost), bubble shield (blocks one hit), ink splash (dropped behind you), sparkler rocket (homes on the kart ahead), lantern magnet (the tail-ender's comeback). The draw is weighted by position: leaders pull defence, the back of the field pulls comebacks. A fresh pickup spins in the slot before it can fire.
- **Comebacks by driving** — slipstream drafting, a rocket start if you feather the gas at GO, boost pads on the lantern cut, and AI rivals with home lanes, tempers, item habits and the occasional mistake. A hit spins you exactly once, with mercy time after.
- **Sound** — synthesized engine, drift hiss, item chimes, rocket whoosh and a pentatonic music loop. No audio files, no network, no build step: static files only.

## Controls

- **⬆/W** accelerate · **⬇/S** brake · **⬅➡/A D** steer (or hold the mouse left/right; centre floors it)
- **SHIFT + steer** drift · **SPACE** use your item · **P** pause · **M** mute · **R** restart · **ENTER** start
- **Touch:** one thumb steers, the other holds the centre for gas; two thumbs down drifts, a top-of-screen tap fires your item
- **Gamepad:** left stick steers, triggers pedal, bumpers drift, X/Y fires the item

## Run it

```sh
node serve.ts   # then open http://localhost:8080
```

## Layout

- `game/index.html` — the page; everything under `game/` is the game
- `game/src/config.js` — tuning constants, cup roster, item table, palette
- `game/src/track.js` — the Ember Coast circuit, scenery, shortcut, minimap outline
- `game/src/karts.js` — player physics, AI rivals, rockets, laps and standings
- `game/src/items.js` — item-box lottery weighted by position, item effects
- `game/src/render.js` — pseudo-3D road, karts, scenery, particles and HUD
- `game/src/audio.js` — procedural WebAudio engine, effects and music
- `game/src/input.js` — keyboard, pointer and gamepad driving
- `game/src/main.js` — boot, fixed-step loop, screen flow
- `game/src/shots.js` — staged screenshot scenes (`?shot=grid|race|drift|finish`)
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output` with `dossier.json`

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
