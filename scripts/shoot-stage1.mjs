import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Before/after shots of the venue room with src/config/scene.json hidden nodes applied.
const BASE = process.env.STAGE0_BASE_URL || 'http://localhost:5173';
const OUT_DIR = path.resolve('screenshots/stage1');
fs.mkdirSync(OUT_DIR, { recursive: true });

const room = encodeURIComponent('協坊');
const VIEWS = [
  { name: 'main', extra: '' },
  { name: 'high', extra: '&cam=7.5,0.85,22.3&look=8.0,-1.4,30.5' },
  { name: 'east', extra: '&cam=9.5,0.4,24.0&look=11.8,-0.9,26.0' },
  { name: 'west', extra: '&cam=6.0,0.4,27.0&look=3.6,-1.0,28.2' },
];

async function shoot(browser, url, file) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 750 } });
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  await page.screenshot({ path: file });
  await page.close();
}

const browser = await chromium.launch();
const jobs = [];
for (const v of VIEWS) {
  for (const [tag, cfg] of [['before', '0'], ['after', '1']]) {
    const url = `${BASE}/stage0.html?view=room&room=${room}&config=${cfg}${v.extra}`;
    jobs.push(shoot(browser, url, path.join(OUT_DIR, `${v.name}-${tag}.png`)));
  }
}
await Promise.all(jobs);
await browser.close();
console.log('完成：', OUT_DIR);
