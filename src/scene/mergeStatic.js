import * as THREE from 'three';
import overlap from '../config/overlap-levels.json';

// Performance: the school model has ~670 visible meshes and 473 materials that mostly
// differ only in colour. At load time, bake colour into vertex colours and merge meshes
// whose remaining material settings match, per CELL-sized area so off-screen parts are
// still culled. The .glb is not modified.
// Meshes that lie exactly on another one get a small depth offset (overlap-levels.json),
// so the two don't flicker through each other.
const CELL = 14; // m

export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  const box = new THREE.Box3();
  const c = new THREE.Vector3();
  const mats = new Map();
  const q = (v) => Math.round((v ?? 0) * 10) / 10;
  let before = 0;
  root.traverseVisible((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
    before++;
    const m = o.material;
    const a = o.geometry.attributes;
    const plain = m.isMeshStandardMaterial && !m.isMeshPhysicalMaterial && !Object.values(m).some((v) => v?.isTexture);
    // Plain materials are keyed by everything except colour.
    const level = overlap.levels[o.name] || 0;
    const matKey = plain
      ? [level, 'p', q(m.roughness), q(m.metalness), m.emissive.getHexString(), m.emissiveIntensity, m.transparent, m.opacity, m.side, m.alphaTest, m.depthWrite].join()
      : `${level},${m.uuid}`;
    box.setFromObject(o).getCenter(c);
    const key = `${matKey}|${a.normal ? 'n' : ''}${plain ? '' : (a.uv ? 'u' : '') + (a.color ? 'c' : '')}|${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
    if (!mats.has(matKey)) {
      let mat = m;
      if (plain) {
        mat = m.clone();
        mat.color.set(0xffffff);
        mat.vertexColors = true;
        mat.name = 'merged-plain';
      }
      if (level) {
        if (!plain) mat = m.clone();
        Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -0.1 * level, polygonOffsetUnits: -2 * level });
      }
      mats.set(matKey, mat);
    }
    if (!groups.has(key)) groups.set(key, { material: mats.get(matKey), plain, meshes: [], hasN: !!a.normal, hasUV: !plain && !!a.uv, hasC: plain || !!a.color });
    groups.get(key).meshes.push(o);
  });

  const merged = new THREE.Group();
  merged.name = 'school-merged';
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (const { material, plain, meshes, hasN, hasUV, hasC } of groups.values()) {
    let vCount = 0, iCount = 0;
    for (const m of meshes) {
      vCount += m.geometry.attributes.position.count;
      iCount += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3);
    const nor = hasN ? new Float32Array(vCount * 3) : null;
    const uv = hasUV ? new Float32Array(vCount * 2) : null;
    const col = hasC ? new Float32Array(vCount * 3) : null;
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    let vo = 0, io = 0;
    for (const m of meshes) {
      const g = m.geometry;
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, K = g.attributes.color;
      const useK = K && m.material.vertexColors;
      const mc = m.material.color;
      nm.getNormalMatrix(m.matrixWorld);
      for (let k = 0; k < P.count; k++) {
        const o3 = (vo + k) * 3;
        v.fromBufferAttribute(P, k).applyMatrix4(m.matrixWorld).toArray(pos, o3);
        if (nor) v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize().toArray(nor, o3);
        if (uv) {
          uv[(vo + k) * 2] = U.getX(k);
          uv[(vo + k) * 2 + 1] = U.getY(k);
        }
        if (col) {
          col[o3] = (plain ? mc.r : 1) * (useK ? K.getX(k) : 1);
          col[o3 + 1] = (plain ? mc.g : 1) * (useK ? K.getY(k) : 1);
          col[o3 + 2] = (plain ? mc.b : 1) * (useK ? K.getZ(k) : 1);
        }
      }
      // Mirrored transforms flip winding: swap two indices so faces stay front-facing.
      const flip = m.matrixWorld.determinant() < 0;
      const n = g.index ? g.index.count : P.count;
      const at = (k) => vo + (g.index ? g.index.getX(k) : k);
      for (let k = 0; k < n; k += 3) {
        idx[io++] = at(k);
        idx[io++] = at(k + (flip ? 2 : 1));
        idx[io++] = at(k + (flip ? 1 : 2));
      }
      vo += P.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = `merged:${meshes[0].name}+${meshes.length - 1}`;
    mesh.matrixAutoUpdate = false;
    merged.add(mesh);
  }
  for (const { meshes } of groups.values()) for (const m of meshes) m.parent.remove(m);
  root.add(merged);
  return { before, after: merged.children.length };
}
