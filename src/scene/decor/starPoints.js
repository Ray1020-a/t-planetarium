import * as THREE from 'three';

// Shared point-sprite material for stars, constellation stars and galaxy particles.
// Per-point attributes: color, size (world-ish units), phase (twinkle offset; <0 = steady).
export function makeStarMaterial({ twinkle = true, sizeScale = 1 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTwinkle: { value: twinkle ? 1 : 0 },
      uSizeScale: { value: sizeScale },
    },
    vertexShader: /* glsl */ `
      attribute float size;
      attribute float phase;
      attribute vec3 color;
      uniform float uTime;
      uniform float uTwinkle;
      uniform float uSizeScale;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float tw = phase < 0.0 ? 1.0 : 0.65 + 0.35 * sin(uTime * (1.2 + fract(phase * 7.13) * 2.0) + phase * 6.2831);
        vAlpha = mix(1.0, tw, uTwinkle);
        vColor = color;
        gl_PointSize = clamp(size * uSizeScale * 300.0 / -mv.z, 1.5, 48.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float d = length(c);
        if (d > 0.5) discard;
        float core = smoothstep(0.5, 0.0, d);
        float a = pow(core, 2.2) * vAlpha;
        gl_FragColor = vec4(vColor * (0.6 + 0.8 * core), a);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export function makeStarGeometry(stars) {
  const n = stars.length;
  const pos = new Float32Array(n * 3);
  const col = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const phase = new Float32Array(n);
  stars.forEach((s, k) => {
    pos.set(s.position, k * 3);
    col.set(s.color, k * 3);
    size[k] = s.size;
    phase[k] = s.phase ?? -1;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  return geo;
}

// Typical star tints: blue-white, white, pale yellow, orange.
const TINTS = [
  [0.75, 0.85, 1.0],
  [1.0, 1.0, 1.0],
  [1.0, 0.95, 0.8],
  [1.0, 0.8, 0.6],
];
export function starTint(r) {
  return TINTS[Math.min(TINTS.length - 1, Math.floor(r * TINTS.length))];
}

// Deterministic PRNG so the decor looks the same on every load.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Soft radial glow texture (for nebula patches and halos).
const glowCache = new Map();
export function makeGlowTexture(color, opts = {}) {
  const key = JSON.stringify([color, opts]);
  if (!glowCache.has(key)) glowCache.set(key, drawGlowTexture(color, opts));
  return glowCache.get(key);
}
function drawGlowTexture(color, { size = 256, blobs = 0, seed = 1 } = {}) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d');
  const c = new THREE.Color(color);
  const rgb = `${Math.round(c.r * 255)},${Math.round(c.g * 255)},${Math.round(c.b * 255)}`;
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, `rgba(${rgb},0.42)`);
  grad.addColorStop(0.4, `rgba(${rgb},0.22)`);
  grad.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const rand = mulberry32(seed);
  for (let k = 0; k < blobs; k++) {
    const x = size * (0.2 + rand() * 0.6);
    const y = size * (0.2 + rand() * 0.6);
    const r = size * (0.08 + rand() * 0.22);
    const b = g.createRadialGradient(x, y, 0, x, y, r);
    const hueShift = new THREE.Color(color).offsetHSL((rand() - 0.5) * 0.15, 0, (rand() - 0.5) * 0.2);
    b.addColorStop(0, `rgba(${Math.round(hueShift.r * 255)},${Math.round(hueShift.g * 255)},${Math.round(hueShift.b * 255)},0.25)`);
    b.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = b;
    g.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.userData.shared = true; // cached: not disposed with the objects that use it
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
