import { makePanel } from '../ui/panel3d.js';
import { formatKm, formatLength, formatDuration, formatLy, formatAU, formatYears } from '../ui/format.js';
import { cardDistanceKm, measureKm, lightSeconds, basketballMeters } from '../data/bodyMath.js';

// Human-readable numbers for one body (shared by the intro card, measure mode and explore).
export function describeBody(b, bodies) {
  const C = bodies.constants;
  const km = cardDistanceKm(b, C);
  let distance;
  if (b.distance?.text) distance = `${b.distance.from === '太陽' ? '與太陽' : '與地球'}距離 ${b.distance.text}`;
  else if (b.distance?.ly != null) distance = `與地球距離約 ${formatLy(b.distance.ly)}（約 ${formatKm(km)}）`;
  else if (b.distance?.from === '太陽') distance = `與太陽平均距離 ${formatKm(km)}（${formatAU(km / C.auKm)}）`;
  else distance = `與地球距離 ${formatKm(km)}`;

  const secs = lightSeconds(km, C);
  const light =
    b.distance?.from === '太陽'
      ? `太陽光到這裡要 ${formatDuration(secs)}`
      : b.distanceLy != null
        ? `光從這裡到地球要 ${formatYears(b.distanceLy)}`
        : `光從這裡到地球要 ${formatDuration(secs)}`;

  const size = b.sizeText ? `大小：${b.sizeText}` : b.diameterKm != null ? `直徑：${b.diameterKm.toLocaleString('en-US')} km` : null;
  const mKm = measureKm(b, C);
  const ball = `籃球比例（太陽＝籃球）下，離地球 ${formatLength(basketballMeters(mKm, C))}`;
  // Earth → body, as the measure line shows it (the card's planet distances are from the Sun).
  const measureText = b.distanceLy != null ? `約 ${formatLy(b.distanceLy)}` : `約 ${formatKm(mKm)}`;
  const lightText = b.distanceLy != null ? formatYears(b.distanceLy) : formatDuration(lightSeconds(mKm, C));
  return { distance, light, size, ball, measureKm: mKm, measureText, lightText };
}

// The intro card (Stage 2): name, type, size, distance, light time, plain-language
// intro with an analogy, myth-busting, sources and 〔測距〕〔啟航〕〔關閉〕.
export function makeIntroCard(b, bodies) {
  const d = describeBody(b, bodies);
  const src = (b.sources || []).map((k) => bodies.sources[k] || k);
  const blocks = [
    { text: b.name, size: 78, weight: 700, color: '#ffffff', gap: 2 },
    { text: b.type, size: 40, color: '#7fd4ff', gap: 22 },
    ...[d.size, d.distance, d.light, d.ball].filter(Boolean).map((t, k, arr) => ({ text: t, size: 37, color: '#cfe3ff', gap: k === arr.length - 1 ? 22 : 6 })),
    { text: b.intro, size: 40, color: '#ffffff' },
    { text: `💡 ${b.analogy}`, size: 38, color: '#ffe3a3' },
  ];
  if (b.note) blocks.push({ text: `※ ${b.note}`, size: 37, color: '#ffb3c8', bg: 'rgba(90,20,50,0.55)' });
  if (b.myth) blocks.push({ text: `迷思破解｜${b.myth.wrong}\n${b.myth.right}`.replace('\n', '　'), size: 37, color: '#ffffff', bg: 'rgba(25,70,60,0.75)' });
  blocks.push({ text: `來源：${[...new Set(src.map((u) => u.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]))].join('、')}`, size: 28, color: '#8fa6cc' });
  return makePanel({
    width: 1.02,
    blocks,
    buttons: [
      { id: 'measure', label: '測距', primary: true },
      { id: 'voyage', label: '啟航', primary: true },
      { id: 'close', label: '關閉' },
    ],
  });
}
