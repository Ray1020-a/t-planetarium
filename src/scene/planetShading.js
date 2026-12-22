import * as THREE from 'three';
import { planetTexture } from './textures.js';

// Materials for the bodies: sunlit planets with atmosphere, ring shadows and night lights,
// churning stars with a corona, and the glowing disc of a galaxy.

// Direction to the Sun in the space scene: right of the visitor's first view and a little
// behind them, so about three quarters of a globe is lit and the day/night line shows.
const HOME_SUN = new THREE.Vector3(0.86, 0.36, 0.62).normalize();
// At the comet the Sun is to the right, so the tail stretches across the view to the left.
const COMET_SUN = new THREE.Vector3(0.93, -0.24, 0.27).normalize();
export const SUN_DIR = HOME_SUN.clone(); // shared by reference with the shaders
export const setSunFor = (body) => SUN_DIR.copy(body?.form === 'comet' ? COMET_SUN : HOME_SUN);

// Limb glow per body: colour, thickness (fraction of the radius), strength. Bodies without
// an atmosphere are left out. Pluto's thin blue haze was seen by New Horizons.
const ATMOSPHERE = {
  venus: ['#ffe2a8', 0.022, 0.9],
  earth: ['#6db4ff', 0.02, 1.0],
  mars: ['#e9b893', 0.008, 0.45],
  jupiter: ['#dcc6a8', 0.006, 0.35],
  saturn: ['#ead7a8', 0.006, 0.35],
  uranus: ['#a8e8ee', 0.014, 0.6],
  neptune: ['#8fd0ff', 0.014, 0.65],
  pluto: ['#7fb6ff', 0.009, 0.4],
};

const NOISE = /* glsl */ `
  float hash(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s / 0.9375; }`;

// Globe lit by the Sun (space scene). Returns the material; `attach(mesh)` keeps the Sun's
// direction up to date while the globe turns.
export function makeSunlitMaterial(body, ring) {
  const map = body.texture ? planetTexture(body.texture) : null;
  const mat = new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : body.color, roughness: 0.95, emissiveMap: map, emissive: map ? 0x20232c : 0x000000 });
  if (body.normalMap) (mat.normalMap = planetTexture(body.normalMap)), mat.normalScale.set(1.1, 1.1);
  const [rim, , rimPower] = ATMOSPHERE[body.id] || ['#000000', 0, 0];
  const uniforms = {
    uSunL: { value: new THREE.Vector3(1, 0, 0) },
    uRim: { value: new THREE.Color(rim).multiplyScalar(rimPower * 0.55) },
    uRing: { value: new THREE.Vector2(ring?.inner ?? 0, ring?.outer ?? 0) },
    uRingMap: { value: ring?.map ?? null },
    uNight: { value: body.nightMap ? planetTexture(body.nightMap) : null },
  };
  const defs = `${ring ? '#define RING_SHADOW\n' : ''}${body.nightMap ? '#define NIGHT_LIGHTS\n' : ''}`;
  mat.customProgramCacheKey = () => `sunlit|${defs}`;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLocal;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvLocal = position;');
    s.fragmentShader = `${defs}${s.fragmentShader}`
      .replace('#include <common>', '#include <common>\nvarying vec3 vLocal; uniform vec3 uSunL, uRim; uniform vec2 uRing; uniform sampler2D uRingMap, uNight;')
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        #ifdef RING_SHADOW
          float toPlane = -vLocal.y / uSunL.y;
          if (toPlane > 0.0) {
            float u = (length((vLocal + uSunL * toPlane).xz) - uRing.x) / (uRing.y - uRing.x);
            if (u > 0.0 && u < 1.0) diffuseColor.rgb *= 1.0 - 0.82 * texture2D(uRingMap, vec2(u, 0.5)).a;
          }
        #endif`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        float sunUp = dot(normalize(vLocal), uSunL);
        float edge = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += uRim * edge * smoothstep(-0.25, 0.5, sunUp);
        #ifdef NIGHT_LIGHTS
          outgoingLight += texture2D(uNight, vMapUv).rgb * 1.6 * smoothstep(0.1, -0.16, sunUp);
        #endif
        #include <opaque_fragment>`);
  };
  const inv = new THREE.Matrix4();
  const attach = (mesh) => (mesh.onBeforeRender = () => uniforms.uSunL.value.copy(SUN_DIR).transformDirection(inv.copy(mesh.matrixWorld).invert()));
  return { mat, attach };
}

