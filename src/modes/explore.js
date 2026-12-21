import * as THREE from 'three';
import { makeBodyModel } from '../booths/bodyModels.js';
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
        new THREE.RingGeometry(0.22, 0.32, 32).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.75, toneMapped: false, side: THREE.DoubleSide })
      );
      spot.position.set(Math.cos(a) * Rp, floorY + 0.02, Math.sin(a) * Rp);
      group.add(spot);
      interaction.add(spot, () => interaction.teleportTo(spot.getWorldPosition(new THREE.Vector3())));
    }

    // Hotspots on the body.
    const hotspots = [];
    for (const h of body.hotspots || []) {
      const p = h.pos
        ? new THREE.Vector3(...h.pos).multiplyScalar(R)
        : new THREE.Vector3(
            Math.cos(THREE.MathUtils.degToRad(h.lat)) * Math.cos(THREE.MathUtils.degToRad(h.lon)),
            Math.sin(THREE.MathUtils.degToRad(h.lat)),
            Math.cos(THREE.MathUtils.degToRad(h.lat)) * Math.sin(THREE.MathUtils.degToRad(h.lon))
          ).multiplyScalar(R * 1.03);
      // Lat/lon hotspots facing away from the platform start are rotated toward it (+z side).
      if (!h.pos && p.z < 0) p.z = -p.z;
      const pin = new THREE.Group();
      pin.name = `hotspot-${hotspots.length}`;
      pin.position.copy(p);
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 16, 12), new THREE.MeshBasicMaterial({ color: h.easterEgg ? 0xffd25a : 0xffe08a, toneMapped: false }));
      pin.add(dot);
      const halo = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.17, 32), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.7, side: THREE.DoubleSide, toneMapped: false }));
      pin.add(halo);
      const label = makeLabelSprite(`${h.easterEgg ? '★ ' : ''}${h.title}`, 0.3, { glow: '#ff9a3d', color: '#ffe3a3' });
      label.position.y = 0.38;
      pin.add(label);
      group.add(pin);
      hotspots.push({ pin, halo });
      interaction.add(pin, () => showInfo(h));
    }

    // Light-age banner for stars and galaxies.
    if (body.distanceLy != null) {
      const s = makeLabelSprite(`你現在看到的光是 ${formatYears(body.distanceLy)}前出發的`, 0.34, { glow: '#ff9a3d', color: '#ffe3a3' });
      s.position.set(0, R * 1.25 + 0.5, 0);
      group.add(s);
    }
    if (body.inferred && body.note) {
      const s = makeLabelSprite(body.note, 0.2, { glow: '#ff5a8a', color: '#ffd0dc' });
      s.position.set(0, -R * 0.9 - 0.3, R * 0.5);
      group.add(s);
    }

    // Earth thumbnail at the same scale, on a small stand beside the start point.
    const start = new THREE.Vector3(0, floorY, Rp);
    const thumb = new THREE.Group();
    thumb.position.set(1.1, floorY, Rp - 0.4);
    const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.0, 16), new THREE.MeshStandardMaterial({ color: 0x56607a, roughness: 0.5 }));
    stand.position.y = 0.5;
    thumb.add(stand);
    const bSize = sizeKm(body, C);
    const sphereLike = body.form === 'sphere' || body.form === 'star';
    const scaleKmPerM = bSize ? bSize / (2 * R) : null;
    let text;
    if (scaleKmPerM) {
      const er = byId.earth.diameterKm / scaleKmPerM / 2;
      if (er > 1.2) text = `照這個比例，地球直徑有 ${formatLength(er * 2)}，比整個平台還大`;
      else if (er < 0.002) text = `照這個比例，地球只有 ${formatLength(er * 2)}，小到看不見`;
      else {
        const e = makeBody(byId.earth, er, { segments: 32 });
        e.position.y = 1.0 + Math.max(er, 0.02) + 0.02;
        thumb.add(e);
        text = `同比例的地球（直徑 ${formatLength(er * 2)}）`;
      }
      if (!sphereLike && !text.startsWith('照')) text = `同比例的地球（直徑 ${formatLength(er * 2)}）`;
    } else text = '地球（不同比例）';
    const tl = makeLabelSprite(text, 0.07, { glow: '#5b9dff' });
    tl.position.y = 1.35;
    thumb.add(tl);
    group.add(thumb);

    // Console with 〔返航〕.
    const consolePanel = makePanel({
      width: 0.7,
      blocks: [
        { text: `${body.name}・近看`, size: 46, weight: 700, color: '#ffffff' },
        { text: '點平台上的圓圈瞬移換角度（VR 也可用手把指向平台）；點黃色光點看說明。', size: 28, color: '#cfe3ff' },
      ],
      buttons: [{ id: 'return', label: '返航', primary: true }],
    });
    consolePanel.group.position.set(-0.95, floorY + 1.2, Rp - 1.0);
    consolePanel.group.rotation.set(-0.3, 0.35, 0, 'YXZ');
    group.add(consolePanel.group);
    interaction.add(consolePanel.buttons.return, () => onReturn(id));

    // Movement: teleport on the platform (VR) and WASD inside the ring (desktop).
    interaction.setTeleport({ surfaces: [platform] });
    const toLocal = (x, z) => Math.hypot(x - center.x, z - center.z);
    desktop.setWalkable((x, z) => {
      const r = toLocal(x, z);
      return r > Rp - W / 2 + 0.25 && r < Rp + W / 2 - 0.25;
    });

    cur = { id, group, model, hotspots, info: null, start: start.clone().add(center), body };
    return { spawn: cur.start, look: center.clone() };
  }

  function showInfo(h) {
    closeInfo();
    const p = makePanel({
      width: 0.75,
      accent: h.easterEgg ? '#ffd25a' : '#7fd4ff',
      blocks: [
        { text: `${h.easterEgg ? '★ 彩蛋｜' : ''}${h.title}`, size: 44, weight: 700, color: '#ffffff' },
        { text: h.text, size: 32, color: '#e6eeff' },
      ],
      buttons: [{ id: 'close', label: '關閉' }],
    });
    placeInFront(p.group, camera, 1.0, -0.15);
    space.scene.add(p.group);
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
    get active() {
      return !!cur;
    },
    get id() {
      return cur?.id;
    },
    update(t) {
      if (!cur) return;
      const f = cur.body.form;
      if (f !== 'sphere' && f !== 'star') cur.model.update(t * 0.5);
      for (const h of cur.hotspots) h.halo.lookAt(camera.getWorldPosition(new THREE.Vector3()));
    },
  };
}
