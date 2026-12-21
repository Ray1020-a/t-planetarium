import * as THREE from 'three';

// Texture loading with a "everything loaded" promise (screenshots and the loading
// screen wait on it, so nothing appears black for the first frames).
const loader = new THREE.TextureLoader();
const pending = [];

export function loadTexture(url, { srgb = true, anisotropy = 4 } = {}) {
  let done;
  pending.push(new Promise((r) => (done = r)));
  const tex = loader.load(url, done, undefined, (err) => {
    console.warn('貼圖載入失敗', url, err);
    done();
  });
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function texturesReady(timeoutMs = 20000) {
  return Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, timeoutMs))]);
}
