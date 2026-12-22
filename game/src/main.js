// Lantern GP — boot, fixed-step loop, screen flow (title → countdown →
// racing → results), parallax bookkeeping and best-finish storage.
import { BEST_KEY, FIELD, STEP } from './config.js';
import { makeRace, placeOf, startRace, updateRace } from './karts.js';
import { buildTrack, findSegment } from './track.js';
import { AGAIN_BUTTON, START_BUTTON, drawCountdown, drawFinish, drawHUD, drawPaused, drawTitle, drawWorld } from './render.js';
import { makeInput } from './input.js';
import { ensureAudio, setEngine, sfx, toggleMute } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const status = document.getElementById('status');

const track = buildTrack();
const race = makeRace(track);
const view = { skyOffset: 0, hillOffset: 0, time: 0 };

let best = null;
try { best = localStorage.getItem(BEST_KEY); } catch { best = null; }

const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot, race, track);

function announce(text) { if (status) status.textContent = text; }

function begin() {
  ensureAudio();
  startRace(race, track);
  announce('Race starting. Eight karts on the grid, three laps.');
}

const controls = makeInput(canvas, (action, event) => {
  ensureAudio();
  if (action === 'start') {
    if (race.phase === 'title' || race.phase === 'finished') begin();
  } else if (action === 'restart') {
    begin();
  } else if (action === 'pause') {
    if (race.phase === 'racing' || race.phase === 'countdown') race.paused = !race.paused;
  } else if (action === 'mute') {
    announce(toggleMute() ? 'Sound off.' : 'Sound on.');
  } else if (action === 'click' && event) {
    const rect = canvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * (FIELD.width / rect.width);
    const y = (event.clientY - rect.top) * (FIELD.height / rect.height);
    const inBtn = b => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
    if (race.phase === 'title' && inBtn(START_BUTTON)) begin();
    else if (race.phase === 'finished' && inBtn(AGAIN_BUTTON)) begin();
  }
});

let lastCountdownBeep = 99;
let wasFinished = false;
let lastItem = null;
let lastBoost = 0;
let lastLap = 1;

function step(dt) {
  if (race.paused) return;
  view.time += dt;
  const player = race.racers[0];
  const input = { ...controls.input, useItem: controls.consumeUseItem() };
  const beforePhase = race.phase;
  updateRace(race, track, input, dt);

  // Parallax: sky and hills slide against the curve under the kart.
  const seg = findSegment(track, player.z);
  const speedPct = player.speed / 12000;
  view.skyOffset += seg.curve * speedPct * dt * 14;
  view.hillOffset += seg.curve * speedPct * dt * 34;

  // Sound cues from state changes.
  if (race.phase === 'countdown') {
    const n = Math.ceil(race.countdown - 0.6);
    if (n !== lastCountdownBeep && n >= 0) { sfx.countBeep(n === 0); lastCountdownBeep = n; }
  }
  if (beforePhase === 'countdown' && race.phase === 'racing') announce('Go! Lap 1 of 3.');
  if (player.item && player.item !== lastItem) sfx.item();
  lastItem = player.item;
  if (player.boost > 0 && lastBoost <= 0) sfx.boost();
  lastBoost = player.boost;
  if (player.lap !== lastLap && race.phase === 'racing') {
    sfx.lap();
    announce('Lap ' + Math.min(player.lap, 3) + ' of 3, position ' + placeOf(race, player) + '.');
    lastLap = player.lap;
  }
  if (race.phase === 'finished' && !wasFinished) {
    wasFinished = true;
    sfx.fanfare();
    const place = race.results.findIndex(r => r.player) + 1;
    const label = place + (place === 1 ? 'st' : place === 2 ? 'nd' : place === 3 ? 'rd' : 'th')
      + ' in ' + race.results[place - 1].time.toFixed(1) + 's';
    announce('Finished ' + label + '.');
    try {
      const prev = parseFloat(localStorage.getItem(BEST_KEY + '.place') || '99');
      if (place < prev) {
        localStorage.setItem(BEST_KEY + '.place', String(place));
        localStorage.setItem(BEST_KEY, label);
        best = label;
      }
    } catch { /* storage unavailable: the race still counts */ }
  }
  if (race.phase !== 'finished') wasFinished = false;
  setEngine(speedPct, race.phase === 'racing');
}

function draw() {
  ctx.save();
  if (race.shake > 0) {
    ctx.translate((Math.random() - 0.5) * race.shake * 22, (Math.random() - 0.5) * race.shake * 14);
  }
  drawWorld(ctx, race, track, view);
  ctx.restore();
  if (race.phase === 'title') drawTitle(ctx, race, best);
  else if (race.phase === 'finished') drawFinish(ctx, race);
  else {
    drawHUD(ctx, race, track, view);
    if (race.phase === 'countdown') drawCountdown(ctx, race);
  }
  if (race.paused) drawPaused(ctx);
}

function resize() {
  const scale = Math.min(window.innerWidth / FIELD.width, window.innerHeight / FIELD.height);
  canvas.width = FIELD.width;
  canvas.height = FIELD.height;
  canvas.style.width = Math.floor(FIELD.width * scale) + 'px';
  canvas.style.height = Math.floor(FIELD.height * scale) + 'px';
}
window.addEventListener('resize', resize);
resize();

if (shot) {
  // One exact frame for the screenshot; no loop, no drift.
  view.time = 12.5;
  draw();
} else {
  let last = performance.now();
  let acc = 0;
  function frame(now) {
    acc += Math.min(0.25, (now - last) / 1000);
    last = now;
    while (acc >= STEP) { step(STEP); acc -= STEP; }
    draw();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
