import * as THREE from 'three';

// One interaction model for desktop and VR.
//  - Clickable objects: anything registered with add(obj, onClick). Panel buttons are
//    registered by their hit planes.
//  - Desktop: with the pointer locked, the crosshair (screen centre) is the ray; with it
//    unlocked, a click on a clickable object under the mouse fires it, any other click
//    locks the pointer (so the start screen keeps working).
//  - VR: each controller casts a ray. Trigger (select) fires a clickable, or teleports
//    to the point on a teleport surface (teleport-only locomotion: no smooth movement).
export function createInteraction({ renderer, camera, rig, desktop, getScene, crosshair, onBack, onFeedback = () => {} }) {
  const clickables = new Map(); // object → onClick
  const raycaster = new THREE.Raycaster();
  raycaster.params.Points = { threshold: 0.03 };
  const center = new THREE.Vector2(0, 0);
  let teleport = null; // { surfaces: Object3D[] | null, test(point) → bool, floorY }
  let enabled = true;
  let filter = null; // while the tour runs: only objects it allows can be pointed at

  function add(obj, onClick) {
    clickables.set(obj, onClick);
    return obj;
  }
  function remove(obj) {
    clickables.delete(obj);
    obj.traverse?.((c) => clickables.delete(c));
  }
  const visibleInScene = (o) => {
    const scene = getScene();
    for (let p = o; p; p = p.parent) {
      if (!p.visible) return false;
      if (p === scene) return true;
    }
    return false;
  };

  // Nearest clickable hit along the current ray. Panels (userData.isPanel) block what is behind them.
  function pick() {
    const list = [];
    for (const obj of clickables.keys()) if (visibleInScene(obj) && (!filter || filter(obj))) list.push(obj);
    // Panel faces sit next to their buttons.
    const blockers = new Set();
    for (const o of list) if (o.userData.buttonId) for (const s of o.parent.children) if (s.userData.isPanel) blockers.add(s);
    const hits = raycaster.intersectObjects([...list, ...blockers], true);
    for (const h of hits) {
      for (let o = h.object; o; o = o.parent) {
        // Out of reach (userData.reach, m): booths can't be clicked from the corridor.
        if (clickables.has(o) && h.distance > (o.userData.reach ?? Infinity)) return null;
        if (clickables.has(o)) return { obj: o, fn: clickables.get(o), point: h.point, distance: h.distance };
        if (o.userData.isPanel) return null;
      }
    }
    return null;
  }

  // Tells objects (userData.onHover) when a ray starts / stops pointing at them.
  let hovered = new Set();
  function setHovered(next) {
    for (const o of hovered) if (!next.has(o)) o.userData.onHover?.(false);
    for (const o of next) if (!hovered.has(o)) o.userData.onHover?.(true), onFeedback('hover');
    hovered = next;
  }

  function fire(hit) {
    onFeedback(hit.obj.userData.buttonId === 'close' ? 'close' : 'click', hit.obj);
    hit.fn(hit);
  }

  // --- Desktop ---
  const mouse = new THREE.Vector2();
  renderer.domElement.addEventListener('click', (e) => {
    if (!enabled || renderer.xr.isPresenting) return;
    if (desktop.isLocked) {
      raycaster.setFromCamera(center, camera);
    } else {
      const r = renderer.domElement.getBoundingClientRect();
      mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(mouse, camera);
    }
    const hit = pick();
    if (hit) fire(hit);
    else if (!desktop.isLocked) desktop.lock();
  });

  // --- VR controllers ---
  const controllers = [];
  const tmpMat = new THREE.Matrix4();
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.3, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false })
  );
  reticle.visible = false;
  reticle.renderOrder = 5;
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i);
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
      new THREE.LineBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.8 })
    );
    line.scale.z = 4;
    c.add(line);
    c.userData.line = line;
    c.addEventListener('connected', (e) => {
      c.userData.handedness = e.data.handedness;
      c.userData.gamepad = e.data.gamepad;
      c.visible = e.data.targetRayMode === 'tracked-pointer';
    });
    c.addEventListener('select', () => onSelect(c));
    c.addEventListener('squeeze', () => c.userData.onSqueeze?.(c));
    const grip = renderer.xr.getControllerGrip(i);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.03, 0.12), new THREE.MeshStandardMaterial({ color: 0x3a4152, roughness: 0.5 }));
    body.position.z = 0.03;
    grip.add(body);
    rig.add(c, grip);
    controllers.push(c);
  }

  function setRayFrom(c) {
    raycaster.camera = camera; // sprites need it for their billboard test
    tmpMat.identity().extractRotation(c.matrixWorld);
    raycaster.ray.origin.setFromMatrixPosition(c.matrixWorld);
    raycaster.ray.direction.set(0, 0, -1).applyMatrix4(tmpMat);
  }
  function teleportPoint() {
    if (!teleport) return null;
    if (teleport.surfaces) {
      const h = raycaster.intersectObjects(teleport.surfaces, true)[0];
      return h && (!teleport.test || teleport.test(h.point)) ? h.point : null;
    }
    // Floor plane at floorY, validated by the walkable test.
    const { origin, direction } = raycaster.ray;
    if (direction.y > -0.05) return null;
    const t = (teleport.floorY - origin.y) / direction.y;
    if (t <= 0 || t > 12) return null;
    const p = origin.clone().addScaledVector(direction, t);
    return teleport.test(p) ? p : null;
  }
  function onSelect(c) {
    if (!enabled) return;
    setRayFrom(c);
    const hit = pick();
    if (hit) {
      // A short buzz in the hand confirms the click.
      c.userData.gamepad?.hapticActuators?.[0]?.pulse?.(0.4, 40);
      return fire(hit);
    }
    const p = teleportPoint();
    if (p) teleportTo(p), onFeedback('step');
  }
  // Moves the rig so the *headset* (not the rig origin) ends up over p.
  function teleportTo(p) {
    const head = new THREE.Vector3();
    camera.getWorldPosition(head);
    rig.position.x += p.x - head.x;
    rig.position.z += p.z - head.z;
    rig.position.y = p.y;
  }

  return {
    add,
    remove,
    controllers,
    reticle,
    setEnabled(v) {
      enabled = v;
    },
    setFilter(fn) {
      filter = fn;
    },
    setTeleport(cfg) {
      teleport = cfg;
    },
    teleportTo,
    // Click the first registered object matching `pred` (automated tests / accessibility).
    clickWhere(pred) {
      for (const [obj, fn] of clickables) if (visibleInScene(obj) && pred(obj)) return fn({ obj }), true;
      return false;
    },
    update() {
      const scene = getScene();
      for (const c of controllers) {
        const down = renderer.xr.isPresenting && !!c.userData.gamepad?.buttons[5]?.pressed; // B / Y
        if (down && !c.userData.backDown) onBack?.();
        c.userData.backDown = down;
      }
      if (reticle.parent !== scene) scene.add(reticle);
      reticle.visible = false;
      const hot = new Set();
      if (renderer.xr.isPresenting) {
        for (const c of controllers) {
          if (!c.visible) continue;
          setRayFrom(c);
          const hit = enabled ? pick() : null;
          if (hit) hot.add(hit.obj);
          c.userData.line.scale.z = hit ? hit.distance : 4;
          c.userData.line.material.color.set(hit ? 0xffe08a : 0x9fd8ff);
          if (!hit && enabled) {
            const p = teleportPoint();
            if (p) {
              reticle.position.copy(p).y += 0.01;
              reticle.visible = true;
            }
          }
        }
      } else if (desktop.isLocked && crosshair) {
        raycaster.setFromCamera(center, camera);
        const hit = enabled ? pick() : null;
        if (hit) hot.add(hit.obj);
        crosshair.classList.toggle('active', !!hit);
      }
      setHovered(hot);
    },
  };
}
