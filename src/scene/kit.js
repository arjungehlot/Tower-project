import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const std = (color, roughness = 0.8, metalness = 0, extra) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

/* Lay a texture out in metres on whichever way each face points */
function realSize(geo, metric) {
  const p = geo.attributes.position, uv = geo.attributes.uv, a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.sub(a));
    const x = Math.abs(n.x), y = Math.abs(n.y), z = Math.abs(n.z);
    for (let k = i; k < i + 3; k++) {
      if (y >= x && y >= z) uv.setXY(k, p.getX(k) / metric, p.getZ(k) / metric);
      else if (x >= z) uv.setXY(k, p.getZ(k) / metric, p.getY(k) / metric);
      else uv.setXY(k, p.getX(k) / metric, p.getY(k) / metric);
    }
  }
}

/* Collects many small parts and merges them into one mesh per material. */
export class Batch {
  constructor(materials) { this.materials = materials; this.parts = {}; }
  add(mat, geo, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")),
      new THREE.Vector3(1, 1, 1)));
    (this.parts[mat] ||= []).push(g);
    return this;
  }
  box(mat, w, h, d, x, y, z, ry = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, ry); }
  cyl(mat, r0, r1, h, x, y, z, seg = 16) { return this.add(mat, new THREE.CylinderGeometry(r0, r1, h, seg), x, y, z); }
  build(shadow = true) {
    const group = new THREE.Group();
    for (const [k, list] of Object.entries(this.parts)) {
      const geo = mergeGeometries(list), metric = this.materials[k].userData.metric;
      if (metric) realSize(geo, metric);
      const m = new THREE.Mesh(geo, this.materials[k]);
      m.castShadow = shadow && !this.materials[k].transparent;
      m.receiveShadow = true;
      group.add(m);
    }
    return group;
  }
}

export function instanced(geo, mat, items, shadow = true) {
  const m = new THREE.InstancedMesh(geo, mat, items.length);
  const o = new THREE.Object3D();
  items.forEach((it, i) => {
    o.position.set(it.x, it.y, it.z);
    o.scale.set(it.sx ?? it.s ?? 1, it.sy ?? it.s ?? 1, it.sz ?? it.s ?? 1);
    o.rotation.set(0, it.ry ?? 0, 0);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
    if (it.color) m.setColorAt(i, new THREE.Color(it.color));
  });
  m.castShadow = m.receiveShadow = shadow;
  m.frustumCulled = false;
  return m;
}

export function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function disposeTree(root) {
  const shared = [];
  root.traverse((o) => { if (o.userData.shared) shared.push(o); });
  shared.forEach((o) => o.removeFromParent()); // loaded furniture stays in memory for the next room
  const drop = (t) => { if (t && !t.userData.shared) t.dispose(); };
  root.traverse((o) => {
    o.geometry?.dispose();
    for (const m of [].concat(o.material ?? [])) { drop(m.map); drop(m.emissiveMap); m.dispose(); }
  });
}
