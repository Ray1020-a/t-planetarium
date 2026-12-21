// Turns the J2000 star coordinates in decor.json into flat ceiling shapes.
// stars: [right ascension (hours), declination (degrees), magnitude]
//
// Returned points are [x, z, brightness] in metres-per-unit-span (longest side = 1),
// centred, for a chart lying on the ceiling and read from below. The sky is seen from the
// inside, so with north toward −z, west (the right-hand side for a viewer facing south
// with north up) is −x. Plotting it the other way round would show a mirror image.
export function projectConstellation(c) {
  const rad = Math.PI / 180;
  const v = c.stars.map(([ra, dec]) => [Math.cos(dec * rad) * Math.cos(ra * 15 * rad), Math.cos(dec * rad) * Math.sin(ra * 15 * rad), Math.sin(dec * rad)]);
  const m = [0, 1, 2].map((k) => v.reduce((s, p) => s + p[k], 0));
  const ra0 = Math.atan2(m[1], m[0]);
  const dec0 = Math.atan2(m[2], Math.hypot(m[0], m[1]));
  // Gnomonic projection: east = +e, north = +n.
  let pts = c.stars.map(([ra, dec]) => {
    const a = ra * 15 * rad - ra0, d = dec * rad;
    const k = Math.sin(dec0) * Math.sin(d) + Math.cos(dec0) * Math.cos(d) * Math.cos(a);
    const e = (Math.cos(d) * Math.sin(a)) / k;
    const n = (Math.cos(dec0) * Math.sin(d) - Math.sin(dec0) * Math.cos(d) * Math.cos(a)) / k;
    return [e, -n]; // seen from below: east is +x (left), north is −z (top)
  });
  const range = (k) => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))];
  let [x0, x1] = range(0), [z0, z1] = range(1);
  // Long side along the room's long axis (a rotation, so the shape is never mirrored).
  if (z1 - z0 > x1 - x0) {
    pts = pts.map(([x, z]) => [z, -x]);
    [x0, x1] = range(0);
    [z0, z1] = range(1);
  }
  const s = 1 / (x1 - x0);
  return pts.map(([x, z], k) => [(x - (x0 + x1) / 2) * s, (z - (z0 + z1) / 2) * s, Math.min(1, Math.max(0.35, 1.1 - c.stars[k][2] * 0.2))]);
}
