import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { clamp, DIM, FLOORS, ROOF_Y, rng } from "../building";
import { env, SKY_GLSL } from "./sky";
import { createWetRoad } from "./finish";
import { Batch, canvasTexture, instanced, std } from "./kit";
import { createPerson } from "./people";

const PITCH = 100; // block + street
const BLOCK = 80;
const RINGS = 6;
const PARK = new Set(["0,1", "1,1", "-1,1", "2,1", "-2,1", "0,2", "1,2", "-1,2"]); // open ground across the boulevard
const GAP = 20; // extra width of the boulevard in front of the tower
const zOf = (j) => j * PITCH + (j >= 1 ? GAP : 0);
const streetZ = (j) => j * PITCH + PITCH / 2 + (j > 0 ? GAP : j === 0 ? GAP / 2 : 0);

export function signTexture() {
  return canvasTexture(1024, 320, (c) => {
    // Cube mark
    c.save(); c.translate(150, 160);
    const P = (a, q = 118) => [Math.cos(a) * q, Math.sin(a) * q], h = Math.PI / 6;
    const face = (pts, col) => { c.fillStyle = col; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.closePath(); c.fill(); };
    face([P(-h * 5), P(-h * 3), P(-h), [0, 0]], "#ffffff");
    face([P(-h * 5), [0, 0], P(h * 3), P(h * 5)], "#2f7bff");
    face([[0, 0], P(-h), P(h), P(h * 3)], "#9cc8ff");
    c.strokeStyle = "#0d1626"; c.lineWidth = 11; c.lineJoin = "round";
    for (const a of [-h * 5, -h, h * 3]) { c.beginPath(); c.moveTo(0, 0); c.lineTo(...P(a)); c.stroke(); }
    face([P(-h * 5, 46), P(-h * 3, 46), P(-h, 46), [0, 0]], "#0d1626");
    face([[-70, 22], [-32, 44], [-32, 78], [-70, 56]], "#0d1626");
    face([[70, 22], [32, 44], [32, 78], [70, 56]], "#0d1626");
    c.restore();
    c.fillStyle = "#ffffff"; c.font = "800 142px 'Archivo Variable', Arial, sans-serif"; c.textBaseline = "alphabetic";
    c.fillText("SMART", 310, 150, 640); c.fillText("ITBOX", 310, 284, 640);
  });
}

