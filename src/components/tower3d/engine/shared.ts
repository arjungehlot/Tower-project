import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { NOISE } from './sky'

/** Uniforms shared by every patched material */
export const U = {
  uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uNight: { value: 0 }, uIndoor: { value: 0.3 }, uOcc: { value: 1 }, uInner: { value: 1 }, uLamp: { value: 0 }, uSunL: { value: new THREE.Color(0, 0, 0) },
  uLeaf: { value: new THREE.Color(1, 1, 1) }, uLeafB: { value: new THREE.Color(1, 1, 1) }, uDensity: { value: 1 }, uGrass: { value: new THREE.Color(1, 1, 1) }, uWind: { value: 0.4 },
}
export const rnd = (seed: number) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }

interface Patch { wet?: number; macro?: 'grass' | 'hard'; indoor?: boolean; shade?: number; lamp?: number; wind?: 'leaf' | 'leafB' | 'grass'; glass?: boolean }
/** Extends a standard PBR material: rain-wet surfaces with puddles, large-scale colour variation, indoor lighting, wind + season tint, view-dependent glass. */
export function patch<T extends THREE.MeshStandardMaterial>(mat: T, p: Patch): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U)
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; uniform float uTime,uWind; ${p.indoor ? 'attribute float aLit; varying float vLit; uniform float uOcc;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        ${p.indoor ? 'vLit=aLit>0.?1.-smoothstep(uOcc-.01,uOcc+.01,aLit):0.;' : ''}
        ${p.wind ? `#ifdef USE_INSTANCING
          vec3 ip=instanceMatrix[3].xyz; float wh=${p.wind === 'grass' ? 'position.y' : 'max(position.y-.15,0.)'}; float ws=sin(uTime*1.3+ip.x*.13+ip.z*.17)+.5*sin(uTime*3.1+position.x*9.+ip.z);
          transformed.xz+=ws*uWind*wh*wh*${p.wind === 'grass' ? '.10' : '.012'}*vec2(1.,.6);
        #endif` : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          wq=instanceMatrix*wq;
        #endif
        vWP=(modelMatrix*wq).xyz;`)
    let f = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWP; uniform float uTime,uWet,uRain,uNight,uIndoor,uInner,uLamp,uDensity; uniform vec3 uLeaf,uLeafB,uGrass,uSunL; ${p.indoor ? 'varying float vLit;' : ''} float gPud=0.; ${NOISE}`)
    if (p.macro === 'grass') f = f.replace('#include <map_fragment>', `
        #ifdef USE_MAP
          vec4 g1=texture2D(map,vMapUv), g2=texture2D(map,vMapUv*.137+.31); float mv=fbm(vWP.xz*.035);
          diffuseColor.rgb*=mix(g1.rgb,g2.rgb,.35)*(1.55+mv*1.5)*mix(vec3(1.),uGrass*vec3(.88,1.06,.86),1.)*mix(vec3(1.),vec3(1.22,1.04,.72),smoothstep(.52,.75,fbm(vWP.xz*.011+4.)));
        #endif`)
    if (p.macro === 'hard') f = f.replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb*=.82+.36*fbm(vWP.xz*.09)+.06*(vn(vWP.xz*.8)-.5);`)
    if (p.wind === 'leaf' || p.wind === 'leafB') f = f.replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb*=${p.wind === 'leafB' ? 'uLeafB' : 'uLeaf'}*(.8+.45*vn(vWP.xz*.5+vWP.y));
        ${p.wind === 'leafB' ? 'if(h21(floor(vWP.xz*5.)+floor(vWP.y*5.)*3.7)>uDensity) discard;' : ''}`)
    // leaves: crown-shaped normals on both faces, and sunlight glowing through
    if (p.wind) f = f.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
        normal=normalize(vNormal);`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*uSunL*vec3(.9,1.,.45);`)
    if (p.wet) f = f.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        { float up=smoothstep(.6,.95,normalize(cross(dFdx(vWP),dFdy(vWP))).y*sign(dot(cross(dFdx(vWP),dFdy(vWP)),cameraPosition-vWP)));
          gPud=smoothstep(.54,.64,fbm(vWP.xz*.16+3.))*up*uWet*${p.wet.toFixed(2)};
          diffuseColor.rgb*=mix(1.,.52,uWet*${p.wet.toFixed(2)}); roughnessFactor=mix(roughnessFactor,.34,uWet*${p.wet.toFixed(2)}*.85); roughnessFactor=mix(roughnessFactor,.04,gPud); }`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        if(gPud>0.){ vec2 rp=vWP.xz*5.; float rr=0.; vec2 rc=floor(rp); float rt=fract(uTime*1.4+h21(rc)); vec2 rd=fract(rp)-.5; float rl=length(rd); rr=sin((rl-rt*.5)*60.)*smoothstep(.12,.0,abs(rl-rt*.5))*(1.-rt)*uRain;
          vec3 pn=normalize(nonPerturbedNormal+mat3(viewMatrix)*vec3(rd.x,0.,rd.y)*rr*.5); normal=normalize(mix(normal,pn,gPud)); }`)
    if (p.indoor) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        diffuseColor.rgb*=uInner; float hh=vWP.y<5.55?clamp(vWP.y/5.55,0.,1.):clamp(fract((vWP.y-5.6)/4.)*1.1,0.,1.); totalEmissiveRadiance+=diffuseColor.rgb*vLit*uIndoor*mix(.62,1.12,hh)*mix(vec3(1.),vec3(1.06,.95,.80),uLamp);`)
    // rooms deep inside the building get little of the blue sky light and more of the warm lamps
    if (p.shade) f = f.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>
        iblIrradiance*=vec3(1.,.93,.84)*${p.shade.toFixed(2)}; radiance*=vec3(1.,.95,.88)*${Math.min(1, p.shade * 1.5).toFixed(2)};`).replace('totalEmissiveRadiance+=diffuseColor.rgb*vLit*uIndoor', 'totalEmissiveRadiance+=diffuseColor.rgb*vLit*uIndoor*vec3(1.42,1.32,1.17)')
    if (p.lamp) f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance*=uLamp;`)
    // glass: clear when you look straight through it, mirror-like at an angle, and never dims its own highlights
    if (p.glass) f = f.replace('#include <opaque_fragment>', `
        { float sp=dot(reflectedLight.directSpecular+reflectedLight.indirectSpecular,vec3(.333)); float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),4.); diffuseColor.a=clamp(mix(opacity,.92,fr)+sp*.55,0.,1.); }
        #include <opaque_fragment>`)
    s.fragmentShader = f
  }
  mat.customProgramCacheKey = () => JSON.stringify(p)
  return mat
}

