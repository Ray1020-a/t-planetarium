import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';

// Desktop navigation: mouse look (pointer lock) and WASD walking. Clicks are handled
// by the interaction system (src/ui/interaction.js), which also decides when to lock.
// `setWalkable(fn)` swaps the movement rule per mode (school floor map, explore
// platform ring, or null = no walking, e.g. during a flight).
export function createDesktopControls({ camera, rig, domElement, walkable, speed }) {
  const controls = new PointerLockControls(camera, domElement);
  const keys = new Set();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let canWalk = walkable;
  const vel = new THREE.Vector2(); // smoothed walking velocity (m/s, world x/z)

  const onKey = (down) => (e) => {
    const k = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft'].includes(k)) {
      down ? keys.add(k) : keys.delete(k);
    }
  };
  window.addEventListener('keydown', onKey(true));
  window.addEventListener('keyup', onKey(false));
  controls.addEventListener('unlock', () => keys.clear());

  return {
    controls,
    lock: () => controls.lock(),
    get isLocked() {
      return controls.isLocked;
    },
    setWalkable(fn) {
      canWalk = fn;
    },
    update(dt) {
      if (!controls.isLocked || !canWalk) return void vel.set(0, 0);
      camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      right.crossVectors(forward, up);
      let mx = 0;
      let mz = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
      const v = (speed * (keys.has('ShiftLeft') ? 1.8 : 1)) / (Math.hypot(mx, mz) || 1);
      const k = 1 - Math.exp(-dt * 10); // reaches full speed in ~0.25 s, stops as softly
      vel.x += ((forward.x * mz + right.x * mx) * v - vel.x) * k;
      vel.y += ((forward.z * mz + right.z * mx) * v - vel.y) * k;
      if (vel.lengthSq() < 1e-4) return;
      const dx = vel.x * dt;
      const dz = vel.y * dt;
      // Try the full move, then slide along each axis, so walls don't stop you dead.
      const { x, z } = rig.position;
      if (canWalk.rescue && !canWalk(x, z)) {
        const to = canWalk.rescue(x, z);
        if (to) {
          const d = Math.hypot(to.x - x, to.z - z), step = Math.min(1, (speed * dt) / (d || 1));
          rig.position.set(x + (to.x - x) * step, rig.position.y, z + (to.z - z) * step);
          return;
        }
      }
      if (canWalk(x + dx, z + dz)) rig.position.set(x + dx, rig.position.y, z + dz);
      else if (canWalk(x + dx, z)) rig.position.x = x + dx;
      else if (canWalk(x, z + dz)) rig.position.z = z + dz;
    },
  };
}
