// Screenshot scenes behind ?shot=grid|race|drift|finish. Each stages a real
// race state (grid, mid-race item chase, a charged drift, the results) so the
// frame is exactly what playing the game looks like.
import { ROAD } from './config.js';
import { resetItemBoxes } from './track.js';
import { startRace, standings, updateRace } from './karts.js';

const DRIVE = { up: true, down: false, left: false, right: false, drift: false, useItem: false };

function simulate(race, track, seconds, steer) {
  const steps = Math.floor(seconds * 60);
  for (let i = 0; i < steps; i++) {
    const input = { ...DRIVE };
    if (steer) steer(input, i, race);
    updateRace(race, track, input, 1 / 60);
  }
}

export function stageShot(name, race, track) {
  startRace(race, track);
  const player = race.racers[0];
  if (name === 'grid') {
    // Title over the starting grid, gantry and grandstands ahead.
    race.phase = 'title';
    player.z = track.trackLength - 30 * ROAD.segmentLength;
    race.racers.forEach((r, i) => {
      if (i === 0) return;
      r.z = track.trackLength - (Math.floor(i / 2) * 2 + 3) * ROAD.segmentLength;
      r.offset = i % 2 === 0 ? -0.42 : 0.42;
    });
    player.offset = -0.42;
    return;
  }
  race.phase = 'racing';
  race.countdown = 0;
  if (name === 'race') {
    // Mid-race: lap 2, chasing the pack toward an item-box row, pepper in hand.
    simulate(race, track, 26, (input, i) => {
      input.left = (i % 240) > 150;
      input.right = (i % 240) <= 60;
    });
    resetItemBoxes(track);
    player.lap = 2;
    player.item = 'pepper';
    player.boost = 1.2;
    race.message = 'Lap 2 / 3 — item boxes ahead!';
    race.messageUntil = race.time + 99;
    // Park the player just before an item row with rivals in view.
    const rowSeg = track.segments.find(s => s.itemBox && s.index > 120);
    if (rowSeg) {
      const ahead = [2400, 3300, 4300, 5400];
      race.racers.forEach((r, i) => {
        if (i === 0) return;
        r.z = (rowSeg.index * ROAD.segmentLength + (ahead[i % 4] || 1200)) % track.trackLength;
        r.offset = [-0.5, 0.15, 0.55, -0.15][i % 4];
        r.speed = 9800;
        r.progress = player.progress + (4 - i) * 2600;
      });
      player.z = (rowSeg.index - 13) * ROAD.segmentLength;
      player.offset = -0.1;
      player.speed = 11200;
    }
    return;
  }
  if (name === 'drift') {
    // A charged drift through the cliff sweeper, sparks flying, shield up.
    simulate(race, track, 40, (input, i) => {
      input.right = (i % 300) < 170;
      input.left = (i % 300) >= 210;
    });
    player.lap = 3;
    player.item = 'ink';
    player.drift = 1.25;
    player.driftDir = 1;
    player.steerVisual = 1;
    player.shield = 0;
    player.offset = 0.22;
    player.speed = 10800;
    race.message = 'FINAL LAP!';
    race.messageUntil = race.time + 99;
    // Rivals close ahead so the chase reads at a glance.
    race.racers.forEach((r, i) => {
      if (i === 0) return;
      r.z = (player.z + 1300 + i * 950) % track.trackLength;
      r.offset = [-0.55, 0.3, -0.1, 0.62][i % 4];
      r.speed = 10100;
      r.progress = player.progress + (5 - i) * 1800;
    });
    return;
  }
  // finish: cross first, results table over the coast.
  simulate(race, track, 52, (input, i) => {
    input.left = (i % 260) > 170;
    input.right = (i % 260) <= 70;
  });
  player.lap = 4;
  player.progress = Math.max(...race.racers.map(r => r.progress)) + 4000;
  race.phase = 'finished';
  race.results = standings(race).map((r, i) => ({
    name: r.name, player: !!r.player, time: 96.4 + i * 2.35,
  }));
  race.time = 96.4;
}
