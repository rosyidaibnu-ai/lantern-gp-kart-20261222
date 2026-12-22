// Procedural WebAudio: an engine hum that tracks speed, countdown
// beeps, item chimes, drift hiss, a spin wobble and a finish fanfare.
// No audio files, no network — oscillators and filtered noise only.

let ctx = null;
let engine = null;
let hiss = null;
let muted = false;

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

  // Looping noise buffer for drift / boost wind.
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
  const base = 54 + speedPct * 172 + (boosting ? 26 : 0);
  engine.saw.frequency.setTargetAtTime(base, t, 0.05);
  engine.square.frequency.setTargetAtTime(base * 2.03, t, 0.05);
  engine.filter.frequency.setTargetAtTime(480 + speedPct * 1700, t, 0.08);
  engine.gain.gain.setTargetAtTime(muted || !racing ? 0 : 0.024 + speedPct * 0.03, t, 0.09);
  const hissLevel = muted || !racing ? 0 : (drifting ? 0.05 : boosting ? 0.035 : 0);
  hiss.gain.gain.setTargetAtTime(hissLevel, t, 0.07);
  hiss.band.frequency.setTargetAtTime(drifting ? 1100 : 1900, t, 0.1);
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
  itemPickup() { tone(659, 0.11, 'triangle', 0.14); tone(988, 0.18, 'triangle', 0.14, 0.08); },
  boost() { tone(280, 0.5, 'sawtooth', 0.07, 0, 1020); },
  shieldUp() { tone(523, 0.22, 'sine', 0.12, 0, 784); },
  shieldPop() { tone(784, 0.25, 'sine', 0.13, 0, 392); },
  inkDrop() { tone(320, 0.2, 'triangle', 0.1, 0, 140); },
  bump() { tone(118, 0.15, 'square', 0.13, 0, 58); },
  spin() { tone(720, 0.65, 'triangle', 0.12, 0, 170); },
  lap() { tone(523, 0.13, 'triangle', 0.13); tone(784, 0.22, 'triangle', 0.13, 0.11); },
  finalLap() { [659, 784, 988].forEach((f, i) => tone(f, 0.2, 'triangle', 0.14, i * 0.13)); },
  fanfare() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, 0.36, 'triangle', 0.14, i * 0.15)); },
};

export function toggleMute() {
  muted = !muted;
  return muted;
}

export function isMuted() {
  return muted;
}
