import zlib from 'node:zlib';
import { PAGES, EVIDENCE, SKY, MAG } from './evidence.mjs';

// Opens every source page and looks for the quoted words. Anything not found fails.
//   npm run check-sources
const want = {};
JSON.stringify([EVIDENCE, SKY, MAG], (k, v) => {
  const m = typeof v === 'string' && v.match(/^(\w+)~(.+)$/s);
  if (m) (want[m[1]] ??= new Set()).add(m[2]);
  return v;
});
const norm = (t) => t.replace(/[\u2018\u2019]|&#0?39;|&#8217;|&rsquo;|&apos;/g, "'").replace(/[\u2212\u2013\u2010\u2011]|&minus;|&#8722;|&ndash;/g, '-').replace(/&nbsp;|&#160;|\u00a0|\u200b/g, ' ').replace(/&amp;/g, '&').replace(/[\s,]+/g, '').toLowerCase();
const plain = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<sup[\s\S]*?<\/sup>/g, (m) => (/cite_ref/.test(m) ? '' : m)).replace(/<[^>]+>/g, '');
// Text of a simple PDF: inflate the streams and join the strings that are drawn.
function pdfText(b) {
  const s = b.toString('latin1');
  let out = '';
  for (const m of s.matchAll(/stream\r?\n/g)) {
    const a = m.index + m[0].length, z = s.indexOf('endstream', a);
    if (z < 0 || z - a > 3e6) continue;
    try {
      const t = zlib.inflateSync(b.subarray(a, z), { finishFlush: zlib.constants.Z_SYNC_FLUSH }).toString('latin1');
      for (const x of t.matchAll(/\[((?:\((?:\\.|[^\\)])*\)|[^\]])*)\]\s*TJ|\(((?:\\.|[^\\)])*)\)\s*Tj/g)) out += (x[2] ?? [...x[1].matchAll(/\(((?:\\.|[^\\)])*)\)/g)].map((y) => y[1]).join('')) + ' ';
    } catch {} // images and fonts
  }
  return out;
}
const bad = [];
let ok = 0;
const queue = Object.keys(want);
async function worker() {
  while (queue.length) {
    const k = queue.shift();
    if (!PAGES[k]) { bad.push(`${k}：沒有這個來源`); continue; }
    let text = '', status = '';
    for (let n = 0; n < 3 && !text; n++) {
      try {
        const r = await fetch(PAGES[k][1], { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (fact check)' } });
        status = r.status;
        const buf = Buffer.from(await r.arrayBuffer());
        if (r.ok) text = norm(PAGES[k][1].endsWith('.pdf') ? pdfText(buf) : plain(buf.toString('utf8')));
        else await new Promise((d) => setTimeout(d, 2500));
      } catch (e) { status = e.message; }
    }
    for (const q of want[k]) if (text.includes(norm(q))) ok++; else bad.push(`${k}（${status}）找不到：${q}`);
  }
}
await Promise.all([1, 2, 3, 4, 5].map(worker));
console.log(bad.length ? bad.map((b) => '✗ ' + b).join('\n') : '', `\n${ok} 句原文找到，${bad.length} 句找不到，共 ${Object.keys(want).length} 個網頁`);
process.exitCode = bad.length ? 1 : 0;
