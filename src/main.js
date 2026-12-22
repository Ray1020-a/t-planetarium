import * as THREE from 'three';
import sceneConfig from './config/scene.json';
import layout from './config/layout.json';
import walkMap from './config/walk-map.json';
import decorLayout from './config/decor-layout.json';
import boothLayout from './config/booth-layout.json';
import decorFit from './config/decor-fit.json';
import decorContent from './data/decor.json';
import bodies from './data/bodies.json';
import culture from './data/culture.json';
import { loadFonts, makeLabelSprite } from './ui/canvasText.js';
import { texturesReady, isStandalone } from './scene/textures.js';
import { createBloom } from './scene/bloom.js';
import { makeBodyModel } from './booths/bodyModels.js';
import { loadSchool } from './scene/loadSchool.js';
import { applyHiddenNodes } from './scene/hiddenNodes.js';
import { createFloorMap } from './scene/floorMap.js';
import { applyPlanetariumLighting } from './scene/planetariumLighting.js';
import { mergeStatic } from './scene/mergeStatic.js';
import { buildDecor } from './scene/decor/buildDecor.js';
import { applyExhibitEnvironment } from './scene/decor/fixtures.js';
import { tween, popIn, updateTweens, easeInOut } from './ui/tween.js';
import { buildBooths } from './booths/buildBooths.js';
import { makeIntroCard } from './booths/introCard.js';
import { createMeasureMode } from './modes/measure.js';
import { createSpaceScene } from './modes/space.js';
import { createVoyageMode } from './modes/voyage.js';
import { createExploreMode, disposeTree } from './modes/explore.js';
import { measureKm } from './data/bodyMath.js';
import { createDesktopControls } from './ui/desktopControls.js';
import { createInteraction } from './ui/interaction.js';
import { createDebugPanel } from './ui/debugPanel.js';
import { placeInFront } from './ui/panel3d.js';
import { setupXR } from './xr/setupXR.js';
import { createComfort, createSchoolFader } from './xr/comfort.js';
import { createBgm } from './audio/bgm.js';
import { createSfx } from './audio/sfx.js';
import { createGuide } from './guide/guide.js';
import { createLogger, ID_PATTERN } from './logging/logger.js';

const params = new URLSearchParams(location.search);
const fitMode = params.has('fit'); // offline: measure decor against the model (scripts/fit-decor.mjs)
const auditMode = params.has('audit');
const testMode = params.has('test'); // automated flow test: manual time stepping (scripts/e2e.mjs)
const xrEmu = params.has('xremu'); // WebXR emulation (IWER, Quest 3) for testing VR without a headset
const shotMode = params.has('shot') || fitMode || testMode; // headless: no overlays
const keepNodes = fitMode || auditMode || params.has('nomerge'); // tools need the original nodes
const $ = (id) => document.getElementById(id);
if (shotMode) document.body.classList.add('shot');

// ---------- Renderer, scenes, player rig ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: shotMode });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
$('app').appendChild(renderer.domElement);

const school = new THREE.Scene();
const space = createSpaceScene();
let activeScene = school;
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 2000);
const rig = new THREE.Group();
rig.name = 'player-rig';
rig.add(camera);
school.add(rig);
const floorMap = createFloorMap(layout, walkMap);
const floorY = floorMap.floorY;
const eyeHeight = sceneConfig.eyeHeight;
camera.position.set(0, eyeHeight, 0);
rig.position.set(decorLayout.spawn.x, floorY, decorLayout.spawn.z);
camera.lookAt(decorLayout.spawn.lookAt[0], floorY + eyeHeight, decorLayout.spawn.lookAt[1]);

if (xrEmu) {
  const { XRDevice, metaQuest3 } = await import('iwer');
  const device = new XRDevice(metaQuest3);
  device.installRuntime({ forceInstall: true });
  device.stereoEnabled = true;
  window.__xrDevice = device;
}
setupXR({ renderer, camera, eyeHeight });
const debugPanel = createDebugPanel(renderer, () => activeScene);
const schoolWalk = (x, z) => floorMap.isWalkable(x, z) && !booths?.blocks(x, z) && !decor?.blocks(x, z);
// Standing somewhere too tight (the end of the guided trail, beside a shelf): slide out of it.
schoolWalk.rescue = (x, z) => floorMap.nearestFree(x, z, schoolWalk);
const desktop = createDesktopControls({ camera, rig, domElement: renderer.domElement, walkable: schoolWalk, speed: sceneConfig.walkSpeed });
const interaction = createInteraction({ renderer, camera, rig, desktop, getScene: () => activeScene, crosshair: $('crosshair'), onBack: () => goBack(), onFeedback: (kind) => sound(kind) });
const schoolTeleport = { floorY, test: (p) => schoolWalk(p.x, p.z) };
interaction.setTeleport(schoolTeleport);
const comfort = createComfort(camera);
const logger = createLogger();
let comfortMode = false;
const sfx = createSfx({ level: () => (bgm.muted ? 0 : 0.35 + bgm.volume * 0.9) });
const sound = (name) => !shotMode && sfx.play(name);

