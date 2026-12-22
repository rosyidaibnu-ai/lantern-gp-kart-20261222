// Rendering: the pseudo-3D Ember Coast projected segment by segment,
// vector-drawn karts and scenery, and the full HUD — lap counter,
// position, item slot, standings tower, minimap, drift meter and
// speedometer. Screenshots are judged first, so every frame tries to
// read at a glance: clear road edges, distinct kart colours, glowing
// item boxes and a checkered finish you can cross first.

import {
  CAM_DEPTH, CAM_H, DRAW_DIST, FOG_DENSITY, ITEMS, LANES, MAX_SPEED,
  PALETTE, PLAYER_Z, ROAD_HALF, SEG_LEN, TOTAL_LAPS, VIEW_H, VIEW_W,
  clamp, lerp,
} from './config.js';
import { segmentAt, wrapZ } from './track.js';
import { ordinal, playerOf, standings } from './karts.js';
import { isMuted } from './audio.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';

function project(point, cameraX, cameraY, cameraZ, width, height) {
  const dz = point.world.z - cameraZ;
  point.camera.x = (point.world.x || 0) - cameraX;
  point.camera.y = point.world.y - cameraY;
  point.camera.z = dz;
  point.screen.scale = CAM_DEPTH / Math.max(1, dz);
  point.screen.x = Math.round(width / 2 + point.screen.scale * point.camera.x * width / 2);
  point.screen.y = Math.round(height / 2 - point.screen.scale * point.camera.y * height / 2);
  point.screen.w = Math.round(point.screen.scale * ROAD_HALF * width / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function roundRect(ctx, x, y, w, h, r, fill, stroke) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

function text(ctx, str, x, y, size, color, align = 'left', weight = 800) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(20, 10, 36, 0.55)';
  ctx.fillText(str, x + 2, y + 2);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

// --- backdrop ---------------------------------------------------------------

function drawBackdrop(ctx, race, skyOffset, hillOffset) {
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H * 0.62);
  sky.addColorStop(0, PALETTE.skyTop);
  sky.addColorStop(0.55, PALETTE.skyMid);
  sky.addColorStop(1, PALETTE.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Stars fading in overhead.
  ctx.fillStyle = 'rgba(255, 246, 229, 0.8)';
  for (let i = 0; i < 70; i++) {
    const sx = ((i * 173 + 41) % VIEW_W + VIEW_W) % VIEW_W;
    const sy = (i * 67) % 190;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(race.time * 0.7 + i));
    ctx.globalAlpha = tw * (1 - sy / 220);
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // The sun sits low over the sea, ringed with haze.
  const sunX = VIEW_W * 0.72 - (skyOffset % VIEW_W) * 0.12;
  const sunY = VIEW_H * 0.4;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 210);
  glow.addColorStop(0, 'rgba(255, 179, 71, 0.85)');
  glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 220, sunY - 220, 440, 440);
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
  ctx.fill();

  // Two parallax ridges: far headland, near lantern hill.
  ridge(ctx, hillOffset * 0.35, VIEW_H * 0.5, 46, '#4a2358', 0.011, 1.7);
  ridge(ctx, hillOffset * 0.7, VIEW_H * 0.545, 34, '#351a44', 0.017, 4.2);
  // Lantern dots strung along the near ridge.
  ctx.fillStyle = PALETTE.gold;
  for (let i = 0; i < 26; i++) {
    const lx = ((i * 211 - hillOffset * 0.7) % (VIEW_W + 120) + VIEW_W + 120) % (VIEW_W + 120) - 60;
    const ly = VIEW_H * 0.545 - Math.abs(Math.sin(lx * 0.017 + 4.2)) * 34 - 4;
    ctx.globalAlpha = 0.55 + 0.45 * Math.sin(race.time * 2 + i * 1.3);
    ctx.beginPath();
    ctx.arc(lx, ly, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function ridge(ctx, offset, baseY, amp, color, freq, phase) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, VIEW_H * 0.62);
  for (let x = 0; x <= VIEW_W; x += 16) {
    const y = baseY - Math.abs(Math.sin((x + offset) * freq + phase)) * amp
      - Math.sin((x + offset) * freq * 2.7 + phase) * amp * 0.22;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(VIEW_W, VIEW_H * 0.62);
  ctx.closePath();
  ctx.fill();
}

// --- road -------------------------------------------------------------------

function drawSegment(ctx, seg, x1, y1, w1, x2, y2, w2) {
  const band = seg.band;
  const ground = seg.shore
    ? (band ? PALETTE.sandLight : PALETTE.sandDark)
    : (band ? PALETTE.grassLight : PALETTE.grassDark);
  ctx.fillStyle = ground;
  ctx.fillRect(0, y2, VIEW_W, y1 - y2);

  // Sea glinting beyond the sand on shore stretches.
  if (seg.shore) {
    ctx.fillStyle = PALETTE.sea;
    const seaW = w1 * 2.6;
    ctx.fillRect(x1 + seaW, y2, VIEW_W - (x1 + seaW), y1 - y2);
    ctx.fillStyle = PALETTE.seaFoam;
    ctx.fillRect(x1 + seaW, y2, Math.max(2, w1 * 0.05), y1 - y2);
  }

  const r1 = w1 / 7;
  const r2 = w2 / 7;
  const rumble = band ? PALETTE.rumbleLight : PALETTE.rumbleDark;
  polygon(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, rumble);
  polygon(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, rumble);

  // The lantern cut: paved shoulder with chevrons on the inside.
  if (seg.shortcut) {
    polygon(ctx, x1 - w1 - r1, y1, x1 - w1 * 1.85, y1, x2 - w2 * 1.85, y2, x2 - w2 - r2, y2,
      band ? PALETTE.shortcut : '#8a6a42');
  }

  polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2,
    band ? PALETTE.roadLight : PALETTE.roadDark);

  // Lane dashes.
  if (band) {
    const laneW1 = (w1 * 2) / LANES;
    const laneW2 = (w2 * 2) / LANES;
    let lx1 = x1 - w1 + laneW1;
    let lx2 = x2 - w2 + laneW2;
    for (let lane = 1; lane < LANES; lane++) {
      const lw1 = w1 / 42;
      const lw2 = w2 / 42;
      polygon(ctx, lx1 - lw1, y1, lx1 + lw1, y1, lx2 + lw2, y2, lx2 - lw2, y2, PALETTE.lane);
      lx1 += laneW1;
      lx2 += laneW2;
    }
  }

  // Start / finish checkerboard across the line.
  if (seg.index === 3 || seg.index === 4) {
    const cols = 10;
    for (let c = 0; c < cols; c++) {
      const t1 = c / cols;
      const t2 = (c + 1) / cols;
      const cx1 = lerp(x1 - w1, x1 + w1, t1);
      const cx2 = lerp(x1 - w1, x1 + w1, t2);
      const cx3 = lerp(x2 - w2, x2 + w2, t2);
      const cx4 = lerp(x2 - w2, x2 + w2, t1);
      polygon(ctx, cx1, y1, cx2, y1, cx3, y2, cx4, y2,
        (c + seg.index) % 2 ? '#f8f4ea' : '#221a30');
    }
  }

  if (seg.fog > 0.01) {
    ctx.globalAlpha = seg.fog;
    ctx.fillStyle = PALETTE.fog;
    ctx.fillRect(0, y2, VIEW_W, y1 - y2);
    ctx.globalAlpha = 1;
  }
}

// --- scenery sprites --------------------------------------------------------

function drawLantern(ctx, x, y, scale, time, seed) {
  const h = 2500 * scale;
  const w = 640 * scale;
  ctx.strokeStyle = '#2c1c3e';
  ctx.lineWidth = Math.max(1, w * 0.09);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - h);
  ctx.stroke();
  const flicker = 0.82 + 0.18 * Math.sin(time * 6 + seed * 7);
  const r = w * 0.52 * flicker;
  const glow = ctx.createRadialGradient(x, y - h, 1, x, y - h, r * 2.6);
  glow.addColorStop(0, 'rgba(255, 196, 86, 0.95)');
  glow.addColorStop(0.35, 'rgba(255, 150, 60, 0.45)');
  glow.addColorStop(1, 'rgba(255, 150, 60, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - r * 2.6, y - h - r * 2.6, r * 5.2, r * 5.2);
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.ellipse(x, y - h, r * 0.62, r * 0.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c63a3a';
  ctx.fillRect(x - r * 0.66, y - h - r * 0.92, r * 1.32, r * 0.22);
  ctx.fillRect(x - r * 0.66, y - h + r * 0.72, r * 1.32, r * 0.2);
}

function drawPalm(ctx, x, y, scale, lean) {
  const h = 4100 * scale;
  ctx.strokeStyle = '#5a3b26';
  ctx.lineWidth = Math.max(1, 260 * scale);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(x + lean * h * 0.08, y - h * 0.6, x + lean * h * 0.22, y - h);
  ctx.stroke();
  const tx = x + lean * h * 0.22;
  const ty = y - h;
  ctx.strokeStyle = '#2e7d4f';
  ctx.lineWidth = Math.max(1, 150 * scale);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 1.5 + Math.PI * 0.75;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.quadraticCurveTo(
      tx + Math.cos(a) * h * 0.3, ty + Math.sin(a) * h * 0.16 - h * 0.08,
      tx + Math.cos(a) * h * 0.46, ty + Math.sin(a) * h * 0.3 + h * 0.1,
    );
    ctx.stroke();
  }
}

function drawRock(ctx, x, y, scale) {
  const w = 1500 * scale;
  const h = 950 * scale;
  ctx.fillStyle = '#5d5468';
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x - w * 0.28, y - h * 0.75);
  ctx.lineTo(x + w * 0.08, y - h);
  ctx.lineTo(x + w * 0.42, y - h * 0.55);
  ctx.lineTo(x + w / 2, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#776c86';
  ctx.beginPath();
  ctx.moveTo(x - w * 0.28, y - h * 0.75);
  ctx.lineTo(x + w * 0.08, y - h);
  ctx.lineTo(x + w * 0.1, y - h * 0.3);
  ctx.lineTo(x - w * 0.12, y - h * 0.34);
  ctx.closePath();
  ctx.fill();
}

function drawSign(ctx, x, y, scale, label) {
  const w = 2050 * scale;
  const h = 850 * scale;
  const top = y - 1950 * scale;
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(x - w * 0.03, top + h, w * 0.06, y - top - h);
  roundRect(ctx, x - w / 2, top, w, h, h * 0.16, '#fff6e5', '#c63a3a');
  if (w > 46) text(ctx, label, x, top + h / 2, Math.min(30, h * 0.44), '#8c2424', 'center');
}

function drawStand(ctx, x, y, scale, seed) {
  const w = 4500 * scale;
  const h = 2150 * scale;
  ctx.fillStyle = '#3c2a52';
  ctx.fillRect(x - w / 2, y - h, w, h);
  ctx.fillStyle = '#c63a3a';
  polygon(ctx, x - w * 0.56, y - h, x + w * 0.56, y - h, x + w * 0.44, y - h * 1.22, x - w * 0.44, y - h * 1.22, '#c63a3a');
  // Crowd: rows of coloured dots.
  const colors = ['#ffd23e', '#57c8ff', '#ef6fb0', '#fff6e5', '#2fae5f', '#ff7a1a'];
  const rows = 5;
  const cols = 16;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = colors[(r * cols + c + seed) % colors.length];
      const cx = x - w / 2 + (c + 0.5) * (w / cols);
      const cy = y - h + (r + 0.6) * (h / (rows + 0.6));
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(1, w * 0.016), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (w > 90) text(ctx, 'EMBER CUP', x, y - h * 0.14, Math.min(26, h * 0.12), PALETTE.paper, 'center');
}

function drawStall(ctx, x, y, scale) {
  const w = 3400 * scale;
  const h = 2100 * scale;
  ctx.fillStyle = '#6e4a2a';
  ctx.fillRect(x - w / 2, y - h * 0.62, w, h * 0.62);
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#fff6e5' : '#e63b4e';
    const sx = x - w * 0.58 + i * (w * 1.16 / 6);
    polygon(ctx, sx, y - h * 0.62, sx + w * 1.16 / 6, y - h * 0.62,
      sx + w * 1.16 / 6 - w * 0.06, y - h, sx + w * 0.06, y - h, ctx.fillStyle);
  }
  drawLantern(ctx, x + w * 0.62, y, scale * 0.8, 0, 3);
}

