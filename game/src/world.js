// The race itself: grid, countdown, laps, checkpoints, positions, particles and skid marks.
// A lap only counts when the car crosses every checkpoint in order and then the start line,
// so cutting a corner or turning around can never fake a lap.
import { CAR, PALETTE, RACE, TRACK } from './config.js';
import { aiDrive, angleDiff, collideCars, createCar, stepCarPhysics } from './cars.js';
import { checkpointFractions, isOnTrack, pointAt } from './track.js';

export const PHASE_TITLE = 'title';
export const PHASE_COUNTDOWN = 'countdown';
export const PHASE_RACE = 'race';
export const PHASE_PAUSED = 'paused';
export const PHASE_FINISH = 'finish';

const CHECKPOINTS = checkpointFractions();
const START = TRACK.startFraction;

export function createRace(random) {
  const cars = [];
  const grid = [
    { name: 'YOU', color: PALETTE.player, isPlayer: true, lateral: -32 },
    { name: PALETTE.rivalNames[0], color: PALETTE.rivals[0], lateral: 32 },
    { name: PALETTE.rivalNames[1], color: PALETTE.rivals[1], lateral: -11 },
    { name: PALETTE.rivalNames[2], color: PALETTE.rivals[2], lateral: 11 },
  ];
  for (let i = 0; i < RACE.cars; i += 1) {
    const row = Math.floor(i / 2);
    const fraction = START - 0.008 - 0.02 * row - 0.004 * (i % 2);
    cars.push(createCar({ ...grid[i], fraction }));
  }
  return {
    random,
    cars,
    player: cars[0],
    phase: PHASE_TITLE,
    countdownMs: 0,
    raceMs: 0,
    raceStarted: false,
    bestLapMs: 0,
    skidMarks: [],
    particles: [],
    finishOrder: [],
    message: '',
    messageMs: 0,
  };
}

