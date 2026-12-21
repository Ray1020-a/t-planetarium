import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

// Offline fit pass (main app with ?fit, driven by scripts/fit-decor.mjs).
// Tests every decor installation against the real school model and finds the
// smallest move that removes any interpenetration ("穿模"), measures ceilings for
// cables and the floor under the star-trail, and re-seats ceiling stars exactly
// under the real ceiling surface. Output: src/config/decor-fit.json.
export function fitDecor({ root, decor, decorLayout }) {
  const t0 = performance.now();
  const bvh = buildWorldBVH(root);
  const floorY = decorLayout.floorY;
  const ray = new THREE.Ray();
  const DOWN = new THREE.Vector3(0, -1, 0);
  const UP = new THREE.Vector3(0, 1, 0);
  const castY = (x, y, z, dir) => {
    ray.origin.set(x, y, z);
    ray.direction.copy(dir);
    const h = bvh.raycastFirst(ray, THREE.DoubleSide);
    return h ? { y: h.point.y, n: h.face.normal, d: h.distance } : null;
  };

  const trail = decorLayout.path;
  const distToTrail = (x, z) => {
    let best = Infinity;
    for (let k = 1; k < trail.length; k++) best = Math.min(best, segDist(x, z, trail[k - 1], trail[k]));
    return best;
  };

  const items = {};
  const report = [];
  for (const obj of decor.fitItems) {
    const spec = obj.userData.fit;
    const parts = collectParts(obj);
    const origin = obj.getWorldPosition(new THREE.Vector3());
    const standing = spec.mode === 'floor' || spec.mode === 'line';
    // Standing items touch the floor on purpose: test them 5 mm up so contact is not "clipping".
    const LIFT = new THREE.Vector3(0, standing ? 0.005 : 0, 0);
    const test = (d, sc = 1) => parts.some((p) => hits(bvh, p, d.clone().add(LIFT), sc, origin));
    const bottomOf = (d, sc = 1) => Math.min(...parts.map((p) => worldBox(p, d, sc, origin).min.y));

    // Floor items stand on the actual floor surface under them.
    let base = new THREE.Vector3();
    if (spec.mode === 'floor' || spec.mode === 'line') {
      const f = castY(origin.x, floorY + 0.5, origin.z, DOWN);
      if (f) base.y = f.y - floorY;
    }
    const candidates = makeCandidates(spec);
    const before = test(base);
    let chosen = null;
    let chosenScale = 1;
    for (const { v: c, s: sc } of candidates) {
      const d = base.clone().add(c);
      if (spec.mode === 'floor' || spec.mode === 'line') {
        const x = origin.x + d.x, z = origin.z + d.z;
        const keep = spec.keepFromTrail ?? 0.6;
        if (distToTrail(x, z) < keep) continue;
        const f = castY(x, floorY + 0.5, z, DOWN);
        if (!f || Math.abs(f.y - floorY) > 0.05) continue; // must stand on floor, not on furniture
        d.y = f.y - floorY;
      }
      if (!standing && bottomOf(d, sc) < floorY + minBottom(spec)) continue;
      if (spec.mode === 'hang' || spec.mode === 'ceiling') {
        // Must still be in the room: the first surface above the visitor at the item's centre
        // has to be above the item (otherwise it slid into the void above a lower ceiling).
        const top = Math.max(...parts.map((p) => worldBox(p, d, sc, origin).max.y));
        const above = castY(origin.x + d.x, floorY + 1.2, origin.z + d.z, UP);
        if (!above || above.y < top) continue;
      }
      if (!test(d, sc)) {
        chosen = d;
        chosenScale = sc;
        break;
      }
    }
    const entry = {};
    const d = chosen ?? base;
    if (d.lengthSq() > 1e-8) entry.offset = d.toArray().map((v) => +v.toFixed(3));
    if (chosenScale !== 1) entry.scale = chosenScale;
    if (spec.mode === 'hang') {
      obj.updateMatrixWorld(true);
      const ceil = Math.min(
        ...spec.cables.map(([cx, cz]) => {
          const p = new THREE.Vector3(cx * chosenScale, 0, cz * chosenScale).applyMatrix4(obj.matrixWorld).add(d);
          const h = castY(p.x, p.y, p.z, UP);
          return h ? h.y : Infinity;
        })
      );
      if (Number.isFinite(ceil)) entry.ceilY = +ceil.toFixed(3);
    }
    if (Object.keys(entry).length) items[spec.id] = entry;
    report.push({
      id: spec.id,
      mode: spec.mode,
      clippedBefore: before,
      fixed: !!chosen,
      move: +Math.hypot(d.x, d.z).toFixed(2),
      dy: +d.y.toFixed(2),
      scale: chosenScale,
      bottomAboveFloor: +(bottomOf(d, chosenScale) - floorY).toFixed(2),
      ...(chosen ? {} : { hitParts: parts.filter((p) => hits(bvh, p, d.clone().add(LIFT), 1, origin)).map((p) => p.kind) }),
    });
  }

  // Ceiling stars: 3-6 per ceiling cell, placed 2.5 cm under the real (downward-facing) ceiling surface.
  const rand = mulberry32(7);
  const stars = [];
  const half = 0.375;
  for (const [x0, z0] of decorLayout.starCells) {
    const n = 3 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) {
      const x = x0 + (rand() * 2 - 1) * half;
      const z = z0 + (rand() * 2 - 1) * half;
      const h = castY(x, floorY + 1.2, z, UP);
      if (!h || h.y - floorY < 2.2 || h.n.y > -0.5) continue;
      stars.push(+x.toFixed(2), +(h.y - 0.025).toFixed(3), +z.toFixed(2));
    }
  }

  // Floor height under every trail dot (0.3 m apart).
  const trailFloor = [];
  const cum = [0];
  for (let k = 1; k < trail.length; k++) cum.push(cum[k - 1] + Math.hypot(trail[k][0] - trail[k - 1][0], trail[k][1] - trail[k - 1][1]));
  const total = cum[cum.length - 1];
  for (let s = 0; s <= total; s += 0.3) {
    let k = cum.findIndex((c) => c >= s);
    if (k <= 0) k = 1;
    const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
    const x = trail[k - 1][0] + (trail[k][0] - trail[k - 1][0]) * t;
    const z = trail[k - 1][1] + (trail[k][1] - trail[k - 1][1]) * t;
    const h = castY(x, floorY + 0.5, z, DOWN);
    trailFloor.push(h ? +h.y.toFixed(3) : floorY);
  }

  return {
    result: { generatedBy: 'scripts/fit-decor.mjs', items, stars, trailFloor },
    report,
    stats: { ms: Math.round(performance.now() - t0), stars: stars.length / 3, trailDots: trailFloor.length, trailAboveFloor: trailFloor.filter((y) => y > floorY + 0.02).length },
  };
}

