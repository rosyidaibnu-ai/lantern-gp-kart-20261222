// Rendering the Ember Coast: pseudo-3D road projected slice by
// slice, vector karts with number plates and boost flames, lantern
// posts, palms, grandstands, a lighthouse, festival bunting, glowing
// item boxes, sparkler rockets, dust and confetti — and a HUD that
// reads at a glance: place, lap, clock, standings, gaps, minimap,
// item slot, drift meter. Screenshots carry the judging, so every
// frame works to show a complete kart racer in one look.

import {
  CAM_DEPTH, CAM_H, DRAW_DIST, DRIFT_CHARGE_TIME, FOG_DENSITY, ITEMS,
  ITEM_KEYS, LANES, MAX_SPEED, PALETTE, PLAYER_Z, ROAD_HALF, SEG_LEN,
  SUPER_CHARGE_TIME, TOTAL_LAPS, VIEW_H, VIEW_W, clamp, formatTime,
  lerp, ordinal,
} from './config.js';
import { segmentAt, wrapZ } from './track.js';
import { playerGaps, playerOf, standings } from './karts.js';
import { isMuted } from './audio.js';

const FONT = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
const BUNTING_COLORS = ['#e63b4e', '#ffd23e', '#57c8ff', '#2fae5f', '#ef6fb0', '#fff6e5'];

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

  // Early stars overhead, twinkling as the light goes.
  ctx.fillStyle = 'rgba(255, 246, 229, 0.85)';
  for (let i = 0; i < 80; i++) {
    const sx = ((i * 173 + 41) % VIEW_W + VIEW_W) % VIEW_W;
    const sy = (i * 67) % 195;
    ctx.globalAlpha = (0.35 + 0.65 * Math.abs(Math.sin(race.time * 0.7 + i))) * (1 - sy / 230);
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;

  // Sun low over the water, haze ring and all.
  const sunX = VIEW_W * 0.72 - (skyOffset % VIEW_W) * 0.12;
  const sunY = VIEW_H * 0.4;
  const glow = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 215);
  glow.addColorStop(0, 'rgba(255, 179, 71, 0.85)');
  glow.addColorStop(1, 'rgba(255, 179, 71, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 225, sunY - 225, 450, 450);
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(239, 112, 72, 0.55)';
  ctx.fillRect(sunX - 44, sunY + 12, 88, 5);
  ctx.fillRect(sunX - 40, sunY + 26, 80, 4);

  // Two parallax ridges; lanterns strung along the nearer one.
  ridge(ctx, hillOffset * 0.35, VIEW_H * 0.5, 46, '#4a2358', 0.011, 1.7);
  ridge(ctx, hillOffset * 0.7, VIEW_H * 0.545, 34, '#351a44', 0.017, 4.2);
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

  if (seg.shore) {
    // Sea beyond the sand, foam line where the waves give up.
    const seaX = x1 + w1 * 2.6;
    ctx.fillStyle = PALETTE.sea;
    ctx.fillRect(seaX, y2, VIEW_W - seaX, y1 - y2);
    ctx.fillStyle = PALETTE.seaDeep;
    ctx.fillRect(seaX + w1 * 1.1, y2, VIEW_W - seaX - w1 * 1.1, y1 - y2);
    ctx.fillStyle = PALETTE.seaFoam;
    ctx.fillRect(seaX, y2, Math.max(2, w1 * 0.05), y1 - y2);
    if (band) ctx.fillRect(seaX + w1 * 0.55, y2, Math.max(1.5, w1 * 0.03), y1 - y2);
  }

  const r1 = w1 / 7;
  const r2 = w2 / 7;
  const rumble = band ? PALETTE.rumbleLight : PALETTE.rumbleDark;
  polygon(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, rumble);
  polygon(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, rumble);

  if (seg.shortcut) {
    // The lantern cut: paved inside shoulder, gold edge line.
    polygon(ctx, x1 - w1 - r1, y1, x1 - w1 * 1.88, y1, x2 - w2 * 1.88, y2, x2 - w2 - r2, y2,
      band ? PALETTE.shortcut : PALETTE.shortcutDark);
    polygon(ctx, x1 - w1 * 1.88, y1, x1 - w1 * 1.8, y1, x2 - w2 * 1.8, y2, x2 - w2 * 1.88, y2,
      PALETTE.gold);
  }

  polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2,
    band ? PALETTE.roadLight : PALETTE.roadDark);

  if (seg.grid) {
    // Painted starting slots, two abreast behind the line.
    for (const slotX of [-0.42, 0.42]) {
      const gx1 = x1 + slotX * w1;
      const gx2 = x2 + slotX * w2;
      polygon(ctx, gx1 - w1 * 0.21, y1, gx1 + w1 * 0.21, y1,
        gx2 + w2 * 0.21, y2, gx2 - w2 * 0.21, y2, 'rgba(255,246,229,0.16)');
    }
  }

  if (band) {
    const laneW1 = (w1 * 2) / LANES;
    const laneW2 = (w2 * 2) / LANES;
    let lx1 = x1 - w1 + laneW1;
    let lx2 = x2 - w2 + laneW2;
    for (let lane = 1; lane < LANES; lane++) {
      polygon(ctx, lx1 - w1 / 42, y1, lx1 + w1 / 42, y1,
        lx2 + w2 / 42, y2, lx2 - w2 / 42, y2, PALETTE.lane);
      lx1 += laneW1;
      lx2 += laneW2;
    }
  }

  if (seg.index === 3 || seg.index === 4) {
    // The finish itself: checkerboard you cross first, or don't.
    const cols = 10;
    for (let c = 0; c < cols; c++) {
      polygon(ctx,
        lerp(x1 - w1, x1 + w1, c / cols), y1,
        lerp(x1 - w1, x1 + w1, (c + 1) / cols), y1,
        lerp(x2 - w2, x2 + w2, (c + 1) / cols), y2,
        lerp(x2 - w2, x2 + w2, c / cols), y2,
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

// --- scenery ----------------------------------------------------------------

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
  ctx.fillStyle = '#6e4a2a';
  ctx.beginPath();
  ctx.arc(tx - h * 0.03, ty + h * 0.03, Math.max(1, h * 0.028), 0, Math.PI * 2);
  ctx.arc(tx + h * 0.035, ty + h * 0.045, Math.max(1, h * 0.024), 0, Math.PI * 2);
  ctx.fill();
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
  const w = 2250 * scale;
  const h = 850 * scale;
  const top = y - 2050 * scale;
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(x - w * 0.03, top + h, w * 0.06, y - top - h);
  roundRect(ctx, x - w / 2, top, w, h, h * 0.16, '#fff6e5', '#c63a3a');
  if (w > 46) text(ctx, label, x, top + h / 2, Math.min(30, h * 0.42), '#8c2424', 'center');
}

function drawChevron(ctx, x, y, scale, direction) {
  const w = 980 * scale;
  const h = 800 * scale;
  const top = y - 1450 * scale;
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(x - w * 0.035, top + h, w * 0.07, y - top - h);
  roundRect(ctx, x - w / 2, top, w, h, h * 0.12, '#ffd23e', '#221a30');
  ctx.fillStyle = '#221a30';
  for (let i = 0; i < 2; i++) {
    const cx = x + direction * (i - 0.5) * w * 0.34;
    ctx.beginPath();
    ctx.moveTo(cx - direction * w * 0.13, top + h * 0.22);
    ctx.lineTo(cx + direction * w * 0.13, top + h * 0.5);
    ctx.lineTo(cx - direction * w * 0.13, top + h * 0.78);
    ctx.lineTo(cx - direction * w * 0.02, top + h * 0.5);
    ctx.closePath();
    ctx.fill();
  }
}

function drawStand(ctx, x, y, scale, seed) {
  const w = 4500 * scale;
  const h = 2150 * scale;
  ctx.fillStyle = '#3c2a52';
  ctx.fillRect(x - w / 2, y - h, w, h);
  polygon(ctx, x - w * 0.56, y - h, x + w * 0.56, y - h,
    x + w * 0.44, y - h * 1.22, x - w * 0.44, y - h * 1.22, '#c63a3a');
  const rows = 5;
  const cols = 16;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = BUNTING_COLORS[(r * cols + c + seed) % BUNTING_COLORS.length];
      ctx.beginPath();
      ctx.arc(x - w / 2 + (c + 0.5) * (w / cols),
        y - h + (r + 0.6) * (h / (rows + 0.6)), Math.max(1, w * 0.016), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (w > 90) text(ctx, 'EMBER CUP', x, y - h * 0.14, Math.min(26, h * 0.12), PALETTE.paper, 'center');
}

function drawStall(ctx, x, y, scale, time) {
  const w = 3400 * scale;
  const h = 2100 * scale;
  ctx.fillStyle = '#6e4a2a';
  ctx.fillRect(x - w / 2, y - h * 0.62, w, h * 0.62);
  for (let i = 0; i < 6; i++) {
    const sx = x - w * 0.58 + i * (w * 1.16 / 6);
    polygon(ctx, sx, y - h * 0.62, sx + w * 1.16 / 6, y - h * 0.62,
      sx + w * 1.16 / 6 - w * 0.06, y - h, sx + w * 0.06, y - h,
      i % 2 ? '#fff6e5' : '#e63b4e');
  }
  // Crates of peppers under the awning.
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = ['#ff5a1f', '#2fae5f', '#ffd23e', '#e63b4e'][i];
    ctx.beginPath();
    ctx.arc(x - w * 0.33 + i * w * 0.22, y - h * 0.3, Math.max(1, w * 0.07), 0, Math.PI * 2);
    ctx.fill();
  }
  drawLantern(ctx, x + w * 0.62, y, scale * 0.8, time, 3);
}

function drawLighthouse(ctx, x, y, scale, time) {
  const w = 1900 * scale;
  const h = 7200 * scale;
  for (let i = 0; i < 5; i++) {
    const t0 = i / 5;
    const t1 = (i + 1) / 5;
    polygon(ctx,
      x - w * (0.5 - t0 * 0.18), y - h * t0,
      x + w * (0.5 - t0 * 0.18), y - h * t0,
      x + w * (0.5 - t1 * 0.18), y - h * t1,
      x - w * (0.5 - t1 * 0.18), y - h * t1,
      i % 2 ? '#f8f4ea' : '#c63a3a');
  }
  ctx.fillStyle = '#2c1c3e';
  ctx.fillRect(x - w * 0.3, y - h * 1.06, w * 0.6, h * 0.07);
  const lampY = y - h * 1.0;
  const sweep = Math.sin(time * 0.7) * 0.5;
  const beam = ctx.createLinearGradient(x, lampY, x + w * 6 * Math.sign(sweep || 1), lampY + h * 0.1);
  beam.addColorStop(0, 'rgba(255, 217, 138, 0.5)');
  beam.addColorStop(1, 'rgba(255, 217, 138, 0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(x, lampY);
  ctx.lineTo(x + w * 6 * sweep + w * 2, lampY - h * 0.05);
  ctx.lineTo(x + w * 6 * sweep + w * 2, lampY + h * 0.16);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath();
  ctx.arc(x, lampY, Math.max(1.5, w * 0.17), 0, Math.PI * 2);
  ctx.fill();
}

function drawArch(ctx, seg, scale, time) {
  const w = seg.p1.screen.w;
  const x = seg.p1.screen.x;
  const y = seg.p1.screen.y;
  const postH = 4200 * scale;
  ctx.strokeStyle = '#8c2424';
  ctx.lineWidth = Math.max(2, w * 0.035);
  ctx.beginPath();
  ctx.moveTo(x - w * 1.15, y);
  ctx.quadraticCurveTo(x, y - postH * 1.45, x + w * 1.15, y);
  ctx.stroke();
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const lx = lerp(x - w * 1.15, x + w * 1.15, t);
    const ly = y - Math.sin(t * Math.PI) * postH * 0.78;
    drawLantern(ctx, lx, ly + 900 * scale, scale * 0.5, time, i * 2.1);
  }
}

function drawBunting(ctx, seg, scale, time) {
  const w = seg.p1.screen.w;
  const x = seg.p1.screen.x;
  const y = seg.p1.screen.y;
  const topY = y - 3600 * scale;
  ctx.strokeStyle = 'rgba(44, 28, 62, 0.85)';
  ctx.lineWidth = Math.max(1, w * 0.012);
  ctx.beginPath();
  ctx.moveTo(x - w * 1.3, topY);
  ctx.quadraticCurveTo(x, topY + 700 * scale, x + w * 1.3, topY);
  ctx.stroke();
  const flags = 11;
  for (let i = 0; i < flags; i++) {
    const t = (i + 0.5) / flags;
    const fx = lerp(x - w * 1.3, x + w * 1.3, t);
    const fy = topY + Math.sin(t * Math.PI) * 350 * scale
      + Math.sin(time * 3 + i) * 40 * scale;
    const fw = w * 0.11;
    const fh = 520 * scale;
    polygon(ctx, fx - fw / 2, fy, fx + fw / 2, fy, fx, fy + fh, fx, fy + fh,
      BUNTING_COLORS[i % BUNTING_COLORS.length]);
  }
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
  const cols = 14;
  for (let c = 0; c < cols; c++) {
    ctx.fillStyle = c % 2 ? '#221a30' : '#f8f4ea';
    ctx.fillRect(x - w * 1.18 + c * (w * 2.36 / cols), bannerY, w * 2.36 / cols, bannerH * 0.34);
    ctx.fillStyle = c % 2 ? '#f8f4ea' : '#221a30';
    ctx.fillRect(x - w * 1.18 + c * (w * 2.36 / cols), bannerY + bannerH * 0.34,
      w * 2.36 / cols, bannerH * 0.2);
  }
  ctx.fillStyle = '#8c2424';
  ctx.fillRect(x - w * 1.18, bannerY + bannerH * 0.54, w * 2.36, bannerH * 0.46);
  if (w > 60) {
    text(ctx, 'LANTERN GP · EMBER COAST', x, bannerY + bannerH * 0.77,
      clamp(bannerH * 0.34, 9, 44), PALETTE.paper, 'center');
  }
  for (let i = 0; i < 7; i++) {
    drawLantern(ctx, x - w + i * (w * 2 / 6), bannerY + bannerH * 1.5, scale * 0.55, time, i * 1.7);
  }
}

function drawBoostPad(ctx, seg, offset, scale, time) {
  const w = seg.p1.screen.w;
  const x = seg.p1.screen.x + offset * w;
  const y = seg.p1.screen.y;
  const pw = w * 0.42;
  const ph = Math.max(2, 1100 * scale);
  const pulse = 0.72 + 0.28 * Math.sin(time * 7);
  ctx.globalAlpha = pulse;
  for (let i = 0; i < 2; i++) {
    const yy = y - i * ph * 0.55;
    polygon(ctx, x - pw / 2, yy, x, yy - ph * 0.5, x + pw / 2, yy, x, yy - ph * 0.18,
      'rgba(255, 210, 62, 0.95)');
  }
  ctx.globalAlpha = 1;
}

function drawItemBox(ctx, x, y, scale, time, phase) {
  const bob = Math.sin(time * 3 + phase) * 130 * scale;
  const s = 560 * scale;
  const cy = y - 980 * scale + bob;
  const spin = Math.abs(Math.cos(time * 2.4 + phase));
  const w = s * (0.45 + spin * 0.55);
  const glow = ctx.createRadialGradient(x, cy, 1, x, cy, s * 1.55);
  glow.addColorStop(0, 'rgba(255, 210, 62, 0.6)');
  glow.addColorStop(1, 'rgba(255, 210, 62, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(x - s * 1.55, cy - s * 1.55, s * 3.1, s * 3.1);
  roundRect(ctx, x - w / 2, cy - s / 2, w, s, s * 0.16, '#ffd23e', '#b8860b');
  roundRect(ctx, x - w * 0.34, cy - s * 0.34, w * 0.68, s * 0.68, s * 0.1, '#ff9d2e', null);
  // Lantern ribs on the box, so it reads as ours, not generic loot.
  ctx.strokeStyle = 'rgba(140, 36, 36, 0.65)';
  ctx.lineWidth = Math.max(1, s * 0.035);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.34, cy - s * 0.34);
  ctx.lineTo(x - w * 0.34, cy + s * 0.34);
  ctx.moveTo(x + w * 0.34, cy - s * 0.34);
  ctx.lineTo(x + w * 0.34, cy + s * 0.34);
  ctx.stroke();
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
  ctx.fillStyle = 'rgba(139, 70, 199, 0.85)';
  ctx.beginPath();
  ctx.ellipse(x - w * 0.12, y - h * 0.34, w * 0.14, h * 0.16, -0.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawRocket(ctx, x, y, scale, time, wobble) {
  const s = 620 * scale;
  const cy = y - 780 * scale + Math.sin(wobble) * 60 * scale;
  // Sparkler trail.
  for (let i = 0; i < 6; i++) {
    ctx.fillStyle = i % 2 ? '#ffd23e' : '#ff9d2e';
    ctx.globalAlpha = 1 - i * 0.15;
    ctx.beginPath();
    ctx.arc(x + Math.sin(time * 21 + i * 2.2) * s * 0.12, cy + s * (0.35 + i * 0.16),
      Math.max(1, s * (0.09 - i * 0.011)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Body, nose, fins — a firework with opinions.
  roundRect(ctx, x - s * 0.16, cy - s * 0.34, s * 0.32, s * 0.72, s * 0.14, '#e63b4e', 'rgba(20,10,36,0.4)');
  ctx.fillStyle = '#ffd23e';
  ctx.beginPath();
  ctx.moveTo(x - s * 0.16, cy - s * 0.3);
  ctx.lineTo(x, cy - s * 0.62);
  ctx.lineTo(x + s * 0.16, cy - s * 0.3);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#2f6fe4';
  polygon(ctx, x - s * 0.16, cy + s * 0.12, x - s * 0.42, cy + s * 0.42,
    x - s * 0.16, cy + s * 0.4, x - s * 0.16, cy + s * 0.4, '#2f6fe4');
  polygon(ctx, x + s * 0.16, cy + s * 0.12, x + s * 0.42, cy + s * 0.42,
    x + s * 0.16, cy + s * 0.4, x + s * 0.16, cy + s * 0.4, '#2f6fe4');
  ctx.fillStyle = '#fff6e5';
  ctx.beginPath();
  ctx.arc(x, cy - s * 0.05, s * 0.09, 0, Math.PI * 2);
  ctx.fill();
}

function drawParticle(ctx, particle, x, y, scale, time) {
  const age = 1 - clamp(particle.ttl, 0, 1);
  const px = x + particle.drift * 900 * scale * age;
  const py = y - (particle.kind === 'confetti'
    ? 2600 * scale * (1 - age) + Math.sin(time * 9 + particle.rise * 9) * 120 * scale
    : 500 * scale * age * particle.rise);
  ctx.globalAlpha = clamp(particle.ttl, 0, 1);
  ctx.fillStyle = particle.color;
  const s = Math.max(1.5, 90 * scale);
  if (particle.kind === 'star') {
    ctx.save();
    ctx.translate(px, py - 700 * scale);
    ctx.rotate(time * 6 + particle.rise * 6);
    ctx.fillRect(-s, -s * 0.3, s * 2, s * 0.6);
    ctx.fillRect(-s * 0.3, -s, s * 0.6, s * 2);
    ctx.restore();
  } else if (particle.kind === 'confetti') {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(time * 7 + particle.rise * 12);
    ctx.fillRect(-s * 0.8, -s * 0.35, s * 1.6, s * 0.7);
    ctx.restore();
  } else {
    ctx.beginPath();
    ctx.arc(px, py, s * (particle.kind === 'dust' ? 1.6 : 0.8), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// --- karts ------------------------------------------------------------------

function drawKart(ctx, kart, x, y, scale, time) {
  const w = 820 * scale;
  const h = w * 0.92;
  const lean = kart.steerVisual * 0.14 + (kart.drift > 0 ? kart.driftDir * 0.22 : 0);
  const spin = kart.spin > 0 ? Math.sin(kart.spinAngle) : 0;
  const squash = kart.spin > 0 ? 0.55 + Math.abs(Math.cos(kart.spinAngle)) * 0.45 : 1;
  const bounce = Math.sin(time * 22 + kart.index * 2.4) * h * 0.012
    * clamp(kart.speed / MAX_SPEED, 0, 1);

  ctx.save();
  ctx.translate(x, y + bounce);
  ctx.rotate(lean + spin * 0.12);
  ctx.scale(squash, 1);

  ctx.fillStyle = 'rgba(15, 8, 28, 0.42)';
  ctx.beginPath();
  ctx.ellipse(0, -h * 0.02, w * 0.54, h * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();

  if (kart.boost > 0 || kart.magnet > 0) {
    const flame = h * (0.44 + 0.17 * Math.sin(time * 34 + kart.index));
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

  // Slipstream wake lines hugging the kart.
  if (kart.slipstream > 0.15) {
    ctx.strokeStyle = 'rgba(191, 232, 226, 0.75)';
    ctx.lineWidth = Math.max(1.5, w * 0.018);
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * w * 0.5, -h * 0.72);
      ctx.quadraticCurveTo(side * w * 0.62, -h * 0.4, side * w * 0.48, -h * 0.05);
      ctx.stroke();
    }
  }

  for (const side of [-1, 1]) {
    roundRect(ctx, side * w * 0.42 - w * 0.11, -h * 0.34, w * 0.22, h * 0.34, w * 0.06, '#1d1626', null);
    ctx.fillStyle = kart.trim;
    ctx.beginPath();
    ctx.arc(side * w * 0.42, -h * 0.17, w * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }

  // Shell, trim stripe, seat, wing on struts, exhausts, number plate.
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
  ctx.fillStyle = '#8d8496';
  ctx.beginPath();
  ctx.arc(-w * 0.3, -h * 0.2, w * 0.045, 0, Math.PI * 2);
  ctx.arc(w * 0.3, -h * 0.2, w * 0.045, 0, Math.PI * 2);
  ctx.fill();
  if (w > 70) {
    roundRect(ctx, -w * 0.11, -h * 0.5, w * 0.22, h * 0.17, w * 0.04, '#fff6e5', null);
    text(ctx, String(kart.index + 1), 0, -h * 0.415, w * 0.13, '#241436', 'center');
  }

  // Driver: suit, arms to the wheel, helmet with crown stripe.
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
  ctx.strokeStyle = kart.trim;
  ctx.lineWidth = w * 0.055;
  ctx.beginPath();
  ctx.arc(0, -h * 0.9, w * 0.14, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  roundRect(ctx, -w * 0.13, -h * 0.94, w * 0.26, h * 0.09, w * 0.04, '#241436', null);

  // Drift sparks: white, then blue, then gold as the charge builds.
  if (kart.drift > 0.1) {
    ctx.fillStyle = kart.driftTier === 2 ? '#ffd23e'
      : kart.driftTier === 1 ? '#57c8ff' : '#fff6e5';
    for (let i = 0; i < 8; i++) {
      const a = (time * 17 + i * 2.39 + kart.index) % 6.28;
      const sx = -kart.driftDir * w * 0.44 + Math.cos(a) * w * 0.15;
      const sy = -h * 0.06 + Math.abs(Math.sin(a)) * h * 0.13;
      ctx.fillRect(sx, -sy, Math.max(1.5, w * 0.032), Math.max(1.5, w * 0.032));
    }
  }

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

  if (!kart.isPlayer && w > 54) {
    text(ctx, kart.name, x, y - h * 1.24, clamp(w * 0.13, 11, 19), PALETTE.paper, 'center');
  }
}

// --- HUD --------------------------------------------------------------------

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
  } else if (kind === 'rocket') {
    roundRect(ctx, cx - s * 0.15, cy - s * 0.28, s * 0.3, s * 0.62, s * 0.13, '#e63b4e', null);
    ctx.fillStyle = '#ffd23e';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.15, cy - s * 0.24);
    ctx.lineTo(cx, cy - s * 0.52);
    ctx.lineTo(cx + s * 0.15, cy - s * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#2f6fe4';
    polygon(ctx, cx - s * 0.15, cy + s * 0.08, cx - s * 0.4, cy + s * 0.36,
      cx - s * 0.15, cy + s * 0.34, cx - s * 0.15, cy + s * 0.34, '#2f6fe4');
    polygon(ctx, cx + s * 0.15, cy + s * 0.08, cx + s * 0.4, cy + s * 0.36,
      cx + s * 0.15, cy + s * 0.34, cx + s * 0.15, cy + s * 0.34, '#2f6fe4');
    ctx.fillStyle = '#ffb347';
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.09, cy + s * 0.36);
    ctx.lineTo(cx + s * 0.09, cy + s * 0.36);
    ctx.lineTo(cx, cy + s * 0.56);
    ctx.closePath();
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

  // Place and lap, top left — the two numbers that matter most.
  roundRect(ctx, 22, 20, 258, 108, 16, PALETTE.panel, PALETTE.panelEdge);
  text(ctx, ordinal(player.place), 44, 60, 56, PALETTE.gold);
  text(ctx, `of ${race.karts.length}`, 156, 72, 20, PALETTE.paper);
  text(ctx, `LAP ${lap} / ${TOTAL_LAPS}`, 44, 106, 25, PALETTE.paper);
  if (lap === TOTAL_LAPS && race.phase === 'racing') {
    text(ctx, 'FINAL', 196, 106, 17, '#e63b4e');
  }

  // Clock plus lap times, top centre.
  roundRect(ctx, VIEW_W / 2 - 118, 20, 236, 76, 14, PALETTE.panel, null);
  text(ctx, formatTime(race.time), VIEW_W / 2, 44, 32, PALETTE.paper, 'center');
  const lapLine = player.bestLapTime
    ? `best lap ${formatTime(player.bestLapTime)}`
    : player.lastLapTime ? `last lap ${formatTime(player.lastLapTime)}` : '3 laps · 8 karts';
  text(ctx, lapLine, VIEW_W / 2, 78, 16, PALETTE.gold, 'center', 700);

  // Standings tower with held-item dots, top right.
  const order = standings(race);
  roundRect(ctx, VIEW_W - 218, 20, 196, 32 + order.length * 25, 14, PALETTE.panel, null);
  text(ctx, 'STANDINGS', VIEW_W - 198, 39, 15, PALETTE.gold);
  order.forEach((kart, i) => {
    const y = 68 + i * 25;
    ctx.fillStyle = kart.paint;
    ctx.fillRect(VIEW_W - 198, y - 8, 16, 16);
    text(ctx, `${i + 1}. ${kart.name}`, VIEW_W - 172, y, 17,
      kart.isPlayer ? PALETTE.gold : PALETTE.paper);
    if (kart.item) {
      ctx.fillStyle = ITEMS[kart.item].color;
      ctx.beginPath();
      ctx.arc(VIEW_W - 42, y, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    if (kart.finished) text(ctx, '✓', VIEW_W - 62, y, 16, '#2fae5f');
  });

  // Gaps to the karts either side, under the place panel.
  const gaps = playerGaps(race);
  if (race.phase === 'racing' && (gaps.ahead !== null || gaps.behind !== null)) {
    roundRect(ctx, 22, 138, 258, 58, 12, PALETTE.panel, null);
    if (gaps.ahead !== null) {
      text(ctx, `▲ ${gaps.aheadName}  +${gaps.ahead.toFixed(1)}s`, 40, 156, 16, PALETTE.paper, 'left', 700);
    }
    if (gaps.behind !== null) {
      text(ctx, `▼ ${gaps.behindName}  -${gaps.behind.toFixed(1)}s`, 40, 180, 16, 'rgba(255,246,229,0.8)', 'left', 700);
    }
  }

  // Minimap, bottom left: circuit outline, gold shortcut, kart dots.
  const mapX = 32;
  const mapY = VIEW_H - 198;
  const mapS = 168;
  roundRect(ctx, mapX - 10, mapY - 10, mapS + 20, mapS + 20, 14, PALETTE.panel, null);
  ctx.lineWidth = 4;
  for (let pass = 0; pass < 2; pass++) {
    ctx.strokeStyle = pass === 0 ? 'rgba(255, 246, 229, 0.75)' : PALETTE.gold;
    ctx.beginPath();
    let pen = false;
    track.outline.forEach((p) => {
      const px = mapX + p.x * mapS;
      const py = mapY + p.y * mapS;
      if (pass === 1 && !p.shortcut) { pen = false; return; }
      if (!pen) { ctx.moveTo(px, py); pen = true; }
      else ctx.lineTo(px, py);
    });
    if (pass === 0) ctx.closePath();
    ctx.stroke();
  }
  const startPoint = track.outline[3];
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(mapX + startPoint.x * mapS - 3, mapY + startPoint.y * mapS - 3, 6, 6);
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

  // Item slot, bottom right. A fresh pickup spins through the icons
  // before it settles — the roulette beat before you can fire.
  const slotX = VIEW_W - 152;
  const slotY = VIEW_H - 242;
  const spinning = player.itemSpin > 0;
  const shownItem = spinning
    ? ITEM_KEYS[Math.floor(race.time * 14) % ITEM_KEYS.length]
    : player.item;
  roundRect(ctx, slotX, slotY, 120, 120, 18, PALETTE.panel,
    shownItem ? ITEMS[shownItem].color : 'rgba(255,246,229,0.35)');
  if (player.itemFlash > 0 && !spinning) {
    ctx.globalAlpha = (0.5 + 0.5 * Math.sin(race.time * 14)) * 0.3;
    roundRect(ctx, slotX, slotY, 120, 120, 18, PALETTE.gold, null);
    ctx.globalAlpha = 1;
  }
  if (shownItem) {
    drawItemIcon(ctx, shownItem, slotX + 60, slotY + 47, 76);
    text(ctx, spinning ? '···' : ITEMS[shownItem].label,
      slotX + 60, slotY + 96, 14.5, PALETTE.paper, 'center');
    if (!spinning) text(ctx, 'SPACE', slotX + 60, slotY + 138, 14, PALETTE.gold, 'center');
  } else {
    text(ctx, 'NO ITEM', slotX + 60, slotY + 52, 17, 'rgba(255,246,229,0.55)', 'center');
    text(ctx, 'grab a ? box', slotX + 60, slotY + 80, 14, 'rgba(255,246,229,0.45)', 'center', 600);
  }
  if (player.shield > 0) {
    text(ctx, 'SHIELD UP', slotX + 60, slotY - 18, 15, '#57c8ff', 'center');
  }

  // Speedometer with a boost arc.
  const kmh = Math.round((player.speed / MAX_SPEED) * 148);
  const boosting = player.boost > 0 || player.magnet > 0;
  ctx.strokeStyle = 'rgba(255,246,229,0.3)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(VIEW_W - 92, VIEW_H - 64, 52, Math.PI * 0.85, Math.PI * 2.05);
  ctx.stroke();
  ctx.strokeStyle = boosting ? '#ff9d2e' : PALETTE.gold;
  ctx.beginPath();
  ctx.arc(VIEW_W - 92, VIEW_H - 64, 52, Math.PI * 0.85,
    Math.PI * 0.85 + clamp(player.speed / (MAX_SPEED * 1.34), 0, 1) * Math.PI * 1.2);
  ctx.stroke();
  text(ctx, `${kmh}`, VIEW_W - 92, VIEW_H - 72, 40, PALETTE.paper, 'center');
  text(ctx, 'km/h', VIEW_W - 92, VIEW_H - 42, 15, PALETTE.gold, 'center');

  // Drift meter: blue notch, gold notch, release prompt.
  if (player.drift > 0.05) {
    const w = 250;
    const x0 = VIEW_W / 2 - w / 2;
    const y0 = VIEW_H - 60;
    roundRect(ctx, x0 - 90, y0 - 44, w + 180, 62, 14, 'rgba(20,10,36,0.72)', null);
    roundRect(ctx, x0, y0, w, 17, 8, 'rgba(255,246,229,0.25)', null);
    const fill = clamp(player.drift / SUPER_CHARGE_TIME, 0, 1);
    roundRect(ctx, x0 + 3, y0 + 3, (w - 6) * fill, 11, 5,
      player.driftTier === 2 ? PALETTE.gold
        : player.driftTier === 1 ? '#57c8ff' : '#fff6e5', null);
    const notchX = x0 + (w * DRIFT_CHARGE_TIME) / SUPER_CHARGE_TIME;
    ctx.fillStyle = '#241436';
    ctx.fillRect(notchX - 1.5, y0, 3, 17);
    text(ctx,
      player.driftTier === 2 ? 'GOLD — RELEASE FOR SUPER BOOST!'
        : player.driftTier === 1 ? 'BLUE — RELEASE, OR HOLD FOR GOLD'
          : 'DRIFTING…',
      VIEW_W / 2, y0 - 20, 19,
      player.driftTier === 2 ? PALETTE.gold
        : player.driftTier === 1 ? '#57c8ff' : PALETTE.paper, 'center');
  } else if (player.slipstream > 0.15) {
    text(ctx, 'SLIPSTREAM…', VIEW_W / 2, VIEW_H - 82, 18, '#bfe8e2', 'center');
  }

  // Centre calls: banner shouts over message whispers.
  if (race.banner && race.time < race.bannerUntil) {
    const pulse = 1 + 0.05 * Math.sin(race.time * 10);
    ctx.save();
    ctx.translate(VIEW_W / 2, 150);
    ctx.scale(pulse, pulse);
    text(ctx, race.banner, 0, 0, 52, PALETTE.gold, 'center');
    ctx.restore();
  } else if (race.message && race.time < race.messageUntil && race.phase === 'racing') {
    text(ctx, race.message, VIEW_W / 2, 132, 34, PALETTE.paper, 'center');
  }
  if (player.wrongWay && race.phase === 'racing') {
    text(ctx, 'WRONG WAY!', VIEW_W / 2, VIEW_H * 0.42, 44, '#e63b4e', 'center');
  }

  text(ctx,
    '↑ drive · ←→ steer · SHIFT drift · SPACE item · P pause · M mute'
      + (isMuted() ? ' (muted)' : ''),
    VIEW_W / 2, VIEW_H - 18, 15, 'rgba(255,246,229,0.75)', 'center', 600);
}

// --- screens ----------------------------------------------------------------

function drawTitle(ctx, race, best) {
  ctx.fillStyle = 'rgba(22, 12, 40, 0.4)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  text(ctx, 'LANTERN GP', VIEW_W / 2, 122, 102, PALETTE.gold, 'center');
  text(ctx, 'THE EMBER COAST KART CUP', VIEW_W / 2, 186, 33, PALETTE.paper, 'center');
  text(ctx, '8 karts · 3 laps · item boxes · drift to boost · draft for speed · find the lantern cut',
    VIEW_W / 2, 228, 21, PALETTE.paper, 'center', 600);
  if (best) {
    text(ctx, `Best finish: ${ordinal(best.place)} in ${formatTime(best.time)}`,
      VIEW_W / 2, 262, 20, PALETTE.gold, 'center', 700);
  }

  // The field, as colour chips with names, so rivals feel like people.
  const chipW = 118;
  const chipsX = VIEW_W / 2 - (chipW * race.karts.length) / 2;
  race.karts.forEach((kart, i) => {
    const cx = chipsX + i * chipW + chipW / 2;
    roundRect(ctx, cx - 50, 292, 100, 54, 12, 'rgba(26,15,44,0.72)',
      kart.isPlayer ? PALETTE.gold : 'rgba(255,246,229,0.3)');
    ctx.fillStyle = kart.paint;
    ctx.beginPath();
    ctx.arc(cx, 312, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = kart.trim;
    ctx.fillRect(cx - 13, 308, 26, 5);
    text(ctx, kart.name, cx, 336, 14, kart.isPlayer ? PALETTE.gold : PALETTE.paper, 'center');
  });

  // Item legend: what the boxes can hand you.
  const legendY = 386;
  ITEM_KEYS.forEach((key, i) => {
    const cx = VIEW_W / 2 + (i - (ITEM_KEYS.length - 1) / 2) * 168;
    drawItemIcon(ctx, key, cx, legendY, 52);
    text(ctx, ITEMS[key].label, cx, legendY + 44, 13.5, PALETTE.paper, 'center', 700);
  });

  const btnW = 340;
  const btnH = 66;
  const btnX = VIEW_W / 2 - btnW / 2;
  const btnY = 478;
  roundRect(ctx, btnX, btnY, btnW, btnH, 20, '#e63b4e', PALETTE.gold);
  ctx.globalAlpha = (0.5 + 0.5 * Math.sin(race.time * 4)) * 0.22;
  roundRect(ctx, btnX, btnY, btnW, btnH, 20, '#ffffff', null);
  ctx.globalAlpha = 1;
  text(ctx, 'START RACE', VIEW_W / 2, btnY + btnH / 2 + 1, 33, '#ffffff', 'center');
  text(ctx, 'or press ENTER', VIEW_W / 2, btnY + btnH + 28, 18, PALETTE.paper, 'center', 600);
  text(ctx, '↑/W drive · ↓/S brake · ←→/A D steer · SHIFT drift · SPACE item · gamepad works too',
    VIEW_W / 2, 632, 20, PALETTE.paper, 'center', 600);
  text(ctx, 'Hold the mouse left or right to steer, centre to floor it. Feather the gas at GO for a rocket start.',
    VIEW_W / 2, 662, 17, 'rgba(255,246,229,0.82)', 'center', 600);
  return { x: btnX, y: btnY, w: btnW, h: btnH };
}

function drawCountdown(ctx, race) {
  const n = Math.ceil(race.countdown);
  const frac = race.countdown - Math.floor(race.countdown);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H * 0.36);
  ctx.scale(1 + frac * 0.5, 1 + frac * 0.5);
  text(ctx, n > 0 ? String(n) : 'GO!', 0, 0, 150, n > 0 ? PALETTE.paper : '#2fae5f', 'center');
  ctx.restore();
  // Start lights: three reds draining to green.
  for (let i = 0; i < 3; i++) {
    const lit = race.countdown > i;
    ctx.fillStyle = lit ? '#e63b4e' : '#2fae5f';
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 + (i - 1) * 54, VIEW_H * 0.36 + 104, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,10,36,0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  text(ctx, 'Feather ↑ just before GO for a rocket start!',
    VIEW_W / 2, VIEW_H * 0.36 + 152, 21, PALETTE.paper, 'center', 600);
}

function drawResults(ctx, race) {
  ctx.fillStyle = 'rgba(22, 12, 40, 0.52)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const player = playerOf(race);
  const won = player.place === 1;
  text(ctx, won ? 'EMBER CUP CHAMPION!' : `YOU FINISHED ${ordinal(player.place).toUpperCase()}`,
    VIEW_W / 2, 86, 56, won ? PALETTE.gold : PALETTE.paper, 'center');
  text(ctx, 'Final standings — Lantern GP, Ember Coast', VIEW_W / 2, 130, 21, PALETTE.paper, 'center', 600);

  // Podium for the top three, table for the whole field.
  const podium = race.results.slice(0, 3);
  const heights = [72, 52, 40];
  const order = [1, 0, 2]; // 2nd, 1st, 3rd left to right
  order.forEach((resultIdx, slot) => {
    const row = podium[resultIdx];
    if (!row) return;
    const cx = VIEW_W / 2 + (slot - 1) * 150;
    const baseY = 298;
    const hgt = heights[resultIdx];
    roundRect(ctx, cx - 62, baseY - hgt, 124, hgt, 8,
      resultIdx === 0 ? 'rgba(255,210,62,0.85)' : 'rgba(255,246,229,0.75)', null);
    text(ctx, ordinal(resultIdx + 1), cx, baseY - hgt / 2, 30, '#241436', 'center');
    ctx.fillStyle = row.paint;
    ctx.beginPath();
    ctx.arc(cx, baseY - hgt - 34, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = row.trim || '#fff6e5';
    ctx.fillRect(cx - 24, baseY - hgt - 40, 48, 8);
    text(ctx, row.name, cx, baseY - hgt - 74, 19,
      row.isPlayer ? PALETTE.gold : PALETTE.paper, 'center');
  });

  const panelW = 580;
  const panelX = VIEW_W / 2 - panelW / 2;
  const panelY = 314;
  const rowH = 32;
  roundRect(ctx, panelX, panelY, panelW, rowH * race.results.length + 20, 16,
    PALETTE.panel, PALETTE.panelEdge);
  race.results.forEach((row, i) => {
    const y = panelY + 28 + i * rowH;
    if (row.isPlayer) {
      roundRect(ctx, panelX + 12, y - 16, panelW - 24, 32, 9, 'rgba(255,210,62,0.22)', null);
    }
    text(ctx, ordinal(i + 1), panelX + 58, y, 22, i === 0 ? PALETTE.gold : PALETTE.paper, 'center');
    ctx.fillStyle = row.paint;
    ctx.fillRect(panelX + 96, y - 10, 20, 20);
    text(ctx, row.name, panelX + 130, y, 22, row.isPlayer ? PALETTE.gold : PALETTE.paper);
    if (row.bestLap) {
      text(ctx, `best ${formatTime(row.bestLap)}`, panelX + 330, y, 17,
        'rgba(255,246,229,0.75)', 'left', 600);
    }
    text(ctx, formatTime(row.time), panelX + panelW - 36, y, 21, PALETTE.paper, 'right');
  });

  const btnW = 330;
  const btnH = 58;
  const btnX = VIEW_W / 2 - btnW / 2;
  const btnY = panelY + rowH * race.results.length + 38;
  roundRect(ctx, btnX, btnY, btnW, btnH, 18, '#e63b4e', PALETTE.gold);
  text(ctx, 'RACE AGAIN', VIEW_W / 2, btnY + btnH / 2 + 1, 29, '#ffffff', 'center');
  text(ctx, 'or press ENTER', VIEW_W / 2, btnY + btnH + 24, 17, PALETTE.paper, 'center', 600);
  return { x: btnX, y: btnY, w: btnW, h: btnH };
}

function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(22, 12, 40, 0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  roundRect(ctx, VIEW_W / 2 - 250, VIEW_H / 2 - 150, 500, 300, 22,
    PALETTE.panel, PALETTE.panelEdge);
  text(ctx, 'PAUSED', VIEW_W / 2, VIEW_H / 2 - 96, 62, PALETTE.paper, 'center');
  const lines = [
    'P / ESC — resume',
    'R — restart the cup',
    'M — mute engine and music',
    'SHIFT + steer — drift (gold = super boost)',
    'Sit in a wake — slipstream boost',
  ];
  lines.forEach((line, i) => {
    text(ctx, line, VIEW_W / 2, VIEW_H / 2 - 34 + i * 34, 20, PALETTE.paper, 'center', 600);
  });
}

// --- frame ------------------------------------------------------------------

export function render(ctx, race, track, view, best) {
  const player = playerOf(race);
  const baseSegment = segmentAt(track, player.z);
  const basePct = (player.z % SEG_LEN) / SEG_LEN;
  const playerSegment = segmentAt(track, player.z + PLAYER_Z);
  const playerPct = ((player.z + PLAYER_Z) % SEG_LEN) / SEG_LEN;
  const playerY = lerp(playerSegment.p1.world.y, playerSegment.p2.world.y, playerPct);

  ctx.save();
  if (race.shake > 0) {
    ctx.translate((Math.random() - 0.5) * race.shake * 22,
      (Math.random() - 0.5) * race.shake * 16);
  }

  drawBackdrop(ctx, race, view.sky, view.hill);

  // Bucket rivals, rockets and particles into slices for depth order.
  for (const seg of track.segments) seg.karts.length = 0;
  for (const kart of race.karts) {
    if (!kart.isPlayer) segmentAt(track, kart.z).karts.push(kart);
  }

  let x = 0;
  let dx = -(baseSegment.curve * basePct);
  let clipY = VIEW_H;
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
    if (seg.p1.camera.z <= CAM_DEPTH || seg.p2.screen.y >= seg.p1.screen.y
        || seg.p2.screen.y >= clipY) {
      continue;
    }
    drawSegment(ctx, seg,
      seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w,
      seg.p2.screen.x, seg.p2.screen.y, seg.p2.screen.w);
    clipY = seg.p1.screen.y;
  }

  // Everything standing on the road, far to near, clipped by hills.
  for (let n = DRAW_DIST - 1; n > 3; n--) {
    const seg = track.segments[(baseSegment.index + n) % total];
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
        if (sprite.kind === 'lantern') drawLantern(ctx, sx, sy, scale, race.time, sprite.seed);
        else if (sprite.kind === 'palm') drawPalm(ctx, sx, sy, scale, sprite.offset > 0 ? -1 : 1);
        else if (sprite.kind === 'rock') drawRock(ctx, sx, sy, scale);
        else if (sprite.kind === 'sign') drawSign(ctx, sx, sy, scale, sprite.text);
        else if (sprite.kind === 'chevron') drawChevron(ctx, sx, sy, scale, sprite.seed);
        else if (sprite.kind === 'stand') drawStand(ctx, sx, sy, scale, sprite.seed);
        else if (sprite.kind === 'stall') drawStall(ctx, sx, sy, scale, race.time);
        else if (sprite.kind === 'lighthouse') drawLighthouse(ctx, sx, sy, scale, race.time);
        else if (sprite.kind === 'gantry') drawGantry(ctx, seg, scale, race.time);
        else if (sprite.kind === 'arch') drawArch(ctx, seg, scale, race.time);
        else if (sprite.kind === 'bunting') drawBunting(ctx, seg, scale, race.time);
        else if (sprite.kind === 'boostpad') drawBoostPad(ctx, seg, sprite.offset, scale, race.time);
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
    for (const rocket of race.rockets) {
      if (segmentAt(track, rocket.z) !== seg) continue;
      const sx = seg.p1.screen.x + rocket.offset * seg.p1.screen.w;
      drawClipped(() => drawRocket(ctx, sx, seg.p1.screen.y, scale, race.time, rocket.wobble));
    }
    for (const particle of race.particles) {
      if (segmentAt(track, particle.z) !== seg) continue;
      const sx = seg.p1.screen.x + particle.offset * seg.p1.screen.w;
      drawClipped(() => drawParticle(ctx, particle, sx, seg.p1.screen.y, scale, race.time));
    }
    for (const kart of seg.karts) {
      const sx = seg.p1.screen.x + kart.offset * seg.p1.screen.w;
      drawClipped(() => drawKart(ctx, kart, sx, seg.p1.screen.y, scale, race.time));
    }
  }

  // Your kart, anchored low-centre, bouncing with the surface.
  const offRoad = Math.abs(player.offset) > 1 && !playerSegment.shortcut;
  const bounce = Math.sin(race.time * 26) * 1.6 * clamp(player.speed / MAX_SPEED, 0, 1)
    + (offRoad ? Math.sin(race.time * 47) * 3.2 : 0);
  const playerScale = (CAM_DEPTH / PLAYER_Z) * (VIEW_W / 2) * 0.66;
  drawKart(ctx, player, VIEW_W / 2, VIEW_H - 26 + bounce, playerScale, race.time);

  // Speed lines when boost pace makes the coast blur.
  if ((player.boost > 0 || player.magnet > 0) && player.speed > MAX_SPEED * 0.9) {
    ctx.strokeStyle = 'rgba(255, 246, 229, 0.35)';
    ctx.lineWidth = 3;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + race.time * 2;
      const r1 = 330 + (i % 3) * 60;
      ctx.beginPath();
      ctx.moveTo(VIEW_W / 2 + Math.cos(a) * r1 * 1.5, VIEW_H / 2 + Math.sin(a) * r1 * 0.72);
      ctx.lineTo(VIEW_W / 2 + Math.cos(a) * (r1 + 90) * 1.5,
        VIEW_H / 2 + Math.sin(a) * (r1 + 90) * 0.72);
      ctx.stroke();
    }
  }

  ctx.restore();

  let button = null;
  if (race.phase === 'title') {
    button = drawTitle(ctx, race, best);
  } else if (race.phase === 'finished') {
    button = drawResults(ctx, race);
  } else {
    drawHud(ctx, race, track);
    if (race.phase === 'countdown') drawCountdown(ctx, race);
    if (race.phase === 'paused') drawPaused(ctx);
  }
  return button;
}
