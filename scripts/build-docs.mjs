import fs from 'node:fs';
import { measureKm, sizeKm, basketballMeters, lightSeconds, sunDistanceKm } from '../src/data/bodyMath.js';
import { formatKm, formatLength, formatDuration, formatYears } from '../src/ui/format.js';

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
const N = 'https://science.nasa.gov/', F = 'https://nssdc.gsfc.nasa.gov/planetary/factsheet/', W = 'https://en.wikipedia.org/wiki/', S = 'https://zh.wikisource.org/wiki/';

// Page name → [label, url]
const P = {
  nssdc: ['NASA 行星數據表', F],
  sun: ['NASA 太陽數據（NSSDC）', D.sources.sun],
  moonfact: ['NASA 月球數據表', F + 'moonfact.html'], jupfact: ['NASA 木星數據表', F + 'jupiterfact.html'], venusfact: ['NASA 金星數據表', F + 'venusfact.html'],
  saturnfact: ['NASA 土星數據表', F + 'saturnfact.html'], ring: ['NASA 土星環數據表', F + 'satringfact.html'], plutofact: ['NASA 冥王星數據表', F + 'plutofact.html'],
  fSun: ['NASA 太陽 Facts', N + 'sun/facts/'], fMercury: ['NASA 水星 Facts', N + 'mercury/facts/'], fVenus: ['NASA 金星 Facts', N + 'venus/venus-facts/'], fMoon: ['NASA 月球 Facts', N + 'moon/facts/'],
  fMars: ['NASA 火星 Facts', N + 'mars/facts/'], fJupiter: ['NASA 木星 Facts', N + 'jupiter/jupiter-facts/'], fSaturn: ['NASA 土星 Facts', D.sources.saturnFacts], fUranus: ['NASA 天王星 Facts', N + 'uranus/facts/'],
  fNeptune: ['NASA 海王星 Facts', N + 'neptune/neptune-facts/'], fPluto: ['NASA 冥王星 Facts', N + 'dwarf-planets/pluto/facts/'], fCeres: ['NASA 穀神星 Facts', N + 'dwarf-planets/ceres/facts/'],
  fKuiper: ['NASA 古柏帶 Facts', N + 'solar-system/kuiper-belt/facts/'], fComets: ['NASA 彗星 Facts', N + 'solar-system/comets/facts/'],
  sunspots: ['NASA 馬歇爾太空中心：太陽黑子', D.sources.sunspots], moonkit: ['NASA SVS 月球地圖', 'https://svs.gsfc.nasa.gov/4720'],
  occator: ['NASA：穀神星亮斑來自地下鹹水', 'https://www.nasa.gov/missions/dawn/mystery-solved-bright-areas-on-ceres-come-from-salty-water-below/'], ceresMap: ['NASA 穀神星地圖 PIA20354', N + 'photojournal/colorized-map-of-ceres-mercator-projection/'],
  belt: ['EarthSky：小行星帶', D.sources.asteroidBelt], aps: ['APS Physics：學生的天文迷思研究', D.sources.myths], redSpot: ['AGU：大紅斑的年齡', D.sources.redSpot],
  neptuneColor: ['牛津大學：海王星真正的顏色', D.sources.neptuneColor], plutoMap: ['NASA 冥王星地圖 PIA11707', D.sources.plutoMap],
  halley: ['NASA 哈雷彗星', D.sources.halley], halleyEsa: ['ESA 哈雷彗星', D.sources.halleyEsa], kuiper: ['NASA JPL 古柏帶（PDF）', D.sources.kuiper], oort: ['NASA 歐特雲', D.sources.oort], oortFacts: ['NASA 歐特雲 Facts', D.sources.oortFacts],
  voyager: ['NASA：航海家 1 號到達 1 光日', D.sources.voyager], voyStatus: ['NASA 航海家部落格 2026-12-10', D.sources.voyagerStatus], voyFaq: ['NASA 航海家常見問題', N + 'mission/voyager/frequently-asked-questions/'], golden: ['NASA 金唱片', N + 'mission/voyager/voyager-golden-record-overview/'], goldenText: ['NASA JPL：金唱片上的手刻字', 'https://jpl.nasa.gov/blog/2015/10/voyager-golden-record-inscription-1977'],
  proxima: ['NASA 比鄰星', D.sources.proxima], proxB: ['ESO：發現比鄰星 b', 'https://www.eso.org/public/news/eso1629/'], wProxima: ['維基百科 Proxima Centauri', W + 'Proxima_Centauri'],
  sirius: ['NASA Night Sky Network：天狼星', D.sources.sirius], siriusEsa: ['ESA：替天狼星伴星量體重', D.sources.siriusEsa], wSirius: ['維基百科 Sirius', W + 'Sirius'], zhSirius: ['維基百科 天狼星（引《宋史》）', 'https://zh.wikipedia.org/wiki/%E5%A4%A9%E7%8B%BC%E6%98%9F'],
  polSize: ['Evans 等 2024（CHARA 陣列）', D.sources.polarisSize], polDist: ['哈佛史密松天文中心：北極星', D.sources.polarisDistance], wPolaris: ['維基百科 Polaris', W + 'Polaris'], wPrec: ['維基百科 Axial precession', W + 'Axial_precession'],
  betel: ['StarDate：參宿四的距離', D.sources.betelgeuse], betelSize: ['Joyce 等 2020', D.sources.betelgeuseSize], wBetel: ['維基百科 Betelgeuse', W + 'Betelgeuse'], zhXin: ['維基百科 心宿', 'https://zh.wikipedia.org/wiki/%E5%BF%83%E5%AE%BF'],
  galaxy: ['NASA Chandra：我們的銀河系', D.sources.galaxy], eht: ['ESO：第一張銀心黑洞影像', 'https://www.eso.org/public/news/eso2208-eht-mw/'], wGalYear: ['維基百科 Galactic year', W + 'Galactic_year'],
  lmc: ['NASA APOD：大麥哲倫雲', D.sources.lmc], wLmc: ['維基百科 Large Magellanic Cloud', W + 'Large_Magellanic_Cloud'], wHuman: ['維基百科 Early human migrations', W + 'Early_human_migrations'],
  ly: ['NASA Space Place：光年', D.sources.lightYear], wAndro: ['維基百科 Andromeda Galaxy', W + 'Andromeda_Galaxy'], andFuture: ['ESA：銀河系的命運', D.sources.andromedaFuture],
  wCaloris: ['維基百科 Caloris Planitia', W + 'Caloris_Planitia'], wOlympus: ['維基百科 Olympus Mons', W + 'Olympus_Mons'], wVM: ['維基百科 Valles Marineris', W + 'Valles_Marineris'], wYushan: ['維基百科 Yushan', W + 'Yushan_(mountain)'], wHex: ["維基百科 Saturn's hexagon", W + 'Saturn%27s_hexagon'],
  wUranus: ['維基百科 Uranus', W + 'Uranus'], wSpot: ['維基百科 Great Dark Spot', W + 'Great_Dark_Spot'], wPlutoGeo: ['維基百科 Geography of Pluto', W + 'Geography_of_Pluto'], wTaiwan: ['維基百科 Geography of Taiwan', W + 'Geography_of_Taiwan'], wSun: ['維基百科 Sun', W + 'Sun'],
  wNepDisc: ['維基百科 Discovery of Neptune', W + 'Discovery_of_Neptune'], wBurney: ['維基百科 Venetia Burney', W + 'Venetia_Burney'], wCeres: ['維基百科 Ceres', W + 'Ceres_(dwarf_planet)'], cereal: ['Wiktionary cereal', 'https://en.wiktionary.org/wiki/cereal'], wMake: ['維基百科 Makemake（神話）', W + 'Makemake_(deity)'], wHaumea: ['維基百科 Haumea', W + 'Haumea'], wOort: ['維基百科 Oort cloud', W + 'Oort_cloud'],
  halley240: ['Astronomy 雜誌：西元前 240 年', 'https://www.astronomy.com/?p=169753'],
  tMoon: ['維基文庫〈望月懷遠〉', S + '望月懷遠'], tSun: ['維基文庫〈日出入行〉', S + '日出入行'], tShi27: ['維基文庫《史記》卷 27 天官書', S + '史記/卷027'], tShi6: ['維基文庫《史記》卷 6 秦始皇本紀', S + '史記/卷006'], tShijing: ['維基文庫《詩經・大東》', S + '詩經/大東'], tGuoyu: ['維基文庫《國語》卷 3', S + '國語/卷03'], tSu: ['維基文庫〈江城子・密州出獵〉', S + '江城子_(蘇軾)/江城子_(密州出獵)'], tLunyu: ['維基文庫《論語・為政》', S + '論語/爲政第二'], tDu: ['維基文庫〈贈衛八處士〉', S + '贈衛八處士'], tCao: ['維基文庫〈觀滄海〉', S + '觀滄海'],
};
const link = (k) => {
  if (!P[k]) throw new Error(`沒有來源 ${k}`);
  return `[${P[k][0]}](${encodeURI(decodeURI(P[k][1])).replace(/\(/g, '%28').replace(/\)/g, '%29')})`;
};
// 'a,b' = sources; '=…' = our own calculation; '?…' = no source text found; '!…' = remark.
const cite = (spec) => spec.split('|').map((s) => (s[0] === '=' ? `🧮 ${s.slice(1)}` : s[0] === '?' ? `❓ ${s.slice(1)}` : s[0] === '!' ? `⚠️ ${s.slice(1)}` : `📖 ${s.split(',').map(link).join('、')}`)).join('；');

