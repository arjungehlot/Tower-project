import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Mats } from './materials'
import type { Person } from './crowd'
import { Batch, box, canvas, cyl, hash, mtx, patch, plane, rnd, tex, type Xf } from './shared'

/* metres. x → east, y → up, z → south (main entrance side) */
export const W = 51, D = 30, FH = 4, LOBBY = 5.6, CORE = 8, CORR = 1.7
export const floorY = (i: number) => LOBBY + i * FH

export interface OfficeIn { id: string; number: string; status: string; tenantId: string; company?: string; staff: number; inside: number; pending: number }
export interface FloorIn { id: string; name: string; offices: OfficeIn[] }
export interface Room { o: OfficeIn; x: number; z: number; w: number; d: number }
export function layout(list: OfficeIn[]): Room[] {
  const l = [...list].sort((a, b) => a.number.localeCompare(b.number)), cols = Math.max(1, Math.ceil(l.length / 2)), x0 = -W / 2 + CORE, L = W - CORE - 0.4, w = L / cols, d = D / 2 - CORR - 0.4
  return l.map((o, i) => { const row = i < cols ? -1 : 1, c = i < cols ? i : i - cols; return { o, x: x0 + (c + 0.5) * w, z: row * (CORR + d / 2), w, d } })
}
export const STATUS: Record<string, string> = { Occupied: '#22c55e', Vacant: '#94a3b8', Reserved: '#a855f7', 'Under Maintenance': '#ef4444' }
export const statusColor = (o: OfficeIn) => (o.inside ? '#3b82f6' : o.pending ? '#f59e0b' : STATUS[o.status] ?? '#94a3b8')

let plain = false // simple boxes for floors seen from outside, rounded ones for the floor you open
const rb = (w: number, h: number, d: number, r = 0.02, x = 0, y = 0, z = 0) => { const g = plain ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, r); g.translate(x, y + h / 2, z); return g }
/** Vertex-coloured furniture prototypes, origin on the floor, user sits on the −z side facing +z */
function furniture(simple: boolean) {
  plain = simple
  const mk = (f: (b: Batch) => void) => { const b = new Batch(); f(b); return b.geometry('a')! }
  const a = (b: Batch, g: THREE.BufferGeometry, c: string, t: Xf = {}) => b.add('a', g, t, c)
  const desk = mk((b) => {
    a(b, rb(1.6, 0.035, 0.75, 0.012, 0, 0.72), '#c9a071'); for (const x of [-0.74, 0.74]) { a(b, box(0.05, 0.72, 0.05), '#d5d9de', { x, z: -0.3 }); a(b, box(0.05, 0.72, 0.05), '#d5d9de', { x, z: 0.3 }); a(b, box(0.05, 0.04, 0.6), '#d5d9de', { x, y: 0.02 }) }
    a(b, box(1.4, 0.36, 0.02), '#e4e7ea', { y: 0.34, z: 0.3 }); a(b, rb(0.4, 0.58, 0.5, 0.015, 0.5, 0.06, 0.02), '#eceef0'); for (const y of [0.25, 0.44]) a(b, box(0.14, 0.012, 0.012), '#7b838c', { x: 0.5, y, z: -0.24 })
    a(b, rb(0.62, 0.38, 0.03, 0.012, -0.08, 0.92, 0.19), '#15181c'); a(b, box(0.05, 0.2, 0.03), '#aab1b8', { x: -0.08, y: 0.76, z: 0.22 }); a(b, rb(0.24, 0.012, 0.17, 0.005, -0.08, 0.755, 0.2), '#aab1b8')
    a(b, rb(0.42, 0.016, 0.14, 0.006, -0.1, 0.757, -0.12), '#30353b'); a(b, rb(0.06, 0.022, 0.1, 0.009, 0.2, 0.757, -0.12), '#22262b'); a(b, cyl(0.036, 0.032, 0.09, 10), '#f3f1ec', { x: 0.42, y: 0.757, z: 0.12 }); a(b, box(0.21, 0.012, 0.29), '#f7f7f4', { x: 0.5, y: 0.757, z: -0.12, ry: 0.2 })
    a(b, rb(0.17, 0.4, 0.42, 0.012, -0.55, 0.02, 0.05), '#1b1f24') })
  const screen = (() => { const g = new THREE.PlaneGeometry(0.58, 0.34); g.rotateY(Math.PI); g.translate(-0.08, 1.11, 0.17); return g })()
  const chair = mk((b) => {
    a(b, rb(0.5, 0.075, 0.48, 0.035, 0, 0.44), '#272c33'); a(b, rb(0.46, 0.56, 0.06, 0.028, 0, 0.6, 0), '#2f353d', { z: -0.25, rx: -0.12, y: -0.02 }); a(b, box(0.06, 0.24, 0.03), '#8f969e', { y: 0.42, z: -0.27 })
    a(b, cyl(0.028, 0.028, 0.32, 8), '#9aa1a9', { y: 0.12 }); for (let i = 0; i < 5; i++) { const t = (i / 5) * 6.283; a(b, box(0.045, 0.035, 0.3), '#3a4048', { x: Math.sin(t) * 0.15, z: Math.cos(t) * 0.15, y: 0.08, ry: t }); a(b, cyl(0.03, 0.03, 0.06, 6), '#111', { x: Math.sin(t) * 0.3, z: Math.cos(t) * 0.3 }) }
    for (const x of [-0.27, 0.27]) { a(b, box(0.03, 0.2, 0.03), '#3a4048', { x, y: 0.47 }); a(b, rb(0.06, 0.025, 0.26, 0.01, 0, 0), '#22262b', { x, y: 0.67 }) } })
  const table = mk((b) => { a(b, rb(2.4, 0.045, 1.15, 0.018, 0, 0.72), '#a97f55'); a(b, box(1.5, 0.05, 0.6), '#c8ccd1'); a(b, box(0.9, 0.68, 0.09), '#c8ccd1', { y: 0.04 }); a(b, rb(0.3, 0.018, 0.21, 0.006, -0.6, 0.77), '#3b4148'); a(b, cyl(0.05, 0.035, 0.12, 10), '#e8f0f2', { x: 0.5, y: 0.765 }) })
  const sofa = mk((b) => { a(b, rb(1.9, 0.24, 0.82, 0.07, 0, 0.18), '#5d6b7a'); a(b, rb(1.9, 0.5, 0.2, 0.07, 0, 0.3, -0.33), '#566373'); for (const x of [-0.9, 0.9]) a(b, rb(0.18, 0.4, 0.82, 0.06, x, 0.18), '#566373'); for (const x of [-0.41, 0.41]) a(b, rb(0.78, 0.13, 0.62, 0.05, x, 0.38, 0.07), '#6b7a8a'); for (const x of [-0.8, 0.8]) for (const z of [-0.3, 0.3]) a(b, cyl(0.02, 0.02, 0.18, 6), '#33291f', { x, z }) })
  const shelf = mk((b) => { const r = rnd(4), c = ['#8c2f39', '#2f4858', '#c9a227', '#4f6d5b', '#d9d4c7', '#61527a', '#b5651d']; a(b, box(1.8, 2, 0.02), '#8d6a49', { z: -0.16 }); for (const x of [-0.9, 0.9]) a(b, box(0.03, 2, 0.34), '#8d6a49', { x }); for (let s = 0; s < 6; s++) { a(b, box(1.8, 0.03, 0.34), '#9a7552', { y: s * 0.394 }); if (s === 5) break; let x = -0.85; while (x < 0.8) { const w = 0.025 + r() * 0.03; if (r() < 0.14) { x += 0.12; continue } a(b, box(w, 0.2 + r() * 0.11, 0.2 + r() * 0.05), c[(r() * 7) | 0], { x: x + w / 2, y: s * 0.394 + 0.03 }); x += w + 0.002 } } })
  const pot = mk((b) => { a(b, cyl(0.2, 0.15, 0.36, 14), '#e6e3dc'); a(b, cyl(0.18, 0.18, 0.01, 14), '#3a2c20', { y: 0.35 }) })
  const cooler = mk((b) => { a(b, rb(0.32, 1, 0.32, 0.03), '#eef1f3'); a(b, cyl(0.13, 0.13, 0.36, 14), '#8fc0dc', { y: 1.02 }); a(b, box(0.2, 0.16, 0.02), '#4a525a', { y: 0.68, z: 0.155 }) })
  return { desk, screen, chair, table, sofa, shelf, pot, cooler }
}

