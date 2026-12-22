// Lantern GP boot: canvas, fixed-step simulation, screen flow
// (title → countdown → racing → results), parallax bookkeeping,
// best-finish storage, music ticking and the ?shot= scenes.

import { BEST_KEY, MAX_SPEED, VIEW_H, VIEW_W } from './config.js';
import { buildTrack, segmentAt } from './track.js';
import { makeRace, playerOf, startRace, updateRace } from './karts.js';
import { render } from './render.js';
import { makeInput } from './input.js';
import { ensureAudio, setEngine, tickMusic, toggleMute } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');

const track = buildTrack();
const race = makeRace();
const view = { sky: 0, hill: 0 };
let button = null;
let best = null;
try {
  const raw = localStorage.getItem(BEST_KEY);
  if (raw) best = JSON.parse(raw);
} catch { best = null; }

// Title backdrop: the grid staged behind the menu, karts at rest.
startRace(race, track);
race.phase = 'title';

const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot, race, track);

function beginRace() {
  ensureAudio();
  startRace(race, track);
}

const controls = makeInput(canvas, (action, event) => {
  if (action === 'start') {
    if (race.phase === 'title' || race.phase === 'finished') beginRace();
  } else if (action === 'pause') {
    if (race.phase === 'racing') race.phase = 'paused';
    else if (race.phase === 'paused') race.phase = 'racing';
  } else if (action === 'restart') {
    if (race.phase !== 'title') beginRace();
  } else if (action === 'mute') {
    ensureAudio();
    toggleMute();
  } else if (action === 'click') {
    ensureAudio();
    if (button && (race.phase === 'title' || race.phase === 'finished')) {
      const rect = canvas.getBoundingClientRect();
      const cx = (event.clientX - rect.left) * (VIEW_W / rect.width);
      const cy = (event.clientY - rect.top) * (VIEW_H / rect.height);
      if (cx >= button.x && cx <= button.x + button.w
          && cy >= button.y && cy <= button.y + button.h) {
        beginRace();
      }
    }
  }
});

// Tabbing away mid-race pauses instead of returning to a wall.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && race.phase === 'racing' && !shot) race.phase = 'paused';
});

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 60;
let savedFinish = false;

function frame(now) {
  requestAnimationFrame(frame);
  let elapsed = (now - last) / 1000;
  last = now;
  if (elapsed > 0.25) elapsed = 0.25;
  accumulator += elapsed;

  const player = playerOf(race);
  while (accumulator >= STEP) {
    accumulator -= STEP;
    if (shot) break; // screenshot scenes hold their staged frame
    controls.pollGamepad();
    const input = { ...controls.held, itemPressed: controls.consumeItemPress() };
    const wasPhase = race.phase;
    updateRace(race, track, input, STEP);
    if (race.phase === 'title') race.time += STEP;
    // Parallax follows the curve under the kart.
    const curve = segmentAt(track, player.z).curve;
    const speedPct = player.speed / MAX_SPEED;
    view.sky += curve * speedPct * STEP * 14;
    view.hill += curve * speedPct * STEP * 34;
    tickMusic(STEP);
    if (wasPhase === 'racing' && race.phase === 'finished' && !savedFinish) {
      savedFinish = true;
      const record = { place: player.place, time: race.time };
      if (!best || record.place < best.place
          || (record.place === best.place && record.time < best.time)) {
        best = record;
        try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch { /* private mode */ }
      }
    }
    if (race.phase === 'countdown') savedFinish = false;
  }

  setEngine(
    player.speed / MAX_SPEED,
    race.phase === 'racing' || race.phase === 'countdown',
    player.drift > 0,
    player.boost > 0 || player.magnet > 0,
  );
  button = render(ctx, race, track, view, best);
}
requestAnimationFrame(frame);
