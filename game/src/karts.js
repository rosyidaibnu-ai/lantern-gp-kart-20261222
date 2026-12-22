// Kart state and race logic: player physics (steer, drift-to-boost,
// off-road, shortcut pads), seven AI rivals with racing lines and
// gentle rubber-banding, kart-to-kart bumps, ink spins, laps,
// standings and the finish.

import {
  ACCEL, BOOST_SPEED, BRAKE, CENTRIFUGAL, DECEL, DRIFT_BOOST_TIME,
  DRIFT_CHARGE_TIME, DRIFT_STEER_BONUS, ITEMS, KART_COUNT, MAX_SPEED,
  OFFROAD_DECEL, OFFROAD_LIMIT, PLAYER_Z, ROSTER, SEG_LEN, SPIN_TIME,
  STEER_RATE, TOTAL_LAPS, clamp, makeRng, overlap,
} from './config.js';
import { gapAhead, resetBoxes, segmentAt, wrapZ } from './track.js';
import { collectBoxes, tickTrackItems, useItem } from './items.js';
import { sfx } from './audio.js';

function freshKart(spec, index) {
  return {
    index,
    name: spec.name,
    paint: spec.paint,
    trim: spec.trim,
    suit: spec.suit,
    skill: spec.skill,
    home: spec.home,
    isPlayer: index === 0,
    z: 0,               // position around the loop, world units
    offset: 0,          // lateral position, -1..1 across the road
    speed: 0,
    progress: 0,        // total distance raced (laps folded in)
    lap: 1,
    place: index + 1,
    finished: false,
    finishTime: null,
    item: null,
    itemFlash: 0,
    boost: 0,
    shield: 0,
    magnet: 0,
    spin: 0,            // seconds of spin remaining (exactly one spin)
    spinAngle: 0,
    grace: 0,           // post-spin invulnerability so hits never chain
    drift: 0,           // seconds spent drifting in this slide
    driftDir: 0,
    steerVisual: 0,     // -1..1 for drawing the kart's lean
    wobble: index * 1.7,
    aiItemTimer: 4 + index * 1.3,
    bumpCooldown: 0,
  };
}

export function makeRace() {
  return {
    phase: 'title',     // title | countdown | racing | paused | finished
    karts: ROSTER.map(freshKart),
    time: 0,
    countdown: 0,
    lastCount: 4,
    message: '',
    messageUntil: 0,
    results: null,
    rng: makeRng(987654321),
    shake: 0,
  };
}

export function playerOf(race) {
  return race.karts[0];
}

// Two-wide grid behind the gantry, player on the second row so the
// opening seconds are a fight through the pack, not a parade.
export function startRace(race, track) {
  resetBoxes(track);
  race.time = 0;
  race.results = null;
  race.message = '';
  race.messageUntil = 0;
  race.rng = makeRng(987654321);
  const gridOrder = [1, 2, 0, 3, 4, 5, 6, 7]; // roster index per grid slot
  gridOrder.forEach((rosterIdx, slot) => {
    const kart = race.karts[rosterIdx];
    const row = Math.floor(slot / 2);
    kart.z = wrapZ(track, (2 - row * 2.2) * SEG_LEN);
    kart.offset = slot % 2 === 0 ? -0.42 : 0.42;
    kart.speed = 0;
    kart.progress = -row * 2.2 * SEG_LEN;
    kart.lap = 1;
    kart.finished = false;
    kart.finishTime = null;
    kart.item = null;
    kart.boost = 0;
    kart.shield = 0;
    kart.magnet = 0;
    kart.spin = 0;
    kart.spinAngle = 0;
    kart.grace = 0;
    kart.drift = 0;
    kart.driftDir = 0;
    kart.aiItemTimer = 5 + rosterIdx * 1.7;
  });
  updateStandings(race);
  race.phase = 'countdown';
  race.countdown = 3.6;
  race.lastCount = 4;
}

