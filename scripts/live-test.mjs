import fs from 'node:fs';
import { chromium } from 'playwright';

// Visits the site the way a person does: real mouse and keyboard, pointer lock, real time,
// and measures how smooth each step is. Uses Edge on the graphics card.
//   node scripts/live-test.mjs [outDir] [part]     (parts: tutorial | tour | visit | far)
const OUT = process.argv[2] || 'screenshots/live';
const PART = process.argv[3] || 'visit';
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: 'msedge', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
const errors = [];
page.on('pageerror', (e) => errors.push(`程式錯誤：${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`主控台：${m.text().slice(0, 200)}`));
await page.goto(`${BASE}/?hooks`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
await page.evaluate(() => {
  const f = (window.__frames = []);
  let last = performance.now();
  const loop = (t) => (f.push(t - last), (last = t), requestAnimationFrame(loop));
  requestAnimationFrame(loop);
});
const app = (fn, arg) => page.evaluate(fn, arg);
const sleep = (ms) => page.waitForTimeout(ms);
const rows = [];
let shotN = 0;
async function step(name, fn, check) {
  await app(() => void (window.__frames.length = 0));
  let problem = '';
  try {
    await fn();
    if (check && !(await page.waitForFunction(check, null, { timeout: 30000 }).catch(() => null))) problem = '結果不如預期';
  } catch (e) {
    problem = e.message.split('\n')[0];
  }
  const f = await app(() => window.__frames.slice(1));
  const sorted = [...f].sort((a, b) => a - b);
  const r = { name, fps: Math.round((1000 * f.length) / f.reduce((a, b) => a + b, 0)), p99: Math.round(sorted[Math.floor(sorted.length * 0.99)] || 0), max: Math.round(sorted.at(-1) || 0), problem };
  rows.push(r);
  if (problem) errors.push(`${name}：${problem}`);
  console.log(`${problem ? '✗' : '✓'} ${name}　${r.fps} fps　99% 幀 ≤${r.p99} ms　最長 ${r.max} ms ${problem}`);
  await page.screenshot({ path: `${OUT}/${PART}-${String(++shotN).padStart(2, '0')}.png` });
}
let mx = 960, my = 540;
async function move(dx, dy) {
  for (let left = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 60)), n = left; left > 0; left--) {
    mx += dx / n, my += dy / n;
    await page.mouse.move(mx, my);
    await sleep(8);
  }
}
// Turns the head until the crosshair is on a target, like a person correcting their aim.
async function aim(target, booth) {
  for (let k = 0; k < 12; k++) {
    const d = await app(([t, b]) => {
      const a = window.__app, p = typeof t === 'string' ? a.whereIs(t, b) : t;
      if (!p) return null;
      const v = new a.THREE.Vector3(...p), e = a.camera.getWorldPosition(new a.THREE.Vector3()), f = a.camera.getWorldDirection(new a.THREE.Vector3());
      v.sub(e);
      const yaw = Math.atan2(-v.x, -v.z) - Math.atan2(-f.x, -f.z);
      return [Math.atan2(Math.sin(yaw), Math.cos(yaw)), Math.atan2(v.y, Math.hypot(v.x, v.z)) - Math.asin(f.y)];
    }, [target, booth]);
    if (!d) throw new Error(`找不到 ${target}`);
    if (Math.hypot(...d) < 0.006) return;
    await move(-d[0] / 0.002, -d[1] / 0.002);
    await sleep(30);
  }
}
async function click(target, booth) {
  await aim(target, booth);
  await sleep(60);
  await page.mouse.down();
  await sleep(40);
  await page.mouse.up();
}
const hold = async (key, ms) => (await page.keyboard.down(key), await sleep(ms), await page.keyboard.up(key));
const standAt = (id) => app((id) => window.__app.placeAt(id), id);

await page.fill('#pid', 'D97');
await page.check(`input[name=way][value=${PART === 'tutorial' || PART === 'tour' ? PART : 'free'}]`);
await page.screenshot({ path: `${OUT}/${PART}-00-start.png` });
await step('按「開始參觀」、鎖定滑鼠', async () => (await page.click('#go'), await sleep(1500)), () => document.body.classList.contains('locked'));

if (PART === 'tutorial') {
  await step('教學：滑鼠轉視角', async () => (await move(500, 0), await move(-500, 80), await move(0, -80), await sleep(1500)));
  await step('教學：WASD 走動', async () => (await hold('KeyW', 1300), await hold('KeyS', 700), await hold('KeyD', 500), await sleep(1500)));
  await step('暫停選單（Esc）再繼續', async () => {
    await app(() => document.exitPointerLock());
    await sleep(1600);
    await page.click('#go');
    await sleep(1200);
  }, () => document.body.classList.contains('locked'));
  await step('教學：點星星', async () => (await sleep(400), await click('tutorial-star'), await sleep(500)));
  await step('教學：下一步到最後', async () => (await click('guide-next'), await sleep(500)));
  await step('選自由參觀', () => click('guide-free'), () => !window.__app.guideKind);
  await step('走星軌（Shift 快走）', async () => {
    await page.keyboard.down('ShiftLeft');
    await hold('KeyW', 2500);
    await page.keyboard.up('ShiftLeft');
    await sleep(300);
  }, () => window.__app.standsFree);
  await step('亂走 6 秒也不穿牆', async () => {
    for (const [k, turn] of [['KeyW', 700], ['KeyS', 900], ['KeyA', -500], ['KeyW', 1200], ['KeyD', 300], ['KeyS', -800]]) await hold(k, 800), await move(turn, 0), await move(-turn / 3, 0);
  }, () => window.__app.standsFree);
  await step('Esc 選單：音量、匯出 CSV', async () => {
    await app(() => document.exitPointerLock());
    await sleep(1500);
    await page.fill('#volume', '0.3');
    const [file] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }), page.click('#export')]);
    const csv = fs.readFileSync(await file.path(), 'utf8');
    if (!csv.includes('D97')) throw new Error('CSV 沒有紀錄');
    await page.click('#go');
    await sleep(1000);
  }, () => document.body.classList.contains('locked'));
  await step('音樂開關 M', async () => (await page.keyboard.press('KeyM'), await sleep(300), await page.keyboard.press('KeyM'), await sleep(300)));
  await step('效能面板 ~', async () => (await page.keyboard.press('Backquote'), await sleep(1200), await page.keyboard.press('Backquote')));
} else if (PART === 'tour') {
  await step('自動導覽開場', () => sleep(3000), () => window.__app.guideKind === 'tour');
  await step('導覽：空白鍵暫停再繼續', async () => (await page.keyboard.press('Space'), await sleep(700), await page.keyboard.press('Space'), await sleep(500)));
  await step('導覽：→ 下一句、走星軌', async () => { for (let k = 0; k < 6; k++) await page.keyboard.press('ArrowRight'), await sleep(2500); });
  await step('導覽：走路途中按 Q 結束', () => page.keyboard.press('KeyQ'), () => !window.__app.guideKind);
  await step('結束後可自由走動', async () => (await hold('KeyW', 1000), await sleep(300)), () => window.__app.standsFree);
} else if (PART === 'visit') {
  await standAt('mars');
  await step('站到火星攤位、環視', async () => (await move(900, 0), await move(-900, 0)));
  await step('點名牌開介紹卡', () => click('plate-mars', 'mars'), () => window.__app.cardId === 'mars');
  await step('卡片：關閉', async () => (await sleep(700), await click('close')), () => window.__app.cardId === null);
  await step('與地球比大小', async () => (await click('compare', 'mars'), await sleep(900)));
  await step('恢復展示模型', async () => (await click('compare', 'mars'), await sleep(700)));
  await step('再開卡片 → 測距', async () => (await click('plate-mars', 'mars'), await sleep(700), await click('measure')), () => window.__app.mode === 'measure' && !window.__app.busy);
  await sleep(3000);
  await step('測距：對數比例', async () => (await click('log'), await sleep(1200)), () => window.__app.measureScale === 'log');
  await step('測距：真實比例', async () => (await click('real'), await sleep(1200)), () => window.__app.measureScale === 'real');
  await step('測距 → 啟航（倒數）', async () => (await click('voyage'), await sleep(3600)), () => window.__app.voyageActive);
  await step('飛行到火星', () => sleep(4000));
  await step('抵達、詩句標題', () => sleep(1800), () => window.__app.mode === 'explore' && !window.__app.busy);
  await step('近看：轉頭環視', async () => (await sleep(5500), await move(400, 60), await move(-400, -60)));
  await step('熱點說明', async () => (await click('hotspot-0'), await sleep(500)), () => window.__app.exploreInfo);
  await step('關閉說明', () => click('close'), () => !window.__app.exploreInfo);
  await step('星與文', async () => (await sleep(400), await click('poem'), await sleep(600)), () => window.__app.exploreInfo);
  await step('Q 關閉', () => page.keyboard.press('KeyQ'), () => !window.__app.exploreInfo);
  await step('沿平台走動', async () => (await hold('KeyD', 2500), await sleep(300)));
  await step('點圓圈換角度', async () => (await click('spot-1'), await sleep(900)), () => !window.__app.busy);
  await step('返航（完整飛行）', async () => (await click('return'), await sleep(9500)), () => window.__app.mode === 'school' && !window.__app.busy);
  await step('後退走開，不會走進牆或白板', async () => (await hold('KeyS', 2500), await sleep(300)), () => window.__app.standsFree);
} else {
  for (const [id, title] of [['saturn', '土星'], ['betelgeuse', '參宿四'], ['andromeda', '仙女座星系']]) {
    await standAt(id);
    await sleep(300);
    await step(`${title}：開卡片`, async () => (await click(`plate-${id}`, id), await sleep(700)), () => window.__app.cardId !== null);
    await step(`${title}：啟航與倒數`, async () => (await click('voyage'), await sleep(3500)), () => window.__app.voyageActive);
    if (id === 'betelgeuse') await step('Q 略過飛行', () => page.keyboard.press('KeyQ'), () => window.__app.mode === 'explore');
    await step(`${title}：飛行與抵達`, () => sleep(1000), () => window.__app.mode === 'explore' && !window.__app.busy);
    await step(`${title}：近看`, () => sleep(2500));
    await step(`${title}：Q 返航、Q 略過`, async () => (await page.keyboard.press('KeyQ'), await sleep(1500), await page.keyboard.press('KeyQ')), () => window.__app.mode === 'school' && !window.__app.busy);
  }
  await step('舒適模式 C', async () => (await page.keyboard.press('KeyC'), await sleep(300)));
  await standAt('moon');
  await step('舒適模式直接傳送', async () => (await click('plate-moon', 'moon'), await sleep(700), await click('voyage')), () => window.__app.mode === 'explore' && !window.__app.busy);
}
console.log('發光效果仍開啟：', await app(() => window.__app.bloomOn));
fs.writeFileSync(`${OUT}/${PART}.json`, JSON.stringify(rows, null, 1));
await browser.close();
console.log(errors.length ? `✗ ${errors.join('\n  ')}` : `✓ ${PART}：${rows.length} 個互動全部成功`);
process.exitCode = errors.length ? 1 : 0;
