// Lantern GP — every tuning knob in one place.
// Road geometry, kart pace, item timing, drift tiers and the dusk
// palette all live here so the rest of the game never hard-codes a
// magic number it might later argue with.

export const VIEW_W = 1280;
export const VIEW_H = 720;

// --- road projection -------------------------------------------------------
export const SEG_LEN = 200;            // world units in one road slice
export const RUMBLE = 3;               // slices per rumble-strip band
export const ROAD_HALF = 2100;         // half the tarmac, world units
export const LANES = 3;
export const DRAW_DIST = 104;          // slices drawn ahead of the camera
export const CAM_H = 1120;             // camera height over the road
export const CAM_DEPTH = 0.84;         // 1 / tan(field-of-view / 2)
export const PLAYER_Z = CAM_H * CAM_DEPTH;
export const FOG_DENSITY = 4.1;        // dusk haze over the draw range

// --- race shape ------------------------------------------------------------
export const TOTAL_LAPS = 3;
export const KART_COUNT = 8;
export const BEST_KEY = 'lantern-gp.best-finish.v2';

// --- kart pace -------------------------------------------------------------
export const MAX_SPEED = SEG_LEN * 63;         // flat-out, world units/s
export const ACCEL = MAX_SPEED / 4.0;
export const BRAKE = -MAX_SPEED * 0.9;
export const DECEL = -MAX_SPEED / 6.5;
export const OFFROAD_LIMIT = MAX_SPEED / 3.3;  // grass and sand bite hard
export const OFFROAD_DECEL = -MAX_SPEED * 0.78;
export const CENTRIFUGAL = 0.30;               // curves shove you wide
export const STEER_RATE = 2.4;                 // lateral units per second
export const DRIFT_STEER_BONUS = 1.6;
export const BOOST_SPEED = MAX_SPEED * 1.34;
export const BOOST_TIME = 1.7;                 // ember-pepper burn
export const DRIFT_BOOST_TIME = 1.2;           // blue-spark release
export const SUPER_BOOST_TIME = 2.1;           // gold-spark release
export const DRIFT_CHARGE_TIME = 0.8;          // drift seconds to blue
export const SUPER_CHARGE_TIME = 1.7;          // drift seconds to gold
export const SPIN_TIME = 1.05;                 // one hit, exactly one spin
export const SHIELD_TIME = 7;
export const MAGNET_TIME = 3.4;
export const ITEM_RESPAWN = 6;                 // seconds until a box returns
export const SLIPSTREAM_GAP = SEG_LEN * 7;     // drafting range behind a kart
export const SLIPSTREAM_TIME = 1.1;            // seconds in the wake to fire
export const ROCKET_SPEED = MAX_SPEED * 1.55;  // sparkler rocket pace
export const ROCKET_LIFE = 6;                  // seconds before it fizzles

// The cup field. You are the ember kart; every rival carries a paint
// job you can pick out at a glance, a home lane they favour, a skill
// figure for top speed and cornering nerve, and a temper: how eagerly
// they spend items and dive for gaps.
export const ROSTER = [
  { name: 'YOU',     paint: '#ff7a1a', trim: '#ffd23e', suit: '#2a1650', skill: 1.0,   home: 0.0,   temper: 0.5 },
  { name: 'MIRA',    paint: '#e63b4e', trim: '#ffe9ec', suit: '#5e1220', skill: 1.007, home: -0.55, temper: 0.9 },
  { name: 'JUNIPER', paint: '#2fae5f', trim: '#eaffea', suit: '#123d24', skill: 1.0,   home: 0.55,  temper: 0.55 },
  { name: 'COBALT',  paint: '#2f6fe4', trim: '#dbe9ff', suit: '#12294d', skill: 0.994, home: -0.2,  temper: 0.7 },
  { name: 'VIOLET',  paint: '#8b46c7', trim: '#f3e4ff', suit: '#33124d', skill: 0.988, home: 0.25,  temper: 0.8 },
  { name: 'SAFFRON', paint: '#f2b705', trim: '#fff6d8', suit: '#5a3b00', skill: 0.982, home: -0.7,  temper: 0.4 },
  { name: 'TEAL',    paint: '#12a5a0', trim: '#e0fffd', suit: '#063f3d', skill: 0.975, home: 0.75,  temper: 0.6 },
  { name: 'ROSE',    paint: '#ef6fb0', trim: '#fff0f7', suit: '#571233', skill: 0.967, home: 0.0,   temper: 0.45 },
];

// What the glowing lantern boxes hand out. items.js weights the draw
// by position: leaders pull defence, the tail pulls comebacks.
export const ITEMS = {
  pepper: { label: 'EMBER PEPPER',   blurb: 'Boost!',              color: '#ff5a1f' },
  shield: { label: 'BUBBLE SHIELD',  blurb: 'One hit blocked',     color: '#57c8ff' },
  ink:    { label: 'INK SPLASH',     blurb: 'Dropped behind you',  color: '#8b46c7' },
  rocket: { label: 'SPARKLER ROCKET', blurb: 'Chases the kart ahead', color: '#e63b4e' },
  magnet: { label: 'LANTERN MAGNET', blurb: 'Reels in the leader', color: '#ffd23e' },
};
export const ITEM_KEYS = Object.keys(ITEMS);

// Ember Coast at last light: plum sky, teal sea, warm lantern glow.
export const PALETTE = {
  skyTop: '#2a1650',
  skyMid: '#732a63',
  skyLow: '#ef7048',
  sun: '#ffb347',
  sea: '#14606e',
  seaDeep: '#0e4a5c',
  seaFoam: '#cdeee6',
  sandLight: '#ecb57f',
  sandDark: '#dfa468',
  grassLight: '#43804d',
  grassDark: '#397244',
  roadLight: '#4d4657',
  roadDark: '#453f4f',
  rumbleLight: '#f6ecd9',
  rumbleDark: '#c63a3a',
  lane: '#f9ecc9',
  shortcut: '#a37c4c',
  shortcutDark: '#8f6c40',
  fog: '#7d3c60',
  ink: '#241436',
  paper: '#fff6e5',
  gold: '#ffd23e',
  panel: 'rgba(26, 15, 44, 0.8)',
  panelEdge: 'rgba(255, 210, 62, 0.55)',
};

export function clamp(value, lo, hi) {
  return value < lo ? lo : value > hi ? hi : value;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

// Do two lateral spans touch? `percent` shrinks both boxes first, so
// near-misses stay near-misses instead of trading paint.
export function overlap(x1, w1, x2, w2, percent = 1) {
  const reach = (w1 + w2) * percent * 0.5;
  return Math.abs(x1 - x2) < reach;
}

// Small deterministic generator: staged screenshot scenes and AI
// wobble repeat exactly, run after run.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// 94.8 -> "1:34.8"; used by the clock, lap board and results table.
export function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, '0')}`;
}

export function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'][n - 1] || `${n}th`;
}
