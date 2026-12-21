import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import fs from 'node:fs';
import path from 'node:path';

const GLB_PATH = path.resolve('local-assets/tschool.glb');
const OUT_JSON = path.resolve('screenshots/stage0/node-report.json');

function bboxOf(mesh, worldMatrix) {
  // Sample mesh accessor positions transformed by worldMatrix, return min/max.
  let min = [Infinity, Infinity, Infinity];
  let max = [-Infinity, -Infinity, -Infinity];
  for (const prim of mesh.listPrimitives()) {
    const posAccessor = prim.getAttribute('POSITION');
    if (!posAccessor) continue;
    const arr = posAccessor.getArray();
    const stride = posAccessor.getElementSize();
    for (let i = 0; i < arr.length; i += stride) {
      const local = [arr[i], arr[i + 1], arr[i + 2]];
      const world = applyMatrix4(local, worldMatrix);
      for (let k = 0; k < 3; k++) {
        if (world[k] < min[k]) min[k] = world[k];
        if (world[k] > max[k]) max[k] = world[k];
      }
    }
  }
  return { min, max };
}

function applyMatrix4(v, m) {
  const [x, y, z] = v;
  const w = m[3] * x + m[7] * y + m[11] * z + m[15];
  const wInv = w !== 0 ? 1 / w : 1;
  return [
    (m[0] * x + m[4] * y + m[8] * z + m[12]) * wInv,
    (m[1] * x + m[5] * y + m[9] * z + m[13]) * wInv,
    (m[2] * x + m[6] * y + m[10] * z + m[14]) * wInv,
  ];
}

function multiplyMatrices(a, b) {
  // column-major 4x4, a * b
  const out = new Array(16).fill(0);
  for (let col = 0; col < 4; col++) {
    for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += a[k * 4 + row] * b[col * 4 + k];
      }
      out[col * 4 + row] = sum;
    }
  }
  return out;
}

function composeMatrix(translation, rotation, scale) {
  // quaternion -> matrix, TRS column-major, matches glTF node.matrix convention
  const [x, y, z] = translation;
  const [qx, qy, qz, qw] = rotation;
  const [sx, sy, sz] = scale;

  const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
  const xx = qx * x2, xy = qx * y2, xz = qx * z2;
  const yy = qy * y2, yz = qy * z2, zz = qz * z2;
  const wx = qw * x2, wy = qw * y2, wz = qw * z2;

  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
    (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
    (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
    x, y, z, 1,
  ];
}

const IDENTITY = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];

async function main() {
  if (!fs.existsSync(GLB_PATH)) {
    console.error(`找不到模型：${GLB_PATH}`);
    process.exit(1);
  }

  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(GLB_PATH);
  const root = doc.getRoot();

  const scene = root.listScenes()[0];
  const nodeRows = [];
  let totalMeshCount = 0;
  let totalTriCount = 0;

  // overall bbox across whole model, for unit sanity check
  let sceneMin = [Infinity, Infinity, Infinity];
  let sceneMax = [-Infinity, -Infinity, -Infinity];

  function walk(node, parentWorld) {
    const t = node.getTranslation();
    const r = node.getRotation();
    const s = node.getScale();
    const local = composeMatrix(t, r, s);
    const world = multiplyMatrices(parentWorld, local);

    const mesh = node.getMesh();
    let meshInfo = null;
    if (mesh) {
      totalMeshCount++;
      let triCount = 0;
      for (const prim of mesh.listPrimitives()) {
        const indices = prim.getIndices();
        const pos = prim.getAttribute('POSITION');
        if (indices) {
          triCount += indices.getCount() / 3;
        } else if (pos) {
          triCount += pos.getCount() / 3;
        }
      }
      totalTriCount += triCount;
      const bbox = bboxOf(mesh, world);
      if (isFinite(bbox.min[0])) {
        for (let k = 0; k < 3; k++) {
          sceneMin[k] = Math.min(sceneMin[k], bbox.min[k]);
          sceneMax[k] = Math.max(sceneMax[k], bbox.max[k]);
        }
      }
      meshInfo = {
        primitiveCount: mesh.listPrimitives().length,
        triCount: Math.round(triCount),
        bboxMin: bbox.min.map((v) => +v.toFixed(3)),
        bboxMax: bbox.max.map((v) => +v.toFixed(3)),
        size: [
          +(bbox.max[0] - bbox.min[0]).toFixed(3),
          +(bbox.max[1] - bbox.min[1]).toFixed(3),
          +(bbox.max[2] - bbox.min[2]).toFixed(3),
        ],
      };
    }

    nodeRows.push({
      name: node.getName() || '(unnamed)',
      hasMesh: !!mesh,
      mesh: meshInfo,
      childCount: node.listChildren().length,
    });

    for (const child of node.listChildren()) {
      walk(child, world);
    }
  }

  for (const node of scene.listChildren()) {
    walk(node, IDENTITY);
  }

  const report = {
    file: 'local-assets/tschool.glb',
    totalNodes: nodeRows.length,
    totalMeshNodes: totalMeshCount,
    totalTriangles: Math.round(totalTriCount),
    sceneBBoxMin: sceneMin.map((v) => +v.toFixed(3)),
    sceneBBoxMax: sceneMax.map((v) => +v.toFixed(3)),
    sceneSize: [
      +(sceneMax[0] - sceneMin[0]).toFixed(3),
      +(sceneMax[1] - sceneMin[1]).toFixed(3),
      +(sceneMax[2] - sceneMin[2]).toFixed(3),
    ],
    nodes: nodeRows,
  };

  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2), 'utf-8');

  console.log('=== GLB 節點分析摘要 ===');
  console.log(`節點總數: ${report.totalNodes}`);
  console.log(`含 mesh 的節點數: ${report.totalMeshNodes}`);
  console.log(`三角面總數: ${report.totalTriangles}`);
  console.log(`整體 bounding box (單位): min=${JSON.stringify(report.sceneBBoxMin)} max=${JSON.stringify(report.sceneBBoxMax)}`);
  console.log(`整體尺寸 (單位): ${JSON.stringify(report.sceneSize)}`);
  console.log(`詳細報告已存至: ${OUT_JSON}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
