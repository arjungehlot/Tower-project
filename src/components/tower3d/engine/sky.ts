import * as THREE from 'three'

/* Single-scattering atmosphere (Rayleigh + Mie + ozone), evaluated on the CPU into a small table.
   The same function gives the sky, the colour of direct sunlight and the haze colour, so they always agree. */
const RE = 6371e3, RA = 6471e3, HR = 8000, HM = 1200, SUN = 20, G = 0.76
const BR = [5.5e-6, 13.0e-6, 22.4e-6], BO = [0.65e-6, 1.88e-6, 0.085e-6]
const exitDist = (h: number, mu: number, r: number) => { const b = h * mu, c = h * h - r * r, q = b * b - c; return q < 0 ? -1 : -b + Math.sqrt(q) }
const hitsGround = (h: number, mu: number) => mu < 0 && h * h * (1 - mu * mu) < RE * RE

function depth(h: number, mu: number, n: number, out: number[]) {
  const L = exitDist(h, mu, RA), ds = L / n; let r = 0, m = 0, o = 0
  for (let i = 0; i < n; i++) { const t = (i + 0.5) * ds, y = Math.sqrt(h * h + t * t + 2 * h * t * mu) - RE; r += Math.exp(-y / HR) * ds; m += Math.exp(-y / HM) * ds; o += Math.max(0, 1 - Math.abs(y - 25000) / 15000) * ds }
  out[0] = r; out[1] = m; out[2] = o
}
const tmp = [0, 0, 0]
/** Sunlight colour after passing through the air for a given sine of elevation */
export function transmittance(sinEl: number, bm: number): [number, number, number] {
  const h = RE + 100; if (hitsGround(h, sinEl)) return [0, 0, 0]
  depth(h, sinEl, 24, tmp); const [r, m, o] = tmp
  return BR.map((b, i) => Math.exp(-(b * r + bm * 1.1 * m + BO[i] * o))) as [number, number, number]
}
/** Sky radiance: view elevation sine `vy`, cosine of view/sun azimuth difference, sun elevation sine */
export function skyRadiance(vy: number, cosAz: number, sy: number, bm: number, out: number[], N = 14, M = 6) {
  const h = RE + 100, vh = Math.sqrt(1 - vy * vy), sh = Math.sqrt(1 - sy * sy), mu = vh * sh * cosAz + vy * sy
  const L = exitDist(h, vy, RA), ds = L / N; let oR = 0, oM = 0, oO = 0
  const r = [0, 0, 0], m = [0, 0, 0]
  for (let i = 0; i < N; i++) {
    const a = i / N, b = (i + 1) / N, t = ((a * a + b * b) / 2) * L, st = (b * b - a * a) * L // denser near the eye
    const x = t * vh, y = h + t * vy, rr = Math.sqrt(x * x + y * y), alt = rr - RE
    const dR = Math.exp(-alt / HR) * st, dM = Math.exp(-alt / HM) * st, dO = Math.max(0, 1 - Math.abs(alt - 25000) / 15000) * st
    oR += dR; oM += dM; oO += dO
    const ms = (x * sh * cosAz + y * sy) / rr
    if (hitsGround(rr, ms)) continue
    depth(rr, ms, M, tmp)
    for (let k = 0; k < 3; k++) { const att = Math.exp(-(BR[k] * (oR + tmp[0]) + bm * 1.1 * (oM + tmp[1]) + BO[k] * (oO + tmp[2]))); r[k] += dR * att; m[k] += dM * att }
  }
  void ds
  const pR = (3 / (16 * Math.PI)) * (1 + mu * mu), g2 = G * G, pM = ((3 / (8 * Math.PI)) * (1 - g2) * (1 + mu * mu)) / ((2 + g2) * Math.pow(1 + g2 - 2 * mu * G, 1.5))
  // 1.6 ≈ light that has bounced more than once (keeps the clear sky from looking too deep)
  for (let k = 0; k < 3; k++) out[k] = SUN * (pR * BR[k] * r[k] * 1.6 + pM * bm * m[k])
}

const NA = 40, NE = 32
export class Atmosphere {
  private data = new Uint16Array(NA * NE * 4)
  tex = new THREE.DataTexture(this.data, NA, NE, THREE.RGBAFormat, THREE.HalfFloatType)
  horizon = new THREE.Color(); zenith = new THREE.Color(); sun = new THREE.Color()
  constructor() { this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping }
  update(sinEl: number, haze: number) {
    const bm = 12e-6 * haze, c = [0, 0, 0]; let hr = 0, hg = 0, hb = 0
    for (let j = 0; j < NE; j++) { const v = j / (NE - 1), vy = Math.max(0.004, v * v)
      for (let i = 0; i < NA; i++) { const a = (i / (NA - 1)) * Math.PI
        skyRadiance(vy, Math.cos(a), sinEl, bm, c); const k = (j * NA + i) * 4
        for (let q = 0; q < 3; q++) this.data[k + q] = THREE.DataUtils.toHalfFloat(Math.min(60, c[q])); this.data[k + 3] = 15360
        if (j === 4) { hr += Math.min(c[0], 3); hg += Math.min(c[1], 3); hb += Math.min(c[2], 3) }
      } }
    this.horizon.setRGB(hr / NA, hg / NA, hb / NA); skyRadiance(1, 1, sinEl, bm, c); this.zenith.setRGB(c[0], c[1], c[2])
    const t = transmittance(sinEl, bm); this.sun.setRGB(t[0], t[1], t[2]); this.tex.needsUpdate = true
  }
}

