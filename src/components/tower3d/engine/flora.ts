import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { mtx, patch, rnd, U } from './shared'

const glb = import.meta.glob<string>('/src/assets/tower3d/*.glb', { query: '?url', import: 'default', eager: true })
const img = import.meta.glob<string>('/src/assets/tower3d/*.webp', { query: '?url', import: 'default', eager: true })
const url = (n: string) => (n.endsWith('.glb') ? glb : img)[`/src/assets/tower3d/${n}`]
export const loadTex = async (n: string, srgb = true) => { const t = await new THREE.TextureLoader().loadAsync(url(n)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t }

export type Species = 'neem' | 'oak' | 'ashoka' | 'bush'
/** deciduous species change colour and thin out with the season; the others stay green all year (as neem and ashoka do in north India) */
const KIND: Record<Species, { leaf: string; dec: boolean }> = { neem: { leaf: 'leaf_ash.webp', dec: false }, oak: { leaf: 'leaf_oak.webp', dec: true }, ashoka: { leaf: 'leaf_ash.webp', dec: false }, bush: { leaf: 'leaf_ash.webp', dec: false } }
export interface Plant { s: Species; x: number; z: number; h: number; y?: number }
interface Set3 { items: { m: THREE.Matrix4; x: number; z: number; r: number; c: THREE.Color }[]; lod: THREE.InstancedMesh[][] }

/** Trees and shrubs: full model near the camera, light model in the middle distance, picture cards far away. */
export class Flora {
  group = new THREE.Group(); private sets: Set3[] = []; private last = new THREE.Vector3(1e9, 0, 0); private own: { dispose(): void }[] = []; near = 60; mid = 170
  async load(plants: Plant[]) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), [bark, barkN] = await Promise.all([loadTex('bark.webp'), loadTex('bark_n.webp', false)])
    const barkMat = patch(new THREE.MeshStandardMaterial({ map: bark, normalMap: barkN, roughness: 0.95, color: 0xb8aca0 }), {}); this.own.push(bark, barkN, barkMat)
    const r = rnd(77), tint = new THREE.Color()
    await Promise.all((Object.keys(KIND) as Species[]).map(async (s) => {
      const list = plants.filter((p) => p.s === s); if (!list.length) return
      const [g0, g1, leaf, imp] = await Promise.all([loader.loadAsync(url(s + '0.glb')), loader.loadAsync(url(s + '1.glb')), loadTex(KIND[s].leaf), loadTex(`imp_${s}.webp`)])
      const w = KIND[s].dec ? 'leafB' as const : 'leaf' as const
      const leafMat = patch(new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.72, color: s === 'bush' ? 0xf0ffcf : 0xffffff }), { wind: w })
      const impMat = patch(new THREE.MeshStandardMaterial({ map: imp, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.85, color: 0xf2f7e2 }), { wind: w }); impMat.map!.wrapS = impMat.map!.wrapT = THREE.ClampToEdgeWrapping; this.own.push(leaf, imp, leafMat, impMat)
      const take = (g: { scene: THREE.Group }) => { const o: [THREE.BufferGeometry, THREE.Material][] = []; g.scene.updateMatrixWorld(true); g.scene.traverse((x) => { const m = x as THREE.Mesh; if (!m.isMesh) return; const q = decode(m); const isBark = (m.name + (m.parent?.name ?? '')).includes('bark'); (m.material as THREE.Material).dispose(); o.push([q, isBark ? barkMat : leafMat]) }); return o }
      const cards = (() => { const g = new THREE.BufferGeometry(), p: number[] = [], n: number[] = [], u: number[] = []; for (const a of [0, Math.PI / 3, (2 * Math.PI) / 3]) { const c = Math.cos(a) / 2, q = Math.sin(a) / 2; for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 0], [1, 1], [-1, 1]]) { p.push(i * c, j, i * q); const v = new THREE.Vector3(i * c * 1.4, 0.25 + j * 0.7, i * q * 1.4).normalize(); n.push(v.x, v.y, v.z); u.push((i + 1) / 2, j) } } g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); return g })()
      const items = list.map((p) => { const v = 0.86 + r() * 0.28; tint.setHSL(0.26, 0.1, 0.78 + r() * 0.2); return { m: mtx({ x: p.x, y: (p.y ?? 0) - (s === 'bush' ? p.h * v * 0.52 : 0.05), z: p.z, ry: r() * 6.28 }, p.h * v), x: p.x, z: p.z, r: r(), c: tint.clone() } })
      const mk = (g: THREE.BufferGeometry, m: THREE.Material, cast: boolean) => { const im = new THREE.InstancedMesh(g, m, list.length); im.setColorAt(0, tint); im.count = 0; im.castShadow = cast; im.receiveShadow = true; im.frustumCulled = false; this.group.add(im); this.own.push(im, g); return im }
      this.sets.push({ items, lod: [take(g0).map(([g, m]) => mk(g, m, true)), take(g1).map(([g, m]) => mk(g, m, true)), [mk(cards, impMat, false)]] })
    }))
    this.last.set(1e9, 0, 0)
  }
  /** choose the level of detail for every plant (only when the camera has moved enough) */
  update(cam: THREE.Vector3, force = false) {
    if (!force && this.last.distanceToSquared(cam) < 36) return; this.last.copy(cam)
    for (const s of this.sets) { const n = [0, 0, 0]
      for (const it of s.items) { const d = Math.hypot(it.x - cam.x, it.z - cam.z, cam.y * 0.8), k = d < this.near ? 0 : d < this.mid ? 1 : 2; for (const im of s.lod[k]) { im.setMatrixAt(n[k], it.m); im.setColorAt(n[k], it.c) } n[k]++ }
      s.lod.forEach((l, k) => l.forEach((im) => { im.count = n[k]; im.visible = n[k] > 0; im.instanceMatrix.needsUpdate = true; im.instanceColor!.needsUpdate = true })) }
  }
  dispose() { this.own.forEach((x) => x.dispose()) }
}
/** compressed (quantised) model data → plain floats in tree space (height = 1) */
function decode(m: THREE.Mesh) {
  const g = new THREE.BufferGeometry(), src = m.geometry
  for (const k of ['position', 'normal', 'uv']) { const a = src.attributes[k]; if (!a) continue; const n = a.itemSize, o = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) o[i * n + c] = a.getComponent(i, c); g.setAttribute(k, new THREE.BufferAttribute(o, n)) }
  // texture coordinates may carry a KHR_texture_transform scale that lived on the material's map
  g.setIndex(src.index); g.applyMatrix4(m.matrixWorld); return g
}

