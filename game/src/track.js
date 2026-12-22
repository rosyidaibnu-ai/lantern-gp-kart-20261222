// The Ember Coast circuit: a closed loop of road segments with curves,
// hills, lantern posts, palms, grandstands, item-box rows, a paved
// lantern-cut shortcut and the checkered start gantry.

import { RUMBLE, SEG_LEN, makeRng } from './config.js';

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { x: 0, y: lastY(segments), z: n * SEG_LEN }, camera: {}, screen: {} },
    p2: { world: { x: 0, y, z: (n + 1) * SEG_LEN }, camera: {}, screen: {} },
    sprites: [],       // roadside scenery: { kind, offset, text? }
    boxes: [],         // item boxes: { offset, takenFor }
    karts: [],         // karts currently on this segment (filled per frame)
    splashes: [],      // dropped ink: { offset, ttl }
    band: Math.floor(n / RUMBLE) % 2,
    fog: 0,
    clip: 0,
    looped: false,
    shortcut: false,   // paved shoulder: off-road here does not slow you
    shore: false,      // sand + sea side dressing instead of grass
  });
}

function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (0.5 - Math.cos(t * Math.PI) / 2); }

// A stretch of road: curve and height ease in, hold, then ease out.
function addRoad(segments, enter, hold, leave, curve, rise) {
  const startY = lastY(segments);
  const endY = startY + rise * SEG_LEN;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  }
  for (let n = 0; n < hold; n++) {
    addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  }
  for (let n = 0; n < leave; n++) {
    addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
  }
}

const straight = (s, n = 25) => addRoad(s, n, n, n, 0, 0);
const hill = (s, n = 30, rise = 28) => addRoad(s, n, n, n, 0, rise);
const bend = (s, n = 32, curve = 3, rise = 0) => addRoad(s, n, n, n, curve, rise);

function esses(segments) {
  addRoad(segments, 24, 24, 24, -3, 10);
  addRoad(segments, 24, 24, 24, 4, -6);
  addRoad(segments, 24, 24, 24, 2.2, 14);
  addRoad(segments, 24, 24, 24, -4, -12);
  addRoad(segments, 24, 24, 24, -2, -6);
}

export function buildTrack() {
  const segments = [];
  straight(segments, 30);          // start / finish straight, gantry + grid
  bend(segments, 34, 2.6, 10);     // lantern bend
  hill(segments, 28, 26);          // lighthouse climb
  bend(segments, 34, -4.2, -12);   // harbour hairpin
  esses(segments);                 // the ribbon esses
  bend(segments, 40, 5, 6);        // cliff sweeper — drift country
  hill(segments, 24, -34);         // plunge to the beach
  straight(segments, 22);          // beach straight, first item row
  bend(segments, 34, -3, 14);      // palm grove
  bend(segments, 28, 3.6, -6);     // kink back inland
  hill(segments, 32, 30);          // lantern terrace climb
  bend(segments, 38, -4.6, -16);   // cove hairpin — shortcut on the inside
  straight(segments, 26);          // market straight, second item row
  esses(segments);                 // upper ribbon
  bend(segments, 42, 4.2, 10);     // sunset sweeper
  hill(segments, 26, -28);         // drop toward the harbour
  bend(segments, 32, -2.8, 4);     // harbour bend home
  // Close the loop back to the start height so the seam is invisible.
  addRoad(segments, 18, 18, 18, 0, -lastY(segments) / SEG_LEN);

  const total = segments.length;
  const rng = makeRng(20261222);
  const signs = ['DRIFT!', 'ITEMS AHEAD', 'LANTERN CUT →', 'GO! GO!', 'MIND THE INK'];

  for (let n = 0; n < total; n++) {
    const seg = segments[n];
    // Lantern posts alternate sides the whole way round.
    if (n % 6 === 0) seg.sprites.push({ kind: 'lantern', offset: n % 12 === 0 ? -1.5 : 1.5 });
    if (n % 9 === 4) seg.sprites.push({ kind: 'palm', offset: (rng() < 0.5 ? -1 : 1) * (2.3 + rng()) });
    if (n % 23 === 11) seg.sprites.push({ kind: 'rock', offset: rng() < 0.5 ? -2.05 : 2.05 });
    if (n % 47 === 20) seg.sprites.push({ kind: 'sign', offset: 1.85, text: signs[Math.floor(rng() * signs.length)] });
    if (n % 61 === 30) seg.sprites.push({ kind: 'stall', offset: -2.6 });
    // Three glowing item boxes across the road, every ~150 segments:
    // often enough to matter, rare enough that driving still decides.
    if (n % 150 === 60) {
      for (const lane of [-0.55, 0, 0.55]) seg.boxes.push({ offset: lane, takenFor: 0, phase: rng() * 6.28 });
    }
  }

  // Shore dressing along the beach straight and the plunge.
  const shoreStart = Math.floor(total * 0.36);
  for (let n = shoreStart; n < shoreStart + 130 && n < total; n++) segments[n].shore = true;

  // The lantern cut: through the cove hairpin the inside shoulder is
  // paved with boost pads. Find the strongest left bend in the back
  // half and pave its inside; a sign at the entry gives it away only
  // to drivers who look.
  let cutStart = -1;
  for (let n = Math.floor(total * 0.5); n < total - 60; n++) {
    if (segments[n].curve < -4.2) { cutStart = n; break; }
  }
  if (cutStart > 0) {
    for (let n = cutStart - 6; n < cutStart + 46 && n < total; n++) {
      segments[n].shortcut = true;
      if (n % 9 === 0) segments[n].sprites.push({ kind: 'boostpad', offset: -1.45 });
    }
    segments[cutStart - 14].sprites.push({ kind: 'sign', offset: -1.85, text: '← LANTERN CUT' });
  }

  // Grandstands flank the start straight; the gantry spans the line.
  for (let n = 6; n < 40; n += 7) {
    segments[n].sprites.push({ kind: 'stand', offset: -3.35 });
    segments[n + 3].sprites.push({ kind: 'stand', offset: 3.35 });
  }
  segments[3].sprites.push({ kind: 'gantry', offset: 0 });

  const trackLength = total * SEG_LEN;
  return { segments, trackLength, outline: buildOutline(segments) };
}

// A top-down outline for the minimap: integrate heading from curvature.
function buildOutline(segments) {
  const points = [];
  let x = 0;
  let y = 0;
  let heading = -Math.PI / 2;
  for (const seg of segments) {
    heading += seg.curve * 0.0016;
    x += Math.cos(heading) * 4;
    y += Math.sin(heading) * 4;
    points.push({ x, y });
  }
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  // Stretch each axis to the minimap box: a readable circuit shape
  // beats a geographically honest sliver.
  const spanX = (maxX - minX) || 1;
  const spanY = (maxY - minY) || 1;
  return points.map((p) => ({ x: (p.x - minX) / spanX, y: (p.y - minY) / spanY }));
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

// Distance from `behind` to `ahead` going forward around the loop.
export function gapAhead(track, behind, ahead) {
  return wrapZ(track, ahead - behind);
}

export function resetBoxes(track) {
  for (const seg of track.segments) {
    for (const box of seg.boxes) box.takenFor = 0;
    seg.splashes.length = 0;
  }
}
