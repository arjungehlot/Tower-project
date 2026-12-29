import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { Atmosphere, makeSky } from './sky'
import { moonPos, siteMs, siteNow, sunPos, sunTimes, toVec } from './sun'
import { LOOK, SEASONS, WX, WEATHERS, seasonOf, typicalWeather, type Quality, type Season, type Weather } from './site'
import { canvas, disposeTree, hash, rnd, tex, U } from './shared'
import { makeMaterials, type Mats } from './materials'
import { buildTower, CALL, carButton, FRONT, LX, scheme, doorX, featureX, CORE, CORR, D, FH, floorY, LOBBY, statusColor, W, type FloorIn, type Room, type TowerObj } from './tower'
import { buildWorld, SHOP_Z, type World } from './world'
import { Flora, loadTex, meadow } from './flora'
import { at, Crowd, whereIs, type Person } from './crowd'
import { Cast, loadPlant, photosReady } from './real'
import { corridorSteps, journeySteps, PACE, round, type P3, type Step } from './film'

export type View = 'tower' | 'floor' | 'office'
export type Shot = 'overview' | 'entrance' | 'street' | 'aerial'
export interface EnvInput { live: boolean; y: number; m: number; d: number; hour: number; season: Season | 'auto'; weather: Weather | 'auto'; cover: number | null; light: number }
export interface EnvInfo { y: number; m: number; d: number; hour: number; season: Season; weather: Weather; cover: number; elevation: number; azimuth: number; rise: number | null; set: number | null; phase: string; fps: number }
export interface Label { id: string; x: number; y: number; text: string; color: string; show: boolean }
export interface Events { floor(i: number): void; office(id: string): void; hover(i: number | null): void; env(e: EnvInfo): void; labels(l: Label[]): void; caption(c: string | null): void; tour(on: boolean): void; trip(on: boolean): void; lost(): void }

interface Cam { x: number; y: number; z: number; yaw: number; pitch: number; dist: number }
const Q: Record<Quality, { dpr: number; shadow: number; msaa: number; ao: boolean; bloom: boolean; grass: number; near: number; mid: number; probe: number; every: number; far: number }> = {
  low: { dpr: 1, shadow: 1024, msaa: 0, ao: false, bloom: false, grass: 0, near: 0, mid: 70, probe: 0, every: 6, far: 1700 },
  medium: { dpr: 1.25, shadow: 2048, msaa: 4, ao: false, bloom: true, grass: 16000, near: 26, mid: 85, probe: 128, every: 3, far: 2600 },
  high: { dpr: 2, shadow: 4096, msaa: 4, ao: true, bloom: true, grass: 60000, near: 48, mid: 170, probe: 256, every: 1, far: 3200 },
}
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v)), sm = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }, near = (t: number, c: number) => t + Math.PI * 2 * Math.round((c - t) / (Math.PI * 2))
interface Trip { i: number; t: number; fi: number; steps: Step[]; done: () => void; lift: boolean }
/** first names of women among the visitors, so the walking person matches; anyone else gets the standard figure */
const SHE = /^(aarti|aisha|ananya|anita|anjali|anushka|deepika|divya|geeta|isha|jyoti|kajal|kavita|kavya|kiran|komal|lakshmi|madhuri|mansi|meena|meera|megha|nandini|neha|nikita|nisha|pallavi|payal|pooja|pragya|priya|rashmi|rekha|riya|ritu|sakshi|sapna|seema|shalini|shreya|shruti|shweta|simran|sneha|sonal|sonia|sunita|swati|tanvi|tanya|usha|vandana|vidya)\b/i
/** camera at p looking at q */
const eye = (p: [number, number, number], q: [number, number, number]): Cam => { const dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2], dist = Math.hypot(dx, dy, dz); return { x: q[0], y: q[1], z: q[2], yaw: Math.atan2(dx, dz), pitch: Math.asin(dy / dist), dist } }
/** assembly point on the forecourt */
const ASM: [number, number] = [11.5, 37.5]
const HOME: Cam = { x: 0, y: 17, z: 10, yaw: -0.62, pitch: 0.17, dist: 118 }

export function webglOk() { try { const c = document.createElement('canvas').getContext('webgl2'); c?.getExtension('WEBGL_lose_context')?.loseContext(); return !!c } catch { return false } }

export class Engine {
  ready: Promise<void>
  private r: THREE.WebGLRenderer; private scene = new THREE.Scene(); private skyScene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(42, 1, 1, 3200)
  private composer: EffectComposer | null = null; private ao: GTAOPass | null = null; private bloom: UnrealBloomPass | null = null
  private atm = new Atmosphere(); private sky = makeSky(this.atm); private skyEnv = makeSky(this.atm); private pm: THREE.PMREMGenerator; private envRT: THREE.WebGLRenderTarget | null = null; private probeRT: THREE.WebGLRenderTarget | null = null; private cube: THREE.CubeCamera | null = null
  private sun = new THREE.DirectionalLight(0xffffff, 1); private hemi = new THREE.HemisphereLight(0xffffff, 0x556644, 0); private fog = new THREE.FogExp2(0xcfdce8, 0.0005); private inside = new THREE.PointLight(0xfff0d8, 0, 26, 1.4)
  private M: Mats; private world!: World; private flora = new Flora(); private mead: ReturnType<typeof meadow> | null = null; private crowd = new Crowd(); private cast = new Cast((o) => this.warm(o)); private tower: TowerObj | null = null; private rain!: THREE.LineSegments; private grassTex!: THREE.Texture
  private q: Quality; private view: View = 'tower'; private fi = -1; private room: Room | null = null; private dressing = new THREE.Group(); private hl: THREE.Mesh
  private goal: Cam = { ...HOME }; private cur: Cam = { ...HOME, dist: 175, pitch: 0.3, yaw: -1.0 }; private raf = 0; private t = 0; private lastT = 0; private frame = 0; private shown = true; private dead = false; private scale = 1; private fps = 60; private slow = 0; private infoAt = 0
  private input: EnvInput = { live: true, ...siteNow(), season: 'auto', weather: 'auto', cover: null, light: 1 }
  private e = { hour: siteNow().hour, day: 0, cover: 0.2, rain: 0, fog: 0.0005, sun: 1, wet: 0, light: 1, look: structuredClone(LOOK.winter) }; private snap = true; private envSunEl = 99; private envAt = -9; private envKey = [9, 9, 9, 9]; private lutKey = [9, 9]
  private drag: { x: number; y: number; c: Cam; pan: boolean } | null = null; private moved = false; private ray = new THREE.Raycaster(); private hover = -1; private sv = new THREE.Vector3(); private me: Person | null = null; private walk: { L: number; sp: number; d: number; end: (() => void) | null; face?: number; wait: number } | null = null; private inside2: string | null = null; private trip: Trip | null = null; private eco = 0; private tour: { i: number; t: number; from: Cam } | null = null

