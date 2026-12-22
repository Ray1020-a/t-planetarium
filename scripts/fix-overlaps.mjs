import { launch } from './browser.mjs';
import fs from 'node:fs';

// Finds coplanar, overlapping faces in the school model (they flicker through each other)
// and writes a draw level per mesh to src/config/overlap-levels.json. mergeStatic() turns
// the level into a small depth offset; the .glb is never modified. Requires `npm run dev`.
//   node scripts/fix-overlaps.mjs
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = 'src/config/overlap-levels.json';
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 320, height: 200 } });
await page.goto(`${BASE}/?shot&nomerge`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
const pairs = (await page.evaluate(async () => (await import('/src/tools/coplanar.js')).findCoplanar(window.__app.root))).filter((p) => !p.sameLook);
await browser.close();

// level(front) = 1 + the highest level it lies on. "front" is always the smaller mesh, so
// the relation has no cycles.
const on = new Map();
for (const p of pairs) on.set(p.front, [...(on.get(p.front) || []), p.back]);
const memo = new Map();
const level = (n) => {
  if (!memo.has(n)) memo.set(n, on.has(n) ? 1 + Math.max(...on.get(n).map(level)) : 0);
  return memo.get(n);
};
const levels = {};
for (const n of [...on.keys()].sort()) levels[n] = level(n);
fs.writeFileSync(OUT, JSON.stringify({ note: '由 scripts/fix-overlaps.mjs 產生：學校模型中同平面重疊的面，數字大的畫在前面，避免閃爍破圖。', levels }, null, 1) + '\n');
console.log(`✓ ${pairs.length} 組共面重疊，${on.size} 個節點，最多 ${Math.max(0, ...Object.values(levels))} 層 → ${OUT}`);
