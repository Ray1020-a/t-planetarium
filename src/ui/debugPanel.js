import * as THREE from 'three';

// Performance panel: fps, draw calls, triangles, textures and their size.
// Desktop: "~" toggles an HTML panel. VR: the left controller's grip (squeeze) toggles a
// panel attached to that controller.
export function createDebugPanel(renderer, getScene) {
  const el = document.createElement('div');
  el.id = 'debug-panel';
  el.style.cssText =
    'position:fixed;top:8px;right:8px;z-index:20;display:none;padding:8px 12px;background:rgba(0,0,0,.75);color:#7CFC9A;font:12px/1.5 monospace;white-space:pre;border-radius:6px;pointer-events:none';
  document.body.appendChild(el);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') el.style.display = el.style.display === 'none' ? 'block' : 'none';
  });

  // VR panel.
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const g = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  const vrPanel = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthTest: false }));
  vrPanel.renderOrder = 998;
  vrPanel.position.set(0, 0.07, -0.05);
  vrPanel.rotation.x = -0.6;
  vrPanel.visible = false;

  let frames = 0;
  let last = performance.now();
  let fps = 0;
  let texStats = { count: 0, mb: 0, largest: '' };
  let texAge = Infinity;

  function measureTextures() {
    const seen = new Set();
    let bytes = 0;
    let largest = { px: 0, label: '' };
    getScene().traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        for (const v of Object.values(m)) {
          if (v && v.isTexture && !seen.has(v)) {
            seen.add(v);
            const w = v.image?.width || 0;
            const h = v.image?.height || 0;
            bytes += w * h * 4 * (v.generateMipmaps ? 1.33 : 1);
            if (w * h > largest.px) largest = { px: w * h, label: `${w}×${h}` };
          }
        }
      }
    });
    texStats = { count: seen.size, mb: bytes / 1048576, largest: largest.label };
  }

  return {
    vrPanel,
    toggleVR() {
      vrPanel.visible = !vrPanel.visible;
    },
    update() {
      frames++;
      const now = performance.now();
      if (now - last < 500) return;
      fps = (frames * 1000) / (now - last);
      frames = 0;
      last = now;
      const show = el.style.display !== 'none' || vrPanel.visible;
      if (!show) return;
      if (texAge++ > 10) {
        measureTextures();
        texAge = 0;
      }
      const r = renderer.info.render;
      const lines = [
        `FPS        ${fps.toFixed(0)}  (Quest 目標 72)`,
        `Draw calls ${r.calls}`,
        `三角面     ${r.triangles.toLocaleString()}`,
        `貼圖       ${texStats.count} 張，約 ${texStats.mb.toFixed(1)} MB（最大 ${texStats.largest || '-'}）`,
        `幾何體     ${renderer.info.memory.geometries}`,
        `Shader     ${renderer.info.programs?.length ?? '-'}`,
      ];
      el.textContent = lines.join('\n');
      if (vrPanel.visible) {
        g.fillStyle = 'rgba(0,0,0,0.8)';
        g.fillRect(0, 0, 512, 256);
        g.fillStyle = '#7CFC9A';
        g.font = '26px monospace';
        lines.forEach((l, k) => g.fillText(l, 14, 36 + k * 38));
        tex.needsUpdate = true;
      }
    },
  };
}