/* ── procedural PBR textures ── */
export function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d', { willReadFrequently: true })!, w, h); return c }
export function tex(c: HTMLCanvasElement, o: { srgb?: boolean; rep?: boolean; aniso?: number } = {}) {
  const t = new THREE.CanvasTexture(c); if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace; if (o.rep !== false) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = o.aniso ?? 8; return t
}
/** Tileable value noise, 0–1 */
export function noiseField(n: number, cells: number, oct: number, seed: number) {
  const out = new Float32Array(n * n); let amp = 1, tot = 0
  for (let o = 0; o < oct; o++) { const c = cells << o; if (c > n) break; const r = rnd(seed + o * 101), g = Float32Array.from({ length: c * c }, r), s = c / n
    for (let y = 0; y < n; y++) { const fy = y * s, y0 = fy | 0, ty = fy - y0, sy = ty * ty * (3 - 2 * ty), a = (y0 % c) * c, b = ((y0 + 1) % c) * c
      for (let x = 0; x < n; x++) { const fx = x * s, x0 = fx | 0, tx = fx - x0, sx = tx * tx * (3 - 2 * tx), p = x0 % c, q = (x0 + 1) % c
        out[y * n + x] += amp * ((g[a + p] * (1 - sx) + g[a + q] * sx) * (1 - sy) + (g[b + p] * (1 - sx) + g[b + q] * sx) * sy) } }
    tot += amp; amp *= 0.55 }
  for (let i = 0; i < out.length; i++) out[i] /= tot
  return out
}
export function normalFrom(h: Float32Array, n: number, k: number) {
  return tex(canvas(n, n, (g) => { const d = g.createImageData(n, n)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4, dx = (h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)]) * k, dy = (h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x]) * k, l = 1 / Math.hypot(dx, dy, 1)
      d.data[i] = (-dx * l * 0.5 + 0.5) * 255; d.data[i + 1] = (dy * l * 0.5 + 0.5) * 255; d.data[i + 2] = (l * 0.5 + 0.5) * 255; d.data[i + 3] = 255 }
    g.putImageData(d, 0, 0) }), { srgb: false })
}
const shade = (n: number, f: (i: number, x: number, y: number) => [number, number, number]) => tex(canvas(n, n, (g) => { const d = g.createImageData(n, n); for (let i = 0; i < n * n; i++) { const c = f(i, i % n, (i / n) | 0); d.data[i * 4] = c[0]; d.data[i * 4 + 1] = c[1]; d.data[i * 4 + 2] = c[2]; d.data[i * 4 + 3] = 255 } g.putImageData(d, 0, 0) }))
export function makeTextures() {
  const N = 512, lo = noiseField(N, 4, 5, 3), hi = noiseField(N, 128, 2, 9), mid = noiseField(N, 24, 4, 17)
  const ash = new Float32Array(N * N); for (let i = 0; i < ash.length; i++) ash[i] = hi[i] * 0.8 + mid[i] * 0.2
  const asphalt = shade(N, (i) => { const v = 44 + lo[i] * 26 + (hi[i] - 0.5) * 42 + (hi[i] > 0.74 ? 28 : 0); return [v, v, v * 1.02] })
  const concrete = shade(N, (i) => { const v = 176 + (lo[i] - 0.5) * 46 + (hi[i] - 0.5) * 16 + (mid[i] - 0.5) * 22; return [v, v * 0.985, v * 0.955] })
  // paving: 4 × 4 slabs, running bond
  const ph = new Float32Array(N * N), slab = (x: number, y: number) => { const r = (y / 128) | 0, xx = (x + (r % 2) * 64) % N, gx = Math.min(xx % 128, 128 - (xx % 128)), gy = Math.min(y % 128, 128 - (y % 128)); return { j: Math.min(gx, gy), id: r * 7 + ((xx / 128) | 0) } }
  const paving = shade(N, (i, x, y) => { const s = slab(x, y), t = ((hash('p' + s.id) % 100) / 100 - 0.5) * 22, v = s.j < 2 ? 98 : 168 + t + (lo[i] - 0.5) * 34 + (hi[i] - 0.5) * 20; ph[i] = Math.min(1, s.j / 4) + hi[i] * 0.12; return [v * 1.02, v * 0.985, v * 0.93] })
  const wood = shade(N, (_i, x, y) => { const p = (y / 64) | 0, o = (hash('w' + p) % 512), s = Math.sin((lo[((y % N) * N + ((x + o) % N))] * 22 + y * 0.35)) * 0.5 + 0.5, v = 0.78 + s * 0.16 + hi[i0(x + o, y, N)] * 0.1 + ((hash('q' + p) % 10) / 10 - 0.5) * 0.12, e = y % 64 < 1.5 ? 0.6 : 1; return [196 * v * e, 160 * v * e, 120 * v * e] })
  const carpet = shade(N, (i, x, y) => { const c = ((x >> 7) + (y >> 7)) % 2, v = 200 + (hi[i] - 0.5) * 80 + c * 14; return [v, v, v] })
  return { asphalt, concrete, paving, wood, carpet, nAsphalt: normalFrom(ash, N, 1.5), nConcrete: normalFrom(mid, N, 1.2), nPaving: normalFrom(ph, N, 1.6), nWater: normalFrom(noiseField(256, 6, 4, 5), 256, 5) }
}
const i0 = (x: number, y: number, n: number) => (y % n) * n + (x % n)
export type Textures = ReturnType<typeof makeTextures>