function switchScene(target) {
  if (activeScene === target) return;
  target.add(rig);
  activeScene = target;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Turn the visitor toward a world point. Desktop: aim the camera. VR: only when the
// visitor is not moving (after a fade), by rotating the rig around the head.
function faceTowards(point) {
  if (renderer.xr.isPresenting) {
    const head = camera.getWorldPosition(new THREE.Vector3());
    const dir = camera.getWorldDirection(new THREE.Vector3());
    rig.rotation.y += Math.atan2(point.x - head.x, point.z - head.z) - Math.atan2(dir.x, dir.z);
    rig.updateMatrixWorld(true);
    interaction.teleportTo(new THREE.Vector3(head.x, rig.position.y, head.z));
  } else {
    camera.lookAt(point);
  }
}

// ---------- App state ----------
let decor = null, booths = null, measure = null, voyage = null, explore = null, schoolFader = null;
let card = null; // { id, panel }
let busy = false; // during scripted transitions
let nearBooth = null;
let mode = 'school'; // school | measure | voyage | explore
let voyageContent = null;
const bodyName = (id) => bodies.bodies.find((b) => b.id === id)?.name || id;

function toast(text) {
  const el = $('toast');
  el.textContent = text;
  el.style.display = 'block';
  clearTimeout(toast.t);
  toast.t = setTimeout(() => (el.style.display = 'none'), 2500);
}

// Intro card, beside the booth and turned slightly toward the visitor. One at a time.
function closeCard() {
  if (!card) return;
  const g = card.panel.group;
  interaction.remove(g);
  card.stopPop();
  tween(0.16, (e) => g.scale.setScalar(Math.max(1e-3, 1 - e)), {
    done() {
      g.parent?.remove(g);
      g.userData.dispose?.();
    },
  });
  logger.end('card');
  card = null;
}
function openCard(id) {
  if (busy || mode !== 'school') return;
  const same = card?.id === id;
  closeCard();
  if (same) return; // clicking the same body again closes its card
  explore.preload(id); // large maps, in case the visitor flies there
  const panel = makeIntroCard(bodies.bodies.find((x) => x.id === id), bodies);
  // Left of the booth, or right where a column/wall is in the way (plan-booths: cardSide).
  const booth = booths.booths.get(id);
  const bg = booth.group;
  const side = booth.place.cardSide ?? -1;
  // Beside the model, turned to face someone standing at the booth's viewing distance.
  // Top edge at a fixed height, so tall cards stay inside the view.
  panel.group.position.set(0.78 * side, 1.84 - panel.height / 2, 0.1);
  panel.group.rotation.y = -Math.atan2(0.78, sceneConfig.booths.viewDistance - 0.1) * side;
  bg.add(panel.group);
  interaction.add(panel.buttons.measure, () => startMeasure(id));
  interaction.add(panel.buttons.voyage, () => startVoyage(id));
  interaction.add(panel.buttons.close, closeCard);
  card = { id, panel };
  turnToCard();
  card.stopPop = popIn(panel.group);
  logger.begin('card', bodyName(id), 'card');
}

// Desktop: turns the view just enough to show the body and its card together. Never in VR,
// where only the visitor's own head turns the view.
function turnToCard() {
  if (renderer.xr.isPresenting || guide.kind === 'tour') return;
  const { group, width, height } = card.panel;
  group.updateWorldMatrix(true, false);
  camera.updateMatrixWorld();
  const eye = camera.getWorldPosition(new THREE.Vector3());
  const now = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
  const angles = (p) => {
    const d = p.sub(eye);
    const yaw = Math.atan2(-d.x, -d.z) - now.y;
    return [Math.atan2(Math.sin(yaw), Math.cos(yaw)), Math.atan2(d.y, Math.hypot(d.x, d.z)) - now.x];
  };
  const pts = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([x, y]) => angles(group.localToWorld(new THREE.Vector3((x * width) / 2, (y * height) / 2, 0))));
  const model = booths.booths.get(card.id).holder.getWorldPosition(new THREE.Vector3());
  const fit = (k, half) => {
    const lo = Math.min(...pts.map((p) => p[k])), hi = Math.max(...pts.map((p) => p[k]));
    const turn = hi - lo > 2 * half ? (lo + hi) / 2 : hi > half ? hi - half : lo < -half ? lo + half : 0;
    return turn;
  };
  const vHalf = THREE.MathUtils.degToRad(camera.fov / 2);
  const hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
  let yaw = fit(0, hHalf * 0.9);
  // Not so far that the body itself leaves the view.
  const m = angles(model)[0];
  yaw = THREE.MathUtils.clamp(yaw, m - hHalf * 0.86, m + hHalf * 0.86);
  const pitch = fit(1, vHalf * 0.92);
  if (Math.abs(yaw) + Math.abs(pitch) < 0.02) return;
  let last = 0;
  const e = new THREE.Euler(0, 0, 0, 'YXZ');
  // Adds small steps to wherever the mouse is looking meanwhile.
  tween(0.55, (p) => {
    e.setFromQuaternion(camera.quaternion);
    e.y += yaw * (p - last);
    e.x += pitch * (p - last);
    last = p;
    camera.quaternion.setFromEuler(e);
  }, { ease: easeInOut });
}

