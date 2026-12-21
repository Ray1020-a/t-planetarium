import cfg from '../config/bgm.json';
import { buildAmbientBus, scheduleBar, BAR } from './ambient.js';

// Background music. Plays the user's own files from local-assets/bgm/ when they exist
// (never committed or bundled); otherwise the project's own generated ambience.
// start() must be called from a click: browsers block sound before one.
export function createBgm({ onChange }) {
  let files = [];
  let el = null, ctx = null, master = null;
  let started = false, muted = false;
  const level = () => (muted ? 0 : cfg.volume * 1.6);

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

  function startAmbient() {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = level();
    master.connect(ctx.destination);
    const bus = buildAmbientBus(ctx, master);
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
    el.volume = cfg.volume;
    el.muted = muted;
    const next = () => {
      el.src = files[(k = (k + 1) % files.length)];
      el.play().catch(() => {});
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
    el.play().catch(() => {});
  }

  document.addEventListener('visibilitychange', () => {
    if (!started) return;
    if (document.hidden) el?.pause(), ctx?.suspend();
    else el?.play().catch(() => {}), ctx?.resume();
  });

  return {
    ready,
    get credit() {
      return files.length ? cfg.credit : cfg.fallbackCredit;
    },
    get muted() {
      return muted;
    },
    get playing() {
      return started ? (el ? 'files' : 'ambient') : null;
    },
    start() {
      if (started) return;
      started = true;
      if (files.length) startFiles();
      else startAmbient();
    },
    toggle() {
      muted = !muted;
      if (el) el.muted = muted;
      if (ctx) master.gain.setTargetAtTime(level(), ctx.currentTime, 0.2);
      onChange?.();
      return muted;
    },
  };
}