function tower() {
  const M = {
    band: std("#30363f", 0.38, 0.65),
    panel: std("#343a44", 0.4, 0.7),
    joint: std("#1c2027", 0.7, 0.2),
    fin: std("#262a32", 0.3, 0.8),
    crown: std("#222731", 0.34, 0.7),
    trim: std("#8a9099", 0.35, 0.8),
    stone: std("#3d4047", 0.7),
    wood: std("#a8743f", 0.6, 0, { emissive: "#ff9f3d", emissiveIntensity: 0.5 }),
    tile: std("#b9ab95", 0.35),
    glass: new THREE.MeshStandardMaterial({ color: "#ffd9a0", roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.13 }),
    lamp: std("#ffffff", 1, 0, { emissive: "#ffa848", emissiveIntensity: 1.8 }),
    led: std("#ffffff", 1, 0, { emissive: "#ff8410", emissiveIntensity: 2 }),
  };
  const b = new Batch(M);
  const { width: W, depth: D, base, strip } = DIM;
  const X0 = -W / 2, X1 = W / 2, SX = X0 - strip / 2, F = D / 2, top = ROOF_Y;
  const crownH = 9, stripTop = top + 4.2;

  // Curtain wall: slim dark spandrels and fine mullions
  for (let i = 0; i <= FLOORS; i++) {
    const y = base + i * DIM.floorH - 0.45;
    b.box("band", W + 0.2, 1, D + 0.2, 0, y, 0);
    b.box("fin", W + 0.5, 0.1, D + 0.5, 0, y + 0.43, 0); // stays below the finished floor
  }
  const h = top - base, my = base + h / 2;
  for (let x = X0; x <= X1 + 0.01; x += DIM.bay) for (const s of [1, -1]) b.box("fin", 0.07, h, 0.16, x, my, s * (F + 0.14));
  for (let z = -F; z <= F + 0.01; z += DIM.bay) b.box("fin", 0.16, h, 0.07, X1 + 0.14, my, z);
  for (const x of [X1 + 0.05]) for (const s of [1, -1]) b.box("fin", 0.3, h, 0.3, x, my, s * (F + 0.05));

  // Numbered wall: dark cladding with recessed joints
  b.box("panel", strip, stripTop, D + 1.6, SX, stripTop / 2, 0);
  for (let i = -2; i <= FLOORS + 1; i++) for (const s of [1, -1]) b.box("joint", strip + 0.02, 0.09, 0.04, SX, base + i * DIM.floorH - 0.1, s * (F + 0.8));
  for (const s of [1, -1]) for (const k of [-1.2, 1.2]) b.box("joint", 0.09, stripTop, 0.04, SX + k, stripTop / 2, s * (F + 0.8));
  for (let i = -1; i <= FLOORS; i++) b.box("joint", 0.04, 0.09, D + 1.6, SX - strip / 2, base + i * DIM.floorH - 0.1, 0);
  b.box("led", strip + 0.4, 0.22, 0.22, SX, stripTop + 0.1, F + 0.9);
  b.box("led", 0.22, 0.22, D + 1.8, SX - strip / 2 - 0.1, stripTop + 0.1, 0);

  // Crown carrying the sign
  b.box("crown", W + 0.7, crownH, D + 0.7, 0, top + crownH / 2, 0);
  for (let x = X0; x <= X1; x += 3) b.box("joint", 0.06, crownH, 0.03, x, top + crownH / 2, F + 0.36);
  for (let z = -F; z <= F; z += 3) b.box("joint", 0.03, crownH, 0.06, X1 + 0.36, top + crownH / 2, z);
  b.box("led", W * 0.82, 0.24, 0.2, W * 0.09 + 0.3, top + 0.35, F + 0.48);
  b.box("led", W + 1, 0.2, 0.2, 0, top + crownH + 0.12, F + 0.42);
  b.box("led", 0.2, 0.24, F - 2, X1 + 0.48, top + 0.35, F / 2 + 1.2);
  b.box("trim", W + 1, 0.2, D + 0.6, 0, top + crownH + 0.08, -0.3);

  // Projecting side blade with a full-height light line
  b.box("panel", 2.4, top + crownH + 1.6, 3.2, X1 + 1.2, (top + crownH + 1.6) / 2, -1.2);
  b.box("led", 0.24, top + crownH - 1, 0.24, X1 + 2.42, (top + crownH) / 2 + 1.4, 0.46);
  b.box("trim", 3, 0.35, F + 2, X1 + 1.3, top + crownH + 1.7, -F / 2 + 1);

  // Roof plant, mast
  b.box("band", 15, 7, 13, -12, top + crownH + 3.5, -5);
  for (let x = -19; x <= -5; x += 0.8) b.box("joint", 0.16, 6.2, 0.1, x, top + crownH + 3.6, 1.52);
  b.cyl("trim", 0.1, 0.3, 15, 1, top + crownH + 7.5, -3, 10);
  b.cyl("trim", 0.45, 0.45, 1.2, 1, top + crownH + 7, -3, 10);

  // Double-height lobby, glowing from within
  const lh = base - 0.95, lz = F - 0.6, lx = X1 - 0.6;
  b.box("tile", W - 1, 0.06, D - 1, 0, 0.2, 0);
  for (const s of [1, -1]) {
    b.box("glass", W - 1.4, lh, 0.05, 0, lh / 2, s * lz);
    for (let x = -lx; x <= lx + 0.1; x += lx / 10) b.box("fin", 0.11, lh, 0.2, x, lh / 2, s * lz);
    b.box("fin", W - 1.2, 0.14, 0.2, 0, 3.6, s * lz);
    b.box("stone", 1.3, lh, 1.3, s * (X1 - 0.4), lh / 2, F - 0.4); b.box("stone", 1.3, lh, 1.3, s * (X1 - 0.4), lh / 2, -F + 0.4);
  }
  b.box("glass", 0.05, lh, D - 1.4, lx, lh / 2, 0);
  for (let z = -lz; z <= lz + 0.1; z += lz / 7) b.box("fin", 0.2, lh, 0.11, lx, lh / 2, z);
  b.box("fin", 0.2, 0.14, D - 1.2, lx, 3.6, 0);
  b.box("trim", W + 1.4, 0.5, 1, 0.2, base - 0.7, F + 0.55); b.box("trim", 0.7, base - 0.5, 1, X0 - 0.1, (base - 0.5) / 2, F + 0.9);
  b.box("wood", W - 10, lh, 6, 0, lh / 2, -1);
  for (let x = -14; x <= 14; x += 1.4) b.box("stone", 0.1, lh, 0.12, x, lh / 2, 2.06);
  for (let i = -2; i <= 2; i++) b.box("fin", 1.6, 2.6, 0.04, i * 3.4, 1.5, 2.04);
  b.box("tile", W - 14, 0.35, 5, 0, 4.3, 4.6); b.box("glass", W - 14, 1.05, 0.05, 0, 5, 7.1); b.box("trim", W - 14, 0.06, 0.08, 0, 5.55, 7.1); // mezzanine
  b.box("stone", 7, 1.1, 1.2, -10, 0.75, 9); b.box("led", 6.8, 0.06, 0.05, -10, 0.35, 9.63);
  for (let x = -18; x <= 18; x += 3) for (const z of [-11, 9, 12.5]) b.box("lamp", 1.7, 0.05, 0.22, x, lh - 0.03, z);
  for (let x = -12; x <= 12; x += 3) b.box("lamp", 1.4, 0.05, 0.16, x, 4.1, 5.6);
  // Entrance canopy and doors
  b.box("crown", 13, 0.4, 6, -2, 4, F + 2.6); b.box("led", 13, 0.1, 0.08, -2, 3.86, F + 5.62);
  for (const x of [-8, 4]) b.cyl("crown", 0.13, 0.13, 3.8, x, 1.9, F + 5, 12);
  for (let x = -6; x <= 2; x += 2) b.box("fin", 0.1, 3.2, 0.26, x, 1.7, lz);
  const group = b.build();

  // Floor numbers
  const nums = canvasTexture(1024, 1024, (c) => {
    c.fillStyle = "#fff"; c.font = "700 118px 'Archivo Variable', Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    for (let i = 0; i <= FLOORS; i++) c.fillText(i ? String(i) : "G", (i % 6) * 170 + 85, Math.floor(i / 6) * 200 + 100);
  });
  const quads = [];
  for (let i = 0; i <= FLOORS; i++) for (const s of [1, -1]) {
    const g = new THREE.PlaneGeometry(2.9, 3.4), uv = g.attributes.uv, u = ((i % 6) * 170) / 1024, v = 1 - (Math.floor(i / 6) * 200 + 200) / 1024;
    for (let k = 0; k < 4; k++) uv.setXY(k, u + uv.getX(k) * (170 / 1024), v + uv.getY(k) * (200 / 1024));
    if (s < 0) g.rotateY(Math.PI);
    g.translate(SX, i ? base + (i - 1) * DIM.floorH + 1.6 : 3, s * (F + 0.85));
    quads.push(g);
  }
  group.add(new THREE.Mesh(mergeGeometries(quads), new THREE.MeshBasicMaterial({ map: nums, transparent: true, depthWrite: false, color: "#e8ecf2" })));

  const sign = new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true, depthWrite: false });
  const put = (w, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * 0.3125), sign); m.position.set(x, y, z); m.rotation.y = ry; group.add(m); };
  put(24, 4, top + 4.85, F + 0.5, 0);
  put(24, -4, top + 4.85, -F - 0.5, Math.PI);
  put(9.5, X1 + 0.5, top + 5.4, 8.2, Math.PI / 2);

  // Solid stand-in that casts the tower's shadow (the glass itself does not)
  const proxy = new THREE.Mesh(new THREE.BoxGeometry(W - 0.5, h, D - 0.5), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  proxy.position.y = my;
  proxy.castShadow = true;
  const beaconTex = canvasTexture(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "#fff"); g.addColorStop(0.12, "#ff6a7a"); g.addColorStop(0.35, "rgba(255,30,60,.35)"); g.addColorStop(1, "rgba(255,0,40,0)");
    c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  });
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: beaconTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halo.position.set(1, top + crownH + 15.2, -3);
  const lights = [[-10, 5.5, 10], [10, 5.5, 10], [-2, 3, F + 8]].map(([x, y, z]) => {
    const l = new THREE.PointLight("#ffb765", 200, 55, 1.7); l.position.set(x, y, z); return l;
  });
  group.add(proxy, halo, ...lights);
  return { group, proxy, halo, lamp: M.lamp, led: M.led, warm: M.wood, sign, lights };
}

function cityMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...env, uFog: { value: 0.0015 } },
    vertexShader: `varying vec3 vW,vN,vC; varying float vS,vTop; varying vec2 vLoc,vHalf;
    void main(){ vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; vN=normal; vC=instanceColor;
      vec2 sz=vec2(instanceMatrix[0].x,instanceMatrix[2].z);
      vS=fract(instanceMatrix[3].x*.0713+instanceMatrix[3].z*.0317); vTop=instanceMatrix[3].y+instanceMatrix[1].y*.5;
      vLoc=position.xz*sz; vHalf=sz*.5; gl_Position=projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `varying vec3 vW,vN,vC; varying float vS,vTop; varying vec2 vLoc,vHalf; uniform float uFog; ${SKY_GLSL}
    float band(float x,float h,float a){ return smoothstep(h+a,h-a,abs(x)); }
    void main(){
      vec2 vEdge=vHalf-abs(vLoc);
      float day=1.-uNight; float dist=length(vW-cameraPosition); vec3 V=(vW-cameraPosition)/dist;
      vec3 amb=uAmb*(.55+.25*vN.y)+vec3(.004,.005,.008);
      amb*=mix(.45,1.,smoothstep(0.,16.,vW.y));
      float sunL=max(dot(vN,uSunDir),0.);
      float stain=.88+.2*noise(vec2(vW.x+vW.z,vW.y*.35)*.3);
      vec3 base=vC*stain; float gloss=0.;
      vec3 c;
      if(vN.y>.5){ // roof: gravel inside a parapet
        float e=min(vEdge.x,vEdge.y);
        base=mix(vec3(.2,.2,.2)*(.8+.4*noise(vW.xz*.9)),vC*.8,smoothstep(.75,.6,e));
        c=base*(amb*(e<.6?1.:.55+.45*smoothstep(.6,3.,e))+uSunCol*sunL*.85);
      } else {
        bool side=abs(vN.x)>.5; float u=side?vW.z:vW.x, ue=side?vEdge.y:vEdge.x;
        float kind=floor(vS*4.), fh=3.4; vec2 md=vec2(kind==2.?1.5:kind==1.?6.:2.2+fract(vS*31.)*1.4,fh);
        vec2 g=vec2(u,vW.y-4.6)/md, id=floor(g), f=fract(g)-.5, a=clamp(fwidth(g)*.7,.004,.5);
        vec2 hw=kind==0.?vec2(.27,.31):kind==1.?vec2(.485,.27):kind==2.?vec2(.465,.42):vec2(.33,.44);
        float w=band(f.x,hw.x,a.x)*band(f.y,hw.y,a.y);
        float body=smoothstep(.9,1.3,ue)*step(vW.y,vTop-1.4)*step(4.6,vW.y);
        w*=body;
        // reveal shade at window heads and thin floor lines
        base*=1.-.35*band(f.y-.42,.03,a.y)*body*step(kind,2.5);
        base*=1.+.12*step(vTop-1.1,vW.y);
        c=base*(amb+uSunCol*sunL*.85);
        float far=clamp(max(a.x,a.y)*2.6-.5,0.,1.);
        float h=hash2(id+floor(vS*900.)+vN.xz*17.), row=hash2(vec2(id.y,floor(vS*700.)));
        vec3 r=reflect(V,vN); float F=.12+.88*pow(1.-max(dot(-V,vN),0.),5.);
        vec3 sky=mix(uAmb*1.05,uTop,sqrt(clamp(abs(r.y),0.,1.))*.7)*mix(.55,1.,smoothstep(6.,45.,vW.y));
        vec3 glass=mix(vec3(.035,.045,.055)*(day+.08)+vC*.05*day,sky,F*1.6+.1)+uSunCol*pow(max(dot(r,uSunDir),0.),300.)*3.;
        glass*=.85+.3*fract(h*13.);
        float on=step(1.-(.2+.28*step(.72,row))*uNight-.015,h); on=mix(on,.22*uNight,far);
        vec3 warm=mix(vec3(1.,.56,.24),vec3(.95,.85,.66),fract(h*57.));
        glass+=on*warm*(.1+.42*fract(h*31.))*mix(1.,.6+.8*(f.y+.5),1.-far)*uNight;
        c=mix(c,glass,w);
        // shopfronts
        if(vW.y<4.2&&vTop>8.){ float s=fract(u/5.2)-.5,sa=fwidth(u/5.2); float sh=hash2(vec2(floor(u/5.2),vS*77.));
          float m=band(s,.44,sa)*step(.5,vW.y)*step(vW.y,3.4)*smoothstep(.9,1.3,ue);
          vec3 shop=mix(sky*.35,mix(vec3(1.,.6,.28),vec3(.95,.9,.8),fract(sh*9.))*(.25+.5*sh),mix(.12,.85,uNight));
          c=mix(c,shop,m); }
      }
      float fg=1.-exp(-pow(dist*uFog,2.));
      vec3 haze=mix(uAmb,uHorizon,.3+.3*pow(max(dot(V,uSunDir),0.),6.));
      c=mix(c,haze,fg*.9*mix(1.,.72,smoothstep(20.,110.,vW.y)));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
  });
}

