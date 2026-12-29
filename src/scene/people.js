import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { std } from "./kit";

/* Scanned people with recorded movement (Microsoft Rocketbox, MIT licence;
   see public/people/LICENSE.txt). Models load once and are shared: each
   figure in the scene is a light copy with its own skeleton. */
const BASE = `${import.meta.env.BASE_URL}people/`;
export const MODELS = ["business_female_01", "male_adult_08", "female_adult_14", "business_male_05", "female_adult_02", "male_adult_13",
  "business_female_02", "male_adult_12", "female_adult_09", "male_adult_02", "female_adult_15", "business_male_06", "male_adult_14", "male_adult_10"];

const texture = (file, colour) => {
  const t = new THREE.TextureLoader().load(BASE + file);
  t.anisotropy = 4;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
};
const models = new Map();
function loadModel(id) {
  if (!models.has(id)) models.set(id, new GLTFLoader().loadAsync(`${BASE}${id}.glb`).then(({ scene }) => {
    // One mesh per material instead of one per body part
    const parts = [], byMat = {};
    scene.traverse((o) => { if (o.isSkinnedMesh) parts.push(o); });
    parts.forEach((o) => (byMat[o.material.name] ||= []).push(o));
    for (const [name, list] of Object.entries(byMat)) {
      const kind = name.split("_")[0], first = list[0];
      const n = list.reduce((s, o) => s + o.geometry.index.count, 0), index = new Uint32Array(n);
      let at = 0;
      list.forEach((o) => { index.set(o.geometry.index.array, at); at += o.geometry.index.count; if (o !== first) o.removeFromParent(); });
      const geo = first.geometry.clone();
      geo.setIndex(new THREE.BufferAttribute(index, 1));
      first.geometry = geo;
      if (kind === "opacity") first.material = std("#ffffff", 0.6, 0, { map: texture(`${id}_opacity_color.webp`, true), alphaTest: 0.42, side: THREE.DoubleSide });
      else if (kind === "glasses") first.material = std("#16181b", 0.2, 0, { transparent: true, opacity: 0.35 });
      else first.material = std("#ffffff", kind === "head" ? 0.58 : 0.86, 0, { map: texture(`${id}_${kind}_color.webp`, true), normalMap: texture(`${id}_${kind}_normal.webp`), envMapIntensity: 0.9 });
      first.castShadow = first.receiveShadow = true;
      first.frustumCulled = false;
    }
    return scene;
  }));
  return models.get(id);
}

/* Movements are stored as rounded whole numbers: quaternions x 32767, metres x 10000 */
let moves = null;
const loadMoves = () => (moves ||= Promise.all([fetch(`${BASE}moves.json`).then((r) => r.json()), fetch(`${BASE}moves.bin`).then((r) => r.arrayBuffer())]).then(([list, bin]) => {
  const raw = new Int16Array(bin), clips = {};
  for (const c of list) {
    const times = Float32Array.from({ length: c.frames }, (_, i) => (i * c.dur) / (c.frames - 1));
    const tracks = c.tracks.filter(([bone]) => bone.startsWith("Bip01")).map(([bone, kind, keys, at]) => {
      const q = kind === "q", size = q ? 4 : 3, v = Float32Array.from(raw.subarray(at, at + keys * size), (x) => x / (q ? 32767 : 100));
      return new (q ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack)(`${bone}.${q ? "quaternion" : "position"}`, keys === 1 ? [0] : times, v);
    });
    clips[c.name] = new THREE.AnimationClip(c.name, c.dur, tracks);
    clips[c.name].speed = c.speed;
  }
  return clips;
}));
/* Fetch everyone quietly after the first view is up, so rooms open populated */
export async function preloadPeople() {
  await loadMoves();
  for (const id of MODELS) await loadModel(id);
}