// Thin shell that glows just outside the limb, on the day side.
export function makeAtmosphere(id, R, { sunlit = true } = {}) {
  if (!ATMOSPHERE[id]) return null;
  const [color, thickness, power] = ATMOSPHERE[id];
  const shell = 1 + thickness * 5;
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(R * shell, 64, 40),
    new THREE.ShaderMaterial({
      uniforms: { uColor: { value: new THREE.Color(color) }, uR: { value: R }, uH: { value: thickness }, uShell: { value: shell }, uPower: { value: power }, uSun: { value: SUN_DIR }, uLit: { value: sunlit ? 1 : 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vW, vC; varying float vS;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz; vC = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vS = length(modelMatrix[0].xyz);
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uSun; uniform float uR, uH, uShell, uPower, uLit;
        varying vec3 vW, vC; varying float vS;
        void main() {
          vec3 d = normalize(vW - cameraPosition);
          vec3 q = cameraPosition + d * dot(vC - cameraPosition, d) - vC; // closest point of the view ray to the centre
          float b = max(length(q) / (uR * vS), 1.0);
          float a = exp(-(b - 1.0) / uH) * smoothstep(uShell, 1.0, b) * uPower;
          a *= mix(0.6, smoothstep(-0.45, 0.45, dot(normalize(q), uSun)), uLit);
          gl_FragColor = vec4(uColor * a, 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    })
  );
  m.raycast = () => {};
  return m;
}

// Flat ring with the planet's shadow across it. `radius`: the planet's.
export function makeRingMaterial(map, radius, { sunlit = false } = {}) {
  if (!sunlit) return new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false });
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uR: { value: radius }, uSun: { value: SUN_DIR } },
    vertexShader: /* glsl */ `
      varying vec2 vUv2; varying vec3 vP; varying float vS;
      void main() {
        vUv2 = uv; vS = length(modelMatrix[0].xyz);
        vP = mat3(modelMatrix) * position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uR; uniform vec3 uSun;
      varying vec2 vUv2; varying vec3 vP; varying float vS;
      void main() {
        vec4 c = texture2D(uMap, vUv2);
        float along = dot(vP, uSun);
        float off = length(vP - uSun * along) / (uR * vS);
        float shadow = along < 0.0 ? 1.0 - smoothstep(0.97, 1.03, off) : 0.0;
        gl_FragColor = vec4(c.rgb * mix(1.55, 0.06, shadow), c.a);
        #include <colorspace_fragment>
      }`,
    transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
  });
}

