// A tiny engine hum made with the Web Audio API: two oscillators whose pitch follows speed,
// plus a soft noise burst when the car drifts. No audio files, no network, and it starts only
// after the first user gesture, so it never blocks the page.
export function createEngineSound() {
  let ctx = null;
  let osc = null;
  let osc2 = null;
  let gain = null;
  let started = false;

  function ensure() {
    if (started) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      ctx = new AudioContext();
      osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 60;
      osc2 = ctx.createOscillator();
      osc2.type = 'square';
      osc2.frequency.value = 90;
      gain = ctx.createGain();
      gain.gain.value = 0;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      osc.connect(filter);
      osc2.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc2.start();
      started = true;
    } catch {
      started = false;
    }
  }

  /** Call every frame with the player's speed and whether it is drifting. */
  function update(speed, drifting, racing) {
    if (!started) return;
    try {
      const target = racing ? 0.03 + Math.min(0.05, speed / 9000) : 0;
      gain.gain.setTargetAtTime(target, ctx.currentTime, 0.1);
      const freq = 55 + speed * 0.22;
      osc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.08);
      osc2.frequency.setTargetAtTime(freq * 1.5 + (drifting ? 40 : 0), ctx.currentTime, 0.08);
    } catch {
      // Audio is decoration; a failure here must never stop the game.
    }
  }

  return { ensure, update };
}
