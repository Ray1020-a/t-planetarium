import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import sceneConfig from './config/scene.json';
import { applyHiddenNodes } from './scene/hiddenNodes.js';
import { sampleLayout } from './tools/layoutSampler.js';

const hud = document.getElementById('hud');
const app = document.getElementById('app');

const params = new URLSearchParams(location.search);
const view = params.get('view') || 'top';
const roomName = params.get('room') || '';

function log(msg) {
  hud.textContent = msg;
}

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setClearColor(0x1a1a22, 1);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = parseFloat(params.get('exposure') || '0.25');
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const scene = new THREE.Scene();
// The GLB embeds its own 74 KHR_lights_punctual point lights (physically-based,
// candela units), which GLTFLoader instantiates natively. Adding extra ambient /
// directional lights on top of that double- and triple-exposes the scene, since
// most materials use a plain white [1,1,1,1] base color. Only a very small
// ambient fill is added so unlit corners (outside every light's 7 m range)
// aren't pure black; the model's own lights do the real work.
scene.add(new THREE.AmbientLight(0xffffff, 0.12));
if (view === 'top') {
  // The top-down floor plan sits 50 m above the model, far outside every embedded
  // point light's 7 m range. It's a diagram, not a photoreal shot, so light it flatly.
  scene.add(new THREE.AmbientLight(0xffffff, 1.6));
}

let camera;

function makeLabel(text) {
  const div = document.createElement('div');
  div.className = 'room-label';
  div.textContent = text;
  app.appendChild(div);
  return div;
}

function project(vec3, cam) {
  const p = vec3.clone().project(cam);
  return {
    x: (p.x * 0.5 + 0.5) * window.innerWidth,
    y: (-p.y * 0.5 + 0.5) * window.innerHeight,
    visible: p.z < 1,
  };
}

const draco = new DRACOLoader();
draco.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.6/');

const loader = new GLTFLoader();
loader.setDRACOLoader(draco);
loader.setMeshoptDecoder(MeshoptDecoder);

log('讀取模型中...');

