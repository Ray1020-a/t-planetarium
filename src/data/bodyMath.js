// Derived numbers for bodies.json entries. Every astronomical number shown in the
// app goes through here, so the data file stays the only place numbers are written.

// Distance from the Sun in km (solar-system bodies only), or null.
export function sunDistanceKm(b) {
  if (b.id === 'sun') return 0;
  if (b.distanceFromSunMkm != null) return b.distanceFromSunMkm * 1e6;
  if (b.distance?.from === '太陽') return b.distance.km;
  return null;
}

// Distance shown on the intro card, in km (from the Sun or from Earth as stated).
export function cardDistanceKm(b, C) {
  if (b.distance?.km != null) return b.distance.km;
  if (b.distance?.ly != null) return b.distance.ly * C.lightYearKm;
  return sunDistanceKm(b);
}

// Distance from Earth used by the measure line and the voyage, in km.
export function measureKm(b, C) {
  if (b.measureKm != null) return b.measureKm;
  if (b.distanceLy != null) return b.distanceLy * C.lightYearKm;
  return cardDistanceKm(b, C);
}

// What a straight trip from Earth to `target` meets at body b's distance:
//   'pass' – b can lie on the way (the planets are assumed to be lined up toward the target)
//   'mark' – b is in another direction of the sky: only its distance is marked
//   null   – not on the way at all (e.g. the Sun, when flying outward)
export function onRoute(b, target, C) {
  if (b.id === target.id || measureKm(b, C) >= measureKm(target, C)) return null;
  const bs = sunDistanceKm(b), ts = sunDistanceKm(target);
  const inward = ts != null && ts < C.auKm;
  if (b.id === 'moon') return 'pass';
  if (inward) return bs != null && bs < C.auKm && bs > ts ? 'pass' : null;
  if (bs != null && bs < C.auKm) return null;
  return b.ownDirection ? 'mark' : 'pass';
}

export const lightSeconds = (km, C) => km / C.lightSpeedKmPerS;
export const basketballMeters = (km, C) => (km * 1000) / C.basketballScale.ratio;

// Size used for "compare with Earth" (km across), or null when not meaningful.
export function sizeKm(b, C) {
  if (b.diameterKm != null) return b.diameterKm;
  if (b.widthKm != null) return b.widthKm;
  if (b.widthLy != null) return b.widthLy * C.lightYearKm;
  return null;
}
