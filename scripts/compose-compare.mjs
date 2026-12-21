import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Usage: node scripts/compose-compare.mjs <dir> <out.png> <view1,view2,...> [leftTag] [rightTag]
// Lays out <dir>/<view>-<leftTag>.png and <dir>/<view>-<rightTag>.png side by side.
const [dir, out, viewsArg, left = 'before', right = 'after'] = process.argv.slice(2);
const views = viewsArg.split(',');
const img = (f) => `data:image/png;base64,${fs.readFileSync(path.join(dir, f)).toString('base64')}`;

const rows = views
  .map(
    (v) => `<div class="row"><figure><img src="${img(`${v}-${left}.png`)}"><figcaption>移除前（${v}）</figcaption></figure>
            <figure><img src="${img(`${v}-${right}.png`)}"><figcaption>移除後（${v}）</figcaption></figure></div>`
  )
  .join('');
const html = `<html><body style="margin:0;background:#111;font-family:'Noto Sans TC',sans-serif">
<style>.row{display:flex;gap:8px;padding:4px}figure{margin:0;flex:1;position:relative}img{width:100%;display:block}
figcaption{position:absolute;top:8px;right:8px;background:rgba(0,0,0,.7);color:#fff;padding:4px 10px;border-radius:4px;font-size:18px}</style>
${rows}</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 400 } });
await page.setContent(html);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('已輸出', out);
