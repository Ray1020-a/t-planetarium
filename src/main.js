import * as THREE from 'three';
import sceneConfig from './config/scene.json';
import layout from './config/layout.json';
import decorLayout from './config/decor-layout.json';
import decorContent from './data/decor.json';
import { loadSchool } from './scene/loadSchool.js';
import { applyHiddenNodes } from './scene/hiddenNodes.js';
import { createFloorMap } from './scene/floorMap.js';
import { applyPlanetariumLighting } from './scene/planetariumLighting.js';
import { buildDecor } from './scene/decor/buildDecor.js';
import { createDesktopControls } from './ui/desktopControls.js';
import { createDebugPanel } from './ui/debugPanel.js';
import { setupXR } from './xr/setupXR.js';

const params = new URLSearchParams(location.search);
const shotMode = params.has('shot'); // headless screenshots: no overlays
const loadingEl = document.getElementById('loading');
const overlayEl = document.getElementById('start-overlay');
if (shotMode) document.body.classList.add('shot');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: shotMode });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 500);
const rig = new THREE.Group();
rig.name = 'player-rig';
rig.add(camera);
scene.add(rig);

const floorMap = createFloorMap(layout);
camera.position.set(0, sceneConfig.eyeHeight, 0);
rig.position.set(decorLayout.spawn.x, floorMap.floorY, decorLayout.spawn.z);
camera.lookAt(decorLayout.spawn.lookAt[0], floorMap.floorY + sceneConfig.eyeHeight, decorLayout.spawn.lookAt[1]);

setupXR({ renderer, camera, eyeHeight: sceneConfig.eyeHeight });
const debugPanel = createDebugPanel(renderer, scene);
const desktop = createDesktopControls({
  camera,
  rig,
  domElement: renderer.domElement,
  floorMap,
  speed: sceneConfig.walkSpeed,
  overlay: overlayEl,
});

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let decor = null;
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = params.has('t') ? Number(params.get('t')) : clock.elapsedTime;
  desktop.update(dt);
  decor?.update(t);
  renderer.render(scene, camera);
  debugPanel.update();
});

try {
  const root = await loadSchool(sceneConfig.model, (f) => (loadingEl.textContent = `載入校園模型中… ${Math.round(f * 100)}%`));
  scene.add(root);
  const hidden = applyHiddenNodes(root, sceneConfig.hiddenNodes);
  const lit = applyPlanetariumLighting({
    root,
    scene,
    renderer,
    floorMap,
    venueRoom: sceneConfig.venueRoom,
    cfg: sceneConfig.lighting,
  });
  decor = buildDecor(decorLayout, decorContent);
  scene.add(decor.group);
  console.info(`隱藏 ${hidden.hidden} 個節點；移除 ${lit.removed} 盞內建燈、保留協作坊內 ${lit.kept} 盞`);
  loadingEl.style.display = 'none';

  // Screenshot hook: &cam=x,y,z&look=x,y,z places the camera in world coordinates.
  if (params.get('cam') && params.get('look')) {
    const [cx, cy, cz] = params.get('cam').split(',').map(Number);
    const [lx, ly, lz] = params.get('look').split(',').map(Number);
    rig.position.set(cx, cy - sceneConfig.eyeHeight, cz);
    camera.lookAt(lx, ly, lz);
  }
  if (shotMode) window.__app = { THREE, scene, camera, root };
  requestAnimationFrame(() => requestAnimationFrame(() => (window.__ready = true)));
} catch (err) {
  loadingEl.textContent = `模型載入失敗：${err.message}（請確認 ${sceneConfig.model} 存在，見 README）`;
  window.__error = String(err.message || err);
  window.__ready = true;
}
