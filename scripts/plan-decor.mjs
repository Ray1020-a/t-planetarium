import fs from 'node:fs';

// Turns the floor/ceiling sample map (src/config/layout.json) into concrete
// decor placements (src/config/decor-layout.json). Pure data, no browser.
const layout = JSON.parse(fs.readFileSync('src/config/layout.json', 'utf-8'));
const decor = JSON.parse(fs.readFileSync('src/data/decor.json', 'utf-8'));
const sceneCfg = JSON.parse(fs.readFileSync('src/config/scene.json', 'utf-8'));
const VENUE = sceneCfg.venueRoom;
const ARRIVAL = { x: -6.4, z: 0.5 }; // in front of the elevator door (stelev_door)
const { step, floorY, points } = layout;
const [minX, , minZ] = layout.bbox.min;

const key = (i, j) => `${i},${j}`;
const grid = new Map();
for (const p of points) {
  p.i = Math.round((p.x - minX - step / 2) / step);
  p.j = Math.round((p.z - minZ - step / 2) / step);
  grid.set(key(p.i, p.j), p);
}
const free = points.filter((p) => p.room);
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const nearest = (pt, list) => list.reduce((best, p) => (dist(p, pt) < dist(best, pt) ? p : best), list[0]);

// Every point (free or occupied) gets the zone of its nearest free point.
for (const p of points) p.zone = p.room || nearest(p, free).room;

const isFree = (i, j) => !!grid.get(key(i, j))?.room;
const nearWall = (p) => {
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) if (!isFree(p.i + di, p.j + dj)) return true;
  return false;
};

// Dijkstra over free cells (8-connected, no corner cutting), preferring cells away from walls.
function shortestPath(start, isGoal) {
  const D = new Map([[start, 0]]);
  const prev = new Map();
  const open = new Set([start]);
  while (open.size) {
    let cur = null;
    for (const p of open) if (cur === null || D.get(p) < D.get(cur)) cur = p;
    open.delete(cur);
    if (isGoal(cur)) {
      const path = [cur];
      while (prev.has(path[0])) path.unshift(prev.get(path[0]));
      return path;
    }
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        if (!di && !dj) continue;
        const n = grid.get(key(cur.i + di, cur.j + dj));
        if (!n?.room) continue;
        if (di && dj && !(isFree(cur.i + di, cur.j) && isFree(cur.i, cur.j + dj))) continue;
        const cost = D.get(cur) + Math.hypot(di, dj) * step * (nearWall(n) ? 1.8 : 1);
        if (cost < (D.get(n) ?? Infinity)) {
          D.set(n, cost);
          prev.set(n, cur);
          open.add(n);
        }
      }
    }
  }
  return null;
}

const start = nearest(ARRIVAL, free);
const cellPath = shortestPath(start, (p) => p.room === VENUE);
if (!cellPath) throw new Error('找不到從電梯到主場地的可走路徑');
const entrance = cellPath[cellPath.length - 1];

function chaikin(pts, rounds) {
  let out = pts;
  for (let r = 0; r < rounds; r++) {
    const next = [out[0]];
    for (let k = 0; k < out.length - 1; k++) {
      const [a, b] = [out[k], out[k + 1]];
      next.push({ x: 0.75 * a.x + 0.25 * b.x, z: 0.75 * a.z + 0.25 * b.z });
      next.push({ x: 0.25 * a.x + 0.75 * b.x, z: 0.25 * a.z + 0.75 * b.z });
    }
    next.push(out[out.length - 1]);
    out = next;
  }
  return out;
}
const path = chaikin(cellPath.map((p) => ({ x: p.x, z: p.z })), 3).map((p) => [+p.x.toFixed(3), +p.z.toFixed(3)]);

// Arc-length helpers along the smoothed path.
const cum = [0];
for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
const pathLength = cum[cum.length - 1];
function at(s) {
  let k = cum.findIndex((c) => c >= s);
  if (k <= 0) k = 1;
  const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
  const x = path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t;
  const z = path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t;
  const dx = path[k][0] - path[k - 1][0], dz = path[k][1] - path[k - 1][1];
  const len = Math.hypot(dx, dz) || 1;
  return { x, z, dir: [dx / len, dz / len] };
}
const ceilAt = (x, z, radius = 0.8) => {
  // Only real ceilings: under shelves/furniture the upward ray hits the furniture instead.
  const ys = points
    .filter((p) => p.ceilY != null && p.ceilY - floorY > 2.2 && Math.hypot(p.x - x, p.z - z) <= radius)
    .map((p) => p.ceilY);
  return ys.length ? Math.min(...ys) : null;
};

// Ceiling cells for the star field: everywhere outside the venue with real head room.
const starCells = points
  .filter((p) => p.zone !== VENUE && p.ceilY != null && p.ceilY - floorY > 2.2)
  .map((p) => [p.x, p.z, p.ceilY]);

// Principal axis of a set of points (for aligning constellations with the room).
function principalAngle(pts) {
  const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const mz = pts.reduce((s, p) => s + p.z, 0) / pts.length;
  let sxx = 0, szz = 0, sxz = 0;
  for (const p of pts) {
    sxx += (p.x - mx) ** 2;
    szz += (p.z - mz) ** 2;
    sxz += (p.x - mx) * (p.z - mz);
  }
  return 0.5 * Math.atan2(2 * sxz, sxx - szz);
}

