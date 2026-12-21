import * as THREE from 'three';
import { popIn } from '../ui/tween.js';
import { makeBodyModel, latLonToVec } from '../booths/bodyModels.js';
import { makeBody } from '../scene/decor/fixtures.js';
import { makePanel, placeInFront } from '../ui/panel3d.js';
import { makeLabelSprite } from '../ui/canvasText.js';
import { formatYears, formatLength } from '../ui/format.js';
import { sizeKm } from '../data/bodyMath.js';

// Explore mode (Stage 5): the body enlarged to a close-up scale, a transparent viewing
// platform around it (teleport points), 2–4 info hotspots, an Earth thumbnail at the
// same scale, and a console with 〔返航〕. Lives in the space scene.
export function createExploreMode({ space, camera, rig, bodies, cfg, interaction, desktop, onReturn, onHotspot }) {
  const C = bodies.constants;
  const byId = Object.fromEntries(bodies.bodies.map((b) => [b.id, b]));
  let cur = null;
  const eye = new THREE.Vector3(), eyeQ = new THREE.Quaternion(), mid = new THREE.Vector3(), pos = new THREE.Vector3(), dirv = new THREE.Vector3(), q = new THREE.Quaternion();

  // Display radius of the body and radius of the platform ring around it.
  function dims(id) {
    const body = byId[id];
    const R = cfg.radiusById?.[id] ?? cfg.radius[body.form || 'sphere'] ?? 3;
    let Rp = R * (['ring', 'shell', 'core', 'galaxy'].includes(body.form) ? 1.55 : 2.2) + 1;
    // Ringed planets: the platform starts outside the rings.
    if (body.ring) Rp = Math.max(Rp, (R * body.ring.outerKm) / (body.diameterKm / 2) + cfg.platformWidth / 2 + 0.8);
    return { R, Rp };
  }

  function enter(id, center) {
    exit();
    const body = byId[id];
    const { R, Rp } = dims(id);
    const group = new THREE.Group();
    group.name = `explore-${id}`;
    group.position.copy(center);
    space.scene.add(group);

    const model = makeBodyModel(body, R, { lit: body.form === 'sphere' });
    group.add(model.object);
    if (body.form === 'comet') model.setSunDirection(space.sunDirection.clone());

    // Platform: a transparent ring at the visitor's feet, the body at eye level.
    const W = cfg.platformWidth;
    const floorY = -cfg.eyeToCenter;
    const platform = new THREE.Mesh(
      new THREE.RingGeometry(Rp - W / 2, Rp + W / 2, 96, 1).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0x5b8cff, transparent: true, opacity: 0.16, roughness: 0.2, depthWrite: false, side: THREE.DoubleSide })
    );
    platform.position.y = floorY;
    platform.name = 'explore-platform';
    group.add(platform);
    for (const r of [Rp - W / 2, Rp + W / 2]) {
      const edge = new THREE.Mesh(new THREE.TorusGeometry(r, 0.015, 6, 160), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, toneMapped: false }));
      edge.rotation.x = Math.PI / 2;
      edge.position.y = floorY + 0.01;
      group.add(edge);
    }
    // Teleport circles around the ring (click/trigger to jump there).
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 2 + (k / 8) * Math.PI * 2;
      const spot = new THREE.Mesh(
        new THREE.CircleGeometry(0.42, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false })
      );
      spot.userData.onHover = (on) => (spot.material.opacity = on ? 0.8 : 0.35);
      spot.position.set(Math.cos(a) * Rp, floorY + 0.02, Math.sin(a) * Rp);
      group.add(spot);
      interaction.add(spot, () => interaction.teleportTo(spot.getWorldPosition(new THREE.Vector3())));
    }

    // Hotspots on the body. Labels keep a readable size on the larger, more distant forms.
    const labelK = Math.max(0.9, (Rp - R * 0.6) / 6);
    let spinBase = 0;
    const hotspots = [];
    // Pins are children of what they describe: surface features turn with the globe, ring
    // and disc features sit in the tilted frame, probe parts stick to their anchors.
    for (const h of body.hotspots || []) {
      const anchor = h.anchor && model.object.getObjectByName(h.anchor);
      const onSurface = !anchor && !h.pos;
      const parent = anchor || (onSurface ? model.surface : model.frame);
      const p = anchor ? new THREE.Vector3() : h.pos ? new THREE.Vector3(...h.pos).multiplyScalar(R) : latLonToVec(h.lat, h.lon, model.surfaceR * 1.02);
      const pin = new THREE.Group();
      pin.name = `hotspot-${hotspots.length}`;
      pin.position.copy(p);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: h.easterEgg ? 0xffd25a : 0xffe08a, toneMapped: false }));

      const halo = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.17, 32), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, toneMapped: false }));

      const label = makeLabelSprite(`${h.easterEgg ? '★ ' : ''}${h.title}`, 0.34 * labelK, { glow: null, color: '#ffe3a3', bg: 'rgba(8,10,26,0.72)' });
      label.position.y = 0.16 + 0.24 * labelK;
      // Drawn over the globe (pins on the far side are hidden in update()).
      label.material.depthTest = false;
      label.renderOrder = 6;
      for (const o of [halo, dot]) (o.material.depthTest = false), (o.renderOrder = o === dot ? 5 : 4);
      dot.scale.setScalar(labelK);
      const upright = new THREE.Group(); // faces the viewer whatever the body's tilt
      upright.add(dot, halo, label);
      pin.add(upright);
      parent.add(pin);
      const entry = { pin, upright, halo, onSurface, dir: p.clone().normalize(), hot: false };
      pin.userData.onHover = (on) => (entry.hot = on);
      hotspots.push(entry);
      interaction.add(pin, () => showInfo(h));
    }
    // Start with as many surface pins as possible on the visitor's side, the first one near the middle.
    if (hotspots.some((h) => h.onSurface)) {
      const Y = new THREE.Vector3(0, 1, 0);
      let bestScore = -Infinity;
      for (let a = 0; a < Math.PI * 2; a += 0.05) {
        let score = 0;
        hotspots.forEach((h, k) => {
          if (!h.onSurface) return;
          const z = h.dir.clone().applyAxisAngle(Y, a).z;
          score += k === 0 ? 4 * z : (z > 0.5 ? 0.5 : 0) + 0.2 * z;
        });
        if (score > bestScore) (bestScore = score), (spinBase = a);
      }
    }

    // Light-age banner for stars and galaxies.
    if (body.distanceLy != null) {
      const s = makeLabelSprite(`你現在看到的光是 ${formatYears(body.distanceLy)}前出發的`, 0.095 * (Rp - R), { glow: '#7a3d00', color: '#ffe3a3' });
      // Near the top of the view from the start point.
      s.position.set(0, (Rp - R * 0.5) * 0.5, R * 0.5);
      s.material.depthTest = false;
      group.add(s);
    }
    if (body.inferred && body.note) {
      const s = makeLabelSprite(body.note, 0.36, { glow: '#ff5a8a', color: '#ffd0dc' });
      s.position.set(0, -R * 0.9 - 0.3, R * 0.5);
      group.add(s);
    }

    // Earth thumbnail at the same scale, on a small stand beside the start point.
    const start = new THREE.Vector3(0, floorY, Rp);
    const thumb = new THREE.Group();
    thumb.position.set(1.0, floorY, Rp - 1.6);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.0, 16), new THREE.MeshStandardMaterial({ color: 0x56607a, roughness: 0.5 }));
    stand.position.y = 0.5;
    thumb.add(stand);
    const cap = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.006, 6, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x7fd4ff, toneMapped: false }));
    cap.position.y = 1.0;
    thumb.add(cap);
    const bSize = sizeKm(body, C);
    const sphereLike = body.form === 'sphere' || body.form === 'star';
    const scaleKmPerM = bSize ? bSize / (2 * R) : null;
    let text;
    let beside = false; // a large Earth floats next to the body instead of hiding it
    if (scaleKmPerM) {
      const er = byId.earth.diameterKm / scaleKmPerM / 2;
      if (er > 1.2) text = `照這個比例，地球直徑有 ${formatLength(er * 2)}，比整個平台還大`;
      else if (er < 0.002) text = `照這個比例，地球小到看不見`;
      else {
        const e = makeBody(byId.earth, er, { segments: 32 });
        text = `同比例的地球（直徑 ${formatLength(er * 2)}）`;
        beside = er > 0.4;
        if (beside) {
          e.position.set(R + er + 0.8, 0, 0);
          group.add(e);
          const tl = makeLabelSprite(`同比例的地球　直徑 ${formatLength(er * 2)}`, 0.36, { glow: '#1d3f80' });
          tl.position.set(e.position.x, er + 0.35, 0);
          group.add(tl);
        } else {
          e.position.y = 1.0 + Math.max(er, 0.02) + 0.02;
          thumb.add(e);
        }
      }
      if (!sphereLike && !text.startsWith('照')) text = `同比例的地球（直徑 ${formatLength(er * 2)}）`;
    } else text = '地球（不同比例）';
    // Two short lines on the front of the stand.
    const parts = text.match(/^(照這個比例，|同比例的地球)(.*)$/)?.slice(1) || [text];
    parts.forEach((t, k) => {
      const tl = makeLabelSprite(t.replace(/^（|）$|，$/g, ''), 0.072, { glow: '#1d3f80' });
      tl.position.set(0, 0.9 - k * 0.085, 0.17);
      tl.material.depthTest = false;
      thumb.add(tl);
    });
    if (!beside) group.add(thumb);

    // Console with 〔返航〕.
    const consolePanel = makePanel({
      width: 0.66,
      padding: 32,
      blocks: [
        { text: `${body.name}・近看`, size: 54, weight: 700, color: '#ffffff', gap: 10 },
        { text: '點黃色光點看說明，點地面圓圈換角度', size: 36, color: '#cfe3ff' },
      ],
      buttons: [{ id: 'return', label: '返航', primary: true }],
    });
    consolePanel.group.position.set(-0.8, floorY + 1.08, Rp - 1.35);
    consolePanel.group.rotation.set(-0.36, 0.5, 0, 'YXZ');
    group.add(consolePanel.group);
    interaction.add(consolePanel.buttons.return, () => onReturn(id));

    // Movement: teleport on the platform (VR) and WASD inside the ring (desktop).
    interaction.setTeleport({ surfaces: [platform] });
    const toLocal = (x, z) => Math.hypot(x - center.x, z - center.z);
    desktop.setWalkable((x, z) => {
      const r = toLocal(x, z);
      return r > Rp - W / 2 + 0.25 && r < Rp + W / 2 - 0.25;
    });

    cur = { consolePanel, id, group, model, hotspots, spinBase, labelK, info: null, start: start.clone().add(center), body };
    return { spawn: cur.start, look: center.clone() };
  }

  function showInfo(h) {
    closeInfo();
    const p = makePanel({
      width: 0.86,
      accent: h.easterEgg ? '#ffd25a' : '#7fd4ff',
      blocks: [
        { text: `${h.easterEgg ? '★ 彩蛋｜' : ''}${h.title}`, size: 56, weight: 700, color: '#ffffff' },
        { text: h.text, size: 42, color: '#e6eeff' },
      ],
      buttons: [{ id: 'close', label: '關閉' }],
    });
    placeInFront(p.group, camera, 1.15, -0.3);
    space.scene.add(p.group);
    popIn(p.group);
    interaction.add(p.buttons.close, closeInfo);
    cur.info = p;
    onHotspot?.(cur.id, h.title);
  }
  function closeInfo() {
    if (!cur?.info) return;
    interaction.remove(cur.info.group);
    space.scene.remove(cur.info.group);
    cur.info.group.userData.dispose?.();
    cur.info = null;
  }

  function exit() {
    if (!cur) return;
    closeInfo();
    interaction.remove(cur.group);
    space.scene.remove(cur.group);
    cur = null;
  }

  return {
    enter,
    exit,
    dims,
    showConsole(v) {
      if (cur) cur.consolePanel.group.visible = v;
    },
    get active() {
      return !!cur;
    },
    get id() {
      return cur?.id;
    },
    update(t) {
      if (!cur) return;
      cur.t0 ??= t;
      const age = t - cur.t0;
      cur.model.update(age * 0.5);
      // Globes turn slowly enough that their pins stay easy to click.
      if (cur.hotspots.some((h) => h.onSurface)) cur.model.surface.rotation.y = cur.spinBase + age * 0.02;
      camera.getWorldPosition(eye);
      camera.getWorldQuaternion(eyeQ);
      cur.group.updateMatrixWorld(true);
      cur.model.surface.getWorldPosition(mid);
      const pulse = cur.labelK * (1 + 0.14 * Math.sin(t * 3));
      for (const h of cur.hotspots) {
        h.pin.getWorldPosition(pos);
        // Hidden while its spot is on the far side of the globe.
        if (h.onSurface) h.pin.visible = dirv.subVectors(eye, mid).dot(pos.sub(mid).normalize()) > cur.model.surfaceR * 1.05;
        h.upright.quaternion.copy(h.pin.getWorldQuaternion(q).invert()).multiply(eyeQ);
        h.upright.scale.setScalar(THREE.MathUtils.lerp(h.upright.scale.x, h.hot ? 1.25 : 1, 0.2));
        h.halo.scale.setScalar(pulse);
      }
    },
  };
}
