// The Ember Coast circuit: one closed loop built from eased stretches
// of road — lantern bend, lighthouse climb, harbour hairpin, ribbon
// esses, cliff sweeper, beach straight, palm grove, cove hairpin with
// its paved lantern-cut shortcut, market straight and the run home
// under the checkered gantry. Scenery, item-box rows, chevron boards
// and boost pads are planted as the loop is dressed.

import { RUMBLE, SEG_LEN, makeRng } from './config.js';

function summitY(segments) {
  return segments.length ? segments[segments.length - 1].p2.world.y : 0;
}

function pushSlice(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { x: 0, y: summitY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { x: 0, y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [],      // roadside dressing: { kind, offset, text?, seed }
    boxes: [],        // item boxes: { offset, takenFor, phase }
    karts: [],        // rivals standing here, refilled every frame
    splashes: [],     // dropped ink: { offset, ttl }
    band: Math.floor(n / RUMBLE) % 2,
    fog: 0,
    clip: 0,
    looped: false,
    shortcut: false,  // paved shoulder: off-road here keeps its speed
    shore: false,     // sand and sea instead of grass
    grid: false,      // painted starting slots
  });
}

const easeIn = (a, b, t) => a + (b - a) * t * t;
const easeInOut = (a, b, t) => a + (b - a) * (0.5 - Math.cos(t * Math.PI) / 2);

// One named stretch: curvature and height ease in, hold, ease out, so
// corners arrive like corners instead of kinks.
function addStretch(segments, enter, hold, leave, curve, rise) {
  const fromY = summitY(segments);
  const toY = fromY + rise * SEG_LEN;
  const span = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    pushSlice(segments, easeIn(0, curve, n / enter), easeInOut(fromY, toY, n / span));
  }
  for (let n = 0; n < hold; n++) {
    pushSlice(segments, curve, easeInOut(fromY, toY, (enter + n) / span));
  }
  for (let n = 0; n < leave; n++) {
    pushSlice(segments, easeInOut(curve, 0, n / leave), easeInOut(fromY, toY, (enter + hold + n) / span));
  }
}

const straight = (s, n = 25) => addStretch(s, n, n, n, 0, 0);
const climb = (s, n = 30, rise = 28) => addStretch(s, n, n, n, 0, rise);
const bend = (s, n = 32, curve = 3, rise = 0) => addStretch(s, n, n, n, curve, rise);

function ribbonEsses(segments) {
  addStretch(segments, 24, 24, 24, -3, 10);
  addStretch(segments, 24, 24, 24, 4, -6);
  addStretch(segments, 24, 24, 24, 2.2, 14);
  addStretch(segments, 24, 24, 24, -4, -12);
  addStretch(segments, 24, 24, 24, -2, -6);
}

export function buildTrack() {
  const segments = [];
  straight(segments, 30);          // start/finish straight: gantry, grid, stands
  bend(segments, 34, 2.6, 10);     // lantern bend
  climb(segments, 28, 26);         // lighthouse climb
  bend(segments, 34, -4.2, -12);   // harbour hairpin
  ribbonEsses(segments);           // the ribbon esses
  bend(segments, 40, 5, 6);        // cliff sweeper — long drift country
  climb(segments, 24, -34);        // plunge to the beach
  straight(segments, 22);          // beach straight, first item row
  bend(segments, 34, -3, 14);      // palm grove
  bend(segments, 28, 3.6, -6);     // kink back inland
  climb(segments, 32, 30);         // lantern terrace
  bend(segments, 38, -4.6, -16);   // cove hairpin — the cut hides inside
  straight(segments, 26);          // market straight, second item row
  ribbonEsses(segments);           // upper ribbon
  bend(segments, 42, 4.2, 10);     // sunset sweeper
  climb(segments, 26, -28);        // drop toward the harbour
  bend(segments, 32, -2.8, 4);     // harbour bend, home in sight
  // Settle back to the start height so the seam never shows.
  addStretch(segments, 18, 18, 18, 0, -summitY(segments) / SEG_LEN);

  dressCircuit(segments);
  const trackLength = segments.length * SEG_LEN;
  return { segments, trackLength, outline: traceOutline(segments) };
}