// One world-space BVH over every visible triangle of the model (quantized attributes → float).
function buildWorldBVH(root) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverseVisible((o) => o.isMesh && meshes.push(o));
  let count = 0;
  for (const m of meshes) count += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
  const arr = new Float32Array(count * 3);
  const v = new THREE.Vector3();
  let o = 0;
  for (const m of meshes) {
    const pos = m.geometry.attributes.position;
    const idx = m.geometry.index;
    const n = idx ? idx.count : pos.count;
    for (let k = 0; k < n; k++) {
      v.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(m.matrixWorld);
      arr[o++] = v.x;
      arr[o++] = v.y;
      arr[o++] = v.z;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
  return new MeshBVH(geo);
}

// Every visible leaf of an item as { box (local), matrix (world) }; sprites become thin camera-facing boxes.
function collectParts(obj) {
  obj.updateMatrixWorld(true);
  const parts = [];
  obj.traverseVisible((c) => {
    if (c.userData.noFit) return;
    if (c.isSprite) {
      const box = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.01), new THREE.Vector3(0.5, 0.5, 0.01));
      parts.push({ box, matrix: c.matrixWorld.clone(), kind: 'sprite' });
    } else if ((c.isMesh || c.isPoints || c.isLine) && c.geometry) {
      if (!c.geometry.boundingBox) c.geometry.computeBoundingBox();
      parts.push({ box: c.geometry.boundingBox.clone(), matrix: c.matrixWorld.clone(), kind: c.type + (c.name ? ':' + c.name : '') });
    }
  });
  return parts;
}

