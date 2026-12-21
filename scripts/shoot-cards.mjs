import { chromium } from 'playwright';
import fs from 'node:fs';

// Every booth's intro card as the visitor sees it, to check text and that no card runs
// into a wall, door or column. Requires `npm run dev`.
//   node scripts/shoot-cards.mjs [outDir] [id,...]
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = process.argv[2] || 'screenshots/cards';
const all = JSON.parse(fs.readFileSync('src/data/bodies.json', 'utf8')).bodies.filter((b) => b.booth !== false).map((b) => b.id);
const ids = process.argv[3] ? process.argv[3].split(',') : all;
const side = Object.fromEntries(JSON.parse(fs.readFileSync('src/config/booth-layout.json', 'utf8')).booths.map((b) => [b.id, b.cardSide]));
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
async function worker(list) {
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?test`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
  for (const id of list) {
    const ok = await page.evaluate(async ([id, side]) => {
      window.__app.viewBooth(id, 1.3, 0.3 * side); // turned toward the card
      const hit = window.__app.clickObject(`plate-${id}`);
      await window.__app.advance(0.8, 0.2);
      return hit;
    }, [id, side[id]]);
    if (!ok) errors.push(`${id}: 名牌點不到`);
    await page.screenshot({ path: `${OUT}/${id}.png` });
    await page.evaluate(async (id) => (window.__app.clickIn(id, 'close'), await window.__app.advance(0.5, 0.25)), id);
  }
  await page.close();
}
const W = 3;
await Promise.all(Array.from({ length: W }, (_, w) => worker(ids.filter((_, k) => k % W === w))));
await browser.close();
console.log(errors.length ? '✗ ' + errors.join('\n') : `✓ ${ids.length} 張介紹卡`);
process.exitCode = errors.length ? 1 : 0;
