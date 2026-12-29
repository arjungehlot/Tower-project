import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { headcount, isPresent, rng, SUITES } from "../building";
import { LIFTS, suitesOn } from "../places";
import { env } from "./sky";
import { Batch, canvasTexture, disposeTree, std } from "./kit";
import { signTexture } from "./exterior";
import { createPerson } from "./people";
import { ceilingTile, furniture, surface } from "./surfaces";

const FONT = "'Archivo Variable', Arial, sans-serif";

const label = (w, h, draw) => new THREE.MeshBasicMaterial({ map: canvasTexture(w, h, draw), transparent: true });
const sheet = (group, mat, w, h, x, y, z, ry = 0) => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z); m.rotation.y = ry; group.add(m); return m;
};

/* A pair of brushed-steel lift doors facing +z or -z, with a floor indicator */
function lift(b, group, x, z, dir, text) {
  b.box("dark", 1.5, 2.55, 0.06, x, 1.27, z);
  for (const s of [-1, 1]) b.box("steel", 0.6, 2.3, 0.05, x + s * 0.305, 1.15, z + dir * 0.03);
  b.box("dark", 0.14, 0.26, 0.03, x + dir * 0.95, 1.15, z + dir * 0.02);
  b.cyl("led", 0.03, 0.03, 0.035, x + dir * 0.95, 1.15, z + dir * 0.025, 14);
  sheet(group, label(128, 64, (c) => { c.fillStyle = "#14110d"; c.fillRect(0, 0, 128, 64); c.fillStyle = "#ffb84d"; c.font = `600 44px ${FONT}`; c.textAlign = "center"; c.fillText(text, 64, 48); }), 0.36, 0.18, x, 2.42, z + dir * 0.045, dir > 0 ? 0 : Math.PI);
}
function planter(b, group, x, z, h, r) {
  b.cyl("pot", 0.32, 0.25, 0.62, x, 0.31, z, 40); b.cyl("soil", 0.29, 0.29, 0.02, x, 0.6, z, 24);
  group.add(furniture("potted_plant_02", x, z, { y: 0.52, scale: h, ry: r() * 6, only: /leaves/ }));
}
const common = () => ({
  dark: std("#202226", 0.45, 0.4), steel: std("#a7abae", 0.3, 0.85), pot: std("#2d3035", 0.6), soil: std("#3a2c22", 1),
  leaf: std("#46703a", 0.8, 0, { side: THREE.DoubleSide }), white: std("#ebe8e2", 0.6),
  led: std("#ffffff", 1, 0, { emissive: "#ffb347", emissiveIntensity: 1.8 }),
  lamp: std("#ffffff", 1, 0, { emissive: "#fff6ea", emissiveIntensity: 1.7 }),
});
const cast = SUITES.filter((s) => s.occupied).slice(0, 14).map((s, i) => ({ ...s.people[1], model: i, arrives: 6.5, leaves: 23 }));

function finishRoom(group, b, people, extra) {
  const parts = b.build();
  group.add(parts);
  return {
    group, level: 1,
    /* Lift the lid off for the dollhouse view */
    setOpen(open) { parts.traverse((m) => { if (m.material === b.materials.ceil || m.material === b.materials.lamp) m.visible = !open; }); },
    update(hour, dt, time, eye) {
      people.forEach((o) => {
        o.root.visible = isPresent(o.person, hour);
        if (!o.root.visible) return;
        o.update(time, dt);
        o.root.visible = Math.hypot(o.root.position.x - eye.x, o.root.position.z - eye.z) > 1.15;
      });
      extra?.(hour);
    },
    dispose() { people.forEach((o) => group.remove(o.root)); disposeTree(group); },
  };
}

