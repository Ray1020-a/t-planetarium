import * as THREE from 'three';
import { makeBodyModel } from '../booths/bodyModels.js';
import { makeLabelSprite } from '../ui/canvasText.js';
import { formatKm, formatDuration, formatLy } from '../ui/format.js';
import { measureKm, onRoute } from '../data/bodyMath.js';

// Voyage (Stage 4): a 3-second countdown, then a straight flight to the target in the
// space scene. Comfort rules: the view never rotates during motion (straight line only),
// a vignette narrows the view while moving, the visitor stands on a fixed cockpit
// platform, and comfort mode replaces the flight with a fade.
// Beyond the solar system the trip is split into segments (solar system → Oort cloud →
// nearby stars → Milky Way → Andromeda) with a scale change shown between them.
export function createVoyageMode({ space, camera, rig, bodies, cfg, comfort, onCountdownStart }) {
  const C = bodies.constants;
  const byId = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
  const booths = bodies.bodies.filter((b) => b.booth !== false);

  // Cockpit: platform, rail and a console HUD; it rides along with the rig.
  const cockpit = new THREE.Group();
  cockpit.name = 'cockpit';
  const deck = new THREE.Mesh(
    new THREE.CircleGeometry(1.3, 48).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: 0x24304f, metalness: 0.3, roughness: 0.5, transparent: true, opacity: 0.85 })
  );
  cockpit.add(deck);
  const rail = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.025, 8, 64, Math.PI * 1.4), new THREE.MeshStandardMaterial({ color: 0x9fb0d8, metalness: 0.4, roughness: 0.3 }));
  rail.rotation.x = Math.PI / 2;
  rail.rotation.z = -Math.PI * 1.2;
  rail.position.y = 1.0;
  cockpit.add(rail);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.012, 6, 96), new THREE.MeshBasicMaterial({ color: 0x5b9dff, toneMapped: false }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.01;
  cockpit.add(rim);
  const hud = makeHud();
  hud.mesh.position.set(0, 1.25, -0.95);
  hud.mesh.rotation.x = -0.3;
  cockpit.add(hud.mesh);
  cockpit.visible = false;
  rig.add(cockpit);

  // Warp streaks around the flight path (positions relative to the rig).
  const N = 700;
  const streakPos = new Float32Array(N * 6);
  const streakData = [];
  for (let k = 0; k < N; k++) {
    const a = Math.random() * Math.PI * 2;
    const r = 2.5 + Math.random() * 30;
    streakData.push({ x: Math.cos(a) * r, y: Math.sin(a) * r * 0.6 + 1.6, worldZ: 0 });
  }
  const streakGeo = new THREE.BufferGeometry();
  streakGeo.setAttribute('position', new THREE.BufferAttribute(streakPos, 3));
  const streaks = new THREE.LineSegments(streakGeo, new THREE.LineBasicMaterial({ color: 0xbfe0ff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  streaks.frustumCulled = false;
  streaks.visible = false;
  space.scene.add(streaks);

  let flight = null;

  // Segment plan from startKm to the target (km), with checkpoints beyond the solar system.
  function planSegments(targetKm) {
    const pts = [cfg.startKm];
    if (targetKm > cfg.interstellarAboveKm) for (const s of C.voyageSegments) if (s.km < targetKm * 0.98 && s.km > pts[pts.length - 1]) pts.push(s.km);
    pts.push(targetKm);
    const single = pts.length === 2;
    return pts.slice(1).map((km, k) => ({
      fromKm: pts[k],
      toKm: km,
      seconds: single ? cfg.flightSeconds : cfg.segmentSeconds,
      name: C.voyageSegments.find((s) => s.km === km)?.name,
      // Scale conversion for this segment, from its actual speed.
      scaleText: `換檔：每 1 秒約飛 ${perSecond((km - pts[k]) / (single ? cfg.flightSeconds : cfg.segmentSeconds))}`,
    }));
  }
  const perSecond = (kmPerS) => (kmPerS >= C.lightYearKm * 0.1 ? formatLy(kmPerS / C.lightYearKm) : formatKm(kmPerS));
  // Distance along the path (m) for a distance in km: log-linear within each segment.
  const zOfKm = (segs, km) => {
    for (let k = 0; k < segs.length; k++) {
      const s = segs[k];
      if (km <= s.toKm) return (k + Math.log(km / s.fromKm) / Math.log(s.toKm / s.fromKm)) * cfg.segmentLength;
    }
    return segs.length * cfg.segmentLength;
  };

  // Builds the path content and returns the world point where the target sits.
  function setupPath(targetId, segs, reverse) {
    const target = byId[targetId];
    const tKm = measureKm(target, C);
    const content = new THREE.Group();
    content.name = 'voyage-path';
    space.scene.add(content);
    const total = segs.length * cfg.segmentLength;
    let n = 0;
    hud.note(targetId === 'moon' ? '' : '示意航線：假設行星剛好排在同一方向');
    const movers = [];
    // Bodies passed on the way (closer than the target), small, off to the sides. Stars and
    // galaxies in other directions are not passed: a ring marks their distance instead.
    for (const b of booths) {
      const km = measureKm(b, C);
      const how = onRoute(b, target, C);
      if (!how || km <= cfg.startKm) continue;
      const z = -zOfKm(segs, km);
      if (how === 'mark') {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(6, 0.03, 6, 96), new THREE.MeshBasicMaterial({ color: 0xffc46b, transparent: true, opacity: 0.7, toneMapped: false }));
        ring.position.set(0, 1.6, z);
        const far = b.distanceLy != null ? formatLy(b.distanceLy) : formatKm(km);
        const l1 = makeLabelSprite(`${b.name}的距離：${far}`, 0.75, { glow: '#7a3d00', color: '#ffe3a3' });
        l1.position.set(0, 9.1, z);
        const l2 = makeLabelSprite('（它在別的方向）', 0.55, { glow: '#7a3d00', color: '#ffe3a3' });
        l2.position.set(0, 8.3, z);
        content.add(ring, l1, l2);
        continue;
      }
      const sideX = (n % 2 ? 1 : -1) * (5 + (n % 3) * 2.5);
      const m = makeBodyModel(b, 0.8, { lit: true });
      movers.push(m);
      m.object.position.set(sideX, 1.6 + ((n % 4) - 1.5) * 0.8, z);
      content.add(m.object);
      const l = makeLabelSprite(b.name, 0.75, { glow: '#1d3f80' });
      l.position.set(sideX, m.object.position.y + 1.55, z);
      content.add(l);
      n++;
    }
    // Earth at the start, so the return flight has something to fly home to.
    const earth = makeBodyModel(byId.earth, 1.2, { lit: true });
    earth.object.position.set(-3, 1.6, 8);
    content.add(earth.object);
    const el = makeLabelSprite('地球', 0.7, { glow: '#1d3f80' });
    el.position.set(-3, 3.3, 8);
    content.add(el);
    return { content, movers, total, voyagerZ: targetKm(tKm) };
    function targetKm(tk) {
      const v = byId.voyager1 && measureKm(byId.voyager1, C);
      return v && v < tk && targetId !== 'voyager1' ? -zOfKm(segs, v) : null;
    }
  }

  // Flies the rig from z0 to z1 (path coordinates), segment by segment.
  // Resolves when the flight is over. Never rotates the rig while moving.
  function fly({ targetId, reverse = false, onArrive }) {
    const target = byId[targetId];
    const tKm = measureKm(target, C);
    const segs = planSegments(tKm);
    const path = setupPath(targetId, segs, reverse);
    const order = reverse ? [...segs.keys()].reverse() : [...segs.keys()];
    return new Promise((resolve) => {
      flight = { target, segs, path, order, step: 0, t: 0, pause: 0, reverse, resolve, onArrive, passedVoyager: false, lastZ: reverse ? -path.total : 0, len: 0.3 };
      rig.rotation.y = reverse ? Math.PI : 0;
      rig.position.set(0, 0, reverse ? -path.total : 0);
      for (const st of streakData) st.worldZ = rig.position.z + (reverse ? 1 : -1) * (Math.random() * 160 - 10);
      cockpit.visible = true;
      streaks.visible = true;
      comfort.vignette(0.85, 0.6);
    });
  }

  function finish() {
    const f = flight;
    flight = null;
    streaks.visible = false;
    cockpit.visible = false;
    comfort.vignette(0, 0.5);
    f.resolve({ content: f.path.content, endZ: f.reverse ? 0 : -f.path.total });
  }

  function update(dt, t) {
    if (!flight) return;
    const f = flight;
    const segIdx = f.order[f.step];
    const seg = f.segs[segIdx];
    let p;
    if (f.pause > 0) {
      f.pause -= dt;
      p = 1;
      if (f.pause <= 0) {
        f.step++;
        f.t = 0;
        if (f.step >= f.order.length) return finish();
      }
    } else {
      f.t += dt;
      p = Math.min(1, f.t / seg.seconds);
      if (p >= 1) {
        if (f.step + 1 < f.order.length) {
          f.pause = cfg.segmentPause;
          const next = f.segs[f.order[f.step + 1]];
          hud.flash(f.reverse ? `返航｜${next.scaleText}` : `抵達${seg.name || ''}｜${next.scaleText}`);
        } else {
          setHud(f, segIdx, 1);
          return finish();
        }
      }
    }
    const e = p * p * (3 - 2 * p); // ease-in-out
    const base = segIdx * cfg.segmentLength;
    const z = f.reverse ? -(base + (1 - e) * cfg.segmentLength) : -(base + e * cfg.segmentLength);
    const speed = Math.abs(z - f.lastZ) / Math.max(dt, 1e-3);
    f.lastZ = z;
    rig.position.z = z;
    setHud(f, segIdx, f.reverse ? 1 - e : e);
    if (!f.passedVoyager && f.path.voyagerZ != null && (f.reverse ? z > f.path.voyagerZ : z < f.path.voyagerZ)) {
      f.passedVoyager = true;
      hud.flash('航海家 1 號的距離｜人造物目前最遠只到這裡');
    }
    for (const m of f.path.movers) m.update(t);
    // Streaks: fixed in space (so they stream past), stretched by speed, and recycled
    // to the space ahead once they fall behind the visitor.
    // Length and brightness follow the speed smoothly, so starts and stops don't pop.
    f.len += (Math.min(14, 0.3 + speed * 0.12) - f.len) * Math.min(1, dt * 5);
    const len = f.len;
    streaks.material.opacity = Math.min(0.85, 0.12 + len * 0.12);
    const ahead = f.reverse ? 1 : -1;
    for (let k = 0; k < N; k++) {
      const st = streakData[k];
      const rel = (st.worldZ - z) * ahead; // >0 ahead of the visitor
      if (rel < -12) st.worldZ = z + ahead * (140 + Math.random() * 20);
      const o = k * 6;
      streakPos[o] = st.x;
      streakPos[o + 1] = st.y;
      streakPos[o + 2] = st.worldZ;
      streakPos[o + 3] = st.x;
      streakPos[o + 4] = st.y;
      streakPos[o + 5] = st.worldZ - ahead * len;
    }
    streakGeo.attributes.position.needsUpdate = true;
    hud.update(dt);
  }

  function setHud(f, segIdx, e) {
    const seg = f.segs[segIdx];
    const km = seg.fromKm * Math.pow(seg.toKm / seg.fromKm, e);
    const shownKm = km;
    const c = (seg.toKm - seg.fromKm) / seg.seconds / C.lightSpeedKmPerS;
    const dist = shownKm >= C.lightYearKm * 0.1 ? formatLy(shownKm / C.lightYearKm) : formatKm(shownKm);
    hud.progress(((f.reverse ? f.segs.length - 1 - segIdx : segIdx) + (f.reverse ? 1 - e : e)) / f.segs.length);
    hud.set([
      `${f.reverse ? '返航中' : '目標'}：${f.target.name}`,
      `${f.reverse ? '距離地球' : '已飛行'}：${dist}`,
      `光要走：${formatDuration(shownKm / C.lightSpeedKmPerS)}`,
      `等效速度：${c >= 1 ? `光速的 ${fmtBig(c)} 倍` : `光速的 ${(c * 100).toFixed(c < 0.1 ? 1 : 0)}%`}`,
    ]);
  }

  return {
    fly,
    // Ends the flight at once (the view is black at this point).
    skip: () => flight && finish(),
    cockpit,
    get active() {
      return !!flight;
    },
    update,
    planSegments,
  };
}

const fmtBig = (v) => (v >= 1e12 ? `${(v / 1e12).toFixed(1)} 兆` : v >= 1e8 ? `${(v / 1e8).toLocaleString('en-US', { maximumFractionDigits: v >= 1e10 ? 0 : 1 })} 億` : v >= 1e4 ? `${Math.round(v / 1e4).toLocaleString('en-US')} 萬` : Math.round(v).toLocaleString('en-US'));

// Console HUD: a canvas redrawn a few times per second; flash() shows a banner line.
function makeHud() {
  const W = 1024, H = 420;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.9, (0.9 * H) / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  let lines = [];
  let banner = '';
  let note = '';
  let bannerLeft = 0;
  let progress = 0;
  let sinceDraw = 1;
  const draw = () => {
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(6,14,40,0.88)';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = '#5b9dff';
    g.lineWidth = 6;
    g.strokeRect(3, 3, W - 6, H - 6);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    lines.forEach((l, k) => {
      g.font = `${k === 0 ? 700 : 500} ${k === 0 ? 60 : 50}px "Planetarium Noto Sans TC", sans-serif`;
      g.fillStyle = k === 0 ? '#ffffff' : '#bfe3ff';
      g.fillText(l, 36, 60 + k * 72);
    });
    g.font = '500 34px "Planetarium Noto Sans TC", sans-serif';
    g.fillStyle = '#ffe3a3';
    if (!banner) g.fillText(note, 36, 338);
    if (!banner) {
      g.fillStyle = 'rgba(91,157,255,0.25)';
      g.fillRect(36, H - 48, W - 72, 14);
      g.fillStyle = '#7fd4ff';
      g.fillRect(36, H - 48, (W - 72) * progress, 14);
    } else {
      g.fillStyle = 'rgba(255,170,60,0.92)';
      g.fillRect(0, H - 84, W, 84);
      g.font = `700 44px "Planetarium Noto Sans TC", sans-serif`;
      g.fillStyle = '#1a0d00';
      g.textAlign = 'center';
      g.fillText(banner, W / 2, H - 42, W - 40);
    }
    tex.needsUpdate = true;
  };
  return {
    mesh,
    set(l) {
      lines = l;
    },
    note(t) {
      note = t;
    },
    progress(p) {
      progress = p;
    },
    flash(text) {
      banner = text;
      bannerLeft = 2.4;
      draw();
    },
    update(dt) {
      if (bannerLeft > 0 && (bannerLeft -= dt) <= 0) banner = '';
      if ((sinceDraw += dt) > 0.15) {
        sinceDraw = 0;
        draw();
      }
    },
  };
}
