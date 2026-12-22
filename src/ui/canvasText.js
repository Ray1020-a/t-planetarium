import * as THREE from 'three';

// Open-source font (Noto Sans TC, SIL OFL 1.1), subset to the characters the app uses by
// scripts/build-font.mjs and declared with @font-face in index.html. Every canvas label
// uses it, so desktop and Quest render identical text regardless of installed fonts.
export const FONT_NAME = 'Planetarium Noto Sans TC';
export const FONT_FAMILY = `"${FONT_NAME}", sans-serif`;
// Noto Serif TC (OFL 1.1) for poems and names on arrival; holds only the characters used there.
export const SERIF_NAME = 'Planetarium Noto Serif TC';
export const SERIF_FAMILY = `"${SERIF_NAME}", ${FONT_FAMILY}`;

// Canvas text does not wait for web fonts: load both weights before drawing any label.
export async function loadFonts() {
  try {
    await Promise.all([
      ...[500, 700].map((w) => document.fonts.load(`${w} 48px "${FONT_NAME}"`, '天文館')),
      ...[500, 700].map((w) => document.fonts.load(`${w} 48px "${SERIF_NAME}"`, '月')),
    ]);
  } catch (err) {
    console.warn('字型載入失敗，改用系統字型', err);
  }
}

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
    const family = l.serif ? SERIF_FAMILY : FONT_FAMILY;
    g.letterSpacing = l.spacing ? `${l.spacing}px` : '0px';
    g.font = `${l.weight || 500} ${l.size}px ${family}`;
    const avail = width - padding * 2;
    const measured = g.measureText(l.text).width;
    if (measured > avail) g.font = `${l.weight || 500} ${Math.floor((l.size * avail) / measured)}px ${family}`;
    g.fillStyle = l.color || '#ffffff';
    if (l.glow) {
      g.shadowColor = l.glow;
      g.shadowBlur = l.size * 0.4;
    } else {
      g.shadowBlur = 0;
    }
    // `halo`: a dense dark outline glow, for text over bright pictures.
    if (l.halo) for (const blur of [0.7, 0.4, 0.2]) (g.shadowColor = 'rgba(0,0,0,0.95)'), (g.shadowBlur = l.size * blur), g.fillText(l.text, x, y + heights[k] / 2);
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

const measureCtx = document.createElement('canvas').getContext('2d');

// A camera-facing label sprite `height` meters tall.
export function makeLabelSprite(text, height, { color = '#ffffff', glow = '#6fa8ff', size = 72, bg = null } = {}) {
  measureCtx.font = `600 ${size}px ${FONT_FAMILY}`;
  const { texture, aspect } = makeTextTexture([{ text, size, color, glow, weight: 600 }], {
    width: Math.ceil(measureCtx.measureText(text).width + 40),
    padding: 12,
    lineGap: 0.2,
    bg,
    radius: 20,
  });
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }));
  sprite.scale.set(height * aspect, height, 1);
  return sprite;
}
