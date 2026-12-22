import { launch } from './browser.mjs';
import fs from 'node:fs';

// Looks around every room of the school model (4 directions, plus the ceiling), to spot
// broken or overlapping surfaces. Requires `npm run dev`.
//   node scripts/shoot-rooms.mjs [outDir]
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = process.argv[2] || 'screenshots/rooms';
fs.mkdirSync(OUT, { recursive: true });
const { points, floorY } = JSON.parse(fs.readFileSync('src/config/layout.json', 'utf8'));
const rooms = Map.groupBy(points.filter((p) => p.room), (p) => p.room);
const jobs = [];
for (const [room, list] of rooms) {
  if (list.length < 4) continue;
  // The walkable point with the most free floor around it; two far-apart ones in big rooms.
  const open = (p) => list.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.6).length;
  const sorted = [...list].sort((a, b) => open(b) - open(a));
  const spots = [sorted[0]];
  if (list.length > 40) spots.push(sorted.slice(0, sorted.length / 2).reduce((m, p) => (Math.hypot(p.x - spots[0].x, p.z - spots[0].z) > Math.hypot(m.x - spots[0].x, m.z - spots[0].z) ? p : m)));
  spots.forEach((p, k) => jobs.push({ name: `${room}${k + 1}`, p }));
}
const browser = await launch();
const errors = [];
async function worker(list) {
  const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?test`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
  for (const { name, p } of list)
    for (let d = 0; d < 5; d++) {
      const a = d * (Math.PI / 2) + 0.4;
      const look = d < 4 ? [p.x + Math.cos(a) * 3, floorY + 1.5, p.z + Math.sin(a) * 3] : [p.x + 0.3, floorY + 4.5, p.z + 0.3];
      await page.evaluate(async ([x, z, look]) => (window.__app.place(x, z, look), await window.__app.advance(0.1, 0.1)), [p.x, p.z, look]);
      await page.screenshot({ path: `${OUT}/${name}-${'前右後左上'[d]}.png` });
    }
  await page.close();
}
await Promise.all([0, 1, 2].map((k) => worker(jobs.filter((_, i) => i % 3 === k))));
await browser.close();
console.log(errors.length ? '✗ ' + errors.join('\n') : `✓ ${jobs.length} 個位置：${jobs.map((j) => j.name).join('、')}`);
