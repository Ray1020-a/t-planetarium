// Number formatting for zh-TW labels (萬/億 for big numbers, mm/cm/m/km for lengths).

const group = (n, digits = 0) => n.toLocaleString('en-US', { maximumFractionDigits: digits, minimumFractionDigits: digits });

// Kilometres: 4,879 km / 5,790 萬 km / 14.3 億 km
export function formatKm(km) {
  if (km >= 1e8) return `${group(km / 1e8, km >= 1e9 ? 0 : 1)} 億 km`;
  if (km >= 1e5) return `${group(Math.round(km / 1e4))} 萬 km`;
  return `${group(Math.round(km))} km`;
}

// A length in metres, in whichever unit reads best.
export function formatLength(m) {
  if (m < 0.01) return `${group(m * 1000, m * 1000 < 1 ? 2 : 1)} mm`;
  if (m < 1) return `${group(m * 100, 1)} cm`;
  if (m < 1000) return `${group(m, m < 100 ? 1 : 0)} m`;
  return `${group(Math.round(m / 1000 / 10) * 10)} km`;
}

// Seconds → "8 分 19 秒" / "1.3 秒" / "4.3 年".
export function formatDuration(s) {
  if (s < 60) return `${group(s, s < 10 ? 1 : 0)} 秒`;
  if (s < 3600) return `${Math.floor(s / 60)} 分 ${Math.round(s % 60)} 秒`;
  if (s < 86400) return `${Math.floor(s / 3600)} 小時 ${Math.round((s % 3600) / 60)} 分`;
  return `${group(s / 86400 / 365.25, 1)} 年`;
}

// "1 : 58 億"
export function formatRatio(ratio) {
  return ratio >= 1e8 ? `1 : ${group(ratio / 1e8, 1).replace(/\.0$/, '')} 億` : `1 : ${group(ratio / 1e4)} 萬`;
}