function dressCircuit(segments) {
  const total = segments.length;
  const rng = makeRng(20261222);
  const billboards = [
    'DRIFT FOR BOOST!', 'ITEMS AHEAD', 'LANTERN CUT →', 'GO! GO!',
    'MIND THE INK', 'DRAFT = FREE SPEED', 'GOLD SPARKS = SUPER BOOST',
  ];

  for (let n = 0; n < total; n++) {
    const seg = segments[n];
    // Lantern posts alternate sides the whole way round the coast.
    if (n % 6 === 0) seg.sprites.push({ kind: 'lantern', offset: n % 12 === 0 ? -1.5 : 1.5, seed: n });
    if (n % 9 === 4) seg.sprites.push({ kind: 'palm', offset: (rng() < 0.5 ? -1 : 1) * (2.3 + rng()), seed: n });
    if (n % 23 === 11) seg.sprites.push({ kind: 'rock', offset: rng() < 0.5 ? -2.05 : 2.05, seed: n });
    if (n % 47 === 20) {
      seg.sprites.push({ kind: 'sign', offset: 1.9, seed: n, text: billboards[Math.floor(rng() * billboards.length)] });
    }
    if (n % 61 === 30) seg.sprites.push({ kind: 'stall', offset: -2.65, seed: n });
    // Bunting strung over the road on the straights: pure festival.
    if (n % 90 === 45 && Math.abs(seg.curve) < 1.2) seg.sprites.push({ kind: 'bunting', offset: 0, seed: n });
    // Chevron boards warn of the sharpest bends, on the outside.
    if (Math.abs(seg.curve) > 4.1 && n % 10 === 0) {
      seg.sprites.push({ kind: 'chevron', offset: seg.curve > 0 ? -1.62 : 1.62, seed: Math.sign(seg.curve) });
    }
    // Three glowing boxes across the road roughly every 140 slices:
    // often enough to swing a race, rare enough that driving decides.
    if (n % 140 === 60) {
      for (const lane of [-0.55, 0, 0.55]) {
        seg.boxes.push({ offset: lane, takenFor: 0, phase: rng() * 6.28 });
      }
    }
  }

  // Sand, foam and open water along the plunge and beach straight.
  const shoreStart = Math.floor(total * 0.36);
  for (let n = shoreStart; n < shoreStart + 135 && n < total; n++) segments[n].shore = true;
  // The lighthouse watches the climb; a lantern arch crowns the terrace.
  segments[Math.floor(total * 0.14)].sprites.push({ kind: 'lighthouse', offset: 3.1, seed: 7 });
  segments[Math.floor(total * 0.58)].sprites.push({ kind: 'arch', offset: 0, seed: 3 });

  paveLanternCut(segments);

  // Grandstands flank the start straight, the gantry spans the line,
  // and painted slots mark where the grid forms up.
  for (let n = 6; n < 40; n += 7) {
    segments[n].sprites.push({ kind: 'stand', offset: -3.4, seed: n });
    segments[n + 3].sprites.push({ kind: 'stand', offset: 3.4, seed: n + 3 });
  }
  segments[3].sprites.push({ kind: 'gantry', offset: 0, seed: 0 });
  for (let n = total - 14; n < total; n++) segments[n].grid = true;
  for (let n = 0; n < 3; n++) segments[n].grid = true;
}

// The lantern cut: through the cove hairpin the inside shoulder is
// paved and studded with boost pads. It is the fastest line on the
// lap for anyone brave enough to hug the lanterns; a sign at the
// entry rewards drivers who actually look at the scenery.
function paveLanternCut(segments) {
  const total = segments.length;
  let cutStart = -1;
  for (let n = Math.floor(total * 0.5); n < total - 60; n++) {
    if (segments[n].curve < -4.2) { cutStart = n; break; }
  }
  if (cutStart < 0) return;
  for (let n = cutStart - 6; n < cutStart + 46 && n < total; n++) {
    segments[n].shortcut = true;
    if (n % 9 === 0) segments[n].sprites.push({ kind: 'boostpad', offset: -1.45, seed: n });
  }
  segments[cutStart - 14].sprites.push({ kind: 'sign', offset: -1.9, seed: 1, text: '← LANTERN CUT' });
  segments[cutStart - 8].sprites.push({ kind: 'arch', offset: 0, seed: 9 });
}

// Top-down outline for the minimap: integrate heading from curvature,
// then stretch each axis to the map box — a readable circuit shape
// beats a geographically honest sliver.
function traceOutline(segments) {
  const points = [];
  let x = 0;
  let y = 0;
  let heading = -Math.PI / 2;
  for (const seg of segments) {
    heading += seg.curve * 0.0016;
    x += Math.cos(heading) * 4;
    y += Math.sin(heading) * 4;
    points.push({ x, y, shortcut: seg.shortcut });
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const spanX = (maxX - minX) || 1;
  const spanY = (maxY - minY) || 1;
  return points.map((p) => ({
    x: (p.x - minX) / spanX,
    y: (p.y - minY) / spanY,
    shortcut: p.shortcut,
  }));
}

export function segmentAt(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / SEG_LEN) % n;
  return track.segments[(idx + n) % n];
}

export function wrapZ(track, z) {
  const len = track.trackLength;
  return ((z % len) + len) % len;
}

// Forward distance from `behind` to `ahead` around the loop.
export function gapAhead(track, behind, ahead) {
  return wrapZ(track, ahead - behind);
}

export function resetBoxes(track) {
  for (const seg of track.segments) {
    for (const box of seg.boxes) box.takenFor = 0;
    seg.splashes.length = 0;
  }
}
