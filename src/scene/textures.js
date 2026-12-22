import * as THREE from 'three';

// Texture loading with a "everything loaded" promise (screenshots and the loading
// screen wait on it, so nothing appears black for the first frames).
const BASE = `${import.meta.env.BASE_URL}textures/planets/`;
const loader = new THREE.TextureLoader();
const pending = [];

export function loadTexture(url, { srgb = true, anisotropy = 8 } = {}) {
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

// ---------- Planet maps (scripts/build-textures.mjs) ----------
// Everything small uses the 2k maps, loaded once and shared. Close-ups swap in a larger
// map: 4k, or 8k on large desktop screens where the source has that much detail.
const LARGEST = { mercury: '8k', mars: '8k', milkyway: '8k', uranus: '2k', neptune: '2k', 'earth-night': '2k' }; // others: 4k
export const isStandalone = /Android|Quest|Mobile/i.test(navigator.userAgent); // headsets and phones: less memory
const bigScreen = () => !isStandalone && window.innerHeight * Math.min(window.devicePixelRatio, 2) > 1200;
const isData = (name) => name.endsWith('-normal');
export const planetUrl = (name, size) => `${BASE}${size}/${name}.webp`;

const cache = new Map();
export function planetTexture(name) {
  if (!cache.has(name)) cache.set(name, loadTexture(planetUrl(name, '2k'), { srgb: !isData(name) }));
  return cache.get(name);
}

// The large version, decoded off the main thread (no stutter). Resolves to null when there
// is none or it fails: the 2k map simply stays. The caller disposes of the texture.
export async function loadLargeTexture(name, { sky = false } = {}) {
  let size = LARGEST[name] || '4k';
  if (size === '8k' && !(sky ? !isStandalone : bigScreen())) size = '4k';
  if (size === '2k') return null;
  try {
    const blob = await (await fetch(planetUrl(name, size))).blob();
    const image = await createImageBitmap(blob, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const tex = new THREE.Texture(image);
    tex.flipY = false;
    if (!isData(name)) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.needsUpdate = true;
    return tex;
  } catch (err) {
    console.warn('高解析貼圖載入失敗，沿用 2K', name, err);
    return null;
  }
}
