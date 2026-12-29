import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { patch, rnd } from './shared'

export type Pose = 'sit' | 'stand' | 'walk'
export interface Person { x: number; y: number; z: number; ry: number; pose: Pose; seed: number; lit: number; floor?: number; path?: THREE.Vector3[]; speed?: number; s?: number; loop?: boolean; guide?: boolean; stride?: number; t?: number; hidden?: boolean; real?: boolean; act?: string }

const SKIN = ['#c68a63', '#a96f4a', '#d9a47c', '#8a5637', '#b97f58', '#e0b48f'], SHIRT = ['#e8eaee', '#9db4cf', '#2f4b6e', '#6b7785', '#7d3140', '#3d5c4b', '#c9b79c', '#1f2933', '#b7c4b0', '#54678f'], PANT = ['#1f2530', '#2c3440', '#4a443d', '#39424f', '#151a22'], HAIR = ['#14100d', '#211812', '#2c1f16', '#0d0b0a', '#6b625a']

/** looks of a person, fixed by the seed */
const seen = new WeakMap<Person, ReturnType<typeof dress>>()
const dress = (p: Person) => { const r = rnd(p.seed); return { female: r() < 0.42, skin: SKIN[(r() * 6) | 0], shirt: SHIRT[(r() * 10) | 0], pant: PANT[(r() * 5) | 0], hair: HAIR[(r() * 5) | 0], sleeve: r() < 0.6, size: 0.97 + r() * 0.06, ph: r() * 6.28 } }
export const looks = (p: Person) => { let l = seen.get(p); if (!l) seen.set(p, (l = dress(p))); return l }
/** where somebody is at time t, following their path */
export function whereIs(p: Person, t: number, o: { x: number; y: number; z: number; ry: number; moving: boolean }) {
  o.x = p.x; o.y = p.y; o.z = p.z; o.ry = p.ry; o.moving = false; if (!p.path || p.pose !== 'walk') return o
  const L = pathLen(p.path), d = (p.t ?? 0) + t * (p.speed ?? 1.25) + looks(p).ph * 9, q = d % (2 * L), back = !p.loop && q > L; at(p.path, p.loop ? d % L : back ? 2 * L - q : q, V, V2); o.x = V.x; o.y = V.y; o.z = V.z; o.ry = Math.atan2(V2.x, V2.z) + (back ? Math.PI : 0); o.moving = true; return o
}

const smooth = (g: THREE.BufferGeometry) => { const n = g.index ? g.toNonIndexed() : g; return n }
function lathe(pts: [number, number][], sx: number, sz: number, seg = 10) { const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg); g.scale(sx, 1, sz); return smooth(g) }
const paint = (g: THREE.BufferGeometry, c: string) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g }
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, w = 10, h = 8) => { const g = new THREE.SphereGeometry(r, w, h); g.scale(sx, sy, sz); g.translate(x, y, z); return smooth(g) }

/* Body parts; each limb hangs from its joint at the origin. Units: metres, 1.74 m tall. */
function parts(k = 1): Record<string, THREE.BufferGeometry> {
  const Q = (n: number) => Math.max(4, Math.round(n * k))
  const limb = (r0: number, r1: number, len: number) => lathe([[0, 0.02], [r0 * 0.8, 0.012], [r0, -0.03], [r0 * 0.98, -len * 0.4], [r1, -len * 0.95], [r1 * 0.7, -len - 0.01], [0, -len - 0.012]], 1, 1, Q(8))
  const torso = lathe([[0, 0], [0.155, 0], [0.15, 0.1], [0.165, 0.24], [0.185, 0.36], [0.175, 0.44], [0.12, 0.49], [0.058, 0.515], [0, 0.52]], 1.12, 0.7, Q(14))
  const head = mergeGeometries([
    paint(lathe([[0.055, -0.13], [0.05, -0.06], [0.05, -0.02]], 1, 1, 8), '#ffffff'),
    paint(ball(0.1, 0, 0.07, 0.005, 0.8, 1.12, 0.94, Q(14), Q(12)), '#ffffff'), paint(ball(0.02, 0, 0.055, 0.1, 0.7, 1.3, 0.8, 6, 5), '#f4e2d6'),
    paint(ball(0.02, -0.083, 0.06, 0, 0.45, 1.2, 0.8, 6, 5), '#eeddd2'), paint(ball(0.02, 0.083, 0.06, 0, 0.45, 1.2, 0.8, 6, 5), '#eeddd2'),
    paint(ball(0.0085, -0.031, 0.082, 0.088, 1.25, 0.8, 0.6, 6, 5), '#1b1512'), paint(ball(0.0085, 0.031, 0.082, 0.088, 1.25, 0.8, 0.6, 6, 5), '#1b1512'),
    paint(ball(0.012, -0.031, 0.102, 0.086, 1.7, 0.25, 0.5, 6, 4), '#3a2a20'), paint(ball(0.012, 0.031, 0.102, 0.086, 1.7, 0.25, 0.5, 6, 4), '#3a2a20'), paint(ball(0.014, 0, 0.02, 0.087, 1.5, 0.3, 0.5, 6, 4), '#b06a5a')])!
  const cap = () => { const g = new THREE.SphereGeometry(0.108, Q(14), Q(8), 0, Math.PI * 2, 0, 1.55); g.scale(0.84, 1.12, 0.98); g.rotateX(-0.42); g.translate(0, 0.078, -0.004); return smooth(g) }
  const longHair = mergeGeometries([cap(), ball(0.095, 0, 0.0, -0.055, 0.95, 1.5, 0.55, 12, 8)])!
  const shoe = (() => { const g = ball(0.062, 0, -0.03, 0.055, 0.78, 0.72, 2.0, 10, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < -0.05) p.setY(i, -0.05); return g })()
  return { torso, pelvis: lathe([[0, -0.1], [0.1, -0.09], [0.155, -0.02], [0.158, 0.06], [0, 0.07]], 1.08, 0.75, Q(12)), thigh: limb(0.082, 0.055, 0.44), shin: limb(0.057, 0.042, 0.42), shoe, uarm: limb(0.05, 0.04, 0.29), farm: limb(0.038, 0.027, 0.25), hand: ball(0.036, 0, -0.045, 0.004, 0.62, 1.5, 0.95, 8, 6), head, hair: cap(), hairL: longHair }
}
const KEYS = ['torso', 'pelvis', 'thigh', 'shin', 'shoe', 'uarm', 'farm', 'hand', 'head', 'hair', 'hairL'] as const
const A = new THREE.Matrix4(), B = new THREE.Matrix4(), J = new THREE.Matrix4(), K = new THREE.Matrix4(), T = new THREE.Matrix4(), C = new THREE.Color(), V = new THREE.Vector3(), V2 = new THREE.Vector3()
const joint = (out: THREE.Matrix4, base: THREE.Matrix4, x: number, y: number, z: number, rx: number, rz = 0) => { T.makeRotationFromEuler(new THREE.Euler(rx, 0, rz)); T.setPosition(x, y, z); return out.multiplyMatrices(base, T) }

