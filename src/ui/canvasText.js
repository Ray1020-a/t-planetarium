import * as THREE from 'three';

export const FONT_FAMILY = '"Noto Sans TC", "Microsoft JhengHei", "PingFang TC", sans-serif';

// Renders lines of text into a CanvasTexture. `lines`: [{ text, size, color, weight }].
// Returns { texture, aspect } where aspect = width / height of the canvas.
export function makeTextTexture(lines, { width = 1024, padding = 48, lineGap = 0.35, bg = null, radius = 32, border = null, align = 'center' } = {}) {
  const heights = lines.map((l) => l.size * (1 + lineGap));
  const height = Math.ceil(heights.reduce((a, b) => a + b, 0) + padding * 2);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');

  if (bg) {
    g.fillStyle = bg;
    roundRect(g, 0, 0, width, height, radius);
    g.fill();
  }
  if (border) {
    g.strokeStyle = border;
    g.lineWidth = 4;
    roundRect(g, 2, 2, width - 4, height - 4, radius);
    g.stroke();
  }

  let y = padding;
  g.textBaseline = 'middle';
  g.textAlign = align;
  const x = align === 'center' ? width / 2 : padding;
  lines.forEach((l, k) => {
    g.font = `${l.weight || 500} ${l.size}px ${FONT_FAMILY}`;
    g.fillStyle = l.color || '#ffffff';
    if (l.glow) {
      g.shadowColor = l.glow;
      g.shadowBlur = l.size * 0.4;
    } else {
      g.shadowBlur = 0;
    }
    g.fillText(l.text, x, y + heights[k] / 2);
    y += heights[k];
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: width / height };
}

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// A flat text panel (Mesh) `width` meters wide; height follows the texture aspect.
export function makeTextPanel(lines, width, options = {}) {
  const { texture, aspect } = makeTextTexture(lines, options);
  const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, width / aspect), mat);
  return mesh;
}

// A camera-facing label sprite `height` meters tall.
export function makeLabelSprite(text, height, { color = '#ffffff', glow = '#6fa8ff', size = 72, bg = null } = {}) {
  const { texture, aspect } = makeTextTexture([{ text, size, color, glow, weight: 600 }], {
    width: Math.max(256, Math.ceil(text.length * size * 1.1 + 64)),
    padding: 16,
    bg,
    radius: 20,
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
  sprite.scale.set(height * aspect, height, 1);
  return sprite;
}