// Per body: size, distance, intro, analogy, myth, one entry per hotspot (in order), culture.
const X = {
  moon: { size: 'nssdc', dist: 'moonfact', intro: 'fMoon', analogy: '=地球縮成 24 cm → 月球 6.5 cm（網球約 6.7 cm）、距離 7.2 m', hot: ['fMoon,moonkit', 'fMoon', '=384,400 km ÷ 光速 = 1.28 秒'], text: 'tMoon' },
  sun: { size: 'sun', dist: 'nssdc', intro: 'fSun', analogy: '=太陽 24 cm → 地球 2.2 mm、距離 25.8 m', myth: 'aps|=1,392,000 ÷ 12,756 = 109 倍|fSun', hot: ['sunspots', 'fSun|?「放下好幾個地球」這句沒有在來源頁找到原文', '=1.496 億 km ÷ 光速 = 499 秒 = 8 分 19 秒', 'wSun'], text: 'tSun' },
  mercury: { size: 'nssdc', dist: 'nssdc', intro: 'fMercury', analogy: '=水星 0.84 mm、距離 10.0 m', hot: ['fMercury,wCaloris', 'fMercury|=430 −（−180）= 610 °C'], text: 'tShi27' },
  venus: { size: 'nssdc', dist: 'nssdc', intro: 'fVenus|!NASA 此頁寫 467 °C，網站寫「約 465 °C」，在誤差內', analogy: '=直徑是地球的 95%；「個性相反」是比喻', hot: ['fVenus|!NASA 寫 93 倍，網站寫「約 90 倍」', 'fVenus', 'fVenus,venusfact'], text: 'tShijing' },
  mars: { size: 'nssdc', dist: 'nssdc', intro: 'fMars', analogy: '=地球縮成 24 cm → 火星 12.8 cm', hot: ['wOlympus,wYushan|=21.9 ÷ 3.95 = 5.5 倍', 'fMars|?NASA 頁確認有極冠和水冰，「乾冰」沒有在這頁找到原文', 'wVM,fMars'], text: 'tShi27' },
  ceres: { size: 'fCeres', dist: 'ceresPage', intro: 'fCeres,belt', analogy: 'belt|=1 km → 1 cm，100 萬 km → 10 km', myth: 'belt', hot: ['occator,ceresMap', 'belt'], text: 'fCeres,wCeres' },
  jupiter: { size: 'nssdc', dist: 'nssdc', intro: 'fJupiter,jupfact|=NASA 質量表：1,898 ÷ 其他七顆行星合計約 769 = 2.47 倍', analogy: 'jupfact|!體積比是 1,321；NASA 介紹頁用較保守的「1,000 個」（球塞球會有空隙）', hot: ['redSpot,fJupiter', 'fJupiter', 'fJupiter'], text: 'tGuoyu,fJupiter' },
  saturn: { size: 'nssdc', dist: 'nssdc', intro: 'fSaturn', analogy: 'fSaturn', hot: ['ring,fSaturn|=136,775 × 2 = 27.4 萬 km', 'fSaturn,wHex'], text: 'tShi27,saturnfact' },
  uranus: { size: 'nssdc', dist: 'nssdc', intro: 'fUranus', analogy: 'wUranus', hot: ['fUranus', 'fUranus'], text: 'fUranus|!「音樂家」「自家院子」是一般史料說法，這次查的 NASA 頁沒有寫到' },
  neptune: { size: 'nssdc', dist: 'nssdc', intro: 'fNeptune,neptuneColor', analogy: '=45.15 億 km ÷ 58 億 = 778 m；走路每小時 4.7 km 約 10 分鐘', myth: 'neptuneColor', hot: ['fNeptune', 'fNeptune,wSpot', 'neptuneColor'], text: 'wNepDisc' },
  pluto: { size: 'nssdc', dist: 'nssdc', intro: 'fPluto', analogy: 'wTaiwan|=2,376 ÷ 394 = 6.0 倍', hot: ['plutoMap,wPlutoGeo', 'fPluto', 'plutoMap|!「極夜」的原因在這頁沒有寫到，是依冥王星當時的季節說明'], text: 'fPluto,wBurney' },
  halley: { size: 'halleyEsa', dist: 'halley|?「2023 年底過遠日點」沒有在這頁找到原文；NASA 寫 1948 年那次遠日點是 35.25 AU', intro: 'halley', analogy: '=「城市大小」是比喻（核心長 16 km）', myth: 'fComets', hot: ['fComets', 'halleyEsa,halley'], text: 'tShi6,halley240' },
  kuiper: { size: 'kuiper', dist: 'kuiper|!這是你規格指定的 PDF，程式讀不到文字，請自己打開確認；NASA Facts 寫主要區域約 30–50 AU', intro: 'fKuiper', analogy: 'fKuiper', hot: ['fKuiper,wMake,wHaumea', 'fKuiper|!NASA 指出更外面還有「離散盤」，可延伸到約 1,000 AU'], text: 'fKuiper,wMake,wHaumea' },
  voyager1: { size: 'voyFaq', dist: 'voyager', intro: 'voyager', analogy: 'voyager', myth: 'aps|=光速 × 86,400 秒 = 259 億 km', hot: ['golden', 'voyFaq,voyStatus|?「約 20 瓦」沒有在來源頁找到原文', 'voyager'], text: 'goldenText' },
  oort: { size: 'oortFacts', dist: 'oortFacts', intro: 'oortFacts', analogy: '=100,000 AU ÷ 63,200 AU／光年 = 1.58 光年；÷ 4.24 = 37%', note: 'oortFacts|!NASA 用的字是 theorized（理論推測）', hot: ['oortFacts', 'oortFacts'], text: 'oortFacts,wOort' },
  proxima: { size: 'wProxima', dist: 'proxima', intro: 'proxima,proxB', analogy: '=4.24 光年 ÷ 58 億 = 6,916 km；台北到雪梨約 7,250 km', myth: 'aps,ly', hot: ['wProxima', 'proxB'], text: 'wProxima|!該頁寫 73,775 年，和「七萬多年」相符' },
  sirius: { size: 'siriusEsa', dist: 'sirius', intro: 'wSirius,siriusEsa', analogy: 'wSirius', myth: 'aps|=2,380,000 ÷ 12,756 = 187 倍', hot: ['siriusEsa', 'wSirius'], text: 'tSu,zhSirius' },
  polaris: { size: 'polSize,wPolaris', dist: 'polDist', intro: 'wPolaris', analogy: '=「指南針」是比喻', myth: 'aps', hot: ['=北極星仰角約等於觀測地緯度；台灣約 22–25°N', 'polSize,wPolaris'], text: 'tLunyu,wPrec' },
  betelgeuse: { size: 'betelSize', dist: 'betel', intro: 'wBetel', analogy: 'wBetel|=764 倍太陽半徑 = 3.55 AU（火星 1.5、小行星帶 2.2–3.2 AU）', myth: 'betel', hot: ['wBetel', 'wBetel,betelSize'], text: 'tDu,zhXin' },
  'galactic-center': { size: 'galaxy', dist: 'galaxy', intro: 'galaxy', analogy: '=26,000 ÷ 半徑 50,000 = 52%|!同一個 NASA Chandra 頁另寫「約三分之二」', hot: ['eht', 'galaxy,wGalYear'], text: 'tCao' },
  lmc: { size: 'lmc,wLmc', dist: 'lmc', intro: 'lmc,wLmc', analogy: '=「小跟班」是比喻', hot: ['wLmc', 'wHuman|=距離 16 萬光年 → 光走了 16 萬年'], text: 'wLmc' },
  andromeda: { size: 'wAndro', dist: 'ly', intro: 'ly,wAndro', analogy: 'ly', myth: 'ly', hot: ['wAndro', 'andFuture'], text: 'wAndro' },
};
P.ceresPage = ['NASA 穀神星', D.sources.ceres];