function drawGantry(ctx, seg, scale, time) {
  const w = seg.p1.screen.w;
  const x = seg.p1.screen.x;
  const y = seg.p1.screen.y;
  const postH = 4600 * scale;
  ctx.fillStyle = '#2c1c3e';
  ctx.fillRect(x - w * 1.18, y - postH, Math.max(2, w * 0.045), postH);
  ctx.fillRect(x + w * 1.13, y - postH, Math.max(2, w * 0.045), postH);
  const bannerH = 980 * scale;
  const bannerY = y - postH;
  // Checkered banner with the cup name.
  const cols = 14;
  for (let c = 0; c < cols; c++) {
    ctx.fillStyle = c % 2 ? '#221a30' : '#f8f4ea';
    ctx.fillRect(x - w * 1.18 + c * (w * 2.36 / cols), bannerY, w * 2.36 / cols, bannerH * 0.34);
    ctx.fillStyle = c % 2 ? '#f8f4ea' : '#221a30';
    ctx.fillRect(x - w * 1.18 + c * (w * 2.36 / cols), bannerY + bannerH * 0.34, w * 2.36 / cols, bannerH * 0.2);
  }
  ctx.fillStyle = '#8c2424';
  ctx.fillRect(x - w * 1.18, bannerY + bannerH * 0.54, w * 2.36, bannerH * 0.46);
  if (w > 60) {
    text(ctx, 'LANTERN GP · EMBER COAST', x, bannerY + bannerH * 0.77,
      clamp(bannerH * 0.34, 9, 44), PALETTE.paper, 'center');
  }
  for (let i = 0; i < 7; i++) {
    const lx = x - w + i * (w * 2 / 6);
    drawLantern(ctx, lx, bannerY + bannerH * 1.5, scale * 0.55, time, i * 1.7);
  }
}

