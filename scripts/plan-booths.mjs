import fs from 'node:fs';

// Plans the 22 booths in the venue (src/config/booth-layout.json) from the floor
// samples. 5 rows run from the lectern (west) toward the back (east, windows); each
// booth faces the lectern side, where visitors stand. Positions are then checked
// against the real model by scripts/fit-decor.mjs (booths are fit items too).
const layout = JSON.parse(fs.readFileSync('src/config/layout.json', 'utf-8'));
const bodies = JSON.parse(fs.readFileSync('src/data/bodies.json', 'utf-8'));
const scene = JSON.parse(fs.readFileSync('src/config/scene.json', 'utf-8'));
const VENUE = scene.venueRoom;
const g = layout.gridAngle;
const A = [Math.cos(g), Math.sin(g)]; // toward the back of the room (east)
const B = [-Math.sin(g), Math.cos(g)]; // across the room
const toAB = (p) => ({ a: p.x * A[0] + p.z * A[1], b: p.x * B[0] + p.z * B[1] });
const toXZ = (a, b) => ({ x: a * A[0] + b * B[0], z: a * A[1] + b * B[1] });

const cfg = scene.booths;
const pts = layout.points.map((p) => ({ ...p, ...toAB(p) }));
const venueFree = pts.filter((p) => p.room === VENUE);
// Obstacles: occupied cells inside the venue's footprint (furniture, column) and anything outside it.
const aMin = Math.min(...venueFree.map((p) => p.a)), aMax = Math.max(...venueFree.map((p) => p.a));
const bMin = Math.min(...venueFree.map((p) => p.b)), bMax = Math.max(...venueFree.map((p) => p.b));
const blocked = pts.filter((p) => p.room !== VENUE && p.a > aMin - 1 && p.a < aMax + 1 && p.b > bMin - 1 && p.b < bMax + 1);
const clear = (a, b, r) => blocked.every((p) => Math.hypot(p.a - a, p.b - b) >= r) && venueFree.some((p) => Math.hypot(p.a - a, p.b - b) < layout.step * 0.75);

const lecternA = cfg.lecternA;
const rows = bodies.rows.map((row) => ({ ...row, ids: bodies.bodies.filter((b) => b.row === row.row).map((b) => b.id) }));
const booths = [];
const rowLabels = [];
let prev = []; // B positions of the row in front
rows.forEach((row, k) => {
  const a = lecternA + cfg.firstRowGap + k * cfg.rowSpacing;
  // Booth spot must be clear for the stand; the visitor spot in front (toward the lectern) too.
  const valid = [];
  for (let b = bMin + (cfg.wallMargin ?? 0); b <= bMax + 1e-6; b += 0.1) {
    // Rows are staggered: a visitor stands viewDistance in front, which is between two stands
    // of the row ahead, not inside one.
    const gapOk = prev.every((p) => Math.abs(p - b) >= cfg.stagger);
    const awayFrom = (cfg.obstacles || []).every((o) => Math.hypot(o.a - a, o.b - b) >= o.r + 0.2);
    // The spot where the visitor stands to look (viewDistance in front) must be clear of columns too.
    const standFree = (cfg.obstacles || []).every((o) => Math.hypot(o.a - (a - cfg.viewDistance), o.b - b) >= Math.min(o.r, 0.6) + 0.3);
    if (gapOk && awayFrom && standFree && clear(a, b, cfg.standClearance) && clear(a - cfg.visitorOffset, b, cfg.visitorClearance)) valid.push(+b.toFixed(2));
  }
  const n = row.ids.length;
  // Largest spacing that still fits n booths on valid spots (greedy), then centre the set.
  let best = null;
  for (let s = cfg.maxSpacing; s >= cfg.minSpacing - 1e-6; s -= 0.05) {
    const pick = [];
    for (const b of valid) if (!pick.length || b - pick[pick.length - 1] >= s - 1e-6) pick.push(b);
    if (pick.length >= n) {
      // Choose the n-window closest to the row's middle.
      const mid = (valid[0] + valid[valid.length - 1]) / 2;
      let w = 0, wBest = Infinity;
      for (let i = 0; i + n <= pick.length; i++) {
        const c = (pick[i] + pick[i + n - 1]) / 2;
        if (Math.abs(c - mid) < wBest) (wBest = Math.abs(c - mid)), (w = i);
      }
      best = { s, picks: pick.slice(w, w + n) };
      break;
    }
  }
  if (!best) throw new Error(`第 ${row.row} 排放不下 ${n} 個攤位（可用位置 ${valid.length}）`);
  // Visitors face the back of the room (+A), so +B is on their right: ascending b reads left → right.
  const order = [...best.picks].sort((x, y) => x - y);
  prev = order;
  row.ids.forEach((id, i) => {
    const { x, z } = toXZ(a, order[i]);
    // Intro card side: the card opens 0.7 m to the booth's left (−B) and 0.3 m forward,
    // unless a column/wall is there; then to the right (+B). Booth local +x = +B.
    // No column between the visitor's eyes and the far edge of the card.
    const inSight = (s) =>
      [0.2, 0.4, 0.6, 0.8, 1].every((t) => {
        const sa = a - cfg.viewDistance * (1 - t), sb = order[i] + s * 1.3 * t;
        return (cfg.obstacles || []).every((o) => Math.hypot(o.a - sa, o.b - sb) >= Math.min(o.r, 0.6) + 0.1);
      });
    const cardFree = (s) =>
      inSight(s) &&
      [0.4, 0.7, 1.05, 1.35].every((d) => {
        const ca = a - 0.3, cb = order[i] + s * d;
        return clear(ca, cb, 0.3) && (cfg.obstacles || []).every((o) => Math.hypot(o.a - ca, o.b - cb) >= o.r + 0.25);
      });
    const cardSide = cardFree(-1) || !cardFree(1) ? -1 : 1;
    booths.push({ id, row: row.row, x: +x.toFixed(3), z: +z.toFixed(3), face: +(g + Math.PI).toFixed(4), cardSide });
  });
  const lb = (order[0] + order[order.length - 1]) / 2;
  const L = toXZ(a - cfg.visitorOffset - 0.15, lb);
  rowLabels.push({ row: row.row, theme: row.theme, x: +L.x.toFixed(3), z: +L.z.toFixed(3), face: +(g + Math.PI).toFixed(4), spacing: +best.s.toFixed(2) });
  console.log(`第 ${row.row} 排 ${row.theme}：${n} 攤，A=${a.toFixed(2)}，間距 ${best.s.toFixed(2)} m`);
});

// Measure origin ("Earth" = the classroom): between the lectern and row 1, mid-room.
const earthB = (bMin + bMax) / 2 - 1.2;
const E = toXZ(lecternA + cfg.firstRowGap - cfg.visitorOffset - 0.2, earthB);
const out = {
  generatedBy: 'scripts/plan-booths.mjs',
  gridAngle: g,
  floorY: layout.floorY,
  axis: { east: A, across: B },
  booths,
  rowLabels,
  earth: { x: +E.x.toFixed(3), z: +E.z.toFixed(3), y: +(layout.floorY + cfg.measureLineHeight).toFixed(3) },
};
fs.writeFileSync('src/config/booth-layout.json', JSON.stringify(out, null, 1), 'utf-8');
console.log(`${booths.length} 攤；測距起點 (${out.earth.x}, ${out.earth.z})`);
