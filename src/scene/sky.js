import * as THREE from "three";
import { clamp, rng, smooth } from "../building";

/* hour -> [zenith, horizon] in sRGB */
const KEYS = [
  [0, "#030a1f", "#142a52"], [4.6, "#071130", "#2a2f5c"],
  [5.5, "#2c3a78", "#e07c4c"], [6.2, "#4658a0", "#ffa94a"], [7.6, "#3f83cf", "#f3d3a8"],
  [9, "#0b55bd", "#a5d3f2"], [15.5, "#0b55bd", "#a5d3f2"],
  [17.4, "#3d5cab", "#ffc070"], [18.5, "#3c3488", "#ff8238"],
  [19.3, "#262a5c", "#c0586a"], [20.4, "#050e28", "#1b2f5a"], [24, "#030a1f", "#142a52"],
].map(([h, a, b]) => [h, new THREE.Color(a), new THREE.Color(b)]);

// Smooth noise is read from a small tiling texture, far cheaper than hashing
const NOISE = 256;
const noiseTex = (() => {
  const r = rng(9), d = new Uint16Array(NOISE * NOISE);
  for (let i = 0; i < d.length; i++) d[i] = THREE.DataUtils.toHalfFloat(r());
  const t = new THREE.DataTexture(d, NOISE, NOISE, THREE.RedFormat, THREE.HalfFloatType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
})();

export const env = {
  uNoise: { value: noiseTex },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Color() },
  uTop: { value: new THREE.Color() },
  uHorizon: { value: new THREE.Color() },
  uAmb: { value: new THREE.Color() }, // sky light away from the sun
  uNight: { value: 0 },
  uTime: { value: 0 },
};
const WARM = new THREE.Color("#ff9a55");
const DUSK = new THREE.Color();
const WHITE = new THREE.Color("#fff3e2");

export function updateEnv(hour, time) {
  let i = 0;
  while (i < KEYS.length - 2 && hour > KEYS[i + 1][0]) i++;
  const k = clamp((hour - KEYS[i][0]) / (KEYS[i + 1][0] - KEYS[i][0]));
  env.uTop.value.lerpColors(KEYS[i][1], KEYS[i + 1][1], k);
  env.uHorizon.value.lerpColors(KEYS[i][2], KEYS[i + 1][2], k);
  // Staged for the street view: the sun rises and sets behind the tower
  // and swings round to light the front through the day.
  const a = ((hour - 5.7) / 13.2) * Math.PI, e = Math.sin(a), k2 = smooth(0.12, 0.6, e);
  const am = hour < 12.3;
  env.uSunDir.value.set((am ? 0.0 : -0.72) * (1 - k2) + (am ? 0.75 : 0.35) * k2, e * 0.95, -1 + 1.75 * k2).normalize();
  const up = env.uSunDir.value.y;
  env.uNight.value = 1 - smooth(-0.18, 0.2, up);
  env.uSunCol.value.lerpColors(WARM, WHITE, smooth(0.05, 0.5, up)).multiplyScalar(smooth(-0.02, 0.14, up));
  env.uAmb.value.lerpColors(env.uHorizon.value, env.uTop.value, 0.62);
  const g = env.uAmb.value, l = g.r * 0.3 + g.g * 0.55 + g.b * 0.15;
  const golden = (1 - smooth(0.15, 0.6, up)) * (1 - env.uNight.value * 0.7);
  g.lerp(DUSK.setRGB(l * 0.95, l * 0.98, l * 1.18), 0.6 * golden);
  env.uTime.value = time;
}

