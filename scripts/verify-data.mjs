import fs from 'node:fs';
import { PAGES, EVIDENCE } from './evidence.mjs';
import { projectConstellation } from '../src/data/constellations.js';

// Checks that the numbers and positions agree with each other (no browser needed):
// derived distances, analogies, booth order, scale-walk distances and star charts.
//   npm run verify-data
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const { bodies, constants: C, rows } = read('src/data/bodies.json');
const decor = read('src/data/decor.json');
const booth = read('src/config/booth-layout.json');
const place = read('src/config/decor-layout.json');
const layout = read('src/config/layout.json');
const by = Object.fromEntries(bodies.map((b) => [b.id, b]));
let bad = 0;
const check = (ok, what) => (console.log(`${ok ? '✓' : '✗'} ${what}`), ok || bad++);
const near = (a, b, tol) => Math.abs(a - b) <= Math.abs(b) * tol;
const sunKm = (b) => (b.id === 'sun' ? 0 : b.distanceFromSunMkm ? b.distanceFromSunMkm * 1e6 : b.distance?.from === '太陽' ? b.distance.km : null);

// Distances
for (const b of bodies) {
  if (b.measureApprox && b.id !== 'oort') check(near(b.measureKm, Math.abs(sunKm(b) - C.auKm), 0.005), `${b.name} 測距＝與太陽距離相減（${(b.measureKm / 1e6).toFixed(1)} 百萬 km）`);
}
// Every card text and hotspot has evidence, and the card names exactly those sources.
for (const b of bodies.filter((x) => x.row)) {
  const e = EVIDENCE[b.id];
  const urls = [e.size, e.dist, e.intro, e.point, e.note || []].flat().filter((s) => !s.startsWith('=')).map((s) => PAGES[s.split('~')[0]][1]);
  const full = [e.size, e.dist, e.intro, e.point, e.poem, ...e.hot].every((l) => l?.length) && e.hot.length === b.hotspots.length && !!b.note === !!e.note;
  check(full && [...new Set(urls)].join() === b.sources.join(), `${b.name} 每段文字都有來源`);
}
check(near((by.sun.diameterKm * 1000) / C.basketballScale.ratio, C.basketballScale.sunDiameterM, 0.005), '籃球比例：太陽 24 cm');
check(near(C.lightSpeedKmPerS * 86400, by.voyager1.distance.km, 0.005), '航海家 1 號＝1 光日');
check(near(C.lightSpeedKmPerS * 86400 * 365.25, C.lightYearKm, 0.001), '光年換算');
check(near(by.oort.widthKm, 200000 * C.auKm, 0.01), '歐特雲直徑＝2 × 100,000 AU');

// Booths: every row reads left → right in data order for a visitor facing it (+across = right).
const across = (p) => p.x * booth.axis.across[0] + p.z * booth.axis.across[1];
for (const r of rows) {
  const list = bodies.filter((b) => b.row === r.row).map((b) => booth.booths.find((p) => p.id === b.id));
  check(list.every((p, k) => p && (!k || across(p) > across(list[k - 1]))), `第 ${r.row} 排由左到右：${list.map((p) => by[p.id].name).join('、')}`);
}
const zone = (x, z) => layout.points.filter((p) => p.room).reduce((m, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(m.x - x, m.z - z) ? p : m)).room;
check(booth.booths.length === 22 && booth.booths.every((p) => zone(p.x, p.z) === place.venueRoom), '22 個攤位都在協作坊內');
check(zone(place.sizeLineup.x, place.sizeLineup.z) === place.venueRoom, '大小比例展示桌在協作坊內');

// Scale walk: measure along the drawn trail again, independently of the planner.
const sunAt = place.scaleWalk.find((w) => w.id === 'sun');
const along = (w) => {
  let s = 0, best = [Infinity, 0];
  for (let k = 1; k < place.path.length; k++) {
    const [a, b] = [place.path[k - 1], place.path[k]];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const t = Math.min(1, Math.max(0, ((w.x - a[0]) * (b[0] - a[0]) + (w.z - a[1]) * (b[1] - a[1])) / (L * L)));
    const d = Math.hypot(a[0] + (b[0] - a[0]) * t - w.x, a[1] + (b[1] - a[1]) * t - w.z);
    if (d < best[0]) best = [d, s + L * t];
    s += L;
  }
  return best[1];
};
for (const w of place.scaleWalk.slice(1)) {
  const want = (sunKm(by[w.id]) * 1000) / C.basketballScale.ratio;
  const got = along(w) - along(sunAt);
  check(Math.abs(got - want) < 0.05, `比例步道 ${by[w.id].name}：應為 ${want.toFixed(2)} m，實際 ${got.toFixed(2)} m`);
}

// Star charts: in the right rooms, and not mirrored when read from below. In the sky (north
// up, seen from inside) going from the first star to the others must turn the same way.
for (const c of decor.constellations) {
  const p = place.constellations.find((q) => q.id === c.id);
  check(zone(p.x, p.z) === c.room, `${c.name} 在「${c.room}」`);
  const P = projectConstellation(c);
  const turn = (q) => q.reduce((s, a, k) => s + (a[0] * q[(k + 1) % q.length][1] - q[(k + 1) % q.length][0] * a[1]), 0);
  const mid = c.stars.reduce((s, x) => s + x[1], 0) / c.stars.length;
  // On the page: right = west = −RA, up = north. From below: right = −x, up = −z.
  const sky = c.stars.map(([ra, dec]) => [-ra * 15 * Math.cos((mid * Math.PI) / 180), dec]);
  check(Math.sign(turn(sky)) === Math.sign(turn(P.map(([x, z]) => [-x, -z]))), `${c.name} 沒有左右顛倒`);
}
console.log(bad ? `✗ ${bad} 項不符` : '✓ 數據與位置全部一致');
process.exitCode = bad ? 1 : 0;
