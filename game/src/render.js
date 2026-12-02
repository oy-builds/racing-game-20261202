// NEON APEX rendering: one canvas, drawn in world space under a following
// camera. The city is dark blocks and lit windows, the track is asphalt with
// glowing neon edges, and the HUD is drawn on the same canvas so every
// screenshot shows the lap counter, speed and position at a glance.
import { TRACK_HALF, TRACK_WIDTH, mulberry32 } from './track.js';
import { CAR_LENGTH, CAR_WIDTH, speedKmh } from './car.js';
import { TOTAL_LAPS, SCREEN_TITLE, SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_FINISH, formatTime, playerPosition } from './game.js';

const ORDINALS = ['1st', '2nd', '3rd', '4th'];

/** Pre-compute the city's decoration once per track so frames stay cheap. */
export function buildCity(track) {
  const rand = mulberry32(20261202);
  const buildings = [];
  const dots = [];
  for (let i = 0; i < 260; i += 1) {
    const x = track.bounds.x + rand() * track.bounds.width;
    const y = track.bounds.y + rand() * track.bounds.height;
    let near = false;
    for (let s = 0; s < track.samples; s += 24) {
      const dx = track.centre[s][0] - x;
      const dy = track.centre[s][1] - y;
      if (dx * dx + dy * dy < (TRACK_HALF + 90) * (TRACK_HALF + 90)) { near = true; break; }
    }
    if (near) continue;
    buildings.push({ x, y, w: 40 + rand() * 110, h: 30 + rand() * 90, hue: rand() });
  }
  for (let i = 0; i < 700; i += 1) {
    dots.push({
      x: track.bounds.x + rand() * track.bounds.width,
      y: track.bounds.y + rand() * track.bounds.height,
      r: 1 + rand() * 2,
      a: 0.05 + rand() * 0.25,
    });
  }
  return { buildings, dots };
}

