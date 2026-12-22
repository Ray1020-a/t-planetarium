import * as THREE from 'three';
import { makePanel, placeInFront } from '../ui/panel3d.js';
import { makeLabelSprite } from '../ui/canvasText.js';
import { tween, popIn, easeInOut } from '../ui/tween.js';
import { makeBody } from '../scene/decor/fixtures.js';
import { createStarBackdrop } from './space.js';
import { describeBody } from '../booths/introCard.js';
import { measureKm, basketballMeters } from '../data/bodyMath.js';
import { formatLength, formatKm, formatRatio } from '../ui/format.js';

// Measure mode (Stage 3): walls fade to ~10%, the sky turns to stars, and a glowing line
// starts at the classroom ("Earth"). The visitor is placed behind Earth, looking along
// the line (main.js uses viewpoint()), so the whole scene reads without turning around.
//  real – the line has the true basketball-scale length; past maxRealLength it stops
//         with "還要再往前 ○"
//  log  – one ruler across the view for all 22 bodies, every step is ×10
export function createMeasureMode({ scene, camera, boothLayout, bodies, cfg, interaction, schoolFader, onEnd, onVoyage }) {
  const C = bodies.constants;
  const byId = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
  const booths = bodies.bodies.filter((b) => b.booth !== false);
  const group = new THREE.Group();
  group.name = 'measure-mode';
  group.visible = false;
  group.renderOrder = 10; // drawn after the see-through walls, which would otherwise veil the text
  scene.add(group);
  const backdrop = createStarBackdrop({ radius: 600 });
  backdrop.group.visible = false;
  scene.add(backdrop.group);

  const E = boothLayout.earth;
  const origin = new THREE.Vector3(E.x, E.y, E.z);
  const dir = new THREE.Vector3(boothLayout.axis.east[0], 0, boothLayout.axis.east[1]);
  const across = new THREE.Vector3(boothLayout.axis.across[0], 0, boothLayout.axis.across[1]); // the viewer's right
  const X = new THREE.Vector3(1, 0, 0);
  const at = (d, lift = 0, side = 0) => origin.clone().addScaledVector(dir, d).addScaledVector(across, side).setY(origin.y + lift);
  const eyeD = cfg.view.a - origin.dot(dir); // the viewer's place along the line (negative: behind Earth)

  let panelShown = true; // the tour hides the control panel
  let state = null; // { id, scale, content, panel }
  let savedBackground = null;
  const pulses = [];
  const cancels = [];
  const head = new THREE.Vector3();

  const glowMat = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  // Glowing line from `from` along `axis`; setLength() lets it grow.
  function beam(from, axis, color, thin = 1) {
    const g = new THREE.Group();
    for (const [r, o] of [[0.008, 1], [0.028, 0.28]]) {
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(r * thin, r * thin, 1, 12, 1, true).rotateZ(Math.PI / 2).translate(0.5, 0, 0), glowMat(color, o)));
    }
    g.position.copy(from);
    g.quaternion.setFromUnitVectors(X, axis);
    return { g, setLength: (l) => (g.scale.x = Math.max(l, 1e-4)) };
  }
  function marker(pos, color, r, pulse = false) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 14), new THREE.MeshBasicMaterial({ color, toneMapped: false }));
    m.position.copy(pos);
    if (pulse) {
      const halo = new THREE.Mesh(new THREE.SphereGeometry(r * 1.9, 20, 14), glowMat(color, 0.35));
      m.add(halo);
      pulses.push((t) => halo.scale.setScalar(1 + 0.25 * Math.sin(t * 4)));
    }
    return m;
  }
  const label = (text, h, hot) => makeLabelSprite(text, h * 1.3, hot ? { glow: '#7a3d00', color: '#ffd28a' } : { glow: '#1d3f80' });

  function buildReal(target) {
    const g = new THREE.Group();
    const d = describeBody(target, bodies);
    const meters = basketballMeters(measureKm(target, C), C);
    const shown = Math.min(meters, cfg.maxRealLength);
    const near = shown < 0.5; // the Moon is only 6.6 cm away at this scale
    const earth = makeBody(byId.earth, near ? 0.02 : 0.06, { segments: 32 });
    earth.position.copy(origin);
    g.add(earth);
    const el = label('地球（這間教室＝起點）', 0.075);
    el.position.copy(at(0, near ? -0.1 : -0.15));
    g.add(el);

    const line = beam(origin, dir, 0x7fd4ff, near ? 0.3 : 1);
    g.add(line.g);
    const end = marker(origin, 0xffe08a, near ? 0.008 : 0.05, true);
    g.add(end);
    const ticks = [];
    for (let m = 1; m <= Math.min(20, shown); m++) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.012), glowMat(0x9fd8ff, 0.8));
      t.position.copy(at(m));
      ticks.push([m, t]);
      g.add(t);
    }
    cancels.push(
      tween(
        1.6,
        (e) => {
          const l = shown * e;
          line.setLength(l);
          end.position.copy(at(l));
          for (const [m, t] of ticks) t.visible = m <= l;
        },
        { ease: easeInOut, delay: 0.4 }
      )
    );

    // Read-out above the line, always the same distance from the viewer.
    const lines = [
      [`${target.name}：${d.measureText}`, 0.15, true],
      [`光要走 ${d.lightText}`, 0.105],
      [`籃球比例下＝${formatLength(meters)}`, 0.105],
    ];
    if (meters > cfg.maxRealLength) lines.push([`線畫到 ${shown} 公尺，還要再往前 ${formatLength(meters - shown)}`, 0.105, true]);
    else if (shown > 2) lines.push([`一格 1 公尺＝${formatKm(C.basketballScale.ratio / 1000)}`, 0.085]);
    let y = 0.86;
    lines.forEach(([t, h, hot], k) => {
      const s = label(t, h, hot);
      s.position.copy(at(eyeD + 2.5, y, cfg.view.sideB));
      g.add(s);
      cancels.push(popIn(s, { delay: 0.5 + k * 0.18 }));
      y -= h * 1.3 + 0.015;
    });
    return g;
  }

  function buildLog(target) {
    const g = new THREE.Group();
    const all = booths.map((b) => ({ b, km: measureKm(b, C) })).sort((a, b) => a.km - b.km);
    const lo = Math.floor(Math.log10(all[0].km));
    const hi = Math.ceil(Math.log10(all[all.length - 1].km));
    const per = cfg.logMetersPerDecade;
    const total = (hi - lo) * per;
    const D = eyeD + cfg.rulerDistance;
    const P = (x, lift = 0) => at(D, lift - 0.05, cfg.view.sideB - total / 2 + x);
    const xOf = (km) => (Math.log10(km) - lo) * per;

    const line = beam(P(-0.05), across, 0x9f8cff, 0.8);
    g.add(line.g);
    cancels.push(tween(1.2, (e) => line.setLength((total + 0.1) * e), { ease: easeInOut }));
    for (let e = lo; e <= hi; e++) {
      const x = (e - lo) * per;
      const t = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.09, 0.008), glowMat(0xc8bcff, 0.9));
      t.position.copy(P(x));
      g.add(t);
      const lab = label(`10${sup(e)}`, 0.1);
      lab.position.copy(P(x, -0.13));
      g.add(lab);
    }
    const cap = label('這是對數尺，每一格是 10 倍（單位：km）', 0.12);
    cap.position.copy(P(total / 2, -0.3));
    g.add(cap);

    // Names stacked in rows (lowest free row first) with leader lines down to their marks.
    const rows = [];
    const leader = [];
    all.forEach(({ b, km }, k) => {
      const hot = b.id === target.id;
      const x = xOf(km);
      g.add(marker(P(x), hot ? 0xffe08a : 0x9fd8ff, hot ? 0.026 : 0.014, hot));
      const s = label(b.name, hot ? 0.135 : 0.112, hot);
      const w = s.scale.x + 0.02;
      let r = 0;
      while (rows[r] !== undefined && rows[r] > x - w / 2) r++;
      rows[r] = x + w / 2;
      const y = 0.13 + r * 0.14;
      s.position.copy(P(x, y));
      g.add(s);
      leader.push(...P(x, 0.02).toArray(), ...P(x, y - 0.055).toArray());
      cancels.push(popIn(s, { delay: 0.15 + k * 0.04 }));
    });
    const lg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(leader, 3));
    g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x6f8fd0, transparent: true, opacity: 0.45, depthWrite: false })));
    return g;
  }

  function buildPanel(target) {
    const real = state.scale === 'real';
    const p = makePanel({
      width: 1.1,
      padding: 34,
      accent: '#9fd8ff',
      blocks: [
        { text: `測距：地球 → ${target.name}`, size: 52, weight: 700, color: '#ffffff', gap: 10 },
        { text: real ? `真實比例：太陽縮成籃球（${formatRatio(C.basketballScale.ratio)}）` : '對數比例：每往右一格，距離就變 10 倍', size: 38, color: '#9fd8ff', gap: 8 },
        ...(target.measureApprox ? [{ text: '距離會隨公轉改變，這裡用最接近地球時的近似值', size: 32, color: '#a9bbdc' }] : []),
      ],
      buttons: [
        { id: 'real', label: '真實比例', primary: real },
        { id: 'log', label: '對數比例', primary: !real },
        { id: 'voyage', label: '啟航' },
        { id: 'end', label: '結束測距' },
      ],
    });
    interaction.add(p.buttons.real, () => setScale('real'));
    interaction.add(p.buttons.log, () => setScale('log'));
    interaction.add(p.buttons.voyage, () => onVoyage(state.id));
    interaction.add(p.buttons.end, () => onEnd(state.id));
    return p;
  }

  function clearContent() {
    for (const c of cancels.splice(0)) c();
    pulses.length = 0;
    if (!state?.content) return;
    group.remove(state.content);
    interaction.remove(state.content);
    state.panel?.group.userData.dispose();
    state.content.traverse((o) => {
      if (!o.isSprite) return;
      o.material.map?.dispose();
      o.material.dispose();
    });
  }
  function rebuild() {
    const target = byId[state.id];
    const pose = state.panel?.group;
    clearContent();
    state.content = new THREE.Group();
    state.content.add(state.scale === 'real' ? buildReal(target) : buildLog(target));
    const panel = buildPanel(target);
    if (pose) panel.group.position.copy(pose.position), panel.group.quaternion.copy(pose.quaternion);
    else placeInFront(panel.group, camera, 1.3, -0.62);
    state.panel = panel;
    panel.group.visible = panelShown;
    state.content.add(panel.group);
    group.add(state.content);
    // three.js takes the draw order from the innermost group, so set it on all of them.
    state.content.traverse((o) => o.isGroup && (o.renderOrder = group.renderOrder));
  }
  function setScale(s) {
    if (!state || state.scale === s) return;
    state.scale = s;
    rebuild();
  }

  return {
    // Where the visitor stands (world x/z) and the point to look at.
    viewpoint() {
      const p = at(eyeD, 0, cfg.view.sideB);
      return { x: p.x, z: p.z, look: at(eyeD + 3, 0, cfg.view.sideB) };
    },
    start(id) {
      if (!state) {
        savedBackground = scene.background;
        scene.background = new THREE.Color(0x000004);
        backdrop.group.visible = true;
        group.visible = true;
        schoolFader.to(cfg.wallOpacity, cfg.fadeSeconds);
      }
      state = { ...state, id, scale: state?.scale || 'real' };
      rebuild();
    },
    async end({ instant = false } = {}) {
      if (!state) return;
      clearContent();
      state = null;
      group.visible = false;
      backdrop.group.visible = false;
      scene.background = savedBackground;
      await schoolFader.to(1, instant ? 0.01 : cfg.fadeSeconds);
    },
    setScale,
    get scale() {
      return state?.scale;
    },
    showPanel(v) {
      panelShown = v;
      if (state?.panel) state.panel.group.visible = v;
    },
    get id() {
      return state?.id;
    },
    get active() {
      return !!state;
    },
    update(t) {
      if (!state) return;
      for (const p of pulses) p(t);
      backdrop.update(t, camera.getWorldPosition(head));
    },
  };
}

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = (n) => String(n).split('').map((c) => SUP[c]).join('');
