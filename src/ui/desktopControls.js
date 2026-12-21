import * as THREE from 'three';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';

// Desktop navigation: click to lock the pointer, mouse to look, WASD to walk.
// Movement stays on free floor cells from the floor map (no walking through walls).
export function createDesktopControls({ camera, rig, domElement, floorMap, speed, overlay }) {
  const controls = new PointerLockControls(camera, domElement);
  const keys = new Set();
  const forward = new THREE.Vector3();
  const right = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  overlay?.addEventListener('click', () => controls.lock());
  domElement.addEventListener('click', () => !controls.isLocked && controls.lock());
  controls.addEventListener('lock', () => overlay && (overlay.style.display = 'none'));
  controls.addEventListener('unlock', () => overlay && (overlay.style.display = ''));

  const onKey = (down) => (e) => {
    const k = e.code;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft'].includes(k)) {
      down ? keys.add(k) : keys.delete(k);
    }
  };
  window.addEventListener('keydown', onKey(true));
  window.addEventListener('keyup', onKey(false));

  return {
    controls,
    update(dt) {
      if (!controls.isLocked) return;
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
      if (!mx && !mz) return;
      const len = Math.hypot(mx, mz);
      const step = (speed * (keys.has('ShiftLeft') ? 1.8 : 1) * dt) / len;
      const dx = (forward.x * mz + right.x * mx) * step;
      const dz = (forward.z * mz + right.z * mx) * step;
      // Try the full move, then slide along each axis, so walls don't stop you dead.
      const { x, z } = rig.position;
      if (floorMap.isWalkable(x + dx, z + dz)) rig.position.set(x + dx, rig.position.y, z + dz);
      else if (floorMap.isWalkable(x + dx, z)) rig.position.x = x + dx;
      else if (floorMap.isWalkable(x, z + dz)) rig.position.z = z + dz;
    },
  };
}
