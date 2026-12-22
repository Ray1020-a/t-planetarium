import fs from 'node:fs';
import { PAGES, EVIDENCE, SKY, MAG } from './evidence.mjs';
import { measureKm, basketballMeters, sunDistanceKm } from '../src/data/bodyMath.js';
import { formatLength } from '../src/ui/format.js';

// introCard.js also draws panels; here only its text function is used, so a stub canvas is enough.
globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
const { describeBody } = await import('../src/booths/introCard.js');

// Writes docs/天體資料與來源.md: every text and number of the site with its source.
// Texts and numbers come straight from src/data, so the document can't drift from the site.
//   npm run build-docs
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const D = read('src/data/bodies.json');
const culture = read('src/data/culture.json').items;
const decor = read('src/data/decor.json');
const C = D.constants;
const by = Object.fromEntries(D.bodies.map((b) => [b.id, b]));
const link = (k) => `[${PAGES[k][0]}](${encodeURI(decodeURI(PAGES[k][1])).replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
const cell = (s) => String(s).replace(/\|/g, '｜').replace(/\n/g, ' ');
const cite = (list) => list.map((s) => (s[0] === '=' ? `🧮 ${s.slice(1)}` : `${link(s.split('~')[0])}：「${cell(s.slice(s.indexOf('~') + 1))}」`)).join('<br>');
const q = (n) => n.toLocaleString('en-US');
const out = [];
const w = (...l) => out.push(...l);

w('# 天體資料與來源', '',
'> 網站上的每一段天文文字和數據，都列出來源和原文。文字由 `npm run build-docs` 從網站資料檔產生，請不要手改。', '',
'## 怎麼看', '',
'- 「」裡是來源網頁上的**原文**。點連結後按 Ctrl+F 貼上，就能找到。數字有時少了逗號或單位在別處（例如 0.3844 是 10⁶ km）。',
'- 🧮 是用有來源的數字算出來的。',
'- `npm run check-sources` 會打開每個網頁，確認原文還在。最近一次：2026-12-22，全部找到。',
'- **找不到來源的內容已經從網站移除。**',
'- 維基百科用在 NASA 沒寫到的細節。正式報告建議再往下追它引用的論文。', '',
'## 基本換算', '',
'| 名稱 | 數值 |', '|---|---|',
`| 光速 | ${q(C.lightSpeedKmPerS)} km/s |`,
`| 1 AU（地球到太陽的平均距離） | ${q(C.auKm)} km |`,
'| 1 光年（光走一年的**距離**） | 約 9.46 兆 km |',
'| 籃球比例 | 1：58 億（太陽縮成 24 cm） |', '',
'- 光行時間 = 距離 ÷ 光速。',
'- 籃球比例下的距離 = 實際距離 ÷ 58 億。',
'- 圖卡寫行星「與太陽的平均距離」；測距用「兩者與太陽的距離相減」，是大約最接近時的近似值。', '',
'## 數據總表', '',
'| 排 | 天體 | 類型 | 大小 | 距離 | 從地球量，光要走 | 籃球比例下離地球 |', '|---|---|---|---|---|---|---|');
for (const b of D.bodies.filter((b) => b.row)) {
  const d = describeBody(b, D);
  w(`| ${b.row} | ${b.name} | ${b.type} | ${d.size.replace(/^(大小|直徑)：/, '')} | ${d.distance.replace(/平均距離|距離/, '')} | ${b.measureApprox ? '約 ' : ''}${d.lightText} | ${formatLength(basketballMeters(measureKm(b, C), C))} |`);
}
w('', `地球：直徑 ${q(by.earth.diameterKm)} km，沒有攤位，整間教室就是地球（${link('nssdc')}）。`, '');

for (const r of D.rows) {
  w(`## 第 ${r.row} 排｜${r.theme}`, '');
  for (const b of D.bodies.filter((x) => x.row === r.row)) {
    const e = EVIDENCE[b.id], d = describeBody(b, D), c = culture[b.id];
    w(`### ${b.name}`, '', '| | 網站上的文字 | 來源與原文 |', '|---|---|---|');
    w(`| 大小 | ${cell(d.size.replace(/^(大小|直徑)：/, ''))}${b.sizeNote ? `（${b.sizeNote}）` : ''} | ${cite(e.size)} |`);
    w(`| 距離 | ${cell(d.distance)} | ${cite(e.dist)} |`, `| 光行時間 | ${d.light} | 🧮 距離 ÷ 光速 |`);
    w(`| 介紹 | ${b.intro} | ${cite(e.intro)} |`);
    w(b.myth ? `| 迷思破解 | ${b.myth.wrong} → ${b.myth.right} | ${cite(e.point)} |` : `| 比喻 | ${b.analogy} | ${cite(e.point)} |`);
    if (b.note) w(`| 注意 | ${b.note} | ${cite(e.note)} |`);
    b.hotspots.forEach((h, k) => w(`| 近看：${h.title} | ${cell(h.text)} | ${cite(e.hot[k])} |`));
    w(`| 星與文 | ${c.quote}<br>${c.from}${c.kind === 'story' ? '（本專題自己寫的句子）' : ''}<br>${c.note} | ${cite(e.poem)} |`, '');
  }
}

