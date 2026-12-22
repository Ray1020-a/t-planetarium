// Small synthesized sounds that answer the visitor's actions. All generated here, no files.
// Quiet on purpose: they sit under the music and follow its volume and mute.
export function createSfx({ level = () => 0.5 }) {
  let ctx = null, out = null, noise = null, lastHover = 0;

  function ready() {
    if (!ctx) {
      ctx = new AudioContext();
      out = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      out.connect(comp).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const d = noise.getChannelData(0);
      for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    out.gain.value = level();
    return level() > 0;
  }
  function tone(freq, { at = 0, len = 0.4, gain = 0.1, type = 'sine', to = freq, attack = 0.006 } = {}) {
    const t = ctx.currentTime + at;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + len + 0.05);
  }
  function wind({ len = 0.5, gain = 0.1, from = 400, to = 1600, q = 1.2, attack = 0.3 } = {}) {
    const t = ctx.currentTime;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noise;
    s.loop = true;
    f.type = 'bandpass';
    f.Q.value = q;
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + len * attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    s.connect(f).connect(g).connect(out);
    s.start(t);
    s.stop(t + len + 0.05);
  }
  const sounds = {
    hover() {
      if (ctx.currentTime - lastHover < 0.09) return;
      lastHover = ctx.currentTime;
      tone(1568, { len: 0.09, gain: 0.018 });
    },
    click: () => (tone(784, { len: 0.18, gain: 0.07 }), tone(1175, { at: 0.05, len: 0.32, gain: 0.05 })),
    close: () => (tone(1175, { len: 0.14, gain: 0.04 }), tone(784, { at: 0.05, len: 0.24, gain: 0.05 })),
    step: () => wind({ len: 0.32, gain: 0.09, from: 500, to: 1500 }),
    count: () => tone(523, { len: 0.5, gain: 0.1 }),
    launch: () => (wind({ len: 3.2, gain: 0.34, from: 90, to: 900, q: 0.7 }), tone(65, { len: 2.6, gain: 0.16, to: 131, attack: 0.5 })),
    arrive: () => [262, 392, 523, 659, 988].forEach((f, k) => tone(f, { at: k * 0.11, len: 2.8, gain: 0.055, attack: 0.05 })),
  };
  return {
    play(name) {
      if (ready()) sounds[name]();
    },
  };
}
