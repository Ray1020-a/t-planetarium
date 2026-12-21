import * as THREE from 'three';

// VR comfort helpers (spec stage 4), attached to the camera so they work identically in
// VR and on desktop:
//  - fader: full-view black fade (scene switches, comfort-mode "fade teleport")
//  - vignette: darkened edges while moving (reduces vection)
export function createComfort(camera) {
  const fadeMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
  const fade = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), fadeMat);
  fade.position.z = -0.12;
  fade.renderOrder = 1000;
  fade.visible = false;
  // In a group with a high order, so it also covers panels that sort in front.
  const top = new THREE.Group();
  top.renderOrder = 1000;
  top.add(fade);
  camera.add(top);

  const vigMat = new THREE.MeshBasicMaterial({ map: vignetteTexture(), transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
  const vignette = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), vigMat);
  vignette.position.z = -0.11;
  vignette.renderOrder = 999;
  vignette.visible = false;
  camera.add(vignette);

  const tweens = [];
  const tween = (mat, to, sec, mesh) =>
    new Promise((resolve) => {
      for (let k = tweens.length - 1; k >= 0; k--) if (tweens[k].mat === mat) tweens.splice(k, 1);
      mesh.visible = true;
      tweens.push({ mat, from: mat.opacity, to, sec: Math.max(sec, 1e-3), t: 0, resolve, mesh });
    });

  return {
    fadeOut: (sec = 0.4) => tween(fadeMat, 1, sec, fade),
    fadeIn: (sec = 0.4) => tween(fadeMat, 0, sec, fade),
    vignette: (strength, sec = 0.5) => tween(vigMat, strength, sec, vignette),
    update(dt) {
      for (let k = tweens.length - 1; k >= 0; k--) {
        const w = tweens[k];
        w.t += dt;
        const p = Math.min(1, w.t / w.sec);
        w.mat.opacity = w.from + (w.to - w.from) * p;
        if (p >= 1) {
          tweens.splice(k, 1);
          if (w.to === 0) w.mesh.visible = false;
          w.resolve();
        }
      }
    },
  };
}

function vignetteTexture() {
  const s = 256;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(s / 2, s / 2, s * 0.18, s / 2, s / 2, s * 0.5);
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.75)');
  grad.addColorStop(1, 'rgba(0,0,0,1)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  return t;
}

// Fades every material of the school model to `opacity` (measure mode: walls to ~10%).
export function createSchoolFader(root) {
  const mats = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) mats.add(m);
  });
  const orig = new Map([...mats].map((m) => [m, { transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite }]));
  let from = 1, to = 1, t = 0, sec = 1, value = 1;
  let done = null;
  const apply = (v) => {
    value = v;
    for (const m of mats) {
      const o = orig.get(m);
      const faded = v < 0.999;
      if (m.transparent !== (faded || o.transparent)) {
        m.transparent = faded || o.transparent;
        m.needsUpdate = true;
      }
      m.opacity = o.opacity * v;
      m.depthWrite = faded ? false : o.depthWrite;
    }
  };
  return {
    get value() {
      return value;
    },
    set: apply,
    to(target, seconds = 1.5) {
      done?.(); // an interrupted fade counts as finished
      done = null;
      if (value === target) {
        to = target;
        return Promise.resolve();
      }
      from = value;
      to = target;
      t = 0;
      sec = seconds;
      return new Promise((r) => (done = r));
    },
    update(dt) {
      if (value === to) return;
      t += dt;
      const p = Math.min(1, t / sec);
      apply(from + (to - from) * (p * p * (3 - 2 * p)));
      if (p >= 1) {
        apply(to);
        done?.();
        done = null;
      }
    },
  };
}
