import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Screenshots of the main app (index.html) from fixed viewpoints. Requires `npm run dev`.
// Usage: node scripts/shoot-app.mjs <outDir> [viewName,...]
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const [outDir = 'screenshots/decor', only] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });

// Eye level is y = 0.2 (floor -1.4 + 1.6 m).
const VIEWS = {
  'lobby-arrival': ['-6.2,0.25,0.3', '-3.0,0.45,1.2'],
  'lobby-galaxy': ['-6.0,0.25,1.2', '-4.6,0.85,-1.2'],
  'corridor-north': ['-0.9,0.25,2.6', '-0.2,0.55,9.5'],
  'corridor-mid': ['0.0,0.25,9.5', '1.2,0.55,16.5'],
  'venue-entrance': ['1.6,0.25,16.8', '2.0,0.45,22.0'],
  'selfstudy-ceiling': ['1.6,0.25,3.6', '3.0,1.3,5.6'],
  'civic-ceiling': ['-8.3,0.25,24.6', '-5.5,1.25,25.1'],
  'tea-ceiling': ['1.2,0.25,30.2', '0.4,1.1,33.0'],
  'venue-door': ['1.3,0.25,18.4', '1.99,0.55,22.0'],
  'venue-inside': ['3.2,0.25,22.6', '10.0,-0.25,30.0'],
};
// Close-ups of the scale exhibits, computed from their actual (fitted) placement.
const layout = JSON.parse(fs.readFileSync('src/config/decor-layout.json', 'utf-8'));
const fit = JSON.parse(fs.readFileSync('src/config/decor-fit.json', 'utf-8'));
const eye = layout.floorY + 1.6;
function closeUp(id, place, dist, lookH, side = 0) {
  const off = fit.items?.[id]?.offset || [0, 0, 0];
  const x = place.x + off[0], z = place.z + off[2];
  const fx = Math.cos(place.face), fz = Math.sin(place.face);
  const cx = x + fx * dist - fz * side, cz = z + fz * dist + fx * side;
  return [`${cx.toFixed(2)},${eye.toFixed(2)},${cz.toFixed(2)}`, `${x.toFixed(2)},${(layout.floorY + lookH).toFixed(2)},${z.toFixed(2)}`];
}
VIEWS['size-lineup'] = closeUp('size-lineup', layout.sizeLineup, 1.9, 1.15);
VIEWS['size-table'] = closeUp('size-lineup', layout.sizeLineup, 0.75, 0.75, -0.4);
for (const w of layout.scaleWalk) {
  // On the trail before each piece: one look down at the medallion, one up at the orb.
  const off = fit.items?.[`walk-${w.id}`]?.offset || [0, 0, 0];
  const cam = (d) => `${(w.x - w.dir[0] * d).toFixed(2)},${eye.toFixed(2)},${(w.z - w.dir[1] * d).toFixed(2)}`;
  VIEWS[`medal-${w.id}`] = [cam(1.1), `${w.x},${layout.floorY},${w.z}`];
  VIEWS[`orb-${w.id}`] = [cam(w.id === 'sun' ? 0.7 : 1.4), `${(w.x + off[0]).toFixed(2)},${(w.y + off[1] - 0.1).toFixed(2)},${(w.z + off[2]).toFixed(2)}`];
}
{
  // Galaxy: standing under its bay, looking up at it.
  const g = layout.galaxy;
  const go = fit.items?.galaxy?.offset || [0, 0, 0];
  VIEWS['galaxy'] = [`${(g.x + go[0] + 0.3).toFixed(2)},${eye.toFixed(2)},${(g.z + go[2] + 1.3).toFixed(2)}`, `${(g.x + go[0]).toFixed(2)},${(g.y + go[1]).toFixed(2)},${(g.z + go[2]).toFixed(2)}`];
}
for (const c of layout.constellations) {
  // Lying under each constellation, looking almost straight up: must match a real star chart.
  const o = fit.items?.[`constellation-${c.id}`]?.offset || [0, 0, 0];
  const [x, y, z] = [c.x + o[0], c.y + o[1], c.z + o[2]];
  VIEWS[`sky-${c.id}`] = [`${x.toFixed(2)},${(layout.floorY + 0.7).toFixed(2)},${(z + 0.02).toFixed(2)}`, `${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)}`];
}
const names = only ? only.split(',') : Object.keys(VIEWS);

const browser = await chromium.launch();
const errors = [];
async function shoot(name) {
  const [cam, look] = VIEWS[name];
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`${name}: ${m.text()}`));
  await page.goto(`${BASE}/?shot&t=3&cam=${cam}&look=${look}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
  await page.screenshot({ path: path.join(outDir, `${name}.png`) });
  if (name === names[0]) {
    const info = await page.evaluate(() => window.__error || null);
    if (info) errors.push(info);
  }
  await page.close();
}
// Three pages at a time: each one decodes the 19 MB model.
for (let k = 0; k < names.length; k += 3) await Promise.all(names.slice(k, k + 3).map(shoot));
await browser.close();
if (errors.length) console.log('錯誤：\n' + errors.join('\n'));
console.log(`完成 ${names.length} 張：${outDir}`);