const names = {
  orion: ['參宿四', '參宿五', '參宿一', '參宿二', '參宿三', '參宿六', '參宿七', '觜宿一'],
  bigdipper: ['天樞', '天璇', '天璣', '天權', '玉衡', '開陽', '搖光'],
  cassiopeia: ['仙后座 ε', '仙后座 δ', '仙后座 γ', '仙后座 α', '仙后座 β'],
  cygnus: ['天津四（α）', '天鵝座 γ', '輦道增七（β）', '天鵝座 ε', '天鵝座 δ'],
  scorpius: ['天蠍座 β', '天蠍座 δ', '天蠍座 π', '心宿二（α）', '天蠍座 τ', '天蠍座 ε', '天蠍座 μ', '天蠍座 ζ', '天蠍座 η', '天蠍座 θ', '天蠍座 ι', '天蠍座 κ', '天蠍座 λ'],
  leo: ['軒轅十四（α）', '獅子座 η', '獅子座 γ', '獅子座 ζ', '獅子座 μ', '獅子座 ε', '獅子座 δ', '五帝座一（β）', '獅子座 θ'],
};
w('## 天花板上的星座', '',
'座標是 J2000（赤經、赤緯），47 顆星都和 [HYG 星表](https://github.com/astronexus/HYG-Database) 比對過。', '',
`視星等越小越亮，差 5 等，亮度差 100 倍。來源：${cite(MAG)}`, '');
for (const s of decor.constellations) {
  if (names[s.id].length !== s.stars.length) throw new Error(s.id);
  w(`### ${s.name}（${s.room}）`, '', `${SKY[s.id][0]}`, '', `來源：${cite(SKY[s.id][1])}`, '', '| 星 | 赤經（時） | 赤緯（度） | 視星等 |', '|---|---|---|---|');
  s.stars.forEach((t, k) => w(`| ${names[s.id][k]} | ${t[0]} | ${t[1]} | ${t[2]} |`));
  w('');
}
w('## 比例模型', '', '### 走廊步道（1：58 億，距離照比例）', '', '| 天體 | 縮小後直徑 | 離籃球太陽 |', '|---|---|---|');
for (const id of ['sun', 'mercury', 'venus', 'earth', ...decor.scaleWalk.beyond]) {
  const km = sunDistanceKm(by[id]) ?? measureKm(by[id], C);
  w(`| ${by[id].name} | ${formatLength(basketballMeters(by[id].diameterKm, C))} | ${id === 'sun' ? '起點' : formatLength(basketballMeters(km, C))} |`);
}
w('', '走廊上吊的水星、金星、地球放大了 60 倍，旁邊有標明。火星以外只寫在牌子上。', '', '### 協作坊展示桌（1：20 億，只有大小照比例）', '', '| 天體 | 桌上的直徑 |', '|---|---|');
for (const id of decor.sizeLineup.bodies) w(`| ${by[id].name} | ${formatLength((by[id].diameterKm * 1000) / decor.sizeLineup.ratio)} |`);
w('', '🧮 都由上面的直徑和距離除以比例算出。', '', '## 太空背景', '',
'- 亮星 5,080 顆：[Yale 亮星星表](https://github.com/brettonw/YaleBrightStarCatalog)。',
'- 銀河全景：[Solar System Scope](https://www.solarsystemscope.com/textures/)（CC BY 4.0）。',
'- 天體貼圖來源見 `CREDITS.md`。太陽以外的恆星表面、彗核形狀和星系是示意圖，不是照片。', '');
fs.writeFileSync('docs/天體資料與來源.md', out.join('\n'));
console.log(`docs/天體資料與來源.md：${out.length} 行`);
