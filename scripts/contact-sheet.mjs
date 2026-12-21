import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

// Usage: node scripts/contact-sheet.mjs <dir> <out.png> [name1,name2,...] [columns]
// Lays out <dir>/<name>.png in a captioned grid (all PNGs in <dir> if no names given).
const [dir, out, namesArg, colsArg = '2'] = process.argv.slice(2);
const names = namesArg ? namesArg.split(',') : fs.readdirSync(dir).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4));
const cells = names
  .map((n) => {
    const src = `data:image/png;base64,${fs.readFileSync(path.join(dir, `${n}.png`)).toString('base64')}`;
    return `<figure><img src="${src}"><figcaption>${n}</figcaption></figure>`;
  })
  .join('');
const html = `<html><body style="margin:0;background:#111">
<style>.g{display:grid;grid-template-columns:repeat(${colsArg},1fr);gap:6px;padding:6px}figure{margin:0;position:relative}
img{width:100%;display:block}figcaption{position:absolute;top:6px;left:6px;background:rgba(0,0,0,.7);color:#fff;font:15px sans-serif;padding:3px 8px;border-radius:4px}</style>
<div class="g">${cells}</div></body></html>`;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 400 } });
await page.setContent(html);
await page.screenshot({ path: out, fullPage: true });
await browser.close();
console.log('wrote', out);
