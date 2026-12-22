// Screenshot scenes behind ?shot=grid|race|drift|finish. Each one
// stages a real race state — the grid under the gantry, a lap-2 item
// chase with a rocket away, a gold-spark drift on the final lap, the
// podium over the coast — so every frame is exactly what playing
// Lantern GP looks like, HUD and all.

import { MAX_SPEED, SEG_LEN } from './config.js';
import { resetBoxes, segmentAt, wrapZ } from './track.js';
import { playerOf, startRace, standings, updateRace } from './karts.js';

const DRIVE = {
  up: true, down: false, left: false, right: false,
  drift: false, itemPressed: false, steerAxis: 0,
};

function simulate(race, track, seconds, steer) {
  const steps = Math.floor(seconds * 60);
  for (let i = 0; i < steps; i++) {
    const input = { ...DRIVE };
    if (steer) steer(input, i);
    updateRace(race, track, input, 1 / 60);
  }
}

// Park the rivals at fixed gaps ahead of an anchor so the pack reads
// as a pack, then set progress so the standings tell the same story.
function stagePack(race, track, anchorZ, gaps, offsets, speed, playerPlace) {
  const player = playerOf(race);
  let slot = 0;
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    kart.z = wrapZ(track, anchorZ + gaps[slot % gaps.length]);
    kart.offset = offsets[slot % offsets.length];
    kart.speed = speed;
    kart.progress = player.progress + (playerPlace - 1 - slot) * 2400;
    slot += 1;
  }
  standings(race).forEach((kart, i) => { kart.place = i + 1; });
}

export function stageShot(name, race, track) {
  startRace(race, track);
  const player = playerOf(race);

  if (name === 'grid') {
    // Title over the starting grid: gantry, stands, eight karts,
    // the field chips and the item legend.
    race.phase = 'title';
    race.time = 12.4;
    player.z = wrapZ(track, -19 * SEG_LEN);
    player.offset = -0.42;
    const slots = [
      [-5, -0.42], [-5, 0.42], [-8.5, -0.42], [-8.5, 0.42],
      [-12, 0.42], [-15.5, -0.42], [-15.5, 0.42],
    ];
    let i = 0;
    for (const kart of race.karts) {
      if (kart.isPlayer) continue;
      kart.z = wrapZ(track, slots[i][0] * SEG_LEN);
      kart.offset = slots[i][1];
      i += 1;
    }
    return;
  }

  race.phase = 'racing';
  race.countdown = 0;

  if (name === 'race') {
    // Lap 2, third place: pepper burning, a sparkler rocket already
    // away, item-box row and the pack ahead, shield up on a rival.
    simulate(race, track, 24, (input, i) => {
      input.left = i % 240 > 150;
      input.right = i % 240 <= 60;
      input.steerAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    });
    resetBoxes(track);
    const row = track.segments.find((s) => s.boxes.length > 0 && s.index > 130);
    player.lap = 2;
    player.item = 'pepper';
    player.itemSpin = 0;
    player.boost = 1.3;
    player.offset = -0.12;
    player.speed = MAX_SPEED * 0.96;
    player.z = wrapZ(track, (row.index - 17) * SEG_LEN);
    player.bestLapTime = 41.2;
    stagePack(race, track, row.index * SEG_LEN,
      [1800, 2800, 3900, 5100, 6400, 7900, 9500],
      [-0.5, 0.18, 0.55, -0.15, 0.4, -0.62, 0.05],
      MAX_SPEED * 0.82, 3);
    race.karts[1].shield = 5;
    race.karts[2].item = 'ink';
    race.rockets.push({
      z: wrapZ(track, player.z + SEG_LEN * 9),
      offset: 0.1, owner: player, ttl: 5, wobble: 1.2,
    });
    race.message = 'Lap 2 / 3 — rocket away, item boxes ahead!';
    race.messageUntil = race.time + 99;
    return;
  }

  if (name === 'drift') {
    // Final lap: a gold-spark drift held through the cliff sweeper,
    // rocket in the slot, standings and gaps on show.
    simulate(race, track, 38, (input, i) => {
      input.right = i % 300 < 170;
      input.left = i % 300 >= 215;
      input.steerAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    });
    player.lap = 3;
    player.item = 'rocket';
    player.itemSpin = 0;
    player.drift = 1.85;
    player.driftDir = 1;
    player.driftTier = 2;
    player.steerVisual = 1;
    player.offset = 0.2;
    player.speed = MAX_SPEED * 0.92;
    player.bestLapTime = 39.8;
    const bend = track.segments.find((s) => s.curve > 4.4 && s.index > 200);
    if (bend) player.z = wrapZ(track, (bend.index - 6) * SEG_LEN);
    stagePack(race, track, player.z,
      [2100, 3300, 4600, 6000, 7500, 9100, 10800],
      [-0.55, 0.3, -0.1, 0.6, -0.35, 0.12, 0.48],
      MAX_SPEED * 0.84, 4);
    race.banner = 'FINAL LAP!';
    race.bannerUntil = race.time + 99;
    return;
  }

  // finish: crossed first, podium and full table over the coast,
  // confetti still falling, gantry behind.
  simulate(race, track, 50, (input, i) => {
    input.left = i % 260 > 170;
    input.right = i % 260 <= 70;
    input.steerAxis = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  });
  player.lap = 4;
  player.progress = Math.max(...race.karts.map((k) => k.progress)) + 5000;
  player.z = wrapZ(track, 26 * SEG_LEN);
  player.offset = 0.1;
  player.speed = MAX_SPEED * 0.7;
  player.item = null;
  player.bestLapTime = 38.9;
  let slot = 0;
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    kart.z = wrapZ(track, player.z - (1800 + slot * 1500));
    kart.offset = [-0.5, 0.35, -0.15, 0.6, -0.65, 0.1, 0.45][slot];
    kart.speed = MAX_SPEED * 0.8;
    kart.bestLapTime = 39.4 + slot * 0.7;
    slot += 1;
  }
  race.phase = 'finished';
  race.time = 94.8;
  race.results = standings(race).map((kart, i) => ({
    name: kart.name,
    paint: kart.paint,
    trim: kart.trim,
    isPlayer: kart.isPlayer,
    bestLap: kart.bestLapTime,
    time: 94.8 + i * 2.4,
  }));
  player.place = 1;
  const confetti = ['#ffd23e', '#e63b4e', '#57c8ff', '#2fae5f', '#ef6fb0', '#fff6e5'];
  for (let i = 0; i < 70; i++) {
    race.particles.push({
      kind: 'confetti',
      z: wrapZ(track, player.z + (i % 14) * SEG_LEN * 0.7),
      offset: ((i * 37) % 17 - 8) / 6,
      drift: 0,
      rise: (i % 10) / 10,
      ttl: 0.35 + (i % 7) / 10,
      color: confetti[i % confetti.length],
    });
  }
  void segmentAt;
}
