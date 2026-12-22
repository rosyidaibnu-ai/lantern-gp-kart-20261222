// Item boxes and what they hand out. The draw is weighted by race
// position so the cup stays close: the leader mostly pulls defence,
// the back of the field pulls comebacks. Effects themselves are
// applied in karts.js; this file owns the lottery and the timers.

import {
  BOOST_TIME, ITEM_RESPAWN, MAGNET_TIME, SHIELD_TIME, overlap,
} from './config.js';
import { sfx } from './audio.js';

// Weights per position band: [pepper, shield, ink, magnet].
const WEIGHTS = [
  [3, 5, 4, 0],   // 1st: defend the lead
  [4, 3, 3, 1],   // 2nd-3rd
  [5, 2, 2, 3],   // midfield
  [4, 1, 1, 6],   // tail: reel somebody in
];

export function drawItem(place, rng) {
  const band = place <= 1 ? 0 : place <= 3 ? 1 : place <= 6 ? 2 : 3;
  const weights = WEIGHTS[band];
  const keys = ['pepper', 'shield', 'ink', 'magnet'];
  let total = 0;
  for (const w of weights) total += w;
  let roll = rng() * total;
  for (let i = 0; i < keys.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return keys[i];
  }
  return 'pepper';
}

// A kart crossing a live box with empty hands picks the item up.
// Returns true when the player grabbed one (for the HUD flash).
export function collectBoxes(kart, segment, place, rng, isPlayer) {
  if (kart.item || kart.spin > 0) return false;
  for (const box of segment.boxes) {
    if (box.takenFor > 0) continue;
    if (overlap(kart.offset, 0.42, box.offset, 0.34, 1)) {
      box.takenFor = ITEM_RESPAWN;
      kart.item = drawItem(place, rng);
      kart.itemFlash = 1.6;
      if (isPlayer) sfx.itemPickup();
      return isPlayer;
    }
  }
  return false;
}

// Fire the held item. `dropInk(segment, offset)` is supplied by the
// race so items.js never has to know the track layout.
export function useItem(kart, dropInk, isPlayer) {
  if (!kart.item || kart.spin > 0) return false;
  const kind = kart.item;
  kart.item = null;
  if (kind === 'pepper') {
    kart.boost = Math.max(kart.boost, BOOST_TIME);
    if (isPlayer) sfx.boost();
  } else if (kind === 'shield') {
    kart.shield = SHIELD_TIME;
    if (isPlayer) sfx.shieldUp();
  } else if (kind === 'magnet') {
    kart.magnet = MAGNET_TIME;
    kart.boost = Math.max(kart.boost, MAGNET_TIME * 0.8);
    if (isPlayer) sfx.boost();
  } else if (kind === 'ink') {
    dropInk(kart);
    if (isPlayer) sfx.inkDrop();
  }
  return true;
}

// Tick box respawns and ink puddle lifetimes across the whole track.
// Only segments near karts matter, but the loop is tiny either way.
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
