import * as THREE from 'three';
import { FONT_FAMILY, SERIF_FAMILY } from './canvasText.js';

// 3D panels (intro cards, mode HUDs, menus) drawn on one canvas. They work the same
// on desktop (crosshair click) and in VR (controller ray), so there is no separate
// HTML UI to keep in sync. Buttons get invisible hit planes whose userData.buttonId
// is matched by the interaction system.

const PX_PER_M = 1100;

// Wraps text to a pixel width. CJK text may break between any two characters;
// ASCII words stay whole; closing punctuation never starts a line.
export function wrapText(g, text, maxWidth) {
  const tokens = text.match(/[A-Za-z0-9.,:;%°±×\-–—/()+'"!?]+|\s+|./gu) || [];
  const lines = [];
  let line = '';
  for (const tok of tokens) {
    const next = line + tok;
    if (g.measureText(next).width <= maxWidth || line === '') {
      line = next;
      continue;
    }
    if (/^[，。、：；！？）」』〕…]$/.test(tok)) {
      line = next; // keep punctuation with the previous character
      continue;
    }
    lines.push(line.trimEnd());
    line = tok.trimStart();
  }
  if (line.trim()) lines.push(line.trimEnd());
  return lines;
}

/**
 * makePanel({ width, blocks, buttons, accent })
 *  blocks:  [{ text, size, color, weight, gap, bg }]  – wrapped paragraphs
 *  buttons: [{ id, label, primary }]                   – a row at the bottom
 * Returns { group, height, buttons: { id: hitMesh } }.
 */
export function makePanel({ width = 0.9, blocks = [], buttons = [], accent = '#7fd4ff', bg = 'rgba(8,14,38,0.94)', padding = 44 }) {
  const W = Math.round(width * PX_PER_M);
  const measure = document.createElement('canvas').getContext('2d');
  const inner = W - padding * 2;

  // Layout pass.
  const laid = [];
  let y = padding;
  for (const b of blocks) {
    const size = b.size || 34;
    measure.font = `${b.weight || 500} ${size}px ${b.serif ? SERIF_FAMILY : FONT_FAMILY}`;
    const lines = wrapText(measure, b.text, inner - (b.bg ? 24 : 0));
    const lh = size * 1.42;
    const h = lines.length * lh + (b.bg ? 20 : 0);
    laid.push({ ...b, size, lines, lh, y, h });
    y += h + (b.gap ?? size * 0.45);
  }
  const btnH = 92;
  const btnGap = 18;
  if (buttons.length) y += 10;
  const btnY = y;
  if (buttons.length) y += btnH;
  const H = Math.ceil(y + padding);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.fillStyle = bg;
  roundRect(g, 0, 0, W, H, 28);
  g.fill();
  g.strokeStyle = accent;
  g.lineWidth = 4;
  roundRect(g, 2, 2, W - 4, H - 4, 26);
  g.stroke();

  g.textBaseline = 'middle';
  for (const b of laid) {
    if (b.bg) {
      g.fillStyle = b.bg;
      roundRect(g, padding, b.y, inner, b.h, 16);
      g.fill();
    }
    g.font = `${b.weight || 500} ${b.size}px ${b.serif ? SERIF_FAMILY : FONT_FAMILY}`;
    g.fillStyle = b.color || '#e6eeff';
    g.textAlign = b.align || 'left';
    const x = b.align === 'center' ? W / 2 : padding + (b.bg ? 12 : 0);
    b.lines.forEach((ln, k) => g.fillText(ln, x, b.y + (b.bg ? 10 : 0) + b.lh * (k + 0.5)));
  }

  const hits = {};
  const group = new THREE.Group();
  const bw = buttons.length ? (inner - btnGap * (buttons.length - 1)) / buttons.length : 0;
  buttons.forEach((btn, k) => {
    const x = padding + k * (bw + btnGap);
    g.fillStyle = btn.primary ? accent : 'rgba(40,60,110,0.95)';
    roundRect(g, x, btnY, bw, btnH, 18);
    g.fill();
    g.strokeStyle = btn.primary ? '#ffffff' : accent;
    g.lineWidth = 3;
    roundRect(g, x + 1.5, btnY + 1.5, bw - 3, btnH - 3, 17);
    g.stroke();
    g.font = `700 ${btn.size || 42}px ${FONT_FAMILY}`;
    g.fillStyle = btn.primary ? '#06122e' : '#ffffff';
    g.textAlign = 'center';
    let label = btn.label;
    const maxW = bw - 16;
    if (g.measureText(label).width > maxW) g.font = `700 ${Math.floor(((btn.size || 42) * maxW) / g.measureText(label).width)}px ${FONT_FAMILY}`;
    g.fillText(label, x + bw / 2, btnY + btnH / 2);

    // Hit plane in metres, slightly in front of the panel surface.
    const hit = new THREE.Mesh(new THREE.PlaneGeometry(bw / PX_PER_M, btnH / PX_PER_M), HIT_MATERIAL);
    hit.position.set((x + bw / 2 - W / 2) / PX_PER_M, -(btnY + btnH / 2 - H / 2) / PX_PER_M, 0.004);
    hit.userData.buttonId = btn.id;
    hit.name = `button-${btn.id}`;
    hit.renderOrder = 3;
    hit.userData.onHover = (on) => (hit.material = on ? HOVER_MATERIAL : HIT_MATERIAL);
    group.add(hit);
    hits[btn.id] = hit;
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(W / PX_PER_M, H / PX_PER_M),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, side: THREE.DoubleSide })
  );
  face.userData.isPanel = true; // blocks clicks/teleport behind it
  face.renderOrder = 2;
  group.add(face);
  group.userData.size = { width: W / PX_PER_M, height: H / PX_PER_M };
  group.userData.dispose = () => {
    tex.dispose();
    face.geometry.dispose();
    face.material.dispose();
    for (const h of Object.values(hits)) h.geometry.dispose();
  };
  return { group, height: H / PX_PER_M, width: W / PX_PER_M, buttons: hits };
}

// Invisible but raycastable.
const HIT_MATERIAL = new THREE.MeshBasicMaterial({ visible: false });
const HOVER_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, depthWrite: false, toneMapped: false });

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

// Places `obj` at `distance` in front of the viewer (camera world pose), level, facing them.
export function placeInFront(obj, camera, distance = 1.3, dy = -0.2) {
  const pos = new THREE.Vector3();
  const dir = new THREE.Vector3();
  camera.getWorldPosition(pos);
  camera.getWorldDirection(dir);
  dir.y = 0;
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, -1);
  dir.normalize();
  obj.position.copy(pos).addScaledVector(dir, distance);
  obj.position.y = pos.y + dy;
  obj.lookAt(pos); // tilted to face the eyes, so low panels stay readable
}
