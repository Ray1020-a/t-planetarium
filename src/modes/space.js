import * as THREE from 'three';
import { loadLargeTexture, planetTexture } from '../scene/textures.js';
import { SUN_DIR, setSunFor } from '../scene/planetShading.js';
import { makeStarMaterial, makeStarGeometry, makeGlowTexture, mulberry32 } from '../scene/decor/starPoints.js';
import brightStars from '../data/bright-stars.json';

// The space environment used by measure (backdrop only), voyage and explore: the real sky.
// A Milky Way panorama (Solar System Scope, CC BY 4.0) in galactic coordinates, and on top
// of it the ~5,000 stars visible to the naked eye (Yale Bright Star Catalogue) at their true
// positions, brightness and colour. They don't twinkle: that is an effect of Earth's air.
//
// Local frame: +x = centre of the galaxy, +y = galactic north, longitude grows to the left
// as seen from inside. The whole sky is turned so the visitor flies toward the centre.
const D = Math.PI / 180;
export function galacticDirection(l, b) {
  return new THREE.Vector3(Math.cos(b * D) * Math.cos(l * D), Math.sin(b * D), -Math.cos(b * D) * Math.sin(l * D));
}
// Colour of a star from its temperature (K), softened toward white as the eye sees it.
const STOPS = [[2500, 1, 0.55, 0.28], [3500, 1, 0.7, 0.45], [4500, 1, 0.83, 0.64], [5800, 1, 0.96, 0.9], [7500, 0.9, 0.94, 1], [10000, 0.77, 0.86, 1], [30000, 0.62, 0.75, 1]];
export function starColor(K) {
  let i = 1;
  while (i < STOPS.length - 1 && K > STOPS[i][0]) i++;
  const [a, b] = [STOPS[i - 1], STOPS[i]];
  const t = THREE.MathUtils.clamp((K - a[0]) / (b[0] - a[0]), 0, 1);
  return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * t);
}

// One panorama for all backdrops: the 2k map first, the large one when it has arrived.
let shared = null;
function milkyWay() {
  if (shared) return shared;
  const flip = (tex) => {
    // Seen from inside a sphere the picture would be mirrored.
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.x = -1;
    tex.offset.x = 1;
    return tex;
  };
  const material = new THREE.MeshBasicMaterial({ map: flip(planetTexture('milkyway')), side: THREE.BackSide, depthWrite: false, toneMapped: false });
  material.color.setScalar(2.6);
  const large = loadLargeTexture('milkyway', { sky: true }).then((tex) => tex && (material.map = flip(tex))).then(() => material.map);
  return (shared = { material, large });
}

export function createStarBackdrop({ radius = 900 } = {}) {
  const group = new THREE.Group();
  group.name = 'star-backdrop';
  const sky = new THREE.Group();
  sky.rotation.set(0, Math.PI / 2, 0.42, 'ZYX'); // centre straight ahead, the band at a slant
  group.add(sky);
  const { material, large } = milkyWay();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 32), material);
  dome.renderOrder = -10;
  sky.add(dome);

  const pts = [];
  for (let k = 0; k < brightStars.length; k += 4) {
    const [l, b, mag, K] = brightStars.slice(k, k + 4);
    const v = Math.min(1, 10 ** (-0.13 * (mag - 2.2)));
    pts.push({ position: galacticDirection(l, b).multiplyScalar(radius * 0.8).toArray(), color: starColor(K).map((c) => c * v), size: 4.2 * 10 ** (0.105 * (6 - mag)), phase: -1 });
  }
  const stars = new THREE.Points(makeStarGeometry(pts), makeStarMaterial({ twinkle: false }));
  stars.frustumCulled = false;
  sky.add(stars);

  // Between the galaxies there is no Milky Way overhead, only faint, distant galaxies.
  const rand = mulberry32(99);
  const far = [];
  for (let k = 0; k < 900; k++) {
    const u = rand() * 2 - 1, a = rand() * Math.PI * 2, s = Math.sqrt(1 - u * u), v = 0.25 + rand() * 0.35;
    far.push({ position: [s * Math.cos(a) * radius * 0.8, u * radius * 0.8, s * Math.sin(a) * radius * 0.8], color: [v, v * 0.9, v * 0.8], size: 4 + rand() * 4, phase: -1 });
  }
  const galaxies = new THREE.Points(makeStarGeometry(far), makeStarMaterial({ twinkle: false }));
  galaxies.frustumCulled = false;
  galaxies.visible = false;
  group.add(galaxies);

  // Keep the backdrop centred on the viewer so it never gets closer.
  return {
    group,
    sky,
    ready: large, // resolves to the panorama in use
    // 'home': the sky as seen from anywhere near the Sun; 'outside': beyond the Milky Way.
    setPlace(place) {
      sky.visible = place !== 'outside';
      galaxies.visible = place === 'outside';
    },
    update(t, viewer) {
      if (viewer) group.position.copy(viewer);
    },
  };
}

export function createSpaceScene() {
  const scene = new THREE.Scene();
  scene.name = 'space';
  scene.background = new THREE.Color(0x000003);
  const backdrop = createStarBackdrop();
  scene.add(backdrop.group);
  const sun = new THREE.DirectionalLight(0xfff4e4, 1.95);
  scene.add(sun, sun.target);
  scene.add(new THREE.AmbientLight(0x4a5678, 0.55));
  // The Sun itself, a small dazzling point (only near home).
  const glare = new THREE.Group();
  for (const [size, color] of [[150, '#ffb45e'], [62, '#ffe9c8'], [24, '#ffffff'], [24, '#ffffff']]) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(color), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    s.scale.setScalar(size);
    glare.add(s);
  }
  backdrop.group.add(glare);
  const place = (body) => {
    setSunFor(body);
    sun.position.copy(SUN_DIR).multiplyScalar(100);
    glare.position.copy(SUN_DIR).multiplyScalar(700);
  };
  place(null);
  return {
    scene,
    backdrop,
    // What the sky looks like at a body.
    setPlace(body) {
      place(body);
      backdrop.setPlace(body && (body.form === 'galaxy' || body.form === 'core') ? 'outside' : 'home');
      glare.visible = !body || body.distanceLy == null;
      if (body?.id === 'sun') glare.visible = false;
    },
  };
}