/** Static shell of one floor: slab edge, mullions, glass (the same geometry is reused by every floor) */
function shell(h: number, sill: number, bay: number) {
  const f = new Batch(), sides: [number, number, number][] = [[W, D / 2, 0], [D, W / 2, Math.PI / 2], [W, D / 2, Math.PI], [D, W / 2, -Math.PI / 2]], glass: THREE.BufferGeometry[] = []
  const put = (k: string, g: THREE.BufferGeometry, ry: number, x: number, y: number, z: number, c = '#ffffff') => { const s = Math.sin(ry), q = Math.cos(ry); f.add(k, g, { x: x * q + z * s, y, z: -x * s + z * q, ry }, c) }
  for (const [len, off, ry] of sides) {
    const n = Math.round(len / bay), b = len / n
    put('spandrel', box(len, sill + 0.55, 0.12), ry, 0, -0.55, off - 0.02); put('metal', box(len + 0.24, 0.07, 0.3), ry, 0, -0.56, off + 0.02, '#c5cbd1'); put('metal', box(len + 0.16, 0.06, 0.2), ry, 0, sill - 0.03, off, '#c5cbd1')
    for (let i = 0; i <= n; i++) put('metal', box(0.07, h - 0.05, 0.2), ry, -len / 2 + i * b, -0.52, off + 0.06, '#d3d8dd')
    put('metal', box(len, 0.045, 0.1), ry, 0, h - 1.25, off + 0.02, '#c5cbd1')
    const g = new THREE.PlaneGeometry(len, h - 0.55 - sill, n, 1); g.translate(0, sill + (h - 0.55 - sill) / 2, off + 0.01)
    // each pane is tilted by a hair, which is what gives real curtain walls their broken reflections
    const ng = g.toNonIndexed(), nr = ng.attributes.normal, r = rnd(len * 7 + ry * 100); let tx = 0, ty = 0; for (let i = 0; i < nr.count; i++) { if (i % 6 === 0) { tx = (r() - 0.5) * 0.02; ty = (r() - 0.5) * 0.02 } nr.setXYZ(i, tx, ty, 1) }
    ng.rotateY(ry); glass.push(ng)
  }
  return { frame: f, glass: mergeGeometries(glass)! }
}