function drawTrack(ctx, race, city) {
  const { track } = race;
  const { centre, samples } = track;

  // City floor.
  ctx.fillStyle = '#070812';
  ctx.fillRect(track.bounds.x, track.bounds.y, track.bounds.width, track.bounds.height);
  for (const d of city.dots) {
    ctx.fillStyle = `rgba(120,160,255,${d.a})`;
    ctx.fillRect(d.x, d.y, d.r, d.r);
  }
  for (const b of city.buildings) {
    ctx.fillStyle = b.hue > 0.5 ? '#0d1024' : '#0b0e1e';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(70,90,180,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = 'rgba(255,214,90,0.5)';
    const cols = Math.floor(b.w / 22);
    const rows = Math.floor(b.h / 20);
    for (let cx = 0; cx < cols; cx += 1) {
      for (let cy = 0; cy < rows; cy += 1) {
        if ((cx * 7 + cy * 13 + Math.floor(b.x)) % 5 === 0) {
          ctx.fillRect(b.x + 6 + cx * 22, b.y + 6 + cy * 20, 8, 10);
        }
      }
    }
  }

  // Asphalt: a wide dark stroke, then a slightly narrower inner one.
  tracePath(ctx, centre, samples);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#101018';
  ctx.lineWidth = TRACK_WIDTH + 26;
  ctx.stroke();
  tracePath(ctx, centre, samples);
  ctx.strokeStyle = '#1b1b28';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();

  // Centre dashes.
  tracePath(ctx, centre, samples);
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 4;
  ctx.setLineDash([26, 34]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Neon edges: cyan on the inside, magenta on the outside.
  traceOffsetPath(ctx, centre, samples, track.heading, -TRACK_HALF + 4);
  ctx.strokeStyle = '#19e3ff';
  ctx.lineWidth = 5;
  ctx.shadowColor = '#19e3ff';
  ctx.shadowBlur = 18;
  ctx.stroke();
  traceOffsetPath(ctx, centre, samples, track.heading, TRACK_HALF - 4);
  ctx.strokeStyle = '#ff2e88';
  ctx.shadowColor = '#ff2e88';
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;

  drawStartLine(ctx, race);
}

function tracePath(ctx, centre, samples) {
  ctx.beginPath();
  ctx.moveTo(centre[0][0], centre[0][1]);
  for (let i = 1; i <= samples; i += 1) {
    const p = centre[i % samples];
    ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
}

function traceOffsetPath(ctx, centre, samples, heading, offset) {
  ctx.beginPath();
  for (let i = 0; i <= samples; i += 1) {
    const idx = i % samples;
    const p = centre[idx];
    const h = heading[idx];
    const x = p[0] - Math.sin(h) * offset;
    const y = p[1] + Math.cos(h) * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawStartLine(ctx, race) {
  const { track } = race;
  const p = track.centre[0];
  const h = track.heading[0];
  ctx.save();
  ctx.translate(p[0], p[1]);
  ctx.rotate(h);
  const rows = 2;
  const cols = Math.floor(TRACK_WIDTH / 14);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f2f2f2' : '#111111';
      ctx.fillRect(-7 + r * 14, -TRACK_HALF + c * 14, 14, 14);
    }
  }
  ctx.restore();
}

function drawCar(ctx, car, isPlayer) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Headlight cone.
  const grad = ctx.createLinearGradient(CAR_LENGTH / 2, 0, CAR_LENGTH / 2 + 150, 0);
  grad.addColorStop(0, 'rgba(255,240,170,0.20)');
  grad.addColorStop(1, 'rgba(255,240,170,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(CAR_LENGTH / 2, -6);
  ctx.lineTo(CAR_LENGTH / 2 + 150, -42);
  ctx.lineTo(CAR_LENGTH / 2 + 150, 42);
  ctx.lineTo(CAR_LENGTH / 2, 6);
  ctx.closePath();
  ctx.fill();
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  roundRect(ctx, -CAR_LENGTH / 2 + 2, -CAR_WIDTH / 2 + 3, CAR_LENGTH, CAR_WIDTH, 8);
  ctx.fill();
  // Body.
  ctx.fillStyle = car.color;
  roundRect(ctx, -CAR_LENGTH / 2, -CAR_WIDTH / 2, CAR_LENGTH, CAR_WIDTH, 8);
  ctx.fill();
  ctx.fillStyle = car.accent;
  roundRect(ctx, -CAR_LENGTH / 2 + 6, -CAR_WIDTH / 2 + 3, 12, CAR_WIDTH - 6, 4);
  ctx.fill();
  // Cockpit + nose stripe.
  ctx.fillStyle = '#0a0d18';
  roundRect(ctx, -4, -CAR_WIDTH / 2 + 5, 14, CAR_WIDTH - 10, 5);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(CAR_LENGTH / 2 - 8, -CAR_WIDTH / 2 + 4, 3, CAR_WIDTH - 8);
  // Wheels.
  ctx.fillStyle = '#05060a';
  ctx.fillRect(-CAR_LENGTH / 2 + 4, -CAR_WIDTH / 2 - 3, 10, 5);
  ctx.fillRect(-CAR_LENGTH / 2 + 4, CAR_WIDTH / 2 - 2, 10, 5);
  ctx.fillRect(CAR_LENGTH / 2 - 14, -CAR_WIDTH / 2 - 3, 10, 5);
  ctx.fillRect(CAR_LENGTH / 2 - 14, CAR_WIDTH / 2 - 2, 10, 5);
  ctx.restore();
  // Player marker: a white triangle floating above the car in world space,
  // pointing down at it, with the name above — never rotated with the car.
  if (isPlayer) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(car.x, car.y - CAR_WIDTH / 2 - 14);
    ctx.lineTo(car.x - 7, car.y - CAR_WIDTH / 2 - 26);
    ctx.lineTo(car.x + 7, car.y - CAR_WIDTH / 2 - 26);
    ctx.closePath();
    ctx.fill();
  }
  // Name tag.
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillText(car.name, car.x, car.y - CAR_WIDTH / 2 - 32);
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

function drawParticles(ctx, race) {
  for (const mark of race.skidMarks) {
    ctx.save();
    ctx.translate(mark.x, mark.y);
    ctx.rotate(mark.angle);
    ctx.fillStyle = `rgba(8,8,12,${Math.min(0.55, mark.life / 8)})`;
    ctx.fillRect(-14, -9, 28, 4);
    ctx.fillRect(-14, 5, 28, 4);
    ctx.restore();
  }
  for (const p of race.particles) {
    const a = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'smoke') {
      ctx.fillStyle = `rgba(200,205,220,${a * 0.35})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - a * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'dust') {
      ctx.fillStyle = `rgba(190,160,110,${a * 0.4})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * a, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(255,200,80,${a})`;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
  }
}

function drawMinimap(ctx, race, x, y, w, h) {
  const { track } = race;
  const scale = Math.min(w / track.bounds.width, h / track.bounds.height);
  const ox = x + (w - track.bounds.width * scale) / 2;
  const oy = y + (h - track.bounds.height * scale) / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(5,6,16,0.72)';
  roundRect(ctx, x - 8, y - 8, w + 16, h + 16, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,140,255,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  for (let i = 0; i <= track.samples; i += 1) {
    const p = track.centre[i % track.samples];
    const px = ox + (p[0] - track.bounds.x) * scale;
    const py = oy + (p[1] - track.bounds.y) * scale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.strokeStyle = '#3a4a8a';
  ctx.lineWidth = 5;
  ctx.stroke();
  for (const car of race.cars) {
    const px = ox + (car.x - track.bounds.x) * scale;
    const py = oy + (car.y - track.bounds.y) * scale;
    ctx.fillStyle = car.color;
    ctx.beginPath();
    ctx.arc(px, py, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.isPlayer) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHud(ctx, race, width, height) {
  const player = race.player;
  const pos = playerPosition(race);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // Top-left: position + lap.
  ctx.fillStyle = 'rgba(5,6,16,0.72)';
  roundRect(ctx, 16, 14, 250, 108, 12);
  ctx.fill();
  ctx.fillStyle = player.color;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillText(ORDINALS[pos - 1] ?? `${pos}th`, 30, 20);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)} / ${TOTAL_LAPS}`, 118, 30);
  ctx.fillStyle = '#9fb4ff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText(`LAP ${formatTime(race.raceTime - player.lapStart)}`, 30, 76);
  ctx.fillText(`BEST ${formatTime(player.bestLap)}`, 30, 98);

  // Top-right: speedometer.
  ctx.fillStyle = 'rgba(5,6,16,0.72)';
  roundRect(ctx, width - 236, 14, 220, 108, 12);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(String(speedKmh(player)), width - 40, 20);
  ctx.font = 'bold 16px system-ui, sans-serif';
  ctx.fillStyle = '#9fb4ff';
  ctx.fillText('km/h', width - 40, 78);
  const ratio = Math.min(1, Math.abs(player.speed) / 760);
  ctx.fillStyle = '#222a4a';
  roundRect(ctx, width - 220, 102, 188, 8, 4);
  ctx.fill();
  ctx.fillStyle = player.drifting ? '#ff2e88' : '#19e3ff';
  roundRect(ctx, width - 220, 102, 188 * ratio, 8, 4);
  ctx.fill();
  if (player.drifting) {
    ctx.fillStyle = '#ff2e88';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText('DRIFT!', width - 40, 96);
  }
  ctx.textAlign = 'left';

  // Bottom-right: minimap.
  drawMinimap(ctx, race, width - 236, height - 168, 220, 140);

  // Bottom-left: controls hint.
  ctx.fillStyle = 'rgba(5,6,16,0.55)';
  roundRect(ctx, 16, height - 46, 430, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#c8d2ff';
  ctx.font = '14px system-ui, sans-serif';
  ctx.fillText('W/↑ accelerate · S/↓ brake · A D steer · SPACE drift · R restart · M mute', 26, height - 38);

  // Centre message.
  if (race.message && race.raceTime < race.messageUntil) {
    ctx.font = 'bold 54px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = '#19e3ff';
    ctx.shadowBlur = 24;
    ctx.fillText(race.message, width / 2, height * 0.3);
    ctx.shadowBlur = 0;
    ctx.textAlign = 'left';
  }
}

function drawTitle(ctx, race, width, height) {
  ctx.fillStyle = 'rgba(4,5,14,0.62)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#19e3ff';
  ctx.font = 'bold 84px system-ui, sans-serif';
  ctx.shadowColor = '#19e3ff';
  ctx.shadowBlur = 32;
  ctx.fillText('NEON APEX', width / 2, height * 0.2);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ff2e88';
  ctx.font = 'bold 26px system-ui, sans-serif';
  ctx.fillText('MIDNIGHT CIRCUIT · 3 LAPS · 4 DRIVERS · DRIFT TO WIN', width / 2, height * 0.2 + 96);
  ctx.fillStyle = '#ffffff';
  ctx.font = '20px system-ui, sans-serif';
  ctx.fillText('Out-brake the pack into the hairpin. Hold the drift through the S-curves.', width / 2, height * 0.2 + 140);
  ctx.fillText('First across the line after 3 laps takes the crown.', width / 2, height * 0.2 + 170);

  // Start button.
  ctx.fillStyle = '#19e3ff';
  roundRect(ctx, width / 2 - 130, height * 0.58, 260, 64, 12);
  ctx.fill();
  ctx.fillStyle = '#04121a';
  ctx.font = 'bold 28px system-ui, sans-serif';
  ctx.fillText('START RACE', width / 2, height * 0.58 + 18);
  ctx.fillStyle = '#c8d2ff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('or press ENTER — W A S D to drive, SPACE to drift', width / 2, height * 0.58 + 92);
  ctx.textAlign = 'left';
}

function drawCountdown(ctx, race, width, height) {
  const step = Math.ceil(race.countdown);
  ctx.textAlign = 'center';
  // Lights.
  for (let i = 0; i < 3; i += 1) {
    const lit = step <= 3 - i;
    ctx.fillStyle = lit ? '#ff3b30' : '#3a2030';
    ctx.beginPath();
    ctx.arc(width / 2 - 70 + i * 70, height * 0.3, 26, 0, Math.PI * 2);
    ctx.fill();
    if (lit) {
      ctx.shadowColor = '#ff3b30';
      ctx.shadowBlur = 24;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 110px system-ui, sans-serif';
  ctx.fillText(step > 0 ? String(step) : 'GO!', width / 2, height * 0.42);
  ctx.font = 'bold 22px system-ui, sans-serif';
  ctx.fillStyle = '#9fb4ff';
  ctx.fillText('Hold W to launch — the pack will not wait', width / 2, height * 0.42 + 130);
  ctx.textAlign = 'left';
}

function drawFinish(ctx, race, width, height) {
  const player = race.player;
  const order = [...race.cars].sort((a, b) => (a.finishTime ?? Infinity) - (b.finishTime ?? Infinity));
  const pos = order.indexOf(player) + 1;
  ctx.fillStyle = 'rgba(4,5,14,0.86)';
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.fillStyle = pos === 1 ? '#ffd23e' : '#ffffff';
  ctx.font = 'bold 64px system-ui, sans-serif';
  ctx.shadowColor = pos === 1 ? '#ffd23e' : '#19e3ff';
  ctx.shadowBlur = 28;
  ctx.fillText(pos === 1 ? 'YOU WIN!' : `FINISHED ${ORDINALS[pos - 1].toUpperCase()}`, width / 2, height * 0.16);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText(`TOTAL ${formatTime(player.finishTime)}   ·   BEST LAP ${formatTime(player.bestLap)}`, width / 2, height * 0.16 + 84);
  ctx.font = '20px system-ui, sans-serif';
  order.forEach((car, i) => {
    ctx.fillStyle = car.color;
    ctx.fillText(`${ORDINALS[i]}  ${car.name}  —  ${formatTime(car.finishTime)}`, width / 2, height * 0.16 + 140 + i * 34);
  });
  ctx.fillStyle = '#19e3ff';
  roundRect(ctx, width / 2 - 130, height * 0.16 + 300, 260, 56, 12);
  ctx.fill();
  ctx.fillStyle = '#04121a';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.fillText('RACE AGAIN', width / 2, height * 0.16 + 317);
  ctx.fillStyle = '#c8d2ff';
  ctx.font = '16px system-ui, sans-serif';
  ctx.fillText('press R or click — the night is young', width / 2, height * 0.16 + 380);
  ctx.textAlign = 'left';
}

/** Draw one frame of the race at the canvas's current size. */
export function renderRace(ctx, race, city, width, height) {
  const camX = race.camera.x - width / 2;
  const camY = race.camera.y - height / 2;
  // Speed shake: the faster the player, the more the frame trembles.
  const speedRatio = Math.min(1, Math.abs(race.player.speed) / 760);
  const shake = race.screen === SCREEN_RACE ? speedRatio * speedRatio * 3 : 0;
  const jx = shake ? (Math.random() - 0.5) * shake : 0;
  const jy = shake ? (Math.random() - 0.5) * shake : 0;

  ctx.save();
  ctx.translate(-camX + jx, -camY + jy);
  drawTrack(ctx, race, city);
  drawParticles(ctx, race);
  const sorted = [...race.cars].sort((a, b) => (a.isPlayer ? 1 : 0) - (b.isPlayer ? 1 : 0));
  for (const car of sorted) drawCar(ctx, car, car.isPlayer);
  ctx.restore();

  if (race.screen === SCREEN_TITLE) drawTitle(ctx, race, width, height);
  else if (race.screen === SCREEN_COUNTDOWN) drawCountdown(ctx, race, width, height);
  else if (race.screen === SCREEN_FINISH) drawFinish(ctx, race, width, height);
  if (race.screen === SCREEN_RACE || race.screen === SCREEN_COUNTDOWN) drawHud(ctx, race, width, height);
}
