import * as THREE from 'three';
import { makeStarMaterial, makeStarGeometry, starTint, mulberry32, makeGlowTexture } from './starPoints.js';
import { makeLabelSprite } from '../../ui/canvasText.js';
import { projectConstellation } from '../../data/constellations.js';
import { sunDistanceKm } from '../../data/bodyMath.js';
import { formatKm, formatLength, formatDuration, formatRatio } from '../../ui/format.js';
import { MATERIALS, makeBody, makeFramedSign, makePedestal, makeCables, makeDecal, makeLightPool, makeMedallion, faceRotation } from './fixtures.js';

// Planetarium installation art. Outside the venue everything hangs, glows on the ceiling or
// lies flat on the floor (no stands or pillars in the corridor); the size-lineup table is
// inside the venue.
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
      const chart = projectConstellation(c);
      const xs = chart.map((s) => s[0]);
      const ys = chart.map((s) => s[1]);
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const local = chart.map(([u, v]) => [(u - cx) * place.scale, 0, (v - cy) * place.scale]);

      const g = new THREE.Group();
      g.position.set(place.x, place.y, place.z);
      g.rotation.y = -place.angle;
      const stars = new THREE.Points(
        makeStarGeometry(chart.map((s, k) => ({ position: local[k], color: [0.9, 0.95, 1.0], size: 0.05 + s[2] * 0.07, phase: k * 0.37 }))),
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

      const label = makeLabelSprite(`${c.name}・${c.tag}`, 0.17, { glow: '#1d3f80' });
      // Beside the figure, or past its end where visitors walk along it (labelEnd).
      if (c.labelEnd) label.position.set(c.labelEnd * (xSpan / 2 + 0.25), -0.16, 0);
      else label.position.set(0, -0.16, (c.labelSide ?? 1) * (zSpan / 2 + 0.12));
      g.add(label);
      item(`constellation-${c.id}`, g, { mode: 'ceiling', searchRadius: 1.8, minScale: 0.5 });
    }
  }

  // 3. Glowing star-trail on the floor from the elevator to the venue entrance.
  const trail = makeTrailSampler(layout.path);
  // The trail pauses at the scale-walk medallions so dots don't run through their text.
  const MEDAL_R = 0.55;
  const onMedal = (s) => layout.scaleWalk.some((w) => Math.abs(w.s - s) < MEDAL_R + 0.08);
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
      if (onMedal(k * spacing)) m4.makeScale(0, 0, 0);
      else m4.makeTranslation(p.x, y + 0.006, p.y);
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
      m4.compose(new THREE.Vector3(p.x, y + 0.008, p.y), q, new THREE.Vector3().setScalar(onMedal(s) ? 0 : 1));
      chevrons.setMatrixAt(k, m4);
    }
    chevrons.name = 'decor-trail-chevrons';
    group.add(chevrons);
  }

  // 4. Galaxy: a wide spiral floating just under the ceiling at the start of the corridor.
  {
    const g = layout.galaxy;
    const rand = mulberry32(42);
    const stars = [];
    const n = 6000;
    const warm = new THREE.Color(1, 0.8, 0.52), blue = new THREE.Color(0.42, 0.62, 1);
    const color = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const u = Math.pow(rand(), 0.8);
      const r = u * g.radius;
      const spread = (rand() + rand() + rand() - 1.5) * 0.75;
      const theta = rand() < 0.35 ? rand() * Math.PI * 2 : (k % 2) * Math.PI + Math.log(u + 0.12) * 2.6 + spread;
      const core = 1 - u;
      color.copy(blue).lerp(warm, core).multiplyScalar(1.25 - core * 0.6);
      stars.push({ position: [Math.cos(theta) * r, (rand() - 0.5) * (0.01 + core * 0.05), Math.sin(theta) * r], color: [color.r, color.g, color.b], size: 0.009 + rand() * 0.014, phase: -1 });
    }
    const galaxy = new THREE.Points(makeStarGeometry(stars), makeStarMaterial({ twinkle: false }));
    galaxy.frustumCulled = false;
    const holder = new THREE.Group();
    holder.position.set(g.x, g.y, g.z);
    const disc = new THREE.Group();
    disc.rotation.set(0.06, 0, 0.03);
    disc.add(galaxy);
    // Flat glow in the disc plane (a camera-facing one would cut through the ceiling).
    const glow = new THREE.Mesh(
      new THREE.PlaneGeometry(g.radius * 1.1, g.radius * 1.1).rotateX(Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: makeGlowTexture('#ffd9a0'), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })
    );
    disc.add(glow);
    holder.add(disc);
    const label = makeLabelSprite('星系裝置・我們的銀河系也有這樣的旋臂', 0.13, { glow: '#5a3a10' });
    label.position.set(0, -0.13, 0);
    holder.add(label);
    item('galaxy', holder, { mode: 'ceiling', searchRadius: 1.5, minScale: 0.7 });
    animated.push((t) => (galaxy.rotation.y = -t * 0.05));
  }

  // 5. Welcome sign hung near the elevator, and the venue sign over 協作坊's doorway.
  {
    const w = layout.welcome;
    const hello = makeFramedSign(
      [
        { text: content.welcome.title, size: 84, color: '#ffffff', glow: '#5a9cff', weight: 700 },
        { text: content.welcome.lines.join(''), size: 50, color: '#cfe3ff' },
      ],
      1.25,
      { textOptions: { padding: 26 } }
    );
    hello.position.set(w.x, floorY + 2.02, w.z);
    hello.rotation.y = faceRotation(w.face);
    const hw = hello.userData.size.width;
    item('welcome', hello, { mode: 'hang', minBottom: 2.0, minScale: 0.7, cables: [[-hw * 0.4, 0], [hw * 0.4, 0]] });
    hangCables(hello, hello.userData.size.height);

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
    // Earth's medallion already marks the doorway when it lies right next to it.
    ring.visible = layout.scaleWalk.every((w) => Math.hypot(w.x - e.x, w.z - e.z) > MEDAL_R + 0.75);
    group.add(ring);
    animated.push((t) => {
      const s = 1 + 0.08 * Math.sin(t * 2.5);
      ring.scale.set(s, 1, s);
      ring.material.opacity = 0.6 + 0.3 * Math.sin(t * 2.5);
    });
  }

  // 6. True-scale walk (籃球比例): glowing floor medallions at the real scaled distances along
  //    the trail, each with its body hung above it. The Sun is a basketball at true scale;
  //    the planets would be 1–2 mm beads, so the orbs are enlarged and say so.
  {
    const cfg = content.scaleWalk;
    const ratio = C.basketballScale.ratio;
    for (const place of layout.scaleWalk) {
      const b = body[place.id];
      const isSun = place.id === 'sun';
      const radius = (b.diameterKm * 1000) / ratio / 2;
      const tint = isSun ? '#ffb347' : '#6fb6ff';

      const medal = makeMedallion(
        isSun
          ? [
              { text: cfg.sunLine, size: 58, color: '#ffe3b0' },
              { text: '太陽', size: 190, color: '#ffd28a', weight: 700 },
              { text: `直徑 ${formatLength(radius * 2)}`, size: 76, color: '#ffffff', weight: 700 },
              { text: `比例 ${formatRatio(ratio)}`, size: 58, color: '#ffe3b0' },
            ]
          : [
              { text: `距太陽 ${formatKm(sunDistanceKm(b))}`, size: 58, color: '#bfe3ff' },
              { text: b.name, size: 180, color: '#ffffff', weight: 700 },
              { text: `走了 ${formatLength(place.meters)}`, size: 84, color: '#9fe3ff', weight: 700 },
              {
                text: place.id === 'earth' ? `陽光走到這裡要 ${formatDuration(sunDistanceKm(b) / C.lightSpeedKmPerS)}` : `這裡只有 ${formatLength(radius * 2)} 大`,
                size: 54,
                color: '#bfe3ff',
              },
            ],
        place.medalR,
        tint
      );
      const floor = fit.trailFloor?.[Math.round(place.s / 0.3)] ?? floorY;
      medal.group.position.set(place.x, floor + 0.007, place.z);
      medal.group.rotation.y = Math.atan2(-place.dir[0], -place.dir[1]); // reads while walking on
      group.add(medal.group);
      animated.push((t) => (medal.ring.rotation.z = t * 0.12));

      const orb = new THREE.Group();
      orb.position.set(place.x, place.y, place.z);
      orb.rotation.y = Math.atan2(-place.dir[0], -place.dir[1]);
      const r = isSun ? radius : radius * cfg.magnify;
      const sphere = makeBody(b, r, { segments: 48 });
      orb.add(sphere);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(tint), opacity: isSun ? 1 : 0.55, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      const glowSize = isSun ? r * 2.5 : 0.23; // small enough not to be cut off by the ceiling
      glow.scale.setScalar(glowSize);
      orb.add(glow);
      const shell = isSun ? r : 0.085;
      if (!isSun) {
        orb.add(new THREE.Mesh(new THREE.SphereGeometry(shell, 40, 24), MATERIALS.glass));
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(shell + 0.004, 0.003, 8, 64), MATERIALS.metal);
        orb.add(hoop);
        animated.push((t) => (hoop.rotation.y = t * 0.25));
      }
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.024, 16), MATERIALS.metal);
      cap.position.y = shell + 0.008;
      orb.add(cap);
      const tag = makeLabelSprite(isSun ? '太陽（真實比例）' : `${b.name}（放大 ${cfg.magnify} 倍）`, 0.08, { glow: '#1d3f80', color: isSun ? '#ffe3b0' : '#ffffff' });
      tag.position.y = -shell - 0.045;
      orb.add(tag);
      item(`walk-${place.id}`, orb, { mode: 'hang', minBottom: isSun ? 1.95 : 2.0, minScale: 1, searchRadius: 0.4, cables: [[0, 0]] });
      hangCables(orb, shell + 0.02);
      animated.push((t) => {
        sphere.rotation.y = t * (isSun ? 0.1 : 0.3);
        glow.scale.setScalar(glowSize * (1 + 0.06 * Math.sin(t * 1.3 + place.s)));
      });
    }
  }

  let lineupHalf = null;
  // 7. Size lineup inside the venue: Sun + 8 planets on a display table, sizes to one scale.
  {
    const cfg = content.sizeLineup;
    const place = layout.sizeLineup;
    const k = 1000 / cfg.ratio; // km → m
    const g = new THREE.Group();
    g.position.set(place.x, floorY, place.z);
    g.rotation.y = faceRotation(place.face);

    const planets = cfg.bodies.filter((id) => id !== 'sun').map((id) => body[id]);
    const gap = 0.105;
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
          { text: p.name, size: 100, color: '#ffffff', weight: 700 },
          { text: formatLength(p.diameterKm * k), size: 72, color: '#9fe3ff' },
        ],
        Math.max(0.1, Math.min(0.15, w + gap * 0.85)),
        { width: 320, padding: 10, lineGap: 0.15, bg: 'rgba(8,14,38,0.92)', radius: 24 }
      );
      decal.position.set(x + w / 2, T + 0.001, D / 2 - 0.07);
      g.add(decal);
      x += w + gap;
    });

    const sunDecal = makeDecal(
      [
        { text: '太陽', size: 100, color: '#ffd28a', weight: 700 },
        { text: formatLength(body.sun.diameterKm * k), size: 80, color: '#ffd28a' },
      ],
      0.4,
      { width: 360, padding: 8, lineGap: 0.15 }
    );
    sunDecal.position.set(x0 - xOff, 0.006, sunR + 0.22);
    g.add(sunDecal);

    // Two boards behind the table: this model's title, and how far the basketball-scale walk
    // would go on beyond Earth. They hang above the Sun so nothing is covered.
    const ratio = C.basketballScale.ratio;
    const beyond = content.scaleWalk.beyond.map((id) => {
      const km = body[id].distanceLy ? body[id].distanceLy * C.lightYearKm : sunDistanceKm(body[id]);
      return `${body[id].name} ${formatLength((km * 1000) / ratio)}`;
    });
    const boardW = tableL + 2 * sunR;
    const midX = (x0 - 2 * sunR - 0.1 + x0 + tableL) / 2;
    const header = makeFramedSign(
      [
        { text: cfg.title, size: 70, color: '#ffffff', weight: 700 },
        { text: `比例 ${formatRatio(cfg.ratio)}（1 mm＝${formatKm(cfg.ratio / 1e6)}）・${cfg.subtitle}`, size: 40, color: '#bfe3ff' },
      ],
      boardW,
      { textOptions: { padding: 22, width: 1280 } }
    );
    const far = makeFramedSign(
      [
        { text: `${content.scaleWalk.beyondTitle}（${formatRatio(ratio)}）`, size: 56, color: '#ffd28a', weight: 700 },
        { text: beyond.slice(0, 3).join('　'), size: 50, color: '#e6eeff' },
        { text: beyond.slice(3).join('　'), size: 50, color: '#e6eeff' },
      ],
      boardW,
      { textOptions: { padding: 22, width: 1280 } }
    );
    header.position.set(midX, 1.42, -D / 2 - 0.05);
    far.position.set(midX, 1.42 + header.userData.size.height + 0.04, -D / 2 - 0.05);
    g.add(header, far);
    const postH = far.position.y + far.userData.size.height * 0.5;
    for (const sx of [-0.4, 0.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, postH, 12), MATERIALS.metal);
      post.position.set(midX + sx * boardW, postH / 2, header.position.z - 0.03);
      g.add(post);
    }
    const pool = makeLightPool(Math.max(0.9, (tableL + 2 * sunR) * 0.65));
    pool.position.x = header.position.x;
    g.add(pool);
    item('size-lineup', g, { mode: 'floor', searchRadius: 0.8 });
    lineupHalf = [boardW / 2 + 0.15, D / 2 + 0.2];
  }

  // Cables for hanging items, up to the measured ceiling above each attachment point.
  function hangCables(obj, topOffset = 0) {
    const f = fit.items?.[obj.userData.fit.id];
    if (!f?.ceilY) return;
    obj.updateMatrixWorld(true);
    const pts = obj.userData.fit.cables.map(([cx, cz]) => new THREE.Vector3(cx, topOffset, cz).applyMatrix4(obj.matrixWorld));
    group.add(makeCables(pts, f.ceilY));
  }

  const table = group.getObjectByName('decor-size-lineup');
  return {
    group,
    fitItems,
    // True where the display table stands (walking and teleporting go around it).
    blocks(x, z) {
      const dx = x - table.position.x, dz = z - table.position.z;
      const c = Math.cos(table.rotation.y), s = Math.sin(table.rotation.y);
      return Math.abs(dx * c - dz * s) < lineupHalf[0] && Math.abs(dx * s + dz * c) < lineupHalf[1];
    },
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
