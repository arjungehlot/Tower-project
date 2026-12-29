import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { looks, whereIs, type Person } from './crowd'
import { canvas, U } from './shared'

/* Scanned people with recorded movement, photographed materials and the potted plant.
   Built from src/scene/people.js and src/scene/surfaces.js; the files stay in src/public.
   People: Microsoft Rocketbox (MIT, see src/public/people/LICENSE.txt). Materials and plant: Poly Haven (CC0). */
const files = {
  ...import.meta.glob('../../../public/people/*.{glb,webp,bin,json}', { query: '?url', import: 'default', eager: true }),
  ...import.meta.glob('../../../public/materials/*.jpg', { query: '?url', import: 'default', eager: true }),
  ...import.meta.glob('../../../public/furniture/**/*.{gltf,bin,jpg}', { query: '?url', import: 'default', eager: true }),
} as Record<string, string>
const byName = new Map(Object.entries(files).map(([k, v]) => [k.split('/').pop()!, v]))
const url = (name: string) => { const u = byName.get(name); if (!u) throw new Error(`Missing 3D file: ${name}`); return u }

/* ───────── photographed materials ───────── */
const maxAniso = 8
const waiting: Promise<unknown>[] = []
export const photosReady = () => Promise.all(waiting)
const photo = (name: string, metric: number, srgb = false) => {
  let t!: THREE.Texture; waiting.push(new Promise<void>((ok) => { t = new THREE.TextureLoader().load(url(name), () => ok(), undefined, () => ok()) }))
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1 / metric); t.anisotropy = maxAniso; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t
}
/** the photo in greys around light grey, so each company's colours can tint it; `tiles` lays it as carpet tiles at right angles */
const grey = (name: string, metric: number, contrast: number, tiles = false) => {
  const S = 1024, c = canvas(S, S, (g) => { g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, S, S) }), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.setScalar(1 / metric); t.anisotropy = maxAniso
  waiting.push(new Promise<void>((ok) => { const img = new Image(); img.onerror = () => ok(); img.onload = () => {
    const x = c.getContext('2d', { willReadFrequently: true })!, h = S / 2
    if (tiles) for (const [i, j, turn] of [[0, 0, 0], [1, 0, 1], [0, 1, 1], [1, 1, 0]]) { x.save(); x.translate(i * h + h / 2, j * h + h / 2); x.rotate((turn * Math.PI) / 2); x.drawImage(img, turn ? 200 : 0, 0, 700, 700, -h / 2, -h / 2, h, h); x.fillStyle = turn ? 'rgba(0,0,0,.07)' : 'rgba(255,255,255,.02)'; x.fillRect(-h / 2, -h / 2, h, h); x.restore(); x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 2; x.strokeRect(i * h, j * h, h, h) }
    else x.drawImage(img, 0, 0, S, S)
    const im = x.getImageData(0, 0, S, S), d = im.data; let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1
    const mean = sum / (d.length / 4); for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 216 + (d[i] * 0.3 + d[i + 1] * 0.6 + d[i + 2] * 0.1 - mean) * contrast * (110 / mean)
    x.putImageData(im, 0, 0); t.needsUpdate = true; ok() }; img.src = url(`${name}_color.jpg`) }))
  return t
}
const set = (name: string, metric: number, o: { grey?: number; tiles?: boolean; bump?: number; rough?: number } = {}) => ({
  map: o.grey ? grey(name, metric, o.grey, o.tiles) : photo(`${name}_color.jpg`, metric, true), normalMap: photo(`${name}_normal.jpg`, metric), roughnessMap: photo(`${name}_rough.jpg`, metric), normalScale: new THREE.Vector2(1, 1).multiplyScalar(o.bump ?? 0.4), roughness: o.rough ?? 1, metalness: 0 })
export const photoSets = () => ({
  carpet: set('dirty_carpet', 1, { grey: 0.5, tiles: true, bump: 0.9 }), wood: set('white_oak_veneer', 1.5, { grey: 1, bump: 0.25, rough: 0.85 }), walnut: set('walnut_veneer', 1.6, { bump: 0.25, rough: 0.9 }),
  marble: set('marble_01', 3.2, { grey: 1.2, bump: 0.15, rough: 0.55 }), granite: set('granite_tile', 3, { grey: 0.9, bump: 0.6, rough: 0.8 }), leather: set('leather_white', 0.8, { grey: 0.7, bump: 0.8 }),
})

