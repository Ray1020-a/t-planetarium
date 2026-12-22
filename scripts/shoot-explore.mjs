import { launch } from './browser.mjs';
import fs from 'node:fs';

// Close-up view of every body (comfort-mode voyage, so no flight), to check models,
// hotspot placement and labels. Requires `npm run dev`.
//   node scripts/shoot-explore.mjs [outDir] [id,...]
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = process.argv[2] || 'screenshots/explore';
const all = JSON.parse(fs.readFileSync('src/data/bodies.json', 'utf8')).bodies.filter((b) => b.booth !== false).map((b) => b.id);
const ids = process.argv[3] ? process.argv[3].split(',') : all;
fs.mkdirSync(OUT, { recursive: true });
const browser = await launch();
const errors = [];
async function worker(list) {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?test`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  for (const id of list) {
    await page.evaluate(async (id) => {
      const a = window.__app;
      a.setComfort(true);
      a.placeAt(id);
      a.clickObject(`plate-${id}`);
      a.clickIn(id, 'voyage');
      await a.largeMaps(id);
      await a.advance(1.8, 0.1);
      await a.advance(8, 0.1); // the title has faded
    }, id);
    await page.screenshot({ path: `${OUT}/${id}.png` });
    const ok = await page.evaluate(async () => {
      const a = window.__app;
      const was = a.mode;
      a.click('return');
      await a.advance(1.5, 0.1);
      return was === 'explore' && a.mode === 'school';
    });
    if (!ok) errors.push(`${id}: 沒有正常抵達或返航`);
  }
  await page.close();
}
await Promise.all([0, 1, 2].map((k) => worker(ids.filter((_, i) => i % 3 === k))));
await browser.close();
console.log(errors.length ? `✗ ${errors.join('\n')}` : `✓ ${ids.length} 個天體近看：抵達與返航正常`);
process.exitCode = errors.length ? 1 : 0;