// Moves the visitor (only ever while the view is black).
function placeVisitor({ x, z, look }) {
  rig.rotation.y = 0;
  rig.position.set(x, floorY, z);
  rig.updateMatrixWorld(true);
  // VR: put the head there, not the centre of the play area (the visitor may have stepped away from it).
  if (renderer.xr.isPresenting) interaction.teleportTo(new THREE.Vector3(x, floorY, z)), rig.updateMatrixWorld(true);
  else camera.rotation.set(0, 0, 0);
  faceTowards(look);
  booths?.cull(x, z);
}
// Clicks a button inside one booth (its card or its compare button).
function clickIn(boothId, buttonId) {
  const g = booths.booths.get(boothId).group;
  const inside = (o) => {
    for (let p = o; p; p = p.parent) if (p === g) return true;
    return false;
  };
  return interaction.clickWhere((o) => o.userData.buttonId === buttonId && inside(o));
}
// The booths and decor would stand in front of the measure line.
function showExhibits(v) {
  booths.group.visible = v;
  decor.group.visible = v;
}
async function startMeasure(id) {
  if (busy) return;
  busy = true;
  closeCard();
  mode = 'measure';
  logger.begin('measure', bodyName(id), 'measure');
  interaction.setEnabled(false);
  interaction.setTeleport(null); // the measure scene is read from one place
  await comfort.fadeOut(0.25);
  showExhibits(false);
  placeVisitor(measure.viewpoint());
  measure.start(id);
  await comfort.fadeIn(0.35);
  interaction.setEnabled(true);
  busy = false;
}
async function endMeasure(id) {
  if (busy) return;
  busy = true;
  logger.end('measure');
  interaction.setEnabled(false);
  await comfort.fadeOut(0.25);
  showExhibits(true);
  measure.end(); // the walls keep fading in while the view returns
  placeVisitor(booths.viewpoint(id));
  interaction.setTeleport(schoolTeleport);
  await comfort.fadeIn(0.35);
  mode = 'school';
  interaction.setEnabled(true);
  busy = false;
}

// App time (seconds) drives every wait, so automated tests can step time by hand.
let appTime = 0;
const waiters = [];
const wait = (sec) => new Promise((r) => waiters.push({ at: appTime + sec, r }));

async function countdown() {
  for (let n = sceneConfig.voyage.countdownSeconds; n >= 1; n--) {
    sound('count');
    const s = new THREE.Group();
    const num = makeLabelSprite(String(n), 0.6, { glow: '#ff9a3d', color: '#ffe3a3', size: 200 });
    const cap = makeLabelSprite('啟航倒數', 0.16, { glow: '#7a3d00', color: '#ffe3a3' });
    cap.position.y = 0.36;
    s.add(num, cap);
    for (const o of s.children) (o.material.depthTest = false), (o.renderOrder = 20);
    placeInFront(s, camera, 1.8, 0);
    activeScene.add(s);
    popIn(num, { sec: 0.3, from: 0.3 });
    const stop = tween(0.25, (e) => (num.material.opacity = 1 - e), { delay: 0.72 });
    await wait(1);
    stop();
    activeScene.remove(s);
    for (const o of s.children) o.material.map.dispose(), o.material.dispose();
  }
}

