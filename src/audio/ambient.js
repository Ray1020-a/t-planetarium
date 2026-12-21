// Original generative space ambience: slow chord pads and sparse bell notes through a long
// echo. Written for this project; it quotes no existing piece.
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const CHORDS = [
  [41, 53, 60, 64, 67],
  [38, 50, 57, 60, 69],
  [34, 53, 58, 62, 65],
  [36, 48, 55, 62, 67],
];
const BELLS = [72, 74, 77, 79, 81, 84, 86];
export const BAR = 11; // seconds per chord

// Connects the shared echo; returns the node that notes play into.
export function buildAmbientBus(ctx, out) {
  const bus = ctx.createGain();
  const delay = ctx.createDelay(2);
  delay.delayTime.value = 0.73;
  const feedback = ctx.createGain();
  feedback.gain.value = 0.55;
  const damp = ctx.createBiquadFilter();
  damp.type = 'lowpass';
  damp.frequency.value = 1800;
  bus.connect(out);
  bus.connect(delay);
  delay.connect(damp).connect(feedback).connect(delay);
  damp.connect(out);
  return bus;
}

// Schedules chord number `n`, starting at `t` (chords overlap by 4 s).
export function scheduleBar(ctx, bus, n, t, rand = Math.random) {
  CHORDS[n % CHORDS.length].forEach((midi, k) => {
    const level = k ? 0.045 : 0.09;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(300, t);
    filter.frequency.linearRampToValueAtTime(900, t + BAR * 0.5);
    filter.frequency.linearRampToValueAtTime(300, t + BAR + 4);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + 4);
    g.gain.setValueAtTime(level, t + BAR - 1);
    g.gain.linearRampToValueAtTime(0, t + BAR + 4);
    filter.connect(g).connect(bus);
    for (const cents of [-5, 5]) {
      const o = ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = hz(midi);
      o.detune.value = cents;
      o.connect(filter);
      o.start(t);
      o.stop(t + BAR + 4.1);
    }
  });
  for (let s = 1 + rand() * 2; s < BAR; s += 1.4 + rand() * 3.2) {
    const f = hz(BELLS[Math.floor(rand() * BELLS.length)]);
    for (const [mult, level] of [[1, 0.05], [2.01, 0.014]]) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f * mult;
      g.gain.setValueAtTime(0, t + s);
      g.gain.linearRampToValueAtTime(level, t + s + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + s + 3.5);
      o.connect(g).connect(bus);
      o.start(t + s);
      o.stop(t + s + 3.6);
    }
  }
}
