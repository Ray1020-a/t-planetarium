import * as THREE from 'three';
import { makePanel } from '../ui/panel3d.js';
import { popIn } from '../ui/tween.js';
import { tourSteps, GUIDE_NAME, TOUR_MINUTES } from '../data/tour.js';

// Tutorial and automatic tour (story mode). Both speak through one 3D panel that works the
// same on desktop and in VR. While the tour runs, only its own panel can be clicked, so a
// stray click cannot break the story; stopping leaves the visitor where they are, in control.
//   app – hooks from main.js (camera, rig, movement and the mode functions)
export function createGuide(app) {
  const { camera, rig, interaction, path, scaleWalk, floorY, eyeHeight } = app;
  let kind = null; // 'tutorial' | 'tour' | null
  let run = 0; // changes when a guide stops, so old async work ends
  let panel = null, stopPop = null, target = null;
  let paused = false;
  let line = null; // { left, resolve } – the subtitle being shown
  let current = '';
  let watch = null; // tutorial: checks whether the visitor has done the step
  let walk = null;
  const pos = new THREE.Vector3(), dir = new THREE.Vector3(), goal = new THREE.Vector3(), ahead = new THREE.Vector3();
  const anchorPos = new THREE.Vector3();
  let anchorYaw = 0;
  let gliding = false;

  const yaw = () => (camera.getWorldDirection(dir), Math.atan2(dir.x, dir.z));
  const turned = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  // ---------- Panel ----------
  function aim() {
    camera.getWorldPosition(pos);
    anchorYaw = yaw();
    anchorPos.copy(pos);
    // Desktop: low in the current view, like subtitles. VR: a fixed comfortable angle.
    const pitch = app.isVR() ? -0.45 : THREE.MathUtils.clamp(Math.asin(dir.y) - 0.42, -1.3, 0.2);
    const d = 1.15;
    goal.set(Math.sin(anchorYaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(anchorYaw) * Math.cos(pitch)).multiplyScalar(d).add(pos);
  }
  function hidePanel() {
    if (target) interaction.remove(target), target.removeFromParent(), (target = null);
    if (!panel) return;
    stopPop?.();
    interaction.remove(panel.group);
    panel.group.removeFromParent();
    panel.group.userData.dispose();
    panel = null;
  }
  function showPanel(spec, onButton, fresh = false) {
    const keep = panel && !fresh ? panel.group.position.clone() : null;
    hidePanel();
    panel = makePanel({ width: 1.02, padding: 34, accent: '#ffd28a', ...spec });
    // Readable in front of anything nearby (three.js sorts by the innermost group first).
    panel.group.renderOrder = 60;
    panel.group.traverse((o) => o.userData.isPanel && (o.material.depthTest = false));
    if (keep) {
      // Same place as the last page, so the buttons don't move under the pointer.
      panel.group.position.copy(keep);
    } else {
      aim();
      gliding = false;
      panel.group.position.copy(goal);
      stopPop = popIn(panel.group, { from: 0.85 });
    }
    camera.getWorldPosition(pos);
    panel.group.lookAt(pos);
    app.scene().add(panel.group);
    for (const [id, hit] of Object.entries(panel.buttons)) interaction.add(hit, () => onButton(id));
  }
  // The panel stays put while the visitor aims at it, and glides back when they turn or walk away.
  function followPanel(dt) {
    if (!panel) return;
    camera.getWorldPosition(pos);
    if (turned(yaw(), anchorYaw) > 0.65 || pos.distanceTo(anchorPos) > 0.45) aim(), (gliding = true);
    if (gliding) {
      panel.group.position.lerp(goal, 1 - Math.exp(-dt * 6));
      if (panel.group.position.distanceTo(goal) < 0.01) gliding = false;
    }
    panel.group.lookAt(pos);
  }

  // ---------- Tutorial ----------
  function tutorialPages() {
    const vr = app.isVR();
    return [
      {
        title: '使用教學 1／4　看看四周',
        text: vr ? '轉動你的頭，看看天花板上的星空和星座。' : '移動滑鼠，看看天花板上的星空和星座。',
        watch() {
          const y0 = yaw();
          return () => turned(yaw(), y0) > 0.7;
        },
      },
      {
        title: '使用教學 2／4　走動',
        text: vr ? '把手把指向地板，出現圓圈後按扳機（食指鍵），就會瞬間移動過去。' : '按 W A S D 或方向鍵走路，按住 Shift 走快一點。',
        watch() {
          const p0 = rig.position.clone();
          return () => rig.position.distanceTo(p0) > 0.8;
        },
      },
      {
        title: '使用教學 3／4　點選',
        text: vr ? '用手把的光線指著前面發光的星星，按扳機點它。' : '把畫面中央的圓點對準前面發光的星星，按滑鼠左鍵。',
        star: true,
      },
      {
        title: '使用教學 4／4　攤位可以做什麼',
        text: '沿著地上的星軌走到協作坊。點天體打開介紹卡：〔測距〕量它有多遠，〔啟航〕飛過去近看。名牌下方可以和地球比大小。',
        extra: vr ? 'B 或 Y 鍵：回上一步　右手握把：音樂開關' : 'Q：回上一步　M：音樂開關　Esc：回開始畫面',
      },
    ];
  }
  function makeStar(onHit) {
    const star = new THREE.Group();
    star.name = 'tutorial-star';
    star.renderOrder = 59;
    star.add(
      new THREE.Mesh(new THREE.SphereGeometry(0.15, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, opacity: 0.25, depthTest: false, toneMapped: false })),
      new THREE.Mesh(new THREE.OctahedronGeometry(0.09), new THREE.MeshBasicMaterial({ color: 0xffd25a, transparent: true, depthTest: false, toneMapped: false }))
    );
    star.children[1].renderOrder = 1;
    star.userData.onHover = (on) => star.scale.setScalar(on ? 1.3 : 1);
    camera.getWorldPosition(pos);
    const a = yaw();
    star.position.set(pos.x + Math.sin(a) * 1.5, pos.y + 0.15, pos.z + Math.cos(a) * 1.5);
    app.scene().add(star);
    interaction.add(star, onHit);
    return star;
  }
  function tutorialPage(k) {
    const pages = tutorialPages();
    watch = null;
    if (k >= pages.length) return choose();
    const p = pages[k];
    showPanel(
      {
        blocks: [
          { text: p.title, size: 46, weight: 700, color: '#ffd28a', gap: 12 },
          { text: p.text, size: 42, color: '#ffffff' },
          ...(p.extra ? [{ text: p.extra, size: 36, color: '#bfe3ff' }] : []),
        ],
        buttons: [
          { id: 'guide-skip', label: '跳過教學' },
          { id: 'guide-next', label: '下一步', primary: true },
        ],
      },
      (id) => (id === 'guide-skip' ? choose() : tutorialPage(k + 1)),
      !!p.star // brought in front again, next to the star
    );
    if (p.star) target = makeStar(() => tutorialPage(k + 1));
    if (p.watch) {
      const done = p.watch();
      watch = () => done() && tutorialPage(k + 1);
    }
  }
  function choose(title = '準備好了！想怎麼參觀？') {
    watch = null;
    showPanel(
      {
        blocks: [
          { text: title, size: 48, weight: 700, color: '#ffd28a', gap: 12 },
          { text: `自動導覽：小星帶你走一趟故事，約 ${TOUR_MINUTES} 分鐘，隨時可以結束。`, size: 40, color: '#ffffff' },
          { text: '自由參觀：自己沿著星軌，到協作坊探索 22 個天體。', size: 40, color: '#ffffff' },
        ],
        buttons: [
          { id: 'guide-tour', label: '自動導覽', primary: true },
          { id: 'guide-free', label: '自由參觀' },
        ],
      },
      (id) => (id === 'guide-tour' ? startTour() : stop())
    );
  }
  function startTutorial() {
    stop();
    kind = 'tutorial';
    app.logger.begin('tutorial', '', 'guide');
    tutorialPage(0);
  }

  // ---------- Tour ----------
  function subtitle() {
    showPanel(
      {
        blocks: [
          { text: GUIDE_NAME, size: 36, weight: 700, color: '#ffd28a', gap: 8 },
          { text: current, size: 44, color: '#ffffff', gap: 14 },
          ...(app.isVR() ? [] : [{ text: '空白鍵：暫停　→：下一句', size: 32, color: '#9fb6e0', gap: 6 }]),
        ],
        buttons: [
          { id: 'guide-stop', label: '結束導覽', size: 36 },
          { id: 'guide-pause', label: paused ? '繼續' : '暫停', size: 36 },
          { id: 'guide-next', label: '下一句', size: 36, primary: true },
        ],
      },
      (id) => (id === 'guide-stop' ? stop() : id === 'guide-pause' ? setPaused(!paused) : next())
    );
  }
  function say(text) {
    current = text;
    subtitle();
    return new Promise((resolve) => (line = { left: 2.5 + text.length / 6, resolve })); // ~6 characters a second
  }
  function next() {
    const l = line;
    line = null;
    l?.resolve();
  }
  function setPaused(v) {
    if (kind !== 'tour' || paused === v) return;
    paused = v;
    if (line) subtitle();
  }

  // Trail position at arc length s.
  const cum = [0];
  for (let k = 1; k < path.length; k++) cum.push(cum[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
  function at(s) {
    const v = Math.min(Math.max(s, 0), cum[cum.length - 1]);
    const k = Math.max(1, cum.findIndex((c) => c >= v));
    const t = (v - cum[k - 1]) / (cum[k] - cum[k - 1] || 1);
    return { x: path[k - 1][0] + (path[k][0] - path[k - 1][0]) * t, z: path[k - 1][1] + (path[k][1] - path[k - 1][1]) * t };
  }
  let trailS = 0;
  const STAND_BACK = 1.5; // stop this far before a medallion, to look down at it
  const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion();
  function turnTo(point, k) {
    q0.copy(camera.quaternion);
    camera.lookAt(point);
    q1.copy(camera.quaternion);
    camera.quaternion.copy(q0).slerp(q1, k);
  }
  async function fadeTo(place) {
    await app.comfort.fadeOut(0.35);
    app.placeVisitor(place);
    await app.comfort.fadeIn(0.45);
  }
  // Desktop walks along the trail; VR and comfort mode fade instead (no smooth motion).
  async function goTrail(id) {
    const w = scaleWalk.find((m) => m.id === id);
    const to = w.s - STAND_BACK;
    const look = new THREE.Vector3(w.x, floorY + 0.05, w.z);
    if (app.isVR() || app.isComfort()) await fadeTo({ ...at(to), look });
    else await new Promise((resolve) => (walk = { from: trailS, to, t: 0, sec: Math.abs(to - trailS) / 1.7, settle: 0, look, resolve }));
    trailS = to;
  }
  function updateWalk(dt) {
    if (!walk || paused) return;
    const w = walk;
    w.t += dt;
    const p = Math.min(1, w.t / w.sec);
    const s = w.from + (w.to - w.from) * (p * p * (3 - 2 * p));
    const here = at(s);
    rig.position.set(here.x, floorY, here.z);
    rig.updateMatrixWorld(true);
    const a = at(s + 2.5);
    turnTo(w.to - s < 1.5 ? w.look : ahead.set(a.x, floorY + eyeHeight - 0.15, a.z), 1 - Math.exp(-dt * 2.5));
    if (p >= 1 && (w.settle += dt) > 1) (walk = null), w.resolve();
  }

  // Performs one step's action. Returns an undo for things that should not stay.
  async function act(a) {
    let undo = null;
    if (a.lobby) {
      // A little way down the trail, looking back up at the Sun.
      const sun = scaleWalk.find((m) => m.id === 'sun');
      trailS = 2.4;
      await fadeTo({ ...at(trailS), look: new THREE.Vector3(sun.x, floorY + 2.0, sun.z) });
    }
    if (a.trail) await goTrail(a.trail);
    if (a.booth) {
      await fadeTo(app.boothView(a.booth, a.card));
      if (a.card) app.openCard(a.booth);
      if (a.compare) app.compare(a.booth), (undo = () => app.compare(a.booth));
    }
    if (a.measure) await app.startMeasure(a.measure);
    if (a.log) app.logScale();
    if (a.voyage) await app.startVoyage(a.voyage);
    if (a.home) await app.returnHome(a.home);
    if (app.mode() === 'school') app.holdVisitor();
    app.hideModePanels(true);
    return undo;
  }
  // (first, last: only part of the story, for automated tests)
  async function startTour(first = 0, last = Infinity) {
    stop();
    const me = ++run;
    kind = 'tour';
    app.logger.begin('tour', '', 'guide');
    interaction.setFilter((o) => {
      for (let p = o; p; p = p.parent) if (panel && p === panel.group) return true;
      return false;
    });
    app.holdVisitor();
    app.closeCard();
    for (const step of tourSteps(app.bodies).slice(first, last)) {
      hidePanel();
      const undo = await act(step.act);
      if (me !== run) {
        // Stopped while moving: act() has just taken control again, so give it back.
        undo?.();
        if (kind !== 'tour') app.releaseVisitor();
        return;
      }
      for (const text of step.say) {
        await say(text);
        if (me !== run) return undo?.();
      }
      undo?.();
      app.closeCard();
    }
    stop();
    kind = 'tutorial'; // the closing choice is an ordinary panel
    choose('導覽結束！接下來想怎麼參觀？');
  }

  // Ends whatever is running and hands control back.
  function stop() {
    const was = kind;
    run++;
    kind = null;
    watch = null;
    paused = false;
    hidePanel();
    next();
    if (walk) walk.resolve(), (walk = null);
    interaction.setFilter(null);
    if (was) app.logger.end('guide');
    if (was === 'tour') app.releaseVisitor();
  }

  window.addEventListener('keydown', (e) => {
    if (kind !== 'tour' || !app.hasFocus() || e.repeat) return;
    if (e.code === 'Space') e.preventDefault(), setPaused(!paused);
    if (e.code === 'ArrowRight') next();
  });

  return {
    startTutorial,
    startTour,
    stop,
    setPaused,
    get kind() {
      return kind;
    },
    get paused() {
      return paused;
    },
    get text() {
      return line ? current : '';
    },
    update(dt) {
      updateWalk(dt);
      followPanel(dt);
      watch?.();
      if (line && !paused && (line.left -= dt) <= 0) next();
    },
  };
}