  constructor(private host: HTMLElement, private on: Events, q: Quality) {
    this.q = q; const c = Q[q]
    this.r = new THREE.WebGLRenderer({ antialias: q === 'low', powerPreference: 'high-performance', stencil: false }); const r = this.r
    r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none'; host.prepend(r.domElement)
    this.fade.style.cssText = 'position:absolute;inset:0;background:#05070b;opacity:0;pointer-events:none;z-index:1'; r.domElement.after(this.fade); r.domElement.addEventListener('webglcontextlost', this.lost); this.pm = new THREE.PMREMGenerator(r); this.M = makeMaterials()
    this.scene.fog = this.fog; this.scene.add(this.sky.mesh, this.sun, this.sun.target, this.hemi, this.crowd.group, this.cast.group, this.plants, this.dressing, this.emG, this.flora.group, this.inside); this.skyScene.add(this.skyEnv.mesh); this.skyEnv.u.uDisc.value = 0
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06; this.sun.shadow.mapSize.set(c.shadow, c.shadow)
    const hm = new THREE.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending }); this.hl = new THREE.Mesh(new THREE.BoxGeometry(W + 1.4, FH, D + 1.4), hm); this.hl.visible = false; this.hl.renderOrder = 6; this.scene.add(this.hl)
    this.makeRain(); this.bind(); this.ready = this.init()
  }
  private lost = (e: Event) => { e.preventDefault(); this.on.lost() }

  private async init() {
    this.grassTex = await loadTex('grass.webp'); await photosReady(); if (this.dead) return
    this.world = buildWorld(this.M, this.grassTex); this.scene.add(this.world.root)
    await this.flora.load(this.world.plants); if (this.dead) return
    this.applyQuality(); this.resize(); if (this.pending) { this.setTower(...this.pending) }
    this.last = performance.now(); this.loop()
    // people and plants arrive after the first picture, so the building is never held up by them
    void loadPlant().then((k) => { if (this.dead) return; this.plantKit = k; this.placePlants() }, (e) => console.warn('Plant not loaded', e))
    void this.cast.load({ low: 4, medium: 9, high: 14 }[this.q]).then(() => { this.pickAt = -9 }, (e) => console.warn('People not loaded', e))
  }
  /** upload a model's pictures before it is needed, so nothing stutters when it first appears */
  private warm(o: THREE.Object3D) { o.traverse((x) => { const m = (x as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m) for (const t of [m.map, m.normalMap]) if (t) this.r.initTexture(t) }) }
  private plants = new THREE.Group(); private plantKit: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = []
  /** real potted plants: lobby, lift halls and the ends of the opened corridor */
  private placePlants() {
    this.plants.children.forEach((x) => (x as THREE.InstancedMesh).dispose()); this.plants.clear(); if (!this.plantKit.length || !this.tower) return; const m = new THREE.Matrix4(), l: THREE.Matrix4[] = [], q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
    const put = (x: number, y: number, z: number, s: number) => l.push(m.clone().compose(new THREE.Vector3(x, y, z), q.setFromAxisAngle(up, x * 7 + z), new THREE.Vector3(s, s, s)))
    if (this.view === 'tower') for (const [x, z, s] of [[-4.6, -5.2, 1.7], [4.6, -5.2, 1.7], [-21.3, -9.9, 1.8], [-21.3, -2.3, 1.7], [-14.4, 9.8, 1.8], [-7.7, 9.8, 1.6], [16, 7.6, 1.9], [9, 1.6, 1.7], [6.6, 13.4, 1.9], [-6.6, 13.4, 1.9]]) put(x, 0.53, z, s)
    const f = this.trip?.lift ? this.trip.fi : this.fi; if (f >= 0) for (const [x, z, s] of [[-21.5, -2.35, 1.6], [-21.3, -9.9, 1.8], [-18.1, 2.2, 1.7], [W / 2 - 1, 1.2, 1.7], [W / 2 - 1, -1.2, 1.5]]) put(x, floorY(f) + 0.01, z, s)
    for (const k of this.plantKit) { const im = new THREE.InstancedMesh(k.geo, k.mat, l.length); l.forEach((x, i) => im.setMatrixAt(i, x)); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; this.plants.add(im) }
  }
  private last = 0; private pending: [string, FloorIn[]] | null = null; private name = ''; private data: FloorIn[] = []

  /* ───────── data ───────── */
  setTower(name: string, floors: FloorIn[]) {
    this.pending = [name, floors]; if (!this.world) return
    const key = this.view === 'office' ? this.room?.o.id : null
    if (this.tower) { this.scene.remove(this.tower.root); this.tower.dispose() } const fresh = name !== this.name; this.name = name; this.data = floors
    this.tower = buildTower(name, floors, this.M); this.scene.add(this.tower.root); if (fresh) { this.trip = null; this.walk = null; this.me = null; this.on.trip(false); this.on.caption(null) } this.people()
    if (fresh) this.goHome(); this.applyView(); if (key) { const rm = this.tower.floors[this.fi]?.rooms.find((x) => x.o.id === key); if (rm) this.room = rm; this.dress() } this.envAt = -9; this.makeButtons(); this.drawAlarm(); this.r.shadowMap.needsUpdate = true
  }
  private goHome() { const h = this.H(); HOME.y = h * 0.4; HOME.dist = Math.max(96, h * 2.45); this.goal = { ...HOME, yaw: near(HOME.yaw, this.cur.yaw) } }
  private H() { return this.tower ? this.tower.H : 45 }

  /* ───────── views ───────── */
  setView(v: View, fi: number, officeId: string | null) {
    this.stopTour(); const arrived = this.trip?.fi === fi; this.trip = null; this.on.trip(false); this.on.caption(null); const was = this.view, same = was === v && fi === this.fi; this.view = v; this.fi = fi; this.roofed = false; if (!this.tower) return
    const F = this.tower.floors[fi]; this.room = v === 'office' ? F?.rooms.find((r) => r.o.id === officeId) ?? null : null
    if (v === 'tower') { if (was !== 'tower') this.goHome() } else if (v === 'floor' && !(same && was === 'floor')) this.goal = { x: 2, y: floorY(fi) + 0.5, z: 0.5, yaw: near(0, this.cur.yaw), pitch: 1.02, dist: Math.max(46, 74 / Math.min(1.75, Math.max(0.9, this.camera.aspect)) + 6) }
    else if (this.room) { const s = this.room.z > 0 ? 0 : Math.PI, r = this.room; this.goal = { x: r.x, y: floorY(fi) + 0.9, z: r.z, yaw: near(s + (s ? 0.22 : -0.22), this.cur.yaw), pitch: 0.5, dist: 17 } }
    if (v === 'tower') this.who = 'You'; this.placeMe(was, arrived); this.applyView(); this.dress(); this.drawAlarm()
  }
  private applyView() {
    const T = this.tower; if (!T) return; const cut = this.view !== 'tower', i = this.fi
    T.floors.forEach((f) => { f.group.visible = !cut || f.i <= i; const open = cut && f.i === i && !this.roofed; f.ceil.visible = !open; f.front.forEach((x) => { x.visible = !open }) }); T.roof.visible = !cut; T.cutLifts(cut ? i + 2 : T.N + 1); if (cut) T.lifts[0].set(floorY(i), 0); T.lifts[1].car.visible = !cut; this.placePlants(); this.pickAt = -9
    this.crowd.visible = (p) => p.floor === undefined || !cut || p.floor <= i; this.crowd.refresh(); T.floors.forEach((f) => f.group.traverse((o) => { const g = o.userData.geo; if (g) (o as THREE.Mesh).geometry = g[cut && f.i === i ? 1 : 0] })); this.hl.visible = false; this.hover = -1; this.r.shadowMap.needsUpdate = true
  }
  /** company name boards (raised, back-lit letters) and prints on the walls of the opened floor */
  private dress() {
    const y0 = this.trip?.lift ? this.trip.fi : this.view === 'tower' ? -1 : this.fi; this.dressed = y0
    this.dressing.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); const k = m.material as THREE.MeshStandardMaterial; k.map?.dispose(); k.dispose() } }); this.dressing.clear()
    const F = this.tower?.floors[y0]; if (!F) return
    for (const r of F.rooms) { this.board(r); this.plate(r) }
  }
  private dressed = -1
  /** office number and company beside the door, on the corridor side */
  private plate(r: Room) {
    const s = Math.sign(r.z), name = r.o.company ?? (r.o.status === 'Vacant' ? 'To let' : r.o.status), map = tex(canvas(512, 300, (g, w, h) => { g.fillStyle = '#1b1f24'; g.fillRect(0, 0, w, h); g.fillStyle = '#d8b777'; g.fillRect(0, h - 8, w, 8); g.fillStyle = '#fff'; g.font = '600 132px Inter, system-ui, sans-serif'; g.textBaseline = 'middle'; g.fillText(r.o.number, 34, 104); g.fillStyle = '#d5d9de'; let f = 46; const st = () => { g.font = `500 ${f}px Inter, system-ui, sans-serif` }; st(); while (g.measureText(name).width > w - 68 && f > 20) { f--; st() } g.fillText(name, 36, 220) }), { rep: false, aniso: 16 })
    const x = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.235, 0.012), new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.45, roughness: 0.4 })); x.position.set(doorX(r) + 0.65, floorY(this.dressed) + 1.55, s * (CORR - 0.098)); x.rotation.y = s > 0 ? Math.PI : 0; this.dressing.add(x)
  }
  private board(r: Room) {
    const s = Math.sign(r.z), y = floorY(this.dressed), occ = r.o.status === 'Occupied', big = occ && r.w >= 11, name = r.o.company ?? (r.o.status === 'Vacant' ? 'Available to let' : r.o.status), c = scheme(r.o), g = new THREE.Group(); this.dressing.add(g)
    g.position.set(occ ? featureX(r) : r.x, y + (big ? 2.2 : 2.35), s * (CORR + (big ? 0.19 : 0.08))); g.rotation.y = s > 0 ? 0 : Math.PI
    const light = big ? '#ffffff' : c.deep, W0 = big ? 5.9 : Math.min(5.6, r.w - 5), px = 200, logo = 0.78
    const paint = (f: (k: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number) => tex(canvas(Math.ceil(w * px), Math.ceil(h * px), f), { rep: false, aniso: 16 })
    // measure once so the whole sign (badge + name) is centred
    const probe = document.createElement('canvas').getContext('2d')!; let fs = 0.6; const font = (z: number) => `600 ${z * px}px Inter, "Segoe UI", system-ui, sans-serif`; const width = () => { probe.font = font(fs); return probe.measureText(name).width / px }; while (width() > W0 - logo - 0.35 && fs > 0.2) fs -= 0.02
    const tw = width() + 0.06, total = logo + 0.26 + tw, x0 = -total / 2, th = fs * 1.4, tx = x0 + logo + 0.26 + tw / 2, ty = big ? 0.13 : 0.12
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, yy: number, z: number, ro = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, yy, z); m.renderOrder = ro; g.add(m); return m }
    const letters = (fill: string) => paint((k, w, h) => { k.fillStyle = fill; k.font = font(fs); k.textBaseline = 'middle'; k.textAlign = 'center'; k.fillText(name, w / 2, h * 0.53) }, tw, th)
    if (big) { const pad = 0.5, halo = paint((k, w, h) => { k.filter = `blur(${0.055 * px}px)`; k.fillStyle = '#ffdca6'; k.font = font(fs); k.textBaseline = 'middle'; k.textAlign = 'center'; for (let i = 0; i < 3; i++) k.fillText(name, w / 2, h * 0.515) }, tw + pad, th + pad); add(new THREE.PlaneGeometry(tw + pad, th + pad), new THREE.MeshBasicMaterial({ map: halo, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }), tx, ty, 0.012, 3) }
    for (let i = 0; i < 7; i++) { const top = i === 6, map = letters(top ? light : big ? '#c9b48c' : c.deep); add(new THREE.PlaneGeometry(tw, th), new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.35, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: top ? (big ? 0.75 : 0.15) : 0.12 }), tx, ty, 0.035 + i * 0.009) }
    const ini = name.split(/\s+/).slice(0, 2).map((q) => q[0]).join('').toUpperCase(), bx = x0 + logo / 2, face = paint((k, w, h) => { const q = k.createLinearGradient(0, 0, w, h); q.addColorStop(0, big ? '#fffaf0' : c.soft); q.addColorStop(1, big ? '#ecdfc6' : c.deep); k.fillStyle = q; k.beginPath(); k.roundRect(0, 0, w, h, w * 0.24); k.fill(); k.fillStyle = big ? c.deep : '#fff'; k.font = `700 ${w * 0.44}px Inter, "Segoe UI", system-ui, sans-serif`; k.textAlign = 'center'; k.textBaseline = 'middle'; k.fillText(ini, w / 2, h * 0.53) }, logo, logo)
    for (let i = 0; i < 5; i++) add(new THREE.PlaneGeometry(logo, logo), new THREE.MeshStandardMaterial({ map: i === 4 ? face : face.clone(), alphaTest: 0.5, roughness: 0.4, color: i === 4 ? 0xffffff : 0x9a8a6a, emissive: 0xffffff, emissiveMap: face, emissiveIntensity: i === 4 ? 0.35 : 0.05 }), bx, 0.02, 0.03 + i * 0.012)
    const sub = paint((k, w, h) => { k.fillStyle = big ? '#f3dfb8' : '#64748b'; k.font = `500 ${h * 0.72}px Inter, "Segoe UI", system-ui, sans-serif`; (k as unknown as { letterSpacing: string }).letterSpacing = `${h * 0.22}px`; k.textBaseline = 'middle'; k.fillText(`OFFICE ${r.o.number}`, 2, h * 0.54) }, 2.2, 0.2); add(new THREE.PlaneGeometry(2.2, 0.2), new THREE.MeshStandardMaterial({ map: sub, transparent: true, depthWrite: false, emissive: 0xffffff, emissiveMap: sub, emissiveIntensity: 0.6 }), x0 + logo + 0.29 + 1.1, ty - fs * 0.5 - 0.19, 0.03, 3)
    if (!occ) return
    const hue = hash(r.o.id), pic = (k: number) => tex(canvas(320, 400, (q) => { const R = rnd(hue + k * 9); q.fillStyle = '#fbf8f2'; q.fillRect(0, 0, 320, 400); q.save(); q.beginPath(); q.rect(34, 34, 252, 332); q.clip(); q.fillStyle = k % 2 ? '#e9e0d0' : '#dfe4e2'; q.fillRect(0, 0, 320, 400); const p = [c.deep, c.soft, '#d9a441', '#b9643f']; for (let i = 0; i < 5; i++) { q.fillStyle = p[i % 4]; q.globalAlpha = 0.9; q.beginPath(); const X = 40 + R() * 240, Y = 60 + R() * 280; if (i % 2) q.arc(X, Y, 34 + R() * 60, 0, 7); else q.ellipse(X, Y + 60, 130, 60 + R() * 50, R() - 0.5, 0, 7); q.fill() } q.restore() }), { rep: false, aniso: 8 })
    for (const [k, e] of [-0.62, 0.62].entries()) { const map = pic(k), px0 = r.x + r.w / 2 - 1.75 + e, z = s * (CORR + 0.09), fr = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.2, 0.05), new THREE.MeshStandardMaterial({ color: 0x2b2f33, roughness: 0.5 })), im = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.12), new THREE.MeshStandardMaterial({ map, roughness: 0.6, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.18 })); fr.position.set(px0, y + 1.85, z); im.position.set(px0, y + 1.85, z + s * 0.03); im.rotation.y = s > 0 ? 0 : Math.PI; this.dressing.add(fr, im) }
  }

  setShot(s: Shot) { if (this.trip) return; this.stopTour(); const h = this.H(), Y = (a: number) => near(a, this.cur.yaw); this.goal = s === 'overview' ? { ...HOME, yaw: Y(HOME.yaw) } : s === 'entrance' ? { x: 0, y: 4.4, z: 14, yaw: Y(0.2), pitch: 0.035, dist: 31 } : s === 'street' ? { x: 0, y: h * 0.36, z: 30, yaw: Y(-0.3), pitch: -0.1, dist: 66 } : { x: 0, y: 0, z: 8, yaw: Y(-0.35), pitch: 1.18, dist: 205 } }
  nudge(k: 'up' | 'down' | 'in' | 'out' | 'reset') { if (this.trip) return; this.stopTour(); if (k === 'reset') return this.goHome(); if (k === 'in' || k === 'out') this.goal.dist = clamp(this.goal.dist * (k === 'in' ? 0.82 : 1.22), ...this.range()); else this.goal.pitch = clamp(this.goal.pitch + (k === 'up' ? 0.17 : -0.17), -0.12, 1.45) }
  highlight(i: number | null) { if (this.trip) return; if (this.view !== 'tower' || !this.tower) return; const v = i ?? -1; this.hl.visible = v >= 0; if (v >= 0) this.hl.position.y = floorY(v) + FH / 2 - 0.4 }
  private range(): [number, number] { return this.view === 'office' ? [8, 30] : this.view === 'floor' ? [18, 90] : [16, 420] }

  /* ───────── the visitor ("You"): gate → lobby → lift → floor → office ───────── */
  private people() { if (this.tower) this.crowd.set([...this.tower.people, ...this.world.people, ...(this.me ? [this.me] : [])]) }
  private spawn(x: number, y: number, z: number) { if (!this.me) { this.me = { real: !!this.cast.hero, x, y, z, ry: 0, pose: 'stand', seed: 6, lit: 0.02, guide: true, loop: true, speed: 0, t: 0 }; this.people() } Object.assign(this.me, { x, y, z }); return this.me }
  private go(line: THREE.Vector3[], secs: number, end: (() => void) | null, face?: number, wait = 0) { const m = this.me; if (!m) return; const path = round(line); let L = 0; for (let i = 1; i < path.length; i++) L += path[i].distanceTo(path[i - 1]); Object.assign(m, { path, t: 0, pose: wait ? 'stand' : 'walk', stride: clamp((L / secs) * 0.42, 0.72, 2.4), act: undefined }); this.walk = { L, sp: L / secs, d: 0, end, face, wait }; if (wait) Object.assign(m, { x: path[0].x, y: path[0].y, z: path[0].z }); this.crowd.refresh() }
  private halt(finish: boolean) { const w = this.walk, m = this.me; this.walk = null; if (!w || !m) return; const p = m.path!, a = p[p.length - 1], b = p[p.length - 2]; Object.assign(m, { x: a.x, y: a.y, z: a.z, ry: w.face ?? Math.atan2(a.x - b.x, a.z - b.z), pose: 'stand', path: undefined }); if (finish) w.end?.() }
  /** where the visitor stands after a change of view */
  private placeMe(was: View, arrived: boolean) {
    if (this.view === 'tower') { this.walk = null; if (this.me) { this.me = null; this.people() } return }
    const y = floorY(this.fi) + 0.03
    if (this.view === 'floor') { this.walk = null; const r = this.lastRoom, m = this.spawn(was === 'office' && r ? doorX(r) : arrived ? -W / 2 + CORE + 4 : -W / 2 + CORE - 1, y, -0.35); Object.assign(m, { floor: this.fi, s: 1, ry: Math.PI / 2, pose: 'stand', path: undefined, lit: 0.02, act: undefined }); this.crowd.refresh(); this.lastRoom = null; return }
    const r = this.room; if (!r) return; this.lastRoom = r; const s = Math.sign(r.z), z = (v: number) => s * (CORR + v), big = r.w >= 11 && r.o.status === 'Occupied', ex = big ? featureX(r) - 0.3 : doorX(r) + 1.6, V = (x: number, q: number) => new THREE.Vector3(x, y, q), back = s > 0 ? Math.PI : 0
    const m = this.spawn(ex, y, z(3.2)); Object.assign(m, { floor: this.fi, s: 1, ry: back, pose: 'stand', path: undefined }); this.walk = null
    // came along the corridor: finish the walk inside, up to the reception
    if (this.inside2 === r.o.id) { this.inside2 = null; const p = [V(doorX(r), z(-0.9)), V(doorX(r), z(1.6)), V(doorX(r) + 0.9, z(3.1)), V(ex, z(3.2))]; Object.assign(m, { x: p[0].x, z: p[0].z }); let L = 0; for (let i = 1; i < p.length; i++) L += p[i].distanceTo(p[i - 1]); this.go(p, L / PACE, () => { m.act = 'gestic_talk_neutral_01'; this.talk = this.t + 9 }, back); this.cast.hero?.cut()
      // reverse shot from inside as he comes through the door, then the camera cranes up to the full office
      this.cur = eye([doorX(r) + 1.5, y + 1.8, z(6.3)], [doorX(r) + 0.1, y + 1.45, z(0.2)]); this.goal.yaw = near(this.goal.yaw, this.cur.yaw); this.lens(40); this.craneAt = this.t + Math.max(1.5, L / PACE - 1.2); this.roofed = true }
  }
  private lastRoom: Room | null = null; private roofed = false
  /** floor view: along the corridor to the office door, then `done` opens the office and the walk goes on inside */
  guideTo(id: string, done: () => void, who = 'You') {
    this.who = who; const F = this.tower?.floors[this.fi], r = F?.rooms.find((x) => x.o.id === id); if (!r || this.view !== 'floor' || this.trip) return done()
    const y = floorY(this.fi) + 0.03, m = this.me ?? this.spawn(-W / 2 + CORE - 1, y, -0.35); if (this.walk) this.halt(false); this.castFor(who)
    const end = () => { this.inside2 = id; this.on.caption(null); done() }, key = this.name + id; if (this.walked.has(key)) return end(); this.walked.add(key)
    const text = `${who === 'You' ? 'Walking' : who + ' ·'} to office ${r.o.number}${r.o.company ? ' · ' + r.o.company : ''}`
    F!.ceil.visible = true; F!.front.forEach((x) => { x.visible = true })
    this.start(corridorSteps(new THREE.Vector3(m.x, y, Math.abs(m.z) > 1 ? 0 : m.z), doorX(r), Math.sign(r.z), this.fi % 2 ? -0.5 : 0.5, y, text), this.fi, end, false)
  }
  private walked = new Set<string>(); private talk = -9
  /** plays once when a floor is opened from outside: gate, plaza, entrance, lobby, lift button, lift, floor */
  journey(fi: number, done: () => void, who = 'You') {
    const T = this.tower; if (this.view !== 'tower' || !T || !T.floors[fi]) return done(); this.stopTour(); this.hl.visible = false; this.who = who; const name = this.data[fi].name
    this.start(journeySteps({ lift: T.lifts[0], N: T.N, fi, name, title: who === 'You' ? `Going to ${name}` : `${who} · ${name}`, callLit: (on, l) => { const b = this.callBtn; if (b) { b.visible = on; b.position.y = T.lifts[0].level(l) + CALL[1] } }, carLit: (on, l) => { const b = this.carBtn; if (b) { b.visible = on; const [x, y, z] = carButton(l); b.position.set(x - 0.006, y, z) } } }), fi, done, true)
  }
  private start(steps: Step[], fi: number, done: () => void, lift: boolean) {
    const a = steps[0].path![0]; this.castFor(this.who); const m = this.spawn(a.x, a.y, a.z); Object.assign(m, { s: 1, floor: lift ? undefined : this.fi, act: undefined }); this.trip = { i: -1, t: 1e9, fi, steps, done, lift }; if (lift) { this.placePlants(); this.dress() } this.on.trip(true); this.stepTrip(0)
  }
  /** the scanned person who plays this visitor */
  private castFor(who: string) { this.cast.setHero(SHE.test(who.trim())); if (this.me && this.me.real !== !!this.cast.hero) { this.me.real = !!this.cast.hero; this.crowd.refresh() } }
  /** glowing rings around the pressed lift buttons */
  private callBtn: THREE.Mesh | null = null; private carBtn: THREE.Mesh | null = null
  private makeButtons() {
    this.callBtn?.geometry.dispose(); this.carBtn?.geometry.dispose(); const T = this.tower!, mk = (r0: number, r1: number, ry: number) => { const x = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 32).rotateY(ry), this.glowMat); x.visible = false; return x }
    this.callBtn = mk(0.016, 0.031, Math.PI / 2); this.callBtn.position.set(FRONT + 0.0905, 0, CALL[2]); T.root.add(this.callBtn); this.carBtn = mk(0.026, 0.036, -Math.PI / 2); T.lifts[0].car.add(this.carBtn)
  }
  private glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.35, 0.25), polygonOffset: true, polygonOffsetFactor: -4 })
  /** 1 = real time, 2 = twice as fast */
  rate = 1
  skip() { const t = this.trip; if (t) { this.trip = null; this.endLift(t); this.walk = null; this.fade.style.opacity = '0'; this.craneAt = this.t; this.on.trip(false); this.on.caption(null); t.done() } else if (this.walk?.end) this.halt(true) }
  private endLift(t: Trip) { const l = this.tower?.lifts[0]; if (this.callBtn) this.callBtn.visible = false; if (this.carBtn) this.carBtn.visible = false; if (t.lift && l) l.set(l.level(t.fi + 1), 0); this.cast.hero?.press(null); this.cast.hero?.lookAt(null) }
  cancel() { if (!this.trip) return; this.endLift(this.trip); this.trip = null; this.walk = null; this.me = null; this.fade.style.opacity = '0'; this.people(); this.dress(); this.placePlants(); this.on.trip(false); this.on.caption(null); if (this.view === 'tower') this.goHome(); else this.applyView() }
  private craneAt = -99; private marks: number[] = []; private alarm = -1; private emG = new THREE.Group(); private emBox: THREE.Mesh | null = null; private chev: { m: THREE.InstancedMesh; pts: THREE.Vector3[]; n: number }[] = []; private who = 'You'; private fade = document.createElement('div')
  /** where the visitor is right now */
  private mePos(o: THREE.Vector3) { const m = this.me!; if (!m.path || !this.walk || this.walk.wait > 0) return o.set(m.x, m.y, m.z); const p = m.path; let d = this.walk.d, i = 1; while (i < p.length - 1 && d > p[i].distanceTo(p[i - 1])) d -= p[i++].distanceTo(p[i - 1]); return o.lerpVectors(p[i - 1], p[i], clamp(d / Math.max(1e-6, p[i].distanceTo(p[i - 1])), 0, 1)) }
  private head = new THREE.Vector3()
  private stepTrip(dt: number) {
    const t = this.trip!, l = this.tower!.lifts[0], hero = this.cast.hero, me = this.me!; t.t += dt; let fresh = false
    if (t.i < 0 || t.t >= t.steps[t.i].dur) {
      if (t.i >= 0) t.steps[t.i].on?.(t.steps[t.i].dur); t.i++; fresh = true; if (t.i >= t.steps.length) return this.skip(); t.t = 0; const s = t.steps[t.i]; this.on.caption(s.text); hero?.press(null); hero?.lookAt(null)
      if (s.path) { let L = 0; for (let i = 1; i < s.path.length; i++) L += s.path[i].distanceTo(s.path[i - 1]); const was = this.walk; this.go(s.path, L / PACE, null, s.face, s.wait); if (s.wait) me.ry = Math.atan2(s.path[1].x - s.path[0].x, s.path[1].z - s.path[0].z); void was } else { this.walk = null; const [x, y, z] = s.stand!; Object.assign(me, { pose: 'stand', path: undefined, x, y, z, ry: s.face ?? me.ry }); this.crowd.refresh() }
      if (s.cut) hero?.cut(); this.pickAt = -9
    }
    const s = t.steps[t.i], u = clamp(t.t / s.dur, 0, 1); s.on?.(t.t); if (s.aboard) { me.y = l.car.position.y; me.path?.forEach((p) => { p.y = me.y }) }
    if (hero) { const p = s.press; hero.press(p && t.t > p.from && t.t < p.to ? this.sv3.set(...p.at()) : null); hero.lookAt(s.watch ? this.sv3.set(...s.watch()) : null) }
    // camera: long take in slow-in / slow-out, a breath of hand-held movement, the look-at trailing the visitor slightly
    const e = u * 0.35 + sm(0, 1, u) * 0.65, c = s.cam, mix = (a: P3, b: P3, q: number, i: number) => a[i] + (b[i] - a[i]) * q, pos = [0, 1, 2].map((i) => c.length === 2 ? mix(c[0], c[1], e, i) : (1 - e) ** 2 * c[0][i] + 2 * e * (1 - e) * c[1][i] + e * e * c[2][i]) as P3
    if (s.rel) pos[1] += l.car.position.y; const T = this.t, sway = s.rel || s.press ? 0.004 : 0.016 * (1 + pos[1] * 0.02); pos[0] += Math.sin(T * 1.1) * sway; pos[1] += Math.sin(T * 1.7 + 1) * sway
    const m = this.mePos(this.sv2), H = this.head; m.y += 1.35; if (fresh) H.copy(m); else H.lerp(m, 1 - Math.exp(-dt * 7)); if (s.aboard) H.y = m.y
    const w = s.look[0] + (s.look[1] - s.look[0]) * e, aim = [0, 1, 2].map((i) => mix(s.aim[0], s.aim[1], e, i)) as P3; if (s.rel) aim[1] += l.car.position.y; aim[0] += (H.x - aim[0]) * w; aim[1] += (H.y - aim[1]) * w; aim[2] += (H.z - aim[2]) * w
    this.cur = eye(pos, aim); this.goal = { ...this.cur }; this.lens(s.fov[0] + (s.fov[1] - s.fov[0]) * e)
    const last = t.i === t.steps.length - 1; this.fade.style.opacity = String(Math.max(s.cut || t.i === 0 ? 1 - sm(0, t.i ? 0.38 : 0.8, t.t) : 0, last ? 0 : sm(s.dur - 0.26, s.dur - 0.02, t.t)))
  }
  private sv2 = new THREE.Vector3(); private sv3 = new THREE.Vector3()
  private lens(f: number) { if (Math.abs(f - this.camera.fov) < 0.01) return; this.camera.fov = f; this.camera.updateProjectionMatrix() }
  /* ───────── scanned people take over from the light figures near the camera ───────── */
  private pickAt = -9; private around = new THREE.Vector3()
  private stepCast(dt: number) {
    const T = this.tower; if (!T) return; const cam = this.camera.position, max = { low: 3, medium: 9, high: 16 }[this.q] - (this.eco > 1 ? 4 : 0)
    if (this.t - this.pickAt > 0.7) { this.pickAt = this.t; if (!this.cast.hero && this.me) this.castFor(this.who); this.cast.max = Math.max(2, max)
      let list: Person[] = []; const all = this.crowd.people, P = { x: 0, y: 0, z: 0, ry: 0, moving: false }, near = (c: THREE.Vector3, r: number, ok: (p: Person) => boolean) => all.filter((p) => !p.guide && ok(p)).map((p) => { whereIs(p, this.t, P); return [Math.hypot(P.x - c.x, (P.y - c.y) * 3, P.z - c.z), p] as const }).filter(([d]) => d < r).sort((a, b) => a[0] - b[0]).map(([, p]) => p)
      if (this.view === 'office' && this.room) { const r = this.room, s = Math.sign(r.z); this.around.set(featureX(r), floorY(this.fi), s * (CORR + 3.5)); list = near(this.around, 16, (p) => p.floor === this.fi && Math.abs(p.x - r.x) < r.w / 2 + 0.3 && Math.sign(p.z || (p.path?.[0].z ?? 0)) === s) }
      else if (this.trip) { this.around.copy(cam).setY(cam.y - 1.5); list = near(this.around, 30, (p) => p.floor === undefined || p.floor === this.trip!.fi) } else if (this.view === 'tower' && this.cur.dist < 45) { this.around.set(this.cur.x, 0, this.cur.z).lerp(cam, 0.5).setY(0.5); list = near(this.around, 26, (p) => p.floor === undefined) }
      if (this.cast.pick(list)) this.crowd.refresh() }
    this.cast.update(this.t, dt); const h = this.cast.hero, m = this.me; if (!h) return; h.root.visible = !!m; if (!m) return
    const w = this.walk, moving = !!w && w.wait <= 0 && w.d < w.L * 0.995; let ry = m.ry; const o = this.mePos(this.sv2); if (moving) { at(m.path!, w!.d, new THREE.Vector3(), this.sv3); ry = Math.atan2(this.sv3.x, this.sv3.z) }
    h.lit.value = o.y > 0.4 ? 1 : 0; h.set(o.x, o.y, o.z, ry, dt); if (m.act && this.t > this.talk) m.act = undefined; h.play(moving ? 'walk_neutral' : m.act ?? 'idle_neutral_01', moving ? (w!.sp * this.pace(w!)) / h.speedOf('walk_neutral') : 1, moving ? 0.22 : 0.35); h.update(dt)
  }
  /** start and stop walking softly */
  private pace(w: { d: number; L: number; wait: number }) { const cut = this.trip ? this.trip.steps[this.trip.i]?.cut && !this.trip.steps[this.trip.i]?.wait : false; return Math.min(1, cut ? 1 : 0.35 + w.d * 1.6, 0.35 + (w.L - w.d) * 1.6) }
  private at = -9

  /* ───────── guided tour ───────── */
  private stops(): { c: Cam; s: number; text: string; f?: number }[] {
    const h = this.H(), n = this.data.length, fl = (i: number, yaw: number) => { const f = this.data[i], occ = f.offices.filter((o) => o.tenantId).length; return { c: { x: 0, y: floorY(i) + 2, z: 0, yaw, pitch: 0.1, dist: 62 }, s: 5, f: i, text: `${f.name} · ${occ} of ${f.offices.length} offices occupied` } }
    return [{ c: { x: 0, y: h * 0.35, z: 70, yaw: -0.25, pitch: 0.06, dist: 88 }, s: 6, text: `${this.name} · ${n} floors` }, { c: { x: -17, y: 4, z: 58, yaw: -0.35, pitch: 0.12, dist: 26 }, s: 6, text: 'Gate 1 entry and Gate 2 exit' }, { c: { x: 0, y: 3, z: 34, yaw: 0.1, pitch: 0.16, dist: 21 }, s: 6, text: 'Fountain plaza' }, { c: { x: 33, y: 2.6, z: SHOP_Z + 2, yaw: 0.3, pitch: 0.1, dist: 18 }, s: 6, text: 'Shops: MediPlus, StyleCut, ByteStore' }, { c: { x: -33, y: 2.6, z: SHOP_Z + 2, yaw: -0.3, pitch: 0.1, dist: 18 }, s: 6, text: 'Shops: Brew & Co, QuickMart, FreshBake' }, { c: { x: 0, y: 4.6, z: 12, yaw: 0.12, pitch: 0.03, dist: 27 }, s: 6, text: 'Main entrance and lobby' },
      fl(Math.min(1, n - 1), -0.5), fl(Math.floor(n / 2), -1.15), { c: { x: -22, y: h * 0.55, z: 0, yaw: -1.5, pitch: 0.08, dist: 46 }, s: 7, text: 'Stairs and lifts' }, { c: { x: 45, y: 0, z: -2, yaw: 0.9, pitch: 0.42, dist: 52 }, s: 6, text: 'Car parking' }, fl(n - 1, 0.6), { c: { x: -2, y: h, z: 0, yaw: 0.9, pitch: 0.5, dist: 52 }, s: 6, text: 'Rooftop plant and solar panels' }, { c: { x: 120, y: 0, z: -10, yaw: 0.3, pitch: 0.42, dist: 150 }, s: 6, text: 'Residential colony' }, { c: { ...HOME }, s: 6, text: this.name }]
  }
  startTour() { if (this.view !== 'tower' || !this.tower || this.trip) return; this.tour = { i: -1, t: 1e9, from: { ...this.cur } }; this.on.tour(true) }
  stopTour() { if (!this.tour) return; this.tour = null; this.hl.visible = false; this.goal = { ...this.cur }; this.on.tour(false); this.on.caption(null) }
  private stepTour(dt: number) {
    const T = this.tour!, st = this.stops(); T.t += dt; const mv = 4.2; if (T.i < 0 || T.t > mv + st[T.i].s) { T.i++; if (T.i >= st.length) return this.stopTour(); T.t = 0; T.from = { ...this.cur }; const s = st[T.i]; this.on.caption(s.text); this.highlight(s.f ?? null) }
    const s = st[T.i], k = T.t / mv, u = k >= 1 ? 1 : k * k * k * (k * (k * 6 - 15) + 10), a = T.from, b = s.c, dr = T.t * 0.014; for (const q of ['x', 'y', 'z', 'pitch'] as const) this.cur[q] = a[q] + (b[q] - a[q]) * u
    const far = Math.hypot(a.x - b.x, a.z - b.z); this.cur.dist = a.dist + (b.dist - a.dist) * u + Math.sin(u * Math.PI) * far * 0.35; this.cur.yaw = a.yaw + (near(b.yaw, a.yaw) - a.yaw) * u + dr; this.goal = { ...this.cur }
  }

  /* ───────── input ───────── */
  private bind() { const c = this.r.domElement; c.addEventListener('pointerdown', this.down); c.addEventListener('pointermove', this.move); window.addEventListener('pointerup', this.up); c.addEventListener('pointerleave', this.leave); c.addEventListener('wheel', this.wheel, { passive: false }); c.addEventListener('contextmenu', this.ctx) }
  private ctx = (e: Event) => e.preventDefault()
  private down = (e: PointerEvent) => { if (this.trip) return; this.craneAt = -99; this.stopTour(); this.moved = false; this.drag = { x: e.clientX, y: e.clientY, c: { ...this.goal }, pan: e.button === 2 || e.shiftKey }; this.r.domElement.setPointerCapture?.(e.pointerId) }
  private move = (e: PointerEvent) => {
    const d = this.drag; if (d) { const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 5) this.moved = true; if (!this.moved) return; const g = this.goal, c = d.c
      if (d.pan) { const k = (c.dist * 2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.host.clientHeight, s = Math.sin(c.yaw), q = Math.cos(c.yaw), lim = this.view === 'tower' ? 260 : 28; g.x = clamp(c.x - dx * k * q - dy * k * s * 1.3, -lim, lim); g.z = clamp(c.z + dx * k * s - dy * k * q * 1.3, -lim, lim) }
      else { g.yaw = c.yaw - dx * 0.0052; const [a, b] = this.view === 'office' ? [0.12, 1.3] : this.view === 'floor' ? [0.35, 1.5] : [-0.12, 1.45]; g.pitch = clamp(c.pitch + dy * 0.004, a, b) } return }
    if (e.pointerType === 'mouse' && !this.trip) { const h = this.pick(e); const f = h && 'floor' in h ? h.floor! : -1; this.r.domElement.style.cursor = h ? 'pointer' : 'grab'; if (f !== this.hover) { this.hover = f; this.highlight(f < 0 ? null : f); this.on.hover(f < 0 ? null : f) } }
  }
  private up = (e: PointerEvent) => { const d = this.drag; this.drag = null; if (!d || this.moved || e.button === 2) return; if (this.walk?.end) return this.halt(true); const h = this.pick(e); if (!h) return; if (h.floor !== undefined) this.on.floor(h.floor); else if (h.office) this.on.office(h.office) }
  private leave = () => { if (this.hover >= 0) { this.hover = -1; this.highlight(null); this.on.hover(null) } }
  private wheel = (e: WheelEvent) => { e.preventDefault(); if (this.trip) return; this.stopTour(); if (this.view !== 'tower' || e.ctrlKey) this.goal.dist = clamp(this.goal.dist * Math.exp(e.deltaY * (e.ctrlKey ? 0.006 : 0.0012)), ...this.range()); else this.goal.pitch = clamp(this.goal.pitch - e.deltaY * 0.0009, -0.12, 1.45) }
  private pick(e: PointerEvent): { floor?: number; office?: string } | null {
    const T = this.tower; if (!T || this.view === 'office') return null; const b = this.r.domElement.getBoundingClientRect(); this.ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.camera)
    if (this.view === 'floor') { const F = T.floors[this.fi], h = F && this.ray.intersectObjects(F.hits, false)[0]; return h ? { office: F.rooms[h.object.userData.room].o.id } : null }
    const h = this.ray.intersectObjects(T.floors.map((f) => f.hit), false)[0]; return h ? { floor: h.object.userData.floor } : null
  }

  /* ───────── environment ───────── */
  setEnv(i: EnvInput) { this.input = i }
  private target() {
    const i = this.input, n = i.live ? siteNow() : i, season = i.live || i.season === 'auto' ? seasonOf(n.m) : i.season, day = Math.floor(Date.UTC(n.y, n.m, n.d) / 864e5), weather = i.live || i.weather === 'auto' ? typicalWeather(season, day, n.hour) : i.weather, w = WX[weather]
    return { ...n, season, weather, w, cover: i.live || i.cover === null ? w.cover : i.cover, light: i.live ? 1 : i.light }
  }
  private stepEnv(dt: number) {
    const T = this.target(), e = this.e, k = this.snap ? 1 : 1 - Math.exp(-dt * 1.6), l = (a: number, b: number) => a + (b - a) * k
    { const day = Math.floor(Date.UTC(T.y, T.m, T.d) / 864e5); if (this.snap) { e.day = day; e.hour = T.hour } else { e.day += (day - e.day) * Math.min(1, k * 1.6); const d = T.hour - e.hour; e.hour += Math.abs(d) < 0.002 ? d : d * (1 - Math.exp(-dt * 3.2)) } }
    e.cover = l(e.cover, T.cover); e.rain = l(e.rain, T.w.rain); e.fog = l(e.fog, T.w.fog); e.sun = l(e.sun, T.w.sun * (T.cover > T.w.cover ? 1 - (T.cover - T.w.cover) * 0.8 : 1)); e.light = l(e.light, T.light); e.wet = this.snap ? (T.w.rain > 0 ? 1 : 0) : e.wet + ((T.w.rain > 0 ? 1 : 0) - e.wet) * (1 - Math.exp(-dt * (T.w.rain > 0 ? 0.55 : 0.16)))
    const L = LOOK[T.season], q = e.look; for (const a of ['leaf', 'leafB', 'grass', 'warmth'] as const) for (let i = 0; i < 3; i++) q[a][i] = l(q[a][i], L[a][i]); q.density = l(q.density, L.density); q.litter = l(q.litter, L.litter); q.flowers = l(q.flowers, L.flowers); this.snap = false

    const ms = siteMs(1970, 0, 1, 0) + e.day * 864e5 + e.hour * 36e5, sp = sunPos(ms), sd = toVec(sp), se = Math.sin(sp.el), deg = (sp.el * 180) / Math.PI, mo = moonPos(ms), md = toVec(mo)
    const haze = 1 + e.fog * 260 + e.cover * 0.8; if (Math.abs(se - this.lutKey[0]) > 0.0012 || Math.abs(haze - this.lutKey[1]) > 0.03) { this.lutKey = [se, haze]; this.atm.update(se, haze) }
    const night = 1 - sm(-11, -1.5, deg), over = sm(0.5, 1, e.cover), lum = (c: THREE.Color) => c.r * 0.3 + c.g * 0.6 + c.b * 0.1, war = q.warmth
    // the eye adapts to dusk: hold the fading sky at a visible level through civil and nautical twilight
    const hl = lum(this.atm.horizon), gain = deg < 1 ? Math.max(1, (0.2 * Math.exp((deg - 1) * 0.24) * sm(-15, -7, deg)) / Math.max(hl, 1e-6)) : 1
    // light scattered more than once keeps the dusk sky and shadows blue
    const twi = sm(-13, -3, deg) * (1 - sm(0, 9, deg)), blue = (c: THREE.Color, r: number, g: number, b: number) => { const l = lum(c); c.lerp(new THREE.Color(l, l, l), twi * 0.6); c.r += twi * r; c.g += twi * g; c.b += twi * b; return c }
    const fc = this.atm.horizon.clone().multiplyScalar(gain); blue(fc, 0.1, 0.115, 0.17); { const g = lum(fc); fc.lerp(new THREE.Color(g * 0.98, g, g * 1.03), clamp(e.fog * 200, 0, 0.6)); fc.lerp(new THREE.Color(g, g, g * 1.03), over * 0.85); fc.multiplyScalar(1 - over * 0.35); fc.r = fc.r * war[0] + night * 0.026; fc.g = fc.g * war[1] + night * 0.036; fc.b = fc.b * war[2] + night * 0.07 }
    const zen = this.atm.zenith.clone().multiplyScalar(gain); blue(zen, 0.045, 0.085, 0.2); { const g = lum(zen) * 1.5; zen.lerp(new THREE.Color(g, g, g), over * 0.85) }
    const sc = this.atm.sun.clone().multiply(new THREE.Color(...war)), dayl = sm(-1.2, 2.5, deg), moon = night * clamp(md[1] * 5, 0, 1) * mo.lit
    if (deg > -3 || moon < 0.02) { this.sv.set(sd[0], Math.max(sd[1], 0.03), sd[2]); this.sun.color.copy(sc); this.sun.intensity = 6.2 * e.sun * dayl * e.light } else { this.sv.set(...md); this.sv.y = Math.max(this.sv.y, 0.15); this.sun.color.setRGB(0.62, 0.74, 1); this.sun.intensity = 0.16 * moon * (0.3 + e.sun * 0.7) * e.light }
    this.sv.normalize(); this.hemi.intensity = 1; this.hemi.color.setRGB(0.3, 0.4, 0.68).multiplyScalar(night * e.light); this.hemi.groundColor.setRGB(0.26, 0.21, 0.16).multiplyScalar(night * e.light)
    this.fog.color.copy(fc); this.fog.density = e.fog * (this.view === 'office' ? 0.25 : 1)
    for (const s of [this.sky, this.skyEnv]) { const u = s.u; u.uSun.value.set(...sd); u.uMoon.value.set(...md); u.uMoonLit.value = mo.lit; u.uSunCol.value.copy(sc).multiplyScalar(1.15 * sm(-5, 3, deg) * (0.35 + e.sun * 0.65)); u.uZen.value.copy(zen); u.uFog.value.copy(fc); u.uCover.value = e.cover; u.uGain.value = gain; u.uTwi.value = twi; u.uHaze.value = clamp((e.fog - 0.0006) * 170, 0, 1); u.uNight.value = night; u.uTime.value = this.t; u.uGround.value.copy(fc).multiplyScalar(0.32).multiply(new THREE.Color(0.8, 0.9, 0.62)); u.uDisc.value = s === this.sky ? e.sun * (1 - over) : 0 }
    // lamps come on around sunset, or when it is dark and rainy
    const lamp = clamp(sm(3.5, -4, deg) + over * sm(14, 4, deg) * 0.8 + (e.fog > 0.004 ? 0.5 * sm(20, 6, deg) : 0), 0, 1), day = 1 - night, exp = 0.52 + night * 0.62 + (1 - sm(-6, 16, deg)) * 0.42 * day + over * 0.3 * day
    U.uNight.value = night; U.uLamp.value = lamp * 0.95; U.uIndoor.value = 0.2 + lamp * 0.5 + (this.view === 'tower' ? 0 : 0.1 * (1 - lamp)); U.uSunL.value.copy(this.sun.color).multiplyScalar(this.sun.intensity * 0.05); U.uOcc.value = e.hour >= 8 && e.hour < 18.5 ? 1 : e.hour >= 18.5 ? 1 - sm(18.5, 23, e.hour) * 0.72 : 0.18 + sm(6.5, 8, e.hour) * 0.82
    const outside = this.view === 'tower' && !this.trip; if (this.trip) U.uIndoor.value = 0.76; U.uInner.value = outside ? 0.5 : 1; if (outside) U.uIndoor.value *= 1.75; U.uWet.value = e.wet; U.uRain.value = e.rain; U.uTime.value = this.t; U.uWind.value = 0.45 + e.rain * 1.4 + e.cover * 0.3; U.uLeaf.value.setRGB(...q.leaf); U.uLeafB.value.setRGB(...q.leafB); U.uGrass.value.setRGB(...q.grass); U.uDensity.value = q.density
    this.r.toneMappingExposure = exp * (0.7 + e.light * 0.3); const m = this.M.m; m.pool.opacity = lamp * (0.34 + e.wet * 0.12); m.beam.opacity = lamp * 0.24; this.world.pools.visible = this.world.beams.visible = lamp > 0.02
    this.rain.visible = e.rain > 0.02; const ru = (this.rain.material as THREE.ShaderMaterial).uniforms; ru.uTime.value = this.t; ru.uAmt.value = e.rain; ru.uCol.value.copy(fc).multiplyScalar(1.5).addScalar(0.04)
    const su = (this.world.spray.material as THREE.ShaderMaterial).uniforms; su.uTime.value = this.t; su.uLum.value = 0.25 + lum(fc) * 1.4 + this.sun.intensity * 0.12 + lamp * 0.3
    if (this.mead) { this.mead.flowers.count = Math.round(this.mead.flowers.userData.max * q.flowers); this.mead.litter.count = Math.round(this.mead.litter.userData.max * q.litter); this.mead.litter.visible = q.litter > 0.02 }
    if (this.bloom) this.bloom.strength = 0.06 + lamp * 0.2
    this.inside.intensity = this.room ? lamp * 22 * (this.room.o.status === 'Occupied' ? 1 : 0.35) : 0; if (this.trip && this.me && this.mePos(this.sv2).y > 0.4) { this.inside.intensity = 0.8 + lamp * 3; this.inside.position.set(this.sv2.x + 0.5, this.sv2.y + 2.75, this.sv2.z + 0.4) } else if (this.room) this.inside.position.set(this.room.x, floorY(this.fi) + 2.9, this.room.z)

    // image-based lighting + reflections follow the sky; refreshed only when something visibly changed
    const key = [se * 9, e.cover * 2, e.fog * 120, e.light], ch = Math.max(...key.map((v, i) => Math.abs(v - this.envKey[i]))), gap = this.q === 'low' ? 1.2 : 0.5
    if ((ch > 0.09 && this.t - this.envAt > gap) || this.envAt < 0 || (ch > 0.004 && this.t - this.envAt > 6)) { this.envAt = this.t; this.envKey = key; this.bakeEnv() }
    if (Math.abs(sp.el - this.envSunEl) > 0.002) { this.envSunEl = sp.el; this.r.shadowMap.needsUpdate = true }
    if (this.t - this.infoAt > 0.5) { this.infoAt = this.t; const st = sunTimes(T.y, T.m, T.d); this.on.env({ y: T.y, m: T.m, d: T.d, hour: T.hour, season: T.season, weather: T.weather, cover: T.cover, elevation: deg, azimuth: (sp.az * 180) / Math.PI, rise: st.rise, set: st.set, phase: deg < -6 ? 'Night' : deg < 0 ? (sp.az < Math.PI ? 'Dawn' : 'Dusk') : deg < 6 ? (sp.az < Math.PI ? 'Sunrise' : 'Sunset') : deg < 16 ? (sp.az < Math.PI ? 'Morning' : 'Golden hour') : 'Day', fps: Math.round(this.fps) }) }
  }
  private bakeEnv() {
    const old = this.envRT; this.envRT = this.pm.fromScene(this.skyScene, 0, 0.1, 10); this.scene.environment = this.envRT.texture; old?.dispose(); const c = Q[this.q], g = this.M.m.glass
    if (!c.probe || this.view !== 'tower') { g.envMap = null; return }
    if (!this.cube) this.cube = new THREE.CubeCamera(2, 2600, new THREE.WebGLCubeRenderTarget(c.probe, { type: THREE.HalfFloatType }))
    const hide = [this.tower?.root, this.crowd.group, this.rain, this.hl, this.mead?.group, this.world.spray].filter((x): x is THREE.Mesh => !!x), vis = hide.map((x) => x.visible); hide.forEach((x) => { x.visible = false }); this.cube.position.set(-8, 20, 24); const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; this.cube.update(this.r, this.scene); this.r.toneMapping = tm; hide.forEach((x, i) => { x.visible = vis[i] })
    const p = this.probeRT; this.probeRT = this.pm.fromCubemap(this.cube.renderTarget.texture); g.envMap = this.probeRT.texture; g.envMapIntensity = 1.5; p?.dispose()
  }
  private makeRain() {
    const n = 7000, p = new Float32Array(n * 6), s = new Float32Array(n * 2); for (let i = 0; i < n; i++) { const a = Math.random(), b = Math.random(), c = Math.random(); p.set([a, b, c, a, b, c], i * 6); s.set([0, 1], i * 2) }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(s, 1))
    this.rain = new THREE.LineSegments(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uCol: { value: new THREE.Color() }, uBox: { value: 60 } }, vertexShader: `attribute float aEnd; uniform float uTime,uBox,uAmt; varying float vA; void main(){ vec3 q=position*vec3(uBox,44.,uBox); q.y-=uTime*(20.+6.*fract(position.x*71.)); q.xz+=q.y*vec2(.06,.03); q=mod(q-cameraPosition,vec3(uBox,44.,uBox))-vec3(uBox*.5,22.,uBox*.5)+cameraPosition; q.y+=aEnd*(.55+.5*uAmt); q.xz+=aEnd*vec2(.04,.02); vec4 v=viewMatrix*vec4(q,1.); vA=step(fract(position.z*913.),.25+uAmt*.75)*smoothstep(1.,5.,-v.z)*(1.-smoothstep(18.,34.,-v.z)); gl_Position=projectionMatrix*v; }`, fragmentShader: `uniform vec3 uCol; varying float vA; void main(){ gl_FragColor=vec4(uCol,vA*.34);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); this.rain.frustumCulled = false; this.rain.renderOrder = 8; this.scene.add(this.rain)
  }

  /* ───────── quality / size ───────── */
  setQuality(q: Quality) { if (q === this.q) return; this.q = q; this.scale = 1; this.eco = 0; if (!this.world) return; this.applyQuality(); this.resize(); this.envAt = -9 }
  private applyQuality() {
    const c = Q[this.q]; this.sun.shadow.mapSize.set(c.shadow, c.shadow); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.r.shadowMap.needsUpdate = true; this.camera.far = c.far
    this.flora.near = c.near; this.flora.mid = c.mid; this.flora.update(this.camera.position, true); this.cube?.renderTarget.dispose(); this.cube = null
    if (this.mead) { this.scene.remove(this.mead.group); this.mead.dispose() } this.mead = meadow(this.world.lawns, c.grass, this.world.beds, this.world.plants.filter((p) => p.s === 'oak' && Math.abs(p.x) < 100 && Math.abs(p.z) < 100)); this.scene.add(this.mead.group)
    this.composer?.dispose(); this.ao?.dispose(); this.bloom?.dispose(); this.composer = null; this.ao = null; this.bloom = null; if (!c.bloom && !c.ao) return
    const s = this.r.getDrawingBufferSize(new THREE.Vector2()), rt = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: c.msaa }); this.composer = new EffectComposer(this.r, rt); this.composer.addPass(new RenderPass(this.scene, this.camera))
    if (c.ao) { this.ao = new GTAOPass(this.scene, this.camera, s.x, s.y); this.ao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12, distanceFallOff: 1, screenSpaceRadius: false }); this.ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1, rings: 2, samples: 12 })
      // leaves, grass and glass are see-through: they must not count as solid surfaces for contact shadows
      const ao = this.ao as unknown as { overrideVisibility(): void; _visibilityCache?: Map<THREE.Object3D, boolean> }, base = ao.overrideVisibility.bind(ao); ao.overrideVisibility = () => { base(); this.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m && !Array.isArray(m) && (m.alphaTest > 0 || m.transparent || o.userData.noAO)) o.visible = false }) }; this.composer.addPass(this.ao) }
    this.bloom = new UnrealBloomPass(new THREE.Vector2(s.x / 2, s.y / 2), 0.1, 0.5, 1.1); this.composer.addPass(this.bloom); this.composer.addPass(new OutputPass())
  }
  resize = () => { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; const d = Math.min(window.devicePixelRatio || 1, Q[this.q].dpr) * this.scale; this.r.setPixelRatio(d); this.r.setSize(w, h, false); if (this.composer) { this.composer.setPixelRatio(d); this.composer.setSize(w, h) } this.camera.aspect = w / h; this.camera.updateProjectionMatrix() }
  setShown(v: boolean) { this.shown = v }

  /* ───────── frame ───────── */
  private loop = () => { if (this.dead) return; this.raf = requestAnimationFrame(this.loop); const now = performance.now(), dt = (now - this.last) / 1000; if (!this.shown || document.hidden) { this.last = now; return } if (this.q === 'low' && dt < 1 / 32) return; this.last = now; this.tick(Math.min(dt, this.trip || this.walk ? 0.5 : 0.1)); if (dt < 0.5) this.adapt(dt) }
  /** weak graphics card: first redraw shadows less often and use lighter tree models, then trim the resolution a little (never below 75 %) */
  private adapt(dt: number) {
    this.fps += (1 / Math.max(dt, 1e-3) - this.fps) * 0.05; const lo = this.q === 'low' ? 20 : 27; if (this.fps >= lo || this.t < 5 || this.trip) { this.slow = Math.max(0, this.slow - 1); return } if (++this.slow <= 50) return; this.slow = 0
    if (this.eco < 1) { this.eco = 1; this.flora.near = 0; this.flora.mid = Math.min(this.flora.mid, 55); this.flora.update(this.camera.position, true); this.crowd.detail(false) } else if (this.eco < 2 && this.composer) { this.eco = 2; this.composer.renderTarget1.samples = this.composer.renderTarget2.samples = 2; this.composer.renderTarget1.dispose(); this.composer.renderTarget2.dispose() } else if (this.scale > 0.76) { this.scale = Math.max(0.75, this.scale - 0.125); this.resize() }
  }
  tick(dt: number) {
    if (this.trip) dt *= this.rate; this.t += dt; this.frame++; const t = this.t, c = this.cur, g = this.goal, T = this.tower
    if (this.trip) this.stepTrip(dt); else if (this.tour) this.stepTour(dt); else { this.lens(this.camera.fov + (42 - this.camera.fov) * (1 - Math.exp(-dt * 2))); const k = 1 - Math.exp(-dt * (this.drag ? 14 : t < this.craneAt ? 0 : 0.35 + 3.05 * sm(0, 3.2, t - this.craneAt))); for (const q of ['x', 'y', 'z', 'yaw', 'pitch', 'dist'] as const) c[q] += (g[q] - c[q]) * k; if (this.roofed && t >= this.craneAt) { this.roofed = false; this.applyView() } if (t < this.craneAt && this.me && this.view === 'office') { const h = Math.cos(c.pitch), p = { x: c.x + Math.sin(c.yaw) * h * c.dist, y: c.y + Math.sin(c.pitch) * c.dist, z: c.z + Math.cos(c.yaw) * h * c.dist }, m = this.mePos(this.sv2), n = eye([p.x, p.y, p.z], [m.x, m.y + 1.4, m.z]); n.yaw = near(n.yaw, c.yaw); const q = 1 - Math.exp(-dt * 9); c.yaw += (n.yaw - c.yaw) * q; c.pitch += (n.pitch - c.pitch) * q; c.dist = n.dist; const e = Math.cos(c.pitch); c.x = p.x - Math.sin(c.yaw) * e * c.dist; c.y = p.y - Math.sin(c.pitch) * c.dist; c.z = p.z - Math.cos(c.yaw) * e * c.dist } }
    if (this.walk && this.me && this.walk.wait > 0) { this.walk.wait -= dt; if (this.walk.wait <= 0) { this.me.pose = 'walk'; this.crowd.refresh() } } else if (this.walk && this.me) { const w = this.walk; w.d = Math.min(w.L * 0.998, w.d + dt * w.sp * this.pace(w)); this.me.t = w.d; if (w.d >= w.L * 0.997) this.halt(true) }
    const cp = Math.cos(c.pitch); this.camera.position.set(c.x + Math.sin(c.yaw) * cp * c.dist, Math.max(1.6, c.y + Math.sin(c.pitch) * c.dist), c.z + Math.cos(c.yaw) * cp * c.dist); this.camera.lookAt(c.x, c.y, c.z); const nr = this.trip && c.dist < 14 ? 0.12 : clamp(c.dist * 0.02, 0.35, 2.5); if (Math.abs(nr - this.camera.near) > 0.05) { this.camera.near = nr; this.camera.updateProjectionMatrix() }
    this.stepEnv(dt); this.flora.update(this.camera.position); this.world.traffic(t); this.world.water.material.normalMap!.offset.set(t * 0.03, t * 0.021)
    if (T) { for (const l of T.lifts) { if (l === T.lifts[0] && (this.trip || this.view !== 'tower')) continue; const n = Math.max(1, T.N), cyc = (t * 0.03 + l.ph) % 1, u = cyc < 0.5 ? cyc * 2 : 2 - cyc * 2, st = Math.min(n - 1e-6, u * n), f = Math.floor(st), e = sm(0.25, 0.75, st - f); l.set(l.level(f) + (l.level(f + 1) - l.level(f)) * e, sm(0.02, 0.08, st - f) * (1 - sm(0.16, 0.22, st - f))); l.say(e > 0 && e < 1 ? (cyc < 0.5 ? 1 : -1) : 0) }
      { const p = this.me && this.view === 'tower' ? this.mePos(this.sv2) : null, to = p && Math.hypot(p.x + 0.5, p.z - 15.4) < 3.3 ? 1 : 0; this.doorK += (to - this.doorK) * (1 - Math.exp(-dt * 3.2)); T.entry(this.doorK) } (T.beacon.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.5 + U.uLamp.value * 4; const fine = c.dist < 230; if (this.frame % 30 === 0) T.root.traverse((o) => { if (o.userData.fine) o.visible = fine }) }
    this.crowd.detail(this.view === 'office' || c.dist < 60); if (this.view === 'office' && this.frame % 2 === 0) this.crowd.animateStill(t); this.stepCast(dt); this.crowd.update(t)
    // one shadow map that follows the camera target, snapped to whole texels so edges do not crawl
    const film = !!this.trip, R = film ? clamp(c.dist * 2.4, 20, 150) : this.view === 'office' ? 26 : this.view === 'floor' ? 48 : clamp(c.dist * 0.95, 60, 175), S = this.sun.shadow.camera, w = (2 * R) / this.sun.shadow.mapSize.x, tx = Math.round((this.view === 'tower' && !film ? c.x * 0.7 : c.x) / (w * 8)) * w * 8, tz = Math.round((this.view === 'tower' && !film ? c.z * 0.7 : c.z) / (w * 8)) * w * 8
    if (Math.abs(S.right - R) > R * 0.06) { S.left = S.bottom = -R; S.right = S.top = R; S.near = 1; S.far = 620; S.updateProjectionMatrix(); this.sun.shadow.normalBias = 0.02 + R * 0.0006 * (2048 / this.sun.shadow.mapSize.x); this.r.shadowMap.needsUpdate = true }
    this.sun.target.position.set(tx, this.view === 'tower' && !film ? 8 : c.y, tz); this.sun.position.copy(this.sun.target.position).addScaledVector(this.sv, 330); if (this.frame % (Q[this.q].every * (this.eco ? 5 : 1)) === 0) this.r.shadowMap.needsUpdate = true
    if (this.alarm >= 0) this.stepAlarm()
    if (this.composer) this.composer.render(dt); else this.r.render(this.scene, this.camera)
    if (this.frame % 2 === 0) this.labels()
  }
  private doorK = 0; private wasLabels = false
  /** floors that should carry a marker beside the building */
  setMarks(floors: number[]) { this.marks = floors }
  private labels() {
    const T = this.tower, F = T?.floors[this.fi], w = this.host.clientWidth, h = this.host.clientHeight, v = new THREE.Vector3(), l: Label[] = []
    const put = (id: string, x: number, y: number, z: number, text = '', color = '') => { v.set(x, y, z).project(this.camera); l.push({ id, x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, text, color, show: v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 }) }
    if (T && this.view === 'tower' && !this.trip && !this.tour) {
      // hang the markers on whichever edge of the tower is furthest right on screen
      const e = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => { v.set((a * W) / 2, 24, (b * D) / 2).project(this.camera); return [v.z < 1 ? v.x : -9, a, b] }).sort((a, b) => b[0] - a[0])[0]
      for (const i of this.marks) if (i < T.N && i !== this.alarm) put(`f:${i}`, (e[1] * W) / 2, floorY(i) + 1.6, (e[2] * D) / 2)
      if (this.alarm >= 0) { put(`em:${this.alarm}`, (e[1] * W) / 2, floorY(this.alarm) + 1.6, (e[2] * D) / 2); put('as', ASM[0], 3.2, ASM[1]) }
    }
    if (F && this.view === 'floor' && !this.trip) {
      for (const r of F.rooms) put(r.o.id, r.x, floorY(this.fi) + 3.2, r.z, r.o.number, statusColor(r.o))
      if (this.alarm >= 0) { put('stairs', -W / 2 + 3.2, floorY(this.fi) + 2.6, 6); put('lift', -W / 2 + 2.2, floorY(this.fi) + 1.6, -6) }
      if (this.me) { const m = this.mePos(new THREE.Vector3()); put('_guide', m.x, m.y + 2.5, m.z, this.who, '#2563eb') }
    }
    if (!l.length) { if (this.wasLabels) { this.wasLabels = false; this.on.labels(l) } return } this.wasLabels = true; this.on.labels(l)
  }

  /* ───────── emergency view: red floor, moving arrows to the stairs, people leaving, route to the assembly point ───────── */
  setAlarm(i: number | null) { this.alarm = i ?? -1; this.drawAlarm() }
  private drawAlarm() {
    disposeTree(this.emG); this.emG.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; m?.dispose() }); this.emG.clear(); this.chev = []; this.emBox = null; const T = this.tower, F = T?.floors[this.alarm]; if (this.crowd.people.some((p) => p.seed >= 5000 && p.seed < 5100)) this.people(); if (!T || !F) return
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), sx = -W / 2 + 2.2, hall = -W / 2 + CORE - 1.4
    if (this.view === 'tower') { this.emBox = new THREE.Mesh(new THREE.BoxGeometry(W + 0.9, FH - 0.1, D + 0.9), new THREE.MeshBasicMaterial({ color: 0xff2a1a, transparent: true, opacity: 0.4, depthWrite: false })); this.emBox.position.y = floorY(this.alarm) + FH / 2 - 0.4; this.emBox.renderOrder = 7; this.emG.add(this.emBox) }
    // arrow heads: flat chevrons just above the floor
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.35, 0, 0, 0.35, 0, 0, 0, -0.5, 0, -0.35, 0, 0, 0, -0.5, 0, -0.7, 0.5, 0, -0.35, 0, 0, 0, 0, 0, 0.35, 0.5, 0, -0.35, 0.5, 0, -0.7, 0, 0, 0], 3))
    const line = (pts: THREE.Vector3[], size: number, gap: number) => { let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]); const n = Math.max(1, Math.floor(L / gap)), m = new THREE.InstancedMesh(g.clone().scale(size, 1, size), new THREE.MeshBasicMaterial({ color: 0x19c463, side: THREE.DoubleSide, toneMapped: false }), n); m.frustumCulled = false; m.renderOrder = 3; this.emG.add(m); this.chev.push({ m, pts, n }) }
    const show = this.view === 'tower' ? this.alarm : this.fi, y = floorY(show) + 0.07, out: Person[] = []
    if (this.view !== 'tower') T.floors[show].rooms.forEach((r, k) => { const s = Math.sign(r.z), z = s * 0.75, p = [V(doorX(r), y, s * (CORR + 1.6)), V(doorX(r), y, z), V(hall, y, z), V(hall, y, 1.6), V(sx + 2.6, y, 2.4)]; line(p, 0.85, 1.7); if (r.o.status === 'Occupied') for (let q = 0; q < 2; q++) { const o = p.map((a) => a.clone().setY(y - 0.04)); out.push({ x: 0, y, z: 0, ry: 0, pose: 'walk', seed: 5000 + k * 4 + q, lit: 0.02, floor: show, path: o, speed: 1.9, stride: 0.95, loop: true, t: q * 5 }) } })
    const w = [V(-0.8, 0.62, 13), V(-0.8, 0.62, 18.6), V(-0.8, 0.12, 20), V(-0.8, 0.12, 25), V(ASM[0], 0.12, ASM[1])]; line(w, 1.5, 2.6); for (let q = 0; q < 7; q++) out.push({ x: 0, y: 0, z: 0, ry: 0, pose: 'walk', seed: 5060 + q, lit: 0, path: w.map((a) => a.clone().setY(a.y - 0.07)), speed: 1.8, stride: 0.95, loop: true, t: q * 6 }); g.dispose()
    const pad = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.75, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x19c463, toneMapped: false })); pad.position.set(ASM[0], 0.13, ASM[1]); this.emG.add(pad)
    this.crowd.set([...T.people.filter((p) => this.view === 'tower' || p.floor !== show || p.pose !== 'walk'), ...this.world.people, ...(this.me ? [this.me] : []), ...out])
  }
  private stepAlarm() {
    const P = new THREE.Vector3(), Dv = new THREE.Vector3(), M = new THREE.Matrix4(), t = this.t; if (this.emBox) (this.emBox.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.2 * Math.sin(t * 4)
    for (const c of this.chev) { let L = 0; for (let i = 1; i < c.pts.length; i++) L += c.pts[i].distanceTo(c.pts[i - 1]); const gap = L / c.n; for (let i = 0; i < c.n; i++) { at(c.pts, (i * gap + t * 2.2) % L, P, Dv); M.makeRotationY(Math.atan2(Dv.x, Dv.z)); M.setPosition(P); c.m.setMatrixAt(i, M) } c.m.instanceMatrix.needsUpdate = true }
  }
  stats() { this.r.info.autoReset = false; this.r.info.reset(); this.envAt = this.t; this.tick(0.001); this.r.info.autoReset = true; return { ...this.r.info.render, geometries: this.r.info.memory.geometries, textures: this.r.info.memory.textures } }
  /** for tests: jump straight to the final state */
  settle(n = 1) { this.snap = true; if (!this.tour) this.cur = { ...this.goal }; this.r.info.autoReset = false; this.r.info.reset(); this.envAt = -9; for (let i = 0; i < n; i++) this.tick(0.03); this.r.info.autoReset = true }
  freeze() { cancelAnimationFrame(this.raf); this.dead = true }
  dispose() {
    this.dead = true; this.cast.dispose(); this.plants.children.forEach((x) => (x as THREE.InstancedMesh).dispose()); this.glowMat.dispose(); cancelAnimationFrame(this.raf); const c = this.r.domElement; c.removeEventListener('pointerdown', this.down); c.removeEventListener('pointermove', this.move); window.removeEventListener('pointerup', this.up); c.removeEventListener('pointerleave', this.leave); c.removeEventListener('wheel', this.wheel); c.removeEventListener('contextmenu', this.ctx); c.removeEventListener('webglcontextlost', this.lost)
    this.tower?.dispose(); this.world?.dispose(); this.flora.dispose(); this.mead?.dispose(); this.crowd.dispose(); this.M.dispose(); this.grassTex?.dispose(); disposeTree(this.scene); disposeTree(this.skyScene); this.atm.tex.dispose(); this.composer?.dispose(); this.ao?.dispose(); this.bloom?.dispose(); this.envRT?.dispose(); this.probeRT?.dispose(); this.cube?.renderTarget.dispose(); this.pm.dispose(); this.r.dispose(); c.remove(); this.fade.remove()
  }
}
export { SEASONS, WEATHERS }
