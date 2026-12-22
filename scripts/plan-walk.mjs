import fs from 'node:fs';
import { launch } from './browser.mjs';

// Fine walking map (10 cm cells): where a visitor's body fits. Every visible surface of the
// school between knee and head height keeps BODY metres of distance, so nobody walks through
// shelves or stands inside a whiteboard. Writes src/config/walk-map.json.
//   node scripts/plan-walk.mjs      (needs the dev server)
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const CELL = 0.1, BODY = 0.2, LOW = 0.3, HIGH = 1.72;
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const layout = read('src/config/layout.json');
const decor = read('src/config/decor-layout.json');
const b = await launch();
const p = await b.newPage();
await p.goto(`${BASE}/?test&nomerge`);
await p.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
const { solid, stands, w, h, x0, z0 } = await p.evaluate(({ CELL, LOW, HIGH, layout, ids }) => {
  const { THREE: T, scene, viewpoint } = window.__app;
  const x0 = layout.bbox.min[0], z0 = layout.bbox.min[2];
  const w = Math.ceil((layout.bbox.max[0] - x0) / CELL), h = Math.ceil((layout.bbox.max[2] - z0) / CELL);
  const solid = new Uint8Array(w * h);
  const lo = layout.floorY + LOW, hi = layout.floorY + HIGH;
  const clip = (poly, y, keepAbove) => {
    const out = [];
    poly.forEach((a, k) => {
      const c = poly[(k + 1) % poly.length], ia = keepAbove ? a.y >= y : a.y <= y, ic = keepAbove ? c.y >= y : c.y <= y;
      if (ia) out.push(a);
      if (ia !== ic) out.push(a.clone().lerp(c, (y - a.y) / (c.y - a.y)));
    });
    return out;
  };
  const mark = (v) => {
    const i = Math.floor((v.x - x0) / CELL), j = Math.floor((v.z - z0) / CELL);
    if (i >= 0 && j >= 0 && i < w && j < h) solid[j * w + i] = 1;
  };
  const fill = (a, b2, c) => {
    const n = Math.min(600, Math.ceil(Math.max(a.distanceTo(b2), a.distanceTo(c), b2.distanceTo(c)) / (CELL * 0.5)) || 1);
    const v = new T.Vector3();
    for (let s = 0; s <= n; s++) for (let t = 0; t <= n - s; t++) mark(v.set(0, 0, 0).addScaledVector(a, (n - s - t) / n).addScaledVector(b2, s / n).addScaledVector(c, t / n));
  };
  const root = window.__app.schoolModel;
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : pos.count;
    for (let k = 0; k < n; k += 3) {
      let poly = [0, 1, 2].map((d) => new T.Vector3().fromBufferAttribute(pos, ix ? ix.getX(k + d) : k + d).applyMatrix4(o.matrixWorld));
      if (poly.every((v) => v.y < lo) || poly.every((v) => v.y > hi)) continue;
      poly = clip(clip(poly, lo, true), hi, false);
      for (let d = 2; d < poly.length; d++) fill(poly[0], poly[d - 1], poly[d]);
    }
  });
  return { solid: [...solid], stands: ids.map((id) => ({ id, ...viewpoint(id) })), w, h, x0, z0 };
}, { CELL, LOW, HIGH, layout: { bbox: layout.bbox, floorY: layout.floorY }, ids: read('src/config/booth-layout.json').booths.map((x) => x.id) });
await b.close();

const R = Math.ceil(BODY / CELL);
const rooms = layout.points.filter((q) => q.room);
const at = (x, z) => [Math.floor((x - x0) / CELL), Math.floor((z - z0) / CELL)];
const clear = new Uint8Array(w * h);
for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
  let ok = true;
  for (let a = -R; a <= R && ok; a++) for (let c = -R; c <= R && ok; c++) if (Math.hypot(a, c) * CELL <= BODY && solid[(j + c) * w + i + a]) ok = false;
  const x = x0 + (i + 0.5) * CELL, z = z0 + (j + 0.5) * CELL;
  clear[j * w + i] = ok && rooms.some((q) => Math.abs(q.x - x) < 0.75 && Math.abs(q.z - z) < 0.75) ? 1 : 0;
}
// Only what can be reached on foot from the entrance.
const reach = new Uint8Array(w * h);
const [si, sj] = at(decor.spawn.x, decor.spawn.z);
const queue = clear[sj * w + si] ? [sj * w + si] : [];
queue.forEach((q) => (reach[q] = 1));
for (let q; (q = queue.pop()) !== undefined; ) for (const n of [q - 1, q + 1, q - w, q + w]) if (clear[n] && !reach[n]) (reach[n] = 1), queue.push(n);
const free = (g, x, z) => { const [i, j] = at(x, z); return !!g[j * w + i]; };
const sum = (g) => g.reduce((a, v) => a + v, 0);
console.log(`身體放得下 ${(sum(clear) * CELL * CELL).toFixed(0)} m²，從入口走得到 ${(sum(reach) * CELL * CELL).toFixed(0)} m²`);
// How far the nearest standing place is. Up to SNAP the page slides the visitor there by itself.
const SNAP = 0.5;
const gap = (x, z) => {
  let best = Infinity;
  reach.forEach((v, k) => v && (best = Math.min(best, Math.hypot(x0 + ((k % w) + 0.5) * CELL - x, z0 + (Math.floor(k / w) + 0.5) * CELL - z))));
  return best;
};
const near = stands.filter((s) => !free(reach, s.x, s.z)).map((s) => ({ id: s.id, m: gap(s.x, s.z) }));
const bad = near.filter((s) => s.m > SNAP).map((s) => s.id);
if (near.length) console.log('稍微移位的攤位：', near.map((s) => `${s.id} ${(s.m * 100).toFixed(0)} cm`).join('、'));
const pts = decor.path.map((q) => (Array.isArray(q) ? q : [q.x, q.z]));
const tight = pts.filter(([x, z]) => !free(reach, x, z)).map(([x, z]) => [x, z, gap(x, z)]);
if (tight.length) console.log(`星軌有 ${tight.length} 點較窄，最遠 ${(Math.max(...tight.map((t) => t[2])) * 100).toFixed(0)} cm`);
const off = tight.filter((t) => t[2] > SNAP);
const lost = {};
for (const q of rooms) (lost[q.room] ||= [0, 0]), lost[q.room][1]++, free(reach, q.x, q.z) && lost[q.room][0]++;
console.log('各區原格子仍可走：', JSON.stringify(lost));
console.log(bad.length ? `✗ 走不到的攤位：${bad}` : `✓ ${stands.length} 個攤位都走得到`);
console.log(off.length ? `✗ 星軌有 ${off.length}/${pts.length} 點走不到：${JSON.stringify(off.slice(0, 8))}` : `✓ 星軌 ${pts.length} 點都走得到`);
const bytes = Buffer.alloc(Math.ceil((w * h) / 8));
reach.forEach((v, k) => v && (bytes[k >> 3] |= 1 << (k & 7)));
if (process.argv.includes('--map')) for (let j = 0; j < h; j += 4) console.log(Array.from({ length: Math.ceil(w / 2) }, (_, i) => (reach[j * w + i * 2] ? '·' : clear[j * w + i * 2] ? '?' : solid[j * w + i * 2] ? '#' : ' ')).join(''));
if (bad.length || off.length) process.exitCode = 1;
else fs.writeFileSync('src/config/walk-map.json', JSON.stringify({ note: '由 scripts/plan-walk.mjs 產生：身體放得下、又走得到的 10 公分格', cell: CELL, x0, z0, w, h, bits: bytes.toString('base64') }));
