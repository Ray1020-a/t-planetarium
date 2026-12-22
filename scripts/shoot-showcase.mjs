import { launch } from './browser.mjs';
import fs from 'node:fs';

// The 30 pictures in docs/screenshots, in the order of a visit. Requires `npm run dev`
// (or the https server: APP_BASE_URL=https://localhost:5173).
//   node scripts/shoot-showcase.mjs [01,02,...]
const BASE = process.env.APP_BASE_URL || 'http://localhost:5173';
const OUT = 'docs/screenshots';
const only = process.argv[2]?.split(',');
fs.mkdirSync(OUT, { recursive: true });
const L = JSON.parse(fs.readFileSync('src/config/decor-layout.json', 'utf8'));
const fit = JSON.parse(fs.readFileSync('src/config/decor-fit.json', 'utf8'));
const g = JSON.parse(fs.readFileSync('src/config/booth-layout.json', 'utf8'));
const at = (id, o) => { const f = fit.items?.[id]?.offset || [0, 0, 0]; return [o.x + f[0], (o.y ?? 0) + f[1], o.z + f[2]]; };
const world = (A, B) => [A * g.axis.east[0] + B * g.axis.across[0], A * g.axis.east[1] + B * g.axis.across[1]];
const browser = await launch(['--autoplay-policy=no-user-gesture-required']);
const errors = [], done = [];

