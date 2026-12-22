// Lantern GP — every tuning number and colour in one place.
// A dusk kart cup on the Ember Coast: 8 karts, 3 laps, item boxes, drift boost.

export const FIELD = { width: 1280, height: 720 };
export const STEP = 1 / 60;
export const LAPS = 3;
export const RACERS = 8;

export const ROAD = {
  segmentLength: 200,
  rumbleLength: 3,
  lanes: 3,
  roadWidth: 2100,
  cameraHeight: 1150,
  cameraDepth: 0.84,
  playerZ: 0, // filled from cameraDepth * cameraHeight in track.js
  drawDistance: 110,
  fogDensity: 5,
  centrifugal: 0.31,
};

export const KART = {
  maxSpeed: 12000,
  accel: 5200,
  brake: -9000,
  decel: -1600,
  offRoadDecel: -7000,
  offRoadLimit: 4200,
  steerRate: 2.6,
  driftChargeSeconds: 0.9,
  boostSeconds: 1.6,
  boostMultiplier: 1.45,
};

export const PALETTE = {
  skyTop: '#1b2a5e', skyMid: '#7a3b69', skyLow: '#f28c4b', sun: '#ffd98a',
  sea: '#1d4e6b', seaFoam: '#bfe8ef',
  grassLight: '#2e7d4f', grassDark: '#276b43',
  sandLight: '#e8c98a', sandDark: '#dcba78',
  roadLight: '#4a4a55', roadDark: '#43434e',
  rumbleLight: '#f4f1e6', rumbleDark: '#d64541',
  lane: '#f7e8b0',
  fog: '#e8906b',
  ink: '#141824', panel: 'rgba(16,20,36,0.82)', text: '#fff6e5', muted: '#cfd6ea',
  gold: '#ffc93c', accent: '#ff7a45', teal: '#2fd4c4',
};

export const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

// The eight racers: name, kart colours and a skill band the AI drives inside.
export const GRID = [
  { name: 'YOU', body: '#ff7a45', trim: '#ffd98a', suit: '#1b2a5e', skill: 1.0, player: true },
  { name: 'MIRA', body: '#2fd4c4', trim: '#eafffb', suit: '#7a3b69', skill: 1.0 },
  { name: 'BORO', body: '#ffc93c', trim: '#7a4a12', suit: '#276b43', skill: 1.0155 },
  { name: 'SABLE', body: '#8b5cf6', trim: '#e9e2ff', suit: '#141824', skill: 1.005 },
  { name: 'PIP', body: '#4fc3f7', trim: '#ffffff', suit: '#d64541', skill: 0.975 },
  { name: 'JUNO', body: '#f472b6', trim: '#fff0f7', suit: '#1d4e6b', skill: 0.99 },
  { name: 'OTTO', body: '#a3d653', trim: '#f4ffd6', suit: '#5b3a1a', skill: 0.965 },
  { name: 'VESK', body: '#e5534b', trim: '#ffe3e0', suit: '#22283a', skill: 1.015 },
];

export const ITEMS = {
  pepper: { label: 'EMBER PEPPER', icon: '🌶', blurb: 'Boost!' },
  bubble: { label: 'BUBBLE SHIELD', icon: '🫧', blurb: 'Shield up!' },
  ink: { label: 'INK SPLASH', icon: '🖋', blurb: 'Rival slowed!' },
  magnet: { label: 'LANTERN MAGNET', icon: '🧲', blurb: 'Pull ahead!' },
};
export const ITEM_KEYS = Object.keys(ITEMS);

export const BEST_KEY = 'lantern-gp.best';