const out = [];
const w = (...l) => out.push(...l);
const cell = (s) => String(s).replace(/\|/g, '｜').replace(/\n/g, ' ');
const q = (f) => f.toLocaleString('en-US');

w('# 天體資料與來源', '',
'> VR數實天文館｜複查與學習用。文字和數字由 `npm run build-docs` 直接從網站資料檔產生，和網站上看到的一致。來源於 2026-12-22 查核。', '',
'## 怎麼用這份資料', '',
'- 每一句說明後面都標了來源。複查時點連結，在原網頁用 Ctrl+F 搜尋關鍵數字。',
'- 📖 來源頁有談到這件事　🧮 由其他數字算出來（附算式）　⚠️ 來源說法不同，或需要留意　❓ 沒找到原文，請你優先查',
'- 查核方式：用程式下載各網頁，比對關鍵數字和詞語。不是逐字翻譯比對，所以「有來源」不等於每個形容詞都有出處。',
'- NASA 網頁多為英文。維基百科只用在 NASA 沒寫到的細節；正式報告建議再追到它引用的論文。', '');

w('## 先看這裡：建議優先複查', '',
'這次逐條比對來源時，發現下面幾處值得你判斷。**網站內容還沒有改**，要改請告訴我。', '',
'| 項目 | 網站現在寫 | 來源怎麼說 | 我的建議 |', '|---|---|---|---|',
`| 仙女座星系直徑 | 約 22 萬光年 | ${link('wAndro')}：152,000 光年（D25 等光度直徑）。星系沒有明確邊緣，量法不同差很多 | 改成「約 15 萬–22 萬光年」較穩妥 |`,
`| 大麥哲倫雲直徑 | 約 15,000 光年 | ${link('lmc')}：約 15,000；${link('wLmc')}：32,200 | 可保留，報告中註明量法不同 |`,
`| 參宿四何時爆炸 | 估計還要約十萬年 | ${link('wBetel')}：很可能在「未來十萬年內」 | 改成「可能在未來十萬年內」 |`,
`| 妊神星是「創世之神」 | 古柏帶的句子 | ${link('wHaumea')}：夏威夷的生育女神；${link('wMake')}：創造人類的神 | 改成「各民族的神話之神」 |`,
`| 哈雷彗星核心大小 | 16 × 8 × 8 km（ESA） | ${link('halley')}：15 × 8 km | 可保留，兩者都是概數 |`,
`| 木星裝得下幾個地球 | 約 1,300 個 | ${link('jupfact')}：體積比 1,321；${link('fJupiter')}：1,000 個 | 可保留，改說「體積是地球的約 1,300 倍」更精確 |`,
`| 北極星距離 | 447 光年 | ${link('polDist')}：445.5；${link('wPolaris')}：446.5 ± 1.1。早期研究從 326 到 522 都有 | 可保留。你原本規格寫 320 光年，來自較早的資料 |`,
'| 日珥「放下好幾個地球」 | 太陽熱點 | 這次查的 NASA 頁沒有這句 | ❓ 請另找來源，或刪掉 |',
'| 航海家發射功率「約 20 瓦」 | 航海家熱點 | 這次查的 NASA 頁沒有這句 | ❓ 請另找來源，或刪掉 |',
`| 太陽系在銀河系的位置 | 離中心「一半多一點」 | ${link('galaxy')}：同一頁寫 26,000 光年，也寫「約三分之二」。用直徑 10 萬光年算是 52% | 可保留 |`,
`| 火星冰冠有乾冰 | 火星熱點 | 引用的 NASA 頁只寫到水冰與極冠 | ❓ 請補一個寫到二氧化碳冰的來源 |`,
`| 哈雷 2023 年底過遠日點 | 哈雷介紹卡 | 引用的 NASA 頁沒有寫年份 | ❓ 請補來源 |`,
`| 牛津大學海王星研究 | 海王星的顏色 | 該網站擋自動讀取，這次無法重看；${link('fNeptune')} 也寫到 2024 年重新處理後兩者很像 | 請用瀏覽器打開確認 |`, '',
'會隨時間改變的資料：航海家 1 號的距離和通訊狀態（截至 2026-12-10）、比鄰星等恆星的最新測量值。', '');