function city() {
  const r = rng(4242), group = new THREE.Group();
  const buildings = [], blocks = [], lawns = [], trees = [], lamps = [], marks = [];
  const facades = ["#b9b2a6", "#9b9488", "#a47860", "#c4beb4", "#7f8488", "#8f6f5c", "#adb0ae", "#d0c8b8"];
  // Keep the view from the overview camera to the lobby open
  const inSightline = (x, z) => z > 28 && z < 185 && Math.abs(x - (-4 + (74 * (z - 15)) / 235)) < 25;
  const addTree = (x, z, k = 1) => inSightline(x, z) || trees.push({ x, y: 0.15, z, sx: (1 + r() * 0.5) * k, sy: (1 + r() * 0.6) * k, sz: (1 + r() * 0.5) * k, ry: r() * 6.28 });

  for (let i = -RINGS; i <= RINGS; i++) for (let j = -RINGS; j <= RINGS; j++) {
    const cx = i * PITCH, cz = zOf(j), home = !i && !j, park = PARK.has(`${i},${j}`);
    blocks.push({ x: cx, y: 0.07, z: cz, sx: BLOCK, sy: 0.16, sz: BLOCK });
    const ring = Math.hypot(cx, cz);
    // Street trees and lamps line the closest blocks
    if (ring < 260 && !park) for (let k = -3; k <= 3; k++) {
      const p = k * 11.5;
      if (home && Math.abs(k) < 2) continue;
      addTree(cx + p, cz + 37.5, 0.8); addTree(cx + p, cz - 37.5, 0.8);
      addTree(cx + 37.5, cz + p, 0.8); addTree(cx - 37.5, cz + p, 0.8);
    }
    if (ring < 260) for (const s of [-1, 1]) for (const k of [-28.7, -5.7, 17.2]) {
      lamps.push({ x: cx + k, y: 0.1, z: cz + s * 39, ry: s > 0 ? 0 : Math.PI });
      lamps.push({ x: cx + s * 39, y: 0.1, z: cz + k, ry: s > 0 ? Math.PI / 2 : -Math.PI / 2 });
    }
    if (home) continue;
    if (park) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) lawns.push({ x: cx + sx * 19.5, y: 0.17, z: cz + sz * 19.5, sx: 34, sy: 0.12, sz: 34 });
      for (let k = 0; k < 34; k++) {
        const x = (r() < 0.5 ? -1 : 1) * (5 + r() * 30), z = (r() < 0.5 ? -1 : 1) * (5 + r() * 30);
        addTree(cx + x, cz + z, 1.05);
      }
      continue;
    }
    const cap = ring < 160 ? 14 : ring < 300 ? 26 : j < 0 ? 78 : 40;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const w = 24 + r() * 8, d = 24 + r() * 8, h = 11 + Math.pow(r(), 1.7) * cap;
      const x = cx + sx * 17, z = cz + sz * 17, color = facades[(r() * facades.length) | 0];
      buildings.push({ x, y: h / 2, z, sx: w, sy: h, sz: d, color });
      if (h > 34) buildings.push({ x, y: h + 5, z, sx: w * 0.66, sy: 10, sz: d * 0.66, color });
      else buildings.push({ x: x + r() * 5, y: h + 1.3, z: z + r() * 5, sx: 6 + r() * 5, sy: 2.6, sz: 5 + r() * 4, color: "#85868a" });
    }
  }
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const pave = canvasTexture(256, 256, (c) => {
    c.fillStyle = "#aaa69e"; c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 130; i++) {
      const v = 160 + r() * 16; c.fillStyle = `rgb(${v},${v - 3},${v - 10})`;
      c.fillRect((i % 8) * 32 + 1, ((i / 8) | 0) * 32 + 1, 30, 30);
    }
  });
  pave.wrapS = pave.wrapT = THREE.RepeatWrapping; pave.repeat.set(13, 13);
  group.add(instanced(unit, cityMaterial(), buildings, false));
  group.add(instanced(unit, std("#ffffff", 0.9, 0, { map: pave }), blocks));
  group.add(instanced(unit, std("#5c7042", 1), lawns));

  const tar = canvasTexture(512, 512, (c) => {
    c.fillStyle = "#8b8b8d"; c.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 26; i++) { // worn and patched areas
      const x = r() * 512, y = r() * 512, q = 40 + r() * 110, g = c.createRadialGradient(x, y, 0, x, y, q), v = r() < 0.5 ? 0 : 255;
      g.addColorStop(0, `rgba(${v},${v},${v},.09)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`); c.fillStyle = g; c.fillRect(0, 0, 512, 512);
    }
    for (let i = 0; i < 26000; i++) { const v = r() * 255; c.fillStyle = `rgba(${v},${v},${v},.13)`; c.fillRect(r() * 512, r() * 512, 1.6, 1.6); }
    c.strokeStyle = "rgba(20,20,22,.35)"; c.lineWidth = 1.3;
    for (let i = 0; i < 7; i++) { let x = r() * 512, y = r() * 512; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 14; k++) c.lineTo((x += (r() - 0.5) * 34), (y += r() * 16)); c.stroke(); }
  });
  tar.wrapS = tar.wrapT = THREE.RepeatWrapping; tar.repeat.set(220, 220);
  const roadMat = std("#75777b", 0.85, 0, { map: tar });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), roadMat);
  road.rotation.x = -Math.PI / 2; road.receiveShadow = true;
  group.add(road);
  const nearCross = (v, centres, m) => centres.some((c) => Math.abs(v - c) < m);
  const xs = [], zs = [];
  for (let i = -3; i < 3; i++) { xs.push(i * PITCH + PITCH / 2); zs.push(streetZ(i)); }
  for (const x of xs) for (let p = -290; p < 310; p += 6) if (!nearCross(p, zs, p > 30 && p < 90 ? 24 : 14)) marks.push({ x, y: 0.02, z: p, sx: 0.16, sy: 0.02, sz: 2.6 });
  for (const z of zs) {
    const wide = z === streetZ(0);
    for (const off of wide ? [-13.5, -10, -6.5, -3, 3, 6.5, 10, 13.5] : [0]) for (let p = -290; p < 290; p += 6)
      if (!nearCross(p, xs, 15)) marks.push({ x: p, y: 0.02, z: z + off, sx: Math.abs(off) === 3 ? 6 : 2.6, sy: 0.02, sz: 0.15 });
    const half = wide ? 18 : 8;
    for (const x of xs) for (const s of [-1, 1]) {
      for (let k = -4; k <= 4; k++) marks.push({ x: x + k * 1.9, y: 0.02, z: z + s * (half + 4), sx: 0.7, sy: 0.02, sz: 3 });
      for (let k = -half + 1; k < half; k += 1.9) marks.push({ x: x + s * 12.2, y: 0.02, z: z + k, sx: 3, sy: 0.02, sz: 0.7 });
    }
  }
  group.add(instanced(unit, std("#d6d4cc", 0.9), marks, false));

  // Trees: a dark core wrapped in leaf cards that share the crown's normals
  const leafTex = canvasTexture(128, 128, (c) => {
    for (let i = 0; i < 130; i++) {
      const v = r(); c.fillStyle = `rgb(${175 + v * 55},${190 + v * 50},${130 + v * 45})`;
      c.save(); c.translate(20 + r() * 88, 20 + r() * 88); c.rotate(r() * 6.3); c.beginPath(); c.ellipse(0, 0, 11, 4.4, 0, 0, 6.3); c.fill(); c.restore();
    }
  });
  const cards = [], n3 = new THREE.Vector3();
  for (let k = 0; k < 330; k++) {
    const lobe = k % 7, la = lobe * 1.05, ox = lobe ? Math.cos(la) * (1.1 + (lobe % 3) * 0.3) : 0, oz = lobe ? Math.sin(la) * (1.1 + (lobe % 2) * 0.35) : 0, oy = lobe ? 4.5 + (lobe % 3) * 0.75 : 6.5;
    const y = r() * 2 - 1, a2 = r() * 6.283, q = Math.sqrt(1 - y * y), rad = 0.75 + r() * 0.75;
    n3.set(Math.cos(a2) * q, y, Math.sin(a2) * q);
    const g = new THREE.PlaneGeometry(1.15, 1.15).rotateX(r() * 3).rotateY(r() * 6.3);
    g.translate(ox + n3.x * rad, oy + n3.y * rad * 0.85, oz + n3.z * rad);
    const nn = new THREE.Vector3(ox + n3.x, n3.y + (oy - 4.6), oz + n3.z).normalize();
    for (let v = 0; v < 4; v++) g.attributes.normal.setXYZ(v, nn.x, nn.y, nn.z);
    // Darker inside and underneath, lighter at the sunlit tips
    const shade = (0.42 + 0.58 * clamp((oy + n3.y * rad - 3.4) / 4)) * (0.6 + 0.4 * ((rad - 0.75) / 0.75)) * (0.88 + r() * 0.24);
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(12).fill(shade), 3));
    cards.push(g);
  }
  const leafMat = std("#ffffff", 1, 0, { map: leafTex, alphaTest: 0.4, alphaToCoverage: true, envMapIntensity: 0.7, side: THREE.DoubleSide, vertexColors: true, emissive: "#c8862e", emissiveMap: leafTex, emissiveIntensity: 0 });
  leafMat.onBeforeCompile = (sh) => { // keep card normals facing out on both sides
    sh.fragmentShader = sh.fragmentShader.replace("#include <normal_fragment_begin>", "vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;");
  };
  const tints = ["#6f9a3c", "#80a548", "#5f8c3a", "#93ab4e"];
  // Distant trees use a third of the cards, each drawn larger
  const tinted = trees.map((t, i) => ({ ...t, color: tints[i % 4] }));
  const isNear = (t) => (Math.hypot(t.x, t.z) < 75 || (t.z > 80 && Math.abs(t.x) < 145));
  const bigger = cards.filter((_, i) => i % 3 === 0).map((g) => {
    const c = g.clone(), p = c.attributes.position, m = new THREE.Vector3();
    for (let v = 0; v < 4; v++) m.add(n3.fromBufferAttribute(p, v));
    m.multiplyScalar(0.25);
    for (let v = 0; v < 4; v++) p.setXYZ(v, ...n3.fromBufferAttribute(p, v).sub(m).multiplyScalar(1.6).add(m));
    return c;
  });
  const leaves = new THREE.Group();
  leaves.add(instanced(mergeGeometries(cards), leafMat, tinted.filter(isNear)), instanced(mergeGeometries(bigger), leafMat, tinted.filter((t) => !isNear(t))));
  leaves.children.forEach((m) => { m.receiveShadow = false; });
  group.add(leaves);
  group.add(instanced(new THREE.IcosahedronGeometry(1.2, 1).scale(1, 0.85, 1).translate(0, 5.1, 0), std("#22351a", 1), trees));
  group.add(instanced(new THREE.CylinderGeometry(0.11, 0.2, 4.4, 7).translate(0, 2.2, 0), std("#5b4a3a", 1), trees));

  // Street lamps with a pool of light on the pavement
  const pole = mergeGeometries([
    new THREE.CylinderGeometry(0.06, 0.1, 7, 8).translate(0, 3.5, 0),
    new THREE.BoxGeometry(0.08, 0.08, 1.8).translate(0, 7, 0.8)]);
  group.add(instanced(pole, std("#34373a", 0.5, 0.5), lamps));
  const lampHead = std("#dddddd", 0.6, 0, { emissive: "#ffc98a", emissiveIntensity: 0 });
  group.add(instanced(new THREE.BoxGeometry(0.28, 0.07, 0.8).translate(0, 6.95, 1.5), lampHead, lamps, false));
  const glow = canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,190,120,1)"); g.addColorStop(0.4, "rgba(255,170,100,.35)"); g.addColorStop(1, "rgba(255,160,90,0)");
    c.fillStyle = g; c.fillRect(0, 0, 128, 128);
  });
  const pool = new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  group.add(instanced(new THREE.PlaneGeometry(17, 17).rotateX(-Math.PI / 2).translate(0, 0.14, 1.5), pool, lamps, false));

  // Plaza: clipped hedges, palms-in-planters scale trees and low bollard lights
  const M = { stone: std("#6d6c6b", 0.8), green: std("#3f6428", 1), light: std("#fff", 1, 0, { emissive: "#ffb54d", emissiveIntensity: 1 }) };
  const b = new Batch(M);
  for (const s of [-1, 1]) for (const x of [14, 27]) {
    b.box("stone", 10, 0.5, 4, s * x - 3, 0.38, 27); b.box("light", 10, 0.05, 0.05, s * x - 3, 0.52, 29.03);
    for (let k = 0; k < 44; k++) b.add("green", new THREE.IcosahedronGeometry(0.5 + r() * 0.35, 1), s * x - 7.4 + r() * 8.8, 0.8 + r() * 0.25, 25.6 + r() * 2.8);
  }
  for (let x = -36; x <= 32; x += 4) if (Math.abs(x) > 5) { b.box("stone", 0.16, 0.8, 0.16, x, 0.5, 35); b.box("light", 0.18, 0.12, 0.18, x, 0.95, 35); }
  group.add(b.build());

  const wet = createWetRoad([leaves]); // leaves are costly and add little to a reflection
  group.add(wet);
  return { group, lampHead, pool, wet, leafMat, bollard: M.light };
}

