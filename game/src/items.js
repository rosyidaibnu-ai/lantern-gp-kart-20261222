// Lantern boxes and the lottery inside them. The draw is weighted by
// race position so the cup stays close: the leader mostly pulls
// defence, midfield pulls pace, and the tail pulls genuine comebacks
// — a magnet to reel the pack in, a sparkler rocket to clear a path.
// A fresh pickup spins in the slot for a beat before it can fire,
// which is the half-second of hope every kart racer runs on.

import {
  BOOST_TIME, ITEM_KEYS, ITEM_RESPAWN, MAGNET_TIME, SHIELD_TIME, overlap,
} from './config.js';
import { sfx } from './audio.js';

// Weights per position band, in ITEM_KEYS order:
// [pepper, shield, ink, rocket, magnet].
const POSITION_WEIGHTS = [
  [3, 5, 4, 0, 0],   // 1st: defend the lead, no free speed
  [4, 3, 3, 2, 1],   // 2nd–3rd: fight, but fairly
  [5, 2, 2, 3, 3],   // midfield: pace and a punch
  [4, 1, 1, 4, 6],   // tail: reel somebody in, hard
];

export function drawItem(place, rng) {
  const band = place <= 1 ? 0 : place <= 3 ? 1 : place <= 6 ? 2 : 3;
  const weights = POSITION_WEIGHTS[band];
  let total = 0;
  for (const w of weights) total += w;
  let roll = rng() * total;
  for (let i = 0; i < ITEM_KEYS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return ITEM_KEYS[i];
  }
  return 'pepper';
}

// A kart crossing a live box with empty hands takes the prize. The
// slot spins for 0.65s (kart.itemSpin) before the item can fire.
export function collectBoxes(kart, segment, place, rng, isPlayer) {
  if (kart.item || kart.spin > 0) return false;
  for (const box of segment.boxes) {
    if (box.takenFor > 0) continue;
    if (!overlap(kart.offset, 0.42, box.offset, 0.34, 1)) continue;
    box.takenFor = ITEM_RESPAWN;
    kart.item = drawItem(place, rng);
    kart.itemSpin = 0.65;
    kart.itemFlash = 1.6;
    if (isPlayer) sfx.itemPickup();
    return isPlayer;
  }
  return false;
}

// Fire the held item. Track-bound effects arrive as callbacks from
// the race (dropInk, launchRocket) so this file never needs the map.
export function useItem(kart, effects, isPlayer) {
  if (!kart.item || kart.spin > 0 || kart.itemSpin > 0) return false;
  const kind = kart.item;
  kart.item = null;
  if (kind === 'pepper') {
    kart.boost = Math.max(kart.boost, BOOST_TIME);
    if (isPlayer) sfx.boost();
  } else if (kind === 'shield') {
    kart.shield = SHIELD_TIME;
    if (isPlayer) sfx.shieldUp();
  } else if (kind === 'magnet') {
    // The magnet is a stronger, longer pull than a plain pepper:
    // it is the tail-ender's ticket back into the fight.
    kart.magnet = MAGNET_TIME;
    kart.boost = Math.max(kart.boost, MAGNET_TIME * 0.85);
    if (isPlayer) sfx.magnetPull();
  } else if (kind === 'rocket') {
    effects.launchRocket(kart);
    if (isPlayer) sfx.rocketLaunch();
  } else if (kind === 'ink') {
    effects.dropInk(kart);
    if (isPlayer) sfx.inkDrop();
  }
  return true;
}

// Box respawns and ink-puddle lifetimes tick across the whole loop;
// only slices near karts matter, but the sweep is tiny either way.
export function tickTrackItems(track, dt) {
  for (const seg of track.segments) {
    for (const box of seg.boxes) {
      if (box.takenFor > 0) box.takenFor = Math.max(0, box.takenFor - dt);
    }
    for (let i = seg.splashes.length - 1; i >= 0; i--) {
      seg.splashes[i].ttl -= dt;
      if (seg.splashes[i].ttl <= 0) seg.splashes.splice(i, 1);
    }
  }
}
