import { launch } from './browser.mjs';
import fs from 'node:fs';

// Desktop end-to-end flow (Stage 6): booth → intro card → compare → measure (real / log)
// → voyage → explore (hotspot) → return, plus a long segmented voyage and comfort mode.
// Drives the app through the test hooks (index.html?test): time is stepped by hand, so
// runs are deterministic even in headless software-WebGL. Requires `npm run dev`.
//   node scripts/e2e.mjs [outDir] [flow]      flow = main | far | comfort | controls | all (default)
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = process.argv[2] || 'screenshots/flow';
const FLOW = process.argv[3] || 'all';
fs.mkdirSync(OUT, { recursive: true });

// Overview of the venue from the podium end (grid A = east/back, B = across the room).
const g = JSON.parse(fs.readFileSync('src/config/booth-layout.json', 'utf8'));
const world = (A, B, y) => [A * g.axis.east[0] + B * g.axis.across[0], y, A * g.axis.east[1] + B * g.axis.across[1]].map((v) => v.toFixed(2)).join(',');
const overview = `cam=${world(-2.4, 27.6, 0.45)}&look=${world(5.5, 28.4, -0.7)}`;

const browser = await launch();
const errors = [];
let failures = 0;

async function open(query) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await page.goto(`${BASE}/?test&${query}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__error);
  if (err) throw new Error(err);
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });
const run = (page, fn, arg) => page.evaluate(fn, arg);
function check(ok, what) {
  console.log(`${ok ? '✓' : '✗'} ${what}`);
  if (!ok) failures++;
}
// Steps app time until predicate holds (or the time budget runs out).
async function until(page, pred, maxSec, step = 0.5) {
  for (let t = 0; t < maxSec; t += step) {
    if (await page.evaluate(pred)) return true;
    await run(page, (s) => window.__app.advance(s), step);
  }
  return page.evaluate(pred);
}

async function mainFlow() {
  const page = await open(overview);
  await shot(page, '01-booths-overview');
  console.log('場館總覽繪製量', JSON.stringify(await run(page, () => window.__app.renderStats())));
  await run(page, () => window.__app.startLog('D99'));

  await run(page, () => window.__app.viewBooth('jupiter', 1.3, -0.3));
  check(await run(page, () => window.__app.clickObject('plate-jupiter')), '點名牌開介紹卡');
  await run(page, () => window.__app.advance(0.1));
  await shot(page, '02-intro-card-jupiter');

  check(await run(page, () => window.__app.clickIn('jupiter', 'close')), '〔關閉〕介紹卡');
  check(await run(page, () => window.__app.clickIn('jupiter', 'compare')), '〔與地球比大小〕');
  await run(page, () => window.__app.advance(0.1));
  await shot(page, '03-compare-jupiter');
  await run(page, () => window.__app.clickIn('jupiter', 'compare'));

  await run(page, () => window.__app.viewBooth('saturn', 1.3, -0.3));
  await run(page, () => window.__app.clickObject('plate-saturn'));
  check(await run(page, () => window.__app.clickIn('saturn', 'measure')), '〔測距〕');
  await run(page, () => window.__app.advance(1.6));
  check((await run(page, () => window.__app.mode)) === 'measure', '進入測距模式');
  await shot(page, '04-measure-real-saturn');
  check(await run(page, () => window.__app.click('log')), '〔對數比例〕');
  await run(page, () => window.__app.advance(0.1));
  await shot(page, '05-measure-log-saturn');
  check(await run(page, () => window.__app.click('real')), '〔真實比例〕');
  check(await run(page, () => window.__app.click('end')), '〔結束測距〕');
  await run(page, () => window.__app.advance(1.6));
  check((await run(page, () => window.__app.mode)) === 'school', '結束測距回到教室');

  await run(page, () => window.__app.clickObject('plate-saturn'));
  check(await run(page, () => window.__app.clickIn('saturn', 'voyage')), '〔啟航〕');
  await run(page, () => window.__app.advance(1.2));
  await shot(page, '06-voyage-countdown');
  await run(page, () => window.__app.advance(2.2 + 3.4));
  await shot(page, '07-voyage-flight');
  check(await until(page, () => window.__app.mode === 'explore', 10), '抵達、進入近看');
  await run(page, () => window.__app.advance(0.1));
  await shot(page, '08-explore-saturn');
  check(await run(page, () => window.__app.clickObject('hotspot-0')), '點熱點');
  await run(page, () => window.__app.advance(0.1));
  await shot(page, '09-explore-hotspot');
  await run(page, () => window.__app.click('close'));
  check(await run(page, () => window.__app.click('return')), '〔返航〕');
  check(await until(page, () => window.__app.mode === 'school', 20), '返航回到攤位');
  await run(page, () => window.__app.advance(0.2));
  await shot(page, '10-returned');
  await run(page, () => window.__app.logger.finish());
  const csv = await run(page, () => window.__app.logger.toCSV());
  fs.writeFileSync(`${OUT}/log-sample.csv`, csv);
  const rows = csv.trim().split('\r\n');
  console.log(rows.slice(0, 14).join('\n'));
  check(rows[0].includes('受測編號,組別,事件,天體,開始時間,結束時間,秒數'), 'CSV 欄位');
  for (const ev of ['開介紹卡', '測距', '啟航', '參觀天體', '攤位停留', '總參觀時間']) check(csv.includes(ev), `紀錄含「${ev}」`);
  await page.close();
}

async function farFlow() {
  const page = await open(overview);
  await run(page, () => window.__app.viewBooth('andromeda', 1.3, -0.3));
  await run(page, () => window.__app.clickObject('plate-andromeda'));
  check(await run(page, () => window.__app.clickIn('andromeda', 'measure')), '仙女座〔測距〕');
  await run(page, () => window.__app.advance(1.6));
  await shot(page, '11-measure-real-andromeda');
  check(await run(page, () => window.__app.click('voyage')), '從測距直接〔啟航〕');
  await run(page, () => window.__app.advance(3.6 + 2.6 * 2 + 1.1 * 2 + 0.3));
  await shot(page, '12-voyage-segment-banner');
  await run(page, () => window.__app.advance(0.9));
  await shot(page, '12b-voyage-distance-mark');
  check(await until(page, () => window.__app.mode === 'explore', 30), '分段跳躍抵達仙女座');
  await run(page, () => window.__app.advance(0.1));
  await shot(page, '13-explore-andromeda');
  await page.close();
}

async function comfortFlow() {
  const page = await open(overview);
  await run(page, () => window.__app.setComfort(true));
  await run(page, () => window.__app.viewBooth('voyager1', 1.3, -0.3));
  await run(page, () => window.__app.clickObject('plate-voyager1'));
  await run(page, () => window.__app.advance(0.1));
  await shot(page, '14-intro-card-voyager');
  check(await run(page, () => window.__app.clickIn('voyager1', 'voyage')), '舒適模式〔啟航〕');
  check(await until(page, () => window.__app.mode === 'explore', 3, 0.25), '舒適模式淡出淡入直接抵達（<3 秒）');
  await run(page, () => window.__app.advance(0.6));
  await shot(page, '15-explore-voyager');
  await page.close();
}

// The "back" key, closing by walking away, moving around the platform, skipping flights.
async function controlsFlow() {
  const page = await open(overview);
  const get = (k) => run(page, (k) => window.__app[k], k);
  const back = async (sec = 1) => (await run(page, () => window.__app.goBack()), run(page, (s) => window.__app.advance(s, 0.05), sec));
  await run(page, () => (window.__app.placeAt('mars'), window.__app.advance(0.1)));
  await run(page, () => window.__app.clickObject('plate-mars'));
  await back(0.3);
  check((await get('cardId')) === null, '返回鍵關閉介紹卡');
  await run(page, () => window.__app.clickObject('plate-mars'));
  await run(page, () => window.__app.clickObject('plate-mars'));
  check((await get('cardId')) === null, '再點一次同一個天體會關閉介紹卡');
  await run(page, () => window.__app.clickObject('plate-mars'));
  await run(page, () => window.__app.advance(0.2, 0.1));
  check((await get('cardId')) === 'mars', '站在攤位前介紹卡不會自己關');
  await run(page, () => (window.__app.placeAt('andromeda'), window.__app.advance(0.4, 0.1)));
  check((await get('cardId')) === null, '走遠後介紹卡自動關閉');
  await run(page, () => (window.__app.placeAt('mars'), window.__app.advance(0.1)));
  await run(page, () => window.__app.clickIn('mars', 'compare'));
  await run(page, () => window.__app.advance(0.4, 0.1));
  await shot(page, '16-compare-mars-button');
  await back(0.4);
  await shot(page, '17-compare-reset');

  await run(page, () => (window.__app.clickObject('plate-mars'), window.__app.clickIn('mars', 'measure')));
  await run(page, () => window.__app.advance(1.2, 0.05));
  await back(1.2);
  check((await get('mode')) === 'school', '返回鍵結束測距');

  await run(page, () => (window.__app.clickObject('plate-mars'), window.__app.clickIn('mars', 'voyage')));
  await run(page, () => window.__app.advance(5, 0.05)); // countdown, then in flight
  check((await get('mode')) === 'voyage', '飛行中');
  await back(1);
  check((await get('mode')) === 'explore', '返回鍵可略過飛行，直接抵達');
  await run(page, () => window.__app.clickObject('hotspot-0'));
  await run(page, () => window.__app.advance(0.4, 0.1));
  await shot(page, '18-explore-info');
  await back(0.2);
  check(!(await get('exploreInfo')) && (await get('mode')) === 'explore', '返回鍵先關閉說明，留在平台');
  await run(page, () => window.__app.clickObject('spot-3'));
  await run(page, () => window.__app.advance(1, 0.05));
  await shot(page, '19-explore-other-side');
  const facing = await run(page, () => {
    const a = window.__app, d = a.camera.getWorldDirection(new a.THREE.Vector3()), p = a.camera.getWorldPosition(new a.THREE.Vector3()), c = a.exploreCenter;
    return (d.x * (c.x - p.x) + d.z * (c.z - p.z)) / Math.hypot(c.x - p.x, c.z - p.z);
  });
  check(facing > 0.99, '跳到平台另一側仍面向天體');
  await back(1.2); // homeward flight…
  await back(1.5); // …skipped
  check((await get('mode')) === 'school', '返航也可以略過');
  await run(page, () => window.__app.advance(0.3, 0.1));
  await shot(page, '20-returned');
  await page.close();
}

const flows = { main: mainFlow, far: farFlow, comfort: comfortFlow, controls: controlsFlow };
const todo = FLOW === 'all' ? Object.values(flows) : [flows[FLOW]];
await Promise.all(todo.map((f) => f().catch((e) => (errors.push(String(e)), failures++))));
await browser.close();
if (errors.length) console.log('頁面錯誤：\n' + [...new Set(errors)].join('\n'));
console.log(failures || errors.length ? `✗ ${failures} 項失敗、${errors.length} 個錯誤` : '✓ 桌機流程全部通過');
process.exitCode = failures || errors.length ? 1 : 0;