const mugGeo = new THREE.CylinderGeometry(0.036, 0.031, 0.095, 24), mugMat = std("#efece4", 0.35);
const pick = (list, p) => list[Math.floor(p.phase * 7.3) % list.length];
function moveFor(p, pose) {
  if (pose === "walk") return pick(["walk_neutral", "walk_neutral_01"], p);
  if (pose === "sit") return p.act === "work" ? "sit_table_idle_neutral_01" : pick(["sit_table_idle_neutral_01", "sit_chair_idle_neutral_01"], p);
  return p.act === "coffee" ? "drink_idle" : p.act === "meet" ? pick(["gestic_talk_neutral_01", "gestic_listen_neutral_01"], p) : "idle_neutral_01";
}

/* spot: {x, z, ry, pose: "sit"|"stand"|"walk", path?} */
export function createPerson(p, spot) {
  const root = new THREE.Group(), id = MODELS[(p.model ?? Math.floor(p.phase * 31)) % MODELS.length];
  const walk = spot.pose === "walk", sex = id.includes("female") ? "f" : "m";
  // Chairs are a fixed height, so only people on their feet vary
  root.scale.setScalar(spot.pose === "sit" ? 1 : 0.97 + (p.phase % 1) * 0.06);
  root.position.set(spot.x, 0, spot.z);
  root.rotation.y = spot.ry ?? 0;

  let mixer = null, asked = false, speed = 1.2, fingers = [], head = null;
  const e = new THREE.Euler(), q = new THREE.Quaternion();
  async function load() {
    asked = true;
    const [scene, clips] = await Promise.all([loadModel(id), loadMoves()]);
    const body = clone(scene), clip = clips[`${sex}_${moveFor(p, spot.pose)}`];
    body.scale.setScalar(0.01); // the scans are in centimetres
    root.add(body);
    if (clip.speed) speed = clip.speed * root.scale.x;
    mixer = new THREE.AnimationMixer(body);
    const a = mixer.clipAction(clip);
    a.timeScale = walk ? 1 : 0.9 + (p.phase % 1) * 0.2;
    a.play();
    mixer.update((p.phase * 1.7) % clip.duration);
    head = body.getObjectByName("Bip01_Head");
    if (p.act === "work") for (const s of ["L", "R"]) for (const f of [1, 2, 3, 4]) fingers.push(body.getObjectByName(`Bip01_${s}_Finger${f}`));
    if (p.act === "coffee") {
      const mug = new THREE.Mesh(mugGeo, mugMat);
      mug.scale.setScalar(100); mug.position.set(10, -4, 0); mug.rotation.x = Math.PI / 2; mug.castShadow = true;
      body.getObjectByName("Bip01_R_Hand")?.add(mug);
    }
  }

  let len = 0;
  const seg = [];
  if (spot.path) spot.path.forEach((a, i) => {
    const b = spot.path[(i + 1) % spot.path.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    seg.push({ a, b, l, ry: Math.atan2(b[0] - a[0], b[1] - a[1]) }); len += l;
  });

  return {
    root, person: p,
    update(t, dt) {
      if (!asked) load().catch((err) => console.error("Could not load a person", err));
      if (walk) {
        let d = (t * speed + p.phase * 3.7) % len, i = 0;
        while (d > seg[i].l) d -= seg[i++].l;
        const s = seg[i], k = d / s.l;
        root.position.x = s.a[0] + (s.b[0] - s.a[0]) * k;
        root.position.z = s.a[1] + (s.b[1] - s.a[1]) * k;
        let dr = s.ry - root.rotation.y;
        dr = Math.atan2(Math.sin(dr), Math.cos(dr));
        root.rotation.y += dr * Math.min(1, dt * 5);
      }
      if (!mixer) return;
      mixer.update(dt);
      if (fingers.length) { // typing in bursts, eyes moving between screen and keys
        const burst = Math.sin(t * 0.55 + p.phase * 4) > -0.35 ? 1 : 0;
        fingers.forEach((f, i) => f?.quaternion.multiply(q.setFromEuler(e.set(0, 0, burst * 0.16 * Math.max(0, Math.sin(t * 11 + p.phase * 9 + i * 2.3))))));
        head?.quaternion.multiply(q.setFromEuler(e.set(0, 0, 0.05 * Math.sin(t * 0.31 + p.phase))));
      }
    },
  };
}
