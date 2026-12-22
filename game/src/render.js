// Rendering: a pseudo-3D road projected segment by segment, vector-drawn
// karts and scenery, a dusk coast backdrop, and the full HUD (lap counter,
// position, item slot, minimap, standings, drift meter, speedometer).
import { FIELD, FONT, ITEMS, LAPS, PALETTE, ROAD } from './config.js';
import { formatTime, placeOf, standings } from './karts.js';
import { PLAYER_Z, findSegment, gapAhead } from './track.js';

const W = FIELD.width, H = FIELD.height;

export const START_BUTTON = { x: W / 2 - 170, y: 548, w: 340, h: 64 };
export const AGAIN_BUTTON = { x: W / 2 - 170, y: 590, w: 340, h: 56 };

function project(p, cameraX, cameraY, cameraZ) {
  p.camera.x = (p.world.x || 0) - cameraX;
  p.camera.y = p.world.y - cameraY;
  p.camera.z = p.world.z - cameraZ;
  p.screen.scale = ROAD.cameraDepth / Math.max(1, p.camera.z);
  p.screen.x = Math.round(W / 2 + (p.screen.scale * p.camera.x * W) / 2);
  p.screen.y = Math.round(H / 2 - (p.screen.scale * p.camera.y * H) / 2);
  p.screen.w = Math.round((p.screen.scale * ROAD.roadWidth * W) / 2);
}

