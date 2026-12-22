import * as THREE from 'three';

// Offline helper (scripts/fix-overlaps.mjs). Finds places where faces of
// two different meshes of the school model lie in the same plane, face the same way and
// overlap: the GPU cannot tell which is in front, so they flicker through each other
// (z-fighting). Faces are sampled on a CELL grid in their own plane.
const CELL = 0.03; // m
const GAP = 0.0003; // m: closer than this counts as the same plane (wider gaps resolve by themselves)

export function findCoplanar(root, { minArea = 0.004 } = {}) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverseVisible((o) => o.isMesh && !Array.isArray(o.material) && meshes.push(o));
  const byNormal = new Map(); // normal key → triangles
  const area = new Float64Array(meshes.length);
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  meshes.forEach((m, id) => {
    const P = m.geometry.attributes.position, I = m.geometry.index;
    const count = I ? I.count : P.count;
    const flip = m.matrixWorld.determinant() < 0;
    for (let t = 0; t < count; t += 3) {
      for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(P, I ? I.getX(t + k) : t + k).applyMatrix4(m.matrixWorld);
      n.crossVectors(e1.subVectors(p[1], p[0]), e2.subVectors(p[2], p[0]));
      const a = n.length() / 2;
      area[id] += a;
      if (a < 1e-4) continue;
      n.multiplyScalar((flip ? -1 : 1) / (2 * a));
      // Outward sides only: a box standing on the floor also touches it, but nobody sees that.
      {
        const s = m.material.side === THREE.BackSide ? -1 : 1;
        const key = [n.x, n.y, n.z].map((v) => Math.round(v * s * 50)).join();
        if (!byNormal.has(key)) byNormal.set(key, []);
        byNormal.get(key).push({ id, n: n.clone().multiplyScalar(s), v: p.map((q) => q.clone()) });
      }
    }
  });

  const pairs = new Map();
  for (const tris of byNormal.values()) {
    if (new Set(tris.map((t) => t.id)).size < 2) continue;
    // One common basis per bucket, so cells line up.
    const N = tris[0].n;
    const U = new THREE.Vector3(Math.abs(N.y) > 0.9 ? 1 : 0, Math.abs(N.y) > 0.9 ? 0 : 1, 0).cross(N).normalize();
    const V = new THREE.Vector3().crossVectors(N, U);
    const cells = new Map();
    for (const { id, n: tn, v } of tris) {
      const a = v.map((q) => [q.dot(U) / CELL, q.dot(V) / CELL]);
      const d0 = tn.dot(v[0]);
      const u0 = Math.ceil(Math.min(a[0][0], a[1][0], a[2][0])), u1 = Math.floor(Math.max(a[0][0], a[1][0], a[2][0]));
      const v0 = Math.ceil(Math.min(a[0][1], a[1][1], a[2][1])), v1 = Math.floor(Math.max(a[0][1], a[1][1], a[2][1]));
      const side = (i, j, x, y) => (a[j][0] - a[i][0]) * (y - a[i][1]) - (a[j][1] - a[i][1]) * (x - a[i][0]);
      for (let x = u0; x <= u1; x++)
        for (let y = v0; y <= v1; y++) {
          const s0 = side(0, 1, x, y), s1 = side(1, 2, x, y), s2 = side(2, 0, x, y);
          if (!((s0 > 0 && s1 > 0 && s2 > 0) || (s0 < 0 && s1 < 0 && s2 < 0))) continue;
          // Height of this triangle's own plane over the common basis at the cell.
          const h = (d0 - x * CELL * tn.dot(U) - y * CELL * tn.dot(V)) / tn.dot(N);
          const key = `${x},${y}`;
          const list = cells.get(key);
          if (!list) cells.set(key, [{ id, h }]);
          else {
            for (const o of list) {
              if (o.id === id || Math.abs(o.h - h) > GAP) continue;
              const k = o.id < id ? `${o.id}|${id}` : `${id}|${o.id}`;
              if (!pairs.has(k)) pairs.set(k, { area: 0, at: null });
              const e = pairs.get(k);
              e.area += CELL * CELL;
              e.at ||= U.clone().multiplyScalar(x * CELL).addScaledVector(V, y * CELL).addScaledVector(N, h).toArray().map((c) => +c.toFixed(2));
            }
            list.push({ id, h });
          }
        }
    }
  }
  const colour = (m) => (m.material.map ? 'map' : m.material.color.getHexString());
  return [...pairs]
    .map(([k, e]) => {
      const [i, j] = k.split('|').map(Number);
      // The smaller mesh is the detail lying on the larger one: it should win.
      const [front, back] = area[i] < area[j] ? [i, j] : [j, i];
      return {
        front: meshes[front].name, back: meshes[back].name,
        area: +e.area.toFixed(4), at: e.at,
        sameLook: meshes[i].material === meshes[j].material || (colour(meshes[i]) !== 'map' && colour(meshes[i]) === colour(meshes[j])),
      };
    })
    .filter((e) => e.area >= minArea)
    .sort((a, b) => b.area - a.area);
}