// Star surface: slowly churning gas with limb darkening. With `map` (the Sun) the picture
// itself flows; otherwise the pattern is generated. An illustration, not a map.
//  cell – number of convection cells across the disc (supergiants have only a few huge ones)
const STAR_LOOK = { sun: [9, 0.35], proxima: [7, 0.9], sirius: [13, 0.3], polaris: [6, 0.5], betelgeuse: [2.1, 1.15] };
export function makeStarSurface(id, color, map = null) {
  const [cell, contrast] = STAR_LOOK[id] || [6, 0.6];
  // Pale stars are bright in all three colours and would burn out sooner.
  const c = new THREE.Color(color);
  const gain = 1.35 - 0.42 * Math.min(c.g, c.b * 1.6, 1);
  return new THREE.ShaderMaterial({
    defines: map ? { USE_PICTURE: 1 } : {},
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uCell: { value: cell }, uContrast: { value: contrast }, uGain: { value: gain }, uMap: { value: map } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vV, vP; varying vec2 vUv2;
      void main() {
        vP = normalize(position); vUv2 = uv;
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uCell, uContrast, uGain; uniform sampler2D uMap;
      varying vec3 vN, vV, vP; varying vec2 vUv2;
      ${NOISE}
      void main() {
        vec3 p = vP * uCell;
        vec3 flow = vec3(fbm(p + uTime * 0.04), fbm(p + 11.3 - uTime * 0.03), fbm(p + 23.7));
        float n = fbm(p + (flow - 0.5) * 2.4 + vec3(0.0, uTime * 0.05, 0.0));
        float cells = smoothstep(0.28, 0.72, n);
        float mu = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        float limb = 0.3 + 0.7 * pow(mu, 0.55);
        #ifdef USE_PICTURE
          vec3 c = texture2D(uMap, vUv2 + (flow.xy - 0.5) * vec2(0.006, 0.012)).rgb;
          c *= 0.82 + 0.4 * cells;
          c = mix(c * vec3(1.0, 0.72, 0.5), c, pow(mu, 0.5)); // redder toward the edge
        #else
          vec3 deep = uColor * (0.25 + 0.4 * uColor), hot = uColor + (1.0 - uColor) * vec3(0.45, 0.24, 0.09); // hotter gas is yellower, not pink
          vec3 c = mix(uColor, mix(deep, hot, cells), clamp(uContrast, 0.0, 1.0));
          c *= 0.86 + 0.24 * fbm(p * 4.0 + flow * 2.0);
        #endif
        #ifdef USE_PICTURE
          gl_FragColor = vec4(c * limb, 1.0);
        #else
          gl_FragColor = vec4(c * limb * uGain, 1.0);
        #endif
        #include <colorspace_fragment>
      }`,
    toneMapped: false,
  });
}

// Corona around a star: a quad that always faces the viewer, brightest at the limb, with
// slowly drifting streamers.
export function makeCorona(color, R, { size = 2.7, power = 1 } = {}) {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uSize: { value: size }, uR: { value: R }, uPower: { value: power } },
    vertexShader: /* glsl */ `
      uniform float uSize, uR; varying vec2 vQ;
      void main() {
        vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mv.xy += position.xy * uSize * uR * length(modelMatrix[0].xyz);
        vQ = position.xy * uSize;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime, uSize, uPower; varying vec2 vQ;
      ${NOISE}
      void main() {
        float r = length(vQ);
        if (r < 0.9 || r > uSize) discard;
        vec2 d = vQ / r;
        float h = max(r - 1.0, 0.0);
        float wisps = fbm(vec3(d * 2.6, r * 0.9 - uTime * 0.07));
        float rays = fbm(vec3(d * 8.0, uTime * 0.03));
        float g = exp(-h * 5.5) * (0.45 + 0.75 * wisps) + exp(-h * 1.7) * 0.34 * (0.25 + 1.1 * rays * wisps);
        g *= smoothstep(uSize, 1.0, r) * uPower;
        gl_FragColor = vec4(mix(uColor, vec3(1.0), 0.35 * exp(-h * 9.0)) * g, 1.0);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  m.frustumCulled = false;
  m.raycast = () => {};
  return { mesh: m, mat };
}

// Smooth light of the billions of stars that the particles can't show, with dust lanes and
// pink star-forming regions. Follows the same arms as the particles (bodyModels.js).
export function makeGalaxyDisc(R, style) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(R * 1.08, 96).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      defines: { [style === 'irregular' ? 'IRREGULAR' : style === 'barred' ? 'BARRED' : 'SPIRAL']: 1 },
      uniforms: { uR: { value: R } },
      vertexShader: 'varying vec2 vQ; uniform float uR; void main() { vQ = position.xz / uR; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vQ;
        ${NOISE}
        void main() {
          float r = length(vQ), th = atan(vQ.y, vQ.x);
          float cloud = fbm(vec3(vQ * 5.0, 2.0)), fine = fbm(vec3(vQ * 17.0, 5.0));
          vec3 warm = vec3(1.0, 0.72, 0.42), blue = vec3(0.36, 0.52, 1.0), pink = vec3(1.0, 0.32, 0.5);
          #ifdef IRREGULAR
            vec2 b = vQ * vec2(1.9, 5.6);
            float bar = exp(-dot(b, b));
            float haze = exp(-dot(vQ - vec2(0.12, 0.0), vQ - vec2(0.12, 0.0)) * 4.2) * smoothstep(0.3, 0.75, cloud);
            vec3 c = warm * bar * 0.5 + blue * haze * 0.4 + pink * pow(max(fine * cloud * 2.4 - 0.72, 0.0), 1.5) * haze * 2.0;
          #else
            float barLen = 0.0;
            #ifdef BARRED
              barLen = 0.14;
            #endif
            float r0 = max(r - barLen, 0.0) / (1.0 - barLen);
            float wind = log(r0 + 0.12) * 2.6;
            float phase = th - wind + (cloud - 0.5) * 0.9;
            float arm = pow(0.5 + 0.5 * cos(2.0 * phase), 2.2);
            float lane = pow(0.5 + 0.5 * cos(2.0 * (phase - 0.55)), 7.0) * smoothstep(0.1, 0.3, r); // dust on the inner edge of each arm
            float disc = exp(-r * 2.6);
            float light = disc * (0.28 + 0.95 * arm) * (0.45 + 0.9 * cloud);
            float core = exp(-r * r * 90.0) * 0.9 + exp(-r * 9.0) * 0.55;
            #ifdef BARRED
              vec2 b = vQ * vec2(4.6, 13.0);
              core = exp(-r * r * 200.0) * 0.8 + exp(-dot(b, b)) * 0.55;
            #endif
            vec3 c = mix(blue, warm, exp(-r * 4.5)) * light * (1.0 - 0.8 * lane * (0.4 + fine)) + warm * core;
            c += pink * pow(max(fine * arm * 1.9 - 0.8, 0.0), 1.4) * smoothstep(0.12, 0.3, r) * disc * 2.4;
          #endif
          gl_FragColor = vec4(c * 0.6 * smoothstep(1.05, 0.55, r), 1.0);
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    })
  );
  m.raycast = () => {};
  return m;
}