function lapTimeText(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const total = Math.floor(ms);
  const m = Math.floor(total / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const milli = total % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(milli).padStart(3, '0')}`;
}

/** Race position (1st-4th) from laps, then checkpoints, then distance along the loop. */
export function racePosition(race, car) {
  let pos = 1;
  for (const other of race.cars) {
    if (other === car) continue;
    const score = (c) => c.lap * 1000 + c.nextCheckpoint * 100 + c.fraction + (c.finished ? 10000 : 0);
    if (score(other) > score(car)) pos += 1;
  }
  return pos;
}

/** Advance one car through the checkpoints and across the start line; returns 'lap' on a lap.
 * `prevFraction` is the fraction before this step, so a crossing is a real crossing. */
export function advanceLapProgress(race, car, prevFraction, dt) {
  const prev = prevFraction;
  const cp = CHECKPOINTS[car.nextCheckpoint];
  let crossed = prev < cp && car.fraction >= cp;
  if (prev > 0.9 && car.fraction < 0.1) crossed = false; // wrapped past the line, not a checkpoint
  if (car.nextCheckpoint < CHECKPOINTS.length && crossed) car.nextCheckpoint += 1;
  // Crossed the start line only after every checkpoint: a full lap. A lap must also take
  // at least 8 s, so the grid rolling over the line at the green light can never count.
  const wrapped = prev > 0.85 && car.fraction < 0.15 && Math.abs(car.fraction - START) < 0.2;
  if (wrapped && car.nextCheckpoint >= CHECKPOINTS.length && race.raceMs - car.lapStart > 8000) {
    car.nextCheckpoint = 0;
    car.lap += 1;
    const lapMs = race.raceMs - car.lapStart;
    car.lapStart = race.raceMs;
    car.lastLapMs = lapMs;
    if (lapMs > 0 && (car.bestLapMs === 0 || lapMs < car.bestLapMs)) car.bestLapMs = lapMs;
    if (car.isPlayer && lapMs > 0 && (race.bestLapMs === 0 || lapMs < race.bestLapMs)) race.bestLapMs = lapMs;
    if (car.lap >= RACE.laps && !car.finished) {
      car.finished = true;
      car.finishMs = race.raceMs;
      race.finishOrder.push(car);
    }
    return 'lap';
  }
  return null;
}

function spawnParticles(race, car, dt) {
  const speed = car.speed;
  if (speed < 60) return;
  const behind = car.angle + Math.PI;
  const px = car.x + Math.cos(behind) * CAR.length * 0.5;
  const py = car.y + Math.sin(behind) * CAR.length * 0.5;
  const kind = car.offTrack ? 'dust' : car.drifting ? 'smoke' : 'exhaust';
  if (car.drifting || car.offTrack || race.random() < 0.35) {
    race.particles.push({
      x: px + (race.random() - 0.5) * 10,
      y: py + (race.random() - 0.5) * 10,
      vx: Math.cos(behind) * 40 + (race.random() - 0.5) * 30,
      vy: Math.sin(behind) * 40 + (race.random() - 0.5) * 30,
      life: 0.55,
      maxLife: 0.55,
      size: car.drifting ? 7 : 4,
      kind,
    });
  }
  if (race.particles.length > 240) race.particles.splice(0, race.particles.length - 240);
}

function stepParticles(race, dt) {
  for (const p of race.particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.life -= dt;
  }
  race.particles = race.particles.filter((p) => p.life > 0);
}

function addSkidMark(race, car) {
  if (!car.drifting && !car.offTrack) return;
  const back = car.angle + Math.PI;
  const side = Math.cos(car.angle + Math.PI / 2);
  const sideY = Math.sin(car.angle + Math.PI / 2);
  for (const s of [-1, 1]) {
    race.skidMarks.push({
      x: car.x + Math.cos(back) * 12 + side * s * 7,
      y: car.y + Math.sin(back) * 12 + sideY * s * 7,
      angle: car.angle,
      life: 3.5,
    });
  }
  if (race.skidMarks.length > 600) race.skidMarks.splice(0, race.skidMarks.length - 600);
}

/** Start the 3-2-1-GO countdown from the title screen. */
export function startCountdown(race) {
  race.phase = PHASE_COUNTDOWN;
  race.countdownMs = 3200;
  race.raceMs = 0;
  race.raceStarted = false;
  for (const car of race.cars) {
    car.lap = 0;
    car.nextCheckpoint = 0;
    car.lapStart = 0;
    car.finished = false;
  }
  race.finishOrder = [];
  race.skidMarks = [];
  race.particles = [];
}

/** One fixed simulation step. `drive` is the player's { throttle, steer }; AI drives itself. */
export function stepRace(race, drive, dt) {
  if (race.phase === PHASE_COUNTDOWN) {
    race.countdownMs -= dt * 1000;
    if (race.countdownMs <= 0) {
      race.phase = PHASE_RACE;
      race.raceStarted = true;
      race.raceMs = 0;
      for (const car of race.cars) car.lapStart = 0;
      race.message = 'GO!';
      race.messageMs = 900;
    }
    return;
  }
  if (race.phase !== PHASE_RACE) return;
  race.raceMs += dt * 1000;
  if (race.messageMs > 0) race.messageMs -= dt * 1000;

  for (const car of race.cars) {
    const input = car.isPlayer ? drive : aiDrive(car, race.player.fraction, dt);
    const prevFraction = car.fraction;
    stepCarPhysics(car, input, dt, isOnTrack(car.x, car.y));
    // A car that spun across the line backwards must not gain a lap: only forward progress counts.
    if (Math.abs(angleDiff(car.angle, Math.atan2(car.vy, car.vx))) < Math.PI / 2 || car.speed < 30) {
      advanceLapProgress(race, car, prevFraction, dt);
    } else {
      car.fraction = prevFraction;
    }
    spawnParticles(race, car, dt);
    addSkidMark(race, car);
  }
  for (let i = 0; i < race.cars.length; i += 1) {
    for (let j = i + 1; j < race.cars.length; j += 1) collideCars(race.cars[i], race.cars[j]);
  }
  stepParticles(race, dt);
  for (const mark of race.skidMarks) mark.life -= dt;
  race.skidMarks = race.skidMarks.filter((m) => m.life > 0);

  if (race.player.finished && race.phase === PHASE_RACE) {
    race.phase = PHASE_FINISH;
  }
}

export function formatLapTime(ms) {
  return lapTimeText(ms);
}

export function startLineSpot() {
  return pointAt(START, 0);
}
