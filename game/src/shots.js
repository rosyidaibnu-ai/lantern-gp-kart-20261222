// Screenshot scenes behind ?shot=grid|race|drift|finish. Each stages
// a real race state — the starting grid under the gantry, a mid-race
// item chase, a charged drift on the final lap, the results table —
// so the frame is exactly what playing the game looks like.

import { MAX_SPEED, SEG_LEN } from './config.js';
import { resetBoxes, segmentAt, wrapZ } from './track.js';
import { playerOf, startRace, standings, updateRace } from './karts.js';

const DRIVE = {
  up: true, down: false, left: false, right: false, drift: false, itemPressed: false,
};

function simulate(race, track, seconds, steer) {
  const steps = Math.floor(seconds * 60);
  for (let i = 0; i < steps; i++) {
    const input = { ...DRIVE };
    if (steer) steer(input, i);
    updateRace(race, track, input, 1 / 60);
  }
}

// Park rivals at fixed gaps ahead of a point so the chase reads.
function stagePack(race, track, anchorZ, gaps, offsets, speed) {
  const player = playerOf(race);
  let slot = 0;
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    kart.z = wrapZ(track, anchorZ + gaps[slot % gaps.length]);
    kart.offset = offsets[slot % offsets.length];
    kart.speed = speed;
    kart.progress = player.progress + (gaps.length - slot) * 2200;
    slot += 1;
  }
}

export function stageShot(name, race, track) {
  startRace(race, track);
  const player = playerOf(race);

  if (name === 'grid') {
    // Title over the starting grid: gantry, grandstands, eight karts.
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
    // Lap 2, pepper in hand, boost lit, item-box row and pack ahead.
    simulate(race, track, 24, (input, i) => {
      input.left = i % 240 > 150;
      input.right = i % 240 <= 60;
    });
    resetBoxes(track);
    const row = track.segments.find((s) => s.boxes.length > 0 && s.index > 130);
    player.lap = 2;
    player.item = 'pepper';
    player.boost = 1.3;
    player.offset = -0.12;
    player.speed = MAX_SPEED * 0.94;
    player.z = wrapZ(track, (row.index - 17) * SEG_LEN);
    stagePack(race, track, row.index * SEG_LEN,
      [1800, 2800, 3900, 5100, 6400, 7900, 9500],
      [-0.5, 0.18, 0.55, -0.15, 0.4, -0.62, 0.05],
      MAX_SPEED * 0.82);
    // Two rivals behind on progress: the player runs 3rd, not 8th.
    let slot = 0;
    for (const kart of race.karts) {
      if (kart.isPlayer) continue;
      kart.progress = player.progress + (2 - slot) * 2400;
      slot += 1;
    }
    standings(race).forEach((kart, i) => { kart.place = i + 1; });
    race.message = 'Lap 2 / 3 — item boxes ahead!';
    race.messageUntil = race.time + 99;
    return;
  }

  if (name === 'drift') {
    // Final lap: a charged drift, sparks flying, ink in the slot.
    simulate(race, track, 38, (input, i) => {
      input.right = i % 300 < 170;
      input.left = i % 300 >= 215;
    });
    player.lap = 3;
    player.item = 'ink';
    player.drift = 1.2;
    player.driftDir = 1;
    player.steerVisual = 1;
    player.offset = 0.2;
    player.speed = MAX_SPEED * 0.9;
    // Sit inside a proper bend so the road sweeps away.
    const bend = track.segments.find((s) => s.curve > 4.4 && s.index > 200);
    if (bend) player.z = wrapZ(track, (bend.index - 6) * SEG_LEN);
    stagePack(race, track, player.z,
      [2100, 3300, 4600, 6000, 7500, 9100, 10800],
      [-0.55, 0.3, -0.1, 0.6, -0.35, 0.12, 0.48],
      MAX_SPEED * 0.84);
    let driftSlot = 0;
    for (const kart of race.karts) {
      if (kart.isPlayer) continue;
      kart.progress = player.progress + (3 - driftSlot) * 2400;
      driftSlot += 1;
    }
    standings(race).forEach((kart, i) => { kart.place = i + 1; });
    race.message = 'FINAL LAP!';
    race.messageUntil = race.time + 99;
    return;
  }

  // finish: cross first, results over the coast, gantry behind.
  simulate(race, track, 50, (input, i) => {
    input.left = i % 260 > 170;
    input.right = i % 260 <= 70;
  });
  player.lap = 4;
  player.progress = Math.max(...race.karts.map((k) => k.progress)) + 5000;
  player.z = wrapZ(track, 26 * SEG_LEN);
  player.offset = 0.1;
  player.speed = MAX_SPEED * 0.7;
  player.item = null;
  let slot = 0;
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    kart.z = wrapZ(track, player.z - (1800 + slot * 1500));
    kart.offset = [-0.5, 0.35, -0.15, 0.6, -0.65, 0.1, 0.45][slot];
    kart.speed = MAX_SPEED * 0.8;
    slot += 1;
  }
  race.phase = 'finished';
  race.time = 94.8;
  race.results = standings(race).map((kart, i) => ({
    name: kart.name,
    paint: kart.paint,
    isPlayer: kart.isPlayer,
    time: 94.8 + i * 2.4,
  }));
  player.place = 1;
  void segmentAt;
}