/* ── interior design: one colour scheme per company, shared by the walls, the desks and the name board ── */
const SCHEME = [['#27485c', '#7fa0b3', '#8d959c'], ['#2f5546', '#8fb09e', '#8f938a'], ['#74432f', '#c79a80', '#9a928a'], ['#3b4260', '#a3a9c2', '#8d8f97'], ['#4e4030', '#c4ae88', '#98948a'], ['#1f5a5c', '#83b3b2', '#87938f'], ['#5a3340', '#bd99a3', '#968e90']] as const
export const scheme = (o: OfficeIn) => { const c = SCHEME[hash(o.company ?? o.number) % SCHEME.length]; return { deep: c[0], soft: c[1], carpet: c[2] } }
/** centre of the feature wall that carries the company name */
export const featureX = (r: Room) => r.x + 0.35
const WARM = new THREE.Color(3.4, 2.7, 1.8)
let sprig: THREE.BufferGeometry | null = null
const smallLeaf = () => (sprig ??= leafBlade().clone().scale(0.45, 0.22, 0.22))
function decorate(b: Batch, r: Room, zi: number, s: number, lit: number, big: boolean, rows: number) {
  const c = scheme(r.o), L = r.x - r.w / 2, Rr = r.x + r.w / 2, h = FH - 0.62, R = rnd(hash(r.o.id + 'd')), at = (v: number) => zi + s * v, fx = featureX(r)
  const put = (k: string, w: number, hh: number, d: number, x: number, y: number, v: number, col: THREE.ColorRepresentation) => b.add(k, box(w, hh, d), { x, y, z: at(v) }, col, lit)
  // oak floor for the arrival side, carpet for the work side, brass strip between them
  b.add('wood', plane(r.w - 0.14, 5.5), { x: r.x, y: 0.022, z: at(2.83) }, '#e3c7a4', lit); put('indoor', r.w - 0.14, 0.012, 0.05, r.x, 0.02, 5.6, '#b9975b')
  // coloured wall on the left, panelled wall on the right, dark skirting
  put('indoor', 0.03, h, r.d - 0.1, L + 0.075, 0, r.d / 2, c.deep); for (let k = 0; k < 3; k++) { put('indoor', 0.04, 1.5, 2.1, L + 0.1, 1.1, 7.7 + k * 1.0 * 2.25 - 0.6, k % 2 ? c.soft : '#e9e4da') }
  for (const x of [L + 0.1, Rr - 0.08]) put('indoor', 0.03, 0.12, r.d - 0.1, x, 0, r.d / 2, '#2b2f33')
  put('indoor', 0.025, 1.15, r.d - 5.4, Rr - 0.075, 0.12, (r.d - 5.4) / 2 + 0.05, c.soft); put('indoor', 0.05, 0.035, r.d - 5.4, Rr - 0.08, 1.27, (r.d - 5.4) / 2 + 0.05, '#b9975b')
  if (big) {
    // feature wall: dark backing, oak slats, light coves
    put('indoor', 6.9, h, 0.06, fx, 0, 0.1, '#23272b'); for (let k = 0; k < 52; k++) { const x = fx - 3.36 + k * 0.1318; put('wood', 0.07, k > 1 && k < 50 ? 1.42 : h - 0.12, 0.05, x, 0.06, 0.155, '#d9aa78'); if (k > 1 && k < 50) put('wood', 0.07, 0.42, 0.05, x, h - 0.48, 0.155, '#d9aa78') }
    put('indoor', 6.36, h - 2.02, 0.04, fx, 1.52, 0.15, new THREE.Color(c.deep).multiplyScalar(0.62)); for (const y of [1.5, h - 0.5]) put('panel', 6.36, 0.03, 0.05, fx, y, 0.2, WARM)
    // reception counter with a lit plinth
    put('indoor', 3.5, 0.98, 0.5, fx, 0.1, 2.0, '#f3efe8'); put('wood', 1.35, 1.0, 0.56, fx - 1.1, 0.1, 2.0, '#c99663'); put('indoor', 3.6, 0.05, 0.62, fx, 1.08, 2.0, '#2b2f33'); put('indoor', 3.5, 0.04, 0.6, fx, 0.7, 1.55, '#d8c3a5'); put('panel', 3.4, 0.04, 0.03, fx, 0.05, 2.25, WARM); put('indoor', 0.5, 0.3, 0.03, fx + 0.45, 0.84, 1.62, '#15181c')
    b.add('indoor', cyl(0.08, 0.06, 0.2, 10), { x: fx + 1.35, y: 1.13, z: at(2.0) }, c.soft, lit); for (let g = 0; g < 7; g++) b.add('indoor', smallLeaf(), { x: fx + 1.35, y: 1.3, z: at(2.0), ry: g * 0.9, rx: 0.35 + R() * 0.4 }, g % 2 ? '#5b9150' : '#e8dfe2', lit)
  }
  // lounge: rug, coffee table, armchair, floor lamp, framed prints
  const lx = Rr - 1.75; b.add('carpet', plane(3.1, 2.7), { x: lx, y: 0.03, z: at(1.75) }, c.soft, lit); b.add('carpet', plane(2.8, 2.4), { x: lx, y: 0.034, z: at(1.75) }, '#efe9de', lit)
  b.add('wood', cyl(0.48, 0.48, 0.04, 22), { x: lx, y: 0.38, z: at(1.85) }, '#b98455', lit); for (let k = 0; k < 3; k++) b.add('dark', cyl(0.02, 0.02, 0.38, 6), { x: lx + Math.cos(k * 2.1) * 0.3, z: at(1.85) + Math.sin(k * 2.1) * 0.3 }); b.add('indoor', box(0.26, 0.03, 0.19), { x: lx - 0.12, y: 0.42, z: at(1.8), ry: 0.4 }, c.deep, lit); b.add('indoor', cyl(0.05, 0.035, 0.1, 10), { x: lx + 0.2, y: 0.42, z: at(1.95) }, '#ffffff', lit)
  for (const e of [-0.75, 0.75]) { const ax = lx + e; put('indoor', 0.72, 0.26, 0.68, ax, 0.16, 2.95, c.deep); put('indoor', 0.6, 0.1, 0.55, ax, 0.42, 2.9, c.soft); put('indoor', 0.72, 0.42, 0.14, ax, 0.34, 3.24, c.deep); for (const q of [-0.33, 0.33]) put('indoor', 0.1, 0.24, 0.66, ax + q, 0.4, 2.95, c.deep); for (const q of [-0.28, 0.28]) for (const w of [2.68, 3.2]) put('wood', 0.04, 0.16, 0.04, ax + q, 0, w, '#8a5d38') }
  for (const e of [-0.5, 0.45]) put('indoor', 0.42, 0.34, 0.12, lx + e, 0.5, 0.52, e < 0 ? c.deep : '#e2b04a')
  b.add('dark', cyl(0.15, 0.15, 0.03, 14), { x: Rr - 0.4, z: at(0.55) }); b.add('dark', cyl(0.014, 0.014, 1.55, 6), { x: Rr - 0.4, z: at(0.55) }); b.add('panel', cyl(0.13, 0.2, 0.3, 16), { x: Rr - 0.4, y: 1.5, z: at(0.55) }, new THREE.Color(2.2, 1.8, 1.25), lit)
  // planter between arrival and work area
  if (rows < 3) { const w = Math.min(5.6, r.w - 8), px = L + 2.6 + w / 2; put('indoor', w, 0.62, 0.36, px, 0, 5.75, '#f1ede6'); put('wood', w + 0.02, 0.05, 0.4, px, 0.6, 5.75, '#c99663'); for (let k = 0; k < w * 26; k++) b.add('indoor', smallLeaf().clone().scale(1.7, 2.1, 1.9), { x: px + (R() - 0.5) * (w - 0.2), y: 0.6, z: at(5.75) + (R() - 0.5) * 0.18, ry: R() * 6.28, rx: R() * 0.7 }, ['#3f6b3a', '#5a8f4e', '#35603a', '#6f9f55'][k % 4], lit) }
  // glass meeting room
  { const x0 = Rr - 4.15, v0 = r.d - 5.1, H = 2.65, rail = (w: number, d: number, x: number, v: number, y: number) => b.add('dark', box(w, 0.06, d), { x, y, z: at(v) }); b.add('carpet', plane(4.05, 5), { x: Rr - 2.1, y: 0.026, z: at(r.d - 2.6) }, c.deep, lit)
    for (const y of [0, H]) { rail(0.06, 5.05, x0, r.d - 2.58, y); rail(4.1, 0.06, Rr - 2.1, v0, y) } for (const v of [v0, v0 + 1.7, v0 + 3.4, r.d - 0.08]) b.add('dark', box(0.06, H, 0.06), { x: x0, z: at(v) }); for (const e of [1.3, 2.3]) b.add('dark', box(0.06, H, 0.06), { x: x0 + e, z: at(v0) })
    b.add('clear', box(0.02, H - 0.06, 5), { x: x0, y: 0.05, z: at(r.d - 2.58) }); b.add('clear', box(1.25, H - 0.06, 0.02), { x: x0 + 0.65, y: 0.05, z: at(v0) }); b.add('clear', box(1.8, H - 0.06, 0.02), { x: x0 + 3.2, y: 0.05, z: at(v0) }); b.add('indoor', box(0.012, 0.3, 4.9), { x: x0 + 0.02, y: 1.15, z: at(r.d - 2.58) }, c.soft, lit)
    put('indoor', 0.05, 1.12, 1.95, Rr - 0.1, 1.05, r.d - 2.6, '#111417'); put('panel', 0.02, 1.02, 1.85, Rr - 0.135, 1.1, r.d - 2.6, new THREE.Color(c.soft).multiplyScalar(1.1)); for (let k = 0; k < 5; k++) put('panel', 0.01, 0.16 + R() * 0.5, 0.14, Rr - 0.15, 1.24, r.d - 3.2 + k * 0.28, '#ffffff')
    for (const e of [-0.7, 0, 0.7]) { b.add('dark', cyl(0.008, 0.008, 0.75, 4), { x: Rr - 2.1, y: h - 0.75, z: at(r.d - 2.6 + e) }); b.add('indoor', cyl(0.2, 0.07, 0.18, 16), { x: Rr - 2.1, y: h - 0.93, z: at(r.d - 2.6 + e) }, '#b9975b', lit); b.add('panel', cyl(0.17, 0.17, 0.02, 16), { x: Rr - 2.1, y: h - 0.95, z: at(r.d - 2.6 + e) }, WARM, lit) } }
}

