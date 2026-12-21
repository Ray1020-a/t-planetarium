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

  return { step, floorY: measuredFloorY, bbox: { min: box.min.toArray(), max: box.max.toArray() }, points, lights };
}