w('## 基本觀念與換算', '',
'| 名稱 | 數值 | 說明 |', '|---|---|---|',
`| 光速 | ${q(C.lightSpeedKmPerS)} km/s | 國際定義值，沒有誤差 |`,
`| 1 AU（天文單位） | ${q(C.auKm)} km | 地球到太陽的平均距離。精確定義是 149,597,870.7 km，網站取概數 |`,
`| 1 光年 | 9.46 兆 km | 光走一年的**距離**，不是時間 |`,
`| 1 光日 | 約 259 億 km | 光走一天的距離 |`,
'| 籃球比例 | 1：58 億 | 把太陽（139.2 萬 km）縮成 24 cm 的籃球 |', '',
'**光行時間** = 距離 ÷ 光速。例：地球到太陽 149,600,000 ÷ 299,792.458 = 499 秒 = 8 分 19 秒。', '',
'**籃球比例下的距離** = 實際距離 ÷ 58 億。例：海王星 45.15 億 km → 778 m。', '',
'**介紹卡和測距的數字為什麼不同？** 行星一直繞太陽轉，和地球的距離不固定。介紹卡寫「與太陽的平均距離」；測距用「兩者與太陽的平均距離相減」，大約是最接近時的距離。例：火星 2.28 億 − 1.496 億 = 0.784 億 km。', '');

