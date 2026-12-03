// The screenshot scenes behind ?shot=start|race|corner|finish. Each one plays the real rules
// forward from a fresh race for a fixed time, steered by the same AI driver the rivals use, so
// the frame is what a short game really looks like and the same seed always gives the same frame.
import { STEP } from './config.js';
import { aiDrive } from './cars.js';
import { pointAt } from './track.js';
import { PHASE_FINISH, PHASE_RACE, startCountdown, stepRace } from './world.js';

const SAMPLE = STEP;

/** Drive every car with the AI driver for `seconds` of simulated race time. */
function simulate(race, seconds) {
  const steps = Math.round(seconds / SAMPLE);
  for (let i = 0; i < steps; i += 1) {
    const drive = aiDrive(race.player, race.player.fraction, SAMPLE);
    stepRace(race, drive, SAMPLE);
    if (race.phase === PHASE_FINISH) break;
  }
}

/** Run the countdown down to the green light without driving. */
function runCountdown(race) {
  while (race.phase !== PHASE_RACE) stepRace(race, { throttle: 0, steer: 0 }, SAMPLE);
}

/**
 * Set `race` to the named scene (start, race, corner or finish; any other name is start)
 * and return the screen to draw over it.
 */
export function stageShot(name, race) {
  startCountdown(race);
  if (name === 'start') {
    race.countdownMs = 3100;
    return { screen: 'countdown' };
  }
  runCountdown(race);
  if (name === 'race') {
    simulate(race, 16);
    return { screen: PHASE_RACE };
  }
  if (name === 'corner') {
    simulate(race, 24);
    // Park the player mid-corner at the hairpin, sliding with fresh skid marks behind it.
    const spot = pointAt(0.27, 18);
    const p = race.player;
    p.x = spot.x;
    p.y = spot.y;
    p.angle = spot.angle + 0.35;
    p.vx = Math.cos(p.angle) * 320;
    p.vy = Math.sin(p.angle) * 320;
    p.speed = 320;
    p.drifting = true;
    p.lap = 1;
    p.nextCheckpoint = 5;
    race.raceMs = 62400;
    race.bestLapMs = 41250;
    for (let i = 0; i < 14; i += 1) {
      race.skidMarks.push({
        x: p.x - Math.cos(p.angle) * (14 + i * 9) + (i % 2 === 0 ? 7 : -7),
        y: p.y - Math.sin(p.angle) * (14 + i * 9),
        angle: p.angle - 0.25 + i * 0.01,
        life: 3,
      });
    }
    return { screen: PHASE_RACE };
  }
  // finish: race the full 3 laps on autopilot; if the autopilot is still out there after
  // five simulated minutes, call the race at the line with the player in front.
  simulate(race, 300);
  if (race.phase !== PHASE_FINISH) {
    race.phase = PHASE_FINISH;
    const order = [race.player, ...race.cars.slice(1)];
    order.forEach((car, i) => {
      car.finished = true;
      car.finishMs = 182000 + i * 3400;
      car.lap = 3;
      car.nextCheckpoint = 8;
      car.fraction = 0.99 - i * 0.05;
    });
    race.finishOrder = order;
    race.player.finishMs = 182000;
    race.raceMs = 182000;
    race.bestLapMs = 58400;
  }
  return { screen: PHASE_FINISH };
}
