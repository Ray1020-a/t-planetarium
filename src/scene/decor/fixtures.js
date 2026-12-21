import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { makeTextTexture, FONT_FAMILY } from '../../ui/canvasText.js';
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
  stand: new THREE.MeshStandardMaterial({ color: 0x1b2442, metalness: 0.55, roughness: 0.38 }),
  walnut: new THREE.MeshStandardMaterial({ color: 0x7a5a44, metalness: 0.05, roughness: 0.55 }),
  led: new THREE.MeshBasicMaterial({ color: 0x5b9dff, toneMapped: false }),
  glass: new THREE.MeshStandardMaterial({ color: 0xbfd8ff, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false }),
  cable: new THREE.LineBasicMaterial({ color: 0x8c96b4, transparent: true, opacity: 0.7 }),
};

// Soft studio reflections for the exhibit furniture only (the room keeps its own light),
// so stands and frames read as satin metal instead of black shapes.
export function applyExhibitEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  pmrem.dispose();
  for (const m of [MATERIALS.metal, MATERIALS.stand, MATERIALS.darkMetal, MATERIALS.walnut, MATERIALS.glass]) {
    m.envMap = env;
    m.envMapIntensity = 0.55;
    m.needsUpdate = true;
  }
}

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
    mesh.rotation.set(0.42, 0, 0.2); // rings opened toward the viewer (front = +z)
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

// Pedestal column with an LED ring at the top; origin on the floor, top at `height`.
export function makePedestal(height, { radius = 0.09 } = {}) {
  const g = new THREE.Group();
  const col = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.8, radius, height - 0.02, 32), MATERIALS.stand);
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

// Round floor graphic: dark glass disc with text, and a dashed ring that can turn around it.
// Lies flat, text reading from local +Z. Returns { group, ring }.
export function makeMedallion(lines, radius, tint) {
  const S = 1024;
  const canvas = (draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  const flat = (map, r, order, extra = {}) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(r * 2, r * 2),
      new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 - order, ...extra })
    );
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = order;
    m.userData.noFit = true;
    return m;
  };
  const face = canvas((g) => {
    const grad = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    grad.addColorStop(0, 'rgba(10,20,58,0.94)');
    grad.addColorStop(0.86, 'rgba(6,12,38,0.9)');
    grad.addColorStop(1, 'rgba(6,12,38,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = tint;
    g.lineWidth = 8;
    g.beginPath();
    g.arc(S / 2, S / 2, S * 0.415, 0, Math.PI * 2);
    g.stroke();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const total = lines.reduce((s, l) => s + l.size * 1.22, 0);
    let y = S / 2 - total / 2;
    for (const l of lines) {
      const cy = y + l.size * 0.61;
      const half = Math.sqrt(Math.max(0, (S * 0.39) ** 2 - (Math.abs(cy - S / 2) + l.size * 0.4) ** 2));
      g.font = `${l.weight || 500} ${l.size}px ${FONT_FAMILY}`;
      g.fillStyle = l.color;
      g.fillText(l.text, S / 2, cy, half * 2); // squeezed only if it would cross the ring
      y += l.size * 1.22;
    }
  });
  const dashes = canvas((g) => {
    g.strokeStyle = tint;
    for (let k = 0; k < 48; k++) {
      g.lineWidth = k % 4 ? 12 : 30;
      const a = (k / 48) * Math.PI * 2;
      g.beginPath();
      g.arc(S / 2, S / 2, S * 0.462, a, a + 0.05);
      g.stroke();
    }
  });
  const group = new THREE.Group();
  const ring = flat(dashes, radius, 2, { blending: THREE.AdditiveBlending });
  group.add(flat(face, radius, 1), ring);
  return { group, ring };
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
