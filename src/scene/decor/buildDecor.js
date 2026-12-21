import * as THREE from 'three';
import { makeStarMaterial, makeStarGeometry, starTint, mulberry32, makeGlowTexture } from './starPoints.js';
import { makeTextPanel, makeLabelSprite } from '../../ui/canvasText.js';

// Planetarium installation art for everything outside the venue room.
// Placements come from src/config/decor-layout.json (scripts/plan-decor.mjs);
// content (constellation shapes, names, planet colours) from src/data/decor.json.
export function buildDecor(layout, content) {
  const group = new THREE.Group();
  group.name = 'planetarium-decor';
  const animated = [];
  const floorY = layout.floorY;

  // 1. Star ceiling: a few twinkling stars per ceiling cell, just under the ceiling.
  {
    const rand = mulberry32(7);
    const stars = [];
    const half = 0.375;
    for (const [x, z, ceilY] of layout.starCells) {
      const n = 3 + Math.floor(rand() * 4);
      for (let k = 0; k < n; k++) {
        const bright = rand() < 0.08;
        stars.push({
          position: [x + (rand() * 2 - 1) * half, ceilY - 0.03 - rand() * 0.04, z + (rand() * 2 - 1) * half],
          color: starTint(rand()),
          size: bright ? 0.03 + rand() * 0.02 : 0.008 + rand() * 0.014,
          phase: rand(),
        });
      }
    }
    const mat = makeStarMaterial({ twinkle: true });
    const points = new THREE.Points(makeStarGeometry(stars), mat);
    points.name = 'decor-star-ceiling';
    points.frustumCulled = false;
    group.add(points);
    animated.push((t) => (mat.uniforms.uTime.value = t));
  }

  // 2. Constellations on the ceiling: stars + faint lines + nebula wash + name label.
  {
    const mat = makeStarMaterial({ twinkle: true });
    const stars = [];
    const linePos = [];
    const byId = Object.fromEntries(content.constellations.map((c) => [c.id, c]));
    for (const place of layout.constellations) {
      const c = byId[place.id];
      const xs = c.stars.map((s) => s[0]);
      const ys = c.stars.map((s) => s[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const cos = Math.cos(place.angle);
      const sin = Math.sin(place.angle);
      const world = c.stars.map(([u, v]) => {
        const a = (u - cx) * place.scale;
        const b = (v - cy) * place.scale;
        return [place.x + a * cos - b * sin, place.y, place.z + a * sin + b * cos];
      });
      c.stars.forEach((s, k) => stars.push({ position: world[k], color: [0.9, 0.95, 1.0], size: 0.05 + s[2] * 0.07, phase: k * 0.37 }));
      for (const [a, b] of c.lines) linePos.push(...world[a], ...world[b]);

      const nebula = new THREE.Mesh(
        new THREE.PlaneGeometry(place.scale * 2.2, place.scale * 1.8),
        new THREE.MeshBasicMaterial({
          map: makeGlowTexture(c.nebula, { blobs: 6, seed: place.id.length * 31 }),
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
      );
      nebula.rotation.set(Math.PI / 2, 0, place.angle);
      nebula.position.set(place.x, place.y + 0.015, place.z);
      nebula.name = `decor-nebula-${c.id}`;
      group.add(nebula);

      const label = makeLabelSprite(`${c.name}・${c.tag}`, 0.16, { glow: c.nebula });
      label.position.set(place.x, place.y - 0.28, place.z);
      label.name = `decor-label-${c.id}`;
      group.add(label);
    }
    const points = new THREE.Points(makeStarGeometry(stars), mat);
    points.name = 'decor-constellation-stars';
    points.frustumCulled = false;
    group.add(points);
    animated.push((t) => (mat.uniforms.uTime.value = t * 0.6));

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
    const lines = new THREE.LineSegments(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    lines.name = 'decor-constellation-lines';
    group.add(lines);
  }

  // 3. Planet mobile along the corridor: hanging planets with a thread and a name tag.
  {
    const byName = Object.fromEntries(content.planetMobile.map((p) => [p.name, p]));
    const threadPos = [];
    layout.mobile.forEach((m, k) => {
      const p = byName[m.name];
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(p.radius, 24, 16),
        new THREE.MeshStandardMaterial({
          map: makePlanetTexture(p, k),
          emissive: new THREE.Color(p.color),
          emissiveIntensity: 0.35,
          roughness: 0.9,
        })
      );
      planet.position.set(m.x, m.y, m.z);
      planet.rotation.z = 0.4;
      planet.name = `decor-planet-${m.name}`;
      group.add(planet);
      animated.push((t) => (planet.rotation.y = t * (0.3 + k * 0.04)));

      if (p.ring) {
        const ring = new THREE.Mesh(
          radialRing(p.radius * 1.35, p.radius * 2.2),
          new THREE.MeshBasicMaterial({ map: makeRingTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false })
        );
        ring.rotation.x = Math.PI / 2 - 0.45;
        ring.position.copy(planet.position);
        ring.name = 'decor-planet-ring';
        group.add(ring);
      }

      const tag = makeLabelSprite(m.name, 0.1, { glow: p.color });
      tag.position.set(m.x, m.y - p.radius - 0.1, m.z);
      group.add(tag);
      threadPos.push(m.x, m.y + p.radius, m.z, m.x, (m.ceilY ?? m.y + 0.3) - 0.01, m.z);
    });
    const threads = new THREE.BufferGeometry();
    threads.setAttribute('position', new THREE.Float32BufferAttribute(threadPos, 3));
    group.add(new THREE.LineSegments(threads, new THREE.LineBasicMaterial({ color: 0x9aa4c8, transparent: true, opacity: 0.5 })));
  }

  // 4. Glowing star-trail on the floor from the elevator to the venue entrance.
  {
    const path = layout.path.map(([x, z]) => new THREE.Vector2(x, z));
    const cum = [0];
    for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + path[k].distanceTo(path[k - 1]));
    const total = cum[cum.length - 1];
    const sample = (s) => {
      let k = cum.findIndex((c) => c >= s);
      if (k <= 0) k = 1;
      const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
      const p = path[k - 1].clone().lerp(path[k], t);
      const d = path[k].clone().sub(path[k - 1]).normalize();
      return { p, d };
    };

    const spacing = 0.3;
    const count = Math.floor(total / spacing);
    const dots = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.045, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      count
    );
    const m4 = new THREE.Matrix4();
    const along = [];
    for (let k = 0; k < count; k++) {
      const { p } = sample(k * spacing);
      m4.makeTranslation(p.x, floorY + 0.012, p.y);
      dots.setMatrixAt(k, m4);
      along.push(k * spacing);
    }
    dots.name = 'decor-star-trail';
    group.add(dots);

    const base = new THREE.Color(0x3a7bff);
    const hot = new THREE.Color(0xbfe6ff);
    const tmp = new THREE.Color();
    for (let k = 0; k < count; k++) dots.setColorAt(k, tmp.copy(base).multiplyScalar(0.55));
    animated.push((t) => {
      const head = (t * 2.2) % (total + 3);
      for (let k = 0; k < count; k++) {
        const d = head - along[k];
        const pulse = d >= 0 && d < 3 ? 1 - d / 3 : 0;
        dots.setColorAt(k, tmp.copy(base).lerp(hot, pulse).multiplyScalar(0.55 + 0.6 * pulse));
      }
      dots.instanceColor.needsUpdate = true;
    });

    // Chevrons every 2 m pointing toward the venue.
    const chevShape = new THREE.Shape();
    chevShape.moveTo(-0.12, -0.06);
    chevShape.lineTo(0, 0.06);
    chevShape.lineTo(0.12, -0.06);
    chevShape.lineTo(0.12, -0.02);
    chevShape.lineTo(0, 0.1);
    chevShape.lineTo(-0.12, -0.02);
    chevShape.closePath();
    const chevGeo = new THREE.ShapeGeometry(chevShape).rotateX(-Math.PI / 2);
    const nChev = Math.floor((total - 1) / 2);
    const chevrons = new THREE.InstancedMesh(
      chevGeo,
      new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      nChev
    );
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < nChev; k++) {
      const { p, d } = sample(1 + k * 2);
      // Shape tip points along -Z after rotateX; turn it to face the walking direction.
      q.setFromAxisAngle(yAxis, Math.atan2(-d.x, -d.y));
      m4.compose(new THREE.Vector3(p.x, floorY + 0.014, p.y), q, new THREE.Vector3(1, 1, 1));
      chevrons.setMatrixAt(k, m4);
    }
    chevrons.name = 'decor-trail-chevrons';
    group.add(chevrons);
  }

  // 5. Galaxy installation hovering in the arrival lobby.
  {
    const g = layout.galaxy;
    const rand = mulberry32(42);
    const stars = [];
    const arms = 3;
    const n = 5000;
    for (let k = 0; k < n; k++) {
      const r = Math.pow(rand(), 0.7) * g.radius;
      const arm = k % arms;
      const theta = (arm / arms) * Math.PI * 2 + r * 4.2 / g.radius * Math.PI * 0.55 + (rand() - 0.5) * (0.5 + (1 - r / g.radius) * 0.8);
      const thick = (1 - r / g.radius) * 0.06 + 0.01;
      const core = 1 - r / g.radius;
      const color = new THREE.Color().setHSL(0.6 - core * 0.5, 0.7, 0.55 + core * 0.35);
      stars.push({
        position: [Math.cos(theta) * r, (rand() - 0.5) * thick, Math.sin(theta) * r],
        color: [color.r, color.g, color.b],
        size: 0.008 + rand() * 0.012 + core * 0.01,
        phase: -1,
      });
    }
    const galaxy = new THREE.Points(makeStarGeometry(stars), makeStarMaterial({ twinkle: false }));
    galaxy.frustumCulled = false;
    const holder = new THREE.Group();
    holder.position.set(g.x, g.y, g.z);
    // Tip the disc toward the arrival path (+z) so visitors see the spiral, not its edge.
    holder.rotation.set(0.6, 0, 0.12);
    holder.add(galaxy);
    const glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: makeGlowTexture('#ffd9a0'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    glow.scale.setScalar(g.radius * 0.9);
    holder.add(glow);
    holder.name = 'decor-galaxy';
    group.add(holder);
    animated.push((t) => (galaxy.rotation.y = -t * 0.05));

    const label = makeLabelSprite('星系裝置・我們的銀河系也是這樣的螺旋', 0.12, { glow: '#ffd9a0' });
    label.position.set(g.x, g.y - 0.25, g.z);
    group.add(label);
  }

  // 6. Welcome panel near the elevator and a sign + floor ring at the venue entrance.
  {
    const w = layout.welcome;
    const panel = makeTextPanel(
      [
        { text: content.welcome.title, size: 76, color: '#ffffff', glow: '#5a9cff', weight: 700 },
        ...content.welcome.lines.map((t) => ({ text: t, size: 48, color: '#cfe3ff' })),
      ],
      1.2,
      { bg: 'rgba(8,14,40,0.78)', border: 'rgba(120,170,255,0.8)' }
    );
    panel.position.set(w.x, w.y, w.z);
    panel.lookAt(w.lookAt[0], w.y, w.lookAt[1]);
    panel.name = 'decor-welcome';
    group.add(panel);

    const e = layout.venueEntrance;
    const dir = new THREE.Vector2(e.x - e.from[0], e.z - e.from[1]).normalize();
    const sign = makeTextPanel(
      [
        { text: content.venueSign.title, size: 92, color: '#ffffff', glow: '#7fd4ff', weight: 700 },
        { text: content.venueSign.subtitle, size: 44, color: '#bfe3ff' },
      ],
      1.0,
      { bg: 'rgba(6,10,30,0.85)', border: 'rgba(127,212,255,0.9)' }
    );
    // Hang it over the doorway, facing people walking in along the trail.
    sign.position.set(e.x - dir.x * 0.25, floorY + 2.08, e.z - dir.y * 0.25);
    sign.lookAt(e.x - dir.x * 4, floorY + 1.6, e.z - dir.y * 4);
    sign.name = 'decor-venue-sign';
    group.add(sign);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.68, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    ring.position.set(e.x, floorY + 0.015, e.z);
    ring.name = 'decor-entrance-ring';
    group.add(ring);
    animated.push((t) => {
      const s = 1 + 0.08 * Math.sin(t * 2.5);
      ring.scale.set(s, 1, s);
      ring.material.opacity = 0.6 + 0.3 * Math.sin(t * 2.5);
    });
  }

  return {
    group,
    update(t) {
      for (const fn of animated) fn(t);
    },
  };
}

function makePlanetTexture(p, seed) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext('2d');
  const base = new THREE.Color(p.color);
  g.fillStyle = `#${base.getHexString()}`;
  g.fillRect(0, 0, 256, 128);
  const rand = mulberry32(seed + 11);
  const bands = p.bands ? 14 : 6;
  for (let k = 0; k < bands; k++) {
    const c = base.clone().offsetHSL((rand() - 0.5) * 0.03, 0, (rand() - 0.5) * (p.bands ? 0.25 : 0.1));
    g.fillStyle = `#${c.getHexString()}`;
    g.globalAlpha = p.bands ? 0.8 : 0.35;
    const y = rand() * 128;
    g.fillRect(0, y, 256, 3 + rand() * (p.bands ? 10 : 20));
  }
  g.globalAlpha = 1;
  if (p.name === '地球') {
    g.fillStyle = '#3e8f4a';
    for (let k = 0; k < 9; k++) {
      g.beginPath();
      g.ellipse(rand() * 256, 25 + rand() * 78, 12 + rand() * 26, 8 + rand() * 16, rand() * 3, 0, 7);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.8)';
    g.fillRect(0, 0, 256, 8);
    g.fillRect(0, 120, 256, 8);
  }
  if (p.bands) {
    g.fillStyle = '#b5523b';
    g.beginPath();
    g.ellipse(170, 82, 14, 8, 0, 0, 7);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// RingGeometry has planar UVs; remap u to the radial distance so a 1D band texture works.
function radialRing(inner, outer) {
  const geo = new THREE.RingGeometry(inner, outer, 48);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let k = 0; k < pos.count; k++) {
    const r = Math.hypot(pos.getX(k), pos.getY(k));
    uv.setXY(k, (r - inner) / (outer - inner), 0.5);
  }
  return geo;
}

function makeRingTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 8;
  const g = canvas.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, 'rgba(230,210,160,0.1)');
  grad.addColorStop(0.3, 'rgba(230,210,160,0.8)');
  grad.addColorStop(0.55, 'rgba(120,100,70,0.2)');
  grad.addColorStop(0.7, 'rgba(230,210,160,0.7)');
  grad.addColorStop(1, 'rgba(230,210,160,0.05)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
