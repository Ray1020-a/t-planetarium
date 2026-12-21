import * as THREE from 'three';
import { makePanel, placeInFront } from '../ui/panel3d.js';
import { makeLabelSprite } from '../ui/canvasText.js';
import { makeBody } from '../scene/decor/fixtures.js';
import { createStarBackdrop } from './space.js';
import { describeBody } from '../booths/introCard.js';
import { measureKm, basketballMeters } from '../data/bodyMath.js';
import { formatLength } from '../ui/format.js';

// Measure mode (Stage 3): walls fade to ~10%, the sky turns to stars, and a glowing
// line runs from the classroom ("Earth", the distance origin) to the target.
//  real – the line has the true basketball-scale length; past maxRealLength it stops
//         with "還要再往前 ○"
//  log  – one ruler for all 22 bodies, every step is ×10 ("這是對數尺")
export function createMeasureMode({ scene, camera, boothLayout, bodies, cfg, interaction, schoolFader, onEnd, onVoyage }) {
  const C = bodies.constants;
  const byId = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
  const booths = bodies.bodies.filter((b) => b.booth !== false);
  const group = new THREE.Group();
  group.name = 'measure-mode';
  group.visible = false;
  scene.add(group);
  const backdrop = createStarBackdrop({ radius: 600 });
  backdrop.group.visible = false;
  scene.add(backdrop.group);

  const origin = new THREE.Vector3(boothLayout.earth.x, boothLayout.earth.y, boothLayout.earth.z);
  const dir = new THREE.Vector3(boothLayout.axis.east[0], 0, boothLayout.axis.east[1]).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3().crossVectors(up, dir);

  let state = null; // { id, scale, content: Group, panel }
  let savedBackground = null;

  const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  function beam(length, color = 0x7fd4ff) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 10, 1, true), glowMat(color, 1));
    const halo = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 1, 12, 1, true), glowMat(color, 0.25));
    for (const m of [core, halo]) {
      m.rotation.z = Math.PI / 2;
      g.add(m);
    }
    g.scale.x = length;
    g.position.copy(origin).addScaledVector(dir, length / 2);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    return g;
  }
  function marker(pos, color, r = 0.06) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    m.position.copy(pos);
    return m;
  }
  const at = (d, lift = 0) => origin.clone().addScaledVector(dir, d).addScaledVector(up, lift);

  function buildReal(target) {
    const g = new THREE.Group();
    const d = describeBody(target, bodies);
    const meters = basketballMeters(measureKm(target, C), C);
    const shown = Math.min(meters, cfg.maxRealLength);
    g.add(beam(Math.max(shown, 0.02)));
    g.add(marker(at(shown), 0xffe08a));
    const lines = [
      `${target.name}：${d.distance.replace(/^與(地球|太陽)(平均)?距離 ?/, '')}`,
      d.light,
      `籃球比例下＝${formatLength(meters)}`,
    ];
    if (meters > cfg.maxRealLength) lines.push(`線只畫到 ${formatLength(shown)}，還要再往前 ${formatLength(meters - shown)}`);
    lines.forEach((t, k) => {
      const s = makeLabelSprite(t, k === 0 ? 0.17 : 0.13, { glow: k === 3 ? '#ff9a3d' : '#5b9dff', color: k === 3 ? '#ffd28a' : '#ffffff' });
      s.position.copy(at(Math.min(shown, 6) * 0.5 + 0.6, 0.62 - k * 0.17));
      g.add(s);
    });
    // Ticks every metre (= 5.8 million km) for the first 20 m, so the scale is tangible.
    for (let m = 1; m <= Math.min(20, shown); m++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.08, 0.008), glowMat(0x9fd8ff, 0.8));
      t.position.copy(at(m));
      g.add(t);
    }
    if (meters > 20) {
      const tick = makeLabelSprite('每一格 1 公尺＝580 萬 km', 0.06, { glow: '#5b9dff' });
      tick.position.copy(at(2.5, -0.15));
      g.add(tick);
    }
    return g;
  }

  function buildLog(target) {
    const g = new THREE.Group();
    const all = booths.map((b) => ({ b, km: measureKm(b, C) })).sort((x, y) => x.km - y.km);
    const lo = Math.floor(Math.log10(all[0].km));
    const hi = Math.ceil(Math.log10(all[all.length - 1].km));
    const per = cfg.logMetersPerDecade;
    const xOf = (km) => (Math.log10(km) - lo) * per + 0.3;
    g.add(beam(xOf(10 ** hi) + 0.1, 0x9f8cff));
    for (let e = lo; e <= hi; e++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.16, 0.01), glowMat(0xc8bcff, 0.9));
      t.position.copy(at(xOf(10 ** e)));
      g.add(t);
      const lab = makeLabelSprite(`10${sup(e)} km`, 0.07, { glow: '#8f7cff' });
      lab.position.copy(at(xOf(10 ** e), -0.15));
      g.add(lab);
    }
    all.forEach(({ b, km }, k) => {
      const isT = b.id === target.id;
      g.add(marker(at(xOf(km)), isT ? 0xffe08a : 0x9fd8ff, isT ? 0.05 : 0.025));
      const lab = makeLabelSprite(b.name, isT ? 0.12 : 0.075, { glow: isT ? '#ff9a3d' : '#5b9dff', color: isT ? '#ffd28a' : '#ffffff' });
      lab.position.copy(at(xOf(km), (k % 3) * 0.12 + 0.14));
      g.add(lab);
    });
    const head = makeLabelSprite('這是對數尺，每一格是 10 倍', 0.16, { glow: '#8f7cff' });
    head.position.copy(at(xOf(10 ** ((lo + hi) / 2)), 0.62));
    g.add(head);
    return g;
  }

  function buildPanel(target) {
    const d = describeBody(target, bodies);
    const p = makePanel({
      width: 0.8,
      accent: '#9fd8ff',
      blocks: [
        { text: `測距：地球 → ${target.name}`, size: 46, weight: 700, color: '#ffffff' },
        { text: `${d.distance}\n`.trim(), size: 30, color: '#cfe3ff', gap: 4 },
        { text: d.light, size: 30, color: '#cfe3ff', gap: 4 },
        { text: d.ball, size: 30, color: '#ffe3a3' },
        ...(target.measureApprox ? [{ text: bodies.measureNote, size: 22, color: '#8fa6cc' }] : []),
        { text: state.scale === 'real' ? '目前：真實比例（籃球比例 1:58 億）' : '目前：對數比例（每一格 ×10）', size: 28, color: '#9fd8ff' },
      ],
      buttons: [
        { id: 'real', label: '真實比例', primary: state.scale === 'real' },
        { id: 'log', label: '對數比例', primary: state.scale === 'log' },
        { id: 'voyage', label: '啟航' },
        { id: 'end', label: '結束測距' },
      ],
    });
    interaction.add(p.buttons.real, () => setScale('real'));
    interaction.add(p.buttons.log, () => setScale('log'));
    interaction.add(p.buttons.voyage, () => onVoyage(state.id));
    interaction.add(p.buttons.end, () => end());
    return p;
  }

  function rebuild() {
    const target = byId[state.id];
    if (state.content) {
      group.remove(state.content);
      interaction.remove(state.content);
    }
    state.content = new THREE.Group();
    const earth = makeBody(byId.earth, 0.1, { segments: 32 });
    earth.position.copy(origin);
    state.content.add(earth);
    const el = makeLabelSprite('地球（這間教室＝測距起點）', 0.07, { glow: '#5b9dff' });
    el.position.copy(origin).y += 0.2;
    state.content.add(el);
    state.content.add(state.scale === 'real' ? buildReal(target) : buildLog(target));
    const oldPose = state.panel?.group;
    const panel = buildPanel(target);
    if (oldPose) panel.group.position.copy(oldPose.position), panel.group.quaternion.copy(oldPose.quaternion);
    else placeInFront(panel.group, camera, 1.1, -0.3);
    state.panel = panel;
    state.content.add(panel.group);
    group.add(state.content);
  }

  function setScale(s) {
    if (!state || state.scale === s) return;
    state.scale = s;
    rebuild();
  }

  async function start(id) {
    if (!state) {
      savedBackground = scene.background;
      scene.background = new THREE.Color(0x000004);
      backdrop.group.visible = true;
      group.visible = true;
      schoolFader.to(cfg.wallOpacity, 1.5);
    }
    state = { id, scale: state?.scale || 'real', content: state?.content, panel: null };
    rebuild();
  }

  async function end({ silent = false } = {}) {
    if (!state) return;
    if (state.content) {
      group.remove(state.content);
      interaction.remove(state.content);
    }
    const id = state.id;
    state = null;
    group.visible = false;
    backdrop.group.visible = false;
    scene.background = savedBackground;
    await schoolFader.to(1, silent ? 0.01 : 1.5);
    if (!silent) onEnd?.(id);
  }

  return {
    start,
    end,
    get active() {
      return !!state;
    },
    get targetId() {
      return state?.id;
    },
    update(t) {
      if (state) backdrop.update(t, camera.getWorldPosition(new THREE.Vector3()));
    },
  };
}

const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = (n) => String(n).split('').map((c) => SUP[c]).join('');
