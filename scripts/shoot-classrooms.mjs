import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.STAGE0_BASE_URL || 'http://localhost:5173';
const OUT_DIR = path.resolve('screenshots/stage0');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function shoot(browser, url, outFile) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') console.log('[page error]', msg.text());
  });
  page.on('pageerror', (err) => console.log('[pageerror]', err.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  const err = await page.evaluate(() => window.__error || null);
  if (err) {
    console.error(`模型載入失敗 (${url}):`, err);
  }
  await page.screenshot({ path: outFile });
  const roomReport = await page.evaluate(() => window.__roomReport || null);
  await page.close();
  return roomReport;
}

async function main() {
  const browser = await chromium.launch();

  console.log('拍攝整層俯視圖...');
  const roomReport = await shoot(browser, `${BASE}/stage0.html?view=top`, path.join(OUT_DIR, 'top-view.png'));

  if (!roomReport) {
    console.error('未取得房間清單，請檢查模型載入是否成功。');
    await browser.close();
    process.exit(1);
  }

  fs.writeFileSync(path.join(OUT_DIR, 'rooms.json'), JSON.stringify(roomReport, null, 2), 'utf-8');

  console.log('\n=== 教室（命名區域）清單 ===');
  for (const r of roomReport) {
    console.log(`${r.letter}  ${r.name}  尺寸(m) X=${r.size[0]} x Z=${r.size[2]}  高=${r.size[1]}`);
  }

  for (const r of roomReport) {
    console.log(`拍攝近景：${r.letter} ${r.name}...`);
    await shoot(
      browser,
      `${BASE}/stage0.html?view=room&room=${encodeURIComponent(r.name)}`,
      path.join(OUT_DIR, `room-${r.letter}-${r.name}.png`)
    );
  }

  await browser.close();
  console.log(`\n完成，截圖存於: ${OUT_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