async function startVoyage(id) {
  if (busy) return;
  busy = true;
  closeCard();
  const name = bodyName(id);
  const fromMeasure = measure.active;
  if (fromMeasure) logger.end('measure');
  logger.begin('voyage', name, 'voyage');
  mode = 'voyage';
  interaction.setEnabled(false);
  desktop.setWalkable(null);
  // The destination is built before departure, at the end of the flight path, so it
  // grows ahead during the flight.
  explore.preload(id);
  const { Rp } = explore.dims(id);
  const segs = voyage.planSegments(measureKm(bodies.bodies.find((b) => b.id === id), bodies.constants));
  const endZ = comfortMode ? 0 : -segs.length * sceneConfig.voyage.segmentLength;
  const center = new THREE.Vector3(0, sceneConfig.explore.eyeToCenter, endZ - Rp);

  if (comfortMode) {
    await comfort.fadeOut(0.5);
    if (fromMeasure) await measure.end({ instant: true });
    showExhibits(true);
    explore.uploadLarge(id);
    switchScene(space.scene);
    const pose = explore.enter(id, center);
    rig.rotation.y = 0;
    rig.position.copy(pose.spawn);
    if (!renderer.xr.isPresenting) camera.rotation.set(0, 0, 0);
    await comfort.fadeIn(0.5);
  } else {
    if (!fromMeasure) schoolFader.to(sceneConfig.measure.wallOpacity, 1.5);
    await countdown();
    await comfort.fadeOut(0.3);
    if (fromMeasure) await measure.end({ instant: true });
    showExhibits(true);
    explore.uploadLarge(id);
    switchScene(space.scene);
    if (!renderer.xr.isPresenting) camera.rotation.set(0, 0, 0);
    const pose = explore.enter(id, center);
    const flying = voyage.fly({ targetId: id });
    sound('launch');
    await comfort.fadeIn(0.3);
    const { content } = await flying;
    voyageContent = content;
    rig.position.copy(pose.spawn);
    comfort.fadeIn(0.3); // only visible if the flight was skipped
  }
  schoolFader.to(1, 0.01);
  logger.end('voyage');
  logger.begin('explore', name, 'explore');
  mode = 'explore';
  sound('arrive');
  explore.showTitle();
  interaction.setEnabled(true);
  busy = false;
}

async function returnHome(id) {
  if (busy) return;
  busy = true;
  logger.end('explore');
  interaction.setEnabled(false);
  desktop.setWalkable(null);
  mode = 'voyage';
  explore.exit();
  if (voyageContent) space.scene.remove(voyageContent), disposeTree(voyageContent), (voyageContent = null);
  if (!comfortMode) {
    await comfort.fadeOut(0.3);
    if (!renderer.xr.isPresenting) camera.rotation.set(0, 0, 0);
    const flying = voyage.fly({ targetId: id, reverse: true });
    sound('launch');
    await comfort.fadeIn(0.3);
    const { content } = await flying;
    space.scene.remove(content);
    disposeTree(content);
  }
  await comfort.fadeOut(0.4);
  // Back in front of the booth we left from.
  switchScene(school);
  placeVisitor(booths.viewpoint(id));
  interaction.setTeleport(schoolTeleport);
  desktop.setWalkable(schoolWalk);
  await comfort.fadeIn(0.5);
  mode = 'school';
  interaction.setEnabled(true);
  busy = false;
}

// Jump to another circle on the viewing platform, facing the body on arrival.
async function jumpTo(point) {
  if (busy) return;
  busy = true;
  sound('step');
  await comfort.fadeOut(0.15);
  interaction.teleportTo(point);
  rig.updateMatrixWorld(true);
  faceTowards(new THREE.Vector3(explore.center.x, point.y + eyeHeight, explore.center.z));
  await comfort.fadeIn(0.2);
  busy = false;
}

// One "back" for every situation (Q on desktop, B / Y in VR): skip a flight, close what is
// open, or leave the current mode.
async function goBack() {
  if (guide.kind === 'tour') return guide.stop(); // also between two sentences, when there is no panel
  if (voyage?.active) {
    await comfort.fadeOut(0.2);
    return voyage.skip();
  }
  if (busy) return;
  if (card || mode !== 'school') sound('close');
  if (mode === 'explore') return explore.closeInfo() || returnHome(explore.id);
  if (mode === 'measure') return endMeasure(measure.id);
  if (card) return closeCard();
  if (nearBooth) booths.booths.get(nearBooth).setCompare(false);
}
// What can be done right now (desktop, bottom left).
function updateHint() {
  let text = '';
  if (guide.kind === 'tour') text = guide.paused ? '導覽暫停中　空白鍵 繼續　Q 結束導覽' : '自動導覽中　空白鍵 暫停　→ 下一句　Q 結束導覽';
  else if (guide.kind) text = '';
  else if (voyage?.active) text = 'Q 略過飛行';
  else if (busy) text = '';
  else if (mode === 'explore') text = explore.infoOpen ? 'Q 關閉說明' : '點黃色光點看說明　A／D 沿平台走　Q 返航';
  else if (mode === 'measure') text = 'Q 結束測距';
  else if (card) text = '點〔測距〕或〔啟航〕　Q 關閉介紹卡';
  else if (nearBooth) text = '點天體或名牌看介紹卡';
  else text = 'W A S D 走動　沿著星軌到協作坊　Esc 選單';
  if (text !== updateHint.last) $('hint').textContent = updateHint.last = text;
}

