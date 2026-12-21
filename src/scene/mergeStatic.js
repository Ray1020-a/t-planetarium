import * as THREE from 'three';

// Quest performance: the school model has ~700 meshes (≈700 draw calls). At load time,
// merge every visible static mesh that shares a material into one mesh per material
// (positions/normals baked to world space, quantized attributes expanded to float).
// The .glb is not modified. Hidden nodes stay out; lights and non-mesh nodes are kept.
export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const groups = new Map(); // key → { material, meshes }
  root.traverseVisible((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
    const a = o.geometry.attributes;
    const key = `${o.material.uuid}|${a.normal ? 'n' : ''}${a.uv ? 'u' : ''}${a.color ? 'c' : ''}`;
    if (!groups.has(key)) groups.set(key, { material: o.material, meshes: [], hasN: !!a.normal, hasUV: !!a.uv, hasC: !!a.color });
    groups.get(key).meshes.push(o);
  });

  const merged = new THREE.Group();
  merged.name = 'school-merged';
  let before = 0;
  const v = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  for (const { material, meshes, hasN, hasUV, hasC } of groups.values()) {
    before += meshes.length;
    let vCount = 0, iCount = 0;
    for (const m of meshes) {
      vCount += m.geometry.attributes.position.count;
      iCount += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
    }
    const pos = new Float32Array(vCount * 3);
    const nor = hasN ? new Float32Array(vCount * 3) : null;
    const uv = hasUV ? new Float32Array(vCount * 2) : null;
    const col = hasC ? new Float32Array(vCount * 4) : null;
    const idx = vCount > 65535 ? new Uint32Array(iCount) : new Uint16Array(iCount);
    let vo = 0, io = 0;
    for (const m of meshes) {
      const g = m.geometry;
      const P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, Cc = g.attributes.color;
      nm.getNormalMatrix(m.matrixWorld);
      for (let k = 0; k < P.count; k++) {
        v.fromBufferAttribute(P, k).applyMatrix4(m.matrixWorld);
        pos.set([v.x, v.y, v.z], (vo + k) * 3);
        if (nor) {
          v.fromBufferAttribute(N, k).applyMatrix3(nm).normalize();
          nor.set([v.x, v.y, v.z], (vo + k) * 3);
        }
        if (uv) uv.set([U.getX(k), U.getY(k)], (vo + k) * 2);
        if (col) col.set([Cc.getX(k), Cc.getY(k), Cc.getZ(k), Cc.itemSize > 3 ? Cc.getW(k) : 1], (vo + k) * 4);
      }
      // Mirrored transforms flip winding: swap two indices so faces stay front-facing.
      const flip = m.matrixWorld.determinant() < 0;
      const n = g.index ? g.index.count : P.count;
      for (let k = 0; k < n; k += 3) {
        const i0 = g.index ? g.index.getX(k) : k, i1 = g.index ? g.index.getX(k + 1) : k + 1, i2 = g.index ? g.index.getX(k + 2) : k + 2;
        idx[io++] = vo + i0;
        idx[io++] = vo + (flip ? i2 : i1);
        idx[io++] = vo + (flip ? i1 : i2);
      }
      vo += P.count;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    if (nor) geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = `merged:${meshes[0].name}${meshes.length > 1 ? `+${meshes.length - 1}` : ''}`;
    mesh.matrixAutoUpdate = false;
    merged.add(mesh);
    for (const m of meshes) {
      m.parent.remove(m);
      m.geometry.dispose();
    }
  }
  root.add(merged);
  return { before, after: merged.children.length };
}
