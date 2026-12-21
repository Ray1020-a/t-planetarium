import { chromium } from 'playwright';
import fs from 'node:fs';

// Runs the in-browser floor/ceiling sampler and writes src/config/layout.json.
// Requires `npm run dev` running.
const BASE = process.env.STAGE0_BASE_URL || 'http://localhost:5173';
const OUT = 'src/config/layout.json';

const browser = await chromium.launch();
const page = await browser.newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`${BASE}/stage0.html?view=layout`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
const layout = await page.evaluate(() => window.__layout);
const status = await page.evaluate(() => document.getElementById('hud').textContent);
await browser.close();

fs.writeFileSync(OUT, JSON.stringify(layout), 'utf-8');
const byRoom = {};
for (const p of layout.points) byRoom[p.room ?? '(occupied)'] = (byRoom[p.room ?? '(occupied)'] || 0) + 1;
console.log(status);
console.log('free floor points per room:', byRoom);
console.log('embedded lights:', layout.lights.length, ' grid angle (deg):', ((layout.gridAngle * 180) / Math.PI).toFixed(2));
console.log('wrote', OUT);
