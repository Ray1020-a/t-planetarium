import * as THREE from 'three';
import { sanitizeNodeName } from './hiddenNodes.js';
import { loadTexture } from './textures.js';

// Planetarium-style lighting. The GLB ships 74 point lights; that many per-pixel
// lights is far too heavy for Quest at 72 fps, and their warm office light is the
// wrong mood. Remove them all except a few inside the venue (kept, cooled), light
// the rest of the floor with a dim indigo hemisphere, and turn the model's light
// fixtures (lamp_glow) into soft blue glows.
export function applyPlanetariumLighting({ root, scene, renderer, floorMap, venueRoom, cfg }) {
  const lights = [];
  root.traverse((o) => {
    if (o.isLight) lights.push(o);
  });
  const venueLights = [];
  const tmp = new THREE.Vector3();
  for (const light of lights) {
    light.getWorldPosition(tmp);
    if (floorMap.zoneAt(tmp.x, tmp.z) === venueRoom && venueLights.length < cfg.venueMaxLights) {
      venueLights.push(light);
    } else {
      light.parent.remove(light);
    }
  }
  // Spread the kept lights evenly over the room (the model's first ones share one side,
  // which burnt out half the room and left the other half black).
  const g = cfg.gridAngle ?? 0;
  venueLights.forEach((light, k) => {
    light.color.set(cfg.venueLightColor);
    light.intensity = cfg.venueLightIntensity;
    light.distance = 9;
    const [a, b, y] = cfg.venueLightSpots[k];
    scene.attach(light);
    light.position.set(a * Math.cos(g) - b * Math.sin(g), y, a * Math.sin(g) + b * Math.cos(g));
  });

  scene.add(new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity));
  // One soft directional light gives walls and shelves some shape; a hemisphere light alone
  // paints every vertical face the same flat blue.
  const moon = new THREE.DirectionalLight(cfg.moonColor, cfg.moonIntensity);
  moon.position.set(-3, 5, 2);
  scene.add(moon);
  scene.background = new THREE.Color(cfg.background);
  renderer.toneMappingExposure = cfg.exposure;

  // Ceilings outside the venue become a night sky: unlit (their exported normals
  // point up, which made the hemisphere light paint them bright blue) and covered
  // with the Milky Way (Solar System Scope, CC BY 4.0) through world-space UVs,
  // since the model's ceilings carry no texture coordinates.
  const nightSky = new Set(cfg.nightSkyMeshes.map(sanitizeNodeName));
  const skyTex = loadTexture(`${import.meta.env.BASE_URL}${cfg.nightSkyTexture}`);
  skyTex.wrapS = THREE.RepeatWrapping; // the panorama wraps horizontally…
  skyTex.wrapT = THREE.MirroredRepeatWrapping; // …but not vertically
  const nightMat = new THREE.MeshBasicMaterial({ map: skyTex, color: cfg.nightSkyTint, side: THREE.DoubleSide });
  nightMat.color.multiplyScalar(cfg.nightSkyGain); // the photograph itself is very dark
  // The model's ceiling edges lie exactly in the plane of some walls: let the wall win,
  // or the two flicker through each other as a dotted pattern.
  Object.assign(nightMat, { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8 });
  const windowMat = nightMat.clone();
  windowMat.color.set(cfg.windowSkyTint);
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh) return;
    const isWindow = o.name.startsWith(cfg.windowSkyPrefix);
    if (isWindow || nightSky.has(o.name)) {
      // Geometry is baked into world space; reset the node transform to match.
      o.geometry = withPlanarUV(o.geometry, o.matrixWorld, cfg.nightSkyTileM, cfg.gridAngle ?? 0);
      // (the hierarchy is flat: these nodes sit directly under the identity scene root)
      o.position.set(0, 0, 0);
      o.quaternion.identity();
      o.scale.set(1, 1, 1);
      o.updateMatrixWorld(true);
      if (o.parent !== root) console.warn('夜空天花板節點不在場景根層，位置可能偏移', o.name);
      o.material = isWindow ? windowMat : nightMat;
    }
    if (cfg.fixtureMeshes.includes(o.name)) {
      o.material = o.material.clone();
      o.material.emissive.set(cfg.fixtureGlow);
      o.material.emissiveIntensity = cfg.fixtureGlowIntensity;
      o.material.color.set('#101830');
    }
  });

  return { removed: lights.length - venueLights.length, kept: venueLights.length };
}

// Copy of `geometry` with world-space UVs aligned to the building grid: undersides use a
// top-down projection; vertical faces (soffit sides) a side projection, chosen per
// triangle (the model shares vertices between faces, so vertex normals can't tell).
function withPlanarUV(geometry, matrixWorld, tile, angle) {
  const geo = (geometry.index ? geometry.toNonIndexed() : geometry.clone()).applyMatrix4(matrixWorld);
  geo.deleteAttribute('normal');
  const pos = geo.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  const c = Math.cos(angle), s = Math.sin(angle);
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const n = new THREE.Vector3();
  for (let t = 0; t < pos.count; t += 3) {
    for (let k = 0; k < 3; k++) p[k].fromBufferAttribute(pos, t + k);
    n.subVectors(p[2], p[1]).cross(p[0].clone().sub(p[1])).normalize();
    const vertical = Math.abs(n.y) < 0.5;
    const facesA = Math.abs(n.x * c + n.z * s) > 0.7;
    for (let k = 0; k < 3; k++) {
      const a = p[k].x * c + p[k].z * s;
      const b = -p[k].x * s + p[k].z * c;
      uv[2 * (t + k)] = (vertical ? (facesA ? b : a) : a) / (tile * 2);
      uv[2 * (t + k) + 1] = (vertical ? p[k].y : b) / (tile / 2); // the picture is four times as wide as high
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
