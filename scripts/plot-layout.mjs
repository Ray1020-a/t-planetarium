import { chromium } from 'playwright';
import fs from 'node:fs';

// Draws src/config/layout.json as a top-down map (free floor colored by room,
// occupied points grey, embedded lights as yellow dots). Optional second arg:
// a JSON file of extra markers [{x,z,color,label}] to overlay.
const [out = 'screenshots/layout-map.png', markersFile] = process.argv.slice(2);
const layout = JSON.parse(fs.readFileSync('src/config/layout.json', 'utf-8'));
const markers = markersFile ? JSON.parse(fs.readFileSync(markersFile, 'utf-8')) : [];

const html = `<canvas id="c"></canvas><script>
const L = ${JSON.stringify(layout)}, M = ${JSON.stringify(markers)};
const S = 22, pad = 30;
const [minX, , minZ] = L.bbox.min, [maxX, , maxZ] = L.bbox.max;
const c = document.getElementById('c');
c.width = (maxX - minX) * S + pad * 2; c.height = (maxZ - minZ) * S + pad * 2;
const g = c.getContext('2d');
g.fillStyle = '#111'; g.fillRect(0, 0, c.width, c.height);
const px = (x) => pad + (x - minX) * S, pz = (z) => pad + (z - minZ) * S;
const colors = { '小舞台': '#e6194b', '自主教室': '#3cb44b', '走廊': '#4363d8', '協坊': '#f58231', '公民素養坊': '#911eb4', '茶水間': '#42d4f4' };
for (const p of L.points) {
  g.fillStyle = p.room ? colors[p.room] : '#555';
  const s = L.step * S * 0.8;
  g.fillRect(px(p.x) - s / 2, pz(p.z) - s / 2, s, s);
}
g.fillStyle = '#ff0';
for (const l of L.lights) { g.beginPath(); g.arc(px(l.x), pz(l.z), 3, 0, 7); g.fill(); }
g.font = '14px sans-serif';
for (const m of M) {
  g.fillStyle = m.color || '#fff'; g.beginPath(); g.arc(px(m.x), pz(m.z), 6, 0, 7); g.fill();
  if (m.label) { g.fillStyle = '#fff'; g.fillText(m.label, px(m.x) + 8, pz(m.z) + 4); }
}
g.fillStyle = '#fff'; g.font = '16px sans-serif';
let y = 20; for (const [k, v] of Object.entries(colors)) { g.fillStyle = v; g.fillText(k, 8, y); y += 20; }
g.fillStyle = '#aaa'; g.fillText('x →, z ↓ (1 格 = ' + L.step + ' m)', 8, y);
</script>`;
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html);
const el = await page.$('#c');
await el.screenshot({ path: out });
await browser.close();
console.log('wrote', out);