export const NOISE = /* glsl */ `
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }`

/** The visible sky: atmosphere table + sun disc + moon + stars + two cloud layers lit by the sun. */
export function makeSky(atm: Atmosphere) {
  const u = { tSky: { value: atm.tex }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uMoon: { value: new THREE.Vector3(0, 1, 0) }, uMoonLit: { value: 1 }, uSunCol: { value: new THREE.Color() }, uZen: { value: new THREE.Color() }, uFog: { value: new THREE.Color() }, uGround: { value: new THREE.Color() }, uCover: { value: 0.2 }, uHaze: { value: 0 }, uNight: { value: 0 }, uTime: { value: 0 }, uDisc: { value: 1 }, uGain: { value: 1 }, uTwi: { value: 0 } }
  const mat = new THREE.ShaderMaterial({ uniforms: u, side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform sampler2D tSky; uniform vec3 uSun,uMoon,uSunCol,uZen,uFog,uGround; uniform float uMoonLit,uCover,uHaze,uNight,uTime,uDisc,uGain,uTwi; ${NOISE}
    vec3 atm(vec3 d){ vec2 a=normalize(d.xz+1e-5), b=normalize(uSun.xz+1e-5); float ca=acos(clamp(dot(a,b),-1.,1.))/3.14159265; float v=sqrt(max(d.y,0.)); return texture2D(tSky,vec2((ca*39.+.5)/40.,(v*31.+.5)/32.)).rgb*uGain; }
    void main(){ vec3 d=normalize(vD); vec3 c=atm(d); c=mix(c,vec3(dot(c,vec3(.3,.6,.1))),uTwi*.6)+uTwi*mix(vec3(.10,.115,.17),vec3(.045,.085,.20),pow(max(d.y,0.),.5));
      c+=uNight*mix(vec3(.030,.044,.095),vec3(.008,.017,.050),pow(max(d.y,0.),.45)); c+=uNight*vec3(.045,.036,.026)*exp(-max(d.y,0.)*9.);
      float sd=dot(d,uSun);
      if(uNight>.01&&d.y>0.){ vec3 q=d*190.; vec3 ip=floor(q); float s=h21(ip.xy+ip.z*17.3); vec3 f=fract(q)-.5; float tw=.7+.3*sin(uTime*2.+s*90.); c+=uNight*step(.9965,s)*smoothstep(.36,.0,length(f))*tw*vec3(.9,.95,1.)*smoothstep(.02,.25,d.y)*1.1; }
      float md=dot(d,uMoon); if(md>.9995&&uMoon.y>-.02){ float e=smoothstep(.99985,.99990,md); c=mix(c,vec3(1.5,1.45,1.3)*(.75+.35*vn(d.xy*420.))*uMoonLit,e*uNight); } c+=uNight*uMoonLit*step(-.05,uMoon.y)*vec3(.10,.12,.16)*pow(max(md,0.),220.);
      float disc=smoothstep(.99990,.99996,sd)*uDisc;
      if(d.y>.004){ // clouds
        vec2 p=d.xz/(d.y+.11)*1.25+uTime*vec2(.0022,.0011); vec2 w=vec2(fbm(p*.9),fbm(p*.9+7.7)); float n=fbm(p*1.7+w*1.2); vec2 ld=normalize(uSun.xz+1e-4)*.16; float n2=fbm((p+ld)*1.7+w*1.2);
        float th=mix(.74,.16,uCover); float a=smoothstep(th,th+mix(.20,.34,uCover),n); float lit=clamp(.62+(n-n2)*2.6,0.,1.35);
        vec3 amb=(uZen*1.5+uFog*.55)*mix(1.,.62,uCover)+uNight*vec3(.022,.024,.032); vec3 sunl=uSunCol*mix(1.,.16,smoothstep(.55,1.,uCover))*(.9+1.6*pow(max(sd,0.),7.));
        vec3 cc=amb+sunl*lit*mix(1.,.55,a*uCover); float fade=smoothstep(.004,.13,d.y); c=mix(c,cc,a*fade*.94); disc*=1.-a*.97;
        float ci=smoothstep(.5,.85,fbm(vec2(p.x*.35,p.y*1.5)+20.))*.22*(1.-uCover)*fade; c=mix(c,amb+sunl*.9,ci); }
      c+=disc*uSunCol*60.;
      float hz=exp(-max(d.y,0.)*mix(16.,1.6,uHaze)); c=mix(c,uFog,clamp(hz*mix(.55,1.,uHaze),0.,1.)*mix(.5,1.,uHaze));
      if(d.y<0.) c=mix(uFog,uGround,smoothstep(0.,-.22,d.y));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat); m.frustumCulled = false; m.renderOrder = -10
  return { mesh: m, u }
}
