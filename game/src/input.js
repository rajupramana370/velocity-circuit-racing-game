// Keyboard and mouse input: arrows/WASD to drive, P/Esc to pause, R to restart,
// Enter/Space/click to confirm. Actions are edge-triggered and consumed once per frame.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;

export function createInput(canvas) {
  const keys = new Set();
  let actions = 0;
  let clicked = false;

  function onKeyDown(event) {
    const key = event.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
    if (event.repeat) return;
    keys.add(key);
    if (key === 'enter' || key === ' ') actions |= ACTION_CONFIRM;
    if (key === 'p' || key === 'escape') actions |= ACTION_PAUSE;
    if (key === 'r') actions |= ACTION_RESTART;
  }

  function onKeyUp(event) {
    keys.delete(event.key.toLowerCase());
  }

  function onPointerDown() {
    clicked = true;
    actions |= ACTION_CONFIRM;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  /** Current driving input, -1..1 on each axis. */
  function direction() {
    const up = keys.has('arrowup') || keys.has('w');
    const down = keys.has('arrowdown') || keys.has('s');
    const left = keys.has('arrowleft') || keys.has('a');
    const right = keys.has('arrowright') || keys.has('d');
    return {
      throttle: (up ? 1 : 0) + (down ? -1 : 0),
      steer: (left ? -1 : 0) + (right ? 1 : 0),
    };
  }

  /** Actions pressed since the last call; consuming them clears the queue. */
  function takeActions() {
    const out = actions;
    actions = 0;
    clicked = false;
    return out;
  }

  function wasClicked() {
    return clicked;
  }

  return { direction, takeActions, wasClicked };
}