// Constellations: one per room; rooms with two (the corridor) split their cells along the long axis.
const constellations = [];
const byRoom = {};
for (const c of decor.constellations) (byRoom[c.room] ||= []).push(c);
for (const [room, list] of Object.entries(byRoom)) {
  const cells = free.filter((p) => p.room === room && p.ceilY != null && p.ceilY - floorY > 2.25);
  const angle = principalAngle(cells);
  const ax = [Math.cos(angle), Math.sin(angle)];
  const proj = (p) => p.x * ax[0] + p.z * ax[1];
  const sorted = [...cells].sort((a, b) => proj(a) - proj(b));
  list.forEach((c, n) => {
    const part = sorted.slice(Math.floor((n * sorted.length) / list.length), Math.floor(((n + 1) * sorted.length) / list.length));
    const cx = part.reduce((s, p) => s + p.x, 0) / part.length;
    const cz = part.reduce((s, p) => s + p.z, 0) / part.length;
    const anchor = nearest({ x: cx, z: cz }, part);
    const along = Math.max(...part.map(proj)) - Math.min(...part.map(proj));
    const xs = c.stars.map((s) => s[0]);
    const span = Math.max(...xs) - Math.min(...xs) || 1;
    const scale = Math.min(2.4, Math.max(1.0, along * 0.7)) / span;
    const y = ceilAt(anchor.x, anchor.z, 1.2) - 0.06;
    constellations.push({ id: c.id, x: anchor.x, z: anchor.z, y: +y.toFixed(2), angle: +angle.toFixed(3), scale: +scale.toFixed(3) });
  });
}

// Planet mobile: hang above the path inside the corridor, evenly spaced, only where there is head room.
const corridorS = [];
for (let s = 1.5; s < pathLength - 1.5; s += 0.25) {
  const p = at(s);
  const cell = nearest(p, points);
  const ceil = ceilAt(p.x, p.z, 0.4);
  if (cell.zone === '走廊' && ceil != null && ceil - floorY >= 2.3) corridorS.push(s);
}
const mobile = [];
if (corridorS.length) {
  const [s0, s1] = [corridorS[0], corridorS[corridorS.length - 1]];
  decor.planetMobile.forEach((planet, n) => {
    const target = s0 + ((s1 - s0) * (n + 0.5)) / decor.planetMobile.length;
    const s = corridorS.reduce((b, v) => (Math.abs(v - target) < Math.abs(b - target) ? v : b), corridorS[0]);
    const p = at(s);
    const ceil = ceilAt(p.x, p.z, 0.4);
    const y = Math.max(floorY + 2.05 + planet.radius, ceil - 0.2 - planet.radius);
    mobile.push({ name: planet.name, x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +y.toFixed(2), ceilY: ceil });
  });
}

// Galaxy installation: the most open free spot in the arrival lobby (小舞台).
const clearance = (p) => {
  let best = Infinity;
  for (const q of points) if (!q.room) best = Math.min(best, dist(p, q));
  return best;
};
const lobby = free.filter((p) => p.room === '小舞台' && p.ceilY != null);
const galaxySpot = lobby.reduce((b, p) => (clearance(p) > clearance(b) ? p : b), lobby[0]);
const galaxy = {
  x: galaxySpot.x,
  z: galaxySpot.z,
  y: +Math.min(floorY + 2.25, ceilAt(galaxySpot.x, galaxySpot.z, 1.0) - 0.2).toFixed(2),
  radius: +Math.min(0.95, clearance(galaxySpot) * 0.9).toFixed(2),
};

// Welcome panel: a little way along the path, set off to the side, facing the arrival point.
const w = at(Math.min(2.6, pathLength * 0.3));
const side = [-w.dir[1], w.dir[0]];
const welcome = { x: +(w.x + side[0] * 0.9).toFixed(2), z: +(w.z + side[1] * 0.9).toFixed(2), y: floorY + 1.55, lookAt: [start.x, start.z] };

// Venue entrance marker.
const beforeEntrance = cellPath[Math.max(0, cellPath.length - 3)];
const venueEntrance = { x: entrance.x, z: entrance.z, from: [beforeEntrance.x, beforeEntrance.z] };

const out = {
  generatedBy: 'scripts/plan-decor.mjs',
  floorY,
  venueRoom: VENUE,
  spawn: { x: start.x, z: start.z, lookAt: path[Math.min(path.length - 1, 12)] },
  path,
  pathLength: +pathLength.toFixed(2),
  venueEntrance,
  starCells,
  constellations,
  mobile,
  galaxy,
  welcome,
};
fs.writeFileSync('src/config/decor-layout.json', JSON.stringify(out), 'utf-8');

const markers = [
  { x: start.x, z: start.z, color: '#0f0', label: '電梯出口' },
  { x: entrance.x, z: entrance.z, color: '#f00', label: '協作坊入口' },
  { x: galaxy.x, z: galaxy.z, color: '#ff0', label: '星系' },
  { x: welcome.x, z: welcome.z, color: '#0ff', label: '歡迎牌' },
  ...constellations.map((c) => ({ x: c.x, z: c.z, color: '#f0f', label: c.id })),
  ...mobile.map((m) => ({ x: m.x, z: m.z, color: '#fa0', label: m.name })),
  ...path.filter((_, k) => k % 3 === 0).map(([x, z]) => ({ x, z, color: '#fff' })),
];
fs.writeFileSync(process.env.MARKERS_OUT || 'screenshots/decor-markers.json', JSON.stringify(markers), 'utf-8');
console.log(`path ${pathLength.toFixed(1)} m, ${cellPath.length} cells; entrance (${entrance.x}, ${entrance.z})`);
console.log(`star cells ${starCells.length}, constellations ${constellations.length}, mobile ${mobile.length}, galaxy r=${galaxy.radius} at y=${galaxy.y}`);
