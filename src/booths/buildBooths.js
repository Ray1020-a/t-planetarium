import * as THREE from 'three';
import { makeBodyModel } from './bodyModels.js';
import { MATERIALS, makeDecal, makeLightPool, makeBody, faceRotation } from '../scene/decor/fixtures.js';
import { makeLabelSprite, makeTextTexture } from '../ui/canvasText.js';
import { makePanel } from '../ui/panel3d.js';
import { sizeKm } from '../data/bodyMath.js';

// The 22 exhibition booths in the venue (Stage 2). Each booth: a stand, a nameplate,
// the body's model floating above it (slow spin + bob), a "⚠ 大小未依比例" tag and a
// 〔與地球比大小〕 button. Clicking the model or nameplate opens the intro card
// (onOpen). Placement: src/config/booth-layout.json; tuning: scene.json → booths.
export function buildBooths({ boothLayout, bodies, cfg, interaction, onOpen, onCompare, fit = {} }) {
  const group = new THREE.Group();
  group.name = 'booths';
  const byId = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
  const C = bodies.constants;
  const earth = byId.earth;
  const floorY = boothLayout.floorY;
  const booths = new Map();
  const updates = [];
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
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, H, 6), MATERIALS.darkMetal);
    stand.position.y = H / 2;
    g.add(stand);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.02, 6), MATERIALS.metal);
    top.position.y = H + 0.01;
    g.add(top);
    const led = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.005, 6, 6), MATERIALS.led);
    led.rotation.x = Math.PI / 2;
    led.rotation.z = Math.PI / 6;
    led.position.y = H + 0.022;
    g.add(led);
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
      holder.position.y = cfg.modelHeight + Math.sin(t * 0.9 + phase) * 0.03;
      model.update(t);
    });
    // Click target: an invisible sphere around the model (easier to hit than particles).
    const hit = new THREE.Mesh(new THREE.SphereGeometry(cfg.modelRadius * 1.35, 12, 8), new THREE.MeshBasicMaterial({ visible: false }));
    holder.add(hit);
    interaction.add(hit, () => onOpen(body.id));

    // Nameplate on the stand's front face.
    const plate = makePlate(body);
    plate.position.set(0, H * 0.62, 0.25);
    plate.rotation.x = -0.12;
    g.add(plate);
    interaction.add(plate, () => onOpen(body.id));

    // "Not to scale" tag under the model.
    const warn = makeLabelSprite('⚠ 大小未依比例', 0.045, { color: '#ffd28a', glow: '#ff9a3d' });
    warn.position.set(0, cfg.modelHeight - cfg.modelRadius - 0.09, 0.05);
    g.add(warn);

    // 〔與地球比大小〕 button beside the nameplate.
    const btn = makePanel({ width: 0.24, padding: 10, blocks: [], buttons: [{ id: 'compare', label: '與地球比大小', size: 30 }] });
    btn.group.position.set(0, H + 0.075, 0.22);
    btn.group.rotation.x = -0.5;
    g.add(btn.group);
    const compare = makeCompare(body, earth, cfg, C);
    compare.group.visible = false;
    compare.group.position.y = cfg.modelHeight;
    g.add(compare.group);
    interaction.add(btn.buttons.compare, () => {
      const on = !compare.group.visible;
      compare.group.visible = on;
      holder.visible = !on;
      onCompare?.(body.id, on);
    });

    group.add(g);
    booths.set(body.id, { body, place, group: g, holder, compare, standTop: H });
  }

  // Row theme labels on the floor, in the aisle in front of each row.
  for (const r of boothLayout.rowLabels) {
    const holder = new THREE.Group();
    holder.position.set(r.x, floorY + 0.006, r.z);
    holder.rotation.y = faceRotation(r.face);
    const decal = makeDecal([{ text: `第 ${r.row} 排｜${r.theme}`, size: 64, color: '#ffffff', weight: 700, glow: '#5b9dff' }], 1.5, { bg: 'rgba(10,24,70,0.7)', radius: 26, padding: 18 });
    holder.add(decal);
    group.add(holder);
  }

  return {
    group,
    booths,
    fitItems: [...booths.values()].map((b) => b.group),
    update(t) {
      for (const f of updates) f(t);
    },
    // Where a visitor stands to look at a booth (world), and the point to look at.
    viewpoint(id, dist = 1.2) {
      const b = booths.get(id);
      const p = b.group.position;
      const f = b.place.face;
      return { x: p.x + Math.cos(f) * dist, z: p.z + Math.sin(f) * dist, look: new THREE.Vector3(p.x, floorY + cfg.modelHeight, p.z) };
    },
  };
}

function makePlate(body) {
  const { texture, aspect } = makeTextTexture(
    [
      { text: body.name, size: 84, color: '#ffffff', weight: 700, glow: '#5b9dff' },
      { text: body.type, size: 44, color: '#9fd8ff' },
    ],
    { width: 720, padding: 26, bg: 'rgba(7,12,32,1)', border: 'rgba(127,212,255,0.9)', radius: 22 }
  );
  const w = 0.36;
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
  const label = makeLabelSprite(lines.join('　'), 0.05, { glow: '#5b9dff' });
  label.position.y = R + 0.1;
  group.add(label);
  return { group };
}