async function open(query, zoom = 1) {
  const page = await browser.newPage({ viewport: { width: 1920 / zoom, height: 1080 / zoom }, deviceScaleFactor: zoom, ignoreHTTPSErrors: true });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}/?${query}`);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 90000 });
  return page;
}
const run = (p, f, a) => p.evaluate(f, a);
const go = (p, s, step = 0.05) => run(p, ([s, d]) => window.__app.advance(s, d), [s, step]);
const shot = async (p, name) => (await p.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 90 }), done.push(name));
const must = (ok, what) => ok || errors.push(what);
async function look(p, name, x, z, target) {
  await run(p, ([x, z, t]) => window.__app.place(x, z, t), [x, z, target]);
  await go(p, 1.5);
  await shot(p, name);
}
const under = (id, dx = 0, dz = 1.3) => { const [x, y, z] = at(`constellation-${id}`, L.constellations.find((c) => c.id === id)); return [x + dx, z + dz, [x, y, z]]; };
// Arrives at a body without the flight; the title with the verse fades after 8 seconds.
async function explore(p, id, wait = 8) {
  await run(p, async (id) => {
    const a = window.__app;
    a.setComfort(true), a.placeAt(id), a.clickObject(`plate-${id}`), a.clickIn(id, 'voyage');
    await a.largeMaps(id);
    await a.advance(1.8, 0.05);
  }, id);
  must((await run(p, () => window.__app.mode)) === 'explore', `${id} 沒有抵達`);
  await go(p, wait);
}
const home = async (p) => (await run(p, () => window.__app.click('return')), go(p, 1.6));
async function closeUps(list) {
  const p = await open('test');
  for (const [name, id, wait, spot] of list) (await explore(p, id, wait), spot && (must(await run(p, (s) => window.__app.clickObject(s), spot), spot), await go(p, 1.2)), await shot(p, name), await home(p));
  await p.close();
}

const groups = {
  '01': async () => { const p = await open('', 1.5); await p.waitForTimeout(1500); await shot(p, '01-start'); await p.close(); },
  '02': async () => { const p = await open('test'); await run(p, () => window.__app.guide.startTutorial()); await go(p, 0.8); await shot(p, '02-tutorial'); await p.close(); },
  '03': async () => {
    const p = await open('test');
    const walk = (id) => L.scaleWalk.find((w) => w.id === id);
    await look(p, '03-lobby', -6.2, 0.3, [-3.0, 0.05, 1.1]);
    const sun = walk('sun'), s = at('walk-sun', sun);
    await look(p, '04-basketball-sun', s[0] - 0.75, s[2], [s[0], s[1] - 0.15, s[2]]);
    await look(p, '05-orion', ...under('orion', -0.7, 1.0));
    const ga = at('galaxy', L.galaxy);
    await look(p, '06-spiral-galaxy', ga[0] + 0.3, ga[2] + 1.3, ga);
    const m = walk('mercury');
    await look(p, '07-scale-walk-mercury', m.x - m.dir[0] * 1.2, m.z - m.dir[1] * 1.2, [m.x, L.floorY + 0.15, m.z]);
    await look(p, '08-corridor-scorpius', 0, 8.6, [2.0, 0.75, 15.5]);
    await look(p, '09-big-dipper', ...under('bigdipper', 0.3, 1.2));
    const e = walk('earth');
    await look(p, '10-earth-at-the-door', e.x - 0.25, e.z - 2.0, [e.x, 0.5, e.z]);
    await p.close();
  },
  '11': async () => {
    const p = await open('test');
    await look(p, '11-hall-entrance', 3.2, 22.6, [10, -0.25, 30]);
    const [x, z] = world(-2.2, 27.6), [lx, lz] = world(5.5, 28.4);
    await look(p, '12-five-rows', x, z, [lx, -0.6, lz]);
    const s = L.sizeLineup;
    await look(p, '13-size-table', s.x + Math.cos(s.face) * 1.9, s.z + Math.sin(s.face) * 1.9, [s.x, L.floorY + 1.15, s.z]);
    await run(p, () => window.__app.viewBooth('neptune', 1.3, 0.3 * (window.__app.boothLayout.booths.find((b) => b.id === 'neptune').cardSide)));
    must(await run(p, () => window.__app.clickObject('plate-neptune')), '海王星圖卡');
    await go(p, 0.8);
    await shot(p, '14-card-neptune');
    await run(p, () => (window.__app.goBack(), window.__app.viewBooth('jupiter', 0.95, 0.35)));
    must(await run(p, () => window.__app.clickIn('jupiter', 'compare')), '比大小');
    await go(p, 1);
    await shot(p, '15-compare-jupiter');
    await p.close();
  },
  '16': async () => {
    const p = await open('test');
    await run(p, () => (window.__app.placeAt('saturn'), window.__app.clickObject('plate-saturn'), window.__app.clickIn('saturn', 'measure')));
    await go(p, 2);
    await shot(p, '16-measure-real');
    await run(p, () => window.__app.click('log'));
    await go(p, 0.8);
    await shot(p, '17-measure-log');
    must(await run(p, () => window.__app.click('voyage')), '啟航');
    await go(p, 7.4);
    await shot(p, '19-tunnel');
    for (let k = 0; k < 40 && (await run(p, () => window.__app.mode)) !== 'explore'; k++) await go(p, 0.5);
    await go(p, 2.2);
    await shot(p, '20-arrive-saturn');
    await go(p, 6);
    must(await run(p, () => window.__app.clickObject('hotspot-0')), '熱點');
    await go(p, 0.6);
    await shot(p, '21-hotspot-saturn');
    await p.close();
  },
  '18': async () => {
    const p = await open('test');
    await run(p, () => void window.__app.guide.startTour(4, 5)); // Jupiter next to Earth
    for (let k = 0; k < 40 && !(await run(p, () => window.__app.guide.text)); k++) await go(p, 0.5);
    await go(p, 1.5);
    await shot(p, '18-story-tour');
    await p.close();
  },
  '22': async () => {
    const p = await open('test');
    await run(p, () => (window.__app.placeAt('andromeda'), window.__app.clickObject('plate-andromeda'), window.__app.clickIn('andromeda', 'voyage')));
    await go(p, 3.6 + 2.6 * 2 + 1.1 * 2 + 0.3);
    await shot(p, '22-leaving-solar-system');
    await p.close();
  },
  '23': () => closeUps([['23-moon', 'moon'], ['24-sun', 'sun'], ['25-jupiter', 'jupiter'], ['26-halley', 'halley', 8, 'spot-1']]),
  '27': () => closeUps([['27-voyager-1', 'voyager1'], ['28-betelgeuse', 'betelgeuse'], ['29-milky-way', 'galactic-center'], ['30-andromeda', 'andromeda', 2.2]]),
};
const queue = Object.entries(groups).filter(([k]) => !only || only.includes(k));
await Promise.all([1, 2, 3, 4].map(async () => { while (queue.length) { const [k, f] = queue.shift(); await f().catch((e) => errors.push(`${k}: ${e.message}`)); } }));
await browser.close();
console.log(errors.length ? '✗ ' + [...new Set(errors)].join('\n✗ ') : `✓ ${done.length} 張：${OUT}`);
process.exitCode = errors.length ? 1 : 0;
