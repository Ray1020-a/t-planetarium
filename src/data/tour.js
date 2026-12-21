import { describeBody } from '../booths/introCard.js';
import { sunDistanceKm, basketballMeters, lightSeconds } from './bodyMath.js';
import { formatKm, formatLength, formatDuration, formatLy, formatYears } from '../ui/format.js';

// Story of the automatic tour. Every number is computed from bodies.json.
// Each step: `act` (what happens first, see src/guide/guide.js) and `say` (subtitles).
export const GUIDE_NAME = '導覽員 小星';
export const TOUR_MINUTES = 4;

export function tourSteps(bodies) {
  const C = bodies.constants;
  const b = Object.fromEntries(bodies.bodies.map((x) => [x.id, x]));
  const walk = (id) => formatLength(basketballMeters(sunDistanceKm(b[id]), C));
  const small = (id) => formatLength(basketballMeters(b[id].diameterKm, C));
  const saturn = describeBody(b.saturn, bodies);
  return [
    {
      act: { lobby: true },
      say: [
        `歡迎來到 VR數實天文館！我是小星。接下來約 ${TOUR_MINUTES} 分鐘，我帶你從學校走廊，一路飛到 ${formatLy(b.andromeda.distanceLy)}外。`,
        `先抬頭看。如果把太陽縮成一顆籃球，直徑 ${formatLength(C.basketballScale.sunDiameterM)}，就是這麼大。`,
        '我們沿著地上的星軌出發。接下來走的距離，都照同樣的比例縮小。',
      ],
    },
    { act: { trail: 'mercury' }, say: [`從太陽走 ${walk('mercury')}，才到第一顆行星：水星。在這個比例下，它只有 ${small('mercury')}，像一粒沙。`] },
    {
      act: { trail: 'earth' },
      say: [
        `這裡是地球，離籃球太陽 ${walk('earth')}。真正的陽光走這段路，要 ${formatDuration(lightSeconds(sunDistanceKm(b.earth), C))}。`,
        '門後就是協作坊，22 個天體在裡面等你。走吧！',
      ],
    },
    {
      act: { booth: 'moon', card: true },
      say: [`第一站是月球，離地球最近的鄰居。光從那裡過來，只要 ${describeBody(b.moon, bodies).lightText}。`, '每個攤位都有這樣的介紹卡，待會你可以自己點開來看。'],
    },
    { act: { booth: 'jupiter', compare: true }, say: [`這是木星和地球的真實大小比例。木星的直徑，大約是地球的 ${Math.round(b.jupiter.diameterKm / b.earth.diameterKm)} 倍！`] },
    { act: { measure: 'saturn' }, say: [`現在把牆變透明，量量看土星有多遠：${saturn.measureText}，光要走 ${saturn.lightText}。`] },
    { act: { log: true }, say: ['太遠的天體畫不下，就換成對數尺：每往右一格，距離變成 10 倍。'] },
    {
      act: { voyage: 'saturn' },
      say: [
        `我們到土星了！主環外緣的直徑約 ${formatKm(b.saturn.ring.outerKm * 2)}，厚度通常卻只有 ${b.saturn.ring.thicknessM} 公尺左右。`,
        '旁邊的小地球是同樣的比例。站在這裡，地球是不是變得好小？',
      ],
    },
    { act: { home: 'saturn' }, say: [] },
    {
      act: { booth: 'proxima', card: true },
      say: [`離開太陽系，最近的恆星是比鄰星，距離 ${formatLy(b.proxima.distanceLy)}。記得：光年是距離，不是時間。`],
    },
    {
      act: { voyage: 'andromeda' },
      say: [`終點站：仙女座星系。你現在看到的光，是 ${formatYears(b.andromeda.distanceLy)}前出發的。`, '看得越遠，就是看到越久以前的宇宙。望遠鏡，其實也是一台時光機。'],
    },
    {
      act: { home: 'andromeda' },
      say: ['我們回到學校了。剛剛的旅程，從一顆籃球開始，走到了另一個星系。', '接下來換你當船長：挑一個喜歡的天體，按〔啟航〕吧！'],
    },
  ];
}
