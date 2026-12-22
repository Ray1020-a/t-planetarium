import * as THREE from 'three';
import { popIn, tween } from '../ui/tween.js';
import { SUN_DIR } from '../scene/planetShading.js';
import { makeBodyModel, latLonToVec } from '../booths/bodyModels.js';
import { loadLargeTexture } from '../scene/textures.js';
import { makePanel, placeInFront } from '../ui/panel3d.js';
import { makeLabelSprite, makeTextPanel } from '../ui/canvasText.js';
import { formatYears, formatLength } from '../ui/format.js';
import { sizeKm } from '../data/bodyMath.js';

// Explore mode (Stage 5): the body enlarged to a close-up scale, a transparent viewing
// platform around it (teleport points), 2–4 info hotspots, an Earth thumbnail at the
// same scale, and a console with 〔返航〕. Lives in the space scene.
export function createExploreMode({ space, camera, rig, bodies, cfg, interaction, desktop, onReturn, onHotspot, onSpot, culture, upload = () => {}, isQuiet = () => false }) {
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

  // Large maps for the close-up, fetched ahead (when the intro card opens). Only the last
  // two bodies are kept in memory.
  const large = new Map();
  function preload(id) {
    if (!large.has(id)) {
      const body = byId[id];
      const slots = [['map', body.texture], ['normalMap', body.normalMap]].filter(([, n]) => n);
      const e = { maps: null };
      e.ready = Promise.all(slots.map(([, n]) => loadLargeTexture(n))).then((list) => (e.maps = Object.fromEntries(slots.map(([s], k) => [s, list[k]]).filter(([, t]) => t))));
      large.set(id, e);
      for (const old of large.keys()) {
        if (large.size <= 2) break;
        if (old === id || old === cur?.id) continue;
        const o = large.get(old);
        large.delete(old);
        o.ready.then(() => Object.values(o.maps).forEach((t) => (t.dispose(), t.image?.close?.())));
      }
    }
    return large.get(id).ready;
  }
  // Sends finished maps to the graphics card; called while the view is black.
  function uploadLarge(id) {
    for (const t of Object.values(large.get(id)?.maps || {})) upload(t);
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
    space.setPlace(body);
    group.add(model.object);
    preload(id).then((maps) => cur?.id === id && model.setMaps?.(maps));
    if (body.form === 'comet') model.setSunDirection(SUN_DIR.clone());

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
    // What the visitor needs at hand (console, Earth for scale) follows them around the ring.
    const station = new THREE.Group();
    group.add(station);
    // Teleport circles around the ring (click/trigger to jump there).
    for (let k = 0; k < 8; k++) {
      const a = Math.PI / 2 + (k / 8) * Math.PI * 2;
      const spot = new THREE.Mesh(
        new THREE.CircleGeometry(0.42, 40).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false })
      );
      spot.name = `spot-${k}`;
      spot.userData.onHover = (on) => (spot.material.opacity = on ? 0.8 : 0.35);
      spot.position.set(Math.cos(a) * Rp, floorY + 0.02, Math.sin(a) * Rp);
      group.add(spot);
      interaction.add(spot, () => onSpot(spot.getWorldPosition(new THREE.Vector3()).setY(center.y + floorY)));
    }

    // Hotspots on the body. update() scales them with distance, so labels stay readable.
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

      const label = makeLabelSprite(`${h.easterEgg ? '★ ' : ''}${h.title}`, 0.34, { glow: null, color: '#ffe3a3', bg: 'rgba(8,10,26,0.72)' });
      label.position.y = 0.4;
      // Drawn over the globe (pins on the far side are hidden in update()).
      label.material.depthTest = false;
      label.renderOrder = 6;
      for (const o of [halo, dot]) (o.material.depthTest = false), (o.renderOrder = o === dot ? 5 : 4);
      const upright = new THREE.Group(); // faces the viewer whatever the body's tilt
      upright.add(dot, halo, label);
      pin.add(upright);
      parent.add(pin);
      if (h.companion) {
        // A small companion (planet, white dwarf) with its pin just above it.
        const r = h.companion.r * R;
        const m = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 16), new THREE.MeshBasicMaterial({ color: h.companion.color, toneMapped: false }));
        m.position.copy(p);
        parent.add(m);
        pin.position.y += r + 0.34;
      }
      const entry = { pin, upright, halo, label, onSurface, dir: p.clone().normalize(), hot: false };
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
          const z = h.dir.clone().applyAxisAngle(Y, a).applyQuaternion(model.frame.quaternion).z;
          score += k === 0 ? 14 * z : (z > 0.5 ? 0.5 : 0) + 0.2 * z;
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
      s.renderOrder = 6;
      group.add(s);
    }
    if (body.inferred && body.note) {
      const s = makeLabelSprite(body.note, 0.42, { glow: null, color: '#ffd0dc', bg: 'rgba(70,16,40,0.85)' });
      s.position.set(0, (Rp - R * 0.5) * 0.5, R * 0.5); // near the top of the view from the start point
      s.material.depthTest = false;
      s.renderOrder = 6;
      group.add(s);
    }

    const extras = [];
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
    const scaleKmPerM = bSize ? bSize / (2 * model.sizeR) : null;
    let text;
    let beside = false; // a large Earth floats next to the body instead of hiding it
    if (scaleKmPerM) {
      const er = byId.earth.diameterKm / scaleKmPerM / 2;
      if (er > 1.2) text = `照這個比例，地球直徑有 ${formatLength(er * 2)}，比整個平台還大`;
      else if (er < 0.002) text = `照這個比例，地球小到看不見`;
      else {
        const globe = makeBodyModel(byId.earth, er, { lit: true });
        const e = globe.object;
        extras.push(globe);
        text = `同比例的地球（直徑 ${formatLength(er * 2)}）`;
        beside = er > 0.4;
        if (beside) {
          e.position.set(R + er + 0.8, 0, 0);
          station.add(e);
          const tl = makeLabelSprite(`同比例的地球　直徑 ${formatLength(er * 2)}`, 0.36, { glow: '#1d3f80' });
          tl.position.set(e.position.x, er + 0.35, 0);
          station.add(tl);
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
    if (!beside) station.add(thumb);

    // Console with 〔返航〕.
    const consolePanel = makePanel({
      width: 0.66,
      padding: 32,
      blocks: [
        { text: `${body.name}・近看`, size: 54, weight: 700, color: '#ffffff', gap: 10 },
        { text: '點黃色光點看說明，點地面圓圈換角度', size: 36, color: '#cfe3ff' },
      ],
      buttons: [
        ...(culture[id] ? [{ id: 'poem', label: '星與文' }] : []),
        { id: 'return', label: '返航', primary: true },
      ],
    });
    consolePanel.group.position.set(-0.8, floorY + 1.08, Rp - 1.35);
    consolePanel.group.rotation.set(-0.36, 0.5, 0, 'YXZ');
    consolePanel.group.renderOrder = 15; // in front of hotspot labels
    station.add(consolePanel.group);
    interaction.add(consolePanel.buttons.return, () => onReturn(id));
    if (culture[id]) interaction.add(consolePanel.buttons.poem, () => showPoem(id));

    // Movement: teleport on the platform (VR) and WASD inside the ring (desktop).
    interaction.setTeleport({ surfaces: [platform] });
    const toLocal = (x, z) => Math.hypot(x - center.x, z - center.z);
    desktop.setWalkable((x, z) => {
      const r = toLocal(x, z);
      return r > Rp - W / 2 + 0.25 && r < Rp + W / 2 - 0.25;
    });

    cur = { extras, consolePanel, id, group, model, hotspots, spinBase, station, center, showConsole: true, info: null, start: start.clone().add(center), body };
    return { spawn: cur.start, look: center.clone() };
  }

  // Name and line of poetry on arrival: floats up in front of the visitor, then fades.
  function showTitle() {
    const c = culture[cur.id];
    if (!c || isQuiet()) return;
    const m = makeTextPanel(
      [
        { text: cur.body.name, size: 150, weight: 700, serif: true, spacing: 30, color: '#ffffff', halo: true },
        { text: c.quote, size: 78, weight: 500, serif: true, spacing: 6, color: '#ffe9c4', halo: true },
        { text: c.from, size: 44, serif: true, spacing: 4, color: '#b9cbea', halo: true },
      ],
      1.7,
      { width: 1800, padding: 90, lineGap: 0.42 }
    );
    placeInFront(m, camera, 1.7, -0.06);
    m.material.depthTest = false;
    m.material.opacity = 0;
    m.renderOrder = 18;
    space.scene.add(m);
    const y = m.position.y;
    const stops = [
      tween(1.4, (e) => ((m.material.opacity = e), (m.position.y = y - 0.05 * (1 - e))), { delay: 0.5 }),
      tween(1.2, (e) => e > 0 && (m.material.opacity = 1 - e), { delay: 5.5, done: () => removeTitle() }),
    ];
    cur.title = { m, stops };
    for (const h of cur.hotspots) h.label.visible = false; // they would run through the poem
  }
  function removeTitle() {
    if (!cur?.title) return;
    const { m, stops } = cur.title;
    cur.title = null;
    for (const h of cur.hotspots) (h.label.visible = true), popIn(h.label);
    stops.forEach((s) => s());
    space.scene.remove(m);
    m.material.map.dispose();
    m.material.dispose();
    m.geometry.dispose();
  }

  function showPoem(id) {
    const c = culture[id];
    showInfo({ title: '星與文', text: c.note, quote: c.quote, from: c.from });
  }
  function showInfo(h) {
    closeInfo();
    removeTitle();
    const p = makePanel({
      width: 0.86,
      accent: h.easterEgg ? '#ffd25a' : h.quote ? '#ffe0ac' : '#7fd4ff',
      blocks: h.quote ? [
        { text: h.quote, size: 62, weight: 700, serif: true, color: '#ffe9c4', gap: 10 },
        { text: h.from, size: 38, serif: true, color: '#b9cbea', gap: 26 },
        { text: h.text, size: 40, color: '#e6eeff' },
      ] : [
        { text: `${h.easterEgg ? '★ 彩蛋｜' : ''}${h.title}`, size: 56, weight: 700, color: '#ffffff' },
        { text: h.text, size: 42, color: '#e6eeff' },
      ],
      buttons: [{ id: 'close', label: '關閉' }],
    });
    placeInFront(p.group, camera, 1.15, -0.3);
    p.group.renderOrder = 20;
    cur.consolePanel.group.visible = false; // the two would overlap; back when this closes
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
    cur.consolePanel.group.visible = cur.showConsole;
  }

  function exit() {
    if (!cur) return;
    closeInfo();
    removeTitle();
    interaction.remove(cur.group);
    space.scene.remove(cur.group);
    disposeTree(cur.group);
    space.setPlace(null);
    cur = null;
  }

  return {
    enter,
    exit,
    preload,
    uploadLarge,
    showTitle,
    dims,
    showConsole(v) {
      if (!cur) return;
      cur.showConsole = v;
      cur.consolePanel.group.visible = v && !cur.info;
    },
    // Closes an open hotspot text; false if there was none.
    closeInfo() {
      if (!cur?.info) return false;
      closeInfo();
      return true;
    },
    get infoOpen() {
      return !!cur?.info;
    },
    get center() {
      return cur?.center;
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
      for (const e of cur.extras) e.update(age * 0.5);
      camera.getWorldPosition(eye);
      // Ring angle of the visitor (0 = start point).
      const at = Math.atan2(eye.x - cur.center.x, eye.z - cur.center.z);
      const off = Math.atan2(Math.sin(at - cur.station.rotation.y), Math.cos(at - cur.station.rotation.y));
      if (Math.abs(off) > 0.6) {
        closeInfo();
        cur.station.rotation.y = at;
        popIn(cur.consolePanel.group);
      }
      // Globes turn slowly enough that their pins stay easy to click.
      if (cur.hotspots.some((h) => h.onSurface)) cur.model.surface.rotation.y = cur.spinBase + age * 0.02 * (cur.body.retrograde ? -1 : 1);
      camera.getWorldQuaternion(eyeQ);
      cur.group.updateMatrixWorld(true);
      cur.model.surface.getWorldPosition(mid);
      const pulse = 1 + 0.14 * Math.sin(t * 3);
      for (const h of cur.hotspots) {
        h.pin.getWorldPosition(pos);
        const size = THREE.MathUtils.clamp(eye.distanceTo(pos) / 4.8, 0.6, 3);
        // Hidden while its spot is on the far side of the globe.
        if (h.onSurface) h.pin.visible = dirv.subVectors(eye, mid).dot(pos.sub(mid).normalize()) > cur.model.surfaceR * 1.05;
        h.upright.quaternion.copy(h.pin.getWorldQuaternion(q).invert()).multiply(eyeQ);
        h.zoom = THREE.MathUtils.lerp(h.zoom ?? 1, h.hot ? 1.25 : 1, 0.2);
        h.upright.scale.setScalar(h.zoom * size);
        h.halo.scale.setScalar(pulse);
      }
    },
  };
}

// Frees what a visit created: geometry and drawn text. Shared pictures (planet maps, glows)
// stay; the materials are small and share their compiled programs.
export function disposeTree(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [o.material].flat()) if (m?.isSpriteMaterial && m.map?.isCanvasTexture && !m.map.userData.shared) m.map.dispose(), m.dispose();
    o.userData.dispose?.();
  });
}