/* ── static geometry batching: everything with the same material becomes one draw call ── */
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1), C = new THREE.Color()
export type Xf = { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number }
export const mtx = (t: Xf, s = 1) => new THREE.Matrix4().compose(P.set(t.x ?? 0, t.y ?? 0, t.z ?? 0), Q.setFromEuler(E.set(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0, 'YXZ')), S1.set(s, s, s))
/** Box whose texture coordinates are in metres; origin at the bottom centre */
export function box(w: number, h: number, d: number) {
  const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); const uv = g.attributes.uv, dim = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]
  for (let f = 0; f < 6; f++) for (let v = 0; v < 4; v++) { const i = f * 4 + v; uv.setXY(i, uv.getX(i) * dim[f][0], uv.getY(i) * dim[f][1]) }
  return g
}
export const plane = (w: number, d: number) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); const uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * d); return g }
export const cyl = (r0: number, r1: number, h: number, n = 12) => { const g = new THREE.CylinderGeometry(r0, r1, h, n); g.translate(0, h / 2, 0); return g }
export class Batch {
  private m = new Map<string, THREE.BufferGeometry[]>()
  constructor(private lit = false) {}
  add(key: string, g: THREE.BufferGeometry, t: Xf = {}, color: THREE.ColorRepresentation = 0xffffff, lit = 0) {
    g = g.index ? g.toNonIndexed() : g.clone(); g.applyMatrix4(mtx(t)); const n = g.attributes.position.count, c = new Float32Array(n * 3); C.set(color)
    const own = g.attributes.color as THREE.BufferAttribute | undefined
    for (let i = 0; i < n; i++) { c[i * 3] = C.r * (own ? own.getX(i) : 1); c[i * 3 + 1] = C.g * (own ? own.getY(i) : 1); c[i * 3 + 2] = C.b * (own ? own.getZ(i) : 1) }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3)); for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k)
    if (this.lit) g.setAttribute('aLit', new THREE.BufferAttribute(new Float32Array(n).fill(lit), 1))
    const l = this.m.get(key); if (l) l.push(g); else this.m.set(key, [g])
  }
  geometry(key: string) { const l = this.m.get(key); if (!l) return null; const g = mergeGeometries(l)!; l.forEach((x) => x.dispose()); this.m.delete(key); return g }
  build(mats: Record<string, THREE.Material>, parent: THREE.Object3D, o: { cast?: string[]; noReceive?: string[] } = {}) {
    for (const k of [...this.m.keys()]) { const mesh = new THREE.Mesh(this.geometry(k)!, mats[k]); mesh.name = k; mesh.castShadow = !o.cast || o.cast.includes(k); mesh.receiveShadow = !o.noReceive?.includes(k); parent.add(mesh) }
  }
}
export function instanced(g: THREE.BufferGeometry, m: THREE.Material, list: { m: THREE.Matrix4; c?: THREE.ColorRepresentation }[], o: { cast?: boolean; receive?: boolean } = {}) {
  const im = new THREE.InstancedMesh(g, m, Math.max(1, list.length)); im.count = list.length; list.forEach((x, i) => { im.setMatrixAt(i, x.m); if (x.c !== undefined) im.setColorAt(i, C.set(x.c)) }); im.castShadow = o.cast ?? true; im.receiveShadow = o.receive ?? true; im.computeBoundingSphere(); return im
}
export function disposeTree(o: THREE.Object3D) { o.traverse((x) => { const m = x as THREE.Mesh; if (m.isMesh || (x as THREE.Points).isPoints || (x as THREE.LineSegments).isLineSegments) { m.geometry.dispose(); if ((m as unknown as THREE.InstancedMesh).isInstancedMesh) (m as unknown as THREE.InstancedMesh).dispose() } }) }
/** Text board texture */
export function sign(text: string, o: { w: number; h: number; bg: string; fg: string; sub?: string; font?: number; weight?: number; accent?: string; badge?: string }) {
  return tex(canvas(o.w, o.h, (g, w, h) => {
    g.fillStyle = o.bg; g.fillRect(0, 0, w, h); if (o.accent) { g.fillStyle = o.accent; g.fillRect(0, h - h * 0.06, w, h * 0.06) }
    let x = w / 2, max = w * 0.88; g.textBaseline = 'middle'; g.textAlign = 'center'
    if (o.badge) { const b = h * 0.56; g.fillStyle = o.accent ?? o.fg; g.beginPath(); g.roundRect(h * 0.2, h * 0.2, b, b, b * 0.22); g.fill(); g.fillStyle = '#fff'; g.font = `700 ${b * 0.46}px Inter, system-ui, sans-serif`; g.fillText(o.badge, h * 0.2 + b / 2, h * 0.2 + b / 2); g.textAlign = 'left'; x = h * 0.2 + b + h * 0.18; max = w - x - h * 0.2 }
    g.fillStyle = o.fg; let f = o.font ?? h * 0.5; const st = (s: number) => { g.font = `${o.weight ?? 600} ${s}px Inter, system-ui, sans-serif` }; st(f); while (g.measureText(text).width > max && f > 8) st(--f)
    g.fillText(text, x, o.sub ? h * 0.4 : h * 0.52); if (o.sub) { g.globalAlpha = 0.72; g.font = `500 ${h * 0.16}px Inter, system-ui, sans-serif`; g.fillText(o.sub, x, h * 0.72) }
  }), { rep: false, aniso: 16 })
}
void M
