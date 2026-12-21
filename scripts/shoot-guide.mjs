import { chromium } from 'playwright';
import fs from 'node:fs';

// Checks the tutorial, the automatic tour, the start screen and the music. Requires `npm run dev`.
//   node scripts/shoot-guide.mjs [outDir] [tutorial|tour1|tour2|tour3|stop|flight|start|files|music|all]
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = process.argv[2] || 'screenshots/guide';
const PART = process.argv[3] || 'all';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
const check = (ok, what) => (console.log(`${ok ? '✓' : '✗'} ${what}`), ok || bad++);
async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
  page.on('pageerror', (e) => check(false, e.message));
  page.on('console', (m) => m.type() === 'error' && check(false, m.text()));
  await page.goto(`${BASE}/?${query}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
  return page;
}
const go = (page, sec, step = 0.1) => page.evaluate(([s, d]) => window.__app.advance(s, d), [sec, step]);
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png`, timeout: 60000 });

// Plays steps first…last of the story and records every subtitle. Run in parallel parts,
// as the whole tour takes minutes in software rendering.
async function tour(part, first, last, lines) {
  const page = await open('test');
  await page.evaluate(([a, b]) => (window.__app.startLog('D98'), void window.__app.guide.startTour(a, b)), [first, last]);
  let t = 0, seen = '', n = 0;
  while (t < 200) {
    const s = await page.evaluate(async () => {
      const a = window.__app;
      let used = 0;
      const before = a.guide.text;
      while (used < 12 && a.guide.kind === 'tour' && (a.guide.text === before || !a.guide.text)) await a.advance(0.5, 0.1), (used += 0.5);
      if (a.guide.text) await a.advance(1.6, 0.1), (used += 1.6);
      return { text: a.guide.text, kind: a.guide.kind, mode: a.mode, used, scale: a.measureScale };
    });
    t += s.used;
    if (s.kind !== 'tour') break;
    if (s.text && s.text !== seen) {
      seen = s.text;
      if (s.text.includes('對數尺')) check(s.scale === 'log', '說到對數尺時，畫面已切換成對數尺');
      console.log(`  [${part}] ${t.toFixed(0).padStart(3)} 秒 [${s.mode}] ${s.text}`);
      await shot(page, `tour-${part}${String(++n).padStart(2, '0')}`);
    }
  }
  check(n === lines, `自動導覽第 ${part} 段：${n} 句字幕，${t.toFixed(0)} 秒`);
  check(await page.evaluate(() => window.__app.mode === 'school' && window.__app.guide.kind === 'tutorial' && window.__app.click('guide-free')), `第 ${part} 段結束後在學校，並詢問下一步`);
  check(await page.evaluate(() => window.__app.logger.toCSV().includes('自動導覽')), '紀錄含「自動導覽」');
  await page.close();
}

