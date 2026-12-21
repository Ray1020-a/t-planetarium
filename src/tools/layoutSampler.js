import * as THREE from 'three';

// Offline helper (run via stage0.html?view=layout + scripts/plan-layout.mjs).
// Samples the floor on a grid with vertical raycasts and records, for each point:
// which room floor is directly below (or null if furniture/walls are in the way)
// and how high the lowest overhead geometry is. Output feeds src/config/layout.json.
export function sampleLayout(root, roomPrefixes, { step = 0.75 } = {}) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((o) => {
    if (o.isMesh && o.visible) meshes.push(o);
  });

  const box = new THREE.Box3().setFromObject(root);
  const floorY = -1.4;
  const ray = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const origin = new THREE.Vector3();

  const points = [];
  for (let x = box.min.x + step / 2; x < box.max.x; x += step) {
    for (let z = box.min.z + step / 2; z < box.max.z; z += step) {
      origin.set(x, floorY + 1.9, z);
      ray.set(origin, down);
      ray.far = 2.5;
      const dh = ray.intersectObjects(meshes, false)[0];
      if (!dh) continue;
      const room = roomPrefixes.find((p) => dh.object.name.startsWith(p)) || null;
      const isFloor = /floor$/i.test(dh.object.name) && Math.abs(dh.point.y - floorY) < 0.2;

      origin.set(x, floorY + 1.0, z);
      ray.set(origin, up);
      ray.far = 4;
      const uh = ray.intersectObjects(meshes, false)[0];

      points.push({
        x: +x.toFixed(2),
        z: +z.toFixed(2),
        room: isFloor ? room : null,
        hit: isFloor ? null : dh.object.name,
        topY: +dh.point.y.toFixed(2),
        ceilY: uh ? +uh.point.y.toFixed(2) : null,
      });
    }
  }

  const lights = [];
  root.traverse((o) => {
    if (o.isLight) {
      const p = o.getWorldPosition(new THREE.Vector3());
      lights.push({ name: o.name, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
    }
  });

  // Report the measured floor surface (median floor hit), not the search reference.
  const floorHits = points.filter((p) => p.room).map((p) => p.topY).sort((a, b) => a - b);
  const measuredFloorY = floorHits[floorHits.length >> 1];

  return {
    step,
    floorY: measuredFloorY,
    gridAngle: measureGridAngle(meshes),
    bbox: { min: box.min.toArray(), max: box.max.toArray() },
    points,
    lights,
  };
}

// The building is not aligned with the model axes. Returns the dominant wall
// direction in radians (folded into [-PI/4, PI/4)), from an area-weighted
// histogram of the horizontal normals of large vertical triangles.
export function measureGridAngle(meshes) {
  const bins = new Float64Array(360); // quarter-degree bins over 0..90°
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const o of meshes) {
    const pos = o.geometry.attributes.position;
    const idx = o.geometry.index;
    const tris = (idx ? idx.count : pos.count) / 3;
    for (let t = 0; t < tris; t++) {
      const i = (k) => (idx ? idx.getX(3 * t + k) : 3 * t + k);
      a.fromBufferAttribute(pos, i(0)).applyMatrix4(o.matrixWorld);
      b.fromBufferAttribute(pos, i(1)).applyMatrix4(o.matrixWorld);
      c.fromBufferAttribute(pos, i(2)).applyMatrix4(o.matrixWorld);
      n.subVectors(c, b).cross(a.sub(b));
      const area = n.length() / 2;
      if (area < 0.05) continue;
      n.normalize();
      if (Math.abs(n.y) > 0.1) continue;
      const deg = ((Math.atan2(n.z, n.x) * 180) / Math.PI + 360) % 90;
      bins[Math.floor(deg * 4) % 360] += area;
    }
  }
  // Circular mean over the 90° period around the peak.
  let peak = 0;
  for (let k = 1; k < 360; k++) if (bins[k] > bins[peak]) peak = k;
  let sx = 0, sy = 0;
  for (let k = peak - 12; k <= peak + 12; k++) {
    const w = bins[(k + 360) % 360];
    const ang = ((k + 0.5) / 4) * (Math.PI / 45); // 90° period → full circle
    sx += w * Math.cos(ang);
    sy += w * Math.sin(ang);
  }
  let deg = (Math.atan2(sy, sx) * 45) / Math.PI; // back to degrees in the 90° period
  if (deg >= 45) deg -= 90;
  if (deg < -45) deg += 90;
  return +((deg * Math.PI) / 180).toFixed(4);
}
