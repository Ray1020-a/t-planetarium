import * as THREE from 'three';
import { mulberry32 } from '../scene/decor/starPoints.js';

// Surfaces for bodies without a published texture. Both are illustrations, not maps.

// Star: slowly churning granulation with limb darkening, so it reads as a glowing ball
// instead of a flat coloured disc. `uTime` is advanced by the caller.
export function makeStarSurface(color) {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main() {
        vP = normalize(position);
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      float hash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      void main() {
        vec3 p = vP * 5.0 + vec3(0.0, uTime * 0.05, 0.0);
        float n = noise(p) * 0.55 + noise(p * 2.7 + 4.0) * 0.3 + noise(p * 7.0) * 0.15;
        float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float limb = 0.32 + 0.68 * pow(mu, 0.65);
        vec3 c = uColor * limb * (0.62 + 0.62 * n);
        c = mix(c, vec3(1.0), 0.28 * smoothstep(0.5, 0.85, n) * mu); // bright cells
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });
}

// Pluto: mottled tan surface with the bright "heart" at longitude 180° (equirectangular,
// longitude 0 at the centre like the other maps).
let pluto = null;
export function plutoTexture() {
  if (pluto) return pluto;
  const W = 1024, H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#bfa58c';
  g.fillRect(0, 0, W, H);
  const rand = mulberry32(21);
  // Everything is drawn three times, one map width apart, so the seam doesn't show.
  const wrap = (draw) => {
    for (const dx of [-W, 0, W]) {
      g.save();
      g.translate(dx, 0);
      draw();
      g.restore();
    }
  };
  const blob = (x, y, rx, ry, color, alpha) =>
    wrap(() => {
      g.translate(x, y);
      g.scale(1, ry / rx);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      g.globalAlpha = alpha;
      g.fillStyle = grad;
      g.fillRect(-rx, -rx, rx * 2, rx * 2);
    });
  const tones = ['rgba(120,92,72,1)', 'rgba(222,203,180,1)', 'rgba(150,118,96,1)', 'rgba(200,176,150,1)'];
  for (let k = 0; k < 260; k++) {
    const r = 12 + rand() * 60;
    blob(rand() * W, rand() * H, r, r * (0.5 + rand() * 0.4), tones[Math.floor(rand() * 4)], 0.35);
  }
  for (let k = 0; k < 26; k++) blob(W * (0.58 + rand() * 0.3), H * (0.52 + rand() * 0.1), 50 + rand() * 40, 26 + rand() * 14, 'rgba(70,46,36,1)', 0.4); // dark equatorial belt
  // Heart, centred on longitude 180° (x = 0 = W), latitude about +10°.
  wrap(() => {
    g.translate(0, H * 0.45);
    g.globalAlpha = 1;
    g.filter = 'blur(3px)';
    g.fillStyle = '#f3e9da';
    g.beginPath();
    g.moveTo(-6, 92);
    g.bezierCurveTo(-150, 10, -100, -92, -4, -34);
    g.bezierCurveTo(92, -96, 132, 6, -6, 92);
    g.fill();
  });
  for (let k = 0; k < 500; k++) {
    // small craters
    const x = rand() * W, y = rand() * H, r = 1 + rand() * 4;
    if (Math.min(x, W - x) < 120 && Math.abs(y - H * 0.45) < 90) continue; // the heart is smooth ice
    g.globalAlpha = 0.25;
    g.strokeStyle = '#5a4234';
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
  }
  pluto = new THREE.CanvasTexture(c);
  pluto.colorSpace = THREE.SRGBColorSpace;
  pluto.wrapS = THREE.RepeatWrapping;
  pluto.anisotropy = 8;
  return pluto;
}
