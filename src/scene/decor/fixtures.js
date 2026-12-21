import * as THREE from 'three';
import { makeTextTexture } from '../../ui/canvasText.js';
import { loadTexture } from '../textures.js';
import { makeGlowTexture } from './starPoints.js';

// Real-world-sized exhibit furniture shared by the decor installations.
// Units are metres; every fixture is built standing on y = 0 in its own frame,
// with the visitor-facing side toward local +Z.

const TEX_BASE = `${import.meta.env.BASE_URL}textures/solarsystemscope/`;
const texCache = new Map();
export function bodyTexture(file) {
  if (!texCache.has(file)) texCache.set(file, loadTexture(TEX_BASE + file));
  return texCache.get(file);
}

export const MATERIALS = {
  // Satin finishes: there is no environment map, so high metalness would render black.
  metal: new THREE.MeshStandardMaterial({ color: 0xb4bdd2, metalness: 0.3, roughness: 0.4 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x56607a, metalness: 0.2, roughness: 0.55 }),
  walnut: new THREE.MeshStandardMaterial({ color: 0x7a5a44, metalness: 0.05, roughness: 0.55 }),
  led: new THREE.MeshBasicMaterial({ color: 0x5b9dff, toneMapped: false }),
  glass: new THREE.MeshStandardMaterial({ color: 0xbfd8ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false }),
  cable: new THREE.LineBasicMaterial({ color: 0x8c96b4, transparent: true, opacity: 0.7 }),
};

// A celestial body sphere with its Solar System Scope texture, self-lit like a museum display.
export function makeBody(body, radius, { segments = 32 } = {}) {
  const map = body.texture ? bodyTexture(body.texture) : null;
  const mat =
    body.id === 'sun'
      ? new THREE.MeshBasicMaterial({ map, color: 0xffffff, toneMapped: false })
      : new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.55, roughness: 0.9, metalness: 0 });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, segments, Math.max(8, segments >> 1)), mat);
  mesh.name = `body-${body.id}`;
  if (body.ring) {
    const scale = radius / (body.diameterKm / 2);
    const ring = new THREE.Mesh(
      ringGeometry(body.ring.innerKm * scale, body.ring.outerKm * scale),
      new THREE.MeshBasicMaterial({ map: bodyTexture(body.ring.texture), transparent: true, side: THREE.DoubleSide, depthWrite: false })
    );
    ring.rotation.x = Math.PI / 2;
    mesh.add(ring);
    mesh.rotation.z = THREE.MathUtils.degToRad(26.7); // Saturn's axial tilt
  }
  return mesh;
}

// RingGeometry with u mapped to radius, matching the Solar System Scope 1D ring strip.
function ringGeometry(inner, outer) {
  const geo = new THREE.RingGeometry(inner, outer, 96, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let k = 0; k < pos.count; k++) uv.setXY(k, (Math.hypot(pos.getX(k), pos.getY(k)) - inner) / (outer - inner), 0.5);
  return geo;
}

// Framed sign: text texture inside a thin box frame with an LED edge.
// Returns a group whose origin is the bottom centre of the frame.
export function makeFramedSign(lines, width, { textOptions = {}, depth = 0.03, double = false } = {}) {
  const { texture, aspect } = makeTextTexture(lines, { bg: 'rgba(7,12,32,1)', border: null, radius: 0, ...textOptions });
  const h = width / aspect;
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, h + 0.04, depth), MATERIALS.darkMetal);
  frame.position.y = h / 2 + 0.02;
  g.add(frame);
  const face = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  face.position.set(0, h / 2 + 0.02, depth / 2 + 0.001);
  g.add(face);
  if (double) {
    const back = face.clone();
    back.rotation.y = Math.PI;
    back.position.z = -depth / 2 - 0.001;
    g.add(back);
  }
  const led = new THREE.Mesh(new THREE.BoxGeometry(width + 0.05, 0.008, depth + 0.004), MATERIALS.led);
  led.position.y = 0.002;
  g.add(led);
  g.userData.size = { width: width + 0.04, height: h + 0.04 };
  return g;
}

// Free-standing kiosk: weighted base, two posts, sign tilted back 8°.
export function makeKiosk(lines, width, { bottom = 0.95, textOptions } = {}) {
  const g = new THREE.Group();
  const sign = makeFramedSign(lines, width, { textOptions });
  const { height } = sign.userData.size;
  sign.position.y = bottom;
  sign.rotation.x = -THREE.MathUtils.degToRad(8);
  g.add(sign);
  const base = new THREE.Mesh(new THREE.BoxGeometry(width * 0.7, 0.03, 0.32), MATERIALS.darkMetal);
  base.position.y = 0.015;
  g.add(base);
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, bottom + height * 0.5, 12), MATERIALS.metal);
    post.position.set(sx * width * 0.3, (bottom + height * 0.5) / 2, -0.035);
    g.add(post);
  }
  return g;
}

// Pedestal column with an LED ring at the top; origin on the floor, top at `height`.
export function makePedestal(height, { radius = 0.09 } = {}) {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius, height - 0.02, 24), MATERIALS.darkMetal);
  col.position.y = (height - 0.02) / 2;
  g.add(col);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.15, radius * 1.15, 0.02, 32), MATERIALS.metal);
  cap.position.y = height - 0.01;
  g.add(cap);
  const led = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.15, 0.004, 6, 48), MATERIALS.led);
  led.rotation.x = Math.PI / 2;
  led.position.y = height - 0.02;
  g.add(led);
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(radius * 1.4, radius * 1.4, 0.015, 32), MATERIALS.metal);
  foot.position.y = 0.0075;
  g.add(foot);
  return g;
}

// Small reading plaque on a pedestal: tilted 30° toward the visitor.
export function makePlaque(lines, width) {
  const { texture, aspect } = makeTextTexture(lines, { bg: 'rgba(7,12,32,1)', radius: 18, align: 'left', padding: 40 });
  const h = width / aspect;
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(width, h), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  plaque.rotation.x = -THREE.MathUtils.degToRad(8);
  plaque.userData.height = h;
  return plaque;
}

// Hanging cables from points (in world space) straight up to the ceiling height.
export function makeCables(points, ceilY) {
  const pos = [];
  for (const p of points) pos.push(p.x, p.y, p.z, p.x, ceilY, p.z);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(geo, MATERIALS.cable);
}

// A flat text decal lying on a surface (floor or table top), text reading from local +Z.
export function makeDecal(lines, width, textOptions = {}) {
  const { texture, aspect } = makeTextTexture(lines, { padding: 12, ...textOptions });
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(width, width / aspect),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  m.rotation.x = -Math.PI / 2;
  m.userData.noFit = true;
  return m;
}

// Soft pool of light on the floor under an exhibit, like a museum spotlight (additive decal).
const poolTex = new Map();
export function makeLightPool(radius, color = '#6f9dff') {
  if (!poolTex.has(color)) poolTex.set(color, makeGlowTexture(color));
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: poolTex.get(color), transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
  );
  m.position.y = 0.004;
  m.userData.noFit = true; // light on the floor, not an object: may reach under furniture
  return m;
}

// Rotation about Y that turns local +Z toward the world direction angle `face` (atan2(dz, dx)).
export const faceRotation = (face) => Math.PI / 2 - face;
