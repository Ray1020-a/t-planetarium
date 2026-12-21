import * as THREE from 'three';
import { bodyTexture } from '../scene/decor/fixtures.js';
import { makeStarMaterial, makeStarGeometry, makeGlowTexture, mulberry32 } from '../scene/decor/starPoints.js';

// 3D model of a body at display radius R (metres), for booths (R≈0.2) and the explore
// view (R≈3). Special forms per the spec: asteroid belt around Ceres, comet with a tail
// pointing away from the Sun, Kuiper ring, Oort shell, Voyager 1 probe, particle galaxies.
// Returns { object, update(t), sunDir: Vector3 (comets: set from outside) }.
export function makeBodyModel(body, R, { lit = false } = {}) {
  const form = body.form || 'sphere';
  const root = new THREE.Group();
  root.name = `model-${body.id}`;
  const updates = [];
  const api = { object: root, update: (t) => updates.forEach((f) => f(t)), setSunDirection: () => {} };

  if (form === 'sphere' || form === 'star') {
    const isStar = form === 'star';
    const map = body.texture ? bodyTexture(body.texture) : null;
    const mat = isStar
      ? new THREE.MeshBasicMaterial({ map, color: map ? 0xffffff : body.color, toneMapped: false })
      : lit
        ? new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : body.color, roughness: 0.95, emissiveMap: map, emissive: map ? 0x222222 : 0x000000 })
        : new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : body.color, roughness: 0.9, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: map ? 0.55 : 0.0 });
    if (!map && !isStar) mat.emissive = new THREE.Color(body.color).multiplyScalar(0.35);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(R, R > 1 ? 96 : 40, R > 1 ? 64 : 24), mat);
    const spin = new THREE.Group();
    spin.add(sphere);
    if (body.tilt) spin.rotation.z = THREE.MathUtils.degToRad(body.tilt);
    if (body.ring) {
      const k = R / (body.diameterKm / 2);
      const ring = new THREE.Mesh(
        ringGeometry(body.ring.innerKm * k, body.ring.outerKm * k),
        new THREE.MeshBasicMaterial({ map: bodyTexture(body.ring.texture), transparent: true, side: THREE.DoubleSide, depthWrite: false })
      );
      ring.rotation.x = Math.PI / 2;
      spin.add(ring);
      // Tipped toward the viewer (front = +z) so the ring is seen open, not edge-on.
      spin.rotation.set(0.42, 0, 0.3);
    }
    root.add(spin);
    updates.push((t) => (sphere.rotation.y = t * (isStar ? 0.05 : 0.25)));
    if (isStar) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(body.color || '#ffd28a'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      glow.scale.setScalar(R * 4.2);
      root.add(glow);
    }
  } else if (form === 'belt') {
    // Ceres with the asteroid belt: rocks orbiting in a wide, thin ring.
    const ceres = new THREE.Mesh(new THREE.IcosahedronGeometry(R * 0.35, 3), new THREE.MeshStandardMaterial({ color: body.color, roughness: 1, emissive: 0x2a2826 }));
    displace(ceres.geometry, 0.04, 3);
    root.add(ceres);
    const spot = new THREE.Mesh(new THREE.SphereGeometry(R * 0.035, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    spot.position.set(R * 0.2, R * 0.12, R * 0.26);
    ceres.add(spot); // Occator's bright spots
    const n = 420;
    const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(R * 0.035, 0), new THREE.MeshStandardMaterial({ color: 0x9b958e, roughness: 1, emissive: 0x1c1a18 }), n);
    const rand = mulberry32(5);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      const a = rand() * Math.PI * 2;
      const r = R * (0.65 + rand() * 0.5);
      q.setFromEuler(new THREE.Euler(rand() * 3, rand() * 3, rand() * 3));
      s.setScalar(0.4 + rand() * 1.1);
      m.compose(new THREE.Vector3(Math.cos(a) * r, (rand() - 0.5) * R * 0.08, Math.sin(a) * r), q, s);
      rocks.setMatrixAt(k, m);
    }
    const belt = new THREE.Group();
    belt.add(rocks);
    belt.rotation.x = 0.25;
    root.add(belt);
    updates.push((t) => {
      rocks.rotation.y = t * 0.08;
      ceres.rotation.y = t * 0.3;
    });
  } else if (form === 'comet') {
    // Irregular 16×8×8 nucleus plus coma and a two-part tail.
    const nucleus = new THREE.Mesh(new THREE.IcosahedronGeometry(R * 0.32, 3), new THREE.MeshStandardMaterial({ color: 0x4a4744, roughness: 1, emissive: 0x141312 }));
    displace(nucleus.geometry, 0.18, 9);
    nucleus.scale.set(1.6, 0.8, 0.8);
    root.add(nucleus);
    const coma = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('#bfe6ff'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    coma.scale.setScalar(R * 1.6);
    root.add(coma);
    const tail = new THREE.Group();
    const rand = mulberry32(9);
    const dust = [];
    for (let k = 0; k < 1800; k++) {
      const d = Math.pow(rand(), 0.7) * R * 5;
      const spread = 0.06 * R + d * 0.22;
      const curve = d * d * 0.03 / R; // dust tail curves slightly
      dust.push({ position: [d, (rand() - 0.5) * spread + curve, (rand() - 0.5) * spread], color: k % 3 ? [0.75, 0.85, 1] : [1, 0.92, 0.75], size: 0.004 * (R / 0.2) + rand() * 0.006 * (R / 0.2), phase: -1 });
    }
    tail.add(new THREE.Points(makeStarGeometry(dust), makeStarMaterial({ twinkle: false })));
    root.add(tail);
    // Tail points away from the Sun: +x of `tail` is aligned with -sunDir.
    api.setSunDirection = (dirToSun) => {
      const away = dirToSun.clone().negate().normalize();
      tail.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), away);
    };
    updates.push((t) => (nucleus.rotation.y = t * 0.2));
  } else if (form === 'ring') {
    // Kuiper belt: a thick ring of icy bodies, the Sun and Neptune's orbit inside.
    const pts = [];
    const rand = mulberry32(11);
    for (let k = 0; k < 2600; k++) {
      const a = rand() * Math.PI * 2;
      const r = R * (0.55 + Math.pow(rand(), 1.3) * 0.45); // 30–55 AU → 0.55–1.0 R
      pts.push({ position: [Math.cos(a) * r, (rand() - 0.5) * R * 0.12, Math.sin(a) * r], color: [0.7, 0.8, 1], size: 0.0035 * (R / 0.2) + rand() * 0.004 * (R / 0.2), phase: rand() });
    }
    const ring = new THREE.Points(makeStarGeometry(pts), makeStarMaterial({ twinkle: true }));
    root.add(ring);
    root.add(orbitLine(R * 0.545, 0x5b8cff)); // Neptune ~30 AU
    root.add(sunDot(R * 0.04));
    const pluto = new THREE.Mesh(new THREE.SphereGeometry(R * 0.025, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd6a8 }));
    pluto.position.set(R * 0.66, 0, R * 0.12);
    ring.add(pluto);
    root.rotation.x = 0.35;
    updates.push((t) => (ring.rotation.y = t * 0.03));
  } else if (form === 'shell') {
    // Oort cloud: a spherical shell of comets around a tiny solar system.
    const pts = [];
    const rand = mulberry32(13);
    for (let k = 0; k < 3200; k++) {
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = R * (0.75 + rand() * 0.25);
      const s = Math.sqrt(1 - u * u);
      pts.push({ position: [s * Math.cos(a) * r, u * r, s * Math.sin(a) * r], color: [0.65, 0.75, 1], size: 0.003 * (R / 0.2) + rand() * 0.003 * (R / 0.2), phase: rand() });
    }
    const shell = new THREE.Points(makeStarGeometry(pts), makeStarMaterial({ twinkle: true }));
    root.add(shell);
    root.add(sunDot(R * 0.03));
    root.add(orbitLine(R * 0.06, 0xa9c4ff)); // Kuiper belt, tiny at this scale
    updates.push((t) => (shell.rotation.y = t * 0.02));
  } else if (form === 'probe') {
    root.add(makeVoyager(R));
    updates.push((t) => (root.children[0].rotation.y = Math.sin(t * 0.3) * 0.5));
  } else if (form === 'core' || form === 'galaxy') {
    const style = form === 'core' ? 'barred' : body.galaxyStyle;
    const g = makeGalaxy(R, style, body.color);
    root.add(g);
    if (form === 'core') {
      const bh = new THREE.Mesh(new THREE.SphereGeometry(R * 0.03, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      root.add(bh);
    }
    root.rotation.x = style === 'spiral' ? 0.9 : 0.45;
    updates.push((t) => (g.rotation.y = -t * 0.04));
  }
  return api;
}

function sunDot(r) {
  const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd28a, toneMapped: false }));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('#ffb347'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.scale.setScalar(r * 6);
  s.add(glow);
  return s;
}

