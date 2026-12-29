import * as THREE from "three";
import { DIM, FLOORS, ROOF_Y, SUITES, SUITES_PER_FLOOR, headcount } from "../building";
import { env, SKY_GLSL } from "./sky";

/* The curtain wall. Each pixel of glass traces a ray into the real suite
   behind it (ceiling lights, back wall, desks, people), so 150 offices show
   true depth and parallax at the cost of four quads. */
export function createFacade() {
  const data = new Float32Array(SUITES.length * 4);
  const tex = new THREE.DataTexture(data, SUITES_PER_FLOOR, FLOORS, THREE.RGBAFormat, THREE.FloatType);
  SUITES.forEach((s, i) => {
    data[i * 4 + 1] = (s.seed % 1000) / 1000;
    data[i * 4 + 3] = s.occupied ? 1 : 0;
  });
  const uniforms = { ...env, uData: { value: tex }, uHover: { value: -1 } };

  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `varying vec3 vW; varying vec3 vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: /* glsl */ `
    varying vec3 vW; varying vec3 vN; ${SKY_GLSL}
    uniform sampler2D uData; uniform float uHover;
    const float FH=${DIM.floorH.toFixed(3)}, CH=${DIM.ceilH.toFixed(3)}, BASE=${DIM.base.toFixed(1)};
    float box(vec2 p, vec2 c, vec2 h, float a){ vec2 d=abs(p-c)-h; return 1.-smoothstep(-a,a,max(d.x,d.y)); }
    vec3 cloth(float h){
      if(h<.2) return vec3(.75); if(h<.4) return vec3(.06,.09,.14);
      if(h<.6) return vec3(.2,.29,.4); if(h<.75) return vec3(.36,.12,.07);
      if(h<.88) return vec3(.13,.2,.13); return vec3(.03); }
    void main(){
      vec3 rd=normalize(vW-cameraPosition), ro=vW, q=vW-vN*.05;
      float dist=length(vW-cameraPosition), aa=max(dist*.0009,.004);
      float fl=clamp(floor((q.y-BASE)/FH),0.,${(FLOORS - 1).toFixed(1)});
      float y0=BASE+fl*FH+.05, fy=vW.y-y0;
      float c=clamp(floor((q.x+21.)/14.),0.,2.);
      bool core=abs(q.z)<3.; float sg=q.z>0.?1.:-1.;
      float col=sg>0.?c:c+3.;
      vec4 S=texture2D(uData,vec2((col+.5)/6.,(fl+.5)/${FLOORS.toFixed(1)}));
      if(core) S=vec4(.45,.5,0.,1.);
      vec3 bmin,bmax;
      if(core){ bmin=vec3(6.,y0,-1.4); bmax=vec3(21.,y0+CH-.05,1.4);
        }
      else { bmin=vec3(-21.+c*14.,y0,sg>0.?3.:-15.); bmax=vec3(-7.+c*14.,y0+CH-.05,sg>0.?15.:-3.); }
      vec3 inv=1./(rd+vec3(1e-5));
      vec3 t3=max((bmin-ro)*inv,(bmax-ro)*inv);
      float t=max(min(t3.x,min(t3.y,t3.z)),0.);
      vec3 h=ro+rd*t;
      float day=1.-uNight, seed=S.g;
      vec3 lamp=mix(vec3(1.,.55,.2),vec3(1.,.68,.34),seed);
      float dw=core?21.-h.x:min(15.-abs(h.z), c<1.5?99.:21.-h.x);
      vec3 skyL=uAmb;
      float shape=1.;
      float mood=.7+.5*fract(seed*23.);
      #define LIGHT(d) (lamp*S.r*shape*mood*mix(.62,.85,uNight)+skyL*day*(.62*exp(-max(d,0.)*.22)+.05)+uAmb*.03)
      vec3 alb; vec3 emi=vec3(0.);
      vec3 wall=mix(vec3(.62,.6,.56),vec3(.5,.54,.55),fract(seed*7.));
      if(t3.y<=t){
        if(rd.y>0.){ // ceiling with linear luminaires
          alb=vec3(.7); shape=.8;
          vec2 g=vec2(mod(h.x,3.)-1.5, mod(abs(h.z),2.6)-1.3);
          float p=box(g,vec2(0.),vec2(.12,1.05),aa);
          if(S.a<.5) alb=vec3(.3);
          emi=lamp*p*S.r*mix(.9,1.9,uNight);
        } else { shape=.75; alb=mix(vec3(.17,.18,.19),vec3(.27,.23,.19),step(.5,fract(seed*13.))); if(S.a<.5) alb=vec3(.3,.29,.27); }
      } else {
        shape=mix(.5,1.15,smoothstep(0.,2.6,h.y-y0)); alb=wall; float along=t==t3.z?h.x:h.z; float hy=h.y-y0;
        float cell=floor(along/3.), r=hash2(vec2(cell,seed*91.));
        vec2 p=vec2(mod(along,3.)-1.5,hy);
        if(!core&&S.a>.5){
          if(r<.25) alb=mix(alb,vec3(.16,.1,.06),box(p,vec2(0.,1.05),vec2(.46,1.05),aa));
          else if(r<.55) alb=mix(alb,mix(vec3(.5,.2,.1),vec3(.12,.24,.3),fract(r*17.)),box(p,vec2(0.,1.6),vec2(.8,.45),aa));
          else if(r<.75) alb=mix(alb,vec3(.22,.15,.1)*(.6+.8*step(.5,fract(hy*2.4))),box(p,vec2(0.,1.),vec2(1.2,1.),aa));
        }
        alb*=.85+.15*smoothstep(0.,.5,hy);
      }
      vec3 col3=alb*LIGHT(dw)+emi; shape=1.;
      // desk rows: sampled as slices, far to near
      if(!core&&S.a>.5) for(int k=2;k>=0;k--){
        float zp=sg*(15.-1.9-float(k)*2.5), tk=(zp-ro.z)*inv.z;
        if(tk<=0.||tk>=t) continue;
        vec3 p=ro+rd*tk; float py=p.y-y0; if(p.x<bmin.x+.8||p.x>bmax.x-.8) continue;
        float w=1.5, id=floor(p.x/w); vec2 l=vec2(mod(p.x,w)-w*.5,py);
        float hh=hash2(vec2(id+float(k)*31.,fl*7.+col));
        if(mod(id,4.)==1.) continue;
        vec3 L=LIGHT(15.-abs(zp));
        float a=max(box(l,vec2(0.,.72),vec2(.75,.025),aa),box(l,vec2(0.,.45),vec2(.72,.25),aa)*.75);
        vec3 fc=mix(vec3(.5,.47,.42),vec3(.32,.2,.12),step(.6,seed))*L;
        float m=box(l,vec2(.33,1.),vec2(.27,.16),aa);
        fc=mix(fc,vec3(.02)+vec3(.35,.5,.62)*S.r*.6*step(hh,S.b+.1),m); a=max(a,m);
        if(hh<S.b*.85){
          float sway=sin(uTime*.8+hh*40.)*.02;
          float body=box(l,vec2(-.28,.93),vec2(.19,.22),aa+.04);
          float head=1.-smoothstep(.1-aa,.1+aa,length((l-vec2(-.28+sway,1.29))*vec2(1.1,.9)));
          fc=mix(fc,cloth(fract(hh*37.))*L,body); a=max(a,body);
          fc=mix(fc,mix(vec3(.5,.3,.2),vec3(.05,.035,.03),step(1.31,l.y))*L,head); a=max(a,head);
        }
        col3=mix(col3,fc,a);
      }
      // roller blinds, one per window module
      if(!core&&S.a>.5){
        float u=abs(vN.z)>.5?vW.x:vW.z; float b=floor(u/1.5);
        float r=hash2(vec2(b*.37+seed*50.,fl+col*3.)); float drop=max(0.,r-.74)*(1.+2.6*fract(seed*5.));
        float m=smoothstep(CH-drop*2.-aa,CH-drop*2.+aa,fy);
        col3=mix(col3,vec3(.62,.6,.55)*(LIGHT(0.)*.55+uSunCol*max(dot(vN,uSunDir),0.)*.35),m*.93);
      }
      // glass
      vec2 pane=vec2(floor((abs(vN.z)>.5?vW.x:vW.z)/1.5),fl);
      vec3 n=normalize(vN+(vec3(hash2(pane),hash2(pane+9.),hash2(pane+21.))-.5)*.012);
      vec3 r=reflect(rd,n);
      float F=mix(.15,.27,day)+.8*pow(1.-max(dot(-rd,n),0.),5.);
      float rt=pow(clamp(r.y,0.,1.),.5);
      vec3 refl=mix(uAmb*1.15,uTop,rt*.8)+uSunCol*pow(max(dot(r,uSunDir),0.),24.)*.35;
      if(r.y>.02){ vec4 k=clouds(r); refl=mix(refl,k.rgb,k.a*.8); }
      float az=atan(r.x,r.z)*14.;
      float sk=.03+.1*hash1(floor(az)+3.)+.05*hash1(floor(az*2.7));
      vec3 city=uAmb*mix(.35,.55,hash1(floor(az)))+uSunCol*.04;
      refl=mix(refl,city,smoothstep(sk+.006,sk-.006,r.y));
      float sp=max(dot(r,uSunDir),0.);
      vec3 o=col3*mix(vec3(.62,.78,.95),vec3(1.,.95,.86),clamp(S.r*1.4,0.,1.))*(1.-F)+refl*F+uSunCol*pow(sp,1400.)*7.;
      float id=fl*6.+col;
      if(!core&&abs(id-uHover)<.5) o=mix(o,vec3(1.,.62,.16)*(.5+.5*day),.42);
      gl_FragColor=vec4(o,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });

  const group = new THREE.Group();
  const H = ROOF_Y - DIM.base;
  const side = (w, x, z, ry) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, H), mat);
    m.position.set(x, DIM.base + H / 2, z);
    m.rotation.y = ry;
    group.add(m);
  };
  side(DIM.width, 0, DIM.depth / 2, 0);
  side(DIM.width, 0, -DIM.depth / 2, Math.PI);
  side(DIM.depth, DIM.width / 2, 0, Math.PI / 2);

  let first = true;
  return {
    group, uniforms,
    update(hour, dt) {
      const k = first ? 1 : 1 - Math.exp(-dt * 5);
      first = false;
      const dimmed = 0.72 + 0.28 * env.uNight.value; // daylight-linked dimming
      SUITES.forEach((s, i) => {
        const n = headcount(s, hour);
        const lit = n > 0 ? dimmed : 0;
        data[i * 4] += (lit - data[i * 4]) * k;
        data[i * 4 + 2] = n / 15;
      });
      tex.needsUpdate = true;
    },
  };
}