/** Blades of grass on the lawns near the tower, plus seasonal flowers and fallen leaves */
export function meadow(areas: [number, number, number, number][], count: number, beds: [number, number, number, number][], trees: Plant[]) {
  const r = rnd(5), total = areas.reduce((a, q) => a + q[2] * q[3], 0), g = new THREE.BufferGeometry(), p: number[] = [], c: number[] = [], n: number[] = []
  for (let b = 0; b < 7; b++) { const a = r() * 6.28, d = r() * 0.16, x = Math.cos(a) * d, z = Math.sin(a) * d, h = 0.55 + r() * 0.6, w = 0.028, t = r() * 6.28, bx = Math.cos(t) * h * 0.35, bz = Math.sin(t) * h * 0.35, wx = Math.sin(t) * w, wz = -Math.cos(t) * w; p.push(x - wx, 0, z - wz, x + wx, 0, z + wz, x + bx, h, z + bz); for (const q of [0.45, 0.45, 1.1]) c.push(q, q, q); for (let k = 0; k < 3; k++) n.push(bx * 0.3, 1, bz * 0.3) }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3))
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9 }); patch(mat, { wind: 'grass' }); const comp = mat.onBeforeCompile; mat.onBeforeCompile = (s, R) => { comp.call(mat, s, R); s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=uGrass;') }; mat.customProgramCacheKey = () => 'grassblade'
  const grp = new THREE.Group(), blades = new THREE.InstancedMesh(g, mat, Math.max(1, count)); let k = 0; const col = new THREE.Color()
  for (const [x, z, w, d] of areas) { const q = Math.floor((count * w * d) / total); for (let i = 0; i < q && k < count; i++) { blades.setMatrixAt(k, mtx({ x: x + (r() - 0.5) * w, z: z + (r() - 0.5) * d, ry: r() * 6.28 }, 0.16 + r() * 0.14)); blades.setColorAt(k++, col.setHSL(0.235 + r() * 0.045, 0.44, 0.2 + r() * 0.09)) } }
  blades.userData.noAO = true; blades.count = k; blades.receiveShadow = true; grp.add(blades)
  // flowers: marigold / petunia style heads
  const fg = new THREE.SphereGeometry(0.055, 7, 5); fg.scale(1, 0.62, 1); fg.translate(0, 0.3, 0); const fm = new THREE.MeshStandardMaterial({ roughness: 0.85 }), F = beds.reduce((a, b) => a + Math.floor(b[2] * b[3] * 22), 0), flowers = new THREE.InstancedMesh(fg, fm, Math.max(1, F)); k = 0; const pal = ['#f59a0b', '#f7b718', '#e8590c', '#d6336c', '#f8f0e8', '#8e44ad']
  for (const [bi, [x, z, w, d]] of beds.entries()) for (let i = 0; i < Math.floor(w * d * 22); i++) { flowers.setMatrixAt(k, mtx({ x: x + (r() - 0.5) * w, y: r() * 0.08, z: z + (r() - 0.5) * d }, 0.8 + r() * 0.5)); flowers.setColorAt(k++, col.set(pal[(bi + (r() < 0.25 ? 1 : 0)) % 6]).multiplyScalar(0.75 + r() * 0.3)) }
  flowers.userData.max = F; flowers.castShadow = false; grp.add(flowers)
  // leaf litter below deciduous trees
  const lg = new THREE.PlaneGeometry(0.13, 0.09); lg.rotateX(-Math.PI / 2); const lm = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.9 }), src = trees.filter((t) => t.s === 'oak'), L = src.length * 70, litter = new THREE.InstancedMesh(lg, lm, Math.max(1, L)); k = 0
  for (const t of src) for (let i = 0; i < 70; i++) { const a = r() * 6.28, q = Math.sqrt(r()) * t.h * 0.55; litter.setMatrixAt(k, mtx({ x: t.x + Math.cos(a) * q, y: 0.07 + r() * 0.03, z: t.z + Math.sin(a) * q, ry: r() * 6, rx: (r() - 0.5) * 0.5 }, 0.8 + r() * 0.9)); litter.setColorAt(k++, col.set(['#a8641f', '#c78a2b', '#8a4a1a', '#b5761f'][(r() * 4) | 0])) }
  litter.userData.max = L; litter.receiveShadow = true; grp.add(litter)
  return { group: grp, blades, flowers, litter, dispose() { for (const m of [blades, flowers, litter]) { m.dispose(); m.geometry.dispose(); (m.material as THREE.Material).dispose() } } }
}
void U
