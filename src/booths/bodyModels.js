import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { planetTexture } from '../scene/textures.js';
import { makeSunlitMaterial, makeAtmosphere, makeRingMaterial, makeStarSurface, makeCorona, makeGalaxyDisc } from '../scene/planetShading.js';
import { makeStarMaterial, makeStarGeometry, makeGlowTexture, mulberry32 } from '../scene/decor/starPoints.js';

// 3D model of a body at display radius R (metres), for booths (R≈0.2) and the explore
// view (R≈3). Special forms per the spec: asteroid belt around Ceres, comet with a tail
// pointing away from the Sun, Kuiper ring, Oort shell, Voyager 1 probe, particle galaxies.
// Returns { object, update(t), setSunDirection(dir), surface, surfaceR, frame }:
//  sizeR   – drawn radius that stands for half of the body's stated size (for scale comparisons)
//  surface – the rotating part that lat/lon hotspots stick to (radius surfaceR)
//  frame   – the tilted, non-rotating frame for hotspots given as positions
export function latLonToVec(lat, lon, r) {
  // Matches SphereGeometry's UVs for maps centred on longitude 0 (east = +lon).
  const a = THREE.MathUtils.degToRad(lat), o = THREE.MathUtils.degToRad(lon);
  return new THREE.Vector3(Math.cos(a) * Math.cos(o), Math.sin(a), -Math.cos(a) * Math.sin(o)).multiplyScalar(r);
}
export function makeBodyModel(body, R, { lit = false } = {}) {
  const form = body.form || 'sphere';
  const root = new THREE.Group();
  root.name = `model-${body.id}`;
  const updates = [];
  const small = R < 1; // booth-size models: fewer particles, or they pile up into a white blob
  const api = { object: root, surface: root, surfaceR: R, sizeR: R, frame: root, update: (t) => updates.forEach((f) => f(t)), setSunDirection: () => {} };

  if (form === 'sphere' || form === 'star') {
    const isStar = form === 'star';
    const map = body.texture ? planetTexture(body.texture) : null;
    const k = R / (body.diameterKm / 2);
    const ringInfo = body.ring && { inner: body.ring.innerKm * k, outer: body.ring.outerKm * k, map: planetTexture(body.ring.texture) };
    let mat, attach;
    if (isStar) mat = makeStarSurface(body.id, body.color, map);
    else if (lit) ({ mat, attach } = makeSunlitMaterial(body, ringInfo));
    else mat = new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : body.color, roughness: 0.9, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: map ? 0.55 : 0 });
    if (!isStar && !lit && body.normalMap) mat.normalMap = planetTexture(body.normalMap);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(R, R > 1 ? 128 : 48, R > 1 ? 96 : 32), mat);
    attach?.(sphere);
    // Swaps in larger maps ({ map, normalMap }) for a close-up.
    api.setMaps = (maps) => {
      if (isStar) mat.uniforms.uMap.value = maps.map ?? mat.uniforms.uMap.value;
      else for (const [slot, tex] of Object.entries(maps)) if (tex) mat[slot] = tex, slot === 'map' && (mat.emissiveMap = tex);
    };
    const spin = new THREE.Group();
    spin.add(sphere);
    api.surface = sphere;
    api.frame = spin;
    // A pole that lies on its side is turned partly toward the viewer, so it can be seen.
    if (body.tilt) spin.rotation.set(0, body.tilt > 90 ? 0.7 : 0, THREE.MathUtils.degToRad(body.tilt));
    if (body.ring) {
      const ring = new THREE.Mesh(ringGeometry(ringInfo.inner, ringInfo.outer), makeRingMaterial(ringInfo.map, R, { sunlit: lit }));
      ring.rotation.x = Math.PI / 2;
      spin.add(ring);
      // Tipped toward the viewer (front = +z) so the ring is seen open, not edge-on.
      spin.rotation.set(0.42, 0, 0.3);
    }
    root.add(spin);
    const air = !isStar && !small && makeAtmosphere(body.id, R, { sunlit: lit });
    if (air) root.add(air);
    const corona = isStar && makeCorona(body.color || '#ffd28a', R, { size: small ? 2.1 : 2.7, power: small ? 0.55 : 1 });
    if (corona) root.add(corona.mesh);
    updates.push((t) => {
      sphere.rotation.y = t * (isStar ? 0.05 : 0.25) * (body.retrograde ? -1 : 1);
      if (isStar) mat.uniforms.uTime.value = corona.mat.uniforms.uTime.value = t;
    });
  } else if (form === 'belt') {
    // Ceres with the asteroid belt: rocks orbiting in a wide, thin ring.
    const ceres = new THREE.Mesh(new THREE.SphereGeometry(R * 0.42, small ? 40 : 96, small ? 24 : 64), new THREE.MeshStandardMaterial({ map: planetTexture(body.texture), color: 0xdfe4ee, roughness: 1, emissive: lit ? 0x20232c : 0x808080, emissiveMap: planetTexture(body.texture) }));
    api.setMaps = ({ map }) => map && (ceres.material.map = ceres.material.emissiveMap = map);
    root.add(ceres);
    api.surface = ceres;
    api.surfaceR = api.sizeR = R * 0.42;
    const n = 420;
    const rocks = new THREE.InstancedMesh(rockGeometry(R * 0.035, small ? 0 : 1), new THREE.MeshStandardMaterial({ color: 0x8f8e90, roughness: 1, emissive: 0x100f0e, flatShading: true }), n);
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
    const nucleus = new THREE.Mesh(rockGeometry(R * 0.32, small ? 3 : 5), new THREE.MeshStandardMaterial({ color: 0x37332f, roughness: 1, emissive: 0x0b0a0a }));
    nucleus.scale.set(1.6, 0.8, 0.8);
    root.add(nucleus);
    api.sizeR = R * 0.32 * 1.6; // half of the long axis
    const coma = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('#bfe6ff'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    coma.scale.setScalar(R * 1.6);
    root.add(coma);
    const tail = new THREE.Group();
    const rand = mulberry32(9);
    // A narrow, straight, bluish gas tail (solar wind) and a broad, curved, yellowish dust
    // tail (sunlight pressure).
    const dust = [];
    const unit = R / 0.2;
    for (let k = 0; k < (small ? 900 : 15000); k++) {
      const gas = k % 5 < 2;
      const d = Math.pow(rand(), gas ? 0.8 : 0.62) * R * (gas ? 5.4 : 4.6);
      const width = gas ? 0.05 * R + d * 0.05 : 0.07 * R + d * 0.24;
      const bend = gas ? 0 : (d * d * 0.045) / R;
      const spread = () => (rand() + rand() + rand() - 1.5) * width;
      const fade = (1 - d / (R * 5.5)) * (small ? 1 : 0.85);
      const c = gas ? [0.45, 0.68, 1] : [1, 0.9, 0.72];
      dust.push({ position: [d, spread() + bend, spread()], color: c.map((v) => v * fade), size: (small ? 0.004 + rand() * 0.006 : 0.0026 + rand() * 0.0034) * unit, phase: -1 });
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
    for (let k = 0; k < (small ? 900 : 4200); k++) {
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
    api.frame = ring;
    updates.push((t) => (ring.rotation.y = t * 0.03));
  } else if (form === 'shell') {
    // Oort cloud: a spherical shell of comets around a tiny solar system.
    const pts = [];
    const rand = mulberry32(13);
    for (let k = 0; k < (small ? 800 : 4200); k++) {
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
    // Dish tipped toward the viewer, slowly turning about its own axis.
    const probe = makeVoyager(R);
    api.sizeR = (1.85 * R) / 2.2; // the 3.7 m dish
    const tip = new THREE.Group();
    tip.rotation.set(0.75, 0, -0.25);
    tip.add(probe);
    root.add(tip);
    updates.push((t) => (probe.rotation.y = -0.9 + Math.sin(t * 0.3) * 0.45));
  } else if (form === 'core' || form === 'galaxy') {
    const style = form === 'core' ? 'barred' : body.galaxyStyle;
    const g = makeGalaxy(R, style, body.color);
    root.add(g);
    if (form === 'core') {
      const bh = new THREE.Mesh(new THREE.SphereGeometry(R * 0.03, 16, 12), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      root.add(bh);
    }
    root.rotation.x = style === 'spiral' ? 0.9 : 0.6;
    api.frame = g;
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
  const small = R < 1;
  const n = small ? 2200 : 42000;
  const gauss = () => rand() + rand() + rand() + rand() - 2; // ~normal, sd ≈ 0.58
  const WARM = new THREE.Color(1.0, 0.82, 0.56), WHITE = new THREE.Color(0.95, 0.93, 0.95), BLUE = new THREE.Color(0.5, 0.68, 1.0), PINK = new THREE.Color(1.0, 0.45, 0.6);
  const sz = R / 0.2;
  const tint = new THREE.Color(color);
  for (let k = 0; k < n; k++) {
    let x, y, z, core;
    let dim = 1; // dense bars would otherwise add up to solid white
    if (style === 'irregular') {
      const bar = rand() < 0.4;
      const r = Math.pow(rand(), 0.8) * R * (bar ? 0.6 : 1);
      const a = rand() * Math.PI * 2;
      x = bar ? (rand() - 0.5) * R * 1.0 : Math.cos(a) * r + R * 0.15;
      z = bar ? (rand() - 0.5) * R * 0.22 : Math.sin(a) * r * 0.75;
      y = (rand() - 0.5) * R * 0.08;
      core = bar ? 0.6 : 1 - r / R;
      if (bar) dim = small ? 0.3 : 0.2;
    } else {
      const arms = style === 'barred' ? 2 : 2;
      const r = Math.pow(rand(), 0.75) * R;
      const arm = k % arms;
      const barLen = style === 'barred' ? R * 0.28 : 0;
      if (style === 'barred' && rand() < 0.2) {
        x = (rand() - 0.5) * barLen * 2;
        z = (rand() - 0.5) * barLen * 0.35;
        core = 0.85;
        dim = small ? 0.45 : 0.25;
      } else {
        // Two loose logarithmic arms over a smooth disc (40% of stars), so the arms fade
        // into each other the way real spirals do.
        const disc = rand() < 0.4;
        const wind = Math.log(r / R + 0.12) * 2.6;
        const theta = disc ? rand() * Math.PI * 2 : (arm / arms) * Math.PI * 2 + wind + gauss() * 0.6;
        const rr = barLen * 0.5 + r * (1 - (barLen * 0.5) / R);
        x = Math.cos(theta) * rr;
        z = Math.sin(theta) * rr;
        core = 1 - r / R;
      }
      y = (rand() - 0.5) * R * (0.02 + core * 0.08);
    }
    const c = core > 0.5 ? WHITE.clone().lerp(WARM, (core - 0.5) * 2) : BLUE.clone().lerp(WHITE, core * 2);
    c.lerp(tint, 0.15);
    if (core < 0.7 && rand() < 0.04) c.copy(PINK); // star-forming regions
    c.multiplyScalar((small ? 0.7 - core * 0.45 : 0.5 - core * 0.42) * dim); // the crowded centre would otherwise burn out
    stars.push({ position: [x, y, z], color: [c.r, c.g, c.b], size: (0.0035 + rand() * 0.006 + core * 0.005) * sz * (small ? 1 : 0.4), phase: -1 });
  }
  const g = new THREE.Group();
  g.add(new THREE.Points(makeStarGeometry(stars), makeStarMaterial({ twinkle: false })));
  g.add(makeGalaxyDisc(R, style));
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
  // Feed horn on three struts above the dish; anchors let hotspots stick to real parts.
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, 0.3 * s, 16), dark);
  feed.position.y = 2.1 * s;
  g.add(feed);
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * Math.PI * 2;
    const p0 = new THREE.Vector3(Math.cos(a) * 1.4 * s, 1.25 * s, Math.sin(a) * 1.4 * s), p1 = new THREE.Vector3(0, 2.05 * s, 0);
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.025 * s, 0.025 * s, p0.distanceTo(p1), 6), white);
    strut.position.lerpVectors(p0, p1, 0.5);
    strut.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), p1.clone().sub(p0).normalize());
    g.add(strut);
  }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.4 * s, 0.7 * s, 0.24 * s, 10), dark);
  neck.position.y = 0.77 * s; // ends just under the dish surface
  g.add(neck);
  // Rim and panel rings, so the dish reads as a bowl.
  const r0 = 1.85 / Math.sin(0.55);
  for (const [r, w] of [[1.85, 0.03], [1.25, 0.01], [0.62, 0.012]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * s, w * s, 8, 64), dark);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = (0.9 + r0 - Math.sqrt(r0 * r0 - r * r)) * s;
    g.add(ring);
  }
  for (const [name, x, y, z] of [['anchor-dish', 0, 2.35, 0], ['anchor-record', 1.0, 0.45, 0], ['anchor-boom', Math.cos(2.4) * 3.2, 0.45, Math.sin(2.4) * 3.2]]) {
    const o = new THREE.Object3D();
    o.name = name;
    o.position.set(x * s, y * s, z * s);
    g.add(o);
  }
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

// Irregular rock with bumps of several sizes.
function rockGeometry(r, detail) {
  const geo = mergeVertices(new THREE.IcosahedronGeometry(r, detail).deleteAttribute('normal').deleteAttribute('uv'));
  const pos = geo.attributes.position, v = new THREE.Vector3();
  for (let k = 0; k < pos.count; k++) {
    v.fromBufferAttribute(pos, k).divideScalar(r);
    let n = 0;
    for (const [f, amp] of [[2.3, 0.22], [5.9, 0.13], [13.7, 0.06], [29, 0.022]]) n += amp * Math.sin(v.x * f + 1.3) * Math.sin(v.y * f * 1.1 + 4.1) * Math.sin(v.z * f * 0.9 + 2.2) * 1.8;
    v.multiplyScalar(r * (1 + n));
    pos.setXYZ(k, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