loader.load(
  '/local-assets/tschool.glb',
  (gltf) => {
    const root = gltf.scene;
    scene.add(root);

    // Optional stage-1 aid: tint nodes whose name starts with any of the given
    // comma-separated prefixes bright red, to show removal candidates in a screenshot.
    // Each entry is "prefix" (red) or "prefix:rrggbb".
    const highlights = (params.get('highlight') || '')
      .split(',')
      .filter(Boolean)
      .map((entry) => {
        const [prefix, hex] = entry.split(':');
        return { prefix, mat: new THREE.MeshBasicMaterial({ color: parseInt(hex || 'ff1a1a', 16) }) };
      });
    if (highlights.length) {
      root.traverse((obj) => {
        if (!obj.isMesh) return;
        const h = highlights.find((x) => obj.name.startsWith(x.prefix));
        if (h) obj.material = h.mat;
      });
    }

    // Optional: apply src/config/scene.json hidden-node list (&config=1).
    if (params.get('config') === '1') {
      applyHiddenNodes(root, sceneConfig.hiddenNodes);
    }

    // GLTFLoader strips "/" from node names (PropertyBinding.sanitizeNodeName,
    // reserved for animation track paths), so "小舞台/floor" arrives as
    // "小舞台floor". Group by known room-name prefixes instead of splitting on "/".
    const ROOM_PREFIXES = ['小舞台', '自主教室', '走廊', '協坊', '公民素養坊', '茶水間'];
    const rooms = new Map();
    root.children.forEach((child) => {
      const roomKey = ROOM_PREFIXES.find((p) => child.name.startsWith(p));
      if (!roomKey) return;
      if (!rooms.has(roomKey)) rooms.set(roomKey, []);
      rooms.get(roomKey).push(child);
    });

    const roomBoxes = [];
    for (const [key, nodes] of rooms.entries()) {
      const box = new THREE.Box3();
      nodes.forEach((n) => box.expandByObject(n));
      roomBoxes.push({ key, nodes, box, center: box.getCenter(new THREE.Vector3()), size: box.getSize(new THREE.Vector3()) });
    }
    // Order rooms by center.z ascending (front/stage side -> back), assign letters.
    roomBoxes.sort((a, b) => a.center.z - b.center.z);
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    roomBoxes.forEach((r, i) => (r.letter = letters[i] || `R${i}`));

    const overall = new THREE.Box3().setFromObject(root);
    const overallCenter = overall.getCenter(new THREE.Vector3());
    const overallSize = overall.getSize(new THREE.Vector3());

    window.__roomReport = roomBoxes.map((r) => ({
      letter: r.letter,
      name: r.key,
      size: [+r.size.x.toFixed(2), +r.size.y.toFixed(2), +r.size.z.toFixed(2)],
      center: [+r.center.x.toFixed(2), +r.center.y.toFixed(2), +r.center.z.toFixed(2)],
    }));

    if (view === 'layout') {
      applyHiddenNodes(root, sceneConfig.hiddenNodes);
      const t0 = performance.now();
      window.__layout = sampleLayout(root, ROOM_PREFIXES);
      log(`LAYOUT: ${window.__layout.points.length} points in ${(performance.now() - t0).toFixed(0)} ms`);
      window.__ready = true;
      return;
    }

    if (view === 'top') {
      const maxDim = Math.max(overallSize.x, overallSize.z);
      const aspect = window.innerWidth / window.innerHeight;
      const halfH = (maxDim / 2) * 1.15;
      const halfW = halfH * aspect;
      camera = new THREE.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 200);
      camera.position.set(overallCenter.x, overall.max.y + 50, overallCenter.z);
      camera.lookAt(overallCenter.x, 0, overallCenter.z);
      camera.up.set(0, 0, -1);
      camera.updateProjectionMatrix();

      renderer.render(scene, camera);

      roomBoxes.forEach((r) => {
        const label = makeLabel(`${r.letter}：${r.key}`);
        const p = project(new THREE.Vector3(r.center.x, overall.max.y, r.center.z), camera);
        label.style.left = `${p.x}px`;
        label.style.top = `${p.y}px`;
      });

      log(
        `TOP VIEW\n` +
          roomBoxes
            .map((r) => `${r.letter} ${r.key}  size(m)=${r.size.x.toFixed(1)}x${r.size.z.toFixed(1)}  h=${r.size.y.toFixed(1)}`)
            .join('\n')
      );
    } else if (view === 'room') {
      const target = roomBoxes.find((r) => r.key === roomName) || roomBoxes[0];
      const s = target.size;
      const box = target.box;
      const floorY = box.min.y;

      // Rooms can be non-convex (L-shaped), so the bbox center may fall outside the
      // actual footprint. Sample a grid of downward raycasts against the room's own
      // meshes and keep only points that hit near floor level -- i.e. points that are
      // actually inside the room, not over a void or a neighboring room's wall.
      const raycaster = new THREE.Raycaster();
      const gridN = 10;
      const validPoints = [];
      for (let i = 0; i < gridN; i++) {
        for (let j = 0; j < gridN; j++) {
          const x = box.min.x + (box.max.x - box.min.x) * ((i + 0.5) / gridN);
          const z = box.min.z + (box.max.z - box.min.z) * ((j + 0.5) / gridN);
          raycaster.set(new THREE.Vector3(x, floorY + s.y * 0.95, z), new THREE.Vector3(0, -1, 0));
          const hits = raycaster.intersectObjects(target.nodes, true);
          if (hits.length && Math.abs(hits[0].point.y - floorY) < s.y * 0.15) {
            validPoints.push(new THREE.Vector3(x, floorY, z));
          }
        }
      }

      camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 200);

      if (validPoints.length) {
        const trueCenter = validPoints
          .reduce((acc, p) => acc.add(p), new THREE.Vector3())
          .divideScalar(validPoints.length);
        // Look toward whichever sampled valid point lies farthest from the true
        // center, to frame the room's longest visible sightline.
        let farPoint = validPoints[0];
        let farDist = -1;
        for (const p of validPoints) {
          const d = p.distanceTo(trueCenter);
          if (d > farDist) {
            farDist = d;
            farPoint = p;
          }
        }
        const eyeY = floorY + 1.6;
        camera.position.set(trueCenter.x, eyeY, trueCenter.z);
        camera.lookAt(farPoint.x, eyeY - 0.2, farPoint.z);
      } else {
        // Fallback: no valid interior point found, use bbox center at eye height.
        const c = target.center;
        camera.position.set(c.x, floorY + 1.6, c.z);
        camera.lookAt(c.x + s.x * 0.3, floorY + 1.3, c.z + s.z * 0.3);
      }

      // Optional explicit camera override: &cam=x,y,z&look=x,y,z
      if (params.get('cam') && params.get('look')) {
        const [cx, cy, cz] = params.get('cam').split(',').map(Number);
        const [lx, ly, lz] = params.get('look').split(',').map(Number);
        camera.position.set(cx, cy, cz);
        camera.lookAt(lx, ly, lz);
      }
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      log(
        `ROOM VIEW: ${target.key}  size(m)=${s.x.toFixed(1)}x${s.z.toFixed(1)}x${s.y.toFixed(
          1
        )}  valid=${validPoints.length}/${gridN * gridN}`
      );
    }

    window.__ready = true;
  },
  (xhr) => {
    if (xhr.total) log(`讀取模型中... ${((xhr.loaded / xhr.total) * 100).toFixed(0)}%`);
  },
  (err) => {
    log('載入失敗: ' + err.message);
    window.__ready = true;
    window.__error = String(err && err.message || err);
  }
);
