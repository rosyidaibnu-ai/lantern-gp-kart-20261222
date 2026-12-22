// Kart state and race logic: player physics (steer, drift, boost, off-road),
// seven AI rivals with racing lines and rubber-banding, items, laps and places.
import { GRID, ITEM_KEYS, KART, LAPS, RACERS, ROAD } from './config.js';
import { findSegment, gapAhead, resetItemBoxes, wrapZ } from './track.js';

export function makeRacers(track) {
  return GRID.map((g, i) => ({
    ...g,
    index: i,
    // Staggered starting grid behind the line: two columns, four rows.
    z: track.trackLength - (Math.floor(i / 2) * 2 + 3) * ROAD.segmentLength,
    offset: i % 2 === 0 ? -0.42 : 0.42,
    speed: 0,
    lap: 0, // grid sits behind the line; first crossing starts lap 1
    progress: 0, // total distance raced, for places
    item: null,
    boost: 0, shield: 0, spin: 0, slow: 0,
    drift: 0, driftDir: 0,
    finished: false, finishTime: null,
    wobble: i * 1.7,
    aiLine: (i % 3 - 1) * 0.45,
    aiTimer: 2 + i,
  }));
}

export function makeRace(track) {
  return {
    phase: 'title', // title | countdown | racing | finished
    countdown: 3.6,
    time: 0,
    racers: makeRacers(track),
    message: '', messageUntil: 0,
    shake: 0,
    results: null,
    paused: false,
  };
}

export function startRace(race, track) {
  race.racers = makeRacers(track);
  race.phase = 'countdown';
  race.countdown = 3.6;
  race.time = 0;
  race.results = null;
  race.message = '';
  resetItemBoxes(track);
}

function say(race, text) {
  race.message = text;
  race.messageUntil = race.time + 2.2;
}

function grantItem(race, racer) {
  // Comeback weighting: racers further back draw stronger items more often.
  const place = placeOf(race, racer);
  const pool = place <= 2 ? ['pepper', 'bubble', 'pepper']
    : place <= 5 ? ITEM_KEYS
    : ['magnet', 'ink', 'pepper', 'magnet'];
  racer.item = pool[Math.floor(Math.random() * pool.length)];
  if (racer.player) say(race, 'Item: ' + racer.item.toUpperCase() + ' — SPACE to use!');
}

export function placeOf(race, racer) {
  let place = 1;
  for (const other of race.racers) {
    if (other !== racer && other.progress > racer.progress) place++;
  }
  return place;
}

export function standings(race) {
  return [...race.racers].sort((a, b) => b.progress - a.progress);
}

export function useItem(race, racer) {
  if (!racer.item || racer.spin > 0) return;
  const item = racer.item;
  racer.item = null;
  if (item === 'pepper') {
    racer.boost = Math.max(racer.boost, KART.boostSeconds);
    if (racer.player) say(race, 'EMBER PEPPER — BOOST!');
  } else if (item === 'bubble') {
    racer.shield = 8;
    if (racer.player) say(race, 'BUBBLE SHIELD up!');
  } else if (item === 'magnet') {
    racer.boost = Math.max(racer.boost, KART.boostSeconds * 1.4);
    if (racer.player) say(race, 'LANTERN MAGNET — pulled ahead!');
  } else if (item === 'ink') {
    // Splash the racer directly ahead (or the leader, from behind).
    const order = standings(race);
    const me = order.indexOf(racer);
    const target = order[Math.max(0, me - 1)];
    if (target && target !== racer) {
      if (target.shield > 0) { target.shield = 0; if (racer.player) say(race, target.name + "'s shield popped!"); }
      else {
        target.spin = 1.1; target.slow = 2.4;
        if (racer.player) say(race, 'INK SPLASH hits ' + target.name + '!');
        if (target.player) { say(race, 'INK! You spin out!'); race.shake = 0.5; }
      }
    }
  }
}

function collectBoxes(race, track, racer) {
  if (racer.item) return;
  const seg = findSegment(track, racer.z);
  if (!seg.itemBox) return;
  for (const box of seg.itemBox) {
    if (!box.taken && Math.abs(box.offset - racer.offset) < 0.34) {
      box.taken = true;
      grantItem(race, racer);
      return;
    }
  }
}

function advance(race, track, racer, dt) {
  const before = racer.z;
  racer.z = wrapZ(track, racer.z + racer.speed * dt);
  racer.progress += racer.speed * dt;
  // Crossing the line: wrapped from near the end to near the start.
  if (before > track.trackLength * 0.8 && racer.z < track.trackLength * 0.2 && racer.speed > 0) {
    racer.lap++;
    if (racer.player && racer.lap >= 1 && racer.lap <= LAPS) say(race, racer.lap === LAPS ? 'FINAL LAP!' : 'Lap ' + racer.lap + ' / ' + LAPS);
    if (racer.lap > LAPS && !racer.finished) {
      racer.finished = true;
      racer.finishTime = race.time;
      if (racer.player) {
        race.phase = 'finished';
        race.results = standings(race).map(r => ({
          name: r.name, player: !!r.player,
          time: r.finishTime ?? race.time + (standings(race)[0].progress - r.progress) / 9000,
        }));
      }
    }
    if (racer.player) resetItemBoxes(track);
  }
}