/* ───────── potted plant ───────── */
let plantP: Promise<{ geo: THREE.BufferGeometry; mat: THREE.Material }[]> | null = null
/** pot and leaves, origin on the floor, about 0.86 m tall at scale 1 */
export const loadPlant = () => (plantP ??= (() => {
  const man = new THREE.LoadingManager(); man.setURLModifier((u) => (u.startsWith('blob:') || u.startsWith('data:') ? u : byName.get(u.split('?')[0].split('/').pop()!) ?? u))
  return new GLTFLoader(man).loadAsync('potted_plant_02.gltf').then(({ scene }) => { const out: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = []; scene.updateMatrixWorld(true); scene.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || /dirt/.test(m.name + o.parent?.name)) return; const k = m.material as THREE.MeshStandardMaterial, g = m.geometry.clone().applyMatrix4(m.matrixWorld); if (/leaves/.test(k.name)) Object.assign(k, { alphaTest: 0.45, side: THREE.DoubleSide, transparent: false }); out.push({ geo: g, mat: roomLit(k, { value: 1 }) }) }); return out })
})())

/* ───────── people ───────── */
/** room lighting for scanned models: soft light from the ceiling, a little darker below, off with the office lights */
function roomLit<T extends THREE.Material>(m: T, on: { value: number }) {
  m.onBeforeCompile = (s) => { s.uniforms.uOn = on; s.uniforms.uIndoor = U.uIndoor; s.uniforms.uLamp = U.uLamp
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uOn,uIndoor,uLamp;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float up=dot(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz)*.5+.5, side=pow(saturate(dot(normal,normalize(vViewPosition))),.6); totalEmissiveRadiance+=diffuseColor.rgb*uOn*uIndoor*mix(.34,1.02,up)*mix(.6,1.,side)*mix(vec3(1.),vec3(1.06,.96,.84),uLamp); }`) }
  m.customProgramCacheKey = () => 'room'; return m
}
export const MEN = ['business_male_05', 'male_adult_08', 'business_male_06', 'male_adult_13', 'male_adult_12', 'male_adult_02', 'male_adult_14', 'male_adult_10'], WOMEN = ['business_female_01', 'female_adult_14', 'business_female_02', 'female_adult_02', 'female_adult_09', 'female_adult_15']
type Clips = Record<string, THREE.AnimationClip & { speed?: number }>
let clipsP: Promise<Clips> | null = null; const models = new Map<string, Promise<THREE.Group>>()
interface Move { name: string; dur: number; frames: number; speed?: number; tracks: [string, string, number, number][] }
const loadClips = () => (clipsP ??= Promise.all([fetch(url('moves.json')).then((r) => r.json() as Promise<Move[]>), fetch(url('moves.bin')).then((r) => r.arrayBuffer())]).then(([list, bin]) => {
  const raw = new Int16Array(bin), out: Clips = {}
  for (const c of list) { const times = Float32Array.from({ length: c.frames }, (_, i) => (i * c.dur) / (c.frames - 1))
    const tracks = c.tracks.filter(([b]) => b.startsWith('Bip01')).map(([b, kind, keys, at]) => { const q = kind === 'q', n = q ? 4 : 3, v = Float32Array.from(raw.subarray(at, at + keys * n), (x) => x / (q ? 32767 : 100)), T = q ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack; return new T(`${b}.${q ? 'quaternion' : 'position'}`, keys === 1 ? new Float32Array([0]) : times, v) })
    out[c.name] = Object.assign(new THREE.AnimationClip(c.name, c.dur, tracks), { speed: c.speed }) }
  return out }))
const picture = (file: string, srgb: boolean) => new THREE.TextureLoader().loadAsync(url(file)).then((t) => { t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t })
const loadModel = (id: string) => { let p = models.get(id); if (!p) { p = new GLTFLoader().loadAsync(url(`${id}.glb`)).then(async ({ scene }) => {
  const parts: THREE.SkinnedMesh[] = [], by: Record<string, THREE.SkinnedMesh[]> = {}; scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh) }); parts.forEach((o) => (by[(o.material as THREE.Material).name] ||= []).push(o))
  await Promise.all(Object.entries(by).map(async ([name, list]) => { const kind = name.split('_')[0], first = list[0]
    if (list.length > 1) { const index = new Uint32Array(list.reduce((s, o) => s + o.geometry.index!.count, 0)); let at = 0; list.forEach((o) => { index.set(o.geometry.index!.array, at); at += o.geometry.index!.count; if (o !== first) o.removeFromParent() }); const g = first.geometry.clone(); g.setIndex(new THREE.BufferAttribute(index, 1)); first.geometry = g }
    const has = byName.has(`${id}_${kind}_normal.webp`)
    first.material = kind === 'opacity' ? new THREE.MeshStandardMaterial({ map: await picture(`${id}_opacity_color.webp`, true), alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.6 }) : kind === 'glasses' ? new THREE.MeshStandardMaterial({ color: 0x16181b, roughness: 0.2, transparent: true, opacity: 0.35 })
      : new THREE.MeshStandardMaterial({ roughness: kind === 'head' ? 0.58 : 0.86, map: await picture(`${id}_${kind}_color.webp`, true), normalMap: has ? await picture(`${id}_${kind}_normal.webp`, false) : null, envMapIntensity: 0.8 })
    first.castShadow = kind !== 'glasses'; first.receiveShadow = true; first.frustumCulled = false }))
  return scene as THREE.Group }); models.set(id, p) } return p }

const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E = new THREE.Vector3(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), ID = new THREE.Quaternion(), e1 = new THREE.Euler(), Y = new THREE.Vector3(0, 1, 0)
/** one scanned person: walks, stands, sits, talks, looks at things and presses buttons */
export class Actor {
  root = new THREE.Group(); lit = { value: 1 }; person: Person | null = null; yaw = 0; private fresh = true
  private mix: THREE.AnimationMixer; private cur: THREE.AnimationAction | null = null; private name = ''; private bone: Record<string, THREE.Object3D> = {}; private sex: string; private mats: THREE.Material[] = []
  private hand = 0; private handTo = 0; private touch = new THREE.Vector3(); private fix = new THREE.Vector3(); private look = 0; private lookTo = 0; private eye = new THREE.Vector3(); private headYaw = 0; private headPitch = 0
  constructor(readonly id: string, src: THREE.Group, private clips: Clips) {
    const body = clone(src) as THREE.Group; body.scale.setScalar(0.01); this.root.add(body); this.sex = id.includes('female') ? 'f' : 'm'; this.mix = new THREE.AnimationMixer(body)
    body.traverse((o) => { if (o.name.startsWith('Bip01')) this.bone[o.name.slice(6)] = o; const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) { m.material = roomLit((m.material as THREE.Material).clone(), this.lit); this.mats.push(m.material) } })
  }
  play(name: string, rate = 1, fade = 0.3) {
    const clip = this.clips[`${this.sex}_${name}`]; if (!clip) return; if (name === this.name && this.cur) { this.cur.timeScale = rate; return }
    if (this.fresh) this.mix.stopAllAction(); const a = this.mix.clipAction(clip); a.reset(); a.timeScale = rate; a.play(); if (!this.fresh && this.cur && this.cur !== a) { a.crossFadeFrom(this.cur, fade, false) } else a.time = Math.random() * clip.duration; this.cur = a; this.name = name
  }
  speedOf(name: string) { return this.clips[`${this.sex}_${name}`]?.speed ?? 1.3 }
  /** reach out with the right index finger to a point in the scene (null = lower the arm) */
  press(p: THREE.Vector3 | null) { if (p && !this.handTo && this.hand < 0.05) this.fix.set(0, 0, 0); this.handTo = p ? 1 : 0; if (p) this.touch.copy(p) }
  lookAt(p: THREE.Vector3 | null) { this.lookTo = p ? 1 : 0; if (p) this.eye.copy(p) }
  /** jump to a new place without blending from the old one */
  cut() { this.fresh = true; this.hand = this.look = 0; this.headYaw = this.headPitch = 0 }
  set(x: number, y: number, z: number, yaw: number, dt: number) { const r = this.root; r.position.set(x, y, z); if (this.fresh) this.yaw = yaw; else { const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)); this.yaw += d * (1 - Math.exp(-dt * 5.5)) } r.rotation.y = this.yaw }
  update(dt: number) {
    this.mix.update(dt); this.fresh = false; const k = 1 - Math.exp(-dt * 4.2); this.hand += (this.handTo - this.hand) * k; this.look += (this.lookTo - this.look) * (1 - Math.exp(-dt * 3))
    if (this.look > 0.01) this.turnHead(dt); if (this.hand > 0.01) this.reach(this.hand * this.hand * (3 - 2 * this.hand))
  }
  /** turn a bone by a rotation given in scene space */
  private spin(b: THREE.Object3D, d: THREE.Quaternion) { b.parent!.getWorldQuaternion(q3); b.getWorldQuaternion(q2); q2.premultiply(d); b.quaternion.copy(q3.invert().multiply(q2)); b.updateMatrixWorld(true) }
  private turnHead(dt: number) {
    const h = this.bone.Head, n = this.bone.Neck; if (!h) return; this.root.updateMatrixWorld(true); h.getWorldPosition(A); B.copy(this.eye).sub(A); const yaw = Math.atan2(B.x, B.z) - this.yaw, y = THREE.MathUtils.clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -1.05, 1.05), p = THREE.MathUtils.clamp(Math.atan2(B.y - 0.08, Math.hypot(B.x, B.z)), -0.5, 0.5), k = 1 - Math.exp(-dt * 5)
    this.headYaw += (y - this.headYaw) * k; this.headPitch += (p - this.headPitch) * k
    for (const [b, w] of [[n, 0.35], [h, 0.65]] as const) { if (!b) continue; q1.setFromAxisAngle(Y, this.headYaw * w * this.look); C.set(Math.cos(this.yaw + this.headYaw), 0, -Math.sin(this.yaw + this.headYaw)); this.spin(b, q1.multiply(q2.clone().setFromAxisAngle(C, -this.headPitch * w * this.look))) }
  }
  private reach(w: number) {
    const u = this.bone.R_UpperArm, f = this.bone.R_Forearm, h = this.bone.R_Hand, fi = this.bone.R_Finger1, tip = this.bone.R_Finger12; if (!u || !f || !h || !fi) return; this.root.updateMatrixWorld(true)
    u.getWorldPosition(A); f.getWorldPosition(B); h.getWorldPosition(C); const a = A.distanceTo(B), b = B.distanceTo(C), dir = D.set(Math.sin(this.yaw), -0.05, Math.cos(this.yaw)).normalize().clone(), goal = this.touch.clone().add(this.fix).addScaledVector(dir, -0.185)
    const to = goal.sub(A), d = Math.min(to.length(), a + b - 0.004); to.normalize(); const ca = THREE.MathUtils.clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1), sa = Math.sqrt(1 - ca * ca)
    const pole = E.set(-Math.cos(this.yaw) * 0.45, -1, Math.sin(this.yaw) * 0.45); pole.addScaledVector(to, -pole.dot(to)).normalize(); const elbow = A.clone().addScaledVector(to, a * ca).addScaledVector(pole, a * sa), wrist = A.clone().addScaledVector(to, d)
    this.spin(u, q1.setFromUnitVectors(B.sub(A).normalize(), elbow.clone().sub(A).normalize()).slerp(ID, 1 - w).clone()); f.getWorldPosition(B); h.getWorldPosition(C)
    this.spin(f, q1.setFromUnitVectors(C.sub(B).normalize(), wrist.clone().sub(B).normalize()).slerp(ID, 1 - w).clone()); h.getWorldPosition(C); fi.getWorldPosition(B)
    this.spin(h, q1.setFromUnitVectors(B.sub(C).normalize(), dir).slerp(ID, 1 - w).clone())
    // index finger straight, the others curled
    for (const [n, g] of [[1, 0], [2, 1], [3, 1], [4, 1]]) for (const s of ['', '1', '2']) { const b = this.bone[`R_Finger${n}${s}`]; if (b) { e1.set(0, 0, -(s ? 1.25 : 1.0)); q1.setFromEuler(e1); if (g) b.quaternion.slerp(q2.copy(q1), w); else if (s) b.quaternion.slerp(ID, w) } }
    // bring the fingertip itself exactly onto the button
    if (tip && w > 0.6 && this.handTo) { tip.updateWorldMatrix(true, false); tip.getWorldPosition(B).addScaledVector(dir, 0.024); this.fix.add(B.sub(this.touch).multiplyScalar(-0.35)).clampLength(0, 0.14) }
  }
  dispose() { this.mix.stopAllAction(); this.mats.forEach((m) => m.dispose()); this.root.traverse((o) => { const m = o as THREE.SkinnedMesh; if (m.isSkinnedMesh) m.skeleton.dispose() }) }
}

const POS = { x: 0, y: 0, z: 0, ry: 0, moving: false }
/** People near the camera are played by scanned models; everyone further away stays a light instanced figure. */
export class Cast {
  group = new THREE.Group(); hero: Actor | null = null; private free: Actor[] = []; private on = new Map<Person, Actor>(); private got = new Map<string, THREE.Group>(); private clips: Clips | null = null; private dead = false; max = 10
  constructor(private warm: (t: THREE.Object3D) => void) {}
  /** the visitor first, the others quietly afterwards */
  async load(count: number) {
    this.clips = await loadClips(); const ids: string[] = []; for (let i = 0; i < 8; i++) { if (MEN[i]) ids.push(MEN[i]); if (WOMEN[i]) ids.push(WOMEN[i]) }
    for (const id of ids.slice(0, count)) { if (this.dead) return; if (this.got.has(id)) continue; try { const g = await loadModel(id); if (this.dead) return; this.warm(g); this.got.set(id, g) } catch (e) { console.warn('3D person not loaded', id, e) } await new Promise((r) => setTimeout(r, 60)) }
  }
  get ready() { return this.got.size > 0 }
  private make(id: string) { const i = this.free.findIndex((a) => a.id === id); if (i >= 0) return this.free.splice(i, 1)[0]; const g = this.got.get(id); if (!g || !this.clips) return null; const a = new Actor(id, g, this.clips); return a }
  /** dress the visitor; `female` picks the matching model */
  setHero(female: boolean) { const want = [...(female ? WOMEN : MEN), ...MEN, ...WOMEN].find((id) => this.got.has(id)); if (!want || this.hero?.id === want) return; this.dropHero(); this.hero = this.make(want); if (this.hero) { this.hero.cut(); this.group.add(this.hero.root) } }
  dropHero() { if (this.hero) { this.group.remove(this.hero.root); this.hero.press(null); this.hero.lookAt(null); this.free.push(this.hero); this.hero = null } }
  /** choose who is played by a scanned model. Returns true when the light figures must be redrawn. */
  pick(list: Person[]) {
    if (!this.ready) return false; list = list.slice(0, this.max); const want = new Set(list); let ch = false
    for (const [p, a] of this.on) if (!want.has(p)) { this.on.delete(p); p.real = false; a.person = null; this.group.remove(a.root); this.free.push(a); ch = true }
    const use: Record<string, number> = {}; if (this.hero) use[this.hero.id] = 2; for (const a of this.on.values()) use[a.id] = (use[a.id] ?? 0) + 1
    for (const p of list) { if (this.on.has(p)) continue; const l = looks(p), ids = (l.female ? WOMEN : MEN).filter((i) => this.got.has(i)); if (!ids.length) continue; let best = ''; for (let k = 0; k < ids.length; k++) { const id = ids[(p.seed + k) % ids.length]; if (!best || (use[id] ?? 0) < (use[best] ?? 0)) best = id }
      const a = this.make(best); if (!a) continue; use[best] = (use[best] ?? 0) + 1; a.person = p; a.cut(); p.real = true; this.on.set(p, a); this.group.add(a.root); ch = true }
    return ch
  }
  update(t: number, dt: number) {
    for (const [p, a] of this.on) { const w = whereIs(p, t, POS), sit = p.pose === 'sit', sp = p.speed ?? 1.25
      a.lit.value = p.lit > 0 ? (p.lit < U.uOcc.value ? 1 : 0) : 0; a.root.scale.setScalar(sit ? 1 : 0.97 + (p.seed % 7) * 0.01); a.set(w.x, w.y + (sit ? 0.035 : 0), w.z, w.ry, dt)
      const clip = sit ? (p.seed % 4 ? 'sit_table_idle_neutral_01' : 'sit_chair_idle_neutral_01') : w.moving ? 'walk_neutral' : p.act ?? 'idle_neutral_01'; a.play(clip, w.moving ? sp / a.speedOf('walk_neutral') : 0.9 + (p.seed % 5) * 0.05); a.update(dt) }
  }
  dispose() { this.dead = true; for (const a of [...this.free, ...this.on.values(), ...(this.hero ? [this.hero] : [])]) a.dispose(); for (const p of this.on.keys()) p.real = false; this.on.clear(); this.group.clear() }
}
