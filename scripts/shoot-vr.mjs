import { chromium } from 'playwright';
import fs from 'node:fs';

// VR screenshots without a headset: the app runs with IWER (Meta's WebXR emulator,
// index.html?xremu) emulating a Quest 3; the canvas shows both eyes side by side.
// Shows: booth + intro card with the controller ray, measure mode, explore (comfort-mode
// voyage). Requires `npm run dev`.   node scripts/shoot-vr.mjs [outDir]
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = process.argv[2] || 'screenshots/vr';
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 640 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${BASE}/?shot&xremu`);
await page.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
const run = (fn, arg) => page.evaluate(fn, arg);
const frames = (n = 2) => page.waitForTimeout(n * 1500);

await run(() => document.body.classList.remove('shot', 'no-vr-yet'));
await page.click('#vr-button');
await run(() => document.body.classList.add('shot'));
await page.waitForFunction(() => window.__app.xrPresenting, null, { timeout: 30000 });
console.log('✓ 模擬 Quest 3 進入 VR');
// Entering VR starts the chosen way to visit: the tutorial, by default.
await page.waitForFunction(() => window.__app.guide.kind === 'tutorial', null, { timeout: 30000 });
await frames();
await page.screenshot({ path: `${OUT}/vr-00-tutorial.png` });
console.log('✓ 進入 VR 後出現使用教學');
await run(() => window.__app.guide.stop());
// Right controller slightly forward and to the right, pointing ahead.
await run(() => {
  const r = window.__xrDevice.controllers.right;
  r.position.set(0.18, 1.25, -0.25);
  window.__xrDevice.controllers.left.position.set(-0.2, 1.2, -0.2);
});
await run(() => {
  const a = window.__app;
  a.startLog('V99');
  a.placeAt('jupiter');
  a.clickObject('plate-jupiter');
});
await frames();
await page.screenshot({ path: `${OUT}/vr-01-intro-card.png` });
await run(() => window.__app.clickIn('jupiter', 'measure'));
// Walls really reach 10%, then the line and labels finish growing.
await page.waitForFunction(() => window.__app.wallOpacity <= 0.101, null, { timeout: 60000 });
await frames(4);
const head = await run(() => window.__app.camera.getWorldPosition(new window.__app.THREE.Vector3()).toArray().map((v) => +v.toFixed(2)));
console.log('✓ VR 測距：牆淡出完成，頭部位置', head.join(', '));
await page.screenshot({ path: `${OUT}/vr-02-measure.png` });
await run(() => {
  window.__app.setComfort(true);
  window.__app.click('voyage');
});
await page.waitForFunction(() => window.__app.mode === 'explore', null, { timeout: 30000 });
await frames();
await page.screenshot({ path: `${OUT}/vr-03-explore-comfort.png` });
console.log(errors.length ? `✗ 錯誤：\n${errors.join('\n')}` : '✓ VR 截圖完成');
await browser.close();
