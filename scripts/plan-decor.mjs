import fs from 'node:fs';
import { projectConstellation } from '../src/data/constellations.js';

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

// The building grid is rotated (layout.gridAngle, measured from wall normals).
// Every installation is aligned to it: angles snap to gridAngle + k·90°.
const GRID = layout.gridAngle ?? 0;
const snap = (angle) => GRID + Math.round((angle - GRID) / (Math.PI / 2)) * (Math.PI / 2);
const r3 = (v) => +v.toFixed(3);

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
  const angle = snap(principalAngle(cells));
  const ax = [Math.cos(angle), Math.sin(angle)];
  const proj = (p) => p.x * ax[0] + p.z * ax[1];
  const sorted = [...cells].sort((a, b) => proj(a) - proj(b));
  list.forEach((c, n) => {
    const part = sorted.slice(Math.floor((n * sorted.length) / list.length), Math.floor(((n + 1) * sorted.length) / list.length));
    const cx = part.reduce((s, p) => s + p.x, 0) / part.length;
    const cz = part.reduce((s, p) => s + p.z, 0) / part.length;
    const anchor = nearest({ x: cx, z: cz }, part);
    const along = Math.max(...part.map(proj)) - Math.min(...part.map(proj));
    const xs = projectConstellation(c).map((s) => s[0]);
    const span = Math.max(...xs) - Math.min(...xs) || 1;
    const scale = Math.min(1.8, Math.max(1.0, along * 0.6)) / span;
    const y = ceilAt(anchor.x, anchor.z, 1.2) - 0.08;
    constellations.push({ id: c.id, x: anchor.x, z: anchor.z, y: r3(y), angle: r3(angle), scale: r3(scale) });
  });
}

const clearance = (p) => {
  let best = Infinity;
  for (const q of points) if (!q.room) best = Math.min(best, dist(p, q));
  return best;
};
// --- True-scale walk (籃球比例): real distances measured along the trail. ---
const bodies = JSON.parse(fs.readFileSync('src/data/bodies.json', 'utf-8'));
const byId = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
const ratio = bodies.constants.basketballScale.ratio;
// Corridor pieces are floor medallions on the trail and orbs hung above them; nothing stands
// on the floor outside the venue.
const SUN_S = 0.6;
const HEADROOM = 2.05; // free height under hanging pieces
const scaleWalk = [];
for (const id of decor.scaleWalk.bodies) {
  const b = byId[id];
  const sunKm = b.id === 'sun' ? 0 : b.distanceFromSunMkm != null ? b.distanceFromSunMkm * 1e6 : b.distance.km;
  const meters = (sunKm * 1000) / ratio; // km → m, then scale
  const s = SUN_S + meters;
  if (s > pathLength) throw new Error(`${id} 的比例距離 ${meters.toFixed(1)} m 超過星軌長度 ${pathLength.toFixed(1)} m`);
  const p = at(s);
  const ceil = ceilAt(p.x, p.z, 0.5) ?? floorY + 2.6;
  // The Sun hangs in a ceiling recess: keep it below the recess edge (2.32 m), or it looks
  // cut in half from across the lobby. The others sit just under the ceiling (radius + cap).
  const y = id === 'sun' ? floorY + 2.165 : Math.max(floorY + HEADROOM + 0.13, Math.min(ceil - 0.13, floorY + HEADROOM + 0.35));
  scaleWalk.push({ id, s: r3(s), meters: r3(meters), x: r3(p.x), z: r3(p.z), y: r3(y), medalR: decor.scaleWalk.medallionRadius[id] ?? decor.scaleWalk.medallionRadius.default, dir: p.dir.map(r3) });
}

// --- Size lineup: a table inside the venue, at grid coordinates A/B from decor.json. ---
const lp = decor.sizeLineup.place;
const sizeLineup = {
  x: r3(lp.a * Math.cos(GRID) - lp.b * Math.sin(GRID)),
  z: r3(lp.a * Math.sin(GRID) + lp.b * Math.cos(GRID)),
  face: r3(GRID + Math.PI),
};

// --- Galaxy: a wide, nearly flat spiral just under the ceiling where the lobby turns into
// the corridor (decor.json galaxy.near). ---
const galaxySpot = nearest(decor.galaxy.near, free.filter((p) => p.zone !== VENUE && p.ceilY != null && p.ceilY - floorY > 2.25));
const galaxy = { x: galaxySpot.x, z: galaxySpot.z, y: r3(ceilAt(galaxySpot.x, galaxySpot.z, 0.9) - 0.12), radius: 0.8 };

// Welcome sign: hung over the trail, facing the arrival point (snapped).
const w = at(Math.min(3.2, pathLength * 0.3));
const welcome = { x: r3(w.x), z: r3(w.z), face: r3(snap(Math.atan2(start.z - w.z, start.x - w.x))) };

// Venue entrance marker; the sign hangs over the doorway facing the approach (snapped).
const beforeEntrance = cellPath[Math.max(0, cellPath.length - 3)];
const venueEntrance = {
  x: entrance.x,
  z: entrance.z,
  from: [beforeEntrance.x, beforeEntrance.z],
  face: r3(snap(Math.atan2(beforeEntrance.z - entrance.z, beforeEntrance.x - entrance.x))),
};

const out = {
  generatedBy: 'scripts/plan-decor.mjs',
  floorY,
  venueRoom: VENUE,
  spawn: { x: start.x, z: start.z, lookAt: path[Math.min(path.length - 1, 12)] },
  path,
  pathLength: +pathLength.toFixed(2),
  venueEntrance,
  starCells,
  gridAngle: GRID,
  constellations,
  scaleWalk,
  sizeLineup,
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
  ...scaleWalk.map((m) => ({ x: m.x, z: m.z, color: '#fa0', label: m.id })),
  { x: sizeLineup.x, z: sizeLineup.z, color: '#f80', label: '大小比例' },
  ...path.filter((_, k) => k % 3 === 0).map(([x, z]) => ({ x, z, color: '#fff' })),
];
fs.writeFileSync(process.env.MARKERS_OUT || 'screenshots/decor-markers.json', JSON.stringify(markers), 'utf-8');
console.log(`path ${pathLength.toFixed(1)} m, ${cellPath.length} cells; entrance (${entrance.x}, ${entrance.z})`);
console.log(`star cells ${starCells.length}, constellations ${constellations.length}, scale walk ${scaleWalk.map((m) => m.id + "@" + m.s).join(" ")}, galaxy r=${galaxy.radius} at y=${galaxy.y}`);
