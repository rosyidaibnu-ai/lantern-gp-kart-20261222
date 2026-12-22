// Lantern GP tuning constants and the cup roster.
// Every number the rest of the game argues about lives here: road
// geometry, kart performance, item timing and the dusk palette.

export const VIEW_W = 1280;
export const VIEW_H = 720;

export const SEG_LEN = 200;          // world units per road segment
export const RUMBLE = 3;             // segments per rumble-strip band
export const ROAD_HALF = 2100;       // half the drivable width, world units
export const LANES = 3;
export const DRAW_DIST = 96;         // segments rendered ahead of the camera
export const CAM_H = 1080;           // camera height above the road
export const CAM_DEPTH = 0.84;       // 1 / tan(fov / 2)
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const FOG_DENSITY = 4.4;      // exponential fog across the draw range

export const TOTAL_LAPS = 3;
export const KART_COUNT = 8;

export const MAX_SPEED = SEG_LEN * 62;       // world units per second
export const ACCEL = MAX_SPEED / 4.2;
export const BRAKE = -MAX_SPEED * 0.85;
export const DECEL = -MAX_SPEED / 6;
export const OFFROAD_LIMIT = MAX_SPEED / 3.4;
export const OFFROAD_DECEL = -MAX_SPEED * 0.75;
export const CENTRIFUGAL = 0.31;             // how hard curves push you wide
export const STEER_RATE = 2.35;              // lateral units per second
export const DRIFT_STEER_BONUS = 1.55;
export const BOOST_SPEED = MAX_SPEED * 1.32;
export const BOOST_TIME = 1.6;
export const DRIFT_BOOST_TIME = 1.15;
export const DRIFT_CHARGE_TIME = 0.85;       // drift seconds that earn a boost
export const SPIN_TIME = 1.05;               // a hit spins you exactly once
export const SHIELD_TIME = 7;
export const MAGNET_TIME = 3.2;
export const ITEM_RESPAWN = 6;               // seconds before a box returns
export const BEST_KEY = 'lantern-gp.best-finish';

// The eight cup entrants. You drive the ember kart; each rival has a
// distinct paint job, a standings-tower name and a skill figure that
// scales top speed and cornering nerve.
export const ROSTER = [
  { name: 'YOU',     paint: '#ff7a1a', trim: '#ffd23e', suit: '#2a1650', skill: 1.0,   home: 0.0 },
  { name: 'MIRA',    paint: '#e63b4e', trim: '#ffe9ec', suit: '#5e1220', skill: 1.006, home: -0.55 },
  { name: 'JUNIPER', paint: '#2fae5f', trim: '#eaffea', suit: '#123d24', skill: 0.999, home: 0.55 },
  { name: 'COBALT',  paint: '#2f6fe4', trim: '#dbe9ff', suit: '#12294d', skill: 0.993, home: -0.2 },
  { name: 'VIOLET',  paint: '#8b46c7', trim: '#f3e4ff', suit: '#33124d', skill: 0.987, home: 0.25 },
  { name: 'SAFFRON', paint: '#f2b705', trim: '#fff6d8', suit: '#5a3b00', skill: 0.981, home: -0.7 },
  { name: 'TEAL',    paint: '#12a5a0', trim: '#e0fffd', suit: '#063f3d', skill: 0.974, home: 0.75 },
  { name: 'ROSE',    paint: '#ef6fb0', trim: '#fff0f7', suit: '#571233', skill: 0.966, home: 0.0 },
];

// What the lantern boxes hand out. items.js weights the draw by race
// position: leaders mostly get defence, tail-enders get comebacks.
export const ITEMS = {
  pepper: { label: 'EMBER PEPPER',   blurb: 'Boost!',            color: '#ff5a1f' },
  shield: { label: 'BUBBLE SHIELD',  blurb: 'One hit blocked',   color: '#57c8ff' },
  ink:    { label: 'INK SPLASH',     blurb: 'Drop it behind you', color: '#4a3577' },
  magnet: { label: 'LANTERN MAGNET', blurb: 'Reel in the leader', color: '#ffd23e' },
};

// Ember Coast at dusk: plum sky, teal sea, warm lantern light.
export const PALETTE = {
  skyTop: '#2a1650',
  skyMid: '#6e2a63',
  skyLow: '#e86a4a',
  sun: '#ffb347',
  sea: '#155e6b',
  seaFoam: '#bfe8e2',
  sandLight: '#e8b07d',
  sandDark: '#dd9f66',
  grassLight: '#3f7a4a',
  grassDark: '#376e42',
  roadLight: '#4a4453',
  roadDark: '#443f4d',
  rumbleLight: '#f4ead8',
  rumbleDark: '#c63a3a',
  lane: '#f7e8c8',
  shortcut: '#9a7448',
  fog: '#7a3a5e',
  ink: '#241436',
  paper: '#fff6e5',
  gold: '#ffd23e',
  panel: 'rgba(26, 15, 44, 0.78)',
};

export function clamp(value, lo, hi) {
  return Math.max(lo, Math.min(hi, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function overlap(x1, w1, x2, w2, percent = 1) {
  const half = percent / 2;
  return !(x1 + w1 * half < x2 - w2 * half || x1 - w1 * half > x2 + w2 * half);
}

// Deterministic RNG: screenshot scenes and AI wobble stay repeatable.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}