w('## 數據總表', '',
'| 排 | 天體 | 類型 | 直徑或大小 | 距離 | 光行時間（從地球量） | 籃球比例下離地球 |', '|---|---|---|---|---|---|---|');
for (const b of D.bodies.filter((b) => b.row)) {
  const d = describeBody(b, D);
  const strip = (s) => s.replace(/^(大小|直徑)：/, '').replace(/^與(太陽|地球)(平均)?距離 ?/, (m, a) => `距${a} `);
  w(`| ${b.row} | ${b.name} | ${b.type} | ${strip(d.size ?? (b.widthLy ? `${q(b.widthLy)} 光年` : '—'))} | ${cell(strip(d.distance))} | ${b.measureApprox ? '約 ' : ''}${d.lightText} | ${formatLength(basketballMeters(measureKm(b, C), C))} |`);
}
w(`| — | 地球 | 類地行星 | ${q(by.earth.diameterKm)} km | 距太陽 1.5 億 km（1 AU） | — | （整間教室＝地球） |`, '',
'測距用的距離是近似值，實際會隨行星位置改變。', '');

const rowNote = { 1: '離我們最近的鄰居，還有一顆恆星：太陽。', 2: '巨大的行星，和更遠的冰冷世界。', 3: '太陽的勢力範圍到哪裡？人類又走到哪裡？', 4: '離開太陽系。距離單位從公里換成光年。', 5: '最大的尺度：由數千億顆恆星組成的星系。' };
for (const r of D.rows) {
  w(`## 第 ${r.row} 排｜${r.theme}`, '', rowNote[r.row], '');
  for (const b of D.bodies.filter((x) => x.row === r.row)) {
    const x = X[b.id], d = describeBody(b, D), c = culture[b.id], sz = sizeKm(b, C);
    if (x.hot.length !== b.hotspots.length) throw new Error(`${b.id} 熱點數不符`);
    if (!!b.myth !== !!x.myth) throw new Error(`${b.id} 迷思來源不符`);
    w(`### ${b.name}（${b.type}）`, '', '**數據**', '', '| 項目 | 內容 | 來源 |', '|---|---|---|');
    w(`| 大小 | ${cell((d.size ?? '').replace(/^(大小|直徑)：/, ''))}${b.sizeNote ? `（${cell(b.sizeNote)}）` : ''} | ${cite(x.size)} |`);
    if (sz && b.id !== 'voyager1') w(`| 和地球相比 | ${sz / by.earth.diameterKm >= 1 ? `直徑是地球的 ${sz / by.earth.diameterKm >= 1e8 ? `${q(Math.round(sz / by.earth.diameterKm / 1e8))} 億`.trim() : q(+(sz / by.earth.diameterKm).toPrecision(3))} 倍` : `地球直徑是它的 ${q(+(by.earth.diameterKm / sz).toPrecision(3))} 倍`} | 🧮 直徑相除 |`);
    w(`| 距離 | ${cell(d.distance)}${b.distance?.km ? `<br>原始值${['kuiper', 'oort'].includes(b.id) ? '（取內緣）' : ''} ${q(b.distance.km)} km` : ''} | ${cite(x.dist)} |`, `| 光行時間 | ${d.light} | 🧮 距離 ÷ 光速 |`);
    if (sunDistanceKm(b) && b.id !== 'sun') w(`| 測距用的距離 | ${d.measureText}，光走 ${d.lightText}（近似） | 🧮 ${b.id === 'oort' ? '取內緣 2,000 AU' : '與太陽距離相減'} |`);
    w(`| 籃球比例 | 離地球 ${formatLength(basketballMeters(measureKm(b, C), C))} | 🧮 距離 ÷ 58 億 |`);
    if (b.tilt) w(`| 自轉軸傾角 | ${b.tilt}° | ${cite('nssdc')} |`);
    if (b.ring) w(`| 主環 | 內緣半徑 ${q(b.ring.innerKm)} km、外緣 ${q(b.ring.outerKm)} km、厚約 ${b.ring.thicknessM} m | ${cite('ring,fSaturn')} |`);
    w('', '**介紹**', '', b.intro, '', `來源：${cite(x.intro)}`, '', `**比喻**：${b.analogy}`, '', `來源：${cite(x.analogy)}`, '');
    if (b.note) w(`**注意**：${b.note}`, '', `來源：${cite(x.note)}`, '');
    if (b.myth) w(`**迷思破解**：❌ ${b.myth.wrong}　→　✅ ${b.myth.right}`, '', `來源：${cite(x.myth)}`, '');
    w('**近看熱點**', '', '| 標題 | 說明 | 來源 |', '|---|---|---|');
    b.hotspots.forEach((h, k) => w(`| ${h.title} | ${cell(h.text)} | ${cite(x.hot[k])} |`));
    w('', `**星與文**：${c.quote}`, '', `${c.from}${c.kind === 'story' ? '（本專題自己寫的句子，不是引文）' : ''}。${c.note}`, '', `來源：${cite(x.text)}`, '');
  }
}

