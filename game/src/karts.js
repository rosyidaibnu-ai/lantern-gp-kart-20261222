// Kart state and the race itself. Player physics: steering with a
// drift that charges blue then gold sparks, off-road bite, the paved
// lantern cut, slipstream drafting and a rocket start off the grid.
// Seven AI rivals run racing lines, dodge ink, spend items by temper
// and rubber-band just enough to keep the cup honest. Sparkler
// rockets hunt the kart ahead; a hit spins its victim exactly once.
// Laps, lap times, standings, gaps and the finish all settle here.

import {
  ACCEL, BOOST_SPEED, BRAKE, CENTRIFUGAL, DECEL, DRIFT_BOOST_TIME,
  DRIFT_CHARGE_TIME, DRIFT_STEER_BONUS, ITEMS, MAX_SPEED, OFFROAD_DECEL,
  OFFROAD_LIMIT, PLAYER_Z, ROCKET_LIFE, ROCKET_SPEED, ROSTER, SEG_LEN,
  SLIPSTREAM_GAP, SLIPSTREAM_TIME, SPIN_TIME, STEER_RATE, SUPER_BOOST_TIME,
  SUPER_CHARGE_TIME, TOTAL_LAPS, clamp, makeRng, ordinal, overlap,
} from './config.js';
import { gapAhead, resetBoxes, segmentAt, wrapZ } from './track.js';
import { collectBoxes, tickTrackItems, useItem } from './items.js';
import { sfx } from './audio.js';

export { ordinal };

function freshKart(spec, index) {
  return {
    index,
    name: spec.name,
    paint: spec.paint,
    trim: spec.trim,
    suit: spec.suit,
    skill: spec.skill,
    home: spec.home,
    temper: spec.temper,
    isPlayer: index === 0,
    z: 0,               // position around the loop, world units
    offset: 0,          // lateral place, -1..1 across the tarmac
    speed: 0,
    progress: 0,        // total distance raced, laps folded in
    lap: 1,
    lapStartedAt: 0,
    lastLapTime: null,
    bestLapTime: null,
    place: index + 1,
    lastPlace: index + 1,
    finished: false,
    finishTime: null,
    item: null,
    itemSpin: 0,        // slot still spinning; item cannot fire yet
    itemFlash: 0,
    boost: 0,
    shield: 0,
    magnet: 0,
    spin: 0,            // seconds of spin left (exactly one spin)
    spinAngle: 0,
    grace: 0,           // post-hit mercy so hits never chain
    drift: 0,           // seconds held in the current slide
    driftDir: 0,
    driftTier: 0,       // 0 none, 1 blue sparks, 2 gold sparks
    slipstream: 0,      // seconds spent in somebody's wake
    steerVisual: 0,     // -1..1, for drawing the kart's lean
    wobble: index * 1.7,
    aiItemTimer: 4 + index * 1.3,
    aiMistake: 0,       // seconds of rare AI wobble left
    bumpCooldown: 0,
    wrongWay: false,
  };
}

export function makeRace() {
  return {
    phase: 'title',     // title | countdown | racing | paused | finished
    karts: ROSTER.map(freshKart),
    rockets: [],        // live sparkler rockets {z, offset, owner, ttl}
    particles: [],      // dust, sparks, confetti for the renderer
    time: 0,
    countdown: 0,
    lastCount: 4,
    gasHeldAtGo: 0,     // rocket-start timing window
    message: '',
    messageUntil: 0,
    banner: '',         // big centre call: FINAL LAP, WRONG WAY…
    bannerUntil: 0,
    results: null,
    rng: makeRng(987654321),
    shake: 0,
  };
}

export function playerOf(race) {
  return race.karts[0];
}

