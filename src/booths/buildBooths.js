import * as THREE from 'three';
import { makeBodyModel } from './bodyModels.js';
import { MATERIALS, makeDecal, makeLightPool, makeBody, faceRotation } from '../scene/decor/fixtures.js';
import { makeLabelSprite, makeTextTexture } from '../ui/canvasText.js';
import { makePanel } from '../ui/panel3d.js';
import { tween, popIn } from '../ui/tween.js';
import { sizeKm } from '../data/bodyMath.js';

// The 22 exhibition booths in the venue (Stage 2). Each booth: a stand, a nameplate,
// the body's model floating above it (slow spin + bob), a "⚠ 大小未依比例" tag and a
// 〔與地球比大小〕 button. Clicking the model or nameplate opens the intro card
// (onOpen). Placement: src/config/booth-layout.json; tuning: scene.json → booths.
export function buildBooths({ boothLayout, bodies, cfg, interaction, onOpen, onCompare, canStand, fit = {} }) {
  const group = new THREE.Group();
  group.name = 'booths';
  const byId = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
  const C = bodies.constants;
  const earth = byId.earth;
  const floorY = boothLayout.floorY;
  const booths = new Map();
  const updates = [];
  const fixed = []; // furniture that never moves (see instance())
  const sun = boothLayout.booths.find((b) => b.id === 'sun');

  for (const place of boothLayout.booths) {
    const body = byId[place.id];
    const g = new THREE.Group();
    g.name = `decor-booth-${body.id}`;
    g.position.set(place.x, floorY, place.z);
    g.rotation.y = faceRotation(place.face);
    g.userData.fit = { id: `booth-${body.id}`, mode: 'floor', keepFromTrail: 0, searchRadius: 0.4 };
    const off = fit.items?.[`booth-${body.id}`]?.offset;
    if (off) g.position.add(new THREE.Vector3(...off));

    // Stand: a low hexagonal plinth with an LED ring and a glass top.
    const H = cfg.standHeight;
    // The hexagon is turned 30° so a flat face (not a corner) points at the visitor.
    const stand = new THREE.Mesh(GEO.stand(H), MATERIALS.stand);
    stand.position.y = H / 2;
    stand.rotation.y = Math.PI / 6;
    const top = new THREE.Mesh(GEO.top, MATERIALS.stand);
    top.position.y = H + 0.01;
    top.rotation.y = Math.PI / 6;
    const foot = new THREE.Mesh(GEO.foot, MATERIALS.metal);
    foot.position.y = 0.01;
    foot.rotation.y = Math.PI / 6;
    const led = new THREE.Mesh(GEO.led, LED);
    led.rotation.x = Math.PI / 2;
    led.position.y = H + 0.021;
    const ledFoot = new THREE.Mesh(GEO.led, LED);
    ledFoot.rotation.x = Math.PI / 2;
    ledFoot.scale.setScalar(1.16);
    ledFoot.position.y = 0.024;
    g.add(stand, top, foot, led, ledFoot);
    fixed.push(stand, top, foot, led, ledFoot);
    // "Projector" light under the model: a soft beam and a slowly turning dashed ring.
    const beam = new THREE.Mesh(GEO.beam(cfg.modelHeight - H), BEAM_MATERIAL);
    beam.position.y = H + 0.03 + (cfg.modelHeight - H) / 2;
    beam.userData.noFit = true;
    const dial = new THREE.Mesh(GEO.dial, DIAL_MATERIAL);
    dial.position.y = H + 0.026;
    g.add(beam, dial);
    fixed.push(beam);
    const pool = makeLightPool(0.55, body.color && body.form !== 'sphere' ? body.color : '#6f9dff');
    g.add(pool);

    // Floating model.
    const holder = new THREE.Group();
    holder.position.y = cfg.modelHeight;
    const model = makeBodyModel(body, cfg.modelRadius);
    holder.add(model.object);
    g.add(holder);
    if (body.form === 'comet' && sun) {
      // Tail points away from the Sun's booth (in the booth's local frame).
      const toSun = new THREE.Vector3(sun.x - place.x, 0, sun.z - place.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), -g.rotation.y);
      model.setSunDirection(toSun.lengthSq() > 0 ? toSun : new THREE.Vector3(1, 0, 0));
    }
    const phase = place.x * 1.7 + place.z;
    updates.push((t) => {
      dial.rotation.y = t * 0.25 + phase;
      holder.position.y = cfg.modelHeight + Math.sin(t * 0.9 + phase) * 0.03;
      model.update(t);
    });
    // Click target: an invisible sphere around the model (easier to hit than particles).
    const hit = new THREE.Mesh(new THREE.SphereGeometry(cfg.modelRadius * 1.35, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    holder.add(hit);
    let cancelHover = null;
    const onHover = (on) => {
      cancelHover?.();
      const from = model.object.scale.x, to = on ? 1.12 : 1;
      cancelHover = tween(0.22, (e) => model.object.scale.setScalar(from + (to - from) * e));
    };
    hit.userData.onHover = onHover;
    hit.userData.reach = cfg.reach;
    interaction.add(hit, () => onOpen(body.id));

    // Reading desk on the front: nameplate and compare button, tilted up toward the eyes.
    const desk = new THREE.Group();
    desk.position.set(0, H - 0.1, 0.33);
    desk.rotation.x = -0.75;
    const deskBack = new THREE.Mesh(GEO.desk, MATERIALS.stand);
    deskBack.position.z = -0.016;
    const plate = makePlate(body);
    plate.position.set(0, 0.062, 0.002);
    plate.userData.onHover = onHover;
    plate.userData.reach = cfg.reach;
    fixed.push(deskBack);
    desk.add(deskBack, plate);
    g.add(desk);
    interaction.add(plate, () => onOpen(body.id));

    // "Not to scale" tag under the model.
    const warn = makeLabelSprite('⚠ 大小未依比例', 0.06, { color: '#ffd28a', glow: null, bg: 'rgba(8,12,30,0.88)' });
    warn.position.set(0, H + 0.075, 0.28);
    g.add(warn);

    // 〔與地球比大小〕 button beside the nameplate.
    const btn = makePanel({ width: 0.44, padding: 6, blocks: [], buttons: [{ id: 'compare', label: '與地球比大小', size: 52 }] });
    btn.group.position.set(0, -0.098, 0.004);
    desk.add(btn.group);
    // Shown instead while comparing, so the button always says what it will do.
    const btnBack = makePanel({ width: 0.44, padding: 6, blocks: [], accent: '#ffd28a', buttons: [{ id: 'compare', label: '恢復展示模型', size: 52 }] });
    btnBack.group.position.copy(btn.group.position);
    btnBack.group.visible = false;
    desk.add(btnBack.group);
    const compare = makeCompare(body, earth, cfg, C);
    compare.group.visible = false;
    compare.group.position.y = cfg.modelHeight;
    g.add(compare.group);
    let cancelPop = null;
    const setCompare = (on) => {
      if (on === compare.group.visible) return;
      btn.group.visible = !on;
      btnBack.group.visible = on;
      compare.group.visible = on;
      holder.visible = !on;
      warn.visible = !on; // the comparison is to scale
      cancelPop?.();
      compare.group.scale.setScalar(1);
      holder.scale.setScalar(1);
      cancelPop = popIn(on ? compare.group : holder, { from: 0.3 });
      onCompare?.(body.id, on);
    };
    for (const p of [btn, btnBack]) (p.buttons.compare.userData.reach = cfg.reach), interaction.add(p.buttons.compare, () => setCompare(!compare.group.visible));

    group.add(g);
    booths.set(body.id, { body, place, group: g, holder, compare, setCompare, standTop: H });
  }

  // Row theme labels on the floor, in the aisle in front of each row.
  for (const r of boothLayout.rowLabels) {
    const holder = new THREE.Group();
    holder.position.set(r.x, floorY + 0.006, r.z);
    holder.rotation.y = faceRotation(r.face);
    const decal = makeDecal([{ text: `第 ${r.row} 排｜${r.theme}`, size: 64, color: '#ffffff', weight: 700, glow: '#5b9dff' }], 2.2, { bg: 'rgba(10,24,70,0.8)', radius: 26, padding: 18, border: 'rgba(127,212,255,0.8)' });
    holder.add(decal);
    group.add(holder);
  }

  return {
    group,
    booths,
    fitItems: [...booths.values()].map((b) => b.group),
    update(t) {
      for (const f of updates) f(t);
      LED.color.setRGB(0.12, 0.34, 1).multiplyScalar(0.9 + 0.2 * Math.sin(t * 1.4));
      BEAM_MATERIAL.opacity = 0.2 + 0.04 * Math.sin(t * 1.1);
    },
    // Draws the identical furniture of all booths in one call per part (Quest performance).
    instance() {
      group.updateMatrixWorld(true);
      const toGroup = group.matrixWorld.clone().invert();
      for (const list of Map.groupBy(fixed, (m) => `${m.geometry.uuid}|${m.material.uuid}`).values()) {
        const im = new THREE.InstancedMesh(list[0].geometry, list[0].material, list.length);
        list.forEach((m, k) => (im.setMatrixAt(k, m.matrixWorld.clone().premultiply(toGroup)), m.removeFromParent()));
        im.computeBoundingSphere();
        im.raycast = () => {};
        group.add(im);
      }
    },
    // Booths far away (behind the corridor walls) are not drawn.
    cull(x, z) {
      for (const b of booths.values()) b.group.visible = Math.hypot(b.group.position.x - x, b.group.position.z - z) < cfg.drawDistance;
    },
    // True where a stand is in the way (walking and teleporting go around it).
    blocks(x, z) {
      for (const b of booths.values()) if (Math.hypot(b.group.position.x - x, b.group.position.z - z) < cfg.collisionRadius) return true;
      return false;
    },
    // Where a visitor stands to look at a booth (world), and the point to look at.
    // Steps a little sideways when something (the lectern) stands right in front of the booth.
    viewpoint(id, dist = cfg.viewDistance) {
      const b = booths.get(id);
      const p = b.group.position;
      const spot = (turn) => ({ x: p.x + Math.cos(b.place.face + turn) * dist, z: p.z + Math.sin(b.place.face + turn) * dist });
      const s = [0, 0.1, -0.1, 0.2, -0.2, 0.3, -0.3, 0.4, -0.4, 0.5, -0.5].map(spot).find((q) => canStand(q.x, q.z)) ?? spot(0);
      return { ...s, look: new THREE.Vector3(p.x, floorY + cfg.lookHeight, p.z) };
    },
  };
}

// Shared geometry / materials for the 22 stands.
const once = (fn) => {
  let g;
  return (...a) => (g ||= fn(...a));
};
const GEO = {
  stand: once((h) => new THREE.CylinderGeometry(0.25, 0.29, h, 6)),
  top: new THREE.CylinderGeometry(0.27, 0.27, 0.02, 6),
  foot: new THREE.CylinderGeometry(0.32, 0.32, 0.02, 6),
  led: new THREE.TorusGeometry(0.272, 0.006, 6, 6),
  desk: new THREE.BoxGeometry(0.48, 0.32, 0.025),
  dial: new THREE.RingGeometry(0.17, 0.2, 48, 1).rotateX(-Math.PI / 2),
  beam: once((h) => new THREE.CylinderGeometry(0.2, 0.12, h, 32, 1, true)),
};
const LED = new THREE.MeshBasicMaterial({ color: 0x5b9dff, toneMapped: false });
const painted = (w, h, draw) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'));
  return new THREE.CanvasTexture(c);
};
const additive = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };
const BEAM_MATERIAL = new THREE.MeshBasicMaterial({
  ...additive, color: 0x6fa8ff, opacity: 0.3, side: THREE.DoubleSide,
  alphaMap: painted(4, 128, (g) => {
    const l = g.createLinearGradient(0, 0, 0, 128);
    l.addColorStop(0, '#000');
    l.addColorStop(1, '#fff');
    g.fillStyle = l;
    g.fillRect(0, 0, 4, 128);
  }),
});
// RingGeometry UVs are planar, so the dashes are painted as a dial.
const DIAL_MATERIAL = new THREE.MeshBasicMaterial({
  ...additive, color: 0x7fd4ff, opacity: 0.85,
  alphaMap: painted(256, 256, (g) => {
    g.fillStyle = '#000';
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#fff';
    g.lineWidth = 60;
    for (let k = 0; k < 12; k++) {
      g.beginPath();
      g.arc(128, 128, 118, (k / 12) * Math.PI * 2, ((k + 0.6) / 12) * Math.PI * 2);
      g.stroke();
    }
  }),
});

