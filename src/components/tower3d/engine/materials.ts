import * as THREE from 'three'
import { photoSets } from './real'
import { canvas, makeTextures, patch, rnd, sign, tex } from './shared'

const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o })
const rep = (t: THREE.Texture, m: number, my = m) => { const c = t.clone(); c.repeat.set(1 / m, 1 / my); c.needsUpdate = true; return c }

/** Windows of far buildings: colour + night emission drawn together so lights always sit inside a window */
function facade(kind: number, seed: number) {
  const n = 512, r = rnd(seed), cols = 8, rows = 8, cw = n / cols, ch = n / rows
  const wall = ['#b9b4aa', '#8d98a3', '#cdc2b0', '#a79f98'][kind], glass = ['#3d5263', '#4f7391', '#4a5c68', '#46606f'][kind]
  const lit: [number, number][] = []; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (r() < 0.27) lit.push([x, y])
  const rect = (x: number, y: number): [number, number, number, number] => kind === 1 ? [x * cw + 2, y * ch + 5, cw - 4, ch - 12] : kind === 2 ? [x * cw, y * ch + 14, cw, ch - 30] : [x * cw + 10, y * ch + 12, cw - 20, ch - 26]
  const map = tex(canvas(n, n, (g) => { g.fillStyle = wall; g.fillRect(0, 0, n, n); for (let i = 0; i < 2500; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},.035)`; g.fillRect(r() * n, r() * n, 4 + r() * 20, 2 + r() * 8) }
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const [a, b, w, h] = rect(x, y), gr = g.createLinearGradient(0, b, 0, b + h); gr.addColorStop(0, glass); gr.addColorStop(1, '#22303a'); g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(a - 2, b - 3, w + 4, h + 4); g.fillStyle = gr; g.fillRect(a, b, w, h)
      if (r() < 0.4) { g.fillStyle = 'rgba(225,220,205,.4)'; g.fillRect(a, b, w, h * r() * 0.7) } g.fillStyle = 'rgba(230,235,240,.5)'; g.fillRect(a + w / 2 - 1, b, 2, h); if (kind === 0 || kind === 3) { g.fillStyle = 'rgba(255,255,255,.3)'; g.fillRect(a - 4, b + h + 2, w + 8, 4) } } }))
  const em = tex(canvas(n, n, (g) => { g.fillStyle = '#000'; g.fillRect(0, 0, n, n); for (const [x, y] of lit) { const [a, b, w, h] = rect(x, y); g.fillStyle = ['#ffd9a0', '#ffe9c8', '#dfe9ff', '#ffc77d'][(r() * 4) | 0]; g.globalAlpha = 0.35 + r() * 0.65; g.fillRect(a, b, w, h) } }))
  const rough = tex(canvas(n, n, (g) => { g.fillStyle = 'rgb(0,225,0)'; g.fillRect(0, 0, n, n); g.fillStyle = 'rgb(0,28,70)'; for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) g.fillRect(...rect(x, y)) }), { srgb: false })
  const s = 1 / 28; for (const t of [map, em, rough]) t.repeat.set(s, s)
  return patch(std({ map, emissiveMap: em, emissive: 0xffffff, emissiveIntensity: 0.55, roughnessMap: rough, metalnessMap: rough, roughness: 1, metalness: 1 }), { lamp: 1 })
}

export function makeMaterials() {
  const t = makeTextures(), p = photoSets()
  const m = {
    // ground
    asphalt: patch(std({ map: rep(t.asphalt, 5), normalMap: rep(t.nAsphalt, 5), roughness: 0.93 }), { wet: 1, macro: 'hard' }),
    paving: patch(std({ map: rep(t.paving, 3.2), normalMap: rep(t.nPaving, 3.2), roughness: 0.82 }), { wet: 0.8, macro: 'hard' }),
    kerb: patch(std({ map: rep(t.concrete, 2.5), roughness: 0.88 }), { wet: 0.7 }),
    paint: patch(std({ color: 0xe9e7df, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { wet: 0.6 }),
    // buildings
    concrete: patch(std({ map: rep(t.concrete, 4), normalMap: rep(t.nConcrete, 4), roughness: 0.86 }), { wet: 0.5 }),
    plaster: patch(std({ map: rep(t.concrete, 6), normalMap: rep(t.nConcrete, 2), normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.9 }), { wet: 0.45 }),
    metal: std({ color: 0xffffff, roughness: 0.34, metalness: 0.9 }),
    painted: std({ roughness: 0.5, metalness: 0.15 }),
    dark: std({ color: 0x2a3036, roughness: 0.45, metalness: 0.5 }),
    spandrel: std({ color: 0x24394a, roughness: 0.12, metalness: 0.75 }),
    glass: patch(new THREE.MeshStandardMaterial({ color: 0x1d5f8a, roughness: 0.025, metalness: 0.7, transparent: true, opacity: 0.46, depthWrite: false }), { glass: true }),
    clear: patch(new THREE.MeshStandardMaterial({ color: 0xbfd4dc, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.06, depthWrite: false, side: THREE.DoubleSide }), { glass: true }),
    window: patch(std({ color: 0x31434f, roughness: 0.08, metalness: 0.6, emissive: 0xffc98a, emissiveIntensity: 0.55 }), { lamp: 1 }),
    windowOff: std({ color: 0x31434f, roughness: 0.08, metalness: 0.6 }),
    // interior
    indoor: patch(std({ roughness: 0.75 }), { indoor: true }),
    carpet: patch(std(p.carpet), { indoor: true }), wood: patch(std(p.wood), { indoor: true }), walnut: patch(std(p.walnut), { indoor: true, shade: 0.5 }),
    marble: patch(std(p.marble), { indoor: true, shade: 0.42 }), granite: patch(std(p.granite), { indoor: true, shade: 0.4 }), leather: patch(std(p.leather), { indoor: true, shade: 0.5 }), wall: patch(std({ roughness: 0.85 }), { indoor: true, shade: 0.4 }),
    steel: patch(std({ roughness: 0.3, metalness: 0.85 }), { indoor: true, shade: 0.55 }),
    panel: patch(std({ color: 0xffffff, emissive: 0x000000, roughness: 1 }), { indoor: true }),
    // lights
    lampHead: patch(std({ color: 0xdedad0, emissive: 0xffd9a8, emissiveIntensity: 9 }), { lamp: 1 }),
    glow: patch(std({ color: 0xffffff, emissive: 0xffe2b8, emissiveIntensity: 2.4 }), { lamp: 1 }),
    pool: new THREE.MeshBasicMaterial({ map: tex(canvas(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,205,140,1)'); r.addColorStop(0.2, 'rgba(255,198,130,.62)'); r.addColorStop(0.45, 'rgba(255,190,120,.24)'); r.addColorStop(0.72, 'rgba(255,185,115,.06)'); r.addColorStop(1, 'rgba(255,180,110,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128) }), { rep: false }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    beam: new THREE.MeshBasicMaterial({ map: tex(canvas(64, 128, (g) => { const d = g.createLinearGradient(0, 128, 0, 0); d.addColorStop(0, 'rgba(235,240,255,.75)'); d.addColorStop(0.5, 'rgba(235,240,255,.2)'); d.addColorStop(1, 'rgba(235,240,255,0)'); g.fillStyle = d; g.filter = 'blur(5px)'; g.beginPath(); g.moveTo(22, 124); g.lineTo(42, 124); g.lineTo(54, 0); g.lineTo(10, 0); g.fill() }), { rep: false }), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1c5363, roughness: 0.05, metalness: 0.1, normalMap: rep(t.nWater, 3), normalScale: new THREE.Vector2(0.35, 0.35) }),
    f0: facade(0, 5), f1: facade(1, 8), f2: facade(2, 13), f3: facade(3, 21),
    // vehicles
    car: new THREE.MeshPhysicalMaterial({ roughness: 0.38, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.06 }),
    carGlass: new THREE.MeshStandardMaterial({ color: 0x10161b, roughness: 0.06, metalness: 0.7 }),
    rubber: std({ color: 0xffffff, roughness: 0.7, metalness: 0.2 }),
    head: patch(std({ color: 0xf4f6f8, emissive: 0xeaf0ff, emissiveIntensity: 10, roughness: 0.2 }), { lamp: 1 }),
    tail: patch(std({ color: 0x8d1016, emissive: 0xff1a10, emissiveIntensity: 5, roughness: 0.3 }), { lamp: 1 }),
  }
  const boards: THREE.Material[] = []
  /** illuminated text board */
  const board = (text: string, o: Parameters<typeof sign>[1], glow = 0.9) => { const map = sign(text, o), b = patch(new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: glow, roughness: 0.45 }), { lamp: 1 }); boards.push(b); return b }
  return { t, m, board, dispose() { const kill = (x: THREE.Material) => { for (const v of Object.values(x)) if (v instanceof THREE.Texture) v.dispose(); x.dispose() }; Object.values(m).forEach(kill); boards.forEach(kill); Object.values(t).forEach((x) => x.dispose()) } }
}
export type Mats = ReturnType<typeof makeMaterials>