export function standings(race) {
  return [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
}

function updateStandings(race) {
  standings(race).forEach((kart, i) => { kart.place = i + 1; });
}

function say(race, text, seconds = 2.4) {
  race.message = text;
  race.messageUntil = race.time + seconds;
}

function dropInkBehind(track) {
  return (kart) => {
    const seg = segmentAt(track, kart.z - SEG_LEN * 1.5);
    seg.splashes.push({ offset: clamp(kart.offset, -0.9, 0.9), ttl: 14 });
  };
}

// A hit spins a kart exactly once; a shield eats the hit instead.
function hitKart(race, kart) {
  if (kart.spin > 0 || kart.grace > 0 || kart.finished) return;
  if (kart.shield > 0) {
    kart.shield = 0;
    kart.grace = 1.2;
    if (kart.isPlayer) { sfx.shieldPop(); say(race, 'Shield saved you!'); }
    return;
  }
  kart.spin = SPIN_TIME;
  kart.spinAngle = 0;
  kart.boost = 0;
  kart.drift = 0;
  if (kart.isPlayer) {
    sfx.spin();
    race.shake = 0.5;
    say(race, 'Spun out!');
  }
}

function moveKart(race, track, kart, dt) {
  const before = kart.z;
  kart.z = wrapZ(track, kart.z + kart.speed * dt);
  kart.progress += kart.speed * dt;
  // Crossing the gantry line (segment 3) starts a new lap.
  const lineZ = 3 * SEG_LEN;
  if (kart.speed > 0 && gapAhead(track, before, lineZ) < kart.speed * dt + 1
      && gapAhead(track, before, kart.z) < SEG_LEN * 2 && race.time > 5) {
    kart.lap += 1;
    if (kart.lap > TOTAL_LAPS && !kart.finished) {
      kart.finished = true;
      kart.finishTime = race.time;
      if (kart.isPlayer) finishRace(race);
    } else if (kart.isPlayer) {
      if (kart.lap === TOTAL_LAPS) { say(race, 'FINAL LAP!', 2.8); sfx.finalLap(); }
      else { say(race, `Lap ${kart.lap} / ${TOTAL_LAPS}`); sfx.lap(); }
    }
  }
}

function finishRace(race) {
  race.phase = 'finished';
  // Rivals still out get projected times from their remaining distance.
  const order = standings(race);
  race.results = order.map((kart, i) => ({
    name: kart.name,
    paint: kart.paint,
    isPlayer: kart.isPlayer,
    time: kart.finishTime ?? race.time + (order[0].progress - kart.progress) / (MAX_SPEED * 0.82) + i * 0.4,
  }));
  const place = order.findIndex((k) => k.isPlayer) + 1;
  say(race, place === 1 ? 'You win the Ember Cup!' : `Finished ${ordinal(place)}`, 99);
  sfx.fanfare();
}

export function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}

function updatePlayer(race, track, input, dt) {
  const kart = playerOf(race);
  const seg = segmentAt(track, kart.z + PLAYER_Z);
  const speedPct = kart.speed / MAX_SPEED;
  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  kart.steerVisual += (steer - kart.steerVisual) * Math.min(1, dt * 10);

  // Drift: hold SHIFT while steering at speed. The slide charges;
  // releasing after a full charge fires the boost.
  const wantDrift = input.drift && steer !== 0 && kart.speed > MAX_SPEED * 0.42 && kart.spin <= 0;
  if (wantDrift) {
    if (kart.drift === 0) kart.driftDir = steer;
    kart.drift += dt;
  } else if (kart.drift > 0) {
    if (kart.drift >= DRIFT_CHARGE_TIME) {
      kart.boost = Math.max(kart.boost, DRIFT_BOOST_TIME);
      sfx.boost();
      say(race, 'Drift boost!', 1.1);
    }
    kart.drift = 0;
    kart.driftDir = 0;
  }
  const drifting = kart.drift > 0;
  const steerRate = STEER_RATE * (drifting ? DRIFT_STEER_BONUS : 1) * (0.35 + speedPct * 0.85);
  kart.offset += steer * steerRate * dt;
  kart.offset -= seg.curve * CENTRIFUGAL * speedPct * dt * (drifting ? 0.55 : 1);
  kart.offset = clamp(kart.offset, -2.1, 2.1);

  // Pedals, boost ceiling and the off-road penalty. The lantern cut
  // is paved, so its shoulder counts as road — and its pads boost.
  const onRoad = Math.abs(kart.offset) <= 1 || seg.shortcut;
  if (seg.shortcut && Math.abs(kart.offset) > 1 && kart.speed > MAX_SPEED * 0.5) {
    kart.boost = Math.max(kart.boost, 0.55);
  }
  const ceiling = kart.boost > 0 || kart.magnet > 0 ? BOOST_SPEED : MAX_SPEED;
  if (kart.spin > 0) {
    kart.speed = Math.max(0, kart.speed + DECEL * 2.2 * dt);
  } else if (input.up) {
    kart.speed += ACCEL * dt * (kart.boost > 0 ? 1.5 : 1);
  } else if (input.down) {
    kart.speed += BRAKE * dt;
  } else {
    kart.speed += DECEL * dt;
  }
  if (!onRoad && kart.speed > OFFROAD_LIMIT) kart.speed += OFFROAD_DECEL * dt;
  kart.speed = clamp(kart.speed, 0, ceiling);
  if (kart.boost <= 0 && kart.magnet <= 0 && kart.speed > MAX_SPEED) {
    kart.speed = Math.max(MAX_SPEED, kart.speed - ACCEL * 1.4 * dt);
  }

  if (input.itemPressed) {
    if (useItem(kart, dropInkBehind(track), true)) {
      // message set below from the item that fired
    }
  }
}