// ---------- Tutorial, automatic tour and music ----------
const guide = createGuide({
  bodies,
  camera,
  rig,
  interaction,
  comfort,
  logger,
  path: decorLayout.path,
  scaleWalk: decorLayout.scaleWalk,
  floorY,
  eyeHeight,
  scene: () => activeScene,
  mode: () => mode,
  isVR: () => renderer.xr.isPresenting,
  isComfort: () => comfortMode,
  hasFocus: () => desktop.isLocked || testMode,
  placeVisitor,
  // With a card open, look between the model and the card.
  boothView(id, withCard) {
    const v = booths.viewpoint(id);
    const { group, place } = booths.booths.get(id);
    if (withCard) v.look.add(new THREE.Vector3(0.36 * (place.cardSide ?? -1), 0, 0).applyQuaternion(group.quaternion));
    return v;
  },
  openCard,
  closeCard,
  compare: (id) => clickIn(id, 'compare'),
  startMeasure,
  logScale: () => measure.setScale('log'),
  startVoyage,
  returnHome,
  // The tour moves the visitor; the mode panels would sit behind its subtitles.
  holdVisitor() {
    desktop.setWalkable(null);
    interaction.setTeleport(null);
  },
  hideModePanels(on) {
    measure.showPanel(!on);
    explore.showConsole(!on);
  },
  releaseVisitor() {
    this.hideModePanels(false);
    if (mode === 'measure') return desktop.setWalkable(schoolWalk); // teleporting returns with 〔結束測距〕
    if (mode === 'explore') return; // the platform has its own movement rules
    interaction.setTeleport(schoolTeleport);
    desktop.setWalkable(schoolWalk);
  },
});
const bgm = createBgm({
  keepPlaying: () => renderer.xr.isPresenting, // the page itself may count as hidden in VR
  onChange() {
    $('volume').value = bgm.volume;
    $('mute').textContent = `音樂：${bgm.muted ? '關' : '開'}`;
    $('music-credit').textContent = bgm.credit;
  },
});
window.__bgm = bgm; // read by scripts/check-music.mjs
$('mute').addEventListener('click', () => bgm.toggle());
$('volume').addEventListener('input', (e) => (bgm.volume = Number(e.target.value)));
// Browsers allow sound only after a gesture: start on the first one, retry on later ones.
if (!shotMode) for (const ev of ['pointerdown', 'keydown']) window.addEventListener(ev, () => bgm.start());
for (const c of interaction.controllers) c.addEventListener('selectstart', () => bgm.start());
const toggleMusic = () => toast(`音樂：${bgm.toggle() ? '關' : '開'}`);

// Starts the chosen way to visit: for a new participant, or when another way was picked.
let pendingWay = true;
for (const r of document.querySelectorAll('input[name=way]')) r.addEventListener('change', () => (pendingWay = true));
async function launchWay() {
  if (!pendingWay) return guide.setPaused(false);
  pendingWay = false;
  guide.stop();
  await wait(0.6); // VR: the headset pose arrives a few frames after the session starts
  while (busy) await wait(0.2);
  if (measure.active) await endMeasure(measure.id);
  if (explore.active) {
    const c = comfortMode;
    comfortMode = true; // straight back, no flight
    await returnHome(explore.id);
    comfortMode = c;
  }
  closeCard();
  const [lx, lz] = decorLayout.spawn.lookAt;
  placeVisitor({ ...decorLayout.spawn, look: new THREE.Vector3(lx, floorY + eyeHeight, lz) });
  const way = document.querySelector('input[name=way]:checked').value;
  if (way === 'tutorial') guide.startTutorial();
  else if (way === 'tour') guide.startTour();
  if (!desktop.isLocked && !renderer.xr.isPresenting) guide.setPaused(true);
}