/** x of the office door (its open half) */
export const doorX = (r: Room) => r.x - r.w / 2 + 1.95

export interface FloorObj { group: THREE.Group; ceil: THREE.Group; front: THREE.Object3D[]; hit: THREE.Mesh; rooms: Room[]; hits: THREE.Mesh[]; i: number; id: string }
export function buildTower(name: string, floors: FloorIn[], M: Mats) {
  const root = new THREE.Group(), m = M.m, F = furniture(true), FH1 = furniture(false), N = floors.length, people: Person[] = [], own: (THREE.Material | THREE.Texture | THREE.BufferGeometry)[] = [...Object.values(F), ...Object.values(FH1)]
  const hitMat = new THREE.MeshBasicMaterial({ visible: false }); own.push(hitMat)
  const screens = [0, 1, 2].map((k) => tex(canvas(128, 80, (g) => { g.fillStyle = ['#0f1b2d', '#f5f7fa', '#1c1f26'][k]; g.fillRect(0, 0, 128, 80); const r = rnd(k + 3); if (k === 1) { g.fillStyle = '#2563eb'; g.fillRect(0, 0, 128, 9); g.fillStyle = '#e2e8f0'; g.fillRect(0, 9, 26, 71); for (let i = 0; i < 6; i++) { g.fillStyle = ['#60a5fa', '#34d399', '#fbbf24'][i % 3]; const h = 8 + r() * 28; g.fillRect(36 + i * 14, 70 - h, 9, h) } } else for (let i = 0; i < 11; i++) { g.fillStyle = ['#7dd3fc', '#a7f3d0', '#c4b5fd', '#cbd5e1'][(r() * 4) | 0]; g.fillRect(8 + (r() * 3 | 0) * 6, 8 + i * 6, 20 + r() * 70, 2) } }), { rep: false }))
  const scrMat = screens.map((map) => patch(new THREE.MeshStandardMaterial({ map, roughness: 0.3, vertexColors: false }), { indoor: true })); own.push(...screens, ...scrMat)
  const sh = shell(FH, 0.28, 1.52); const frames: Record<string, THREE.BufferGeometry> = { spandrel: sh.frame.geometry('spandrel')!, metal: sh.frame.geometry('metal')! }; own.push(sh.glass, ...Object.values(frames))
  const objs: FloorObj[] = []

  floors.forEach((fl, i) => {
    const y = floorY(i), group = new THREE.Group(), ceil = new THREE.Group(), front: THREE.Object3D[] = []; group.position.y = y; root.add(group); group.add(ceil)
    for (const k of ['spandrel', 'metal']) { const x = new THREE.Mesh(frames[k], m[k as 'metal']); x.castShadow = k === 'spandrel'; x.receiveShadow = true; group.add(x); if (k === 'metal') front.push(x) }
    const gl = new THREE.Mesh(sh.glass, m.glass); gl.renderOrder = 5; group.add(gl); front.push(gl)
    const rooms = layout(fl.offices), b = new Batch(true), c = new Batch(true), base = 0.02 // corridor and stairs are always lit
    b.add('concrete', box(W - 0.2, 0.32, D - 0.2), { y: -0.32 }, '#ffffff')
    b.add('carpet', plane(W - CORE - 0.4, CORR * 2), { x: CORE / 2, y: 0.012 }, '#d8d2c6', base)
    c.add('indoor', plane(W - 0.3, D - 0.3), { y: FH - 0.62, rx: Math.PI }, '#f2f2ef', base)
    // core: stair + lift hall behind the west glass
    b.add('carpet', plane(CORE - 0.4, D - 0.4), { x: -W / 2 + CORE / 2, y: 0.01 }, '#c9ccd0', base)
    const cx = -W / 2 + CORE; b.add('indoor', box(0.16, FH - 0.6, D / 2 - CORR - 0.2), { x: cx, z: (D / 2 + CORR) / 2 }, '#eceae4', base); b.add('indoor', box(0.16, FH - 0.6, D / 2 - CORR - 0.2), { x: cx, z: -(D / 2 + CORR) / 2 }, '#eceae4', base)
    const sx = -W / 2 + 2.2, st = 12, run = 7.2, w = 1.5
    for (let k = 0; k < st; k++) { const dz = (k + 0.5) * (run / st); b.add('concrete', box(w, 0.17, run / st + 0.02), { x: sx, y: (k + 1) * (FH / 2 / st) - 0.17, z: 3.2 + dz }, '#e8e8e6'); b.add('concrete', box(w, 0.17, run / st + 0.02), { x: sx + 1.9, y: FH / 2 + (k + 1) * (FH / 2 / st) - 0.17, z: 3.2 + run - dz }, '#e8e8e6') }
    b.add('concrete', box(3.6, 0.2, 1.7), { x: sx + 0.95, y: FH / 2 - 0.2, z: 3.2 + run + 0.8 }, '#e8e8e6')
    const slope = Math.atan2(FH / 2, run), hyp = Math.hypot(FH / 2, run)
    for (const [x0, up, dir] of [[sx + 0.78, 0, -1], [sx - 0.78, 0, -1], [sx + 1.12, FH / 2, 1], [sx + 2.68, FH / 2, 1]] as const) { b.add('metal', box(0.045, 0.045, hyp), { x: x0, y: up + FH / 4 + 0.95, z: 3.2 + run / 2, rx: dir * slope }, '#dfe3e7'); for (let k = 0; k <= 6; k++) { const q = k / 6; b.add('metal', cyl(0.018, 0.018, 0.95, 5), { x: x0, y: up + (dir < 0 ? q : 1 - q) * (FH / 2), z: 3.2 + q * run }, '#c9ced3') } }
    // corridor walls with doors, partitions between offices
    const wh = FH - 0.62, seat: [THREE.BufferGeometry, THREE.Material, { m: THREE.Matrix4; l: number }[]][] = [[F.desk, m.indoor, []], [F.chair, m.indoor, []], [F.screen, scrMat[0], []], [F.screen, scrMat[1], []], [F.screen, scrMat[2], []], [F.table, m.indoor, []], [F.sofa, m.indoor, []], [F.shelf, m.indoor, []], [F.pot, m.indoor, []], [F.cooler, m.indoor, []]]
    rooms.forEach((r, q) => {
      const occ = r.o.status === 'Occupied', R = rnd(hash(r.o.id)), lit = occ ? 0.06 + R() * 0.92 : 0, s = Math.sign(r.z), zi = s * CORR, tint = occ ? scheme(r.o).carpet : '#a5a39d', wall = '#f0eee9'
      b.add('carpet', plane(r.w - 0.12, r.d), { x: r.x, y: 0.016, z: r.z }, tint, lit)
      const dw = 1.5, dx = r.x - r.w / 2 + 1.6 // door near the west end of the room
      const seg = (x0: number, x1: number) => { if (x1 - x0 > 0.05) b.add('indoor', box(x1 - x0, wh, 0.12), { x: (x0 + x1) / 2, z: zi }, wall, Math.max(lit, base)) }
      seg(r.x - r.w / 2, dx - dw / 2); seg(dx + dw / 2, r.x + r.w / 2); b.add('indoor', box(dw, wh - 2.3, 0.12), { x: dx, y: 2.3, z: zi }, wall, base); b.add('wood', box(dw / 2 - 0.03, 2.26, 0.05), { x: dx - dw / 4, z: zi }, '#a98663', base); b.add('clear', box(0.03, 2.24, dw / 2 - 0.05), { x: dx + dw / 2 - 0.05, z: zi + s * (dw / 4 + 0.05) }); for (const e of [-dw / 2, 0, dw / 2]) b.add('dark', box(0.06, 2.3, 0.16), { x: dx + e, z: zi }); b.add('dark', box(dw + 0.06, 0.06, 0.16), { x: dx, y: 2.27, z: zi }); b.add('metal', box(0.03, 0.4, 0.09), { x: dx - 0.1, y: 0.95, z: zi }, '#d0d4d8')
      if (r.x + r.w / 2 < W / 2 - 1) b.add('indoor', box(0.12, wh, r.d), { x: r.x + r.w / 2, z: r.z }, wall, Math.max(lit, base))
      const px = Math.max(2, Math.round(r.w / 3.4)); for (let a = 0; a < px; a++) for (let e = 0; e < 3; e++) c.add('panel', box(1.25, 0.03, 0.32), { x: r.x + ((a + 0.5) / px - 0.5) * r.w, y: FH - 0.66, z: r.z + ((e + 0.5) / 3 - 0.5) * r.d }, lit ? '#ffffff' : '#c8ccd0', lit)
      if (!occ) return
      // furniture: rows of desks toward the window, meeting corner / lounge by the corridor
      const P = (k: number, x: number, z: number, ry: number) => seat[k][2].push({ m: mtx({ x, y: 0.02, z, ry }), l: lit })
      const cols = Math.min(5, Math.max(2, Math.floor((r.w - 4.6) / 2.05))), n = Math.min(cols * 3, Math.max(cols * 2, r.o.staff + 1)), who = Math.min(n, Math.max(3, r.o.staff)), rows = Math.ceil(n / cols), face = s > 0 ? 0 : Math.PI
      let k = 0; const dz = 2.6, taken = new Set<number>(), seated = r.w >= 11 ? who - 1 : who; while (taken.size < seated) taken.add((R() * n) | 0)
      for (let y1 = 0; y1 < rows; y1++) for (let x1 = 0; x1 < cols && k < n; x1++, k++) {
        const x = r.x - r.w / 2 + 1.5 + x1 * 2.05, z = zi + s * (r.d - 2.1 - y1 * dz)
        P(0, x, z, face); P(1, x + (face ? 0.08 : -0.08), z - s * 0.78, face); P(2 + ((R() * 3) | 0), x, z, face)
        b.add('indoor', box(1.52, 0.34, 0.035), { x, y: 0.745, z: z + s * 0.4 }, scheme(r.o).soft, lit); if (k % 3 === 1) { b.add('indoor', cyl(0.055, 0.045, 0.09, 8), { x: x + 0.68, y: 0.757, z: z + s * 0.2 }, '#f1ede6', lit); for (let g = 0; g < 4; g++) b.add('indoor', smallLeaf(), { x: x + 0.68, y: 0.84, z: z + s * 0.2, ry: g * 1.6, rx: 0.5 }, '#4f8a48', lit) }
        if (taken.has(k)) people.push({ x: x + (face ? 0.08 : -0.08), y: y + 0.02, z: z - s * 0.74, ry: face, pose: 'sit', seed: hash(r.o.id + k), lit, floor: i })
      }
      const mx = r.x + r.w / 2 - 2.1, mz = zi + s * (r.d - 2.6); P(5, mx, mz, Math.PI / 2); for (const e of [-0.62, 0.62]) { P(1, mx - 1, mz + e, Math.PI / 2); P(1, mx + 1, mz + e, -Math.PI / 2) }
      for (let v = 0; v < Math.min(3, r.o.inside); v++) people.push({ x: mx + (v % 2 ? 0.96 : -0.96), y: y + 0.02, z: mz + (v < 2 ? -0.62 : 0.62), ry: v % 2 ? -Math.PI / 2 : Math.PI / 2, pose: 'sit', seed: hash(r.o.id + 'v' + v), lit, floor: i })
      if (r.o.pending) people.push({ x: dx + 1.3, y: y + 0.02, z: zi - s * 0.7, ry: s > 0 ? 0 : Math.PI, pose: 'stand', seed: hash(r.o.id + 'p'), lit: base, floor: i })
      // reception, lounge, shelves and plants
      const L0 = r.x - r.w / 2, R0 = r.x + r.w / 2, big = r.w >= 11, back = s > 0 ? 0 : Math.PI, side = Math.PI / 2
      decorate(b, r, zi, s, lit, big, rows)
      if (big) { P(1, featureX(r), zi + s * 1.0, back); people.push({ x: featureX(r), y: y + 0.02, z: zi + s * 1.04, ry: back, pose: 'sit', seed: hash(r.o.id + 'r'), lit, floor: i }) }
      P(6, R0 - 1.75, zi + s * 0.62, back); P(7, L0 + 0.3, zi + s * 5, side); P(9, L0 + 0.36, zi + s * 3.5, side)
      const pots: [number, number][] = [[L0 + 0.55, zi + s * 0.6], [R0 - 0.45, zi + s * 4.4], [L0 + 0.5, zi + s * (r.d - 0.5)]]; if (big) pots.push([featureX(r) - 3.75, zi + s * 0.55]); for (const [ax, az] of pots) { P(8, ax, az, 0); for (let g = 0; g < 9; g++) b.add('indoor', leafBlade(), { x: ax, y: 0.36, z: az, ry: R() * 6.28 + g, rx: 0.2 + R() * 0.6 }, ['#3f6b3a', '#4d7d45', '#35603a'][g % 3], lit) }
      // someone walking between the desks and the corridor
      if (q % 2 === 0 || r.o.staff > 4) { const wz = zi + s * (r.d - 2.1 - rows * dz + 0.9), a = new THREE.Vector3(r.x - r.w / 2 + 1, y + 0.02, wz), e = new THREE.Vector3(r.x + r.w / 2 - 3.6, y + 0.02, wz); people.push({ x: a.x, y: a.y, z: a.z, ry: 0, pose: 'walk', seed: hash(r.o.id + 'w'), lit, floor: i, path: [a, e], speed: 0.95 }) }
    })
    { const a = new THREE.Vector3(-W / 2 + CORE + 1, y + 0.02, i % 2 ? 0.5 : -0.5), e = new THREE.Vector3(W / 2 - 1.5, y + 0.02, i % 2 ? 0.5 : -0.5); people.push({ x: 0, y, z: 0, ry: 0, pose: 'walk', seed: 900 + i, lit: base, floor: i, path: [a, e], speed: 1.1 }) }
    for (let a = 0; a < 9; a++) c.add('panel', box(1.2, 0.03, 0.2), { x: -W / 2 + CORE + 2.5 + a * 4.6, y: FH - 0.66 }, '#ffffff', base); for (const z of [-8, -2, 4, 10]) c.add('panel', box(0.3, 0.03, 1.4), { x: -W / 2 + 6.4, y: FH - 0.66, z }, '#ffffff', base)
    b.build(m, group, { cast: ['concrete'], noReceive: ['clear'] }); group.children.forEach((q) => { if (q.name === 'clear') { q.renderOrder = 4; q.userData.fine = true } }); c.build(m, ceil, { cast: [] })
    for (const [g0, mat, list] of seat) { if (!list.length) continue; const al = new THREE.InstancedBufferAttribute(Float32Array.from(list, (x) => x.l), 1), g = g0.clone(), hi = FH1[(Object.keys(F) as (keyof typeof F)[]).find((q) => F[q] === g0)!].clone(); g.setAttribute('aLit', al); hi.setAttribute('aLit', al); own.push(g, hi); const im = new THREE.InstancedMesh(g, mat, list.length); list.forEach((x, k) => im.setMatrixAt(k, x.m)); im.receiveShadow = true; im.userData.fine = true; im.userData.geo = [g, hi]; im.computeBoundingSphere(); group.add(im) }
    const hit = new THREE.Mesh(new THREE.BoxGeometry(W + 0.6, FH, D + 0.6), hitMat); hit.position.y = FH / 2 - 0.4; hit.userData = { floor: i }; group.add(hit)
    const hits = rooms.map((r, k) => { const h = new THREE.Mesh(new THREE.BoxGeometry(r.w - 0.1, 2.2, r.d), hitMat); h.position.set(r.x, 1.1, r.z); h.userData = { room: k }; group.add(h); return h })
    objs.push({ group, ceil, front, hit, rooms, hits, i, id: fl.id })
  })

  /* lifts: two lit cars behind the west glass */
  const lifts: { car: THREE.Group; doors: THREE.Object3D[]; x: number; z: number; ph: number }[] = [], H = floorY(N) - 0.4
  { const b = new Batch(); for (const z of [-4.4, -7.6]) { for (const [ax, az] of [[-1.25, -1.35], [1.25, -1.35], [-1.25, 1.35], [1.25, 1.35]]) b.add('metal', box(0.14, H, 0.14), { x: -W / 2 + 2.2 + ax, z: z + az }, '#b7bec6'); for (let i = 0; i <= N; i++) b.add('metal', box(2.6, 0.1, 2.8), { x: -W / 2 + 2.2, y: floorY(i) - 0.5, z }, '#8f979f') } const g = new THREE.Group(); g.name = 'lifts'; b.build(m, g); root.add(g)
    for (const [k, z] of [-4.4, -7.6].entries()) { const c = new Batch(true), car = new THREE.Group(); c.add('panel', box(2.1, 0.1, 2.3), { y: 2.4 }, '#fff3da', 0.02); c.add('indoor', box(2.1, 0.12, 2.3), {}, '#9aa2aa', 0.02); const doors = [-1, 1].map((q) => { const w = new Batch(true), gr = new THREE.Group(); w.add('indoor', box(0.05, 2.38, 1.14), { x: 1.02, z: q * 0.575 }, '#e9dcc2', 0.02); w.add('metal', box(0.07, 2.38, 0.03), { x: 1.02, z: q * 0.02 }, '#8f979e'); w.build(m, gr); car.add(gr); return gr }); for (const q of [-1.12, 1.12]) c.add('metal', box(2.1, 0.07, 0.06), { z: q, y: 1 }, '#e8ebee'); for (const q of [-1.12, 1.12]) c.add('metal', box(0.08, 2.4, 0.08), { x: -1.02, z: q }, '#dfe3e7'); c.build(m, car); g.add(car); lifts.push({ car, doors, x: -W / 2 + 2.2, z, ph: k * 0.5 }) } }

  /* lobby level */
  const lob = new THREE.Group(); lob.name = 'lobby'; root.add(lob)
  { const b = new Batch(true), L = shell(LOBBY + 0.02, 0.12, 3.04); for (const k of ['spandrel', 'metal']) { const g = L.frame.geometry(k)!; own.push(g); const x = new THREE.Mesh(g, m[k as 'metal']); x.position.y = 0.55; x.castShadow = true; lob.add(x) }
    const g = new THREE.Mesh(L.glass, m.clear); g.position.y = 0.55; g.renderOrder = 5; own.push(L.glass); lob.add(g)
    b.add('concrete', box(W + 7, 0.5, D + 7), {}, '#e6e2da'); b.add('wood', plane(W - 0.4, D - 0.4), { y: 0.53 }, '#efe6da', 0.02); b.add('panel', plane(W - 0.4, D - 0.4), { y: LOBBY - 0.35, rx: Math.PI }, '#8f8b84', 0.02)
    for (let x = -20; x <= 20; x += 5) for (const z of [-9, -3, 3, 9]) b.add('panel', box(1.6, 0.04, 0.4), { x, y: LOBBY - 0.42, z }, '#fff4df', 0.02)
    for (let x = -W / 2 + 5; x < W / 2; x += 8.2) for (const z of [-D / 2 + 1.4, D / 2 - 1.4]) b.add('concrete', cyl(0.38, 0.38, LOBBY - 0.8, 18), { x, y: 0.5, z }, '#f4f1ea')
    b.add('wood', box(7.5, 1.1, 0.9), { y: 0.53, z: -5 }, '#c49a6c', 0.02); b.add('indoor', box(7.7, 0.06, 1.1), { y: 1.63, z: -5 }, '#f4f2ee', 0.02); b.add('wood', box(14, 3.8, 0.2), { y: 0.53, z: -8.5 }, '#b98a5c', 0.02); b.add('indoor', box(W - 14, 3.9, 0.2), { y: 0.53, z: -9 }, '#eeeae2', 0.02)
    // entrance: portal, glazed canopy, steps, doors
    const z0 = D / 2; b.add('metal', box(11.4, 0.28, 5.4), { y: 4.3, z: z0 + 2.7 }, '#dfe3e6'); b.add('panel', box(10.6, 0.04, 4.6), { y: 4.27, z: z0 + 2.7 }, '#fff1d6', 0.02); for (const x of [-5.2, 5.2]) b.add('metal', cyl(0.13, 0.13, 3.85, 14), { x, y: 0.45, z: z0 + 4.8 }, '#eef0f2')
    for (const x of [-3.3, 3.3]) b.add('metal', box(0.22, 3.5, 0.34), { x, y: 0.5, z: z0 + 0.12 }, '#2c3238'); b.add('metal', box(6.8, 0.24, 0.34), { y: 3.8, z: z0 + 0.12 }, '#2c3238'); for (const x of [-1.6, 0, 1.6]) b.add('metal', box(0.06, 3.3, 0.12), { x, y: 0.5, z: z0 + 0.12 }, '#2c3238'); for (const x of [-0.25, 0.25]) b.add('metal', box(0.04, 1.2, 0.06), { x, y: 1.1, z: z0 + 0.26 }, '#e5e8ea')
    for (let k = 0; k < 3; k++) b.add('concrete', box(14, 0.17, 0.4), { y: 0.34 - k * 0.17, z: z0 + 3.7 + k * 0.4 }, '#ddd8cf')
    b.build(m, lob, { cast: ['concrete', 'metal', 'wood'] })
    people.push({ x: -1.4, y: 0.53, z: -5.8, ry: 0, pose: 'stand', seed: 41, lit: 0.02 }, { x: 1.2, y: 0.53, z: -5.8, ry: 0, pose: 'stand', seed: 58, lit: 0.02 }); const v = (x: number, z: number, y1 = 0.53) => new THREE.Vector3(x, y1, z); people.push({ x: 0, y: 0, z: 0, ry: 0, pose: 'walk', seed: 63, lit: 0.02, path: [v(-1, 13), v(-1, 2), v(-16, 1)], speed: 1.2 }, { x: 0, y: 0, z: 0, ry: 0, pose: 'walk', seed: 71, lit: 0.02, path: [v(18, 6), v(4, 5), v(2, -3)], speed: 1.1 }) }
  // people on the stairs
  for (let k = 0; k < Math.min(5, N - 1); k++) { const y = floorY(k * 2 % (N - 1)), sx = -W / 2 + 2.2, p = [new THREE.Vector3(sx, y, 2.6), new THREE.Vector3(sx, y + FH / 2, 10.4), new THREE.Vector3(sx, y + FH / 2, 11.2), new THREE.Vector3(sx + 1.9, y + FH / 2, 11.2), new THREE.Vector3(sx + 1.9, y + FH / 2, 10.4), new THREE.Vector3(sx + 1.9, y + FH, 2.6)]; people.push({ x: 0, y, z: 0, ry: 0, pose: 'walk', seed: 300 + k, lit: 0.02, floor: k * 2 % (N - 1), path: p, speed: 0.62 }) }

  /* roof: parapet, plant, cooling tower, solar panels, mast */
  const roof = new THREE.Group(), ry = floorY(N); roof.position.y = ry; root.add(roof)
  { const b = new Batch(); b.add('concrete', box(W, 0.3, D), { y: -0.3 }, '#d5d2cb'); for (const [w, d, x, z] of [[W + 0.3, 0.3, 0, D / 2], [W + 0.3, 0.3, 0, -D / 2], [0.3, D, W / 2, 0], [0.3, D, -W / 2, 0]]) { b.add('concrete', box(w, 1.3, d), { x, y: -0.55, z }, '#e3e0d9'); b.add('metal', box(w + 0.1, 0.06, d + 0.1), { x, y: 0.75, z }, '#c5cbd1') }
    b.add('plaster', box(15, 3.4, 10), { x: -13, z: -3 }, '#dcd9d2'); b.add('metal', box(15.5, 0.2, 10.5), { x: -13, y: 3.4, z: -3 }, '#aab1b8'); b.add('dark', box(1.1, 2.1, 0.08), { x: -9, z: 2.03 }); for (let k = 0; k < 8; k++) b.add('dark', box(3.2, 0.06, 0.1), { x: -15.5, y: 1.1 + k * 0.22, z: 2.03 })
    for (const [x, z] of [[2, -9], [6.4, -9], [10.8, -9]]) { b.add('painted', box(3.6, 2, 3), { x, y: 0.3, z }, '#cfd4d8'); for (const q of [-0.8, 0.8]) { b.add('dark', cyl(0.62, 0.62, 0.16, 18), { x: x + q, y: 2.3, z }); b.add('metal', cyl(0.66, 0.66, 0.05, 18), { x: x + q, y: 2.42, z }, '#9aa2a9') } for (let k = 0; k < 7; k++) b.add('dark', box(3.3, 0.07, 0.05), { x, y: 0.6 + k * 0.22, z: z + 1.52 }); b.add('dark', box(3.7, 0.3, 0.2), { x, z: z + 1 }); b.add('dark', box(3.7, 0.3, 0.2), { x, z: z - 1 }) }
    b.add('metal', box(13, 0.5, 0.5), { x: 5, y: 0.5, z: -6.3 }, '#b9c0c6'); for (const x of [17.5, 21]) { b.add('painted', cyl(1.4, 1.4, 2.6, 22), { x, y: 0.9, z: -8 }, '#e9ecee'); b.add('painted', cyl(0.3, 1.42, 0.4, 22), { x, y: 3.5, z: -8 }, '#dfe3e6'); for (let q = 0; q < 4; q++) b.add('metal', cyl(0.07, 0.07, 0.9, 6), { x: x + Math.cos(q * 1.57 + 0.78) * 1.1, z: -8 + Math.sin(q * 1.57 + 0.78) * 1.1 }, '#8b939a') }
    for (let r = 0; r < 4; r++) for (let k = 0; k < 9; k++) { b.add('spandrel', box(2.1, 0.05, 1.5), { x: 1.5 + k * 2.35, y: 0.75, z: 1 + r * 3, rx: 0.42 }, '#1b2f55'); b.add('metal', box(0.05, 0.75, 0.05), { x: 1.5 + k * 2.35, z: 0.55 + r * 3 }, '#a5adb4') }
    b.add('metal', cyl(0.16, 0.07, 13, 10), { x: -13, y: 3.6, z: -3 }, '#e6e9eb'); for (const q of [5, 8, 10]) b.add('metal', box(1.8 - q * 0.1, 0.05, 0.05), { x: -13, y: 3.6 + q, z: -3 }, '#d5d9dc'); b.add('painted', cyl(0.75, 0.2, 0.3, 18), { x: -17, y: 4.5, z: 0, rx: 0.9 }, '#eceff1')
    b.build(m, roof) }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 8), new THREE.MeshStandardMaterial({ color: 0x55100c, emissive: 0xff2214, emissiveIntensity: 3 })); beacon.position.set(-13, 16.7, -3); roof.add(beacon); own.push(beacon.geometry, beacon.material as THREE.Material)
  // name on the facade and above the door
  const bw = 15, nm = name.toUpperCase(), brand = new THREE.Mesh(new THREE.BoxGeometry(bw, 2.05, 0.2), [m.dark, m.dark, m.dark, m.dark, M.board(nm, { w: 1024, h: 140, bg: '#101820', fg: '#ffffff', font: 84, weight: 600 }, 1.4), m.dark]); brand.position.set(0, floorY(N) - 0.75 - 0.2, D / 2 + 0.36); brand.castShadow = true; roof.add(brand); brand.position.y -= ry
  const nm2 = new THREE.Mesh(new THREE.BoxGeometry(6, 0.62, 0.12), [m.dark, m.dark, m.dark, m.dark, M.board(nm, { w: 768, h: 80, bg: '#1b232b', fg: '#f7e7c8', font: 50, weight: 500 }, 1.2), m.dark]); nm2.position.set(0, 4.95, D / 2 + 5.42); lob.add(nm2)
  return { root, floors: objs, roof, lob, lifts, people, beacon, H, N,
    dispose() { root.traverse((x) => { const q = x as THREE.Mesh; if (q.isMesh) q.geometry.dispose() }); own.forEach((x) => x.dispose()) } }
}
let blade: THREE.BufferGeometry | null = null
function leafBlade() { if (!blade) { const g = new THREE.PlaneGeometry(0.12, 0.95, 2, 5), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const t = p.getY(i) / 0.95 + 0.5; p.setXYZ(i, p.getX(i) * (0.35 + Math.sin(t * Math.PI) * 1.0), t * 0.95 * (1 - t * 0.18), t * t * 0.3 + Math.abs(p.getX(i)) * 0.25) } g.computeVertexNormals(); const b = g.toNonIndexed(), k = g.toNonIndexed(), q = k.attributes.position, m = k.attributes.normal; for (let i = 0; i < q.count; i++) { q.setXYZ(i, q.getX(i) - m.getX(i) * 0.006, q.getY(i) - m.getY(i) * 0.006, q.getZ(i) - m.getZ(i) * 0.006); m.setXYZ(i, -m.getX(i), -m.getY(i), -m.getZ(i)) } for (let i = 0; i < q.count; i += 3) for (const t of Object.values(k.attributes)) for (let c = 0; c < t.itemSize; c++) { const u = t.getComponent(i + 1, c); t.setComponent(i + 1, c, t.getComponent(i + 2, c)); t.setComponent(i + 2, c, u) }
    // two thin faces a few millimetres apart: a leaf seen from both sides
    blade = mergeGeometries([b, k])! } return blade }
export type TowerObj = ReturnType<typeof buildTower>
