import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { RectAreaLightUniformsLib } from "three/addons/lights/RectAreaLightUniformsLib.js";
import { ContactShadePass } from "./finish";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { clamp, DIM, ROOF_Y, suiteAt } from "../building";
import { createSky, env, updateEnv } from "./sky";
import { createFacade } from "./facade";
import { createExterior } from "./exterior";
import { createInterior } from "./interior";
import { preloadPeople } from "./people";
import { preloadSurfaces, settled } from "./surfaces";
import { createPhotoView } from "./photo";
import { createVR } from "./vr";
import { createHall, createLobby } from "./rooms";
import { canStand, nearestSpot, route, suitePlace } from "../places";

const VIEWS = {
  overview: { pos: [70, 19, 250], target: [-4, 53, 0] },
  street: { pos: [24, 2.4, 66], target: [-4, 19, 0] },
  roof: { pos: [46, 146, 74], target: [-2, 104, 0] },
  orbit: { pos: [120, 92, 205], target: [-4, 56, 0] },
};
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* Owns the renderer and frame loop. React talks to it through the returned
   methods and never re-renders per frame. */
export function createWorld(canvas, { onHover, onSelect, onTick, onFade, onDoll, onPhotoClick, onVREnd }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xffffff, 0.0006);
  const pmrem = new THREE.PMREMGenerator(renderer);
  RectAreaLightUniformsLib.init();
  const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04);
  // Metal, glass and paint outside reflect the actual sky, refreshed as it changes
  const skyScene = new THREE.Scene();
  skyScene.add(createSky(true));
  let skyEnv = null, skyHour = -99, skyAt = 0;
  function refreshSky(hour, now) {
    if (skyEnv && (Math.abs(hour - skyHour) < 0.08 || now - skyAt < 400)) return;
    skyHour = hour; skyAt = now;
    const next = pmrem.fromScene(skyScene, 0, 0.1, 10);
    skyEnv?.dispose(); skyEnv = next;
  }

  /* Rooms are lit by what surrounds them: a small panorama is taken from the
     middle of the room, one side per frame, and used as its light and reflections. */
  const panoRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
  const pano = new THREE.CubeCamera(0.1, 1500, panoRT);
  scene.add(pano);
  let ownEnv = null, side = -1, panoHour = -99, panoAge = 0;
  function takeSide(i) {
    const was = renderer.getRenderTarget();
    scene.environment = (ownEnv ?? roomEnv).texture;
    renderer.setRenderTarget(panoRT, i);
    renderer.clear();
    renderer.render(scene, pano.children[i]);
    renderer.setRenderTarget(was);
  }
  function finishPano() { const next = pmrem.fromCubemap(panoRT.texture); ownEnv?.dispose(); ownEnv = next; }
  function stepPano(hour, dt) {
    panoAge += dt;
    if (doll) { side = -1; return; }
    if (side < 0) { if (Math.abs(hour - panoHour) < 0.12 && panoAge > 6) return; if (panoAge < 0.5) return; side = 0; panoHour = hour; if (panoAge > 6) panoAge = 6; }
    if (pano.coordinateSystem !== renderer.coordinateSystem) { pano.coordinateSystem = renderer.coordinateSystem; pano.updateCoordinateSystem(); }
    const o = place.origin, z = place.kind === "lobby" ? 8 : place.kind === "hall" ? 1.9 : 6;
    pano.position.set(o.x, o.y + (place.kind === "lobby" ? 2.6 : 1.7), o.z + place.sg * z);
    pano.updateMatrixWorld(true);
    ring.visible &&= side > 5;
    takeSide(side++);
    if (side > 5) { side = -1; finishPano(); if (panoAge < 6) panoAge = Math.max(0, panoAge - 1); }
  }

  const camera = new THREE.PerspectiveCamera(37, 1, 0.5, 2500);
  const controls = new OrbitControls(camera, canvas);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.07, enablePan: false, minDistance: 45, maxDistance: 240, rotateSpeed: 0.55, zoomSpeed: 0.7 });

  // Bloom gives the sign, light lines and windows their glow
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
  const composer = new EffectComposer(renderer, target);
  // The scene is drawn into renderTarget2. The other only holds finished pixels, and
  // headset browsers empty a multisampled buffer before bloom can add to it.
  composer.renderTarget1.samples = 0;
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.3, 0.55, 1);
  composer.addPass(new RenderPass(scene, camera));
  const contact = new ContactShadePass(camera);
  composer.addPass(contact);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const sky = createSky(), facade = createFacade(), exterior = createExterior();
  const sun = new THREE.DirectionalLight("#fff", 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  const hemi = new THREE.HemisphereLight("#fff", "#8a8172", 1);
  scene.add(sky, facade.group, exterior.group, sun, sun.target, hemi);

  const state = { hour: 18.3, playing: !reduced(), rate: 24 / 240, live: false, view: "overview" };
  let interior = null, place = null, doll = null, wanted = null, flight = null, timer = 0;
  let planDot = null, stroll = null, startPose = null, exitView = null, markers = [];
  const look = { yaw: 0, pitch: 0, x: 0, z: 0, keys: new Set() };

  function setShadowBox(half, far, normalBias) {
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far });
    sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.normalBias = normalBias;
  }
  setShadowBox(135, 520, 0.25);

  function fly(pos, target, seconds, done) {
    if (reduced()) seconds = 0.001;
    flight = { p0: camera.position.clone(), t0: controls.target.clone(), p1: new THREE.Vector3(...pos), t1: new THREE.Vector3(...target), t: 0, s: seconds, done };
    controls.enabled = false;
  }
  function setView(name, seconds = 1.6) {
    state.view = name;
    controls.autoRotate = name === "orbit";
    controls.autoRotateSpeed = 0.7;
    const v = VIEWS[name];
    // Narrow windows need to stand further back to fit the tower
    const k = name === "overview" ? clamp(0.42 / camera.aspect, 1, 1.2) : 1;
    controls.minDistance = name === "overview" ? 60 : 20;
    controls.maxDistance = name === "street" ? 75 : 320;
    controls.maxPolarAngle = name === "street" ? 1.95 : 1.78;
    // On phones the controls cover the bottom of the view, so lift the tower
    const lift = name === "overview" && camera.aspect < 0.95 ? 13 : 0;
    fly(v.pos.map((p, i) => v.target[i] + (p - v.target[i]) * k), [v.target[0], v.target[1] - lift, v.target[2]], seconds, () => { controls.enabled = true; });
  }

  const build = (p) => (p.kind === "suite" ? createInterior(p.suite) : p.kind === "hall" ? createHall(p.floor) : createLobby());
  function mount(p) {
    if (interior) { scene.remove(interior.group); interior.dispose(); }
    controls.autoRotate = false;
    setDoll(false);
    place = p;
    interior = build(p);
    interior.group.position.set(p.origin.x, p.origin.y, p.origin.z);
    scene.add(interior.group, ring);
    ownEnv?.dispose(); ownEnv = null; side = -1; panoHour = -99; panoAge = 0;
    exterior.shadowProxy.visible = p.kind === "lobby";
    setShadowBox(p.kind === "suite" ? 12 : 24, 80, 0.06);
    stroll = null;
    Object.assign(look, startPose ?? pose(p.start));
    startPose = null;
    if (photo) { photo = null; photos.clear(); }
    vr.face(look.yaw + (p.sg < 0 ? Math.PI : 0));
    camera.near = 0.05; camera.fov = camera.aspect < 1 ? 78 : 62; camera.updateProjectionMatrix();
    controls.enabled = false; flight = null;
  }
  function leave() {
    if (!interior) return;
    const p = place, o = p.origin, sg = p.sg, view = exitView ?? (p.kind === "lobby" ? "street" : null);
    setDoll(false);
    photo = null; asked = null; photos.clear();
    scene.remove(interior.group, ring); interior.dispose(); interior = null; place = null; exitView = null;
    exterior.shadowProxy.visible = true;
    setShadowBox(135, 520, 0.25);
    camera.near = 0.5; camera.fov = 37; camera.updateProjectionMatrix();
    if (view) { camera.position.set(...VIEWS[view].pos); controls.target.set(...VIEWS[view].target); setView(view, 0.001); return; }
    camera.position.set(o.x * 1.1, o.y + 5, sg * 45);
    controls.target.set(o.x, o.y + 1.5, 0);
    if (sg > 0) return setView("overview", 1.8);
    controls.minDistance = 60; controls.maxDistance = 320; controls.maxPolarAngle = 1.78;
    fly([70, 75, -250], [-4, 53, 0], 1.8, () => { controls.enabled = true; });
  }
  /* Dollhouse: the suite on its own with the ceiling off, seen from above */
  function setDoll(on) {
    if (on === !!doll || (on && (!interior || place.kind === "lobby"))) return;
    doll = on ? { yaw: place.kind === "hall" ? 0.15 : 0.5, d: (place.kind === "hall" ? 34 : 19) * clamp(1.15 / camera.aspect, 1, 1.5) } : null;
    interior?.setOpen(on);
    exterior.group.visible = facade.group.visible = sky.visible = !on;
    scene.background = on ? new THREE.Color("#14181f") : null;
    stroll = null;
  }
  /* Real photos: stand where the camera stood and look around the picture */
  const photos = createPhotoView(renderer);
  let photo = null, asked = null, normalFov = 62;
  async function setPhoto(p, shot, { keepView } = {}) {
    const waiting = asked && photo?.id !== asked.shot.id;
    asked = shot ? { p, shot } : null;
    if (!shot) { if (waiting && place) onFade(false); if (photo) { photo = null; photos.clear(); camera.fov = normalFov; camera.updateProjectionMatrix(); } return; }
    if (photo?.id === shot.id && place === p) { photo = shot; photos.turn(shot); return; } // only turned or relabelled
    const mine = asked, hadPhoto = !!photo;
    onFade(true);
    let tex;
    try { tex = await photos.load(shot); } catch (e) { console.error("Could not open the photo", e); if (asked === mine) onFade(false); return; }
    while (alive && asked === mine && place !== p) await new Promise((r) => setTimeout(r, 60)); // still on the way there
    if (!alive || asked !== mine) { tex.dispose(); return; }
    setDoll(false); stroll = null; ring.visible = false;
    if (!hadPhoto) normalFov = camera.fov;
    photo = shot; photos.show(shot, tex);
    camera.fov = shot.tall < 180 ? Math.min(normalFov, shot.tall * 0.86) : normalFov; camera.updateProjectionMatrix();
    look.x = shot.x; look.z = shot.z;
    if (!keepView || shot.wide < 360) { look.yaw = shot.yaw; look.pitch = 0; }
    vr.face(look.yaw + (p.sg < 0 ? Math.PI : 0));
    onFade(false);
  }
  const vrFloor = new THREE.Vector3();
  const vr = createVR(renderer, camera, {
    floorHit(r) {
      if (!place || photo) return null;
      floorPlane.constant = -place.origin.y;
      return r.intersectPlane(floorPlane, spotHit) ? spotOn(spotHit) : null;
    },
    onMove([x, z]) { look.x = x; look.z = z; },
    onEnd() { resize(); onVREnd(); },
  });
  const pose = ({ x, z, yaw, pitch }) => ({ x, z, yaw, pitch });
  let fades = 0, alive = true;
  function fadeThen(fn) {
    onFade(true);
    clearTimeout(timer);
    timer = setTimeout(async () => {
      fn();
      const turn = (fades += 1), late = performance.now();
      await settled(12000);
      if (turn !== fades || !alive) return;
      if (performance.now() - late > 60) { side = -1; panoHour = -99; panoAge = 0; } // relight with the finished materials
      requestAnimationFrame(() => onFade(false));
    }, 220);
  }
  /* Walk to a spot, round the furniture. Without a yaw, end up facing the way you walked. */
  function goTo(z) {
    if (!interior || photo) return;
    if (vr.on) { look.x = z.x; look.z = z.z; if (z.yaw !== undefined) vr.face(z.yaw + (place.sg < 0 ? Math.PI : 0)); return; } // a glide would be uncomfortable in a headset
    setDoll(false);
    const pts = route(place, [look.x, look.z], [z.x, z.z]);
    const legs = pts.slice(1).map((b, i) => ({ a: pts[i], b, l: Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1]) })).filter((g) => g.l > 0.02);
    const len = legs.reduce((n, g) => n + g.l, 0);
    stroll = { legs, len, d: 0, t: 0, s: reduced() ? 0.001 : clamp(len / 2.6, 0.7, 4), yaw: z.yaw, pitch: z.pitch ?? -0.08 };
  }
  function stepStroll(raw) {
    const g = stroll;
    g.t = Math.min(1, g.t + raw / g.s);
    let d = g.t * g.t * (3 - 2 * g.t) * g.len, i = 0;
    while (i < g.legs.length - 1 && d > g.legs[i].l) d -= g.legs[i++].l;
    const leg = g.legs[i];
    let want = g.yaw;
    if (leg) {
      const k = Math.min(1, d / leg.l);
      look.x = leg.a[0] + (leg.b[0] - leg.a[0]) * k; look.z = leg.a[1] + (leg.b[1] - leg.a[1]) * k;
      if (g.len > 1.2 && (g.t < 0.6 || want === undefined)) want = Math.atan2(leg.b[0] - leg.a[0], leg.b[1] - leg.a[1]);
    }
    const ease = 1 - Math.exp(-raw * 4.5);
    if (want !== undefined) look.yaw += Math.atan2(Math.sin(want - look.yaw), Math.cos(want - look.yaw)) * ease;
    look.pitch += (g.pitch - look.pitch) * ease;
    const settled = want === undefined || Math.abs(Math.sin((want - look.yaw) / 2)) < 0.004;
    if (g.t >= 1 && (settled || reduced())) { if (g.yaw !== undefined && reduced()) look.yaw = g.yaw; stroll = null; }
  }
  /* Go to a place (or null for outside). pose: where to stand; view: which outside view */
  function select(p, { pose: at, view } = {}) {
    if (p === wanted) { if (p && at) goTo(at); else if (!p && view) setView(view); return; }
    wanted = p;
    startPose = at ? pose(at) : null;
    exitView = view ?? null;
    clearTimeout(timer);
    facade.uniforms.uHover.value = -1;
    const enter = () => { if (wanted === p) fadeThen(() => mount(p)); };
    if (!p) { if (interior) fadeThen(leave); else { onFade(false); exitView = null; setView(view ?? "overview"); } }
    else if (interior || p.kind === "hall") enter();
    else if (p.kind === "lobby") fly([-2, 2.3, 19], [-2, 2.1, 0], camera.position.z > 16 ? 1.5 : 0.001, enter);
    else {
      const o = p.origin, sg = p.sg, near = [o.x, o.y + 1.7, sg * 24], start = camera.position;
      // Never fly through the building to reach the far side
      const go = () => fly(near, [o.x, o.y + 1.5, 0], 1.3, enter);
      if (start.z * sg > 16) go();
      else fly([85, o.y + 14, sg * 25], [0, o.y, 0], 1.3, go);
    }
  }

  /* The ring on the floor shows where a click will take you */
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.27, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false }));
  ring.renderOrder = 5; ring.visible = false;
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0)), spotHit = new THREE.Vector3();
  function floorAt(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(ndc, camera);
    floorPlane.constant = -place.origin.y;
    if (!ray.ray.intersectPlane(floorPlane, spotHit)) return null;
    return spotOn(spotHit);
  }
  function spotOn(h) {
    const x = (h.x - place.origin.x) * place.sg, z = (h.z - place.origin.z) * place.sg, b = place.bounds;
    if (x < b.x0 - 0.8 || x > b.x1 + 0.8 || z < b.z0 - 0.8 || z > b.z1 + 0.8) return null;
    return nearestSpot(place, x, z);
  }
  function showRing(at) {
    ring.visible = !!at;
    if (at) ring.position.set(place.origin.x + place.sg * at[0], place.origin.y + 0.03, place.origin.z + place.sg * at[1]);
  }

  /* ---- pointer: orbit and pick outside, look around inside ---- */
  const ray = new THREE.Raycaster(), hit = new THREE.Vector3(), ndc = new THREE.Vector2();
  const shell = new THREE.Box3(new THREE.Vector3(-DIM.width / 2 - DIM.strip, 0, -DIM.depth / 2), new THREE.Vector3(DIM.width / 2, ROOF_Y, DIM.depth / 2));
  const pick = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectBox(shell, hit) && hit.y < ROOF_Y - 0.01 ? suiteAt(hit.x, hit.y, hit.z) : null;
  };
  let down = null, hovered = null;
  const hover = (s, e) => {
    if (s !== hovered) { hovered = s; facade.uniforms.uHover.value = s ? s.id : -1; }
    onHover(s, e ? { x: e.clientX, y: e.clientY } : null);
  };
  const onDown = (e) => { stroll = null; down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, moved: false }; if (interior) canvas.setPointerCapture(e.pointerId); };
  const onMove = (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) down.moved = true;
    if (interior) {
      if (down) {
        const k = (camera.fov * Math.PI) / 180 / canvas.clientHeight;
        ring.visible = false;
        if (doll) { doll.yaw -= (e.clientX - down.lx) * 0.006; down.lx = e.clientX; down.ly = e.clientY; return; }
        look.yaw += (e.clientX - down.lx) * k;
        look.pitch = clamp(look.pitch + (e.clientY - down.ly) * k, -1.1, 0.9);
        down.lx = e.clientX; down.ly = e.clientY;
      }
      if (!down) showRing(photo || e.pointerType === "touch" ? null : floorAt(e));
      canvas.style.cursor = down ? "grabbing" : ring.visible ? "pointer" : "grab";
      return;
    }
    if (down || flight || wanted) { if (hovered) hover(null); return; }
    const s = e.pointerType === "touch" ? null : pick(e);
    hover(s, e);
    canvas.style.cursor = s ? "pointer" : "grab";
  };
  const onUp = (e) => {
    if (down && !down.moved && interior && photo) {
      const r = canvas.getBoundingClientRect(); // angles inside the photo, so a pin stays put if the photo is turned
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
      ray.setFromCamera(ndc, camera);
      const d = ray.ray.direction, yaw = Math.atan2(d.x * place.sg, d.z * place.sg) - photo.yaw;
      onPhotoClick({ a: Math.atan2(Math.sin(yaw), Math.cos(yaw)), p: Math.asin(clamp(d.y, -1, 1)) });
    } else if (down && !down.moved && interior) {
      const at = floorAt(e);
      if (at) { if (doll) { look.x = at[0]; look.z = at[1]; look.pitch = -0.08; setDoll(false); onDoll(false); } else goTo({ x: at[0], z: at[1] }); }
    }
    if (down && !down.moved && !interior && !flight && !wanted) { const s = pick(e); if (s) { hover(null); onSelect(suitePlace(s)); } }
    down = null;
  };
  const onCancel = () => { down = null; };
  const onLeave = () => { ring.visible = false; if (!interior) hover(null); };
  const step = (f, s) => {
    if (photo) return; // slide along furniture rather than through it
    const x = look.x + Math.sin(look.yaw) * f - Math.cos(look.yaw) * s, z = look.z + Math.cos(look.yaw) * f + Math.sin(look.yaw) * s;
    const stuck = !canStand(place, look.x, look.z);
    if (stuck || canStand(place, x, look.z)) look.x = clamp(x, place.bounds.x0, place.bounds.x1);
    if (stuck || canStand(place, look.x, z)) look.z = clamp(z, place.bounds.z0, place.bounds.z1);
  };
  const onWheel = (e) => { if (interior) { e.preventDefault(); if (photo) { camera.fov = clamp(camera.fov + e.deltaY * 0.03, 28, photo.tall < 180 ? photo.tall : 85); camera.updateProjectionMatrix(); return; } if (doll) { doll.d = clamp(doll.d + e.deltaY * 0.01, 9, 52); return; } stroll = null; step(clamp(-e.deltaY, -60, 60) * 0.008, 0); } };
  const MOVE = { KeyW: [1, 0], ArrowUp: [1, 0], KeyS: [-1, 0], ArrowDown: [-1, 0], KeyA: [0, -1], KeyD: [0, 1], ArrowLeft: "l", ArrowRight: "r" };
  const typing = (e) => e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
  const onKey = (e) => { if (interior && MOVE[e.code] && !typing(e)) { stroll = null; look.keys.add(e.code); e.preventDefault(); } };
  const onKeyUp = (e) => look.keys.delete(e.code);
  const onBlur = () => look.keys.clear();
  const listeners = [[canvas, "pointerdown", onDown], [canvas, "pointermove", onMove], [canvas, "pointerup", onUp], [canvas, "pointercancel", onCancel],
    [canvas, "pointerleave", onLeave], [canvas, "wheel", onWheel], [window, "keydown", onKey], [window, "keyup", onKeyUp], [window, "blur", onBlur]];
  listeners.forEach(([t, n, f]) => t.addEventListener(n, f, { passive: false }));

  const resize = () => {
    const w = canvas.parentElement.clientWidth, h = canvas.parentElement.clientHeight;
    if (!w || !h || vr.on) return;
    renderer.setSize(w, h, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas.parentElement);
  resize();
  setView("overview", 0.001);

  /* ---- frame loop ---- */
  let last = performance.now(), time = 0, tick = 1, slow = 0, lowPower = false, frames = 0;
  const dir = new THREE.Vector3(), bounce = new THREE.Color();
  const spot = new THREE.Vector3();
  /* The lift cores hide whatever is on the other side of the corridor */
  const behindCore = (m) => {
    if (place.kind !== "hall") return false;
    const dx = m.pos[0] - look.x, dz = m.pos[2] - look.z;
    for (let i = 1; i < 60; i++) {
      const x = look.x + (dx * i) / 60, z = look.z + (dz * i) / 60;
      if (place.blocks.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)) return true;
    }
    return false;
  };
  /* Keep the HTML labels pinned to their place in the scene */
  const shown = (m) => interior && !doll && place === m.place && (m.shot ?? null) === (photo?.id ?? null);
  function placeMarkers() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    for (const m of markers) {
      let on = false;
      if (m.place ? shown(m) : !interior && !wanted && !flight && m.from.includes(state.view)) {
        spot.set(...m.pos);
        const d = spot.distanceTo(camera.position);
        on = !(m.front && camera.position.z < 20) && d > (m.near ?? 0) && d < (m.far ?? Infinity) && !(m.place && behindCore(m));
        spot.project(camera);
        on &&= spot.z < 1 && Math.abs(spot.x) < 1 - Math.min(0.5, 75 / w) && spot.y < 0.94 && spot.y > -0.62;
        if (on) m.el.style.transform = `translate(${((spot.x + 1) / 2) * w}px, ${((1 - spot.y) / 2) * h}px)`;
      }
      if (m.on !== on) { m.on = on; m.el.style.visibility = on ? "visible" : "hidden"; }
    }
  }
  const showDot = () => { if (planDot && place) planDot.setAttribute("transform", `translate(${-look.x} ${-look.z}) rotate(${(-look.yaw * 180) / Math.PI})`); };
  function frame(now) {
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, Math.max(0, raw));
    // Step the resolution down only below about 24 fps. A battery saver caps
    // the display at 30, which must not count as a slow machine.
    slow = raw > 0.042 && raw < 0.2 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 50 && renderer.getPixelRatio() > 0.8) { slow = 0; renderer.setPixelRatio(Math.max(0.75, renderer.getPixelRatio() * 0.8)); resize(); lowPower = renderer.getPixelRatio() < 0.9; }
    last = now;
    time += dt;
    if (state.live) { const d = new Date(); state.hour = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; }
    else if (state.playing) state.hour = (state.hour + dt * state.rate) % 24;
    const { hour } = state;
    updateEnv(hour, time);
    const night = env.uNight.value;

    if (photo) {
      for (const c of look.keys) { if (MOVE[c] === "l") look.yaw += dt * 1.4; else if (MOVE[c] === "r") look.yaw -= dt * 1.4; }
      const o = place.origin, sg = place.sg;
      if (vr.on) { photos.place(camera, sg); vr.render(photos.scene, vrFloor.set(o.x + sg * look.x, o.y, o.z + sg * look.z), shown); }
      else {
        photos.limit(look, camera);
        camera.position.set(o.x + sg * look.x, o.y + 1.68, o.z + sg * look.z);
        dir.set(sg * Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), sg * Math.cos(look.yaw) * Math.cos(look.pitch));
        camera.lookAt(dir.add(camera.position)); camera.updateMatrixWorld();
        photos.place(camera, sg);
        renderer.setRenderTarget(null); renderer.render(photos.scene, camera);
        placeMarkers();
      }
      showDot(); tick += dt;
      if (tick > 0.25) { tick = 0; onTick(hour); }
      return;
    }
    if (flight) {
      flight.t = Math.min(1, flight.t + Math.min(0.25, Math.max(0, raw)) / flight.s);
      const k = flight.t * flight.t * (3 - 2 * flight.t);
      camera.position.lerpVectors(flight.p0, flight.p1, k);
      controls.target.lerpVectors(flight.t0, flight.t1, k);
      camera.lookAt(controls.target);
      if (flight.t >= 1) { const d = flight.done; flight = null; d?.(); }
    }
    if (interior) {
      if (stroll) stepStroll(Math.min(0.1, Math.max(0, raw)));
      for (const c of look.keys) {
        const m = MOVE[c];
        if (m === "l") look.yaw += dt * 1.4; else if (m === "r") look.yaw -= dt * 1.4; else step(m[0] * dt * 2.4, m[1] * dt * 2.4);
      }
      const o = place.origin, sg = place.sg;
      if (doll) {
        const cz = place.kind === "hall" ? 0 : 6.2, q = 0.95;
        camera.position.set(o.x + sg * Math.sin(doll.yaw) * Math.cos(q) * doll.d, o.y + Math.sin(q) * doll.d, o.z + sg * (cz - Math.cos(doll.yaw) * Math.cos(q) * doll.d));
        camera.lookAt(o.x, o.y + 0.4, o.z + sg * (cz - doll.d * 0.1)); // sits above the controls
      } else if (!vr.on) {
        camera.position.set(o.x + sg * look.x, o.y + 1.68, o.z + sg * look.z);
        dir.set(sg * Math.sin(look.yaw) * Math.cos(look.pitch), Math.sin(look.pitch), sg * Math.cos(look.yaw) * Math.cos(look.pitch));
        camera.lookAt(dir.add(camera.position));
      }
      interior.update(hour, dt, time, doll ? { x: 99, z: 99 } : look);
      sun.target.position.set(o.x, o.y + 1.4, o.z + sg * 6);
    } else {
      if (!flight) controls.update(dt);
      sun.target.position.set(0, 30, 0);
    }
    sun.position.copy(sun.target.position).addScaledVector(env.uSunDir.value, interior ? 30 : 260);
    sun.color.copy(env.uSunCol.value);
    sun.intensity = 3.1;
    sun.visible = env.uSunDir.value.y > -0.03;
    hemi.color.copy(env.uAmb.value);
    if (interior) { // daylight bounced around a room is close to neutral
      // Empty suites and the dollhouse get viewing light after dark
      const least = doll || (place.suite && !place.suite.occupied) ? 1.5 * night : 0;
      const c = hemi.color, l = Math.max(least, (c.r * 0.25 + c.g * 0.6 + c.b * 0.15) * 1.25);
      c.lerp(bounce.setRGB(l, l * 0.98, l * 0.94), 0.8);
    }
    hemi.intensity = !interior ? 0.5 : (0.35 + 1.9 * (1 - night)) * (ownEnv && !doll ? 0.42 : 1);
    if (!interior) refreshSky(hour, now);
    if (interior) { const xr = renderer.xr.enabled; renderer.xr.enabled = false; stepPano(hour, dt); renderer.xr.enabled = xr; }
    scene.environment = interior ? (ownEnv ?? roomEnv).texture : skyEnv.texture;
    exterior.wet.visible = (!interior || place.kind === "lobby") && camera.position.y < 120 && !lowPower;
    contact.radius = interior ? 0.55 : 2.6;
    contact.strength = interior ? 0.9 : 0.85;
    scene.environmentIntensity = !interior ? 0.85 : ownEnv && !doll ? 0.8 : 0.05 + 0.2 * (1 - night) + 0.22 * interior.level;
    scene.fog.density = place?.kind === "lobby" ? 0.0003 : 0.0006;
    scene.fog.color.copy(env.uAmb.value).lerp(env.uHorizon.value, 0.3);
    renderer.toneMappingExposure = interior ? 1.16 : 1.05 + 0.45 * night;
    facade.update(hour, dt);
    exterior.update(hour, dt, time, place?.kind === "lobby", camera.position.y < 14 && Math.abs(camera.position.x) < 90 && camera.position.z < 130 && (!interior || place.kind === "lobby"));
    // The sun moves slowly, so outdoor shadows refresh every third frame
    renderer.shadowMap.needsUpdate = !!interior || frames++ % 3 === 0 || flight !== null;
    bloom.strength = interior ? 0.08 : 0.16 + 0.24 * night;
    if (vr.on && place) {
      const o = place.origin;
      exterior.wet.visible = false;
      vr.render(scene, vrFloor.set(o.x + place.sg * look.x, o.y, o.z + place.sg * look.z), (m) => shown(m) && Math.hypot(m.pos[0] - vrFloor.x, m.pos[2] - vrFloor.z) < (m.far ?? 30) && !behindCore(m));
      return;
    }
    composer.render(dt);

    placeMarkers();
    showDot();
    tick += dt;
    if (tick > 0.25) { tick = 0; onTick(hour); }
  }
  renderer.setAnimationLoop(frame);
  const early = setTimeout(preloadSurfaces, 600), quiet = setTimeout(() => settled(20000).then(() => alive && preloadPeople()).catch(() => {}), 2500);

  return {
    state, select, setView,
    highlight: (s) => { hovered = null; facade.uniforms.uHover.value = s ? s.id : -1; },
    setHour: (h) => { state.live = false; state.hour = h; tick = 1; },
    look, goTo, setDoll, scene,
    setPlanDot: (el) => { planDot = el; },
    setMarkers: (list) => { markers = list; vr.setTargets(list); },
    setPhoto, vr,
    dispose() {
      renderer.setAnimationLoop(null);
      clearTimeout(timer); clearTimeout(quiet); clearTimeout(early); alive = false;
      ownEnv?.dispose(); panoRT.dispose();
      ro.disconnect();
      listeners.forEach(([t, n, f]) => t.removeEventListener(n, f));
      controls.dispose(); vr.dispose(); photos.dispose();
      interior?.dispose();
      bloom.dispose(); contact.dispose(); exterior.wet.dispose(); composer.dispose(); target.dispose();
      pmrem.dispose(); roomEnv.dispose(); skyEnv?.dispose();
      renderer.dispose();
    },
  };
}