export const SKY_GLSL = /* glsl */ `
uniform vec3 uSunDir, uSunCol, uTop, uHorizon, uAmb;
uniform float uNight, uTime; uniform sampler2D uNoise;
float hash1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float hash2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return texture2D(uNoise,(i+f+.5)/256.).r; }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5; } return s; }
float cloudField(vec2 q){ return fbm(q*1.5+fbm(q*2.6)*.55); }
vec4 clouds(vec3 d){ // rgb light, a cover
  vec2 q=d.xz/(d.y+.2)*1.35+uTime*.003;
  float n=cloudField(q), cover=smoothstep(.49,.68,n)*smoothstep(.015,.17,d.y);
  vec2 sd=normalize(uSunDir.xz+1e-4)*.16;
  float thick=smoothstep(.5,.9,n), lit=clamp(.55+(n-cloudField(q+sd))*3.2,0.,1.);
  float gold=1.-smoothstep(.1,.55,uSunDir.y);
  vec3 day=mix(vec3(.55,.64,.76),vec3(1.08,1.06,1.03),lit*(1.-thick*.35));
  vec3 dusk=mix(mix(uTop,uAmb,.5)*1.15,vec3(1.25,.52,.3),lit*(1.-thick*.4));
  vec3 night=mix(uTop,uHorizon,.6)*(.7+.6*lit);
  return vec4(mix(mix(day,dusk,gold),night,uNight),cover*mix(.95,.5,uNight));
}
vec3 skyBase(vec3 d){
  float t=pow(clamp(d.y,0.,1.),.5)*1.12;
  t=min(t,1.);
  // At low sun the glow gathers around it; the opposite horizon stays cool
  float low=1.-smoothstep(.1,.5,uSunDir.y);
  float toward=.5+.5*dot(normalize(d.xz+1e-4),normalize(uSunDir.xz+1e-4));
  vec3 hz=mix(uHorizon,uAmb*1.15,low*(1.-uNight)*(1.-smoothstep(.15,.8,toward))*.85);
  vec3 c=mix(hz,uTop,t);
  float s=max(dot(d,uSunDir),0.);
  return c+uSunCol*(pow(s,8.)*.16+pow(s,90.)*.5);
}`;

/* reflection: true gives the version used for reflections, with ground and no sun disc */
export function createSky(reflection = false) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: env, defines: reflection ? { REFLECTION: 1 } : {},
    vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`,
    fragmentShader: `varying vec3 vD; ${SKY_GLSL}
    void main(){
      vec3 d=normalize(vD); vec3 c=skyBase(d);
      #ifdef REFLECTION
        if(d.y>0.){ vec4 k=clouds(d); c=mix(c,k.rgb,k.a); }
        c=mix(c,uAmb*.3+uSunCol*.05,smoothstep(.02,-.06,d.y));
        c=mix(vec3(dot(c,vec3(.3,.55,.15))),c,.5); // keep graphite reading as graphite
        gl_FragColor=vec4(c,1.); return;
      #endif
      float s=dot(d,uSunDir);
      c+=uSunCol*smoothstep(.99965,.99975,s)*12.;
      vec3 md=normalize(vec3(.0,.375,-1.)); float m=dot(d,md);
      vec3 mx=normalize(cross(md,vec3(0,1,0))); vec2 mp=vec2(dot(d,mx),dot(d,cross(mx,md)))*130.;
      float disc=smoothstep(.99981,.99984,m);
      float moonN=smoothstep(.75,1.,uNight);
      vec3 moon=vec3(.86,.92,1.)*(.5+.6*smoothstep(.15,.85,fbm(mp*1.6+3.)));
      c+=moonN*vec3(.10,.15,.26)*(pow(max(m,0.),900.)*1.3+pow(max(m,0.),90.)*.2);
      if(d.y>.0){
        vec2 g=d.xz/(d.y+.35)*300.; vec2 id=floor(g); float h=hash2(id);
        float st=smoothstep(.992,1.,h)*smoothstep(.45,.0,length(fract(g)-.5));
        c+=st*uNight*uNight*.55*smoothstep(.03,.35,d.y);
        vec4 k=clouds(d); c=mix(c,k.rgb,k.a);
      }
      c=mix(c,moon*1.05,disc*moonN);
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}