// Constellations
const names = {
  orion: ['參宿四', '參宿五', '參宿一', '參宿二', '參宿三', '參宿六', '參宿七', '觜宿一'],
  bigdipper: ['天樞', '天璇', '天璣', '天權', '玉衡', '開陽', '搖光'],
  cassiopeia: ['仙后座 ε', '仙后座 δ', '仙后座 γ', '仙后座 α', '仙后座 β'],
  cygnus: ['天津四（α）', '天鵝座 γ', '輦道增七（β）', '天鵝座 ε', '天鵝座 δ'],
  scorpius: ['天蠍座 β', '天蠍座 δ', '天蠍座 π', '心宿二（α）', '天蠍座 τ', '天蠍座 ε', '天蠍座 μ', '天蠍座 ζ', '天蠍座 η', '天蠍座 θ', '天蠍座 ι', '天蠍座 κ', '天蠍座 λ'],
  leo: ['軒轅十四（α）', '獅子座 η', '獅子座 γ', '獅子座 ζ', '獅子座 μ', '獅子座 ε', '獅子座 δ', '五帝座一（β）', '獅子座 θ'],
};
const learn = {
  orion: '冬季夜空最好認的星座。中間三顆連成「腰帶」，沿腰帶往左下延伸就是天狼星。左上的參宿四是紅超巨星，右下的參宿七是藍白色。',
  bigdipper: '不是一個完整的星座，是大熊座的一部分。把天璇→天樞的連線延長約 5 倍，就找到北極星。',
  cassiopeia: '五顆星排成 W 或 M 形。北斗七星沉到地平線附近時，可以改用它找北極星。',
  cygnus: '又稱北十字，在夏季銀河上展翅。天津四和織女星、牛郎星組成夏季大三角。',
  scorpius: '夏季南方低空的大勾子。紅色的心宿二就是「參與商」的「商」，和獵戶座的參宿幾乎在天空兩側，不會同時高掛。',
  leo: '春季星座。獅子頭像一個反過來的問號，問號底端是軒轅十四。',
};
w('## 天花板上的星座', '',
'6 個星座、47 顆星。位置用 J2000 座標（赤經、赤緯），和 [HYG 星表](https://github.com/astronexus/HYG-Database) 逐顆比對過；從下往上看的方向和真實夜空一致。每個星座的大小與旋轉角度配合天花板。下面的認星說明是一般觀星常識，沒有逐句附來源。', '');
for (const s of decor.constellations) {
  if (names[s.id].length !== s.stars.length) throw new Error(s.id);
  w(`### ${s.name}（${s.room}）`, '', `展場標籤：「${s.tag}」。${learn[s.id]}`, '', '| 星 | 赤經（時） | 赤緯（度） | 視星等 |', '|---|---|---|---|');
  s.stars.forEach((t, k) => w(`| ${names[s.id][k]} | ${t[0]} | ${t[1]} | ${t[2]} |`));
  w('');
}
w('視星等越小越亮：1 等星約比 6 等星亮 100 倍。', '');

