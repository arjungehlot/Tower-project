import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { std } from "./kit";

/* Photographed materials and scanned furniture from Poly Haven (CC0). Images
   are shared for the life of the page, so rooms must not dispose of them. */
const MAT = `${import.meta.env.BASE_URL}materials/`, FURN = `${import.meta.env.BASE_URL}furniture/`;
const cache = new Map();
const keep = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const tile = (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.userData.shared = true; return t; };

/* Images still on their way. A room stays behind the fade until they arrive. */
const waiting = new Set();
const track = (start) => { const p = new Promise(start).finally(() => waiting.delete(p)); waiting.add(p); };
export const settled = (limit) => Promise.race([Promise.all(waiting), new Promise((r) => setTimeout(r, limit))]);

const photo = (file, colour) => keep(file, () => {
  let t; track((done) => { t = tile(new THREE.TextureLoader().load(`${MAT}${file}.jpg`, done, undefined, done)); });
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
});
/* The same photo with its own colour removed, so a room can tint it.
   `layout` can redraw it, for example as carpet tiles laid at right angles. */
const neutral = (name, contrast, layout) => keep(`${name}|${contrast}|${layout?.name}`, () => {
  const S = 1024, c = document.createElement("canvas"); c.width = c.height = S;
  const x = c.getContext("2d", { willReadFrequently: true });
  x.fillStyle = "#d8d8d8"; x.fillRect(0, 0, S, S);
  const t = tile(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace;
  const img = new Image();
  img.onload = () => {
    (layout ?? ((g) => g.drawImage(img, 0, 0, S, S)))(x, img, S);
    const im = x.getImageData(0, 0, S, S), d = im.data; let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1;
    const mean = sum / (d.length / 4);
    for (let i = 0; i < d.length; i += 4) { const v = 216 + ((d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1) - mean) * contrast * (110 / mean); d[i] = d[i + 1] = d[i + 2] = v; }
    x.putImageData(im, 0, 0);
    t.needsUpdate = true;
  };
  track((done) => { img.addEventListener("load", done); img.addEventListener("error", done); });
  img.src = `${MAT}${name}_color.jpg`;
  return t;
});
function carpetTiles(g, img, S) {
  const h = S / 2;
  [[0, 0, 0], [1, 0, 1], [0, 1, 1], [1, 1, 0]].forEach(([i, j, turn]) => {
    g.save(); g.translate(i * h + h / 2, j * h + h / 2); g.rotate(turn * Math.PI / 2);
    g.drawImage(img, turn ? 200 : 0, 0, 700, 700, -h / 2, -h / 2, h, h);
    g.fillStyle = turn ? "rgba(0,0,0,.09)" : "rgba(255,255,255,.02)"; g.fillRect(-h / 2, -h / 2, h, h); g.restore();
    g.strokeStyle = "rgba(0,0,0,.3)"; g.lineWidth = 2; g.strokeRect(i * h, j * h, h, h);
  });
}

/* metric: how many metres one repeat of the photo covers. Batch lays it out
   in real size on every face, so the grain never stretches. */
const make = (name, metric, { color = "#ffffff", tint, contrast = 1, bump = 1, layout, rough = 1, ...extra } = {}) => {
  const m = std(tint ?? color, rough, 0, {
    map: tint ? neutral(name, contrast, layout) : photo(`${name}_color`, true),
    normalMap: photo(`${name}_normal`), roughnessMap: photo(`${name}_rough`), ...extra });
  m.normalScale.setScalar(bump);
  m.userData.metric = metric;
  return m;
};
export const surface = {
  carpet: (tint) => make("dirty_carpet", 1, { tint, contrast: 0.55, bump: 1.1, layout: carpetTiles }),
  concrete: (o) => make("concrete_floor_painted", 2.4, { tint: "#aaa69d", contrast: 0.8, bump: 0.6, ...o }),
  lightWood: (tint) => make("white_oak_veneer", 1.5, { tint, contrast: 0.8, bump: 0.25, rough: 0.85 }),
  walnut: (o) => make("walnut_veneer", 1.6, { bump: 0.25, rough: 0.9, ...o }),
  oak: (o) => make("oak_veneer_01", 1.8, { bump: 0.25, rough: 0.9, ...o }),
  plaster: (color) => {
    const m = std(color, 0.93, 0, { normalMap: photo("painted_plaster_wall_normal") });
    m.normalScale.setScalar(0.22); m.userData.metric = 2; return m;
  },
  cloth: (tint) => make("denim_fabric", 0.5, { tint, contrast: 0.5, bump: 0.7 }),
  leather: (tint) => make("leather_white", 0.8, { tint, contrast: 0.7, bump: 0.8 }),
  marble: (o) => make("marble_01", 3.2, { bump: 0.35, ...o }),
  granite: (o) => make("granite_tile", 3, { bump: 0.7, ...o }),
};

/* Fetch the photos ahead of the first room */
export const preloadSurfaces = () => ["carpet", "lightWood", "cloth", "leather"].forEach((k) => surface[k]("#ffffff").dispose())
  || ["concrete", "walnut", "oak", "marble", "granite"].forEach((k) => surface[k]().dispose()) || surface.plaster("#ffffff").dispose();

/* Mineral-fibre ceiling tile: fine pinholes and a recessed metal grid */
export const ceilingTile = () => keep("ceiling", () => {
  const S = 512, c = document.createElement("canvas"); c.width = c.height = S;
  const g = c.getContext("2d");
  g.fillStyle = "#f1f0ec"; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 5200; i++) { g.fillStyle = `rgba(60,55,48,${0.08 + Math.random() * 0.25})`; g.beginPath(); g.arc(Math.random() * S, Math.random() * S, 0.5 + Math.random() * 1.1, 0, 7); g.fill(); }
  g.strokeStyle = "#8f8c86"; g.lineWidth = 16; g.strokeRect(0, 0, S, S); g.strokeStyle = "#fbfaf7"; g.lineWidth = 10; g.strokeRect(0, 0, S, S);
  const t = tile(new THREE.CanvasTexture(c)); t.colorSpace = THREE.SRGBColorSpace; return t;
});

/* Scanned furniture. Returns a group at once and fills it when it has loaded. */
const gltf = (name) => keep(`gltf:${name}`, () => new GLTFLoader().loadAsync(`${FURN}${name}/${name}.gltf`).then(({ scene }) => {
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    if (/leaves/.test(o.material.name)) Object.assign(o.material, { alphaTest: 0.45, side: THREE.DoubleSide, transparent: false });
  });
  return scene;
}));
export function furniture(name, x, z, { ry = 0, scale = 1, y = 0, only } = {}) {
  const g = new THREE.Group();
  g.position.set(x, y, z); g.rotation.y = ry; g.scale.setScalar(scale);
  g.userData.shared = true;
  gltf(name).then((scene) => {
    const copy = scene.clone();
    if (only) { const drop = []; copy.traverse((o) => { if (o.isMesh && !only.test(o.material.name)) drop.push(o); }); drop.forEach((o) => o.removeFromParent()); }
    g.add(copy);
  }).catch((e) => console.error("Could not load furniture", e));
  return g;
}
