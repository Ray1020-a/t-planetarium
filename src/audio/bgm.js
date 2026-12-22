import cfg from '../config/bgm.json';
import { buildAmbientBus, scheduleBar, BAR } from './ambient.js';

// Background music. Plays the user's own files from local-assets/bgm/ when they exist
// (never committed or bundled); otherwise the project's own generated ambience.
//
//   <audio> or ambience → leveller (slow automatic gain) → limiter → volume → speakers
//
// The leveller matters: quiet recordings (long soft intros around −48 dB) were playing but
// could not be heard. It steers the running loudness toward TARGET.
//
// Browsers block sound until the visitor clicks or presses a key, so start() may be called
// on every gesture: it starts the music, or tries again if an earlier attempt was refused.
const TARGET = 0.09; // running RMS aimed for (about −21 dBFS)
const MAX_GAIN = 30, MIN_GAIN = 0.3;
const SILENCE = 0.0006; // below this the gain is held, so gaps don't get pumped up
const STEP = 0.25; // s between leveller updates
const STORE = 'vr-planetarium-volume';

export function createBgm({ onChange, keepPlaying = () => false }) {
  let files = [];
  let ctx = null, master = null, input = null, meter = null, out = null;
  let el = null, ambientOn = false;
  let started = false, muted = false;
  let volume = cfg.volume;
  try {
    const v = parseFloat(localStorage.getItem(STORE));
    if (v >= 0 && v <= 1) volume = v;
  } catch {
    // storage blocked: use the default
  }

  const ready = Promise.all(
    cfg.files.map(async (f) => {
      const url = `/local-assets/bgm/${f}`;
      try {
        const r = await fetch(url, { method: 'HEAD' });
        // A dev server may answer a missing file with index.html.
        return r.ok && /^(audio|video\/mp4|application\/ogg)/.test(r.headers.get('content-type') || '') ? url : null;
      } catch {
        return null;
      }
    })
  ).then((list) => {
    files = list.filter(Boolean);
    onChange?.();
  });

  const applyVolume = () => ctx && master.gain.setTargetAtTime(muted ? 0 : volume * 2, ctx.currentTime, 0.08);

  function buildGraph() {
    ctx = new AudioContext();
    input = ctx.createGain();
    input.gain.value = 0;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.01;
    limiter.release.value = 0.3;
    master = ctx.createGain();
    master.gain.value = 0;
    meter = ctx.createAnalyser(); // before the leveller
    out = ctx.createAnalyser(); // what reaches the speakers
    meter.fftSize = out.fftSize = 2048;
    input.connect(limiter).connect(master).connect(out).connect(ctx.destination);
    applyVolume();
    let mean = 0;
    setInterval(() => {
      if (ctx.state !== 'running' || !el || el.paused) return;
      const now = rms(meter);
      if (now < SILENCE) return;
      const first = !mean;
      mean = mean ? mean + (now * now - mean) * 0.1 : now * now; // ~2.5 s average
      const want = Math.min(MAX_GAIN, Math.max(MIN_GAIN, TARGET / Math.sqrt(mean)));
      // Turns down quickly, up gently.
      input.gain.setTargetAtTime(want, ctx.currentTime, first ? 0.1 : want < input.gain.value ? 0.4 : 1.5);
    }, STEP * 1000);
  }

  function startAmbient() {
    ambientOn = true;
    input.gain.setTargetAtTime(1, ctx.currentTime, 0.1); // already composed at the right level
    const bus = buildAmbientBus(ctx, input);
    let n = 0, next = ctx.currentTime + 0.1;
    const fill = () => {
      while (next < ctx.currentTime + BAR) scheduleBar(ctx, bus, n++, next), (next += BAR);
    };
    fill();
    setInterval(fill, 2000);
  }
  function startFiles() {
    let k = 0, failed = 0;
    el = new Audio(files[0]);
    const src = ctx.createMediaElementSource(el);
    src.connect(meter);
    src.connect(input);
    const next = () => {
      el.src = files[(k = (k + 1) % files.length)];
      play();
    };
    el.addEventListener('playing', () => (failed = 0));
    el.addEventListener('ended', next);
    // Unreadable file: try the others, then fall back to the ambience.
    el.addEventListener('error', () => {
      if (++failed < files.length) return next();
      el = null;
      files = [];
      startAmbient();
      onChange?.();
    });
  }
  function play() {
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
    if (el?.paused) el.play().catch(() => {}); // refused before a gesture: the next one retries
  }

  document.addEventListener('visibilitychange', () => {
    if (!started) return;
    if (!document.hidden) play();
    else if (!keepPlaying()) el?.pause(), ctx.suspend();
  });

  return {
    ready,
    get credit() {
      return files.length ? cfg.credit : cfg.fallbackCredit;
    },
    get muted() {
      return muted;
    },
    get volume() {
      return volume;
    },
    set volume(v) {
      volume = Math.min(1, Math.max(0, v));
      muted = false;
      try {
        localStorage.setItem(STORE, String(volume));
      } catch {
        // not remembered next time
      }
      applyVolume();
      onChange?.();
    },
    get playing() {
      return started ? (el ? 'files' : ambientOn ? 'ambient' : null) : null;
    },
    // Loudness sent to the speakers right now, in dBFS (for tests).
    get levelDb() {
      return ctx ? 20 * Math.log10(rms(out) || 1e-9) : -180;
    },
    async start() {
      if (started) return play();
      started = true;
      buildGraph(); // inside the gesture, before waiting for anything
      ctx.resume().catch(() => {});
      await ready;
      if (files.length) startFiles();
      else startAmbient();
      play();
    },
    toggle() {
      muted = !muted;
      applyVolume();
      onChange?.();
      return muted;
    },
  };
}

const buf = new Float32Array(2048);
function rms(analyser) {
  analyser.getFloatTimeDomainData(buf);
  let s = 0;
  for (const v of buf) s += v * v;
  return Math.sqrt(s / buf.length);
}