w('## 比例模型', '', '### 走廊：籃球比例太陽系步道（1：58 億，大小和距離都照比例）', '',
'| 天體 | 縮小後的直徑 | 離籃球太陽 |', '|---|---|---|');
for (const id of ['sun', 'mercury', 'venus', 'earth', ...decor.scaleWalk.beyond]) {
  const b = by[id], km = sunDistanceKm(b) ?? measureKm(b, C);
  w(`| ${b.name}${decor.scaleWalk.beyond.includes(id) ? '（牌子上的數字）' : ''} | ${formatLength(basketballMeters(b.diameterKm, C))} | ${id === 'sun' ? '起點' : formatLength(basketballMeters(km, C))} |`);
}
w('', '走廊上吊的行星球放大了 60 倍，旁邊有標明，否則小到看不見。', '', '### 協作坊：大小比例展示桌（1：20 億，只有大小照比例）', '', '| 天體 | 桌上的直徑 |', '|---|---|');
for (const id of decor.sizeLineup.bodies) w(`| ${by[id].name} | ${formatLength((by[id].diameterKm * 1000) / decor.sizeLineup.ratio)} |`);
w('', `來源：直徑與距離同上（${link('nssdc')}、${link('sun')}），🧮 除以比例。`, '');

w('## 太空中的背景星空', '',
'- **亮星**：5,080 顆，6 等以上（肉眼可見的範圍），位置、亮度、顏色來自 [Yale 亮星星表](https://github.com/brettonw/YaleBrightStarCatalog)。',
'- **銀河**：[Solar System Scope](https://www.solarsystemscope.com/textures/) 的全景圖（CC BY 4.0）。',
'- 天體貼圖的來源與修改見 `CREDITS.md`。太陽以外的恆星表面、彗核形狀和星系是示意圖，不是照片。', '');

const used = new Set();
JSON.stringify(X, (k, v) => (typeof v === 'string' && v.split('|').forEach((s) => /^[=?!]/.test(s) || s.split(',').forEach((t) => used.add(t))), v));
w('## 全部來源', '');
for (const [title, test] of [['NASA、ESA、ESO 與研究機構', (u) => /nasa|esa\.int|eso\.org|harvard|ox\.ac/.test(u)], ['論文、學會與科普媒體', (u) => /arxiv|aps\.org|agu\.org|earthsky|stardate|astronomy\.com/.test(u)], ['古籍原文（維基文庫）', (u) => /wikisource/.test(u)], ['維基百科與字典（補充細節）', (u) => /wikipedia|wiktionary/.test(u)]]) {
  w(`**${title}**`, '');
  for (const k of used) if (test(P[k][1])) w(`- ${link(k)}`);
  w('');
}
fs.writeFileSync('docs/天體資料與來源.md', out.join('\n').replace(/ 億 倍/g, ' 億倍').replace(/\n{3,}/g, '\n\n'));
const text = out.join('\n');
console.log(`docs/天體資料與來源.md：${out.length} 行，${used.size} 個來源，❓ ${(text.match(/\| ?[^|]*❓/g) || []).length}`);