export function createHall(floor) {
  const group = new THREE.Group(), H = 2.88, r = rng(floor * 77 + 5);
  const M = {
    ...common(), floor: surface.carpet("#565a60"), ceil: std("#ffffff", 0.95, 0, { map: ceilingTile() }), wall: surface.plaster("#dedad2"),
    wood: surface.walnut(), door: surface.walnut({ color: "#a08070" }), core: surface.granite({ color: "#e2e4ea" }),
    art0: std("#a8542f", 0.9), art1: std("#2f4a52", 0.9), art2: std("#c79f58", 0.9),
  };
  M.ceil.userData.metric = 0.6;
  const b = new Batch(M), plane = (m, w, h, x, y, z, ry = 0, rx = 0) => b.add(m, new THREE.PlaneGeometry(w, h), x, y, z, ry, rx);
  plane("floor", 42, 6, 0, 0, 0, 0, -Math.PI / 2); plane("ceil", 42, 6, 0, H, 0, 0, Math.PI / 2);
  for (const s of [-1, 1]) {
    plane("wall", 42, H, 0, H / 2, s * 2.98, s > 0 ? Math.PI : 0); b.box("dark", 42, 0.1, 0.03, 0, 0.05, s * 2.96);
    plane("wood", 6, H, s * 20.94, H / 2, 0, -s * Math.PI / 2);
    b.box("dark", 0.04, 1.5, 2.4, s * 20.9, 1.55, 0);
    for (let k = 0; k < 9; k++) b.box(`art${(r() * 3) | 0}`, 0.03, 0.2 + r() * 0.5, 0.2 + r() * 0.6, s * 20.87, 1 + r() * 1.05, (r() - 0.5) * 1.6);
  }
  // Lift cores
  for (const c of [-7, 7]) {
    b.box("core", 6.8, H, 2, c, H / 2, 0);
    for (const s of [-1, 1]) b.box("led", 6.8, 0.035, 0.03, c, H - 0.1, s * 1.02);
  }
  for (const x of LIFTS) for (const d of [-1, 1]) lift(b, group, x, d * 1.02, d, String(floor + 1));
  // Suite doors with name plates
  const glows = [];
  suitesOn(floor).forEach((s) => {
    const x = ((s.col % 3) - 1) * 14, d = s.south ? 1 : -1, z = d * 2.95, ry = d > 0 ? Math.PI : 0;
    b.box("wood", 4.4, H, 0.05, x, H / 2, d * 2.965);
    b.box("dark", 1.16, 2.28, 0.09, x, 1.14, z - d * 0.02); b.box("door", 1, 2.18, 0.08, x, 1.09, z - d * 0.05);
    b.box("steel", 0.03, 0.5, 0.05, x - d * 0.38, 1.1, z - d * 0.12);
    const glow = std("#d9e2e0", 0.5, 0, { emissive: "#ffdca6", emissiveIntensity: 0 });
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.42, 2.18, 0.03), glow); pane.position.set(x + d * 0.88, 1.09, z - d * 0.04); group.add(pane);
    glows.push([glow, s]);
    sheet(group, label(512, 256, (c) => {
      c.fillStyle = "#1d2127"; c.fillRect(0, 0, 512, 256); c.fillStyle = "#fff"; c.font = `650 124px ${FONT}`; c.fillText(s.number, 36, 134);
      c.fillStyle = s.occupied ? "#c9ced6" : "#ffb84d"; c.font = `500 46px ${FONT}`; c.fillText(s.occupied ? s.type : "To let", 38, 208, 440);
    }), 0.76, 0.38, x - d * 1.15, 1.6, z - d * 0.03, ry);
  });
  for (let x = -18; x <= 18; x += 4) for (const z of [-1.95, 1.95]) b.box("lamp", 1.9, 0.025, 0.14, x, H - 0.012, z);
  planter(b, group, 19.8, 2.2, 1.7, r); planter(b, group, -19.8, -2.2, 1.7, r);
  const fill = new THREE.HemisphereLight("#fff9f0", "#c4bcb0", 1.2);
  group.add(fill);
  for (const x of [-14, 0, 14]) { const l = new THREE.RectAreaLight("#fff2e2", 6, 6, 2.4); l.position.set(x, H - 0.05, 0); l.rotation.x = -Math.PI / 2; group.add(l); }
  const ring = [[-12, -1.8], [12, -1.8], [12, 1.8], [-12, 1.8]];
  const people = [0, 1, 2].map((i) => createPerson({ ...cast[(floor + i * 4) % cast.length], act: "walk", phase: i * 5 + floor }, { x: 0, z: 1.8, pose: "walk", path: i === 1 ? [...ring].reverse() : ring }));
  people.forEach((o) => group.add(o.root));
  return finishRoom(group, b, people, (hour) => glows.forEach(([m, s]) => { m.emissiveIntensity = headcount(s, hour) ? 0.7 : 0.02; }));
}

