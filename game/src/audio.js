// Procedural WebAudio, no files and no network: a two-oscillator
// engine that tracks speed, drift hiss, item chimes, a rocket whoosh,
// countdown beeps, a finish fanfare — and a lazy pentatonic music
// loop, plucked notes over a soft bass, that only starts once the
// player has touched something (browser autoplay rules).

let ctx = null;
let engine = null;
let hiss = null;
let muted = false;
let musicTimer = 0;
let musicStep = 0;
let musicOn = false;

// Ember Coast scale: A minor pentatonic, warm and unhurried.
const MELODY = [440, 0, 523.25, 0, 659.25, 0, 587.33, 523.25,
  440, 0, 392, 0, 440, 0, 0, 0,
  523.25, 0, 659.25, 0, 783.99, 0, 659.25, 587.33,
  523.25, 0, 440, 0, 392, 0, 0, 0];
const BASS = [110, 0, 0, 0, 130.81, 0, 0, 0, 98, 0, 0, 0, 110, 0, 164.81, 0];

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return;
  ctx = new Ctor();

  // Two detuned oscillators through a lowpass make a passable kart.
  const saw = ctx.createOscillator();
  const square = ctx.createOscillator();
  saw.type = 'sawtooth';
  square.type = 'square';
  saw.frequency.value = 58;
  square.frequency.value = 117;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 650;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  saw.connect(filter);
  square.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  saw.start();
  square.start();
  engine = { saw, square, filter, gain };

  // Looping filtered noise: drift screech and boost wind share it.
  const len = ctx.sampleRate;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  noise.loop = true;
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = 1400;
  const hissGain = ctx.createGain();
  hissGain.gain.value = 0;
  noise.connect(band);
  band.connect(hissGain);
  hissGain.connect(ctx.destination);
  noise.start();
  hiss = { band, gain: hissGain };
}

export function setEngine(speedPct, racing, drifting, boosting) {
  if (!ctx || !engine) return;
  const t = ctx.currentTime;
  const base = 54 + speedPct * 176 + (boosting ? 28 : 0);
  engine.saw.frequency.setTargetAtTime(base, t, 0.05);
  engine.square.frequency.setTargetAtTime(base * 2.03, t, 0.05);
  engine.filter.frequency.setTargetAtTime(480 + speedPct * 1750, t, 0.08);
  engine.gain.gain.setTargetAtTime(muted || !racing ? 0 : 0.022 + speedPct * 0.03, t, 0.09);
  const hissLevel = muted || !racing ? 0 : (drifting ? 0.05 : boosting ? 0.034 : 0);
  hiss.gain.gain.setTargetAtTime(hissLevel, t, 0.07);
  hiss.band.frequency.setTargetAtTime(drifting ? 1050 : 1950, t, 0.1);
  musicOn = racing;
}

// Called every frame from the boot loop; schedules the next plucked
// note when its moment comes. Quiet enough to sit under the engine.
export function tickMusic(dt) {
  if (!ctx || muted || !musicOn) return;
  musicTimer -= dt;
  if (musicTimer > 0) return;
  musicTimer = 0.21;
  const note = MELODY[musicStep % MELODY.length];
  const bass = BASS[musicStep % BASS.length];
  if (note) tone(note, 0.34, 'triangle', 0.045);
  if (bass) tone(bass, 0.5, 'sine', 0.07);
  musicStep += 1;
}

function tone(freq, dur, type = 'sine', vol = 0.12, delay = 0, slideTo = null) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

export const sfx = {
  countBeep(final) { tone(final ? 880 : 440, final ? 0.5 : 0.18, 'square', 0.09); },
  rocketStart() { [659, 880, 1319].forEach((f, i) => tone(f, 0.22, 'triangle', 0.13, i * 0.07)); },
  itemPickup() { tone(659, 0.11, 'triangle', 0.14); tone(988, 0.18, 'triangle', 0.14, 0.08); },
  itemReady() { tone(1319, 0.14, 'triangle', 0.1); },
  boost() { tone(280, 0.5, 'sawtooth', 0.07, 0, 1040); },
  superBoost() { tone(320, 0.7, 'sawtooth', 0.08, 0, 1560); tone(1047, 0.3, 'triangle', 0.1, 0.1); },
  driftCharged() { tone(988, 0.12, 'sine', 0.09); },
  driftSuper() { tone(988, 0.12, 'sine', 0.1); tone(1479, 0.2, 'sine', 0.1, 0.09); },
  shieldUp() { tone(523, 0.22, 'sine', 0.12, 0, 784); },
  shieldPop() { tone(784, 0.25, 'sine', 0.13, 0, 392); },
  inkDrop() { tone(320, 0.2, 'triangle', 0.1, 0, 140); },
  rocketLaunch() { tone(190, 0.65, 'sawtooth', 0.06, 0, 1250); },
  rocketHit() { tone(220, 0.35, 'square', 0.12, 0, 70); tone(880, 0.2, 'triangle', 0.08, 0.05, 440); },
  magnetPull() { tone(392, 0.55, 'sine', 0.11, 0, 1175); },
  slipstream() { tone(523, 0.4, 'triangle', 0.1, 0, 1047); },
  bump() { tone(118, 0.15, 'square', 0.13, 0, 58); },
  spin() { tone(720, 0.65, 'triangle', 0.12, 0, 170); },
  lap() { tone(523, 0.13, 'triangle', 0.13); tone(784, 0.22, 'triangle', 0.13, 0.11); },
  finalLap() { [659, 784, 988].forEach((f, i) => tone(f, 0.2, 'triangle', 0.14, i * 0.13)); },
  positionUp() { tone(784, 0.12, 'triangle', 0.09); tone(1047, 0.16, 'triangle', 0.09, 0.08); },
  fanfare() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, 0.4, 'triangle', 0.14, i * 0.15)); },
};

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}
