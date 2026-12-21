import * as THREE from 'three';
import { loadTexture } from '../scene/textures.js';
import { makeStarMaterial, makeStarGeometry, starTint, mulberry32 } from '../scene/decor/starPoints.js';

// The space environment used by measure (backdrop only), voyage and explore:
// a Milky Way sky dome (Solar System Scope, CC BY 4.0), a star field and sunlight.
export function createStarBackdrop({ radius = 900, stars = 3500 } = {}) {
  const group = new THREE.Group();
  group.name = 'star-backdrop';
  const tex = loadTexture(`${import.meta.env.BASE_URL}textures/solarsystemscope/2k_stars_milky_way.jpg`);
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 48, 24),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, color: 0x8a96c8, depthWrite: false, toneMapped: false })
  );
  dome.renderOrder = -10;
  group.add(dome);
  const rand = mulberry32(99);
  const pts = [];
  for (let k = 0; k < stars; k++) {
    const u = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u);
    const r = radius * 0.8;
    const bright = rand() < 0.05;
    pts.push({ position: [s * Math.cos(a) * r, u * r, s * Math.sin(a) * r], color: starTint(rand()), size: (bright ? 11 : 4.5) + rand() * 4, phase: rand() });
  }
  const mat = makeStarMaterial({ twinkle: true });
  const p = new THREE.Points(makeStarGeometry(pts), mat);
  p.frustumCulled = false;
  group.add(p);
  // Keep the backdrop centred on the viewer so it never gets closer.
  return {
    group,
    update(t, viewer) {
      mat.uniforms.uTime.value = t;
      if (viewer) group.position.copy(viewer);
    },
  };
}

export function createSpaceScene() {
  const scene = new THREE.Scene();
  scene.name = 'space';
  scene.background = new THREE.Color(0x000004);
  const backdrop = createStarBackdrop();
  scene.add(backdrop.group);
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.6);
  sun.position.set(1, 0.25, 0.3).multiplyScalar(100); // the Sun is far to the right
  scene.add(sun, sun.target);
  scene.add(new THREE.AmbientLight(0x5a668c, 1.5));
  return { scene, backdrop, sunDirection: sun.position.clone().normalize() };
}