export function createLobby() {
  const group = new THREE.Group(), r = rng(808);
  const M = {
    ...common(), floor: surface.marble({ tint: "#8d8983", contrast: 1.3, rough: 0.6, envMapIntensity: 1.3 }),
    wall: surface.granite({ color: "#d4d6dc", rough: 0.8 }), wood: surface.oak({ color: "#cfa684" }),
    top: surface.marble({ tint: "#dedad2", rough: 0.5 }), sofa: surface.leather("#4c4a48"), rug: surface.cloth("#b3a68f"), ceil: surface.plaster("#e6e2da"),
  };
  const b = new Batch(M), round = (m, w, h, d, q, x, y, z) => b.add(m, new RoundedBoxGeometry(w, h, d, 3, q), x, y, z);
  b.add("floor", new THREE.PlaneGeometry(40.6, 12.2), 0, 0, 8.25, 0, -Math.PI / 2);
  b.box("wall", 32, 3.86, 0.08, 0, 1.93, 2.22); b.box("wood", 7.4, 3.86, 0.06, 0, 1.93, 2.3);
  b.box("led", 32, 0.05, 0.05, 0, 3.82, 2.32); b.add("ceil", new THREE.PlaneGeometry(28, 5), 0, 3.86, 4.6, 0, Math.PI / 2);
  LIFTS.forEach((x) => lift(b, group, x, 2.28, 1, "G"));
  for (let x = -12; x <= 12; x += 3) b.box("lamp", 1.5, 0.03, 0.16, x, 3.84, 4.6);
  sheet(group, new THREE.MeshBasicMaterial({ map: signTexture(), transparent: true }), 4.6, 1.44, 0, 2.45, 2.35);
  // Reception
  b.box("wood", 7.06, 1.02, 1.24, -10, 0.52, 9); b.box("top", 7.3, 0.06, 1.42, -10, 1.06, 9); b.box("led", 7, 0.04, 0.03, -10, 0.1, 9.64);
  for (const x of [-11.8, -8.2]) { b.box("dark", 0.56, 0.34, 0.03, x, 1.38, 8.75); b.box("steel", 0.05, 0.16, 0.05, x, 1.16, 8.75); }
  sheet(group, label(512, 128, (c) => { c.fillStyle = "#fff"; c.font = `600 84px ${FONT}`; c.textAlign = "center"; c.fillText("Reception", 256, 92); }), 2, 0.5, -10, 0.6, 9.635);
  // Waiting area
  round("rug", 4.6, 0.02, 5.2, 0.01, 12, 0.015, 9.5);
  for (const s of [-1, 1]) {
    round("sofa", 2.6, 0.3, 0.9, 0.08, 12, 0.3, 9.5 + s * 1.9); round("sofa", 2.6, 0.5, 0.26, 0.09, 12, 0.58, 9.5 + s * 2.25);
    for (const k of [-1, 1]) round("sofa", 0.22, 0.44, 0.9, 0.08, 12 + k * 1.3, 0.42, 9.5 + s * 1.9);
  }
  b.cyl("top", 0.55, 0.55, 0.05, 12, 0.38, 9.5, 40); b.cyl("dark", 0.05, 0.22, 0.36, 12, 0.18, 9.5, 20);
  b.box("wood", 3, 0.42, 0.5, 0, 0.21, 2.9); // bench under the sign
  for (const [x, z] of [[17.5, 4], [-17.5, 4], [8.6, 12.8]]) planter(b, group, x, z, 2.1, r);
  const fill = new THREE.HemisphereLight("#fff6ea", "#a89c8c", 0.7);
  group.add(fill);
  for (const x of [-10, 0, 10]) { const l = new THREE.RectAreaLight("#ffecd2", 5.5, 8, 2.4); l.position.set(x, 3.8, 5); l.rotation.x = -Math.PI / 2; group.add(l); }
  const stand = (i, x, z, ry, act = "meet") => createPerson({ ...cast[i], act }, { x, z, ry, pose: "stand" });
  const walk = (i, path) => createPerson({ ...cast[i], act: "walk", phase: i * 3 }, { x: 0, z: 0, pose: "walk", path });
  const people = [stand(0, -11.6, 7.8, 0), stand(5, -8.4, 7.8, 0), stand(7, 5.2, 10.6, 1.4), stand(9, 6.3, 10.8, -1.7, "coffee"),
    walk(2, [[-3.4, 13], [-4, 6], [-5.4, 3.4], [-4.6, 6], [-3.8, 13.2]]), walk(4, [[1, 13], [4, 5], [8.6, 3.4], [5, 5.4], [1.6, 13]])];
  people.forEach((o) => group.add(o.root));
  return finishRoom(group, b, people, () => { fill.intensity = 0.6 + 0.4 * (1 - env.uNight.value); });
}
