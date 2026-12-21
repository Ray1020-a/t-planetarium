// Tiny tween list, advanced from the app's frame loop (so tests can step time by hand).
const active = new Set();
export const easeOut = (p) => 1 - (1 - p) ** 3;
export const easeInOut = (p) => p * p * (3 - 2 * p);
export const easeBack = (p) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2; // slight overshoot

// Calls fn(eased 0→1) every frame for `sec` seconds. Returns a cancel function.
export function tween(sec, fn, { ease = easeOut, delay = 0, done } = {}) {
  const tw = { t: -delay, sec, fn, ease, done };
  active.add(tw);
  fn(ease(0));
  return () => active.delete(tw);
}
export function updateTweens(dt) {
  for (const tw of [...active]) {
    tw.t += dt;
    if (tw.t < 0) continue;
    const p = Math.min(1, tw.t / tw.sec);
    tw.fn(tw.ease(p));
    if (p >= 1) {
      active.delete(tw);
      tw.done?.();
    }
  }
}
// Grow an object in from a slightly smaller size.
export function popIn(obj, { sec = 0.35, from = 0.6, delay = 0 } = {}) {
  const s = obj.scale.clone();
  return tween(sec, (e) => obj.scale.copy(s).multiplyScalar(Math.max(1e-3, from + (1 - from) * e)), { ease: easeBack, delay });
}