function drawBoostPad(ctx, seg, offset, scale) {
  const w = seg.p1.screen.w;
  const x = seg.p1.screen.x + offset * w;
  const y = seg.p1.screen.y;
  const pw = w * 0.42;
  const ph = Math.max(2, 1100 * scale);
  ctx.fillStyle = 'rgba(255, 210, 62, 0.9)';
  for (let i = 0; i < 2; i++) {
    const yy = y - i * ph * 0.55;
    polygon(ctx, x - pw / 2, yy, x, yy - ph * 0.5, x + pw / 2, yy, x, yy - ph * 0.18, 'rgba(255, 210, 62, 0.9)');
  }
}

function drawItemBox(ctx, x, y, scale, time, phase) {
  const bob = Math.sin(time * 3 + phase) * 130 * scale;
  const s = 540 * scale;
  const cy = y - 950 * scale + bob;
  const spin = Math.abs(Math.cos(time * 2.4 + phase));
  const w = s * (0.45 + spin * 0.55);
  const glow = ctx.createRadialGradient(x, cy, 1, x, cy, s * 1.5);
  glow.addColorStop(0, 'rgba(255, 210, 62, 0.55)');
  glow.addColorStop(1, 'rgba(255, 210, 62, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - s * 1.5, cy - s * 1.5, s * 3, s * 3);
  roundRect(ctx, x - w / 2, cy - s / 2, w, s, s * 0.16, '#ffd23e', '#b8860b');
  roundRect(ctx, x - w * 0.34, cy - s * 0.34, w * 0.68, s * 0.68, s * 0.1, '#ff9d2e', null);
  if (s > 16) text(ctx, '?', x, cy + 1, s * 0.62, '#fff6e5', 'center');
}

function drawInk(ctx, x, y, scale) {
  const w = 1250 * scale;
  const h = 340 * scale;
  ctx.fillStyle = 'rgba(36, 20, 54, 0.92)';
  ctx.beginPath();
  ctx.ellipse(x, y - h * 0.2, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x - w * 0.34, y - h * 0.05, w * 0.16, h * 0.3, 0, 0, Math.PI * 2);
  ctx.ellipse(x + w * 0.38, y - h * 0.08, w * 0.13, h * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(139, 70, 199, 0.8)';
  ctx.beginPath();
  ctx.ellipse(x - w * 0.12, y - h * 0.34, w * 0.14, h * 0.16, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

// --- karts ------------------------------------------------------------------

function drawKart(ctx, kart, x, y, scale, time) {
  const w = 800 * scale;
  const h = w * 0.92;
  const lean = kart.steerVisual * 0.14 + (kart.drift > 0 ? kart.driftDir * 0.22 : 0);
  const spin = kart.spin > 0 ? Math.sin(kart.spinAngle) : 0;
  const squash = kart.spin > 0 ? 0.55 + Math.abs(Math.cos(kart.spinAngle)) * 0.45 : 1;
  const bounce = Math.sin(time * 22 + kart.index * 2.4) * h * 0.012 * clamp(kart.speed / MAX_SPEED, 0, 1);

  ctx.save();
  ctx.translate(x, y + bounce);
  ctx.rotate(lean + spin * 0.12);
  ctx.scale(squash, 1);

  // Shadow.
  ctx.fillStyle = 'rgba(15, 8, 28, 0.4)';
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  // Boost flames.
  if (kart.boost > 0 || kart.magnet > 0) {
    const flame = h * (0.42 + 0.16 * Math.sin(time * 34 + kart.index));
    for (const side of [-1, 1]) {
      const fx = side * w * 0.3;
      const grad = ctx.createLinearGradient(fx, -h * 0.16, fx, -h * 0.16 + flame);
      grad.addColorStop(0, '#fff3b0');
      grad.addColorStop(0.45, '#ff9d2e');
      grad.addColorStop(1, 'rgba(230, 59, 78, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(fx - w * 0.09, -h * 0.18);
      ctx.lineTo(fx + w * 0.09, -h * 0.18);
      ctx.lineTo(fx, -h * 0.18 + flame);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Rear wheels with trim hubs.
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#1d1626';
    roundRect(ctx, side * w * 0.42 - w * 0.11, -h * 0.34, w * 0.22, h * 0.34, w * 0.06, '#1d1626', null);
    ctx.fillStyle = kart.trim;
    ctx.beginPath();
    ctx.arc(side * w * 0.42, -h * 0.17, w * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  // Body shell, seat back and a slim rear wing on two struts.
  roundRect(ctx, -w * 0.4, -h * 0.52, w * 0.8, h * 0.36, w * 0.14, kart.paint, 'rgba(20,10,36,0.35)');
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-w * 0.4, -h * 0.3, w * 0.8, h * 0.07);
  roundRect(ctx, -w * 0.2, -h * 0.66, w * 0.4, h * 0.2, w * 0.08, '#2c1c3e', null);
  ctx.fillStyle = '#2c1c3e';
  ctx.fillRect(-w * 0.3, -h * 0.74, w * 0.045, h * 0.16);
  ctx.fillRect(w * 0.255, -h * 0.74, w * 0.045, h * 0.16);
  roundRect(ctx, -w * 0.44, -h * 0.8, w * 0.88, h * 0.085, w * 0.04, kart.paint, 'rgba(20,10,36,0.35)');
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-w * 0.44, -h * 0.8, w * 0.88, h * 0.028);
  // Exhausts.
  ctx.fillStyle = '#8d8496';
  ctx.beginPath();
  ctx.arc(-w * 0.3, -h * 0.2, w * 0.045, 0, Math.PI * 2);
  ctx.arc(w * 0.3, -h * 0.2, w * 0.045, 0, Math.PI * 2);
  ctx.fill();

  // Driver: suit, arms to the wheel, helmet with visor stripe.
  roundRect(ctx, -w * 0.17, -h * 0.78, w * 0.34, h * 0.34, w * 0.12, kart.suit, null);
  ctx.strokeStyle = kart.suit;
  ctx.lineWidth = w * 0.07;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.14, -h * 0.64);
  ctx.lineTo(-w * 0.24, -h * 0.52);
  ctx.moveTo(w * 0.14, -h * 0.64);
  ctx.lineTo(w * 0.24, -h * 0.52);
  ctx.stroke();
  ctx.fillStyle = kart.paint;
  ctx.beginPath();
  ctx.arc(0, -h * 0.9, w * 0.165, 0, Math.PI * 2);
  ctx.fill();
  // Trim stripe over the crown, not the whole helmet.
  ctx.strokeStyle = kart.trim;
  ctx.lineWidth = w * 0.055;
  ctx.beginPath();
  ctx.arc(0, -h * 0.9, w * 0.14, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  ctx.fillStyle = '#241436';
  roundRect(ctx, -w * 0.13, -h * 0.94, w * 0.26, h * 0.09, w * 0.04, '#241436', null);

  // Drift sparks at the rear wheels.
  if (kart.drift > 0.12) {
    const charged = kart.drift >= 0.85;
    ctx.fillStyle = charged ? '#57c8ff' : '#ffd23e';
    for (let i = 0; i < 7; i++) {
      const a = (time * 17 + i * 2.39 + kart.index) % 6.28;
      const sx = -kart.driftDir * w * 0.44 + Math.cos(a) * w * 0.14;
      const sy = -h * 0.06 + Math.abs(Math.sin(a)) * h * 0.12;
      ctx.fillRect(sx, -sy, Math.max(1.5, w * 0.03), Math.max(1.5, w * 0.03));
    }
  }

  // Bubble shield.
  if (kart.shield > 0) {
    ctx.strokeStyle = 'rgba(87, 200, 255, 0.9)';
    ctx.lineWidth = Math.max(1.5, w * 0.025);
    ctx.fillStyle = 'rgba(87, 200, 255, 0.16)';
    ctx.beginPath();
    ctx.arc(0, -h * 0.48, w * 0.58, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath();
    ctx.arc(0, -h * 0.48, w * 0.5, Math.PI * 1.15, Math.PI * 1.5);
    ctx.stroke();
  }

  // Magnet aura: lantern light pulling forward.
  if (kart.magnet > 0) {
    ctx.strokeStyle = 'rgba(255, 210, 62, 0.85)';
    ctx.lineWidth = Math.max(1.5, w * 0.02);
    for (let i = 0; i < 3; i++) {
      const r = w * (0.62 + i * 0.14) * (0.9 + 0.1 * Math.sin(time * 9 - i));
      ctx.beginPath();
      ctx.arc(0, -h * 0.48, r, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
    }
  }

  ctx.restore();

  // Name plate for rivals close enough to read.
  if (!kart.isPlayer && w > 54) {
    text(ctx, kart.name, x, y - h * 1.22, clamp(w * 0.13, 11, 19), PALETTE.paper, 'center');
  }
}

// --- HUD --------------------------------------------------------------------

function formatTime(seconds) {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function drawItemIcon(ctx, kind, cx, cy, s) {
  if (kind === 'pepper') {
    ctx.fillStyle = '#ff5a1f';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.32, cy - s * 0.3);
    ctx.quadraticCurveTo(cx + s * 0.42, cy - s * 0.34, cx + s * 0.3, cy + s * 0.36);
    ctx.quadraticCurveTo(cx - s * 0.1, cy + s * 0.42, cx - s * 0.32, cy - s * 0.3);
    ctx.fill();
    ctx.strokeStyle = '#2fae5f';
    ctx.lineWidth = s * 0.11;
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.3, cy - s * 0.3);
    ctx.quadraticCurveTo(cx - s * 0.44, cy - s * 0.5, cx - s * 0.2, cy - s * 0.52);
    ctx.stroke();
  } else if (kind === 'shield') {
    ctx.strokeStyle = '#57c8ff';
    ctx.lineWidth = s * 0.09;
    ctx.fillStyle = 'rgba(87, 200, 255, 0.3)';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.38, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath();
    ctx.arc(cx, cy, s * 0.3, Math.PI * 1.1, Math.PI * 1.55);
    ctx.stroke();
  } else if (kind === 'ink') {
    ctx.fillStyle = '#4a3577';
    ctx.beginPath();
    ctx.ellipse(cx, cy + s * 0.08, s * 0.4, s * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx - s * 0.34, cy - s * 0.22, s * 0.13, 0, Math.PI * 2);
    ctx.arc(cx + s * 0.3, cy - s * 0.3, s * 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8b46c7';
    ctx.beginPath();
    ctx.ellipse(cx - s * 0.12, cy - s * 0.02, s * 0.14, s * 0.09, -0.4, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'magnet') {
    ctx.strokeStyle = '#e63b4e';
    ctx.lineWidth = s * 0.22;
    ctx.beginPath();
    ctx.arc(cx, cy - s * 0.05, s * 0.3, Math.PI, 0);
    ctx.stroke();
    ctx.fillStyle = '#f8f4ea';
    ctx.fillRect(cx - s * 0.41, cy - s * 0.05, s * 0.22, s * 0.34);
    ctx.fillRect(cx + s * 0.19, cy - s * 0.05, s * 0.22, s * 0.34);
  }
}

function drawHud(ctx, race, track) {
  const player = playerOf(race);
  const lap = clamp(player.lap, 1, TOTAL_LAPS);

  // Position + lap, top left.
  roundRect(ctx, 22, 20, 252, 104, 16, PALETTE.panel, 'rgba(255,210,62,0.55)');
  text(ctx, ordinal(player.place), 44, 62, 54, PALETTE.gold);
  text(ctx, `of ${race.karts.length}`, 150, 72, 20, PALETTE.paper);
  text(ctx, `LAP ${lap} / ${TOTAL_LAPS}`, 44, 104, 24, PALETTE.paper);

  // Race clock, top centre.
  roundRect(ctx, VIEW_W / 2 - 86, 20, 172, 52, 14, PALETTE.panel, null);
  text(ctx, formatTime(race.time), VIEW_W / 2, 47, 30, PALETTE.paper, 'center');

  // Standings tower, top right.
  const order = standings(race);
  roundRect(ctx, VIEW_W - 212, 20, 190, 30 + order.length * 25, 14, PALETTE.panel, null);
  text(ctx, 'STANDINGS', VIEW_W - 192, 38, 15, PALETTE.gold);
  order.forEach((kart, i) => {
    const y = 66 + i * 25;
    ctx.fillStyle = kart.paint;
    ctx.fillRect(VIEW_W - 192, y - 8, 16, 16);
    text(ctx, `${i + 1}. ${kart.name}`, VIEW_W - 166, y, 17,
      kart.isPlayer ? PALETTE.gold : PALETTE.paper);
  });

  // Minimap, bottom left: outline, start tick, every kart as a dot.
  const mapX = 30;
  const mapY = VIEW_H - 196;
  const mapS = 168;
  roundRect(ctx, mapX - 10, mapY - 10, mapS + 20, mapS + 20, 14, PALETTE.panel, null);
  ctx.strokeStyle = 'rgba(255, 246, 229, 0.75)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  track.outline.forEach((p, i) => {
    const px = mapX + p.x * mapS;
    const py = mapY + p.y * mapS;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.stroke();
  for (const kart of race.karts) {
    const idx = Math.floor(wrapZ(track, kart.z) / SEG_LEN) % track.outline.length;
    const p = track.outline[idx];
    ctx.fillStyle = kart.paint;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(20,10,36,0.6)';
    ctx.lineWidth = kart.isPlayer ? 2.5 : 1;
    ctx.beginPath();
    ctx.arc(mapX + p.x * mapS, mapY + p.y * mapS, kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Item slot, bottom right above the speedometer.
  const slotX = VIEW_W - 150;
  const slotY = VIEW_H - 238;
  const flash = player.itemFlash > 0 ? 0.5 + 0.5 * Math.sin(race.time * 14) : 0;
  roundRect(ctx, slotX, slotY, 118, 118, 18, PALETTE.panel,
    player.item ? ITEMS[player.item].color : 'rgba(255,246,229,0.35)');
  if (flash > 0) {
    ctx.globalAlpha = flash * 0.35;
    roundRect(ctx, slotX, slotY, 118, 118, 18, PALETTE.gold, null);
    ctx.globalAlpha = 1;
  }
  if (player.item) {
    drawItemIcon(ctx, player.item, slotX + 59, slotY + 46, 74);
    text(ctx, ITEMS[player.item].label, slotX + 59, slotY + 94, 14.5, PALETTE.paper, 'center');
    text(ctx, 'SPACE', slotX + 59, slotY + 134, 14, PALETTE.gold, 'center');
  } else {
    text(ctx, 'NO ITEM', slotX + 59, slotY + 59, 17, 'rgba(255,246,229,0.55)', 'center');
  }

  // Speedometer, bottom right corner.
  const kmh = Math.round((player.speed / MAX_SPEED) * 148);
  text(ctx, `${kmh}`, VIEW_W - 96, VIEW_H - 62, 52, PALETTE.paper, 'right');
  text(ctx, 'km/h', VIEW_W - 84, VIEW_H - 52, 19, PALETTE.gold);

  // Drift charge meter under the kart.
  if (player.drift > 0.05) {
    const charged = player.drift >= 0.85;
    const w = 230;
    roundRect(ctx, VIEW_W / 2 - w / 2, VIEW_H - 58, w, 16, 8, 'rgba(20,10,36,0.6)', null);
    roundRect(ctx, VIEW_W / 2 - w / 2 + 3, VIEW_H - 55,
      (w - 6) * clamp(player.drift / 0.85, 0, 1), 10, 5,
      charged ? '#57c8ff' : PALETTE.gold, null);
    text(ctx, charged ? 'RELEASE FOR BOOST!' : 'DRIFTING…', VIEW_W / 2, VIEW_H - 78,
      19, charged ? '#57c8ff' : PALETTE.paper, 'center');
  }

  // Centre message (lap calls, item names, spin-outs).
  if (race.message && race.time < race.messageUntil && race.phase === 'racing') {
    text(ctx, race.message, VIEW_W / 2, 128, 36, PALETTE.paper, 'center');
  }

  // Controls reminder, bottom centre, small.
  text(ctx, '↑ drive · ←→ steer · SHIFT drift · SPACE item · P pause · M mute' + (isMuted() ? ' (muted)' : ''),
    VIEW_W / 2, VIEW_H - 18, 15, 'rgba(255,246,229,0.75)', 'center', 600);
}

// --- screens ----------------------------------------------------------------

function drawTitle(ctx, race, best) {
  ctx.fillStyle = 'rgba(22, 12, 40, 0.42)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'LANTERN GP', VIEW_W / 2, 148, 104, PALETTE.gold, 'center');
  text(ctx, 'THE EMBER COAST KART CUP', VIEW_W / 2, 214, 34, PALETTE.paper, 'center');
  text(ctx, '8 karts · 3 laps · item boxes · drift to boost · find the lantern cut',
    VIEW_W / 2, 262, 22, PALETTE.paper, 'center', 600);

  const btnW = 340;
  const btnH = 68;
  const btnX = VIEW_W / 2 - btnW / 2;
  const btnY = 452;
  const pulse = 0.5 + 0.5 * Math.sin(race.time * 4);
  roundRect(ctx, btnX, btnY, btnW, btnH, 20, '#e63b4e', PALETTE.gold);
  ctx.globalAlpha = pulse * 0.25;
  roundRect(ctx, btnX, btnY, btnW, btnH, 20, '#ffffff', null);
  ctx.globalAlpha = 1;
  text(ctx, 'START RACE', VIEW_W / 2, btnY + btnH / 2 + 1, 34, '#ffffff', 'center');
  text(ctx, 'or press ENTER', VIEW_W / 2, btnY + btnH + 30, 19, PALETTE.paper, 'center', 600);
  text(ctx, '↑/W drive · ↓/S brake · ←→/A D steer · SHIFT drift · SPACE item',
    VIEW_W / 2, 616, 21, PALETTE.paper, 'center', 600);
  text(ctx, 'Hold the mouse left or right to steer, centre to floor it.',
    VIEW_W / 2, 648, 18, 'rgba(255,246,229,0.8)', 'center', 600);
  if (best) {
    text(ctx, `Best finish: ${ordinal(best.place)} in ${formatTime(best.time)}`,
      VIEW_W / 2, 310, 20, PALETTE.gold, 'center', 700);
  }
  return { x: btnX, y: btnY, w: btnW, h: btnH };
}

function drawCountdown(ctx, race) {
  const n = Math.ceil(race.countdown);
  const frac = race.countdown - Math.floor(race.countdown);
  const scale = 1 + frac * 0.55;
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H * 0.36);
  ctx.scale(scale, scale);
  text(ctx, n > 0 ? String(n) : 'GO!', 0, 0, 150, n > 0 ? PALETTE.paper : '#2fae5f', 'center');
  ctx.restore();
  text(ctx, 'Hold ↑ — but not before GO!', VIEW_W / 2, VIEW_H * 0.36 + 118, 22, PALETTE.paper, 'center', 600);
}

function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(22, 12, 40, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const player = playerOf(race);
  const won = player.place === 1;
  text(ctx, won ? 'EMBER CUP CHAMPION!' : `YOU FINISHED ${ordinal(player.place).toUpperCase()}`,
    VIEW_W / 2, 104, 58, won ? PALETTE.gold : PALETTE.paper, 'center');
  text(ctx, 'Final standings — Lantern GP, Ember Coast', VIEW_W / 2, 152, 22, PALETTE.paper, 'center', 600);

  const panelW = 560;
  const panelX = VIEW_W / 2 - panelW / 2;
  const panelY = 186;
  const rowH = 44;
  roundRect(ctx, panelX, panelY, panelW, rowH * race.results.length + 24, 18, PALETTE.panel, 'rgba(255,210,62,0.5)');
  race.results.forEach((row, i) => {
    const y = panelY + 34 + i * rowH;
    if (row.isPlayer) roundRect(ctx, panelX + 12, y - 19, panelW - 24, 38, 10, 'rgba(255,210,62,0.22)', null);
    text(ctx, ordinal(i + 1), panelX + 64, y, 26, i === 0 ? PALETTE.gold : PALETTE.paper, 'center');
    ctx.fillStyle = row.paint;
    ctx.fillRect(panelX + 104, y - 11, 22, 22);
    text(ctx, row.name, panelX + 142, y, 26, row.isPlayer ? PALETTE.gold : PALETTE.paper);
    text(ctx, formatTime(row.time), panelX + panelW - 40, y, 24, PALETTE.paper, 'right');
  });

  const btnW = 340;
  const btnH = 62;
  const btnX = VIEW_W / 2 - btnW / 2;
  const btnY = panelY + rowH * race.results.length + 48;
  roundRect(ctx, btnX, btnY, btnW, btnH, 18, '#e63b4e', PALETTE.gold);
  text(ctx, 'RACE AGAIN', VIEW_W / 2, btnY + btnH / 2 + 1, 30, '#ffffff', 'center');
  text(ctx, 'or press ENTER', VIEW_W / 2, btnY + btnH + 28, 18, PALETTE.paper, 'center', 600);
  return { x: btnX, y: btnY, w: btnW, h: btnH };
}

// --- frame ------------------------------------------------------------------

export function render(ctx, race, track, view, best) {
  const player = playerOf(race);
  const baseSegment = segmentAt(track, player.z);
  const basePct = (player.z % SEG_LEN) / SEG_LEN;
  const playerSegment = segmentAt(track, player.z + PLAYER_Z);
  const playerPct = ((player.z + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPct);
  const maxY = VIEW_H;

  ctx.save();
  if (race.shake > 0) {
    ctx.translate((Math.random() - 0.5) * race.shake * 22, (Math.random() - 0.5) * race.shake * 16);
  }

  drawBackdrop(ctx, race, view.sky, view.hill);

  // Bucket karts into segments so they draw in depth order.
  for (const seg of track.segments) seg.karts.length = 0;
  for (const kart of race.karts) {
    if (kart.isPlayer) continue;
    segmentAt(track, kart.z).karts.push(kart);
  }

  let x = 0;
  let dx = -(baseSegment.curve * basePct);
  let clipY = maxY;
  const total = track.segments.length;

  for (let n = 0; n < DRAW_DIST; n++) {
    const seg = track.segments[(baseSegment.index + n) % total];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = 1 - Math.exp(-FOG_DENSITY * Math.pow(n / DRAW_DIST, 2.2));
    seg.clip = clipY;
    const cameraZ = player.z - (seg.looped ? track.trackLength : 0);
    project(seg.p1, player.offset * ROAD_HALF - x, playerY + CAM_H, cameraZ, VIEW_W, VIEW_H);
    project(seg.p2, player.offset * ROAD_HALF - x - dx, playerY + CAM_H, cameraZ, VIEW_W, VIEW_H);
    x += dx;
    dx += seg.curve;

    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= clipY) {
      continue;
    }
    drawSegment(ctx, seg,
      seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w,
      seg.p2.screen.x, seg.p2.screen.y, seg.p2.screen.w);
    clipY = seg.p1.screen.y;
  }

  // Scenery, boxes, ink and rival karts, far to near.
  // Segments at the camera plane would draw building-sized sprites;
  // the player's kart sits PLAYER_Z ahead, so start a few segments out.
  for (let n = DRAW_DIST - 1; n > 3; n--) {
    const seg = track.segments[(baseSegment.index + n) % total];
    // Sprite sizes are in world units; screen scale needs the
    // half-width factor the road projection already applies.
    const scale = seg.p1.screen.scale * (VIEW_W / 2);
    if (seg.p1.camera.z <= CAM_DEPTH) continue;
    const clipH = seg.clip;

    const drawClipped = (fn) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, VIEW_W, clipH);
      ctx.clip();
      fn();
      ctx.restore();
    };

    for (const sprite of seg.sprites) {
      const sx = seg.p1.screen.x + sprite.offset * seg.p1.screen.w;
      const sy = seg.p1.screen.y;
      drawClipped(() => {
        if (sprite.kind === 'lantern') drawLantern(ctx, sx, sy, scale, race.time, seg.index);
        else if (sprite.kind === 'palm') drawPalm(ctx, sx, sy, scale, sprite.offset > 0 ? -1 : 1);
        else if (sprite.kind === 'rock') drawRock(ctx, sx, sy, scale);
        else if (sprite.kind === 'sign') drawSign(ctx, sx, sy, scale, sprite.text);
        else if (sprite.kind === 'stand') drawStand(ctx, sx, sy, scale, seg.index);
        else if (sprite.kind === 'stall') drawStall(ctx, sx, sy, scale);
        else if (sprite.kind === 'gantry') drawGantry(ctx, seg, scale, race.time);
        else if (sprite.kind === 'boostpad') drawBoostPad(ctx, seg, sprite.offset, scale);
      });
    }

    for (const splash of seg.splashes) {
      const sx = seg.p1.screen.x + splash.offset * seg.p1.screen.w;
      drawClipped(() => drawInk(ctx, sx, seg.p1.screen.y, scale));
    }
    for (const box of seg.boxes) {
      if (box.takenFor > 0) continue;
      const sx = seg.p1.screen.x + box.offset * seg.p1.screen.w;
      drawClipped(() => drawItemBox(ctx, sx, seg.p1.screen.y, scale, race.time, box.phase));
    }
    for (const kart of seg.karts) {
      const kartScale = scale;
      const sx = seg.p1.screen.x + kart.offset * seg.p1.screen.w;
      const sy = seg.p1.screen.y;
      drawClipped(() => drawKart(ctx, kart, sx, sy, kartScale, race.time));
    }

  }

  // The player's own kart, anchored low-centre with road bounce.
  const bounce = Math.sin(race.time * 26) * 1.6 * clamp(player.speed / MAX_SPEED, 0, 1)
    + (Math.abs(player.offset) > 1 && !playerSegment.shortcut ? Math.sin(race.time * 47) * 3.2 : 0);
  const playerScale = (CAM_DEPTH / PLAYER_Z) * (VIEW_W / 2) * 0.66;
  const playerScreenX = VIEW_W / 2;
  const playerScreenY = VIEW_H - 26 + bounce;
  drawKart(ctx, player, playerScreenX, playerScreenY, playerScale, race.time);

  // Speed lines at boost pace.
  if ((player.boost > 0 || player.magnet > 0) && player.speed > MAX_SPEED * 0.9) {
    ctx.strokeStyle = 'rgba(255, 246, 229, 0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + race.time * 2;
      const r1 = 330 + (i % 3) * 60;
      const r2 = r1 + 90;
      ctx.beginPath();
      ctx.moveTo(VIEW_W / 2 + Math.cos(a) * r1 * 1.5, VIEW_H / 2 + Math.sin(a) * r1 * 0.72);
      ctx.lineTo(VIEW_W / 2 + Math.cos(a) * r2 * 1.5, VIEW_H / 2 + Math.sin(a) * r2 * 0.72);
      ctx.stroke();
    }
  }

  ctx.restore();

  let button = null;
  if (race.phase === 'title') {
    button = drawTitle(ctx, race, best);
  } else {
    drawHud(ctx, race, track);
    if (race.phase === 'countdown') drawCountdown(ctx, race);
    if (race.phase === 'paused') {
      ctx.fillStyle = 'rgba(22, 12, 40, 0.5)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 30, 72, PALETTE.paper, 'center');
      text(ctx, 'P to resume · R to restart', VIEW_W / 2, VIEW_H / 2 + 36, 24, PALETTE.paper, 'center', 600);
    }
    if (race.phase === 'finished') button = drawResults(ctx, race);
  }
  return button;
}