function updateRival(race, track, kart, dt) {
  const seg = segmentAt(track, kart.z);
  const ahead = segmentAt(track, kart.z + SEG_LEN * 14);
  const player = playerOf(race);

  // Racing line: drift toward the inside of the coming curve, with a
  // personal home lane and a slow wobble so the pack feels alive.
  kart.wobble += dt * (0.5 + kart.skill * 0.4);
  const lineTarget = clamp(
    kart.home * 0.55 - ahead.curve * 0.11 + Math.sin(kart.wobble) * 0.16,
    -0.82, 0.82,
  );
  // Steer around ink and slower karts directly ahead.
  let avoid = 0;
  for (const splash of segmentAt(track, kart.z + SEG_LEN * 4).splashes) {
    if (Math.abs(splash.offset - kart.offset) < 0.45) avoid = splash.offset > kart.offset ? -0.55 : 0.55;
  }
  for (const other of race.karts) {
    if (other === kart) continue;
    const gap = gapAhead(track, kart.z, other.z);
    if (gap > 0 && gap < SEG_LEN * 5 && Math.abs(other.offset - kart.offset) < 0.4) {
      avoid = other.offset > kart.offset ? -0.5 : 0.5;
    }
  }
  const target = clamp(lineTarget + avoid, -0.9, 0.9);
  kart.offset += clamp(target - kart.offset, -dt * 1.5, dt * 1.5);
  kart.offset -= seg.curve * CENTRIFUGAL * (kart.speed / MAX_SPEED) * dt * 0.82;
  kart.offset = clamp(kart.offset, -1.15, 1.15);
  kart.steerVisual = clamp((target - kart.offset) * 2, -1, 1);
  kart.drift = Math.abs(seg.curve) > 3.6 && kart.speed > MAX_SPEED * 0.6 ? kart.drift + dt : 0;
  kart.driftDir = kart.drift > 0 ? Math.sign(seg.curve) : 0;

  // Pace: skill sets the ceiling, sharp curves demand a lift, and a
  // gentle rubber band keeps the cup honest without teleporting.
  const gapToPlayer = kart.progress - player.progress;
  const band = clamp(1 - gapToPlayer / (SEG_LEN * 900), 0.94, 1.05);
  let ceiling = MAX_SPEED * kart.skill * band;
  if (kart.boost > 0 || kart.magnet > 0) ceiling = BOOST_SPEED * 0.97;
  const curveLoad = Math.abs(ahead.curve);
  if (curveLoad > 3.4) ceiling = Math.min(ceiling, MAX_SPEED * (1.01 - (curveLoad - 3.4) * 0.03));
  if (kart.spin > 0) ceiling = 0;
  const rate = kart.speed < ceiling ? ACCEL * 0.92 : BRAKE * 0.55;
  kart.speed = clamp(kart.speed + rate * dt, 0, Math.max(ceiling, 0));
  if (Math.abs(kart.offset) > 1 && kart.speed > OFFROAD_LIMIT) kart.speed += OFFROAD_DECEL * dt;

  // Rivals spend items on a timer: defence early, ink when chased.
  kart.aiItemTimer -= dt;
  if (kart.item && kart.aiItemTimer <= 0 && kart.spin <= 0) {
    useItem(kart, dropInkBehind(track), false);
    kart.aiItemTimer = 3.5 + race.rng() * 4.5;
  }
}