function updatePlayer(race, track, p, input, dt) {
  const seg = findSegment(track, p.z);
  const speedPct = p.speed / KART.maxSpeed;
  const dx = dt * KART.steerRate * Math.min(1, speedPct + 0.25);
  const startOffset = p.offset;

  const steering = (input.left ? -1 : 0) + (input.right ? 1 : 0);
  p.offset += dx * steering;
  // Centrifugal push on curves — drift to hold the line.
  p.offset -= dx * speedPct * seg.curve * ROAD.centrifugal * (p.drift > 0 ? 0.35 : 1);

  // Drift: hold SHIFT while steering at speed; release for a boost.
  if (input.drift && steering !== 0 && speedPct > 0.45 && p.spin <= 0) {
    if (p.drift === 0) p.driftDir = steering;
    p.drift = Math.min(KART.driftChargeSeconds * 1.6, p.drift + dt);
    p.offset += dx * p.driftDir * 0.55;
  } else if (p.drift > 0) {
    if (p.drift >= KART.driftChargeSeconds) {
      p.boost = Math.max(p.boost, KART.boostSeconds);
      say(race, 'DRIFT BOOST!');
    }
    p.drift = 0; p.driftDir = 0;
  }
  p.steerVisual = steering;
  void startOffset;

  const maxSpeed = KART.maxSpeed * (p.boost > 0 ? KART.boostMultiplier : 1);
  if (p.spin > 0) p.speed = Math.max(1200, p.speed - 9000 * dt);
  else if (input.up || p.boost > 0) p.speed += KART.accel * dt * (p.boost > 0 ? 1.6 : 1);
  else if (input.down) p.speed += KART.brake * dt;
  else p.speed += KART.decel * dt;

  // Off the tarmac: sand and grass drag hard — unless shielded/boosting through.
  if (Math.abs(p.offset) > 1 && p.speed > KART.offRoadLimit && p.boost <= 0) {
    p.speed += KART.offRoadDecel * dt;
    race.shake = Math.max(race.shake, 0.12);
  }
  p.offset = Math.max(-2.4, Math.min(2.4, p.offset));
  p.speed = Math.max(0, Math.min(maxSpeed, p.speed));

  // Bump rivals: a nudge, not a wall.
  for (const other of race.racers) {
    if (other === p) continue;
    const gap = gapAhead(track, p.z, other.z);
    if (gap < ROAD.segmentLength * 1.2 && Math.abs(other.offset - p.offset) < 0.42 && p.speed > other.speed) {
      p.speed = other.speed * 0.92;
      p.offset += (p.offset < other.offset ? -1 : 1) * dt * 1.4;
      race.shake = Math.max(race.shake, 0.18);
    }
  }
  if (input.useItem) useItem(race, p);
  collectBoxes(race, track, p);
  advance(race, track, p, dt);
}

function updateAI(race, track, r, dt) {
  const seg = findSegment(track, r.z);
  const player = race.racers[0];
  // Rubber-band gently so the pack stays a race, never a parade.
  const behind = player.progress - r.progress;
  const band = Math.max(-0.06, Math.min(0.09, behind / 900000));
  let target = KART.maxSpeed * r.skill * (1 + band);
  if (r.boost > 0) target *= KART.boostMultiplier;
  if (r.slow > 0) target *= 0.45;
  if (r.spin > 0) target = 1400;
  // Brake for sharp curves a little; the brave ones (high skill) brake less.
  target *= 1 - Math.min(0.34, Math.abs(seg.curve) * 0.045) * (1.25 - r.skill);
  r.speed += Math.sign(target - r.speed) * Math.min(Math.abs(target - r.speed), 4200 * dt);

  // Racing line: drift toward the inside of the next curve, wander for boxes.
  r.aiTimer -= dt;
  if (r.aiTimer <= 0) {
    r.aiTimer = 1.6 + Math.random() * 2.4;
    r.aiLine = Math.max(-0.75, Math.min(0.75, -seg.curve * 0.13 + (Math.random() - 0.5) * 0.7));
    if (r.item && Math.random() < 0.75) useItem(race, r);
  }
  r.offset += Math.sign(r.aiLine - r.offset) * Math.min(Math.abs(r.aiLine - r.offset), dt * 0.85);
  r.offset -= dt * (r.speed / KART.maxSpeed) * seg.curve * ROAD.centrifugal * 0.55;
  r.offset = Math.max(-0.92, Math.min(0.92, r.offset));
  r.steerVisual = Math.sign(r.aiLine - r.offset);
  collectBoxes(race, track, r);
  advance(race, track, r, dt);
}

export function updateRace(race, track, input, dt) {
  for (const r of race.racers) {
    r.boost = Math.max(0, r.boost - dt);
    r.shield = Math.max(0, r.shield - dt);
    r.spin = Math.max(0, r.spin - dt);
    r.slow = Math.max(0, r.slow - dt);
  }
  race.shake = Math.max(0, race.shake - dt);
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    if (race.countdown <= 0) { race.phase = 'racing'; say(race, 'GO!'); }
    return;
  }
  if (race.phase !== 'racing') return;
  race.time += dt;
  updatePlayer(race, track, race.racers[0], input, dt);
  for (let i = 1; i < RACERS; i++) updateAI(race, track, race.racers[i], dt);
}

export function formatTime(seconds) {
  if (seconds == null) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return m + ':' + s.toFixed(1).padStart(4, '0');
}
