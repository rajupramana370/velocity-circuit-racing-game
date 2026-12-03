// Cars: one shared physics model for the player and the three AI rivals, plus the AI driver.
// Handling is arcade with a drift feel: the car steers toward its heading, velocity lags behind
// it, and hard steering at speed breaks the rear loose, leaving skid marks (see world.js).
import { AI, CAR, RACE } from './config.js';
import { CENTRELINE, curvatureAt, nearestSample, pointAt } from './track.js';

export function createCar({ name, color, isPlayer, fraction, lateral }) {
  const spot = pointAt(fraction, lateral);
  return {
    name,
    color,
    isPlayer: Boolean(isPlayer),
    x: spot.x,
    y: spot.y,
    angle: spot.angle,
    speed: 0,
    // Velocity kept as a vector so drift (heading vs travel direction) reads in the render.
    vx: 0,
    vy: 0,
    steer: 0,
    fraction: ((fraction % 1) + 1) % 1,
    lap: 0,
    nextCheckpoint: 0,
    lapStart: 0,
    lastLapMs: 0,
    bestLapMs: 0,
    finished: false,
    finishMs: 0,
    offTrack: false,
    drifting: false,
    throttle: 0,
    lateral,
    aiTargetSpeed: 0,
  };
}

/** Normalise an angle into (-PI, PI]. */
export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Advance one car a fixed step. `drive` is { throttle: -1..1, steer: -1..1 } where throttle 1
 * is the accelerator, -1 is brake/reverse, and steer -1 is left. Steering authority falls with
 * speed; grip pulls velocity back toward the heading; off-track grip and drag punish the grass.
 */
export function stepCarPhysics(car, drive, dt, onTrack) {
  const speed = Math.hypot(car.vx, car.vy);
  const forward = Math.cos(car.angle) * car.vx + Math.sin(car.angle) * car.vy;
  const steerRate = CAR.steerLow + (CAR.steerHigh - CAR.steerLow) * clamp(speed / CAR.topSpeed, 0, 1);
  const targetSteer = drive.steer * steerRate * clamp(speed / 60, 0, 1) * (forward < 0 ? -1 : 1);
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 10);
  car.angle += car.steer * dt * clamp(Math.abs(forward) / 120 + 0.35, 0, 1.15);

  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  if (drive.throttle > 0) {
    car.vx += fx * CAR.accel * drive.throttle * dt * (1 - clamp(speed / CAR.topSpeed, 0, 1) * 0.85);
    car.vy += fy * CAR.accel * drive.throttle * dt * (1 - clamp(speed / CAR.topSpeed, 0, 1) * 0.85);
  } else if (drive.throttle < 0) {
    if (forward > 20) {
      car.vx -= fx * CAR.brake * dt;
      car.vy -= fy * CAR.brake * dt;
    } else {
      car.vx += fx * CAR.accel * 0.45 * drive.throttle * dt;
      car.vy += fy * CAR.accel * 0.45 * drive.throttle * dt;
    }
  }
  // Drag and rolling resistance, heavier on the grass.
  const drag = onTrack ? 0.12 : CAR.offTrackDrag;
  car.vx *= Math.max(0, 1 - drag * dt);
  car.vy *= Math.max(0, 1 - drag * dt);
  // Grip: velocity eases toward the heading. Less grip off-track, and a hard steer at speed
  // deliberately leaves slip behind, which is the drift the renderer draws as skid marks.
  const grip = onTrack ? CAR.grip : CAR.offTrackGrip;
  const slip = Math.abs(angleDiff(Math.atan2(car.vy, car.vx), car.angle));
  const gripNow = grip * (speed > 260 && Math.abs(drive.steer) > 0.7 ? 0.45 : 1);
  const fwdSpeed = fx * car.vx + fy * car.vy;
  const latX = car.vx - fx * fwdSpeed;
  const latY = car.vy - fy * fwdSpeed;
  const keep = Math.max(0, 1 - gripNow * dt);
  car.vx = fx * fwdSpeed + latX * keep;
  car.vy = fy * fwdSpeed + latY * keep;
  car.drifting = speed > 200 && slip > 0.22 && Math.abs(drive.steer) > 0.4;
  car.offTrack = !onTrack;

  car.x += car.vx * dt;
  car.y += car.vy * dt;
  const near = nearestSample(car.x, car.y);
  car.fraction = near.fraction;
  car.speed = Math.hypot(car.vx, car.vy);
  return car;
}

/**
 * The AI driver: aim at a point ahead on the centreline (its own racing line, offset
 * sideways per car), brake for the corner ahead, and rubber-band gently toward the player
 * so the field stays close for the whole race instead of spreading out.
 */
export function aiDrive(car, playerFraction, dt) {
  // Look only a short way ahead: aiming far across a twisty track cuts the chord and
  // drives the car off the road at the next kink.
  const ahead = pointAt(car.fraction + AI.lookAhead / CENTRELINE.length, car.lateral);
  const targetAngle = Math.atan2(ahead.y - car.y, ahead.x - car.x);
  const steer = clamp(angleDiff(targetAngle, car.angle) * 1.5, -1, 1);
  // Brake for the corner ahead, not the one the car is already in.
  const corner = curvatureAt(car.fraction + 0.05, 0.04);
  let target = CAR.topSpeed * (1 - Math.min(0.58, corner * 0.55));
  target *= 0.97 + (car.aiTargetSpeed % 0.06);
  // Rubber-band: a rival behind the player gets a little more pace, one ahead a little less.
  let gap = playerFraction - car.fraction;
  if (gap > 0.5) gap -= 1;
  if (gap < -0.5) gap += 1;
  target += clamp(gap, -1, 1) * AI.rubberBand;
  car.aiTargetSpeed = target;
  const throttle = car.speed < target ? 1 : car.speed > target + 60 ? -1 : 0;
  return { throttle, steer };
}

/** Push two overlapping cars apart so a bump costs speed instead of passing through. */
export function collideCars(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = 30;
  if (dist === 0 || dist >= min) return;
  const push = (min - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const damp = 0.82;
  a.vx *= damp;
  a.vy *= damp;
  b.vx *= damp;
  b.vy *= damp;
}

export { RACE };
