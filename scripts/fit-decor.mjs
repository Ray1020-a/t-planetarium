import { chromium } from 'playwright';
import fs from 'node:fs';

// Runs the in-browser fit pass (index.html?fit → src/tools/fitDecor.js) and writes
// src/config/decor-fit.json. Requires `npm run dev`. Re-run after plan-decor or any
// change to decor sizes:  npm run plan-decor && npm run fit-decor
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = 'src/config/decor-fit.json';

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 800, height: 500 } });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`${BASE}/?fit`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
const fit = await page.evaluate(() => window.__fit || { error: window.__error });
await browser.close();
if (!fit.result) throw new Error(`fit 失敗：${fit.error}`);

fs.writeFileSync(OUT, JSON.stringify(fit.result), 'utf-8');
console.log(`fit pass ${fit.stats.ms} ms; ceiling stars ${fit.stats.stars}; trail dots ${fit.stats.trailDots} (${fit.stats.trailAboveFloor} on raised floor)`);
console.log('item                     mode     穿模(原)  已修正  水平移動  垂直   縮放  離地底緣');
for (const r of fit.report) {
  console.log(
    `${r.id.padEnd(24)} ${r.mode.padEnd(8)} ${String(r.clippedBefore).padEnd(9)} ${String(r.fixed).padEnd(7)} ${String(r.move).padStart(6)} m ${String(r.dy).padStart(5)} m ${String(r.scale).padStart(4)} ${String(r.bottomAboveFloor).padStart(6)} m`
  );
}
const failed = fit.report.filter((r) => !r.fixed);
if (failed.length) console.log(`⚠ 找不到不穿模的位置：${failed.map((r) => `${r.id} [${r.hitParts.join(' ')}]`).join(', ')}`);
console.log('wrote', OUT);

// Independent audit: reload the app normally (fit applied) and re-test every installation.
const b2 = await chromium.launch();
const p2 = await b2.newPage({ viewport: { width: 800, height: 500 } });
await p2.goto(`${BASE}/?shot&audit`);
await p2.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
const audit = await p2.evaluate(() => window.__audit);
await b2.close();
const bad = audit.filter((a) => a.clipping.length || !a.underCeiling || a.tooLow);
console.log(bad.length ? `✗ 複查失敗：${JSON.stringify(bad)}` : `✓ 複查：${audit.length} 件裝置全部不穿模、吊掛高度足夠、都在天花板下`);
if (bad.length) process.exitCode = 1;