/** All people of the scene, drawn with eleven instanced meshes. */
export class Crowd {
  group = new THREE.Group(); people: Person[] = []
  private hi = parts(); private lo = parts(0.42); private g = this.lo; private close = false; private meshes = new Map<string, THREE.InstancedMesh>(); private n: Record<string, number> = {}; private nStatic: Record<string, number> = {}
  private mat = patch(new THREE.MeshStandardMaterial({ roughness: 0.78, vertexColors: false }), { indoor: true }); private headMat = patch(new THREE.MeshStandardMaterial({ roughness: 0.6, vertexColors: true }), { indoor: true })
  private still: Person[] = []; private moving: Person[] = []; private dirty = true; visible: (p: Person) => boolean = () => true
  set(list: Person[]) { this.people = list; this.dirty = true }
  /** fuller body models when the camera is near people */
  detail(close: boolean) { if (close === this.close) return; this.close = close; this.g = close ? this.hi : this.lo; this.meshes.forEach((m, k) => { m.geometry = this.g[k] }) }
  refresh() { this.dirty = true }
  private alloc() {
    const N = this.people.length + 2; this.group.clear(); this.meshes.forEach((m) => m.dispose())
    for (const k of KEYS) { const two = ['thigh', 'shin', 'shoe', 'uarm', 'farm', 'hand'].includes(k), c = N * (two ? 2 : 1), g = this.g[k]; g.setAttribute('aLit', new THREE.InstancedBufferAttribute(new Float32Array(c), 1))
      this.hi[k].setAttribute('aLit', g.attributes.aLit); this.lo[k].setAttribute('aLit', g.attributes.aLit)
      const m = new THREE.InstancedMesh(g, k === 'head' ? this.headMat : this.mat, c); m.setColorAt(0, C.set('#fff')); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; this.meshes.set(k, m); this.group.add(m) }
  }
  private put(k: string, m: THREE.Matrix4, c: string, lit: number) { const im = this.meshes.get(k)!, i = this.n[k]++; im.setMatrixAt(i, m); im.setColorAt(i, C.set(c)); (im.geometry.attributes.aLit as THREE.BufferAttribute).setX(i, lit) }
  private draw(p: Person, t: number) {
    const l = looks(p), { female, skin, pant, hair, sleeve, ph } = l, shirt = p.guide ? '#1d4ed8' : l.shirt, s = (p.s ?? 1) * (female ? 0.95 : 1) * l.size
    let x = p.x, y = p.y, z = p.z, ry = p.ry, walk = 0
    if (p.path && p.pose === 'walk') {
      const L = pathLen(p.path), sp = p.speed ?? 1.25, d = p.guide ? p.t ?? 0 : (p.t ?? 0) + t * sp + ph * 9, k = p.loop ? d % L : (() => { const q = d % (2 * L); return q > L ? 2 * L - q : q })(), back = !p.loop && d % (2 * L) > L
      at(p.path, k, V, V2); x = V.x; y = V.y; z = V.z; ry = Math.atan2(V2.x, V2.z) + (back ? Math.PI : 0); walk = (d / (p.stride ?? 0.74)) * Math.PI }
    else if (p.pose === 'walk') walk = t * 5.4
    const sit = p.pose === 'sit', hip = (sit ? 0.5 : 0.93 + (p.pose === 'walk' ? Math.abs(Math.cos(walk)) * 0.022 - 0.012 : 0)) * s
    B.makeRotationY(ry); B.scale(V.set(s * (female ? 0.92 : 1), s, s)); B.setPosition(x, y + hip, z)
    const lit = p.lit, breathe = Math.sin(t * 1.5 + ph) * 0.012
    joint(A, B, 0, 0.03, 0, sit ? 0.06 + breathe : p.pose === 'walk' ? 0.045 : breathe); this.put('torso', A, shirt, lit); this.put('pelvis', B, pant, lit)
    joint(J, A, 0, 0.6, 0.005, sit ? 0.12 + Math.sin(t * 0.5 + ph) * 0.05 : -0.02); this.put('head', J, skin, lit); this.put(female ? 'hairL' : 'hair', J, hair, lit)
    for (const sd of [-1, 1]) {
      const sw = Math.sin(walk + (sd > 0 ? 0 : Math.PI)), cw = Math.cos(walk + (sd > 0 ? 0 : Math.PI))
      const th = sit ? -1.5 : p.pose === 'walk' ? -sw * 0.48 : sd * 0.03, kn = sit ? 1.45 : p.pose === 'walk' ? 0.08 + Math.max(0, cw) * 0.95 : 0.03
      joint(J, B, sd * 0.088, -0.02, 0, th, sit ? sd * 0.08 : 0); this.put('thigh', J, pant, lit); joint(K, J, 0, -0.44, 0, kn); this.put('shin', K, pant, lit); joint(J, K, 0, -0.41, 0, p.pose === 'walk' ? -0.1 - Math.min(0, sw) * 0.25 : 0); this.put('shoe', J, '#15120f', lit)
      const ty = sit ? Math.sin(t * 9 + ph + sd * 1.7) * 0.02 : 0, sh = sit ? -0.62 + ty : p.pose === 'walk' ? sw * 0.42 : 0.02, el = sit ? -1.02 - ty * 2 : p.pose === 'walk' ? -0.38 - Math.max(0, -sw) * 0.25 : -0.16
      joint(J, A, sd * 0.2, 0.44, 0, sh, sd * (sit ? 0.08 : 0.1)); this.put('uarm', J, shirt, lit); joint(K, J, 0, -0.285, 0, el, sit ? -sd * 0.22 : -sd * 0.05); this.put('farm', K, sleeve ? shirt : skin, lit); joint(J, K, 0, -0.25, 0, 0); this.put('hand', J, skin, lit)
    }
  }
  /** `near`: people within view distance get animated; the rest keep their pose */
  update(t: number) {
    if (this.dirty) { this.dirty = false; if (!this.meshes.size || this.meshes.get('torso')!.instanceMatrix.count < this.people.length) this.alloc()
      const v = this.people.filter((p) => !p.hidden && !p.real && this.visible(p)); const mv = (p: Person) => p.pose === 'walk' || !!p.guide; this.still = v.filter((p) => !mv(p)); this.moving = v.filter(mv)
      for (const k of KEYS) this.n[k] = 0; this.still.forEach((p) => this.draw(p, t)); this.nStatic = { ...this.n }
      this.finish(true) }
    for (const k of KEYS) this.n[k] = this.nStatic[k]
    this.moving.forEach((p) => this.draw(p, t)); this.finish(false)
  }
  /** re-pose seated people (typing) – only used close up */
  animateStill(t: number) { for (const k of KEYS) this.n[k] = 0; this.still.forEach((p) => this.draw(p, t)); this.finish(true) }
  private finish(all: boolean) { for (const k of KEYS) { const m = this.meshes.get(k)!; m.count = all ? Math.max(m.count, this.n[k]) : this.n[k]; m.visible = m.count > 0; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; m.geometry.attributes.aLit.needsUpdate = true } }
  dispose() { this.meshes.forEach((m) => m.dispose()); [...Object.values(this.hi), ...Object.values(this.lo)].forEach((g) => g.dispose()); this.mat.dispose(); this.headMat.dispose() }
}
const lens = new WeakMap<THREE.Vector3[], number>()
export function pathLen(p: THREE.Vector3[]) { let l = lens.get(p); if (l === undefined) { l = 0; for (let i = 1; i < p.length; i++) l += p[i].distanceTo(p[i - 1]); lens.set(p, l) } return l }
/** point + direction at distance d along a polyline */
export function at(p: THREE.Vector3[], d: number, pos: THREE.Vector3, dir: THREE.Vector3) {
  for (let i = 1; i < p.length; i++) { const s = p[i].distanceTo(p[i - 1]); if (d <= s || i === p.length - 1) { pos.lerpVectors(p[i - 1], p[i], s ? Math.min(1, d / s) : 0); dir.subVectors(p[i], p[i - 1]).normalize(); return } d -= s }
}