// Two-wide grid behind the gantry, you on the second row so the
// opening seconds are a fight through the pack, not a parade.
export function startRace(race, track) {
  resetBoxes(track);
  race.time = 0;
  race.results = null;
  race.message = '';
  race.messageUntil = 0;
  race.banner = '';
  race.bannerUntil = 0;
  race.rockets.length = 0;
  race.particles.length = 0;
  race.rng = makeRng(987654321);
  const gridOrder = [1, 2, 0, 3, 4, 5, 6, 7]; // roster index per slot
  gridOrder.forEach((rosterIdx, slot) => {
    const kart = race.karts[rosterIdx];
    const row = Math.floor(slot / 2);
    kart.z = wrapZ(track, (2 - row * 2.2) * SEG_LEN);
    kart.offset = slot % 2 === 0 ? -0.42 : 0.42;
    kart.speed = 0;
    kart.progress = -row * 2.2 * SEG_LEN;
    kart.lap = 1;
    kart.lapStartedAt = 0;
    kart.lastLapTime = null;
    kart.bestLapTime = null;
    kart.finished = false;
    kart.finishTime = null;
    kart.item = null;
    kart.itemSpin = 0;
    kart.boost = 0;
    kart.shield = 0;
    kart.magnet = 0;
    kart.spin = 0;
    kart.spinAngle = 0;
    kart.grace = 0;
    kart.drift = 0;
    kart.driftDir = 0;
    kart.driftTier = 0;
    kart.slipstream = 0;
    kart.aiItemTimer = 5 + rosterIdx * 1.7;
    kart.aiMistake = 0;
  });
  updateStandings(race);
  race.phase = 'countdown';
  race.countdown = 3.6;
  race.lastCount = 4;
  race.gasHeldAtGo = 0;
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

// Seconds of road between the player and the karts either side,
// for the HUD gap readout. Rough is fine; honest is what matters.
export function playerGaps(race) {
  const order = standings(race);
  const me = order.findIndex((k) => k.isPlayer);
  const toSeconds = (gap) => gap / (MAX_SPEED * 0.85);
  return {
    ahead: me > 0 ? toSeconds(order[me - 1].progress - order[me].progress) : null,
    aheadName: me > 0 ? order[me - 1].name : null,
    behind: me < order.length - 1 ? toSeconds(order[me].progress - order[me + 1].progress) : null,
    behindName: me < order.length - 1 ? order[me + 1].name : null,
  };
}

function say(race, text, seconds = 2.4) {
  race.message = text;
  race.messageUntil = race.time + seconds;
}

function shout(race, text, seconds = 2.2) {
  race.banner = text;
  race.bannerUntil = race.time + seconds;
}

function spawnParticles(race, kind, z, offset, count, color) {
  for (let i = 0; i < count; i++) {
    race.particles.push({
      kind, z, offset,
      drift: (race.rng() - 0.5) * 0.5,
      rise: race.rng(),
      ttl: 0.5 + race.rng() * 0.6,
      color,
    });
  }
  if (race.particles.length > 260) {
    race.particles.splice(0, race.particles.length - 260);
  }
}

function itemEffects(race, track) {
  return {
    dropInk(kart) {
      const seg = segmentAt(track, kart.z - SEG_LEN * 1.5);
      seg.splashes.push({ offset: clamp(kart.offset, -0.9, 0.9), ttl: 14 });
    },
    launchRocket(kart) {
      race.rockets.push({
        z: wrapZ(track, kart.z + SEG_LEN * 1.2),
        offset: kart.offset,
        owner: kart,
        ttl: ROCKET_LIFE,
        wobble: race.rng() * 6.28,
      });
    },
  };
}

// A hit spins a kart exactly once; a bubble shield eats it instead,
// and a grace window afterwards means hits can never chain.
function hitKart(race, kart, cause) {
  if (kart.spin > 0 || kart.grace > 0 || kart.finished) return false;
  if (kart.shield > 0) {
    kart.shield = 0;
    kart.grace = 1.2;
    spawnParticles(race, 'spark', kart.z, kart.offset, 10, '#57c8ff');
    if (kart.isPlayer) { sfx.shieldPop(); say(race, 'Shield saved you!'); }
    return true;
  }
  kart.spin = SPIN_TIME;
  kart.spinAngle = 0;
  kart.boost = 0;
  kart.drift = 0;
  kart.driftTier = 0;
  spawnParticles(race, 'star', kart.z, kart.offset, 8, '#ffd23e');
  if (kart.isPlayer) {
    sfx.spin();
    race.shake = 0.5;
    say(race, cause === 'rocket' ? 'Rocket hit — spun out!' : 'Spun out!');
  } else if (cause === 'rocket') {
    sfx.rocketHit();
    say(race, `${kart.name} takes the rocket!`, 1.6);
  }
  return true;
}

function moveKart(race, track, kart, dt) {
  const before = kart.z;
  kart.z = wrapZ(track, kart.z + kart.speed * dt);
  kart.progress += kart.speed * dt;
  // Crossing the gantry line (segment 3) closes the lap.
  const lineZ = 3 * SEG_LEN;
  const crossed = kart.speed > 0
    && gapAhead(track, before, lineZ) < kart.speed * dt + 1
    && gapAhead(track, before, kart.z) < SEG_LEN * 2
    && race.time > 5;
  if (!crossed) return;
  const lapTime = race.time - kart.lapStartedAt;
  kart.lapStartedAt = race.time;
  if (kart.lap >= 1 && lapTime > 10) {
    kart.lastLapTime = lapTime;
    if (!kart.bestLapTime || lapTime < kart.bestLapTime) kart.bestLapTime = lapTime;
  }
  kart.lap += 1;
  if (kart.lap > TOTAL_LAPS && !kart.finished) {
    kart.finished = true;
    kart.finishTime = race.time;
    if (kart.isPlayer) finishRace(race);
  } else if (kart.isPlayer) {
    if (kart.lap === TOTAL_LAPS) { shout(race, 'FINAL LAP!', 2.4); sfx.finalLap(); }
    else { say(race, `Lap ${kart.lap} / ${TOTAL_LAPS}`); sfx.lap(); }
  }
}

function finishRace(race) {
  race.phase = 'finished';
  const order = standings(race);
  race.results = order.map((kart, i) => ({
    name: kart.name,
    paint: kart.paint,
    trim: kart.trim,
    isPlayer: kart.isPlayer,
    bestLap: kart.bestLapTime,
    // Rivals still out get projected times from the road they owe.
    time: kart.finishTime
      ?? race.time + (order[0].progress - kart.progress) / (MAX_SPEED * 0.82) + i * 0.4,
  }));
  const place = order.findIndex((k) => k.isPlayer) + 1;
  say(race, place === 1 ? 'You win the Ember Cup!' : `Finished ${ordinal(place)}`, 99);
  sfx.fanfare();
  const player = playerOf(race);
  const colors = ['#ffd23e', '#e63b4e', '#57c8ff', '#2fae5f', '#ef6fb0', '#fff6e5'];
  for (let i = 0; i < 90; i++) {
    spawnParticles(race, 'confetti', player.z + race.rng() * SEG_LEN * 6,
      (race.rng() - 0.5) * 1.8, 1, colors[i % colors.length]);
  }
}

// Drafting: sit in a rival's wake, lined up and close, and the air
// itself pays you a boost. The comeback that rewards patience.
function updateSlipstream(race, track, kart, dt) {
  let inWake = false;
  if (kart.speed > MAX_SPEED * 0.55 && kart.spin <= 0) {
    for (const other of race.karts) {
      if (other === kart) continue;
      const gap = gapAhead(track, kart.z, other.z);
      if (gap > SEG_LEN * 1.2 && gap < SLIPSTREAM_GAP
          && Math.abs(other.offset - kart.offset) < 0.34) {
        inWake = true;
        break;
      }
    }
  }
  if (!inWake) {
    kart.slipstream = Math.max(0, kart.slipstream - dt * 2);
    return;
  }
  kart.slipstream += dt;
  if (kart.slipstream >= SLIPSTREAM_TIME) {
    kart.slipstream = 0;
    kart.boost = Math.max(kart.boost, 1.0);
    spawnParticles(race, 'spark', kart.z, kart.offset, 8, '#bfe8e2');
    if (kart.isPlayer) { sfx.slipstream(); say(race, 'Slipstream boost!', 1.2); }
  }
}

function updatePlayer(race, track, input, dt) {
  const kart = playerOf(race);
  const seg = segmentAt(track, kart.z + PLAYER_Z);
  const speedPct = kart.speed / MAX_SPEED;
  const steer = clamp(
    typeof input.steerAxis === 'number' && input.steerAxis !== 0
      ? input.steerAxis
      : (input.right ? 1 : 0) - (input.left ? 1 : 0),
    -1, 1,
  );
  kart.steerVisual += (steer - kart.steerVisual) * Math.min(1, dt * 10);

  // Drift: hold SHIFT and steer at pace. Blue sparks at 0.8s, gold
  // at 1.7s; releasing fires the tier you earned, never a lesser one.
  const wantDrift = input.drift && steer !== 0
    && kart.speed > MAX_SPEED * 0.42 && kart.spin <= 0;
  if (wantDrift) {
    if (kart.drift === 0) kart.driftDir = Math.sign(steer);
    kart.drift += dt;
    const tier = kart.drift >= SUPER_CHARGE_TIME ? 2
      : kart.drift >= DRIFT_CHARGE_TIME ? 1 : 0;
    if (tier > kart.driftTier) {
      kart.driftTier = tier;
      if (tier === 2) { sfx.driftSuper(); say(race, 'Gold sparks — release!', 1.0); }
      else sfx.driftCharged();
    }
    if (race.rng() < 0.55) {
      spawnParticles(race, 'spark', kart.z, kart.offset - kart.driftDir * 0.3, 1,
        kart.driftTier === 2 ? '#ffd23e' : kart.driftTier === 1 ? '#57c8ff' : '#fff6e5');
    }
  } else if (kart.drift > 0) {
    if (kart.driftTier === 2) {
      kart.boost = Math.max(kart.boost, SUPER_BOOST_TIME);
      sfx.superBoost();
      say(race, 'SUPER drift boost!', 1.3);
    } else if (kart.driftTier === 1) {
      kart.boost = Math.max(kart.boost, DRIFT_BOOST_TIME);
      sfx.boost();
      say(race, 'Drift boost!', 1.1);
    }
    kart.drift = 0;
    kart.driftDir = 0;
    kart.driftTier = 0;
  }
  const drifting = kart.drift > 0;
  const steerRate = STEER_RATE * (drifting ? DRIFT_STEER_BONUS : 1) * (0.35 + speedPct * 0.85);
  kart.offset += steer * steerRate * dt;
  kart.offset -= seg.curve * CENTRIFUGAL * speedPct * dt * (drifting ? 0.55 : 1);
  kart.offset = clamp(kart.offset, -2.1, 2.1);

  // Pedals, boost ceiling, off-road bite. The lantern cut is paved,
  // so its shoulder counts as road — and its pads shove you onward.
  const onRoad = Math.abs(kart.offset) <= 1 || seg.shortcut;
  if (seg.shortcut && Math.abs(kart.offset) > 1 && kart.speed > MAX_SPEED * 0.5) {
    if (kart.boost < 0.55) say(race, 'Lantern cut!', 0.9);
    kart.boost = Math.max(kart.boost, 0.55);
  }
  if (!onRoad && kart.speed > MAX_SPEED * 0.3 && race.rng() < 0.7) {
    spawnParticles(race, 'dust', kart.z, kart.offset, 1, seg.shore ? '#ecb57f' : '#7a9a5a');
  }
  const ceiling = kart.boost > 0 || kart.magnet > 0 ? BOOST_SPEED : MAX_SPEED;
  if (kart.spin > 0) {
    kart.speed = Math.max(0, kart.speed + DECEL * 2.2 * dt);
  } else if (input.up) {
    kart.speed += ACCEL * dt * (kart.boost > 0 ? 1.5 : 1);
  } else if (input.down) {
    kart.speed += BRAKE * dt;
    kart.wrongWay = kart.speed <= 0 && race.phase === 'racing';
  } else {
    kart.speed += DECEL * dt;
  }
  if (input.up) kart.wrongWay = false;
  if (!onRoad && kart.speed > OFFROAD_LIMIT) kart.speed += OFFROAD_DECEL * dt;
  kart.speed = clamp(kart.speed, 0, ceiling);
  if (kart.boost <= 0 && kart.magnet <= 0 && kart.speed > MAX_SPEED) {
    kart.speed = Math.max(MAX_SPEED, kart.speed - ACCEL * 1.4 * dt);
  }

  if (input.itemPressed) useItem(kart, itemEffects(race, track), true);
}

function updateRival(race, track, kart, dt) {
  const seg = segmentAt(track, kart.z);
  const ahead = segmentAt(track, kart.z + SEG_LEN * 14);
  const player = playerOf(race);

  // Racing line: lean to the inside of the coming curve from a home
  // lane, with a slow personal wobble so the pack feels alive.
  kart.wobble += dt * (0.5 + kart.skill * 0.4);
  let lineTarget = clamp(
    kart.home * 0.55 - ahead.curve * 0.11 + Math.sin(kart.wobble) * 0.16,
    -0.82, 0.82,
  );
  // The brave ones take the lantern cut when it opens beside them.
  if (seg.shortcut && kart.temper > 0.6) lineTarget = -1.35;
  // Steer around ink and slower karts directly ahead.
  let avoid = 0;
  for (const splash of segmentAt(track, kart.z + SEG_LEN * 4).splashes) {
    if (Math.abs(splash.offset - kart.offset) < 0.45) {
      avoid = splash.offset > kart.offset ? -0.55 : 0.55;
    }
  }
  for (const other of race.karts) {
    if (other === kart) continue;
    const gap = gapAhead(track, kart.z, other.z);
    if (gap > 0 && gap < SEG_LEN * 5 && Math.abs(other.offset - kart.offset) < 0.4) {
      avoid = other.offset > kart.offset ? -0.5 : 0.5;
    }
  }
  // Rare mistakes: a rival runs wide for a second, once in a while,
  // so no race is ever a metronome.
  if (kart.aiMistake > 0) {
    kart.aiMistake -= dt;
    lineTarget = clamp(lineTarget + Math.sign(kart.home || 1) * 0.7, -1.05, 1.05);
  } else if (race.rng() < dt * 0.012 * (1.2 - kart.temper)) {
    kart.aiMistake = 0.9;
  }
  const target = clamp(lineTarget + avoid, -1.45, 0.9);
  kart.offset += clamp(target - kart.offset, -dt * 1.5, dt * 1.5);
  kart.offset -= seg.curve * CENTRIFUGAL * (kart.speed / MAX_SPEED) * dt * 0.82;
  kart.offset = clamp(kart.offset, -1.6, 1.15);
  kart.steerVisual = clamp((target - kart.offset) * 2, -1, 1);
  const sliding = Math.abs(seg.curve) > 3.6 && kart.speed > MAX_SPEED * 0.6;
  kart.drift = sliding ? kart.drift + dt : 0;
  kart.driftDir = kart.drift > 0 ? Math.sign(seg.curve) : 0;
  kart.driftTier = kart.drift >= SUPER_CHARGE_TIME ? 2
    : kart.drift >= DRIFT_CHARGE_TIME ? 1 : 0;
  if (!sliding && kart.driftTier === 0 && kart.wasDrifting) {
    kart.boost = Math.max(kart.boost, DRIFT_BOOST_TIME * 0.8);
  }
  kart.wasDrifting = sliding;

  // Pace: skill sets the ceiling, sharp curves demand a lift, and a
  // gentle rubber band keeps the cup honest without teleporting.
  const gapToPlayer = kart.progress - player.progress;
  const band = clamp(1 - gapToPlayer / (SEG_LEN * 700), 0.95, 1.07);
  let ceiling = MAX_SPEED * kart.skill * band;
  if (kart.boost > 0 || kart.magnet > 0) ceiling = BOOST_SPEED * 0.97;
  const curveLoad = Math.abs(ahead.curve);
  if (curveLoad > 3.4) {
    ceiling = Math.min(ceiling, MAX_SPEED * (1.03 - (curveLoad - 3.4) * 0.022));
  }
  if (kart.spin > 0) ceiling = 0;
  if (kart.aiMistake > 0) ceiling = Math.min(ceiling, MAX_SPEED * 0.86);
  const rate = kart.speed < ceiling ? ACCEL * 0.92 : BRAKE * 0.55;
  kart.speed = clamp(kart.speed + rate * dt, 0, Math.max(ceiling, 0));
  const onRoad = Math.abs(kart.offset) <= 1 || seg.shortcut;
  if (!onRoad && kart.speed > OFFROAD_LIMIT) kart.speed += OFFROAD_DECEL * dt;

  // Rivals spend items by temper: shields up front, rockets when a
  // target is in range, ink when somebody is breathing on them.
  kart.aiItemTimer -= dt;
  if (kart.item && kart.itemSpin <= 0 && kart.aiItemTimer <= 0 && kart.spin <= 0) {
    let want = race.rng() < 0.35 + kart.temper * 0.5;
    if (kart.item === 'shield' && kart.place > 3) want = false;
    if (kart.item === 'rocket') {
      want = race.karts.some((o) => o !== kart
        && gapAhead(track, kart.z, o.z) < SEG_LEN * 40
        && gapAhead(track, kart.z, o.z) > SEG_LEN * 3);
    }
    if (want) useItem(kart, itemEffects(race, track), false);
    kart.aiItemTimer = 3 + race.rng() * 4.5;
  }
}

// Sparkler rockets: fast, homing gently toward the nearest kart
// ahead in their lane, fizzling out if they find nobody.
function updateRockets(race, track, dt) {
  for (let i = race.rockets.length - 1; i >= 0; i--) {
    const rocket = race.rockets[i];
    rocket.ttl -= dt;
    rocket.wobble += dt * 11;
    rocket.z = wrapZ(track, rocket.z + ROCKET_SPEED * dt);
    let victim = null;
    let victimGap = Infinity;
    for (const kart of race.karts) {
      if (kart === rocket.owner || kart.finished) continue;
      const gap = gapAhead(track, rocket.z, kart.z);
      if (gap < SEG_LEN * 26 && gap < victimGap) {
        victim = kart;
        victimGap = gap;
      }
    }
    if (victim && victimGap < SEG_LEN * 18) {
      rocket.offset += clamp(victim.offset - rocket.offset, -dt * 1.7, dt * 1.7);
    }
    spawnParticles(race, 'spark', rocket.z, rocket.offset, 1, '#ffb347');
    const struck = victim && victimGap < SEG_LEN * 0.9
      && overlap(rocket.offset, 0.3, victim.offset, 0.44, 1);
    if (struck) {
      hitKart(race, victim, 'rocket');
      spawnParticles(race, 'star', victim.z, victim.offset, 12, '#e63b4e');
      race.rockets.splice(i, 1);
    } else if (rocket.ttl <= 0) {
      race.rockets.splice(i, 1);
    }
  }
}

function kartCollisions(race, track) {
  const player = playerOf(race);
  for (const kart of race.karts) {
    if (kart === player) continue;
    const gap = gapAhead(track, player.z, kart.z);
    const near = gap < SEG_LEN * 1.15 || gap > track.trackLength - SEG_LEN * 1.15;
    if (!near || !overlap(player.offset, 0.44, kart.offset, 0.44, 0.85)) continue;
    // Trading paint, not places: speeds equalise a little, both
    // karts get nudged apart, and a boost lets you barge through.
    const push = player.offset < kart.offset ? -1 : 1;
    player.offset = clamp(player.offset + push * 0.012, -2.1, 2.1);
    kart.offset = clamp(kart.offset - push * 0.012, -1.6, 1.15);
    if (player.speed > kart.speed + 900 && player.bumpCooldown <= 0) {
      if (player.boost <= 0) player.speed = kart.speed + 500;
      player.bumpCooldown = 0.5;
      race.shake = Math.max(race.shake, 0.22);
      sfx.bump();
      spawnParticles(race, 'spark', player.z, player.offset, 5, '#fff6e5');
    }
    if (kart.speed > player.speed + 1400 && kart.bumpCooldown <= 0) {
      kart.speed = player.speed + 700;
      kart.bumpCooldown = 0.5;
    }
  }
  // Roadside furniture is solid at kart height.
  const seg = segmentAt(track, player.z + PLAYER_Z);
  for (const sprite of seg.sprites) {
    if (['boostpad', 'gantry', 'bunting', 'arch'].includes(sprite.kind)) continue;
    if (overlap(player.offset, 0.4, sprite.offset, 0.34, 0.8)
        && player.speed > MAX_SPEED * 0.18) {
      player.speed *= 0.42;
      player.offset += player.offset < sprite.offset ? -0.09 : 0.09;
      race.shake = Math.max(race.shake, 0.4);
      sfx.bump();
      say(race, 'Clipped the scenery!', 1.2);
    }
  }
}

function tickKartTimers(race, kart, dt) {
  kart.boost = Math.max(0, kart.boost - dt);
  kart.shield = Math.max(0, kart.shield - dt);
  kart.magnet = Math.max(0, kart.magnet - dt);
  kart.grace = Math.max(0, kart.grace - dt);
  kart.itemFlash = Math.max(0, kart.itemFlash - dt);
  kart.bumpCooldown = Math.max(0, kart.bumpCooldown - dt);
  if (kart.itemSpin > 0) {
    kart.itemSpin = Math.max(0, kart.itemSpin - dt);
    if (kart.itemSpin === 0 && kart.isPlayer && kart.item) {
      sfx.itemReady();
      say(race, `${ITEMS[kart.item].label} — ${ITEMS[kart.item].blurb}`, 1.5);
    }
  }
  if (kart.spin > 0) {
    kart.spin = Math.max(0, kart.spin - dt);
    kart.spinAngle += dt * 9.5; // one full turn, then grip returns
    if (kart.spin === 0) {
      kart.spinAngle = 0;
      kart.grace = 1.4;
    }
  }
}

export function updateRace(race, track, input, dt) {
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    // Rocket start: feather the gas so it is already held as GO
    // lands — hold it the whole count and the engine floods instead.
    if (input.up && race.countdown < 0.55) race.gasHeldAtGo += dt;
    if (input.up && race.countdown > 2.2) race.gasHeldAtGo = -1;
    const count = Math.ceil(race.countdown);
    if (count !== race.lastCount && count >= 0) {
      race.lastCount = count;
      sfx.countBeep(count === 0);
      if (count === 0) shout(race, 'GO!', 1.1);
    }
    if (race.countdown <= 0) {
      race.phase = 'racing';
      const player = playerOf(race);
      if (race.gasHeldAtGo > 0.18) {
        player.boost = Math.max(player.boost, 1.1);
        sfx.rocketStart();
        say(race, 'Rocket start!', 1.4);
      } else if (race.gasHeldAtGo < 0) {
        say(race, 'Flooded start — feather the gas!', 1.6);
      }
      for (const kart of race.karts) {
        if (!kart.isPlayer && race.rng() < kart.temper * 0.6) {
          kart.boost = Math.max(kart.boost, 0.7);
        }
      }
    }
    return;
  }
  if (race.phase !== 'racing') return;

  race.time += dt;
  race.shake = Math.max(0, race.shake - dt * 1.6);
  tickTrackItems(track, dt);
  for (let i = race.particles.length - 1; i >= 0; i--) {
    race.particles[i].ttl -= dt;
    if (race.particles[i].ttl <= 0) race.particles.splice(i, 1);
  }

  const player = playerOf(race);
  const heldBefore = player.item;
  const spinningBefore = player.itemSpin > 0;
  updatePlayer(race, track, input, dt);
  if (heldBefore && !player.item && !spinningBefore) {
    say(race, `${ITEMS[heldBefore].label} — ${ITEMS[heldBefore].blurb}`, 1.6);
  }
  for (const kart of race.karts) {
    if (!kart.isPlayer) updateRival(race, track, kart, dt);
  }
  updateRockets(race, track, dt);
  for (const kart of race.karts) {
    tickKartTimers(race, kart, dt);
    updateSlipstream(race, track, kart, dt);
    moveKart(race, track, kart, dt);
    const seg = segmentAt(track, kart.z);
    collectBoxes(kart, seg, kart.place, race.rng, kart.isPlayer);
    for (const splash of seg.splashes) {
      if (overlap(kart.offset, 0.4, splash.offset, 0.4, 0.8)) {
        hitKart(race, kart, 'ink');
      }
    }
  }
  kartCollisions(race, track);
  const placeBefore = player.place;
  updateStandings(race);
  if (player.place < placeBefore && race.time > 4) {
    sfx.positionUp();
    say(race, `${ordinal(player.place)} place!`, 1.2);
  }
  player.lastPlace = player.place;
}
