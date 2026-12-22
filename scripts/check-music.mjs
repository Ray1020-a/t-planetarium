import { chromium } from 'playwright';

// Plays the visitor's own music file in the installed Edge (Playwright's Chromium has no MP3
// decoder) and measures what reaches the speakers. Requires `npm run dev`; makes no sound.
//   node scripts/check-music.mjs [seconds into the piece,...]
const at = (process.argv[2] || '2,60,150').split(',').map(Number);
const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
const page = await browser.newPage();
await page.addInitScript(() => {
  const A = window.Audio;
  window.Audio = function (...a) {
    return (window.__audio = new A(...a));
  };
});
await page.goto(`${process.env.APP_BASE_URL || 'http://localhost:5173'}/`);
await page.waitForFunction(() => document.getElementById('music-credit').textContent, null, { timeout: 60000 });
await page.click('#start h1'); // any click starts the music
let bad = 0;
for (const s of at) {
  await page.evaluate((s) => window.__audio && (window.__audio.currentTime = s), s);
  await page.waitForTimeout(6000);
  const r = await page.evaluate(async () => {
    let sum = 0;
    for (let k = 0; k < 20; k++) (sum += 10 ** (window.__bgm.levelDb / 10)), await new Promise((r) => setTimeout(r, 100));
    return { source: window.__bgm.playing, db: 10 * Math.log10(sum / 20) };
  });
  const ok = r.db > -36 && r.db < -10;
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} 第 ${s} 秒起：${r.source === 'files' ? '自備音檔' : r.source || '沒有播放'}，輸出 ${r.db.toFixed(1)} dB`);
}
await browser.close();
process.exitCode = bad ? 1 : 0;
