import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';

// Builds public/fonts/NotoSansTC-planetarium.woff2: Noto Sans TC (SIL OFL 1.1), subset to
// every character that appears in the app's source and data, plus ASCII and common
// punctuation. The 12 MB source font stays in local-assets/fonts/ (not committed).
// Re-run after adding new Chinese text:  npm run build-font
const SRC = 'local-assets/fonts/NotoSansTC[wght].ttf';
const OUT_DIR = 'public/fonts';
const OUT = path.join(OUT_DIR, 'NotoSansTC-planetarium.woff2');
const SOURCE_URL = 'https://github.com/google/fonts/raw/main/ofl/notosanstc/NotoSansTC%5Bwght%5D.ttf';

if (!fs.existsSync(SRC)) {
  console.warn(`找不到 ${SRC}，略過字型子集化（沿用已提交的 ${OUT}）。\n需要重建時請下載：${SOURCE_URL}`);
  process.exit(0);
}

const files = ['index.html'];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(js|mjs|json|html)$/.test(e.name)) files.push(p);
  }
})('src');

const chars = new Set();
for (let c = 0x20; c < 0x7f; c++) chars.add(String.fromCharCode(c));
for (const ch of '，。、：；！？「」『』（）〔〕【】—…·・→←↑↓⚠×÷±～％　０１２３４５６７８９') chars.add(ch);
for (const f of files) for (const ch of fs.readFileSync(f, 'utf-8')) if (ch.codePointAt(0) > 0x7f) chars.add(ch);

const text = [...chars].join('');
const out = await subsetFont(fs.readFileSync(SRC), text, { targetFormat: 'woff2' });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.writeFileSync(OUT, out);
fs.copyFileSync('local-assets/fonts/OFL.txt', path.join(OUT_DIR, 'OFL.txt'));
// Serif for the poems and the names shown on arrival.
const SERIF = 'local-assets/fonts/NotoSerifTC[wght].ttf';
if (fs.existsSync(SERIF)) {
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf-8'));
  const used = new Set('VR數實天文館0123456789〈〉《》・—，。「」 ');
  for (const c of Object.values(read('src/data/culture.json').items)) for (const ch of c.quote + c.from) used.add(ch);
  for (const b of read('src/data/bodies.json').bodies) for (const ch of b.name) used.add(ch);
  const sub = await subsetFont(fs.readFileSync(SERIF), [...used].join(''), { targetFormat: 'woff2' });
  fs.writeFileSync(path.join(OUT_DIR, 'NotoSerifTC-planetarium.woff2'), sub);
  fs.copyFileSync('local-assets/fonts/OFL-serif.txt', path.join(OUT_DIR, 'OFL-serif.txt'));
  console.log(`明體 ${used.size} 個字元（${(sub.length / 1024).toFixed(0)} KB）`);
} else console.warn(`找不到 ${SERIF}，沿用已提交的明體子集`);
console.log(`${chars.size} 個字元，${files.length} 個檔案 → ${OUT}（${(out.length / 1024).toFixed(0)} KB）`);