function kartCollisions(race, track) {
  const player = playerOf(race);
  for (const kart of race.karts) {
    if (kart === player) continue;
    const gap = gapAhead(track, player.z, kart.z);
    const near = gap < SEG_LEN * 1.15 || gap > track.trackLength - SEG_LEN * 1.15;
    if (!near || !overlap(player.offset, 0.44, kart.offset, 0.44, 0.85)) continue;
    // A faster kart rear-ending a slower one trades paint, not places:
    // speeds equalise a little and both get nudged apart.
    const push = player.offset < kart.offset ? -1 : 1;
    player.offset = clamp(player.offset + push * 0.012, -2.1, 2.1);
    kart.offset = clamp(kart.offset - push * 0.012, -1.15, 1.15);
    if (player.speed > kart.speed + 900 && player.bumpCooldown <= 0) {
      player.speed = kart.speed + 500;
      player.bumpCooldown = 0.5;
      race.shake = Math.max(race.shake, 0.22);
      sfx.bump();
    }
    if (kart.speed > player.speed + 1400 && kart.bumpCooldown <= 0) {
      kart.speed = player.speed + 700;
      kart.bumpCooldown = 0.5;
    }
  }
  // Roadside furniture is solid at kart height.
  const seg = segmentAt(track, player.z + PLAYER_Z);
  for (const sprite of seg.sprites) {
    if (sprite.kind === 'boostpad' || sprite.kind === 'gantry') continue;
    if (overlap(player.offset, 0.4, sprite.offset, 0.34, 0.8) && player.speed > MAX_SPEED * 0.18) {
      player.speed *= 0.42;
      player.offset += player.offset < sprite.offset ? -0.09 : 0.09;
      race.shake = Math.max(race.shake, 0.4);
      sfx.bump();
      say(race, 'Clipped the scenery!', 1.2);
    }
  }
}

function tickKartTimers(kart, dt) {
  kart.boost = Math.max(0, kart.boost - dt);
  kart.shield = Math.max(0, kart.shield - dt);
  kart.magnet = Math.max(0, kart.magnet - dt);
  kart.grace = Math.max(0, kart.grace - dt);
  kart.itemFlash = Math.max(0, kart.itemFlash - dt);
  kart.bumpCooldown = Math.max(0, kart.bumpCooldown - dt);
  if (kart.spin > 0) {
    kart.spin = Math.max(0, kart.spin - dt);
    kart.spinAngle += dt * 9.5;
    if (kart.spin === 0) {
      kart.spinAngle = 0;
      kart.grace = 1.4;
    }
  }
}

export function updateRace(race, track, input, dt) {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const count = Math.ceil(race.countdown);
    if (count !== race.lastCount && count >= 0) {
      race.lastCount = count;
      sfx.countBeep(count === 0);
      if (count === 0) say(race, 'GO!', 1.2);
    }
    if (race.countdown <= 0) race.phase = 'racing';
    return;
  }
  if (race.phase !== 'racing') return;

  race.time += dt;
  race.shake = Math.max(0, race.shake - dt * 1.6);
  tickTrackItems(track, dt);

  const player = playerOf(race);
  const heldBefore = player.item;
  updatePlayer(race, track, input, dt);
  if (heldBefore && !player.item) {
    say(race, `${ITEMS[heldBefore].label} — ${ITEMS[heldBefore].blurb}`, 1.6);
  }
  for (const kart of race.karts) {
    if (!kart.isPlayer) updateRival(race, track, kart, dt);
  }
  for (const kart of race.karts) {
    tickKartTimers(kart, dt);
    moveKart(race, track, kart, dt);
    // Item boxes and ink live on the segment under the kart.
    const seg = segmentAt(track, kart.z);
    collectBoxes(kart, seg, kart.place, race.rng, kart.isPlayer);
    for (const splash of seg.splashes) {
      if (overlap(kart.offset, 0.4, splash.offset, 0.4, 0.8)) hitKart(race, kart);
    }
  }
  kartCollisions(race, track);
  updateStandings(race);
}

export { KART_COUNT };
