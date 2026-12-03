// Boot and the one loop: input is read every frame, the race advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between five screens: title, countdown, race, paused and finish.
// ?seed=N fixes the decoration and AI jitter. ?shot=start|race|corner|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets window.__shotReady.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createRace, PHASE_COUNTDOWN, PHASE_FINISH, PHASE_PAUSED, PHASE_RACE, PHASE_TITLE, startCountdown, stepRace } from './world.js';
import { ACTION_CONFIRM, ACTION_PAUSE, ACTION_RESTART, createInput } from './input.js';
import { createRenderer } from './render.js';
import { createEngineSound } from './audio.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const race = createRace(createRandom(seed));
const renderer = createRenderer(canvas);
const engineSound = createEngineSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best lap then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, race);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, readBest());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = PHASE_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // Debug handle for automated play-tests (speed, lap and screen are read-only here).
  window.__velocityRace = race;
  window.__velocityScreen = () => screen;

  function announce(message) {
    status.textContent = message;
  }

  function beginRace() {
    startCountdown(race);
    screen = PHASE_COUNTDOWN;
    accumulator = 0;
    engineSound.ensure();
    announce('Countdown. Get ready.');
  }

  function endRace() {
    screen = PHASE_FINISH;
    if (race.bestLapMs > 0 && race.bestLapMs < best) {
      best = race.bestLapMs;
      saveBest(best);
    } else if (best === 0 && race.player.bestLapMs > 0) {
      best = race.player.bestLapMs;
      saveBest(best);
    }
    announce(`Finished. Race time ${race.player.finishMs} milliseconds.`);
  }

  function backToTitle() {
    race.phase = PHASE_TITLE;
    screen = PHASE_TITLE;
    announce('Velocity Circuit. Press Enter or click to start.');
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_RESTART) {
      if (screen !== PHASE_TITLE) beginRace();
      return;
    }
    if (actions & ACTION_PAUSE && screen === PHASE_RACE) {
      screen = PHASE_PAUSED;
      race.phase = PHASE_PAUSED;
      announce('Paused.');
    } else if (actions & ACTION_PAUSE && screen === PHASE_PAUSED) {
      screen = PHASE_RACE;
      race.phase = PHASE_RACE;
      announce('Playing.');
    } else if (actions & ACTION_CONFIRM && screen === PHASE_TITLE) {
      beginRace();
    } else if (actions & ACTION_CONFIRM && screen === PHASE_FINISH) {
      beginRace();
    } else if (actions & ACTION_CONFIRM && screen === PHASE_PAUSED) {
      screen = PHASE_RACE;
      race.phase = PHASE_RACE;
    }
  }

  function step() {
    const events = stepRace(race, input.direction(), STEP);
    void events;
    if (race.phase === PHASE_FINISH && screen === PHASE_RACE) endRace();
    if (race.phase === PHASE_RACE && screen === PHASE_COUNTDOWN) screen = PHASE_RACE;
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === PHASE_COUNTDOWN || screen === PHASE_RACE) {
      while (accumulator >= STEP && (screen === PHASE_COUNTDOWN || screen === PHASE_RACE)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    engineSound.update(race.player.speed, race.player.drifting, screen === PHASE_RACE);
    renderer.draw(race, screen, best);
  }

  // Leaving the tab pauses a running race rather than letting rivals pull away unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === PHASE_RACE) {
      screen = PHASE_PAUSED;
      race.phase = PHASE_PAUSED;
      announce('Paused.');
    }
  });

  announce('Velocity Circuit. Press Enter or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