const _m = new THREE.Matrix4();
function shrunk(box) {
  // Ignore surface contact: shrink 1 cm on each side where the part is thick enough; give flat parts 2 mm.
  const b = box.clone();
  const s = b.getSize(new THREE.Vector3());
  for (const ax of ['x', 'y', 'z']) {
    if (s[ax] > 0.03) {
      b.min[ax] += 0.01;
      b.max[ax] -= 0.01;
    } else {
      b.min[ax] -= 0.001;
      b.max[ax] += 0.001;
    }
  }
  return b;
}
// World matrix of a part after moving the item by d and scaling it by sc about its origin o.
const _s = new THREE.Matrix4();
function placed(part, d, sc, o) {
  _m.makeTranslation(d.x + o.x, d.y + o.y, d.z + o.z);
  _s.makeScale(sc, sc, sc);
  _m.multiply(_s);
  _s.makeTranslation(-o.x, -o.y, -o.z);
  return _m.multiply(_s).multiply(part.matrix);
}
function hits(bvh, part, d, sc, o) {
  return bvh.intersectsBox(shrunk(part.box), placed(part, d, sc, o));
}
function worldBox(part, d, sc, o) {
  return part.box.clone().applyMatrix4(placed(part, d, sc, o));
}

// Free head height under anything overhead (ceiling pieces are flat: 1.95 m is enough).
const minBottom = (spec) => spec.minBottom ?? (spec.mode === 'hang' ? 2.0 : 1.95);

function makeCandidates(spec) {
  const out = [{ v: new THREE.Vector3(), s: 1 }];
  const rings = (rMax, step) => {
    const res = [];
    for (let r = step; r <= rMax + 1e-6; r += step) {
      const n = Math.max(8, Math.round((2 * Math.PI * r) / step));
      for (let k = 0; k < n; k++) res.push([Math.cos((k / n) * Math.PI * 2) * r, Math.sin((k / n) * Math.PI * 2) * r]);
    }
    return res;
  };
  if (spec.mode === 'line') {
    for (let t = 0.05; t <= 1.2; t += 0.05) for (const sgn of [1, -1]) out.push({ v: new THREE.Vector3(spec.axis[0] * t * sgn, 0, spec.axis[1] * t * sgn), s: 1 });
  } else if (spec.mode === 'floor') {
    for (const [x, z] of rings(spec.searchRadius ?? 1.5, 0.1)) out.push({ v: new THREE.Vector3(x, 0, z), s: 1 });
  } else {
    // ceiling / hang: combine lowering, sideways moves and (down to minScale) shrinking, cheapest first.
    const all = [];
    const minScale = spec.minScale ?? 0.6;
    for (let sc = 1; sc >= minScale - 1e-6; sc -= 0.1) {
      for (let dy = 0; dy <= 0.45; dy += 0.03) {
        all.push([0, -dy, 0, sc]);
        for (const [x, z] of rings(spec.searchRadius ?? 1.0, 0.15)) all.push([x, -dy, z, sc]);
      }
    }
    const cost = (a) => Math.hypot(a[0], a[2]) + 2 * Math.abs(a[1]) + 3 * (1 - a[3]);
    all.sort((a, b) => cost(a) - cost(b));
    for (const a of all) out.push({ v: new THREE.Vector3(a[0], a[1], a[2]), s: +a[3].toFixed(2) });
  }
  return out;
}

function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
  return Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t));
}

function mulberry32(seed) {
  return function () {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Independent check of the final scene (main app with ?audit, fit applied as users see it):
// does any installation still intersect the model, hang too low, or sit above a ceiling?
export function auditDecor({ root, decor, decorLayout }) {
  const bvh = buildWorldBVH(root);
  const floorY = decorLayout.floorY;
  const ray = new THREE.Ray(new THREE.Vector3(), new THREE.Vector3(0, 1, 0));
  const zero = new THREE.Vector3();
  return decor.fitItems.map((obj) => {
    const spec = obj.userData.fit;
    const parts = collectParts(obj);
    const origin = obj.getWorldPosition(new THREE.Vector3());
    const standing = spec.mode === 'floor' || spec.mode === 'line';
    const lift = new THREE.Vector3(0, standing ? 0.005 : 0, 0);
    const clipping = parts.filter((p) => hits(bvh, p, lift, 1, origin)).map((p) => p.kind);
    const boxes = parts.map((p) => worldBox(p, zero, 1, origin));
    const bottom = Math.min(...boxes.map((b) => b.min.y)) - floorY;
    const top = Math.max(...boxes.map((b) => b.max.y));
    ray.origin.set(origin.x, floorY + 1.2, origin.z);
    const above = bvh.raycastFirst(ray, THREE.DoubleSide);
    return {
      id: spec.id,
      clipping,
      bottom: +bottom.toFixed(2),
      underCeiling: standing || (!!above && above.point.y >= top),
      tooLow: !standing && bottom < minBottom(spec) - 0.005,
    };
  });
}
