// "~" toggles a performance panel: fps, draw calls, triangles, textures and their size.
export function createDebugPanel(renderer, scene) {
  const el = document.createElement('div');
  el.id = 'debug-panel';
  el.style.cssText =
    'position:fixed;top:8px;right:8px;z-index:20;display:none;padding:8px 12px;background:rgba(0,0,0,.75);color:#7CFC9A;font:12px/1.5 monospace;white-space:pre;border-radius:6px;pointer-events:none';
  document.body.appendChild(el);

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Backquote') el.style.display = el.style.display === 'none' ? 'block' : 'none';
  });

  let frames = 0;
  let last = performance.now();
  let fps = 0;
  let texStats = { count: 0, mb: 0, largest: '' };
  let texAge = Infinity;

  function measureTextures() {
    const seen = new Set();
    let bytes = 0;
    let largest = { px: 0, label: '' };
    scene.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        for (const v of Object.values(m)) {
          if (v && v.isTexture && !seen.has(v)) {
            seen.add(v);
            const img = v.image;
            const w = img?.width || 0;
            const h = img?.height || 0;
            bytes += w * h * 4 * (v.generateMipmaps ? 1.33 : 1);
            if (w * h > largest.px) largest = { px: w * h, label: `${w}×${h}` };
          }
        }
      }
    });
    texStats = { count: seen.size, mb: bytes / 1048576, largest: largest.label };
  }

  return {
    update() {
      frames++;
      const now = performance.now();
      if (now - last >= 500) {
        fps = (frames * 1000) / (now - last);
        frames = 0;
        last = now;
        if (el.style.display !== 'none') {
          if (texAge++ > 10) {
            measureTextures();
            texAge = 0;
          }
          const r = renderer.info.render;
          el.textContent =
            `FPS        ${fps.toFixed(0)}  (Quest 目標 72)\n` +
            `Draw calls ${r.calls}\n` +
            `三角面     ${r.triangles.toLocaleString()}\n` +
            `貼圖       ${texStats.count} 張，約 ${texStats.mb.toFixed(1)} MB（最大 ${texStats.largest || '-'}）\n` +
            `幾何體     ${renderer.info.memory.geometries}\n` +
            `Shader     ${renderer.info.programs?.length ?? '-'}`;
        }
      }
    },
  };
}
