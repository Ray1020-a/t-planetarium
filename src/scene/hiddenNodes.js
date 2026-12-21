// Hide model nodes at runtime by exact name; the .glb itself is never modified.
// Names are compared after GLTFLoader's sanitizing (it strips "/", ".", ":", "[", "]").
export function sanitizeNodeName(name) {
  return name.replace(/\s/g, '_').replace(/[[\].:/]/g, '');
}

export function applyHiddenNodes(root, names) {
  const wanted = new Set(names.map(sanitizeNodeName));
  const found = new Set();
  root.traverse((obj) => {
    if (wanted.has(obj.name)) {
      obj.visible = false;
      found.add(obj.name);
    }
  });
  const missing = [...wanted].filter((n) => !found.has(n));
  if (missing.length) console.warn('scene.json 中找不到這些節點：', missing);
  return { hidden: found.size, missing };
}
