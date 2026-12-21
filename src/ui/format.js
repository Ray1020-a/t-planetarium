// Number formatting for zh-TW labels (萬/億 for big numbers, mm/cm/m/km for lengths).

const group = (n, digits = 0) => n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

// Kilometres: 4,879 km / 5,790 萬 km / 14.3 億 km
export function formatKm(km) {
  if (km >= 1e12) return `${group(km / 1e12, km >= 1e14 ? 0 : 1)} 兆 km`;
  if (km >= 1e8) return `${group(km / 1e8, km >= 1e9 ? 0 : 1)} 億 km`;
  if (km >= 1e5) return `${group(Math.round(km / 1e4))} 萬 km`;
  return `${group(Math.round(km))} km`;
}

// A length in metres, in whichever unit reads best.
export function formatLength(m) {
  if (m < 0.01) return `${group(m * 1000, m * 1000 < 1 ? 2 : 1)} mm`;
  if (m < 1) return `${group(m * 100, 1)} cm`;
  if (m < 1000) return `${group(m, m < 100 ? 1 : 0)} m`;
  if (m < 1e5) return `${group(m / 1000, m < 1e4 ? 1 : 0)} km`;
  return formatKm(Math.round(m / 1000));
}

// Light years: 4.3 光年 / 2.6 萬光年 / 250 萬光年
export function formatLy(ly) {
  if (ly >= 1e4) return `${group(ly / 1e4, ly >= 1e5 ? 0 : 1)} 萬光年`;
  return `${group(ly, ly < 10 ? 1 : 0)} 光年`;
}

export const formatAU = (au) => `${group(au, au < 10 ? 2 : au < 100 ? 1 : 0)} AU`;

// Years with 萬/億 for big numbers: 250 萬年
export function formatYears(y) {
  if (y >= 1e8) return `${group(y / 1e8, 1)} 億年`;
  if (y >= 1e4) return `${group(y / 1e4, y >= 1e5 ? 0 : 1)} 萬年`;
  return `${group(y, y < 10 ? 1 : 0)} 年`;
}

// Seconds → "8 分 19 秒" / "1.3 秒" / "4.3 年".
export function formatDuration(s) {
  if (s < 59.5) return `${group(s, s < 10 ? 1 : 0)} 秒`;
  // Round once at the shown precision, then split (avoids "23 小時 60 分").
  const sec = Math.round(s);
  if (sec < 3600) return `${Math.floor(sec / 60)} 分 ${sec % 60} 秒`;
  const min = Math.round(s / 60);
  if (min < 1440) return `${Math.floor(min / 60)} 小時 ${min % 60} 分`;
  if (s < 86400 * 365.25) return `${group(s / 86400, 1)} 天`;
  return formatYears(s / 86400 / 365.25);
}

// "1 : 58 億"
export function formatRatio(ratio) {
  return ratio >= 1e8 ? `1 : ${group(ratio / 1e8, 1).replace(/\.0$/, '')} 億` : `1 : ${group(ratio / 1e4)} 萬`;
}
