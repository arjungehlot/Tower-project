import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/addons/postprocessing/Pass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { env, SKY_GLSL } from "./sky";

const QUAD = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`;

/* Ambient occlusion from the depth buffer: soft contact shade where surfaces
   meet, applied before bloom together with a light vignette. */
export class ContactShadePass extends Pass {
  constructor(camera) {
    super();
    this.camera = camera;
    this.radius = 2;
    this.strength = 1;
    this.ao = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    const common = { tDepth: { value: null }, uRange: { value: new THREE.Vector2() } };
    this.gen = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { ...common, uInv: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() }, uRad: { value: 1 } },
      vertexShader: QUAD,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tDepth; uniform mat4 uInv,uProj; uniform vec2 uPx; uniform float uRad;
      vec3 at(vec2 uv){ vec2 sz=vec2(textureSize(tDepth,0)); uv=(floor(uv*sz)+.5)/sz; /* exact texel, or slanted walls band */ vec4 p=uInv*vec4(vec3(uv,texture2D(tDepth,uv).r)*2.-1.,1.); return p.xyz/p.w; }
      void main(){
        float d=texture2D(tDepth,vUv).r; if(d>=.99999){ gl_FragColor=vec4(1.); return; }
        vec3 p=at(vUv);
        vec3 r=at(vUv+vec2(uPx.x,0.))-p,l=p-at(vUv-vec2(uPx.x,0.)),u=at(vUv+vec2(0.,uPx.y))-p,b=p-at(vUv-vec2(0.,uPx.y));
        vec3 n=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(b.z)?u:b));
        float rs=uRad*uProj[1][1]*.5/-p.z; vec2 asp=vec2(uPx.x/uPx.y,1.);
        rs=clamp(rs,uPx.y*2.,.22);
        float edge=mix(.4,.12,smoothstep(.05,.4,abs(dot(n,normalize(p))))); // walls seen edge-on would shade themselves
        float a0=6.283*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),o=0.;
        for(int i=0;i<11;i++){
          float k=(float(i)+.5)/11., a=a0+float(i)*2.39996;
          vec3 v=at(vUv+vec2(cos(a),sin(a))*asp*rs*k)-p; float m=length(v);
          o+=max(0.,dot(v/max(m,1e-4),n)-edge)*smoothstep(uRad*1.6,uRad*.3,m);
        }
        float fade=smoothstep(420.,120.,-p.z);
        gl_FragColor=vec4(vec3(1.-clamp(o/11.*2.1,0.,1.)*fade),1.);
      }`,
    }));
    this.mixer = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { ...common, tColor: { value: null }, tAO: { value: null }, uPx: { value: new THREE.Vector2() }, uStrength: { value: 1 } },
      vertexShader: QUAD,
      fragmentShader: `varying vec2 vUv; uniform sampler2D tColor,tAO,tDepth; uniform vec2 uPx,uRange; uniform float uStrength;
      float lin(vec2 uv){ float z=texture2D(tDepth,uv).r; return uRange.x*uRange.y/(uRange.y-z*(uRange.y-uRange.x)); }
      void main(){
        vec4 c=texture2D(tColor,vUv); float d=lin(vUv),s=0.,w=0.;
        for(int x=-1;x<=2;x++) for(int y=-1;y<=2;y++){
          vec2 q=vUv+vec2(x,y)*uPx; float k=exp(-abs(lin(q)-d)/(d*.012+.02)); s+=texture2D(tAO,q).r*k; w+=k; }
        float ao=mix(1.,s/w,uStrength), l=dot(c.rgb,vec3(.3,.6,.1));
        ao=mix(ao,1.,smoothstep(.8,2.,l)); // light sources stay bright
        c.rgb*=mix(vec3(ao),vec3(1.),vec3(.06,.03,0.)*(1.-ao));
        vec2 v=vUv-.5; c.rgb*=1.-dot(v,v)*.38;
        gl_FragColor=c;
      }`,
    }));
  }
  setSize(w, h) {
    const x = Math.max(1, Math.round(w * 0.5)), y = Math.max(1, Math.round(h * 0.5));
    this.ao.setSize(x, y);
    this.gen.material.uniforms.uPx.value.set(1 / x, 1 / y);
    this.mixer.material.uniforms.uPx.value.set(1 / x, 1 / y);
  }
  render(renderer, writeBuffer, readBuffer) {
    const g = this.gen.material.uniforms, m = this.mixer.material.uniforms, cam = this.camera;
    g.tDepth.value = m.tDepth.value = readBuffer.depthTexture;
    g.uInv.value.copy(cam.projectionMatrixInverse);
    g.uProj.value.copy(cam.projectionMatrix);
    g.uRad.value = this.radius;
    m.uRange.value.set(cam.near, cam.far);
    m.tColor.value = readBuffer.texture;
    m.tAO.value = this.ao.texture;
    m.uStrength.value = this.strength;
    renderer.setRenderTarget(this.ao);
    this.gen.render(renderer);
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.mixer.render(renderer);
  }
  dispose() {
    this.ao.dispose();
    for (const q of [this.gen, this.mixer]) { q.material.dispose(); q.dispose(); }
  }
}

/* A thin film of water over the tarmac. It mirrors the real scene, stretched
   and broken up the way rough wet asphalt does. */
export function createWetRoad(skip) {
  const m = new Reflector(new THREE.PlaneGeometry(620, 620), {
    textureWidth: 768, textureHeight: 512, multisample: 0, clipBias: 0.002,
    shader: {
      name: "WetRoad",
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uWet: { value: 0.3 } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vP; varying vec3 vW; void main(){ vP=textureMatrix*vec4(position,1.); vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec4 vP; varying vec3 vW; uniform sampler2D tDiffuse; uniform float uWet; ${SKY_GLSL}
      void main(){
        vec3 v=cameraPosition-vW; float dist=length(v); v/=dist;
        float puddle=smoothstep(.42,.66,fbm(vW.xz*.075)); float grain=fbm(vW.xz*vec2(1.6,1.1));
        float F=.04+.96*pow(1.-max(v.y,0.),4.);
        float rough=mix(1.,.16,puddle);
        vec2 uv=vP.xy/vP.w; vec3 s=vec3(0.); float w=0.;
        float j=hash2(floor(gl_FragCoord.xy));
        for(int i=0;i<9;i++){
          float k=(float(i)+j)/9.-.5; float g=exp(-k*k*5.);
          vec2 o=vec2((hash2(vec2(float(i),j))-.5)*.012+(grain-.5)*.012,k*.15)*rough;
          s+=min(texture2D(tDiffuse,clamp(uv+o,.002,.998)).rgb,vec3(4.))*g; w+=g;
        }
        float a=clamp(F*mix(.5,1.,puddle)*uWet*1.5,0.,.85)*exp(-dist*.0016);
        gl_FragColor=vec4(s/w,a);
      }`,
    },
  });
  Object.assign(m.material, { transparent: true, depthWrite: false });
  Object.assign(m.material.uniforms, env);
  const mirror = m.onBeforeRender;
  m.onBeforeRender = function (...args) {
    skip.forEach((o) => { o.visible = false; });
    mirror.apply(this, args);
    skip.forEach((o) => { o.visible = true; });
  };
  m.rotation.x = -Math.PI / 2;
  m.position.set(0, 0.045, 0);
  m.renderOrder = 1;
  return m;
}
