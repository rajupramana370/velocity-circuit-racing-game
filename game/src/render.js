// Everything the player sees: the circuit, the cars, the HUD and the screens.
// The world is drawn in a fixed 1280x720 frame with a small camera nudge that follows the
// player car and a speed zoom, so the track stays recognisable while motion still reads.
import { CAR, FONT, PALETTE, RACE, TRACK, VIEW } from './config.js';
import { CENTRELINE, pointAt } from './track.js';
import { PHASE_COUNTDOWN, PHASE_FINISH, PHASE_PAUSED, PHASE_RACE, PHASE_TITLE, formatLapTime, racePosition } from './world.js';

export const SCREEN_TITLE = PHASE_TITLE;
export const SCREEN_PLAY = PHASE_RACE;
export const SCREEN_PAUSED = PHASE_PAUSED;
export const SCREEN_OVER = PHASE_FINISH;

/** Deterministic decoration: trees, grandstand and tyre stacks placed once, off the asphalt. */
function buildDecor(random) {
  const trees = [];
  const stacks = [];
  for (let i = 0; i < 90; i += 1) {
    const x = 30 + random() * (VIEW.width - 60);
    const y = 30 + random() * (VIEW.height - 60);
    let onRoad = false;
    for (const p of CENTRELINE.points) {
      if (Math.hypot(p.x - x, p.y - y) < TRACK.width / 2 + 26) {
        onRoad = true;
        break;
      }
    }
    if (onRoad) continue;
    trees.push({ x, y, r: 9 + random() * 9 });
    if (random() < 0.12) stacks.push({ x: x + 24, y: y + 10 });
  }
  return { trees, stacks };
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const decor = buildDecor(mulberry(20261202));
  let camX = 0;
  let camY = 0;
  let zoom = 1;

  function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function drawTrackBase() {
    // Grass with mowing stripes.
    ctx.fillStyle = PALETTE.grassLight;
    ctx.fillRect(-80, -80, VIEW.width + 160, VIEW.height + 160);
    ctx.fillStyle = PALETTE.grassDark;
    for (let i = 0; i < 9; i += 1) {
      if (i % 2 === 0) ctx.fillRect(-80, i * 90, VIEW.width + 160, 45);
    }
    // A lake in the infield, top right of the loop.
    ctx.fillStyle = PALETTE.water;
    ctx.beginPath();
    ctx.ellipse(880, 380, 62, 34, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.ellipse(868, 372, 30, 12, 0.4, 0, Math.PI * 2);
    ctx.fill();

    const pts = CENTRELINE.points;
    // Run-off ring outside the asphalt (a wide stroke along the centreline, never a fill:
    // filling the closed loop would paint the whole infield).
    drawPolyline(pts, TRACK.width + 36, PALETTE.runoff);
    // Asphalt.
    drawPolyline(pts, TRACK.width, PALETTE.asphalt);
    // Centre dashes.
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([22, 26]);
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    ctx.stroke();
    ctx.setLineDash([]);
    // Grandstand along the bottom straight.
    drawGrandstand();
    // Trees and tyre stacks.
    for (const t of decor.trees) drawTree(t);
    for (const s of decor.stacks) drawTyreStack(s);
    drawStartLine();
  }

  function drawPolyline(pts, width, fill, stroke, lineWidth, open) {
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    if (fill) {
      // A wide round-joined stroke along the centreline draws the road ring; never fill,
      // or the closed loop would paint the whole infield.
      ctx.strokeStyle = fill;
      ctx.lineWidth = width;
      ctx.lineJoin = 'round';
      ctx.stroke();
    }
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lineWidth;
      ctx.setLineDash([14, 14]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawKerbs(pts) {
    // Kerb dashes where the track curves hardest: sample curvature from heading changes.
    for (let i = 0; i < pts.length; i += 8) {
      const a = pts[i].angle;
      const b = pts[(i + 14) % pts.length].angle;
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      if (Math.abs(d) < 0.22) continue;
      const p = pts[i];
      const nx = Math.cos(p.angle + Math.PI / 2);
      const ny = Math.sin(p.angle + Math.PI / 2);
      const side = d > 0 ? 1 : -1;
      const cx = p.x + nx * side * (TRACK.width / 2 - 2);
      const cy = p.y + ny * side * (TRACK.width / 2 - 2);
      ctx.fillStyle = Math.floor(i / 8) % 2 === 0 ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(p.angle);
      ctx.fillRect(-9, -7, 18, 14);
      ctx.restore();
    }
  }

  function drawGrandstand() {
    ctx.save();
    ctx.translate(640, 568);
    ctx.fillStyle = PALETTE.grandstand;
    ctx.fillRect(-190, -6, 380, 22);
    ctx.fillStyle = PALETTE.grandstandRoof;
    ctx.fillRect(-200, -16, 400, 12);
    ctx.fillStyle = '#f2f5f7';
    ctx.font = `bold 13px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('VELOCITY CIRCUIT  •  MAIN GRANDSTAND', 0, 12);
    // Crowd dots.
    const cols = ['#ffcf2e', '#e5484d', '#3f8cff', '#f2f5f7', '#2fbf71'];
    for (let i = 0; i < 60; i += 1) {
      ctx.fillStyle = cols[i % cols.length];
      ctx.beginPath();
      ctx.arc(-180 + i * 6.2, -2 + (i % 3) * 4, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawTree(t) {
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(t.x + 4, t.y + 5, t.r, t.r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = t.r > 14 ? PALETTE.tree : PALETTE.treeDark;
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTyreStack(s) {
    ctx.fillStyle = '#22252b';
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(s.x, s.y + i * 3, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#4a4f58';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  function drawStartLine() {
    const p = pointAt(0, 0);
    const w = TRACK.width / 2;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    // Chequered line across the asphalt.
    const cell = 9.5;
    for (let row = 0; row < 2; row += 1) {
      for (let col = 0; col < 12; col += 1) {
        ctx.fillStyle = (row + col) % 2 === 0 ? '#111' : '#fff';
        ctx.fillRect(-w + col * cell, -7 + row * 7, cell, 7);
      }
    }
    // Gantry posts and banner.
    ctx.fillStyle = '#22252b';
    ctx.fillRect(-w - 4, -34, 6, 30);
    ctx.fillRect(w - 2, -34, 6, 30);
    ctx.fillStyle = PALETTE.gold;
    ctx.fillRect(-w - 4, -40, TRACK.width + 8, 8);
    ctx.fillStyle = '#111';
    ctx.font = `bold 7px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('START / FINISH', 0, -33);
    ctx.restore();
  }

  function drawCar(car) {
    ctx.save();
    ctx.translate(car.x, car.y);
    // Shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(2, 4, CAR.length * 0.55, CAR.width * 0.62, car.angle, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(car.angle);
    // Body: rounded silhouette with nose, cockpit, wing and number.
    ctx.fillStyle = car.color;
    roundRect(-CAR.length / 2, -CAR.width / 2, CAR.length, CAR.width, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    roundRect(-CAR.length / 2 + 2, -CAR.width / 2 + 2, CAR.length - 4, 5, 3);
    ctx.fill();
    // Rear wing.
    ctx.fillStyle = '#1d2026';
    ctx.fillRect(-CAR.length / 2 - 3, -CAR.width / 2 - 2, 5, CAR.width + 4);
    // Cockpit and helmet.
    ctx.fillStyle = '#1d2026';
    roundRect(-4, -6, 12, 12, 4);
    ctx.fill();
    ctx.fillStyle = car.isPlayer ? '#fff' : '#dfe6ec';
    ctx.beginPath();
    ctx.arc(3, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    // Headlights and number.
    ctx.fillStyle = '#fff8c9';
    ctx.fillRect(CAR.length / 2 - 2, -CAR.width / 2 + 2, 2, 4);
    ctx.fillRect(CAR.length / 2 - 2, CAR.width / 2 - 6, 2, 4);
    ctx.fillStyle = car.isPlayer ? '#111' : 'rgba(255,255,255,0.92)';
    ctx.font = `bold 10px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(car.isPlayer ? '1' : car.name[0], -10, 0);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    // Name tag above the car.
    ctx.fillStyle = 'rgba(12,16,24,0.75)';
    const label = car.name;
    ctx.font = `bold 11px ${FONT}`;
    const lw = ctx.measureText(label).width + 10;
    roundRect(car.x - lw / 2, car.y - 34, lw, 15, 4);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.fillText(label, car.x, car.y - 23);
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawParticles(race) {
    for (const p of race.particles) {
      const a = Math.max(0, p.life / p.maxLife) * (p.kind === 'smoke' ? 0.4 : 0.55);
      ctx.fillStyle = p.kind === 'dust' ? `rgba(201,180,88,${a})` : p.kind === 'smoke' ? `rgba(230,230,230,${a})` : `rgba(120,120,120,${a})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - p.life / p.maxLife), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawSkidMarks(race) {
    ctx.fillStyle = 'rgba(20,20,22,0.4)';
    for (const m of race.skidMarks) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.5, m.life / 3.5) * 0.8;
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.fillRect(-7, -2.5, 14, 5);
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function drawHud(race, best) {
    const p = race.player;
    const pos = racePosition(race, p);
    const lap = Math.min(p.lap + 1, RACE.laps);
    const kmh = Math.round(p.speed * 0.55);
    ctx.save();
    // Top bar.
    ctx.fillStyle = PALETTE.panel;
    ctx.fillRect(0, 0, VIEW.width, 58);
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 58.5);
    ctx.lineTo(VIEW.width, 58.5);
    ctx.stroke();
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText('VELOCITY CIRCUIT', 16, 26);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `13px ${FONT}`;
    ctx.fillText('3 LAPS  •  4 CARS  •  ARROWS / WASD', 16, 46);

    // Lap counter.
    const shownCheckpoints = race.phase === PHASE_FINISH ? 8 : p.nextCheckpoint;
    hudCell(300, `LAP ${lap}/${RACE.laps}`, `${shownCheckpoints}/8 CHECKPOINTS`);
    // Speed.
    const speedNote = race.phase !== PHASE_RACE ? 'SPEED' : p.offTrack ? 'OFF TRACK — SLOW!' : p.drifting ? 'DRIFT!' : 'SPEED';
    hudCell(480, `${kmh} km/h`, speedNote);
    // Timer.
    hudCell(660, formatLapTime(race.raceMs), 'RACE TIME');
    // Best lap.
    const bestLap = race.bestLapMs || best;
    hudCell(840, formatLapTime(bestLap), 'BEST LAP');
    // Position.
    const suffix = pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th';
    ctx.fillStyle = pos === 1 ? PALETTE.gold : PALETTE.text;
    ctx.font = `bold 26px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(`${pos}${suffix}`, 1085, 30);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `12px ${FONT}`;
    ctx.fillText('POSITION', 1085, 48);

    // Minimap, bottom right.
    drawMinimap(race);
    // Speed bar under the top bar, right side.
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(980, 62, 220, 6);
    ctx.fillStyle = kmh > 200 ? '#e5484d' : PALETTE.gold;
    ctx.fillRect(980, 62, 220 * Math.min(1, kmh / 260), 6);
    ctx.restore();
  }

  function hudCell(x, big, small) {
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.text;
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText(big, x, 28);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `11px ${FONT}`;
    ctx.fillText(small, x, 47);
  }

  function drawMinimap(race) {
    const mw = 190;
    const mh = 118;
    const mx = VIEW.width - mw - 14;
    const my = VIEW.height - mh - 14;
    ctx.fillStyle = PALETTE.panel;
    ctx.beginPath();
    ctx.roundRect(mx, my, mw, mh, 8);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.stroke();
    ctx.save();
    ctx.translate(mx + 12, my + 10);
    const sx = (mw - 24) / VIEW.width;
    const sy = (mh - 24) / VIEW.height;
    ctx.strokeStyle = '#5a636e';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    CENTRELINE.points.forEach((p, i) => {
      const x = p.x * sx;
      const y = p.y * sy;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(car.x * sx, car.y * sy, car.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `10px ${FONT}`;
    ctx.textAlign = 'left';
    ctx.fillText('TRACK MAP', mx + 10, my + 12);
  }

  function drawCountdown(race) {
    const n = Math.ceil(race.countdownMs / 1000);
    const label = race.countdownMs <= 0 ? 'GO!' : String(Math.max(1, n - 1));
    // Dim the track slightly, then a huge number in the middle.
    ctx.fillStyle = 'rgba(8,10,14,0.35)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = label === 'GO!' ? '#2fbf71' : PALETTE.gold;
    ctx.font = `bold 150px ${FONT}`;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 24;
    ctx.fillText(label, VIEW.width / 2, VIEW.height / 2 + 50);
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff';
    ctx.font = `bold 26px ${FONT}`;
    ctx.fillText('GET READY — HOLD ↑ TO LAUNCH', VIEW.width / 2, VIEW.height / 2 + 110);
  }

  function drawTitle(race, best) {
    ctx.fillStyle = 'rgba(8,10,14,0.55)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText('MAKE.FUN  •  BEST RACING GAME', VIEW.width / 2, 150);
    ctx.fillStyle = '#fff';
    ctx.font = `bold 84px ${FONT}`;
    ctx.fillText('VELOCITY', VIEW.width / 2, 240);
    ctx.fillText('CIRCUIT', VIEW.width / 2, 325);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `20px ${FONT}`;
    ctx.fillText('3 laps. 4 cars. One chequered flag. Brake late, drift the hairpin, win.', VIEW.width / 2, 372);
    ctx.fillStyle = '#2fbf71';
    ctx.font = `bold 24px ${FONT}`;
    ctx.fillText('▶  CLICK START OR PRESS ENTER', VIEW.width / 2, 430);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `17px ${FONT}`;
    ctx.fillText('↑ / W accelerate    ↓ / S brake & reverse    ← → / A D steer    P pause    R restart', VIEW.width / 2, 480);
    ctx.fillText('Hit every checkpoint — laps only count on the full circuit. Grass slows you down.', VIEW.width / 2, 508);
    if (best > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.font = `bold 18px ${FONT}`;
      ctx.fillText(`BEST LAP: ${formatLapTime(best)}`, VIEW.width / 2, 548);
    }
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `14px ${FONT}`;
    ctx.fillText('You are the yellow car. Rosa, Kai and Milo are out to beat you.', VIEW.width / 2, 580);
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(8,10,14,0.6)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = `bold 64px ${FONT}`;
    ctx.fillText('PAUSED', VIEW.width / 2, 340);
    ctx.font = `20px ${FONT}`;
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText('P / Esc to resume  •  R to restart  •  Enter to go back to the title', VIEW.width / 2, 390);
  }

  function drawFinish(race) {
    ctx.fillStyle = 'rgba(8,10,14,0.72)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const order = [...race.cars].sort((a, b) => (a.finishMs || Infinity) - (b.finishMs || Infinity));
    const playerPos = racePosition(race, race.player);
    ctx.textAlign = 'center';
    ctx.fillStyle = playerPos === 1 ? PALETTE.gold : '#fff';
    ctx.font = `bold 58px ${FONT}`;
    ctx.fillText(playerPos === 1 ? '🏁 YOU WIN!' : `FINISH — ${playerPos}${playerPos === 2 ? 'nd' : playerPos === 3 ? 'rd' : 'th'} PLACE`, VIEW.width / 2, 150);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `19px ${FONT}`;
    ctx.fillText(`Race time ${formatLapTime(race.player.finishMs)}  •  Best lap ${formatLapTime(race.bestLapMs || race.player.bestLapMs)}`, VIEW.width / 2, 190);
    // Results table.
    const tableX = VIEW.width / 2 - 260;
    ctx.textAlign = 'left';
    order.forEach((car, i) => {
      const y = 250 + i * 52;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)';
      ctx.beginPath();
      ctx.roundRect(tableX, y - 30, 520, 44, 8);
      ctx.fill();
      ctx.fillStyle = car.color;
      ctx.beginPath();
      ctx.arc(tableX + 24, y - 8, 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = `bold 20px ${FONT}`;
      ctx.fillText(`${i + 1}.  ${car.name}${car.isPlayer ? '  (YOU)' : ''}`, tableX + 44, y - 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.muted;
      ctx.font = `18px ${FONT}`;
      ctx.fillText(car.finished ? formatLapTime(car.finishMs) : '—', tableX + 500, y - 2);
      ctx.textAlign = 'left';
    });
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2fbf71';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText('PRESS R OR CLICK TO RACE AGAIN', VIEW.width / 2, 500);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `16px ${FONT}`;
    ctx.fillText('Enter returns to the title screen.', VIEW.width / 2, 532);
  }

  function drawMessage(race) {
    if (race.messageMs <= 0 || !race.message) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, race.messageMs / 400);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#2fbf71';
    ctx.font = `bold 72px ${FONT}`;
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 18;
    ctx.fillText(race.message, VIEW.width / 2, 200);
    ctx.restore();
  }

  function drawOffTrackWarning(race) {
    if (!race.player.offTrack || race.phase !== PHASE_RACE) return;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e5484d';
    ctx.font = `bold 22px ${FONT}`;
    ctx.fillText('⚠ OFF TRACK — BACK ON THE ASPHALT!', VIEW.width / 2, 96);
  }

  /** Paint one frame. `screen` is the phase; `best` is the stored best lap in ms. */
  function draw(race, screen, best) {
    const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    const ox = (canvas.width - VIEW.width * scale) / 2;
    const oy = (canvas.height - VIEW.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0e13';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    // Camera: ease toward the player, zoom in slightly with speed.
    const p = race.player;
    const targetZoom = 1 + Math.min(0.06, p.speed / CAR.topSpeed * 0.06);
    zoom += (targetZoom - zoom) * 0.05;
    const tx = (p.x - VIEW.width / 2) * 0.05;
    const ty = (p.y - VIEW.height / 2) * 0.05;
    camX += (tx - camX) * 0.06;
    camY += (ty - camY) * 0.06;
    ctx.setTransform(scale * zoom, 0, 0, scale * zoom, ox - camX * scale, oy - camY * scale);
    drawTrackBase();
    drawSkidMarks(race);
    drawParticles(race);
    // Draw the cars furthest along last so the leader is never hidden.
    const sorted = [...race.cars].sort((a, b) => a.fraction - b.fraction);
    for (const car of sorted) drawCar(car);
    // HUD and screens live in screen space, not world space.
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    if (screen === PHASE_TITLE) {
      drawHud(race, best);
      drawTitle(race, best);
    } else if (screen === PHASE_COUNTDOWN) {
      drawHud(race, best);
      drawCountdown(race);
    } else if (screen === PHASE_RACE) {
      drawHud(race, best);
      drawOffTrackWarning(race);
      drawMessage(race);
    } else if (screen === PHASE_PAUSED) {
      drawHud(race, best);
      drawPaused();
    } else if (screen === PHASE_FINISH) {
      drawHud(race, best);
      drawFinish(race);
    }
  }

  return { draw };
}
