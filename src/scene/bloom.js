import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Soft glow around bright things (desktop only). The frame is drawn normally, with its full
// antialiasing; then a copy is reduced, blurred and added on top. Nothing else changes, so
// text stays sharp. Not used in VR, where every millisecond counts.
const LEVELS = 5;
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export function createBloom(renderer) {
  let copy = null, targets = [], w = 0, h = 0;
  const opts = { type: THREE.HalfFloatType, depthBuffer: false };
  const make = (fragmentShader, uniforms, extra) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra }));
  const uniforms = () => ({ tMap: { value: null }, uPx: { value: new THREE.Vector2() }, uGain: { value: 1 }, uCut: { value: 0 } });
  const down = make(/* glsl */ `
    varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uCut;
    void main() {
      vec3 c = (texture2D(tMap, vUv + uPx * vec2(-1, -1)).rgb + texture2D(tMap, vUv + uPx * vec2(1, -1)).rgb + texture2D(tMap, vUv + uPx * vec2(-1, 1)).rgb + texture2D(tMap, vUv + uPx * vec2(1, 1)).rgb) * 0.25;
      if (uCut > 0.0) { float l = 0.55 * max(c.r, max(c.g, c.b)) + 0.45 * dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= smoothstep(uCut, 1.0, l); }
      gl_FragColor = vec4(c, 1.0);
    }`, uniforms());
  const UP = /* glsl */ `
    varying vec2 vUv; uniform sampler2D tMap; uniform vec2 uPx; uniform float uGain;
    vec3 tent() {
      vec3 s = texture2D(tMap, vUv).rgb * 4.0;
      s += (texture2D(tMap, vUv + uPx * vec2(1, 0)).rgb + texture2D(tMap, vUv - uPx * vec2(1, 0)).rgb + texture2D(tMap, vUv + uPx * vec2(0, 1)).rgb + texture2D(tMap, vUv - uPx * vec2(0, 1)).rgb) * 2.0;
      s += texture2D(tMap, vUv + uPx).rgb + texture2D(tMap, vUv - uPx).rgb + texture2D(tMap, vUv + uPx * vec2(1, -1)).rgb + texture2D(tMap, vUv + uPx * vec2(-1, 1)).rgb;
      return s / 16.0;
    }`;
  const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true };
  const up = make(`${UP} void main() { gl_FragColor = vec4(tent() * uGain, 0.0); }`, uniforms(), add);
  // A little noise hides colour bands in the wide, faint glow.
  const out = make(`${UP} void main() { float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5; gl_FragColor = vec4(max(tent() * uGain + n / 255.0, 0.0), 0.0); }`, uniforms(), add);

  function resize() {
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (s.x === w && s.y === h) return;
    w = s.x, h = s.y;
    copy?.dispose();
    targets.forEach((t) => t.dispose());
    copy = new THREE.FramebufferTexture(w, h);
    copy.minFilter = copy.magFilter = THREE.LinearFilter;
    targets = Array.from({ length: LEVELS }, (_, k) => new THREE.WebGLRenderTarget(Math.max(1, w >> (k + 1)), Math.max(1, h >> (k + 1)), opts));
  }
  function pass(quad, map, mw, mh, target, gain = 1, cut = 0) {
    const u = quad.material.uniforms;
    u.tMap.value = map;
    u.uPx.value.set(1 / mw, 1 / mh);
    u.uGain.value = gain;
    u.uCut.value = cut;
    renderer.setRenderTarget(target);
    quad.render(renderer);
  }
  return {
    // Call right after the scene was drawn to the screen.
    render(strength, cut = 0.78) {
      if (strength <= 0) return;
      resize();
      renderer.copyFramebufferToTexture(copy);
      const auto = renderer.autoClear;
      renderer.autoClear = false;
      pass(down, copy, w, h, targets[0], 1, cut);
      for (let k = 1; k < LEVELS; k++) pass(down, targets[k - 1].texture, targets[k - 1].width, targets[k - 1].height, targets[k]);
      for (let k = LEVELS - 1; k > 0; k--) pass(up, targets[k].texture, targets[k].width, targets[k].height, targets[k - 1], 0.9);
      pass(out, targets[0].texture, targets[0].width, targets[0].height, null, strength / LEVELS);
      renderer.autoClear = auto;
    },
  };
}