// ---------- Start screen: participant ID, comfort mode, CSV export ----------
function refreshStart() {
  $('log-count').textContent = logger.count();
  const id = $('pid').value.trim();
  const ok = ID_PATTERN.test(id);
  document.body.classList.toggle('no-vr-yet', !ok);
  $('go').disabled = !ok;
  $('pid-error').textContent = id && !ok ? '格式：V 或 D 加兩位數字，例如 V01、D01' : '';
}
function beginVisit() {
  const id = $('pid').value.trim().toUpperCase();
  if (!ID_PATTERN.test(id)) return false;
  if (logger.participant?.id !== id) {
    logger.finish();
    logger.start(id);
    pendingWay = true;
  }
  bgm.start();
  comfortMode = $('comfort').checked;
  return true;
}
$('pid').addEventListener('input', refreshStart);
$('start').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!beginVisit()) return;
  if (logger.participant.group === 'VR 組') toast('這是 VR 組編號：要用 VR 請按 ENTER VR');
  desktop.lock();
});
$('export').addEventListener('click', () => logger.download());
$('clear').addEventListener('click', () => {
  if (confirm('確定要清除這台電腦上所有參觀紀錄嗎？（建議先匯出 CSV）')) logger.clear(), refreshStart();
});
// Browsers refuse to lock the mouse again for about a second after Esc: try once more.
let lockRetry = 0;
document.addEventListener('pointerlockerror', () => {
  if (Date.now() - lockRetry < 4000) return toast('滑鼠鎖定失敗，請再按一次「開始參觀」');
  lockRetry = Date.now();
  setTimeout(() => !desktop.isLocked && desktop.lock(), 1300);
});
desktop.controls.addEventListener('lock', () => {
  $('start').style.display = 'none';
  document.body.classList.add('locked');
  launchWay();
});
desktop.controls.addEventListener('unlock', () => {
  document.body.classList.remove('locked');
  guide.setPaused(true);
  if (!renderer.xr.isPresenting && !shotMode) {
    $('start').style.display = 'block';
    refreshStart();
  }
});
renderer.xr.addEventListener('sessionstart', () => {
  beginVisit();
  $('start').style.display = 'none';
  pendingWay = true;
  launchWay();
});
renderer.xr.addEventListener('sessionend', () => {
  guide.stop();
  logger.finish();
  $('start').style.display = 'block';
  refreshStart();
});
window.addEventListener('keydown', (e) => {
  if (e.code === 'KeyM' && desktop.isLocked) toggleMusic();
  if (e.code === 'KeyQ' && desktop.isLocked && !e.repeat) goBack();
  if (e.code === 'KeyC' && desktop.isLocked) {
    comfortMode = !comfortMode;
    $('comfort').checked = comfortMode;
    toast(`舒適模式：${comfortMode ? '開（啟航改為淡出淡入直接傳送）' : '關'}`);
  }
});
window.addEventListener('pagehide', () => logger.finish());

// VR: the left grip toggles the performance panel on the left controller, the right grip the music.
for (const c of interaction.controllers) {
  c.addEventListener('connected', (e) => e.data.handedness === 'left' && c.add(debugPanel.vrPanel));
  c.userData.onSqueeze = (ctrl) => (ctrl.userData.handedness === 'left' ? debugPanel.toggleVR() : toggleMusic());
}

// ---------- Frame loop ----------
const headPos = new THREE.Vector3();
function tick(dt) {
  appTime += dt;
  for (let k = waiters.length - 1; k >= 0; k--) if (waiters[k].at <= appTime) waiters.splice(k, 1)[0].r();
  const t = params.has('t') ? Number(params.get('t')) : appTime;
  if (mode === 'school' || mode === 'explore') desktop.update(dt);
  updateTweens(dt);
  comfort.update(dt);
  schoolFader?.update(dt);
  decor?.update(t);
  booths?.update(t);
  measure?.update(t);
  voyage?.update(dt, t);
  explore?.update(t);
  guide.update(dt);
  camera.getWorldPosition(headPos);
  if (activeScene === school) booths?.cull(headPos.x, headPos.z);
  if (activeScene === space.scene) space.backdrop.update(t, headPos);
  interaction.update();
  trackBooth();
  // Walking away closes the card (it can no longer be read from there).
  if (card && mode === 'school' && !guide.kind) {
    const g = booths.booths.get(card.id).group.position;
    const d = Math.hypot(headPos.x - g.x, headPos.z - g.z);
    card.near = Math.min(card.near ?? Infinity, d);
    if (d > Math.max(sceneConfig.booths.cardLeaveDistance, card.near + 0.8)) closeCard();
  }
  updateHint();
}
// Dwell time per booth: the visitor stands in the zone in front of it (0.2–1.4 m out,
// within 0.9 m sideways). Behind a booth doesn't count (rows are only 1.45 m apart).
function trackBooth() {
  let best = null;
  if (booths && mode === 'school') {
    let bd = Infinity;
    for (const [id, b] of booths.booths) {
      const dx = headPos.x - b.group.position.x, dz = headPos.z - b.group.position.z;
      const f = b.place.face;
      const out = dx * Math.cos(f) + dz * Math.sin(f);
      const side = Math.abs(-dx * Math.sin(f) + dz * Math.cos(f));
      if (out > 0.2 && out < 1.4 && side < 0.9 && out + side < bd) (bd = out + side), (best = id);
    }
  }
  if (best === nearBooth) return;
  if (nearBooth) logger.end('booth');
  if (nearBooth && mode === 'school' && !guide.kind) booths.booths.get(nearBooth).setCompare(false);
  nearBooth = best;
  if (best) logger.begin('booth', bodyName(best), 'booth');
}

