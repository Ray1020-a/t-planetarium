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