/* Cars and pedestrians on fixed routes */
function traffic() {
  const r = rng(77), group = new THREE.Group();
  const CARS = 110, WALKERS = 46;
  const paints = ["#d9dadb", "#26282b", "#8d9296", "#5d1f1c", "#24364d", "#b9b4a8", "#3d4144"];
  const cars = Array.from({ length: CARS }, () => {
    const dir = r() < 0.5 ? 1 : -1;
    const axis = r() < 0.55, st = r() < 0.4 ? 0 : (r() * 6 | 0) - 3, inner = r() < 0.5;
    const lane = axis ? streetZ(st) + dir * (st === 0 ? (inner ? 4.8 : 11.8) : inner ? 2.3 : 5.6) : st * PITCH + PITCH / 2 + dir * (inner ? 2.3 : 5.6);
    return { axis, dir, lane, p: r() * 600, v: 8 + r() * 4, color: paints[(r() * paints.length) | 0] };
  });
  // Same speed within a lane keeps cars from driving through each other
  const lanes = {};
  cars.forEach((c) => { const k = `${c.axis}${c.lane}`; (lanes[k] ||= []).push(c); });
  Object.values(lanes).forEach((l) => l.forEach((c, i) => { c.v = l[0].v; c.p = l[0].p + (i * 600) / l.length; }));
  const zero = cars.map((c) => ({ x: 0, y: 0, z: 0, color: c.color }));
  // Saloon profile, drawn side-on and extruded across the width
  const profile = (pts, w, bevel) => {
    const s = new THREE.Shape(); s.moveTo(...pts[0]); s.splineThru(pts.slice(1).map((p) => new THREE.Vector2(...p))); s.closePath();
    return new THREE.ExtrudeGeometry(s, { depth: w - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1, curveSegments: 3 })
      .translate(0, 0, -(w - bevel * 2) / 2).rotateY(-Math.PI / 2);
  };
  const box = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).toNonIndexed().translate(x, y, z);
  const body = mergeGeometries([
    profile([[-2.12, 0.36], [-2.2, 0.62], [-2.08, 0.88], [-1.5, 0.96], [0, 0.95], [1, 0.93], [1.75, 0.82], [2.14, 0.66], [2.16, 0.4], [2.05, 0.32]], 1.84, 0.09),
    profile([[-1.12, 1.37], [-0.6, 1.45], [0, 1.44], [0.3, 1.38], [-0.4, 1.36]], 1.4, 0.05)]);
  const wheel = (x, z) => new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).toNonIndexed().rotateZ(Math.PI / 2).translate(x, 0.34, z);
  const cabin = mergeGeometries([
    profile([[-1.85, 0.93], [-1.5, 1.18], [-1.1, 1.36], [0.28, 1.37], [0.75, 1.15], [1.12, 0.92]], 1.56, 0.12),
    wheel(-0.84, 1.36), wheel(0.84, 1.36), wheel(-0.84, -1.32), wheel(0.84, -1.32), box(1.5, 0.16, 0.08, 0, 0.48, 2.2), box(1.6, 0.14, 0.08, 0, 0.42, -2.2)]);
  const white = new THREE.MeshBasicMaterial({ color: "#fff0d8" }), red = new THREE.MeshBasicMaterial({ color: "#c01a10" });
  const pair = (z) => mergeGeometries([-0.62, 0.62].map((x) => new THREE.BoxGeometry(0.36, 0.15, 0.06).translate(x, 0.7, z)));
  const beam = new THREE.PlaneGeometry(3.4, 10).rotateX(-Math.PI / 2).translate(0, 0.05, 7);
  const beamTex = canvasTexture(64, 128, (c) => {
    const g = c.createRadialGradient(32, 90, 2, 32, 64, 60);
    g.addColorStop(0, "rgba(255,235,200,.8)"); g.addColorStop(1, "rgba(255,235,200,0)");
    c.fillStyle = g; c.fillRect(0, 0, 64, 128);
  });
  const beamMat = new THREE.MeshBasicMaterial({ map: beamTex, transparent: true, depthWrite: false, opacity: 0, blending: THREE.AdditiveBlending });
  const carMeshes = [instanced(body, std("#ffffff", 0.28, 0.45), zero), instanced(cabin, std("#0e1114", 0.12, 0.5), cars.map(() => ({ x: 0, y: 0, z: 0 }))),
    ...[[pair(2.15), white], [pair(-2.2), red], [beam, beamMat]].map(([g, m]) => instanced(g, m, cars.map(() => ({ x: 0, y: 0, z: 0 })), false))];

  const walkers = Array.from({ length: WALKERS }, (_, i) => {
    const side = r() < 0.5 ? 1 : -1;
    return { side, row: i < 32 ? 31 + r() * 3 : 84 + r() * 3, p: r() * 76, v: 1.1 + r() * 0.5, color: ["#2e3b4a", "#6d4c3f", "#a8a297", "#23262a", "#58684f"][i % 5] };
  });
  const person = mergeGeometries([
    new THREE.CapsuleGeometry(0.19, 0.5, 4, 10).translate(0, 1.13, 0), new THREE.SphereGeometry(0.115, 12, 10).translate(0, 1.62, 0),
    new THREE.CylinderGeometry(0.09, 0.06, 0.85, 8).translate(-0.09, 0.43, 0.1), new THREE.CylinderGeometry(0.09, 0.06, 0.85, 8).translate(0.09, 0.43, -0.1)]);
  const walkMesh = instanced(person, std("#ffffff", 0.9), walkers.map((w) => ({ x: 0, y: 0, z: 0, color: w.color })));
  // Up close, the pavement fills with real people instead of distant figures
  const crowd = walkers.filter((w) => w.row < 40).slice(0, 18).map((w, i) => {
    const ends = [[-38, w.row], [38, w.row]];
    const o = createPerson({ model: i * 5, phase: i * 2.37 + 0.4, act: "walk" }, { x: 0, z: w.row, pose: "walk", path: w.side > 0 ? ends : ends.reverse() });
    o.root.position.y = 0.15; o.root.visible = false;
    group.add(o.root);
    return o;
  });
  group.add(...carMeshes, walkMesh);
  const o = new THREE.Object3D();
  return {
    group, beamMat, white, red,
    update(dt, hour, time, near) {
      crowd.forEach((c, i) => { c.root.visible = near && i / crowd.length < (hour < 5.5 ? 0.15 : hour < 21 ? 1 : 0.5); if (c.root.visible) c.update(time, dt); });
      walkMesh.visible = !near;
      const density = hour < 5.5 ? 0.18 : hour < 22 ? 1 : 0.45;
      cars.forEach((c, i) => {
        c.p = (c.p + c.v * dt) % 600;
        const a = (c.p - 300) * c.dir;
        o.position.set(c.axis ? a : c.lane, 0, c.axis ? c.lane : a);
        o.rotation.y = c.axis ? (c.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : c.dir > 0 ? 0 : Math.PI;
        o.scale.setScalar(i / CARS < density ? 1 : 0);
        o.updateMatrix();
        carMeshes.forEach((m) => m.setMatrixAt(i, o.matrix));
      });
      carMeshes.forEach((m) => { m.instanceMatrix.needsUpdate = true; });
      walkers.forEach((w, i) => {
        w.p = (w.p + w.v * dt) % 76;
        o.position.set((w.p - 38) * w.side, 0.15 + Math.abs(Math.sin(w.p * 4)) * 0.03, w.row);
        o.rotation.y = (w.side * Math.PI) / 2;
        o.scale.setScalar(i / WALKERS < density ? 1 : 0);
        o.updateMatrix();
        walkMesh.setMatrixAt(i, o.matrix);
      });
      walkMesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function createExterior() {
  const t = tower(), c = city(), v = traffic();
  const group = new THREE.Group();
  group.add(t.group, c.group, v.group);
  return {
    group, shadowProxy: t.proxy, wet: c.wet,
    update(hour, dt, time, inLobby, near) {
      const n = env.uNight.value;
      v.update(dt, hour, time, near);
      const blink = 0.35 + 0.65 * Math.max(0, Math.sin(time * 2.4));
      t.halo.material.opacity = blink; t.halo.scale.setScalar(5 + blink * 4);
      t.led.emissiveIntensity = 1.5 + n * 1.3;
      t.lamp.emissiveIntensity = 1.5 + n * 0.5;
      t.warm.emissiveIntensity = inLobby ? 0.1 : 0.4 + n * 0.2;
      t.sign.color.setScalar(1 + n * 0.25);
      t.lights.forEach((l) => { l.intensity = inLobby ? 28 : 50 + n * 130; });
      c.lampHead.emissiveIntensity = n * 6;
      c.leafMat.emissiveIntensity = n * 0.035; // street light caught in the leaves
      c.pool.opacity = n * 0.4;
      c.wet.material.uniforms.uWet.value = 0.22 + 0.55 * (1 - clamp(env.uSunDir.value.y * 2.2));
      c.bollard.emissiveIntensity = 0.4 + n * 3;
      v.beamMat.opacity = n * 0.4;
      v.white.color.setRGB(0.5 + n * 2, 0.47 + n * 1.8, 0.42 + n * 1.5);
      v.red.color.setRGB(0.25 + n * 1.1, 0.02, 0.01);
    },
  };
}