function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackdrop(ctx, view) {
  const sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  sky.addColorStop(0, PALETTE.skyTop);
  sky.addColorStop(0.55, PALETTE.skyMid);
  sky.addColorStop(1, PALETTE.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // Stars fading in up top.
  ctx.fillStyle = 'rgba(255,246,229,0.8)';
  for (let i = 0; i < 70; i++) {
    const sx = ((i * 173 + view.skyOffset * 0.4) % W + W) % W;
    const sy = (i * 61) % 190;
    ctx.globalAlpha = 0.25 + ((i * 37) % 10) / 16;
    ctx.fillRect(sx, sy, 2.4, 2.4);
  }
  ctx.globalAlpha = 1;
  // Low sun over the sea.
  const sunX = W * 0.72 - view.skyOffset * 0.6;
  const glow = ctx.createRadialGradient(sunX, 300, 10, sunX, 300, 260);
  glow.addColorStop(0, 'rgba(255,217,138,0.95)');
  glow.addColorStop(0.25, 'rgba(242,140,75,0.55)');
  glow.addColorStop(1, 'rgba(242,140,75,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(sunX - 280, 20, 560, 560);
  ctx.fillStyle = PALETTE.sun;
  ctx.beginPath(); ctx.arc(sunX, 300, 62, 0, Math.PI * 2); ctx.fill();
  // Sea band with foam sparkle.
  ctx.fillStyle = PALETTE.sea;
  ctx.fillRect(0, 330, W, 90);
  ctx.fillStyle = 'rgba(191,232,239,0.5)';
  for (let i = 0; i < 46; i++) {
    const fx = ((i * 211 + view.time * 22) % W + W) % W;
    ctx.fillRect(fx, 342 + (i * 29) % 66, 26 + (i % 4) * 12, 2.4);
  }
  // Headland hills + lighthouse silhouette, parallax with curves.
  ctx.fillStyle = '#3a2b57';
  ctx.beginPath();
  ctx.moveTo(0, 420);
  for (let x = 0; x <= W; x += 80) {
    const hx = x + view.hillOffset;
    ctx.lineTo(x, 392 - Math.abs(Math.sin(hx * 0.004)) * 86 - Math.sin(hx * 0.011) * 18);
  }
  ctx.lineTo(W, 420); ctx.closePath(); ctx.fill();
  const lx = ((W * 0.16 - view.hillOffset * 1.4) % (W + 300) + W + 300) % (W + 300) - 150;
  ctx.fillStyle = '#241a40';
  ctx.fillRect(lx, 238, 26, 118);
  ctx.fillRect(lx - 5, 226, 36, 16);
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath(); ctx.arc(lx + 13, 234, 7, 0, Math.PI * 2); ctx.fill();
  const beam = ctx.createLinearGradient(lx + 13, 234, lx + 330, 196);
  beam.addColorStop(0, 'rgba(255,233,168,0.5)');
  beam.addColorStop(1, 'rgba(255,233,168,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(lx + 13, 234); ctx.lineTo(lx + 340, 178); ctx.lineTo(lx + 340, 248);
  ctx.closePath(); ctx.fill();
}

function drawSegment(ctx, x1, y1, w1, x2, y2, w2, color, checkered) {
  const r1 = w1 / 7, r2 = w2 / 7;
  const l1 = w1 / 42, l2 = w2 / 42;
  // Ground: alternating grass / sand bands to the horizon edges.
  ctx.fillStyle = color ? PALETTE.grassDark : PALETTE.grassLight;
  ctx.fillRect(0, y2, W, y1 - y2);
  ctx.fillStyle = color ? PALETTE.sandDark : PALETTE.sandLight;
  polygon(ctx, x1 - w1 - r1 - w1 * 0.55, y1, x1 - w1 - r1, y1, x2 - w2 - r2, y2, x2 - w2 - r2 - w2 * 0.55, y2, ctx.fillStyle);
  polygon(ctx, x1 + w1 + r1, y1, x1 + w1 + r1 + w1 * 0.55, y1, x2 + w2 + r2 + w2 * 0.55, y2, x2 + w2 + r2, y2, ctx.fillStyle);
  // Rumble strips.
  polygon(ctx, x1 - w1 - r1, y1, x1 - w1, y1, x2 - w2, y2, x2 - w2 - r2, y2, color ? PALETTE.rumbleDark : PALETTE.rumbleLight);
  polygon(ctx, x1 + w1 + r1, y1, x1 + w1, y1, x2 + w2, y2, x2 + w2 + r2, y2, color ? PALETTE.rumbleDark : PALETTE.rumbleLight);
  // Tarmac.
  polygon(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, color ? PALETTE.roadDark : PALETTE.roadLight);
  if (checkered) {
    const cols = 10;
    for (let c = 0; c < cols; c++) {
      const a1 = x1 - w1 + (2 * w1 * c) / cols, b1 = x1 - w1 + (2 * w1 * (c + 1)) / cols;
      const a2 = x2 - w2 + (2 * w2 * c) / cols, b2 = x2 - w2 + (2 * w2 * (c + 1)) / cols;
      polygon(ctx, a1, y1, b1, y1, b2, y2, a2, y2, c % 2 ? '#f4f1e6' : '#141824');
    }
  } else if (color) {
    // Lane dashes.
    for (const lane of [-1 / 3, 1 / 3]) {
      polygon(ctx,
        x1 + w1 * lane - l1 / 2, y1, x1 + w1 * lane + l1 / 2, y1,
        x2 + w2 * lane + l2 / 2, y2, x2 + w2 * lane - l2 / 2, y2, PALETTE.lane);
    }
  }
}

export function drawKart(ctx, x, y, w, racer, opts = {}) {
  const h = w * 0.62;
  const lean = (opts.lean || 0) * w * 0.05;
  const spin = opts.spin || 0;
  ctx.save();
  ctx.translate(x, y);
  if (spin) ctx.rotate(Math.sin(spin * 14) * 0.5);
  // Shadow.
  ctx.fillStyle = 'rgba(10,10,20,0.38)';
  ctx.beginPath(); ctx.ellipse(0, -h * 0.03, w * 0.52, h * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  // Boost flames.
  if (opts.boost) {
    for (const side of [-1, 1]) {
      const fl = w * (0.34 + 0.12 * Math.sin(opts.time * 42 + side));
      const grad = ctx.createLinearGradient(side * w * 0.2, -h * 0.18, side * w * 0.2, -h * 0.18 + fl);
      grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.45, '#ff9f43'); grad.addColorStop(1, 'rgba(214,69,65,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.13, -h * 0.2);
      ctx.lineTo(side * w * 0.28, -h * 0.2);
      ctx.lineTo(side * w * 0.2, -h * 0.2 + fl);
      ctx.closePath(); ctx.fill();
    }
  }
  // Rear wheels.
  ctx.fillStyle = '#191c26';
  for (const side of [-1, 1]) {
    roundRect(ctx, side * w * 0.46 - w * 0.1, -h * 0.42, w * 0.2, h * 0.42, w * 0.06); ctx.fill();
    ctx.fillStyle = '#3c4356';
    roundRect(ctx, side * w * 0.46 - w * 0.055, -h * 0.34, w * 0.11, h * 0.26, w * 0.04); ctx.fill();
    ctx.fillStyle = '#191c26';
  }
  // Body shell.
  const bodyGrad = ctx.createLinearGradient(0, -h, 0, 0);
  bodyGrad.addColorStop(0, racer.trim);
  bodyGrad.addColorStop(0.35, racer.body);
  bodyGrad.addColorStop(1, racer.body);
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.44, -h * 0.1);
  ctx.quadraticCurveTo(-w * 0.46, -h * 0.52, -w * 0.24 + lean, -h * 0.58);
  ctx.lineTo(w * 0.24 + lean, -h * 0.58);
  ctx.quadraticCurveTo(w * 0.46, -h * 0.52, w * 0.44, -h * 0.1);
  ctx.quadraticCurveTo(0, h * 0.04, -w * 0.44, -h * 0.1);
  ctx.closePath(); ctx.fill();
  // Rear wing on struts.
  ctx.fillStyle = racer.suit;
  ctx.fillRect(-w * 0.3 + lean, -h * 0.78, w * 0.07, h * 0.24);
  ctx.fillRect(w * 0.23 + lean, -h * 0.78, w * 0.07, h * 0.24);
  ctx.fillStyle = racer.body;
  roundRect(ctx, -w * 0.48 + lean, -h * 0.92, w * 0.96, h * 0.16, w * 0.05); ctx.fill();
  ctx.fillStyle = racer.trim;
  ctx.fillRect(-w * 0.48 + lean, -h * 0.92, w * 0.96, h * 0.05);
  // Exhausts.
  ctx.fillStyle = '#8b93a3';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.ellipse(side * w * 0.2, -h * 0.16, w * 0.055, h * 0.07, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#2a2e3a';
    ctx.beginPath(); ctx.ellipse(side * w * 0.2, -h * 0.16, w * 0.032, h * 0.042, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8b93a3';
  }
  // Driver: suit, arms on the wheel, helmet with visor stripe.
  ctx.fillStyle = racer.suit;
  ctx.beginPath(); ctx.ellipse(lean, -h * 0.62, w * 0.17, h * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = racer.suit;
  ctx.lineWidth = w * 0.07; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-w * 0.12 + lean, -h * 0.62); ctx.lineTo(-w * 0.2 + lean * 1.4, -h * 0.46); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(w * 0.12 + lean, -h * 0.62); ctx.lineTo(w * 0.2 + lean * 1.4, -h * 0.46); ctx.stroke();
  const helm = ctx.createRadialGradient(-w * 0.05 + lean, -h * 0.98, w * 0.03, lean, -h * 0.9, w * 0.2);
  helm.addColorStop(0, '#ffffff'); helm.addColorStop(0.35, racer.body); helm.addColorStop(1, racer.suit);
  ctx.fillStyle = helm;
  ctx.beginPath(); ctx.arc(lean, -h * 0.9, w * 0.155, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = racer.trim;
  ctx.fillRect(lean - w * 0.035, -h * 1.05, w * 0.07, h * 0.3);
  ctx.fillStyle = 'rgba(20,24,36,0.85)';
  roundRect(ctx, lean - w * 0.13, -h * 0.96, w * 0.26, h * 0.09, w * 0.04); ctx.fill();
  // Bubble shield.
  if (opts.shield) {
    ctx.strokeStyle = 'rgba(140,240,255,0.9)';
    ctx.lineWidth = Math.max(2, w * 0.02);
    ctx.fillStyle = 'rgba(140,240,255,0.16)';
    ctx.beginPath(); ctx.arc(0, -h * 0.5, w * 0.58, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(-w * 0.3, -h * 0.86, w * 0.1, h * 0.06, -0.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawSprite(ctx, kind, x, y, scale, seg, time) {
  const s = scale * W / 2; // pixels per world unit
  if (kind === 'lantern') {
    const hgt = 1500 * s;
    if (hgt < 4) return;
    ctx.strokeStyle = '#2a2138'; ctx.lineWidth = Math.max(1.5, 46 * s);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - hgt); ctx.stroke();
    const r = Math.max(2, 120 * s);
    const glow = ctx.createRadialGradient(x, y - hgt, 1, x, y - hgt, r * 3.2);
    glow.addColorStop(0, 'rgba(255,214,140,0.95)');
    glow.addColorStop(0.35, 'rgba(255,150,80,0.45)');
    glow.addColorStop(1, 'rgba(255,150,80,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y - hgt, r * 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe3ae';
    roundRect(ctx, x - r * 0.62, y - hgt - r * 0.8, r * 1.24, r * 1.6, r * 0.4); ctx.fill();
    ctx.fillStyle = '#d64541';
    ctx.beginPath();
    ctx.moveTo(x - r * 0.85, y - hgt - r * 0.8); ctx.lineTo(x, y - hgt - r * 1.55); ctx.lineTo(x + r * 0.85, y - hgt - r * 0.8);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'palm') {
    const hgt = 2400 * s;
    if (hgt < 6) return;
    ctx.strokeStyle = '#6b4a2b'; ctx.lineWidth = Math.max(2, 90 * s); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + hgt * 0.12, y - hgt * 0.6, x + hgt * 0.3, y - hgt);
    ctx.stroke();
    ctx.strokeStyle = '#2e8b57'; ctx.lineWidth = Math.max(2, 60 * s);
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI * (0.08 + i * 0.14);
      ctx.beginPath(); ctx.moveTo(x + hgt * 0.3, y - hgt);
      ctx.quadraticCurveTo(
        x + hgt * 0.3 + Math.cos(a) * hgt * 0.34, y - hgt + Math.sin(a) * hgt * 0.3,
        x + hgt * 0.3 + Math.cos(a) * hgt * 0.52, y - hgt + Math.sin(a) * hgt * 0.3 + hgt * 0.22);
      ctx.stroke();
    }
  } else if (kind === 'rock') {
    const w = 900 * s, h = 620 * s;
    if (w < 4) return;
    ctx.fillStyle = '#5a5f73';
    ctx.beginPath();
    ctx.moveTo(x - w / 2, y); ctx.lineTo(x - w * 0.28, y - h); ctx.lineTo(x + w * 0.18, y - h * 0.82);
    ctx.lineTo(x + w / 2, y); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#767c94';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.28, y - h); ctx.lineTo(x + w * 0.18, y - h * 0.82); ctx.lineTo(x, y); ctx.lineTo(x - w / 2, y);
    ctx.closePath(); ctx.fill();
  } else if (kind === 'sign') {
    const w = 1150 * s, h = 620 * s;
    if (w < 14) return;
    ctx.fillStyle = '#4a3421';
    ctx.fillRect(x - 30 * s, y - h, 60 * s, h);
    ctx.fillStyle = '#1b2a5e';
    roundRect(ctx, x - w / 2, y - h - 430 * s, w, 430 * s, 60 * s); ctx.fill();
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = Math.max(1.5, 34 * s); ctx.stroke();
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold ${Math.max(9, 240 * s)}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(seg.text || 'GO!', x, y - h - 215 * s);
  } else if (kind === 'stand') {
    const w = 3400 * s, h = 1500 * s;
    if (w < 16) return;
    ctx.fillStyle = '#33254d';
    ctx.fillRect(x - w / 2, y - h, w, h);
    // Crowd dots.
    const rows = 6, cols = 22;
    const colsArr = ['#ffd98a', '#2fd4c4', '#f472b6', '#fff6e5', '#ff7a45', '#4fc3f7'];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      ctx.fillStyle = colsArr[(r * 7 + c * 3) % colsArr.length];
      const bob = Math.sin(time * 5 + c * 1.3 + r) * h * 0.012;
      ctx.beginPath();
      ctx.arc(x - w / 2 + (c + 0.5) * (w / cols), y - h + (r + 0.6) * (h / (rows + 1)) + bob, Math.max(1.2, w / cols * 0.3), 0, Math.PI * 2);
      ctx.fill();
    }
    // Roof.
    ctx.fillStyle = '#d64541';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.56, y - h); ctx.lineTo(x, y - h * 1.28); ctx.lineTo(x + w * 0.56, y - h);
    ctx.closePath(); ctx.fill();
  }
}

function drawGantry(ctx, seg) {
  const { x, y, w } = seg.p1.screen;
  if (w < 30) return;
  const top = y - w * 0.62;
  ctx.fillStyle = '#241a40';
  ctx.fillRect(x - w * 1.22, top, w * 0.09, y - top);
  ctx.fillRect(x + w * 1.13, top, w * 0.09, y - top);
  // Checkered banner.
  const bw = w * 2.44, bh = w * 0.3;
  const cols = 16, rows = 3;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    ctx.fillStyle = (r + c) % 2 ? '#f4f1e6' : '#141824';
    ctx.fillRect(x - bw / 2 + (bw * c) / cols, top + (bh * r) / rows, bw / cols + 1, bh / rows + 1);
  }
  ctx.fillStyle = 'rgba(16,20,36,0.88)';
  const labelW = bw * 0.52;
  roundRect(ctx, x - labelW / 2, top + bh * 0.18, labelW, bh * 0.64, bh * 0.18); ctx.fill();
  ctx.fillStyle = PALETTE.gold;
  ctx.font = `900 ${Math.max(10, bh * 0.44)}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('🏮 LANTERN GP 🏮', x, top + bh * 0.52);
  // Bunting.
  for (let i = 0; i <= 14; i++) {
    const bx = x - bw / 2 + (bw * i) / 14;
    const by = top + bh + Math.sin((i / 14) * Math.PI) * bh * 0.35;
    ctx.fillStyle = ['#ff7a45', '#2fd4c4', '#ffc93c', '#f472b6'][i % 4];
    ctx.beginPath();
    ctx.moveTo(bx - bw / 40, by); ctx.lineTo(bx + bw / 40, by); ctx.lineTo(bx, by + bh * 0.42);
    ctx.closePath(); ctx.fill();
  }
}

function drawItemBox(ctx, x, y, scale, box, time) {
  const s = scale * W / 2;
  const size = 330 * s;
  if (size < 5) return;
  const bob = Math.sin(time * 3.4 + box.spin) * size * 0.16;
  const cy = y - size * 0.95 + bob;
  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(Math.sin(time * 2.2 + box.spin) * 0.16);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, size * 1.25);
  glow.addColorStop(0, 'rgba(255,201,60,0.75)');
  glow.addColorStop(1, 'rgba(255,201,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(0, 0, size * 1.25, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(-size / 2, -size / 2, size / 2, size / 2);
  grad.addColorStop(0, '#ffe9a8'); grad.addColorStop(0.5, '#ffc93c'); grad.addColorStop(1, '#ff7a45');
  ctx.fillStyle = grad;
  roundRect(ctx, -size / 2, -size / 2, size, size, size * 0.18); ctx.fill();
  ctx.strokeStyle = '#fff6e5'; ctx.lineWidth = Math.max(1.5, size * 0.06); ctx.stroke();
  ctx.fillStyle = '#7a2d12';
  ctx.font = `900 ${size * 0.72}px ${FONT}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, size * 0.04);
  ctx.restore();
}

export function drawWorld(ctx, race, track, view) {
  const player = race.racers[0];
  const position = player.z;
  const baseSegment = findSegment(track, position);
  const basePercent = (position % ROAD.segmentLength) / ROAD.segmentLength;
  const playerSegment = findSegment(track, position + PLAYER_Z);
  const playerPercent = ((position + PLAYER_Z) % ROAD.segmentLength) / ROAD.segmentLength;
  const playerY = playerSegment.p1.world.y + (playerSegment.p2.world.y - playerSegment.p1.world.y) * playerPercent;

  drawBackdrop(ctx, view);

  let maxY = H;
  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  const segments = track.segments;
  const total = segments.length;

  for (let n = 0; n < ROAD.drawDistance; n++) {
    const seg = segments[(baseSegment.index + n) % total];
    seg.looped = seg.index < baseSegment.index;
    seg.fog = Math.exp(-((n / ROAD.drawDistance) ** 2) * ROAD.fogDensity);
    seg.clip = maxY;
    const loopZ = seg.looped ? track.trackLength : 0;
    project(seg.p1, player.offset * ROAD.roadWidth - x, playerY + ROAD.cameraHeight, position - loopZ);
    project(seg.p2, player.offset * ROAD.roadWidth - x - dx, playerY + ROAD.cameraHeight, position - loopZ);
    x += dx;
    dx += seg.curve;
    if (seg.p1.camera.z <= ROAD.cameraDepth || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) continue;
    const checkered = seg.index <= 2;
    drawSegment(ctx,
      seg.p1.screen.x, seg.p1.screen.y, seg.p1.screen.w,
      seg.p2.screen.x, seg.p2.screen.y, seg.p2.screen.w,
      seg.color, checkered);
    maxY = seg.p1.screen.y;
  }

  // Sprites, boxes and rival karts, far to near.
  for (let n = ROAD.drawDistance - 1; n >= 0; n--) {
    const seg = segments[(baseSegment.index + n) % total];
    for (const sprite of seg.sprites) {
      const scale = seg.p1.screen.scale;
      const destX = seg.p1.screen.x + (scale * sprite.offset * ROAD.roadWidth * W) / 2;
      const destY = seg.p1.screen.y;
      if (sprite.kind === 'gantry') drawGantry(ctx, seg);
      else drawSprite(ctx, sprite.kind, destX, destY, scale, sprite, view.time);
    }
    if (seg.itemBox) {
      for (const box of seg.itemBox) {
        if (box.taken) continue;
        const scale = seg.p1.screen.scale;
        const destX = seg.p1.screen.x + (scale * box.offset * ROAD.roadWidth * W) / 2;
        drawItemBox(ctx, destX, seg.p1.screen.y, scale, box, view.time);
      }
    }
    // Fog wash on distant segments.
    if (seg.fog < 0.92 && seg.p1.screen.y < H) {
      ctx.globalAlpha = (1 - seg.fog) * 0.55;
      ctx.fillStyle = PALETTE.fog;
      ctx.fillRect(0, seg.p2.screen.y, W, seg.p1.screen.y - seg.p2.screen.y + 2);
      ctx.globalAlpha = 1;
    }
    for (const racer of race.racers) {
      if (racer.player) continue;
      const racerSeg = findSegment(track, racer.z);
      if (racerSeg !== seg) continue;
      const gap = gapAhead(track, position, racer.z);
      if (gap > ROAD.drawDistance * ROAD.segmentLength || gap < 60) continue;
      const pct = (racer.z % ROAD.segmentLength) / ROAD.segmentLength;
      const scale = seg.p1.screen.scale + (seg.p2.screen.scale - seg.p1.screen.scale) * pct;
      const destX = seg.p1.screen.x + (seg.p2.screen.x - seg.p1.screen.x) * pct
        + (scale * racer.offset * ROAD.roadWidth * W) / 2;
      const destY = seg.p1.screen.y + (seg.p2.screen.y - seg.p1.screen.y) * pct;
      const kartW = scale * 760 * W / 2;
      if (kartW < 6) continue;
      drawKart(ctx, destX, destY, kartW, racer, {
        lean: racer.steerVisual || 0, boost: racer.boost > 0,
        shield: racer.shield > 0, spin: racer.spin, time: view.time,
      });
      if (kartW > 54) {
        ctx.font = `bold ${Math.min(19, kartW * 0.17)}px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(16,20,36,0.72)';
        const label = racer.name;
        const tw = ctx.measureText(label).width + 16;
        roundRect(ctx, destX - tw / 2, destY - kartW * 0.82, tw, kartW * 0.24, 8); ctx.fill();
        ctx.fillStyle = PALETTE.text;
        ctx.textBaseline = 'middle';
        ctx.fillText(label, destX, destY - kartW * 0.7);
      }
    }
  }

  // The player's kart, big at the bottom, leaning and bouncing with speed.
  const speedPct = player.speed / 12000;
  const bounce = Math.sin(view.time * (18 + speedPct * 26)) * (1.5 + speedPct * 3.5) * (Math.abs(player.offset) > 1 ? 2.2 : 1);
  const kartW = 330;
  const kartX = W / 2 + (player.steerVisual || 0) * 16 + (player.driftDir || 0) * 22;
  const kartY = H - 26 + bounce;
  // Drift sparks.
  if (player.drift > 0) {
    const charged = player.drift >= 0.9;
    for (let i = 0; i < 26; i++) {
      const side = i % 2 ? -1 : 1;
      const px = kartX + side * kartW * 0.44 + (Math.random() - 0.5) * 60 - (player.driftDir || 1) * Math.random() * 90;
      const py = kartY - Math.random() * 26;
      ctx.fillStyle = charged ? '#6be7ff' : '#ffd98a';
      ctx.globalAlpha = 0.55 + Math.random() * 0.45;
      ctx.beginPath(); ctx.arc(px, py, 3.5 + Math.random() * 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(240,240,240,0.35)';
    ctx.lineWidth = 9; ctx.lineCap = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(kartX + side * kartW * 0.44, kartY - 8);
      ctx.quadraticCurveTo(kartX + side * kartW * 0.6 - (player.driftDir || 1) * 130, kartY + 16,
        kartX + side * kartW * 0.66 - (player.driftDir || 1) * 300, kartY + 30);
      ctx.stroke();
    }
  }
  drawKart(ctx, kartX, kartY, kartW, player, {
    lean: player.steerVisual || 0, boost: player.boost > 0,
    shield: player.shield > 0, spin: player.spin, time: view.time,
  });
  // Speed lines at boost.
  if (player.boost > 0) {
    ctx.strokeStyle = 'rgba(255,246,229,0.28)';
    ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2 + view.time * 2;
      const r1 = 330 + (i * 53) % 160;
      ctx.beginPath();
      ctx.moveTo(W / 2 + Math.cos(a) * r1, H / 2 + Math.sin(a) * r1 * 0.62);
      ctx.lineTo(W / 2 + Math.cos(a) * (r1 + 90), H / 2 + Math.sin(a) * (r1 + 90) * 0.62);
      ctx.stroke();
    }
  }
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = PALETTE.panel;
  roundRect(ctx, x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.55)';
  ctx.lineWidth = 2; ctx.stroke();
}

function drawMinimap(ctx, race, track) {
  const cx = W / 2, cy = 86, rx = 118, ry = 52;
  panel(ctx, cx - rx - 18, 16, (rx + 18) * 2, 142);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 15px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText('EMBER COAST CIRCUIT', cx, 40);
  const point = frac => {
    const a = frac * Math.PI * 2 - Math.PI / 2;
    return [cx + Math.cos(a) * rx + Math.sin(a * 3) * 14, cy + 12 + Math.sin(a) * ry];
  };
  ctx.strokeStyle = '#f4f1e6'; ctx.lineWidth = 9; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) { const [px, py] = point(i / 60); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.stroke();
  ctx.strokeStyle = '#4a4a55'; ctx.lineWidth = 5;
  ctx.beginPath();
  for (let i = 0; i <= 60; i++) { const [px, py] = point(i / 60); i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
  ctx.stroke();
  const [sx, sy] = point(0);
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(sx - 7, sy - 3, 14, 6);
  for (const racer of race.racers) {
    const [px, py] = point(racer.z / track.trackLength);
    ctx.fillStyle = racer.body;
    ctx.strokeStyle = racer.player ? '#ffffff' : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = racer.player ? 3 : 1.5;
    ctx.beginPath(); ctx.arc(px, py, racer.player ? 8 : 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }
}

export function drawHUD(ctx, race, track, view) {
  const player = race.racers[0];
  const place = placeOf(race, player);
  // Lap counter.
  panel(ctx, 22, 18, 216, 104);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillText('🏁 LAP', 42, 52);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `900 52px ${FONT}`;
  ctx.fillText(Math.max(1, Math.min(player.lap, LAPS)) + ' / ' + LAPS, 42, 106);
  // Position + time.
  panel(ctx, W - 238, 18, 216, 104);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 19px ${FONT}`;
  ctx.fillText('POSITION', W - 42, 52);
  ctx.fillStyle = place === 1 ? PALETTE.gold : PALETTE.text;
  ctx.font = `900 52px ${FONT}`;
  ctx.fillText(place + ordinal(place), W - 42, 106);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 21px ${FONT}`;
  ctx.fillText('⏱ ' + formatTime(race.time), W - 42, 152);
  drawMinimap(ctx, race, track);
  // Standings.
  panel(ctx, 22, 140, 196, 8 * 27 + 44);
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText('STANDINGS', 40, 168);
  standings(race).forEach((racer, i) => {
    const y = 196 + i * 27;
    ctx.fillStyle = racer.body;
    ctx.beginPath(); ctx.arc(52, y - 6, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = racer.player ? PALETTE.gold : PALETTE.text;
    ctx.font = `${racer.player ? '900' : 'bold'} 19px ${FONT}`;
    ctx.fillText((i + 1) + '. ' + racer.name, 70, y);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 15px ${FONT}`;
    ctx.textAlign = 'right';
    ctx.fillText('L' + Math.max(1, Math.min(racer.lap, LAPS)), 202, y);
    ctx.textAlign = 'left';
  });
  // Item slot.
  panel(ctx, 22, H - 158, 230, 136);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText('ITEM  [SPACE]', 42, H - 126);
  if (player.item) {
    const item = ITEMS[player.item];
    ctx.font = '54px serif';
    ctx.fillText(item.icon, 44, H - 62);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `900 20px ${FONT}`;
    ctx.fillText(item.label, 42, H - 34);
  } else {
    ctx.strokeStyle = 'rgba(207,214,234,0.5)';
    ctx.setLineDash([7, 7]); ctx.lineWidth = 2.5;
    roundRect(ctx, 46, H - 112, 72, 72, 14); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 17px ${FONT}`;
    ctx.fillText('Drive through', 132, H - 82);
    ctx.fillText('a ? box!', 132, H - 58);
  }
  if (player.shield > 0) {
    ctx.fillStyle = '#8cf0ff';
    ctx.font = `900 18px ${FONT}`;
    ctx.fillText('🫧 SHIELD ' + player.shield.toFixed(0) + 's', 42, H - 166);
  }
  // Speedometer.
  const kmh = Math.round(player.speed / 12000 * 148);
  panel(ctx, W - 252, H - 158, 230, 136);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 16px ${FONT}`;
  ctx.fillText('SPEED', W - 42, H - 126);
  ctx.fillStyle = player.boost > 0 ? PALETTE.accent : PALETTE.text;
  ctx.font = `900 64px ${FONT}`;
  ctx.fillText(String(kmh), W - 108, H - 58);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText('km/h', W - 42, H - 58);
  // Speed bar.
  ctx.fillStyle = 'rgba(207,214,234,0.25)';
  roundRect(ctx, W - 232, H - 44, 190, 14, 7); ctx.fill();
  ctx.fillStyle = player.boost > 0 ? PALETTE.accent : PALETTE.teal;
  roundRect(ctx, W - 232, H - 44, 190 * Math.min(1, player.speed / 17400), 14, 7); ctx.fill();
  // Drift meter.
  if (player.drift > 0 || player.boost > 0) {
    const cx = W / 2, cy = H - 286;
    panel(ctx, cx - 150, cy - 30, 300, 58);
    ctx.textAlign = 'center';
    ctx.fillStyle = player.boost > 0 ? PALETTE.accent : PALETTE.text;
    ctx.font = `900 21px ${FONT}`;
    ctx.fillText(player.boost > 0 ? '🔥 BOOST!' : player.drift >= 0.9 ? 'RELEASE SHIFT — BOOST READY!' : 'DRIFTING…', cx, cy - 2);
    ctx.fillStyle = 'rgba(207,214,234,0.3)';
    roundRect(ctx, cx - 128, cy + 8, 256, 12, 6); ctx.fill();
    ctx.fillStyle = player.drift >= 0.9 ? '#6be7ff' : PALETTE.gold;
    roundRect(ctx, cx - 128, cy + 8, 256 * Math.min(1, player.drift / 0.9), 12, 6); ctx.fill();
  }
  // Centre message.
  if (race.message && race.time < race.messageUntil && race.phase === 'racing') {
    ctx.textAlign = 'center';
    ctx.font = `900 44px ${FONT}`;
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(16,20,36,0.85)';
    ctx.strokeText(race.message, W / 2, 238);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillText(race.message, W / 2, 238);
  }
  void view;
}

function ordinal(n) { return n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'; }

export function drawTitle(ctx, race, best) {
  ctx.fillStyle = 'rgba(10,12,28,0.34)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = `900 104px ${FONT}`;
  ctx.lineWidth = 14; ctx.strokeStyle = 'rgba(16,20,36,0.9)';
  ctx.strokeText('🏮 LANTERN GP', W / 2, 150);
  const grad = ctx.createLinearGradient(0, 60, 0, 160);
  grad.addColorStop(0, '#fff3b0'); grad.addColorStop(0.55, '#ffc93c'); grad.addColorStop(1, '#ff7a45');
  ctx.fillStyle = grad;
  ctx.fillText('🏮 LANTERN GP', W / 2, 150);
  ctx.font = `bold 30px ${FONT}`;
  ctx.lineWidth = 7;
  ctx.strokeText('The Ember Coast Kart Cup — 8 karts · 3 laps · items · drift boost', W / 2, 202);
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('The Ember Coast Kart Cup — 8 karts · 3 laps · items · drift boost', W / 2, 202);
  // Grid legend: the eight racers in their colours.
  panel(ctx, W / 2 - 430, 228, 860, 108);
  race.racers.forEach((racer, i) => {
    const x = W / 2 - 386 + i * 104;
    drawKart(ctx, x, 302, 74, racer, { time: 0 });
    ctx.fillStyle = racer.player ? PALETTE.gold : PALETTE.text;
    ctx.font = `900 17px ${FONT}`;
    ctx.fillText(racer.name, x, 328);
  });
  // Controls.
  panel(ctx, W / 2 - 430, 346, 860, 180);
  ctx.fillStyle = PALETTE.text;
  ctx.font = `bold 25px ${FONT}`;
  const lines = [
    '⬆ / W  accelerate      ⬇ / S  brake      ⬅ ➡ / A D  steer',
    'SHIFT + steer  drift — release for a boost!',
    'SPACE  use item   ·   drive through ? boxes to grab one',
    'Pepper & magnet boost · bubble shields · ink spins the kart ahead',
    'P pause · M mute · mouse: hold left/right to steer',
  ];
  lines.forEach((line, i) => ctx.fillText(line, W / 2, 390 + i * 33));
  // Start button.
  const b = START_BUTTON;
  const bg = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  bg.addColorStop(0, '#ffb347'); bg.addColorStop(1, '#ff6b35');
  ctx.fillStyle = bg;
  roundRect(ctx, b.x, b.y, b.w, b.h, 18); ctx.fill();
  ctx.strokeStyle = '#fff6e5'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#2a1408';
  ctx.font = `900 34px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('▶  START RACE', W / 2, b.y + b.h / 2 + 2);
  ctx.textBaseline = 'alphabetic';
  if (best) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 21px ${FONT}`;
    ctx.fillText('Best finish: ' + best, W / 2, b.y + b.h + 38);
  }
}

export function drawCountdown(ctx, race) {
  const n = Math.ceil(race.countdown - 0.6);
  ctx.textAlign = 'center';
  // Start lights.
  panel(ctx, W / 2 - 150, 150, 300, 92);
  for (let i = 0; i < 3; i++) {
    const lit = race.countdown <= 3.6 - i;
    ctx.fillStyle = lit ? '#e5534b' : 'rgba(207,214,234,0.3)';
    ctx.beginPath(); ctx.arc(W / 2 - 84 + i * 84, 196, 30, 0, Math.PI * 2); ctx.fill();
    if (lit) {
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.beginPath(); ctx.arc(W / 2 - 94 + i * 84, 186, 10, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.font = `900 150px ${FONT}`;
  ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(16,20,36,0.9)';
  const label = n > 0 ? String(n) : 'GO!';
  ctx.strokeText(label, W / 2, 430);
  ctx.fillStyle = n > 0 ? PALETTE.gold : '#7ee787';
  ctx.fillText(label, W / 2, 430);
  ctx.font = `bold 28px ${FONT}`;
  ctx.lineWidth = 7;
  ctx.strokeText('On the grid — hold ⬆ and GO on green!', W / 2, 486);
  ctx.fillStyle = PALETTE.text;
  ctx.fillText('On the grid — hold ⬆ and GO on green!', W / 2, 486);
}

export function drawFinish(ctx, race) {
  ctx.fillStyle = 'rgba(10,12,28,0.45)';
  ctx.fillRect(0, 0, W, H);
  // Confetti.
  const cols = ['#ff7a45', '#2fd4c4', '#ffc93c', '#f472b6', '#fff6e5'];
  for (let i = 0; i < 110; i++) {
    ctx.fillStyle = cols[i % cols.length];
    const x = (i * 137) % W;
    const y = (i * 89) % 430;
    ctx.save(); ctx.translate(x, y); ctx.rotate(i * 0.7);
    ctx.fillRect(-7, -3, 14, 6);
    ctx.restore();
  }
  const playerPlace = race.results.findIndex(r => r.player) + 1;
  ctx.textAlign = 'center';
  ctx.font = `900 82px ${FONT}`;
  ctx.lineWidth = 13; ctx.strokeStyle = 'rgba(16,20,36,0.92)';
  const title = playerPlace === 1 ? '🏆 YOU WIN!' : '🏁 FINISH — ' + playerPlace + ordinal(playerPlace);
  ctx.strokeText(title, W / 2, 128);
  ctx.fillStyle = playerPlace === 1 ? PALETTE.gold : PALETTE.text;
  ctx.fillText(title, W / 2, 128);
  panel(ctx, W / 2 - 330, 162, 660, 8 * 44 + 66);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = `bold 20px ${FONT}`;
  ctx.fillText('EMBER COAST CUP — FINAL RESULTS · 3 LAPS', W / 2, 202);
  race.results.forEach((r, i) => {
    const y = 252 + i * 44;
    const racer = race.racers.find(k => k.name === r.name);
    if (r.player) {
      ctx.fillStyle = 'rgba(255,201,60,0.2)';
      roundRect(ctx, W / 2 - 306, y - 32, 612, 42, 10); ctx.fill();
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = i === 0 ? PALETTE.gold : PALETTE.text;
    ctx.font = `900 27px ${FONT}`;
    ctx.fillText((i + 1) + ordinal(i + 1), W / 2 - 286, y);
    if (racer) drawKart(ctx, W / 2 - 176, y + 4, 62, racer, { time: 0 });
    ctx.fillStyle = r.player ? PALETTE.gold : PALETTE.text;
    ctx.fillText(r.name + (r.player ? '  (you)' : ''), W / 2 - 128, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `bold 25px ${FONT}`;
    ctx.fillText(formatTime(r.time), W / 2 + 286, y);
    ctx.textAlign = 'center';
  });
  const b = AGAIN_BUTTON;
  const bg = ctx.createLinearGradient(0, b.y, 0, b.y + b.h);
  bg.addColorStop(0, '#ffb347'); bg.addColorStop(1, '#ff6b35');
  ctx.fillStyle = bg;
  roundRect(ctx, b.x, b.y, b.w, b.h, 16); ctx.fill();
  ctx.strokeStyle = '#fff6e5'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#2a1408';
  ctx.font = `900 29px ${FONT}`;
  ctx.textBaseline = 'middle';
  ctx.fillText('↻  RACE AGAIN  (ENTER)', W / 2, b.y + b.h / 2 + 2);
  ctx.textBaseline = 'alphabetic';
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(10,12,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.text;
  ctx.font = `900 64px ${FONT}`;
  ctx.fillText('⏸ PAUSED', W / 2, H / 2 - 10);
  ctx.font = `bold 26px ${FONT}`;
  ctx.fillStyle = PALETTE.muted;
  ctx.fillText('Press P to keep racing · R to restart', W / 2, H / 2 + 42);
}
