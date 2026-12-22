// The Ember Coast circuit: a closed loop of road segments with curves, hills,
// item boxes, lantern posts, palms, grandstands and a checkered start gantry.
import { ROAD } from './config.js';

export const PLAYER_Z = ROAD.cameraHeight * ROAD.cameraDepth;

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].p2.world.y;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    p1: { world: { y: lastY(segments), z: n * ROAD.segmentLength }, camera: {}, screen: {} },
    p2: { world: { y, z: (n + 1) * ROAD.segmentLength }, camera: {}, screen: {} },
    sprites: [],
    itemBox: null,
    color: Math.floor(n / ROAD.rumbleLength) % 2,
    fog: 0,
    clip: 0,
    looped: false,
  });
}

function easeIn(a, b, t) { return a + (b - a) * t * t; }
function easeInOut(a, b, t) { return a + (b - a) * (-Math.cos(t * Math.PI) / 2 + 0.5); }

function addRoad(segments, enter, hold, leave, curve, y) {
  const startY = lastY(segments);
  const endY = startY + y * ROAD.segmentLength;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) addSegment(segments, easeIn(0, curve, n / enter), easeInOut(startY, endY, n / total));
  for (let n = 0; n < hold; n++) addSegment(segments, curve, easeInOut(startY, endY, (enter + n) / total));
  for (let n = 0; n < leave; n++) addSegment(segments, easeInOut(curve, 0, n / leave), easeInOut(startY, endY, (enter + hold + n) / total));
}

function addStraight(segments, n = 25) { addRoad(segments, n, n, n, 0, 0); }
function addHill(segments, n = 30, height = 30) { addRoad(segments, n, n, n, 0, height); }
function addCurve(segments, n = 30, curve = 3, height = 0) { addRoad(segments, n, n, n, curve, height); }
function addSCurves(segments) {
  addRoad(segments, 25, 25, 25, -3, 12);
  addRoad(segments, 25, 25, 25, 4, -8);
  addRoad(segments, 25, 25, 25, 2, 18);
  addRoad(segments, 25, 25, 25, -4, -14);
  addRoad(segments, 25, 25, 25, -2, -8);
}

// Deterministic scenery so every visit (and every screenshot) sees the same coast.
function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

export function buildTrack() {
  const segments = [];
  addStraight(segments, 30);            // start / finish straight (gantry + grid)
  addCurve(segments, 35, 2.5, 10);       // lantern bend
  addHill(segments, 30, 26);             // lighthouse climb
  addCurve(segments, 35, -4, -12);       // harbour hairpin approach
  addSCurves(segments);                  // the ribbon esses
  addCurve(segments, 40, 5, 6);          // cliff sweeper (drift country)
  addHill(segments, 25, -34);            // plunge to the beach
  addStraight(segments, 22);             // beach straight, item boxes
  addCurve(segments, 35, -3, 14);        // palm grove
  addCurve(segments, 30, 3.5, -6);       // final kink onto the straight
  addHill(segments, 34, 30);             // lantern terrace climb
  addCurve(segments, 38, -4.5, -16);     // cove hairpin
  addStraight(segments, 26);             // market straight, second item row
  addSCurves(segments);                  // upper ribbon esses
  addCurve(segments, 42, 4.2, 10);       // sunset sweeper
  addHill(segments, 28, -28);            // drop back toward the harbour
  addCurve(segments, 34, -2.8, 4);       // harbour bend home
  // Close the loop smoothly back to y=0.
  const flat = segments.length;
  addRoad(segments, 20, 20, 20, 0, -lastY(segments) / ROAD.segmentLength);
  void flat;

  const rand = seeded(20261222);
  const total = segments.length;
  for (let n = 0; n < total; n++) {
    const seg = segments[n];
    // Lantern posts line the whole circuit, alternating sides.
    if (n % 6 === 0) seg.sprites.push({ kind: 'lantern', offset: (n % 12 === 0 ? -1.55 : 1.55) });
    if (n % 9 === 4) seg.sprites.push({ kind: 'palm', offset: rand() < 0.5 ? -2.4 - rand() : 2.4 + rand() });
    if (n % 23 === 11) seg.sprites.push({ kind: 'rock', offset: rand() < 0.5 ? -2.1 : 2.1 });
    if (n % 41 === 20) seg.sprites.push({ kind: 'sign', offset: 1.9, text: ['DRIFT!', 'ITEMS →', 'SHORTCUT?', 'GO!'][Math.floor(rand() * 4)] });
    // Item box rows: three glowing cubes across the road, respawning each lap.
    if (n % 90 === 45) {
      for (const lane of [-0.55, 0, 0.55]) {
        const boxSeg = segments[n];
        (boxSeg.itemBox ||= []).push({ offset: lane, taken: false, spin: rand() * 6 });
      }
    }
  }
  // Grandstands + start gantry near the line.
  for (let n = 4; n < 34; n += 6) {
    segments[n].sprites.push({ kind: 'stand', offset: -2.9 });
    segments[n + 2].sprites.push({ kind: 'stand', offset: 2.9 });
  }
  segments[2].sprites.push({ kind: 'gantry', offset: 0 });

  const trackLength = total * ROAD.segmentLength;
  return { segments, trackLength };
}

export function findSegment(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / ROAD.segmentLength) % n;
  return track.segments[(idx + n) % n];
}

export function wrapZ(track, z) {
  const len = track.trackLength;
  return ((z % len) + len) % len;
}

// How far `ahead` is in front of `behind` along the loop (0..trackLength).
export function gapAhead(track, behind, ahead) {
  return wrapZ(track, ahead - behind);
}

export function resetItemBoxes(track) {
  for (const seg of track.segments) {
    if (seg.itemBox) for (const box of seg.itemBox) box.taken = false;
  }
}
