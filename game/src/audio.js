// Synthesized sound: engine hum that follows speed, countdown beeps, item
// chimes, drift hiss and a little finish fanfare. No audio files, no network.
let ctx = null;
let engine = null;
let muted = false;

export function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const osc = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sawtooth'; osc2.type = 'square';
  osc.frequency.value = 60; osc2.frequency.value = 121;
  gain.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass'; filter.frequency.value = 700;
  osc.connect(filter); osc2.connect(filter); filter.connect(gain); gain.connect(ctx.destination);
  osc.start(); osc2.start();
  engine = { osc, osc2, gain, filter };
}

export function setEngine(speedPct, racing) {
  if (!engine || !ctx) return;
  const t = ctx.currentTime;
  const f = 55 + speedPct * 165;
  engine.osc.frequency.setTargetAtTime(f, t, 0.06);
  engine.osc2.frequency.setTargetAtTime(f * 2.02, t, 0.06);
  engine.filter.frequency.setTargetAtTime(500 + speedPct * 1600, t, 0.1);
  engine.gain.gain.setTargetAtTime(muted || !racing ? 0 : 0.028 + speedPct * 0.03, t, 0.1);
}

function tone(freq, dur, type = 'sine', vol = 0.12, when = 0, slideTo = null) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + when;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type; osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(t); osc.stop(t + dur + 0.02);
}

export const sfx = {
  countBeep(final) { tone(final ? 880 : 440, final ? 0.45 : 0.18, 'square', 0.1); },
  item() { tone(660, 0.12, 'triangle', 0.14); tone(990, 0.18, 'triangle', 0.14, 0.09); },
  boost() { tone(300, 0.5, 'sawtooth', 0.08, 0, 980); },
  bump() { tone(120, 0.16, 'square', 0.14, 0, 60); },
  spin() { tone(700, 0.6, 'triangle', 0.12, 0, 180); },
  lap() { tone(523, 0.14, 'triangle', 0.13); tone(784, 0.22, 'triangle', 0.13, 0.12); },
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.34, 'triangle', 0.15, i * 0.16)); },
};

export function toggleMute() { muted = !muted; return muted; }
export function isMuted() { return muted; }
