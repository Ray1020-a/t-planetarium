// Floor knowledge from the offline sample map (src/config/layout.json):
// which grid cells are free floor (walkable) and which room/zone a point belongs to.
export function createFloorMap(layout) {
  const { step, floorY } = layout;
  const [minX, , minZ] = layout.bbox.min;
  const cells = new Map();
  const free = [];
  for (const p of layout.points) {
    const i = Math.round((p.x - minX - step / 2) / step);
    const j = Math.round((p.z - minZ - step / 2) / step);
    cells.set(`${i},${j}`, p);
    if (p.room) free.push(p);
  }
  const cellAt = (x, z) => cells.get(`${Math.round((x - minX - step / 2) / step)},${Math.round((z - minZ - step / 2) / step)}`);

  return {
    floorY,
    isWalkable(x, z) {
      return !!cellAt(x, z)?.room;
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