function makePlate(body) {
  const { texture, aspect } = makeTextTexture(
    [
      { text: body.name, size: 112, color: '#ffffff', weight: 700 },
      { text: body.type, size: 66, color: '#9fd8ff' },
    ],
    { width: 720, padding: 16, lineGap: 0.18, bg: 'rgba(7,12,32,1)', border: 'rgba(127,212,255,0.9)', radius: 22 }
  );
  const w = 0.44;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / aspect), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  m.name = `plate-${body.id}`;
  return m;
}

// Side-by-side true-scale comparison with Earth. The larger of the two gets the booth's
// model radius; if the smaller would be under ~1 mm, a label explains instead.
function makeCompare(body, earth, cfg, C) {
  const group = new THREE.Group();
  const R = cfg.modelRadius;
  const bSize = sizeKm(body, C);
  const eSize = earth.diameterKm;
  const lines = [];
  if (bSize == null) return { group };
  const ratio = bSize / eSize;
  const big = Math.max(ratio, 1);
  const rBody = (R * ratio) / big;
  const rEarth = R / big;
  const sphereLike = body.form === 'sphere' || body.form === 'star';
  const gap = 0.05;
  const xBody = -(rEarth + gap / 2);
  const xEarth = rBody + gap / 2;
  if (sphereLike && rBody >= 0.0008) {
    const m = makeBodyModel(body, rBody);
    m.object.position.x = xBody;
    group.add(m.object);
  }
  if (rEarth >= 0.0008) {
    const e = makeBody(earth, rEarth, { segments: 32 });
    e.position.x = sphereLike ? xEarth : 0;
    group.add(e);
  }
  const fmt = (v) => (v >= 100 ? Math.round(v).toLocaleString('en-US') : v >= 10 ? v.toFixed(0) : v.toFixed(1));
  if (ratio >= 1) lines.push(`${body.name}${body.form === 'sphere' || body.form === 'star' ? '的直徑' : '的大小'}約是地球的 ${fmt(ratio)} 倍`);
  else lines.push(`地球直徑約是${body.name}的 ${fmt(1 / ratio)} 倍`);
  if (rEarth < 0.0008) lines.push('照這個比例，地球小到看不見');
  else if (rBody < 0.0008 || !sphereLike) lines.push(sphereLike ? `照這個比例，${body.name}小到看不見` : `圖中只有地球；${body.name}照比例畫不進來`);
  lines.forEach((t, k) => {
    const label = makeLabelSprite(t, 0.08, { glow: null, bg: 'rgba(8,12,30,0.85)' });
    label.position.set(0, R + 0.08 + (lines.length - 1 - k) * 0.09, 0.05);
    group.add(label);
  });
  // Name tag, so a tiny Earth beside a giant is easy to spot.
  if (rEarth >= 0.0008) {
    const t = makeLabelSprite('地球', 0.065, { color: '#9fd8ff', glow: null, bg: 'rgba(8,12,30,0.85)' });
    t.position.set((sphereLike ? xEarth : 0) + 0.02, -Math.max(rEarth, 0.02) - 0.045, 0.06);
    group.add(t);
  }
  return { group };
}