// Draws the scene, then the glow of bright things (not in VR or on a headset: too costly).
renderer.info.autoReset = false; // count the whole frame, glow included
const bloom = isStandalone || params.has('nobloom') ? null : createBloom(renderer);
let bloomOn = true;
function drawFrame() {
  renderer.info.reset();
  renderer.render(activeScene, camera);
  if (bloom && bloomOn && !renderer.xr.isPresenting) bloom.render(...(activeScene === space.scene ? sceneConfig.bloom.space : sceneConfig.bloom.school));
}
// A computer that can't keep up first loses the glow, then the extra resolution.
let slow = 0;
function adaptQuality(dt) {
  if (shotMode || renderer.xr.isPresenting || document.hidden || !desktop.isLocked || busy) return;
  slow = Math.max(0, slow + (dt > 1 / 40 ? dt : -dt));
  if (slow < 3) return;
  slow = 0;
  if (bloomOn && bloom) bloomOn = false;
  else if (renderer.getPixelRatio() > 1) renderer.setPixelRatio(1);
}

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  if (!testMode) tick(dt);
  drawFrame();
  debugPanel.update();
  adaptQuality(dt);
});

// ---------- Load ----------
// Draws everything in a scene once, off screen, whatever the view: sends all geometry to the
// graphics card, so the first look around doesn't stutter.
function warmUp(scene) {
  const target = new THREE.WebGLRenderTarget(32, 32);
  const culled = [];
  scene.traverse((o) => o.frustumCulled && (culled.push(o), (o.frustumCulled = false)));
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  renderer.setRenderTarget(null);
  for (const o of culled) o.frustumCulled = true;
  target.dispose();
}
try {
  const fontsReady = loadFonts();
  const root = await loadSchool(sceneConfig.model, (f) => ($('loading').textContent = `載入校園模型中… ${Math.round(f * 100)}%`));
  school.add(root);
  const hidden = applyHiddenNodes(root, sceneConfig.hiddenNodes);
  const lit = applyPlanetariumLighting({ root, scene: school, renderer, floorMap, venueRoom: sceneConfig.venueRoom, cfg: { ...sceneConfig.lighting, gridAngle: layout.gridAngle } });
  await fontsReady;
  const fit = fitMode ? {} : decorFit;
  applyExhibitEnvironment(renderer);
  decor = buildDecor(decorLayout, decorContent, bodies, fit);
  school.add(decor.group);
  booths = buildBooths({
    canStand: schoolWalk,
    boothLayout,
    bodies,
    cfg: sceneConfig.booths,
    interaction,
    fit,
    onOpen: openCard,
    onCompare: (id, on) => on && logger.event('compare', bodyName(id)),
  });
  school.add(booths.group);

  if (fitMode || auditMode) {
    const { fitDecor, auditDecor } = await import('./tools/fitDecor.js');
    const all = { fitItems: [...decor.fitItems, ...booths.fitItems] };
    if (fitMode) window.__fit = fitDecor({ root, decor: all, decorLayout });
    if (auditMode) window.__audit = auditDecor({ root, decor: all, decorLayout });
  }
  const merged = keepNodes ? null : mergeStatic(root);
  if (!keepNodes) booths.instance();
  schoolFader = createSchoolFader(root);
  measure = createMeasureMode({
    scene: school,
    camera,
    boothLayout,
    bodies,
    cfg: sceneConfig.measure,
    interaction,
    schoolFader,
    onVoyage: startVoyage,
    onEnd: endMeasure,
  });
  voyage = createVoyageMode({ space, camera, rig, bodies, cfg: sceneConfig.voyage, comfort });
  explore = createExploreMode({
    space,
    camera,
    rig,
    bodies,
    cfg: sceneConfig.explore,
    interaction,
    desktop,
    onReturn: returnHome,
    onSpot: jumpTo,
    culture: culture.items,
    upload: (t) => renderer.initTexture(t),
    isQuiet: () => guide.kind === 'tour',
    onHotspot: (id, title) => logger.event('hotspot', `${bodyName(id)}／${title}`),
  });

  $('loading').textContent = '載入天體貼圖中…';
  await texturesReady();
  // Upload textures and compile shaders now, so the first look around and the first wall
  // fade don't stutter.
  if (!keepNodes) {
    const seen = new Set();
    school.traverse((o) => {
      for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture && v.image && !seen.has(v)) seen.add(v), renderer.initTexture(v);
    });
    schoolFader.set(sceneConfig.measure.wallOpacity);
    renderer.compile(school, camera);
    schoolFader.set(1);
    renderer.compile(school, camera);
    warmUp(school);
    // One of each kind of body, so the first flight doesn't stop to compile. The materials
    // are kept: that is what keeps their programs ready.
    const samples = new THREE.Group();
    for (const id of ['earth', 'moon', 'mercury', 'saturn', 'sun', 'sirius', 'ceres', 'halley', 'kuiper', 'voyager1', 'galactic-center', 'lmc', 'andromeda']) samples.add(makeBodyModel(bodies.bodies.find((b) => b.id === id), 1.1, { lit: true }).object);
    space.scene.add(samples);
    renderer.compile(space.scene, camera);
    warmUp(space.scene);
    drawFrame();
    space.scene.remove(samples);
    window.__keep = samples;
    renderer.initTexture(await space.backdrop.ready);
  }
  console.info(
    `隱藏 ${hidden.hidden} 個節點；移除 ${lit.removed} 盞內建燈、保留協作坊內 ${lit.kept} 盞；` +
      (merged ? `靜態合併 ${merged.before} → ${merged.after} 個 mesh` : '保留原始節點（工具模式）')
  );
  $('loading').style.display = 'none';
  if (!shotMode) {
    $('start').style.display = 'block';
    refreshStart();
  }

  // Screenshot hook: &cam=x,y,z&look=x,y,z places the camera in world coordinates.
  if (params.get('cam') && params.get('look')) {
    const [cx, cy, cz] = params.get('cam').split(',').map(Number);
    const [lx, ly, lz] = params.get('look').split(',').map(Number);
    rig.position.set(cx, cy - eyeHeight, cz);
    camera.lookAt(lx, ly, lz);
  }
  if (shotMode || params.has('hooks')) {
    window.__app = {
      THREE,
      scene: school,
      camera,
      root,
      rig,
      logger,
      boothLayout,
      get mode() {
        return mode;
      },
      get busy() {
        return busy;
      },
      get xrPresenting() {
        return renderer.xr.isPresenting;
      },
      click: (buttonId) => interaction.clickWhere((o) => o.userData.buttonId === buttonId),
      clickObject: (name) => interaction.clickWhere((o) => o.name === name),
      clickIn,
      goBack: () => void goBack(),
      get cardId() {
        return card?.id ?? null;
      },
      get exploreCenter() {
        return explore.center;
      },
      get exploreInfo() {
        return explore.infoOpen;
      },
      guide,
      bgm,
      get measureScale() {
        return measure.scale;
      },
      place: (x, z, look) => placeVisitor({ x, z, look: new THREE.Vector3(...look) }),
      viewBooth(id, dist = 1.6, side = 0) {
        const vp = booths.viewpoint(id, dist);
        const b = booths.booths.get(id).group.position;
        const f = booths.booths.get(id).place.face + side;
        rig.position.set(b.x + Math.cos(f) * dist, floorY, b.z + Math.sin(f) * dist);
        camera.lookAt(vp.look);
        booths.cull(rig.position.x, rig.position.z);
      },
      // World position of a clickable, to aim at it like a visitor would.
      whereIs(buttonOrName, boothId) {
        const root = boothId ? booths.booths.get(boothId).group : activeScene;
        let found = null;
        root.traverseVisible((o) => (o.userData.buttonId === buttonOrName || o.name === buttonOrName) && (found = o));
        return found?.getWorldPosition(new THREE.Vector3()).toArray() ?? null;
      },
      get voyageActive() {
        return !!voyage?.active;
      },
      get bloomOn() {
        return !!bloom && bloomOn;
      },
      renderStats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, points: renderer.info.render.points }),
      placeAt: (id) => placeVisitor(booths.viewpoint(id)),
      viewpoint: (id) => booths.viewpoint(id),
      schoolModel: root,
      // False when the visitor stands where their body doesn't fit.
      get standsFree() {
        return schoolWalk(rig.position.x, rig.position.z);
      },
      get guideKind() {
        return guide.kind;
      },
      get wallOpacity() {
        return schoolFader.value;
      },
      setComfort: (v) => (comfortMode = v),
      faceTowards: (x, y, z) => faceTowards(new THREE.Vector3(x, y, z)),
      boothLook: (id) => booths.viewpoint(id).look.toArray(),
      startLog: (id) => logger.start(id),
      // Test mode: advance app time deterministically, then draw one frame.
      async advance(sec, step = 1 / 30) {
        for (let s = 0; s < sec - 1e-9; s += step) {
          tick(step);
          await new Promise((r) => setTimeout(r, 0)); // let awaited steps (countdown, fades) continue
        }
        drawFrame();
      },
      // Close-ups with their large maps in place (screenshots).
      largeMaps: (id) => explore.preload(id),
    };
  }
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      // Headless: stop the loop after the first frame so captures don't wait on it
      // (Chromium renders WebGL in software there, ~1 s per frame).
      if (shotMode && !xrEmu) {
        renderer.setAnimationLoop(null);
        if (testMode) tick(0);
        drawFrame();
      }
      window.__ready = true;
    })
  );
} catch (err) {
  $('loading').textContent = `載入失敗：${err.message}（請確認 ${sceneConfig.model} 存在，見 README）`;
  console.error(err);
  window.__error = String(err.message || err);
  window.__ready = true;
}