const parts = {
  tour1: () => tour(1, 0, 5, 9),
  tour2: () => tour(2, 5, 9, 4),
  tour3: () => tour(3, 9, 99, 5),
  async tutorial() {
    const page = await open('test');
    await page.evaluate(() => window.__app.guide.startTutorial());
    await go(page, 0.5);
    await shot(page, '01-tutorial-look');
    await page.evaluate(() => window.__app.camera.rotateOnWorldAxis(new window.__app.THREE.Vector3(0, 1, 0), 0.8));
    await go(page, 1.2);
    await shot(page, '02-tutorial-move');
    await page.evaluate(() => (window.__app.rig.position.x += 1));
    await go(page, 1.2);
    await shot(page, '03-tutorial-click');
    check(await page.evaluate(() => window.__app.clickObject('tutorial-star')), '教學：轉視角、走動後自動換頁，出現練習用的星星');
    await go(page, 0.6);
    await shot(page, '04-tutorial-booths');
    await page.evaluate(() => window.__app.click('guide-next'));
    await go(page, 0.3);
    await shot(page, '05-choose');
    check(await page.evaluate(() => (window.__app.click('guide-free'), window.__app.guide.kind === null)), '教學結束可選自由參觀');
    await page.close();
  },
  async stop() {
    const page = await open('test');
    // Pause, then stop in the measure step: the visitor gets the ordinary controls back.
    await page.evaluate(() => void window.__app.guide.startTour());
    await go(page, 1.5);
    const text = await page.evaluate(() => (window.__app.guide.setPaused(true), window.__app.guide.text));
    await go(page, 30, 0.5);
    check(await page.evaluate((x) => window.__app.guide.text === x, text), '暫停時字幕不會跑掉');
    await page.evaluate(() => window.__app.guide.setPaused(false));
    for (let k = 0; k < 60 && (await page.evaluate(() => window.__app.mode)) !== 'measure'; k++) {
      await page.evaluate(() => window.__app.click('guide-next'));
      await go(page, 1, 0.05);
    }
    await go(page, 1, 0.05);
    await page.evaluate(() => window.__app.click('guide-stop'));
    check(await page.evaluate(() => window.__app.guide.kind === null && window.__app.click('end')), '測距時結束導覽，〔結束測距〕可以按');
    await go(page, 2, 0.05);
    check((await page.evaluate(() => window.__app.mode)) === 'school', '回到自由參觀');
    await page.close();
  },
  async flight() {
    // Stop in mid-flight (as when a VR session ends): lands normally, with the return button.
    const p2 = await open('test');
    await p2.evaluate(() => void window.__app.guide.startTour(5));
    for (let k = 0; k < 80 && (await p2.evaluate(() => window.__app.mode)) !== 'voyage'; k++) {
      await p2.evaluate(() => window.__app.click('guide-next'));
      await go(p2, 1, 0.05);
    }
    await p2.evaluate(() => window.__app.guide.stop());
    await go(p2, 14, 0.05);
    check(await p2.evaluate(() => window.__app.mode === 'explore' && window.__app.click('return')), '飛行途中結束導覽，抵達後〔返航〕可以按');
    await p2.close();
  },
  // With a file in local-assets/bgm/ (simulated here with a silent WAV): it plays, with its credit.
  async files() {
    const page = await browser.newPage({ viewport: { width: 1120, height: 630 } });
    const wav = Buffer.alloc(44 + 8000);
    wav.write('RIFF', 0), wav.writeUInt32LE(8036, 4), wav.write('WAVEfmt ', 8), wav.writeUInt32LE(16, 16), wav.writeUInt16LE(1, 20), wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(8000, 24), wav.writeUInt32LE(8000, 28), wav.writeUInt16LE(1, 32), wav.writeUInt16LE(8, 34), wav.write('data', 36), wav.writeUInt32LE(8000, 40), wav.fill(128, 44);
    let played = 0;
    await page.route('**/local-assets/bgm/bgm.mp3', (r) => {
      if (r.request().method() === 'GET') played++;
      return r.fulfill({ status: 200, contentType: 'audio/wav', body: r.request().method() === 'GET' ? wav : '' });
    });
    await page.goto(`${BASE}/`);
    await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
    await page.fill('#pid', 'D96');
    const credit = await page.textContent('#music-credit');
    check(credit.includes('℗ 2011 C418') && credit.includes('非商業'), '放入音檔時顯示版權宣告與非商業標示');
    await shot(page, '00-start-screen-with-file');
    check(await page.evaluate(() => { const e = document.getElementById('start'); return e.scrollHeight <= e.clientHeight + 1; }), '開始畫面（含版權宣告）不用捲動');
    await page.evaluate(() => document.getElementById('start').requestSubmit());
    await page.waitForTimeout(1500);
    check(played > 0, '按開始後播放使用者放的音檔');
    await page.close();
  },
  async start() {
    const page = await open('');
    await page.waitForFunction(() => document.getElementById('music-credit').textContent, null, { timeout: 20000 });
    await page.fill('#pid', 'D97');
    await shot(page, '00-start-screen');
    check(await page.evaluate(() => { const r = document.getElementById('start').getBoundingClientRect(); const e = document.getElementById('start'); return r.top >= 0 && r.bottom <= innerHeight && e.scrollHeight <= e.clientHeight + 1; }), '開始畫面完整顯示、不用捲動');
    console.log('  音樂標示：', await page.textContent('#music-credit'));
    await page.close();
  },
  async music() {
    const page = await browser.newPage();
    await page.goto(`${BASE}/stage0.html`, { waitUntil: 'commit' });
    const r = await page.evaluate(async () => {
      const { buildAmbientBus, scheduleBar, BAR } = await import('/src/audio/ambient.js');
      const ctx = new OfflineAudioContext(1, 22050 * 40, 22050);
      const bus = buildAmbientBus(ctx, ctx.destination);
      for (let n = 0; n < 3; n++) scheduleBar(ctx, bus, n, n * BAR);
      const d = (await ctx.startRendering()).getChannelData(0);
      let peak = 0, sum = 0;
      for (const v of d) (peak = Math.max(peak, Math.abs(v))), (sum += v * v);
      return { peak, rms: Math.sqrt(sum / d.length) };
    });
    check(r.peak < 0.95 && r.rms > 0.005, `環境音樂：峰值 ${r.peak.toFixed(2)}（不破音）、平均音量 ${r.rms.toFixed(3)}`);
    await page.close();
  },
};
for (const [name, fn] of Object.entries(parts)) if (PART === 'all' || PART === name) await fn().catch((e) => check(false, `${name}: ${e.message}`));
await browser.close();
process.exitCode = bad ? 1 : 0;
