// Floor knowledge from the offline sample map (src/config/layout.json):
// which grid cells are free floor (walkable) and which room/zone a point belongs to.
// The fine map (src/config/walk-map.json, 10 cm cells) says where a visitor's body fits.
export function createFloorMap(layout, walkMap) {
  const { cell, x0, z0, w, h } = walkMap;
  const bits = Uint8Array.from(atob(walkMap.bits), (c) => c.charCodeAt(0));
  const fits = (i, j) => i >= 0 && j >= 0 && i < w && j < h && !!(bits[(j * w + i) >> 3] & (1 << ((j * w + i) & 7)));
  const { floorY } = layout;
  const free = [];
  for (const p of layout.points) {
    if (p.room) free.push(p);
  }

  return {
    floorY,
    isWalkable(x, z) {
      return fits(Math.floor((x - x0) / cell), Math.floor((z - z0) / cell));
    },
    // Closest place within `reach` metres that passes `test`; null if there is none.
    nearestFree(x, z, test, reach = 0.6) {
      let best = null, bestD = reach;
      const n = Math.ceil(reach / cell), ci = Math.floor((x - x0) / cell), cj = Math.floor((z - z0) / cell);
      for (let j = cj - n; j <= cj + n; j++)
        for (let i = ci - n; i <= ci + n; i++) {
          const px = x0 + (i + 0.5) * cell, pz = z0 + (j + 0.5) * cell, d = Math.hypot(px - x, pz - z);
          if (d < bestD && fits(i, j) && test(px, pz)) (bestD = d), (best = { x: px, z: pz });
        }
      return best;
    },
    zoneAt(x, z) {
      let best = null;
      let bestD = Infinity;
      for (const p of free) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      return best?.room ?? null;
    },
  };
}