function orbitLine(r, color) {
  const pts = [];
  for (let k = 0; k <= 96; k++) pts.push(new THREE.Vector3(Math.cos((k / 96) * Math.PI * 2) * r, 0, Math.sin((k / 96) * Math.PI * 2) * r));
  return new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.6 }));
}

// Particle galaxy: 'spiral' (Andromeda), 'barred' (Milky Way centre) or 'irregular' (LMC).
export function makeGalaxy(R, style = 'spiral', color = '#d7e1ff') {
  const rand = mulberry32(style.length * 17);
  const stars = [];
  const n = R > 1 ? 14000 : 4500;
  const sz = R / 0.2;
  const tint = new THREE.Color(color);
  for (let k = 0; k < n; k++) {
    let x, y, z, core;
    if (style === 'irregular') {
      const bar = rand() < 0.4;
      const r = Math.pow(rand(), 0.8) * R * (bar ? 0.6 : 1);
      const a = rand() * Math.PI * 2;
      x = bar ? (rand() - 0.5) * R * 1.0 : Math.cos(a) * r + R * 0.15;
      z = bar ? (rand() - 0.5) * R * 0.22 : Math.sin(a) * r * 0.75;
      y = (rand() - 0.5) * R * 0.08;
      core = bar ? 0.6 : 1 - r / R;
    } else {
      const arms = style === 'barred' ? 2 : 2;
      const r = Math.pow(rand(), 0.75) * R;
      const arm = k % arms;
      const barLen = style === 'barred' ? R * 0.28 : 0;
      if (style === 'barred' && rand() < 0.2) {
        x = (rand() - 0.5) * barLen * 2;
        z = (rand() - 0.5) * barLen * 0.35;
        core = 0.85;
      } else {
        const theta = (arm / arms) * Math.PI * 2 + (r / R) * Math.PI * 2.4 + (rand() - 0.5) * (0.45 + (1 - r / R) * 0.6);
        x = Math.cos(theta) * (r + barLen * 0.6);
        z = Math.sin(theta) * (r + barLen * 0.6);
        core = 1 - r / R;
      }
      y = (rand() - 0.5) * R * (0.02 + core * 0.08);
    }
    const c = new THREE.Color().setHSL(0.6 - core * 0.5, 0.6, 0.5 + core * 0.35).lerp(tint, 0.25);
    stars.push({ position: [x, y, z], color: [c.r, c.g, c.b], size: (0.0035 + rand() * 0.006 + core * 0.005) * sz, phase: -1 });
  }
  const g = new THREE.Group();
  g.add(new THREE.Points(makeStarGeometry(stars), makeStarMaterial({ twinkle: false })));
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('#ffe3b0'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
  glow.scale.setScalar(R * (style === 'irregular' ? 0.7 : 0.9));
  g.add(glow);
  return g;
}

// Simplified Voyager 1: high-gain dish, decagonal bus with the golden record,
// magnetometer boom and RTG boom. Scaled so the dish spans 2R·0.45 (real dish 3.7 m).
function makeVoyager(R) {
  const s = R / 2.2; // model built at ~1:1 metres (dish 3.7 m ≈ 2R·0.84 at R=2.2)
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.6, emissive: 0x303030 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x5a5a5a, roughness: 0.7, emissive: 0x151515 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xd4a73a, metalness: 0.6, roughness: 0.3, emissive: 0x3a2a08 });
  const dish = new THREE.Mesh(new THREE.SphereGeometry(1.85 * s / Math.sin(0.55), 48, 12, 0, Math.PI * 2, 0, 0.55), white);
  dish.material.side = THREE.DoubleSide;
  dish.rotation.x = Math.PI;
  dish.position.y = 0.9 * s + (1.85 * s / Math.sin(0.55));
  g.add(dish);
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.9 * s, 0.9 * s, 0.45 * s, 10), dark);
  bus.position.y = 0.45 * s;
  g.add(bus);
  const record = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.16 * s, 0.02 * s, 32), gold);
  record.rotation.z = Math.PI / 2;
  record.position.set(0.91 * s, 0.45 * s, 0);
  record.name = 'golden-record';
  g.add(record);
  const boom = (len, angle, mat = dark, r = 0.03) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(r * s, r * s, len * s, 6), mat);
    b.rotation.z = Math.PI / 2;
    b.position.set((Math.cos(angle) * len * s) / 2, 0.35 * s, (Math.sin(angle) * len * s) / 2);
    b.rotation.y = -angle;
    g.add(b);
    return b;
  };
  boom(6.5, 2.4, white, 0.02); // magnetometer
  boom(2.2, -0.6);
  for (let k = 0; k < 3; k++) {
    const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.18 * s, 0.18 * s, 0.5 * s, 12), dark);
    rtg.rotation.z = Math.PI / 2;
    const d = 1.2 + k * 0.5;
    rtg.position.set(Math.cos(-0.6) * d * s, 0.35 * s, Math.sin(-0.6) * d * s);
    rtg.rotation.y = 0.6;
    g.add(rtg);
  }
  g.position.y = -1.2 * s;
  return g;
}

function ringGeometry(inner, outer) {
  const geo = new THREE.RingGeometry(inner, outer, 96, 1);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let k = 0; k < pos.count; k++) uv.setXY(k, (Math.hypot(pos.getX(k), pos.getY(k)) - inner) / (outer - inner), 0.5);
  return geo;
}

// Lumpy rock: push vertices along their normal by smooth pseudo-noise.
function displace(geo, amount, seed) {
  const pos = geo.attributes.position;
  const v = new THREE.Vector3();
  const r0 = new THREE.Vector3().fromBufferAttribute(pos, 0).length();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k);
    const n = Math.sin(v.x * 7 / r0 + seed) * Math.sin(v.y * 5 / r0 + seed * 2) * Math.sin(v.z * 6 / r0 + seed * 3);
    v.multiplyScalar(1 + n * amount);
    pos.setXYZ(k, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
}
