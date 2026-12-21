import * as THREE from 'three';
import { sanitizeNodeName } from './hiddenNodes.js';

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
  for (const light of venueLights) {
    light.color.set(cfg.venueLightColor);
    light.intensity = cfg.venueLightIntensity;
  }

  scene.add(new THREE.HemisphereLight(cfg.hemiSky, cfg.hemiGround, cfg.hemiIntensity));
  scene.background = new THREE.Color(cfg.background);
  renderer.toneMappingExposure = cfg.exposure;

  // Ceilings outside the venue become a flat night sky (unlit) so the star field
  // and constellations read clearly. Their exported normals point up, which made
  // the hemisphere light paint them bright blue.
  const nightSky = new Set(cfg.nightSkyMeshes.map(sanitizeNodeName));
  const nightMat = new THREE.MeshBasicMaterial({ color: cfg.nightSkyColor, side: THREE.DoubleSide });
  root.traverse((o) => {
    if (!o.isMesh) return;
    if (nightSky.has(o.name)) o.material = nightMat;
    if (cfg.fixtureMeshes.includes(o.name)) {
      o.material = o.material.clone();
      o.material.emissive.set(cfg.fixtureGlow);
      o.material.emissiveIntensity = cfg.fixtureGlowIntensity;
      o.material.color.set('#101830');
    }
  });

  return { removed: lights.length - venueLights.length, kept: venueLights.length };
}
