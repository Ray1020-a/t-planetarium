import * as THREE from 'three';
import { makeStarMaterial, makeStarGeometry, starTint, mulberry32, makeGlowTexture } from './starPoints.js';
import { makeLabelSprite } from '../../ui/canvasText.js';
import { sunDistanceKm } from '../../data/bodyMath.js';
import { formatKm, formatLength, formatDuration, formatRatio } from '../../ui/format.js';
import { MATERIALS, makeBody, makeFramedSign, makeKiosk, makePedestal, makePlaque, makeCables, makeDecal, makeLightPool, faceRotation } from './fixtures.js';

// Planetarium installation art for everything outside the venue room.
//   layout  – src/config/decor-layout.json (scripts/plan-decor.mjs): where things go
//   content – src/data/decor.json: what they say / look like
//   bodies  – src/data/bodies.json: every astronomical number
//   fit     – src/config/decor-fit.json (scripts/fit-decor.mjs): per-item corrections
//             measured against the real model (no clipping, flush to floor/ceiling)
export function buildDecor(layout, content, bodies, fit = {}) {
  const group = new THREE.Group();
  group.name = 'planetarium-decor';
  const animated = [];
  const fitItems = [];
  const floorY = layout.floorY;
  const body = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
  const C = bodies.constants;

  // Adds an installation that the fit pass may move. `spec.mode`:
  //   ceiling – may move down / sideways (stays under the ceiling)
  //   hang    – hangs from the ceiling: may move sideways, gets cables to fit.ceilY
  //   floor   – stands on the floor: may move sideways
  //   line    – stands on the floor: may only slide along spec.axis (keeps a scale distance)
  function item(id, obj, spec) {
    obj.name = `decor-${id}`;
    obj.userData.fit = { id, ...spec };
    const f = fit.items?.[id];
    if (f?.offset) obj.position.add(new THREE.Vector3(...f.offset));
    if (f?.scale) obj.scale.multiplyScalar(f.scale);
    group.add(obj);
    fitItems.push(obj);
    return obj;
  }

  // 1. Star ceiling: twinkling stars just under the real ceiling surface.
  {
    const rand = mulberry32(7);
    const stars = [];
    if (fit.stars) {
      for (let k = 0; k < fit.stars.length; k += 3) stars.push([fit.stars[k], fit.stars[k + 1], fit.stars[k + 2]]);
    } else {
      for (const [x, z, ceilY] of layout.starCells) for (let k = 0; k < 4; k++) stars.push([x + rand() - 0.5, ceilY - 0.04, z + rand() - 0.5]);
    }
    const data = stars.map((position) => {
      const bright = rand() < 0.08;
      return { position, color: starTint(rand()), size: bright ? 0.03 + rand() * 0.02 : 0.008 + rand() * 0.014, phase: rand() };
    });
    const mat = makeStarMaterial({ twinkle: true });
    const points = new THREE.Points(makeStarGeometry(data), mat);
    points.name = 'decor-star-ceiling';
    points.frustumCulled = false;
    group.add(points);
    animated.push((t) => (mat.uniforms.uTime.value = t));
  }

  // 2. Constellations: one group each (stars, lines, nebula wash, name), aligned to the building grid.
  {
    const mat = makeStarMaterial({ twinkle: true });
    animated.push((t) => (mat.uniforms.uTime.value = t * 0.6));
    const lineMat = new THREE.LineBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const byId = Object.fromEntries(content.constellations.map((c) => [c.id, c]));
    for (const place of layout.constellations) {
      const c = byId[place.id];
      const xs = c.stars.map((s) => s[0]);
      const ys = c.stars.map((s) => s[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const local = c.stars.map(([u, v]) => [(u - cx) * place.scale, 0, (v - cy) * place.scale]);

      const g = new THREE.Group();
      g.position.set(place.x, place.y, place.z);
      g.rotation.y = -place.angle;
      const stars = new THREE.Points(
        makeStarGeometry(c.stars.map((s, k) => ({ position: local[k], color: [0.9, 0.95, 1.0], size: 0.05 + s[2] * 0.07, phase: k * 0.37 }))),
        mat
      );
      stars.frustumCulled = false;
      g.add(stars);
      const linePos = [];
      for (const [a, b] of c.lines) linePos.push(...local[a], ...local[b]);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
      g.add(new THREE.LineSegments(lineGeo, lineMat));

      const xSpan = (Math.max(...xs) - Math.min(...xs)) * place.scale;
      const zSpan = (Math.max(...ys) - Math.min(...ys)) * place.scale;
      const nebula = new THREE.Mesh(
        new THREE.PlaneGeometry(xSpan * 1.4 + 0.4, zSpan * 1.4 + 0.4),
        new THREE.MeshBasicMaterial({
          map: makeGlowTexture(c.nebula, { blobs: 6, seed: place.id.length * 31 }),
          transparent: true,
          opacity: 0.75,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        })
      );
      nebula.rotation.x = Math.PI / 2;
      nebula.position.y = 0.012;
      g.add(nebula);

      const label = makeLabelSprite(`${c.name}・${c.tag}`, 0.13, { glow: c.nebula });
      label.position.set(0, -0.2, zSpan / 2 + 0.1);
      g.add(label);
      item(`constellation-${c.id}`, g, { mode: 'ceiling', searchRadius: 1.8, minScale: 0.5 });
    }
  }

  // 3. Glowing star-trail on the floor from the elevator to the venue entrance.
  const trail = makeTrailSampler(layout.path);
  {
    const spacing = 0.3;
    const count = Math.floor(trail.total / spacing);
    const dots = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.045, 12).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      count
    );
    const m4 = new THREE.Matrix4();
    const along = [];
    for (let k = 0; k < count; k++) {
      const { p } = trail.at(k * spacing);
      const y = fit.trailFloor?.[k] ?? floorY;
      m4.makeTranslation(p.x, y + 0.006, p.y);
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
      const head = (t * 2.2) % (trail.total + 3);
      for (let k = 0; k < count; k++) {
        const d = head - along[k];
        const pulse = d >= 0 && d < 3 ? 1 - d / 3 : 0;
        dots.setColorAt(k, tmp.copy(base).lerp(hot, pulse).multiplyScalar(0.55 + 0.6 * pulse));
      }
      dots.instanceColor.needsUpdate = true;
    });

    const chevShape = new THREE.Shape();
    chevShape.moveTo(-0.12, -0.06);
    chevShape.lineTo(0, 0.06);
    chevShape.lineTo(0.12, -0.06);
    chevShape.lineTo(0.12, -0.02);
    chevShape.lineTo(0, 0.1);
    chevShape.lineTo(-0.12, -0.02);
    chevShape.closePath();
    const chevGeo = new THREE.ShapeGeometry(chevShape).rotateX(-Math.PI / 2);
    const nChev = Math.floor((trail.total - 1) / 2);
    const chevrons = new THREE.InstancedMesh(
      chevGeo,
      new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
      nChev
    );
    const q = new THREE.Quaternion();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (let k = 0; k < nChev; k++) {
      const s = 1 + k * 2;
      const { p, d } = trail.at(s);
      q.setFromAxisAngle(yAxis, Math.atan2(-d.x, -d.y));
      const y = fit.trailFloor?.[Math.round(s / spacing)] ?? floorY;
      m4.compose(new THREE.Vector3(p.x, y + 0.008, p.y), q, new THREE.Vector3(1, 1, 1));
      chevrons.setMatrixAt(k, m4);
    }
    chevrons.name = 'decor-trail-chevrons';
    group.add(chevrons);
  }

  // 4. Galaxy installation under the high ceiling bay of the arrival lobby, hung on cables.
  {
    const g = layout.galaxy;
    const rand = mulberry32(42);
    const stars = [];
    const arms = 3;
    const n = 5000;
    for (let k = 0; k < n; k++) {
      const r = Math.pow(rand(), 0.7) * g.radius;
      const arm = k % arms;
      const theta = (arm / arms) * Math.PI * 2 + ((r * 4.2) / g.radius) * Math.PI * 0.55 + (rand() - 0.5) * (0.5 + (1 - r / g.radius) * 0.8);
      const thick = (1 - r / g.radius) * 0.05 + 0.008;
      const core = 1 - r / g.radius;
      const color = new THREE.Color().setHSL(0.6 - core * 0.5, 0.7, 0.55 + core * 0.35);
      stars.push({ position: [Math.cos(theta) * r, (rand() - 0.5) * thick, Math.sin(theta) * r], color: [color.r, color.g, color.b], size: 0.008 + rand() * 0.012 + core * 0.01, phase: -1 });
    }
    const galaxy = new THREE.Points(makeStarGeometry(stars), makeStarMaterial({ twinkle: false }));
    galaxy.frustumCulled = false;
    const holder = new THREE.Group();
    holder.position.set(g.x, g.y, g.z);
    const disc = new THREE.Group();
    disc.rotation.set(0.32, 0, 0.1); // gently tipped toward the arrival point
    disc.add(galaxy);
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('#ffd9a0'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    glow.scale.setScalar(g.radius * 0.8);
    disc.add(glow);
    holder.add(disc);
    const label = makeLabelSprite('星系裝置・我們的銀河系也是這樣的螺旋', 0.1, { glow: '#ffd9a0' });
    label.position.set(0, -g.radius * Math.sin(0.32) - 0.12, 0);
    holder.add(label);
    item('galaxy', holder, { mode: 'hang', minBottom: 2.05, cables: [[-g.radius * 0.7, 0], [g.radius * 0.7, 0]] });
    animated.push((t) => (galaxy.rotation.y = -t * 0.05));
    hangCables(holder);
  }

  // 5. Welcome kiosk near the elevator, and the venue sign over 協作坊's doorway.
  {
    const w = layout.welcome;
    const kiosk = makeKiosk(
      [
        { text: content.welcome.title, size: 72, color: '#ffffff', glow: '#5a9cff', weight: 700 },
        ...content.welcome.lines.map((t) => ({ text: t, size: 46, color: '#cfe3ff' })),
      ],
      0.9
    );
    kiosk.position.set(w.x, floorY, w.z);
    kiosk.rotation.y = faceRotation(w.face);
    item('welcome', kiosk, { mode: 'floor' });

    const e = layout.venueEntrance;
    const sign = makeFramedSign(
      [
        { text: content.venueSign.title, size: 92, color: '#ffffff', glow: '#7fd4ff', weight: 700 },
        { text: content.venueSign.subtitle, size: 44, color: '#bfe3ff' },
      ],
      0.9,
      { textOptions: { padding: 30 } }
    );
    const fx = Math.cos(e.face), fz = Math.sin(e.face);
    sign.position.set(e.x + fx * 0.35, floorY + 2.02, e.z + fz * 0.35);
    sign.rotation.y = faceRotation(e.face);
    const sw = sign.userData.size.width;
    item('venue-sign', sign, { mode: 'hang', minBottom: 2.0, cables: [[-sw * 0.4, 0], [sw * 0.4, 0]] });
    hangCables(sign, sign.userData.size.height);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.68, 64).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x7fd4ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    ring.position.set(e.x, floorY + 0.006, e.z);
    ring.name = 'decor-entrance-ring';
    group.add(ring);
    animated.push((t) => {
      const s = 1 + 0.08 * Math.sin(t * 2.5);
      ring.scale.set(s, 1, s);
      ring.material.opacity = 0.6 + 0.3 * Math.sin(t * 2.5);
    });
  }

  // 6. True-scale walk (籃球比例): the Sun is a basketball at the elevator, the planets
  //    stand at their real scaled distances along the trail; Earth is at 協作坊's door.
  {
    const cfg = content.scaleWalk;
    const ratio = C.basketballScale.ratio;
    const H = cfg.pedestalHeightM;
    for (const place of layout.scaleWalk) {
      const b = body[place.id];
      const radius = (b.diameterKm * 1000) / ratio / 2;
      const g = new THREE.Group();
      g.position.set(place.x, floorY, place.z);
      g.rotation.y = faceRotation(place.face);
      g.add(makePedestal(H, { radius: place.id === 'sun' ? 0.13 : 0.08 }));
      g.add(makeLightPool(0.45, place.id === 'sun' ? '#ffb347' : '#6f9dff'));

      const sphere = makeBody(b, radius, { segments: place.id === 'sun' ? 48 : 24 });
      sphere.position.y = H + radius + (place.id === 'sun' ? 0.01 : 0.03);
      g.add(sphere);
      if (place.id === 'sun') {
        const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture('#ffb347'), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        glow.scale.setScalar(radius * 5);
        glow.position.copy(sphere.position);
        g.add(glow);
        animated.push((t) => (sphere.rotation.y = t * 0.1));
      } else {
        // A pin holds the real-size bead; a glass dome protects it; a magnifier shows it enlarged.
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0008, 0.0008, 0.03, 6), MATERIALS.metal);
        pin.position.y = H + 0.015;
        g.add(pin);
        const dome = new THREE.Mesh(new THREE.SphereGeometry(0.05, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), MATERIALS.glass);
        dome.position.y = H;
        g.add(dome);
        const mag = cfg.magnify;
        const big = makeBody(b, radius * mag, { segments: 32 });
        const lensR = Math.max(0.05, radius * mag * 1.35);
        const lensY = H + 0.3 + lensR;
        big.position.set(0, lensY, 0);
        g.add(big);
        animated.push((t) => (big.rotation.y = t * 0.3));
        const lens = new THREE.Mesh(new THREE.TorusGeometry(lensR, 0.006, 8, 64), MATERIALS.metal);
        lens.position.y = lensY;
        g.add(lens);
        const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, lensY - lensR - H, 8), MATERIALS.metal);
        arm.position.set(0, (lensY - lensR + H) / 2, -0.06);
        g.add(arm);
        const magLabel = makeLabelSprite(`放大 ${mag} 倍`, 0.035, { glow: '#5b9dff' });
        magLabel.position.set(0, lensY + lensR + 0.03, 0);
        g.add(magLabel);
      }

      const meters = place.meters;
      const lines =
        place.id === 'sun'
          ? [
              { text: `${cfg.title}　${formatRatio(ratio)}`, size: 50, color: '#ffd28a', weight: 700 },
              ...cfg.sunIntro.map((t) => ({ text: t, size: 40, color: '#e6eeff' })),
            ]
          : [
              { text: `${b.name}　${formatRatio(ratio)}`, size: 54, color: '#ffffff', weight: 700 },
              { text: `直徑 ${formatKm(b.diameterKm)} → 這裡 ${formatLength(radius * 2)}`, size: 40, color: '#cfe3ff' },
              { text: `距太陽 ${formatKm(sunDistanceKm(b))} → 這裡 ${formatLength(meters)}`, size: 40, color: '#cfe3ff' },
              ...(place.id === 'earth'
                ? [{ text: `太陽光走到地球要 ${formatDuration((sunDistanceKm(b)) / C.lightSpeedKmPerS)}`, size: 40, color: '#9fe3ff' }]
                : []),
            ];
      const plaque = makePlaque(lines, place.id === 'sun' ? 0.56 : 0.46);
      const colR = place.id === 'sun' ? 0.13 : 0.08;
      plaque.position.set(0, H - 0.05 - plaque.userData.height / 2, colR + 0.012);
      g.add(plaque);

      if (place.id === 'earth') {
        const beyond = cfg.beyond.map((id) => {
          const o = body[id];
          const km = o.distanceLy ? o.distanceLy * C.lightYearKm : sunDistanceKm(o);
          return { text: `${o.name}　${formatLength((km * 1000) / ratio)}`, size: 42, color: id === 'proxima' ? '#ffd28a' : '#e6eeff' };
        });
        const board = makeKiosk([{ text: cfg.beyondTitle, size: 52, color: '#ffffff', weight: 700 }, ...beyond], 0.42, { bottom: 0.9 });
        board.position.set(0.42, 0, 0);
        g.add(board);
      }
      item(`walk-${place.id}`, g, { mode: 'line', axis: [Math.cos(place.face), Math.sin(place.face)], keepFromTrail: 0.3 });

      // Floor marker at the exact scaled distance on the trail.
      const marker = makeDecal([{ text: `${b.name}　${formatLength(meters)}`, size: 40, color: '#bfe3ff', weight: 700 }], 0.32, { bg: 'rgba(10,20,60,0.6)', radius: 18 });
      marker.position.set(place.trail[0], floorY + 0.007, place.trail[1]);
      const { d } = trail.at(place.s);
      marker.rotation.z = Math.atan2(-d.x, -d.y);
      group.add(marker);
    }
  }

  // 7. Size lineup in the lobby: Sun + 8 planets on a display table, sizes to one scale.
  {
    const cfg = content.sizeLineup;
    const place = layout.sizeLineup;
    const k = 1000 / cfg.ratio; // km → m
    const g = new THREE.Group();
    g.position.set(place.x, floorY, place.z);
    g.rotation.y = faceRotation(place.face);

    const planets = cfg.bodies.filter((id) => id !== 'sun').map((id) => body[id]);
    const gap = 0.07;
    const widths = planets.map((p) => (p.ring ? p.ring.outerKm * 2 * k : p.diameterKm * k));
    const tableL = widths.reduce((s, w) => s + w + gap, gap);
    const T = cfg.tableHeightM;
    const D = cfg.tableDepthM;
    const sunR = (body.sun.diameterKm * k) / 2;
    const xOff = sunR + 0.06; // whole set centred on the group origin
    const x0 = -(tableL + 2 * sunR + 0.1) / 2 + 2 * sunR + 0.1;

    const top = new THREE.Mesh(new THREE.BoxGeometry(tableL, 0.035, D), MATERIALS.walnut);
    top.position.set(x0 + tableL / 2, T - 0.0175, 0);
    g.add(top);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(tableL, 0.006, 0.004), MATERIALS.led);
    edge.position.set(x0 + tableL / 2, T - 0.02, D / 2 + 0.002);
    g.add(edge);
    for (const [lx, lz] of [[0.04, 0.04], [tableL - 0.04, 0.04], [0.04, D - 0.04], [tableL - 0.04, D - 0.04]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, T - 0.035, 0.035), MATERIALS.darkMetal);
      leg.position.set(x0 + lx, (T - 0.035) / 2, lz - D / 2);
      g.add(leg);
    }

    // The Sun rests in a ring cradle on its own stand at the table's end.
    const standH = T - sunR * 0.55;
    const ringR = sunR * 0.6;
    const ringY = standH + (sunR - Math.sqrt(sunR * sunR - ringR * ringR)) + 0.01;
    const sunStand = makePedestal(standH, { radius: 0.12 });
    sunStand.position.x = x0 - xOff;
    g.add(sunStand);
    const sun = makeBody(body.sun, sunR, { segments: 64 });
    sun.position.set(x0 - xOff, ringY + Math.sqrt(sunR * sunR - ringR * ringR), 0);
    g.add(sun);
    animated.push((t) => (sun.rotation.y = t * 0.05));
    const cradle = new THREE.Mesh(new THREE.TorusGeometry(ringR, 0.008, 8, 64), MATERIALS.metal);
    cradle.rotation.x = Math.PI / 2;
    cradle.position.set(x0 - xOff, ringY, 0);
    g.add(cradle);
    for (let n = 0; n < 3; n++) {
      const a = (n / 3) * Math.PI * 2;
      const strutH = ringY - standH;
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, strutH, 6), MATERIALS.metal);
      strut.position.set(x0 - xOff + Math.cos(a) * 0.1, standH + strutH / 2, Math.sin(a) * 0.1);
      g.add(strut);
    }

    // Planets on clear pins, name and real/scaled diameter printed on the table top in front.
    let x = x0 + gap;
    planets.forEach((p, n) => {
      const w = widths[n];
      const r = (p.diameterKm * k) / 2;
      const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.05, 6), MATERIALS.glass);
      pin.position.set(x + w / 2, T + 0.025, -0.04);
      g.add(pin);
      const s = makeBody(p, r, { segments: r > 0.02 ? 32 : 16 });
      s.position.set(x + w / 2, T + 0.05 + r, -0.04);
      g.add(s);
      const decal = makeDecal(
        [
          { text: p.name, size: 46, color: '#ffffff', weight: 700 },
          { text: formatLength(p.diameterKm * k), size: 36, color: '#9fe3ff' },
        ],
        Math.max(0.09, Math.min(0.14, w + gap * 0.8))
      );
      decal.position.set(x + w / 2, T + 0.001, D / 2 - 0.07);
      g.add(decal);
      x += w + gap;
    });

    const sunDecal = makeDecal(
      [
        { text: '太陽', size: 46, color: '#ffd28a', weight: 700 },
        { text: formatLength(body.sun.diameterKm * k), size: 36, color: '#ffd28a' },
      ],
      0.14
    );
    sunDecal.position.set(x0 - xOff, 0.003, sunR + 0.2);
    g.add(sunDecal);

    // Header board behind the table.
    const header = makeFramedSign(
      [
        { text: cfg.title, size: 64, color: '#ffffff', weight: 700 },
        { text: `比例 ${formatRatio(cfg.ratio)}（1 mm = ${formatKm(cfg.ratio / 1e6)}）・${cfg.subtitle}`, size: 34, color: '#bfe3ff' },
      ],
      Math.min(1.4, tableL + 2 * sunR),
      { textOptions: { padding: 26 } }
    );
    header.position.set((x0 - 2 * sunR - 0.1 + x0 + tableL) / 2, 1.25, -D / 2 - 0.05);
    g.add(header);
    for (const sx of [-0.4, 0.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.25, 10), MATERIALS.metal);
      post.position.set(header.position.x + sx * header.userData.size.width, 0.625, header.position.z - 0.02);
      g.add(post);
    }
    const pool = makeLightPool(Math.max(0.9, (tableL + 2 * sunR) * 0.65));
    pool.position.x = header.position.x;
    g.add(pool);
    item('size-lineup', g, { mode: 'floor' });
  }

  // Cables for hanging items, up to the measured ceiling above each attachment point.
  function hangCables(obj, topOffset = 0) {
    const f = fit.items?.[obj.userData.fit.id];
    if (!f?.ceilY) return;
    obj.updateMatrixWorld(true);
    const pts = obj.userData.fit.cables.map(([cx, cz]) => new THREE.Vector3(cx, topOffset, cz).applyMatrix4(obj.matrixWorld));
    group.add(makeCables(pts, f.ceilY));
  }

  return {
    group,
    fitItems,
    update(t) {
      for (const fn of animated) fn(t);
    },
  };
}

function makeTrailSampler(pathPts) {
  const path = pathPts.map(([x, z]) => new THREE.Vector2(x, z));
  const cum = [0];
  for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + path[k].distanceTo(path[k - 1]));
  return {
    total: cum[cum.length - 1],
    at(s) {
      let k = cum.findIndex((c) => c >= s);
      if (k <= 0) k = 1;
      const t = (s - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
      return { p: path[k - 1].clone().lerp(path[k], t), d: path[k].clone().sub(path[k - 1]).normalize() };
    },
  };
}
