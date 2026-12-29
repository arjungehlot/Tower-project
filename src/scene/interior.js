import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { isPresent, rng } from "../building";
import { env } from "./sky";
import { Batch, canvasTexture, disposeTree, std } from "./kit";
import { createPerson } from "./people";
import { ceilingTile, furniture, surface } from "./surfaces";

/* Local space: x -7..7, z 0 (core wall) to 12 (window), y 0 to 2.88.
   North-facing suites are the same room turned through 180 degrees. */
const CEIL = 2.88;

const STYLE = {
  "Software Studio": { accent: "#3f5a58", wood: "#c6a982", carpet: "#6b7072" },
  "Call Centre": { accent: "#8a5a3c", wood: "#d5d3cc", carpet: "#59626b", divider: 0.55 },
  "Finance Desk": { accent: "#2d3e52", wood: "#8c6a4c", carpet: "#4f5358", dual: true },
  "Law Firm": { accent: "#4a3026", wood: "#6e4a33", carpet: "#5d5148", books: true, divider: 0.5 },
  "Design Agency": { accent: "#b0522f", wood: "#e4e1da", carpet: "#8b877f", pinup: true },
  "Architecture Studio": { accent: "#77736a", wood: "#d9c7a8", carpet: "#85827c", pinup: true, models: true },
  "Startup Loft": { accent: "#44604a", wood: "#c9a677", carpet: "#7b756c", lounge: true },
  "Marketing Team": { accent: "#8c3d3f", wood: "#ddd6c8", carpet: "#77757a", lounge: true, pinup: true },
};

function texScreen(kind, seed) {
  const r = rng(seed);
  return canvasTexture(256, 144, (c, w, h) => {
    if (kind === "code") {
      c.fillStyle = "#1b1f24"; c.fillRect(0, 0, w, h); c.fillStyle = "#262b31"; c.fillRect(0, 0, 44, h);
      for (let y = 10; y < h - 6; y += 8) {
        let x = 54 + ((r() * 4) | 0) * 9;
        for (let k = 0; k < 1 + r() * 4; k++) { const l = 8 + r() * 34; c.fillStyle = ["#8fb3c9", "#c9a26d", "#a7b88f", "#c4c8cc"][(r() * 4) | 0]; c.fillRect(x, y, l, 3); x += l + 5; }
      }
    } else if (kind === "sheet") {
      c.fillStyle = "#f3f4f2"; c.fillRect(0, 0, w, h); c.fillStyle = "#2f6b4a"; c.fillRect(0, 0, w, 14);
      c.fillStyle = "#cfd3d0"; for (let y = 22; y < h; y += 9) c.fillRect(0, y, w, 1); for (let x = 30; x < w; x += 32) c.fillRect(x, 14, 1, h);
      c.fillStyle = "#59615d"; for (let y = 26; y < h; y += 9) for (let x = 34; x < w; x += 32) if (r() > 0.3) c.fillRect(x, y, 8 + r() * 14, 2.5);
    } else if (kind === "drawing") {
      c.fillStyle = "#e9e8e4"; c.fillRect(0, 0, w, h); c.fillStyle = "#33373b"; c.fillRect(0, 0, 22, h); c.fillRect(210, 0, 46, h);
      c.strokeStyle = "#444"; for (let i = 0; i < 9; i++) c.strokeRect(40 + r() * 90, 18 + r() * 60, 15 + r() * 60, 12 + r() * 45);
    } else {
      c.fillStyle = "#f5f5f3"; c.fillRect(0, 0, w, h); c.fillStyle = "#dfe2e4"; c.fillRect(0, 0, 60, h);
      c.fillStyle = "#777d82"; for (let y = 16; y < h - 6; y += 10) { c.fillRect(8, y, 20 + r() * 26, 3); c.fillRect(74, y, 60 + r() * 110, 3); }
    }
  });
}
const paper = (seed) => canvasTexture(512, 256, (c, w, h) => {
  const r = rng(seed);
  c.fillStyle = "#b99f7a"; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 15; i++) {
    const x = 12 + (i % 5) * 99 + r() * 8, y = 10 + ((i / 5) | 0) * 80 + r() * 8, pw = 60 + r() * 28, ph = 50 + r() * 20;
    c.fillStyle = "#f6f4ef"; c.fillRect(x, y, pw, ph);
    c.fillStyle = ["#b0522f", "#3f5a58", "#2d3e52", "#c9a24d", "#9aa09c"][(r() * 5) | 0]; c.fillRect(x + 6, y + 6, pw * (0.3 + r() * 0.5), ph * 0.5);
    c.fillStyle = "#8a8d8c"; for (let k = 0; k < 3; k++) c.fillRect(x + 6, y + ph * 0.68 + k * 5, pw * (0.4 + r() * 0.4), 2);
  }
});
const board = (seed) => canvasTexture(512, 220, (c, w, h) => {
  const r = rng(seed);
  c.fillStyle = "#fbfbf9"; c.fillRect(0, 0, w, h); c.lineWidth = 3; c.strokeStyle = "#2b4a78";
  for (let i = 0; i < 4; i++) { const x = 24 + i * 118; c.strokeRect(x, 40, 80, 40); c.beginPath(); c.moveTo(x + 80, 60); c.lineTo(x + 114, 60); c.stroke(); }
  c.strokeStyle = "#a33a2c"; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(30, 118 + i * 24); for (let x = 30; x < 160 + r() * 200; x += 9) c.lineTo(x, 118 + i * 24 + (r() - 0.5) * 9); c.stroke(); }
});

export function createInterior(suite) {
  const r = rng(suite.seed), group = new THREE.Group();
  const st = STYLE[suite.type], vacant = !suite.occupied;
  if (!suite.south) group.rotation.y = Math.PI;
  // Which local side is glazed (corner suites), 0 if none
  const wx = (suite.col % 3) - 1, glazed = wx === 1 ? (suite.south ? 1 : -1) : 0;

  const M = {
    floor: vacant ? surface.concrete() : surface.carpet(st.carpet),
    ceil: std("#ffffff", 0.95, 0, vacant ? { color: "#b5b2ac" } : { map: ceilingTile() }),
    wall: surface.plaster(vacant ? "#c4c0b8" : "#e3dfd7"),
    vent: std("#ebe9e4", 0.6), accent: surface.plaster(st.accent), wood: surface.lightWood(st.wood), walnut: surface.walnut(),
    white: std("#ebe9e4", 0.5), dark: std("#25272a", 0.5, 0.2), metal: std("#9a9c9d", 0.35, 0.8),
    fabric: surface.cloth(st.accent), chair: surface.cloth("#3a3d42"), black: std("#1b1c1e", 0.55), sofa: surface.leather("#5a4a3e"), bronze: std("#4a4036", 0.45, 0.5),
    leaf: std("#46663a", 0.8, 0, { side: THREE.DoubleSide }), pot: std("#d4cfc5", 0.7), soil: std("#3a2c22", 1),
    glass: std("#b9cbd0", 0.04, 0, { transparent: true, opacity: 0.13, side: THREE.DoubleSide, depthWrite: false, envMapIntensity: 2.2 }),
    lamp: std("#ffffff", 1, 0, { emissive: "#fff8ee", emissiveIntensity: 1.6 }),
    shade: new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.42, depthWrite: false, map: canvasTexture(64, 64, (c) => {
      const g = c.createRadialGradient(32, 32, 4, 32, 32, 32); g.addColorStop(0, "rgba(0,0,0,1)"); g.addColorStop(1, "rgba(0,0,0,0)"); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }) }),
    paper: std("#ffffff", 0.9, 0, { map: paper(suite.seed) }), board: std("#ffffff", 0.3, 0, { map: board(suite.seed) }),
  };
  ["#7b2f25", "#26405a", "#3d5540", "#b09355", "#5b5750"].forEach((c, i) => { M[`book${i}`] = std(c, 0.85); });
  M.ceil.userData.metric = vacant ? undefined : 0.6;
  const b = new Batch(M);
  const plane = (mat, w, h, x, y, z, ry = 0, rx = 0) => b.add(mat, new THREE.PlaneGeometry(w, h), x, y, z, ry, rx);
  const round = (mat, w, h, d, rad, x, y, z, ry = 0) => b.add(mat, new RoundedBoxGeometry(w, h, d, 3, rad), x, y, z, ry);
  const shade = (w, d, x, z) => plane("shade", w, d, x, 0.012 + r() * 0.004, z, 0, -Math.PI / 2);

  // Shell
  plane("floor", 14, 12, 0, 0, 6, 0, -Math.PI / 2);
  plane("ceil", 14, 12, 0, CEIL, 6, 0, Math.PI / 2);
  plane("wall", 14, CEIL, 0, CEIL / 2, 0);
  for (const s of [-1, 1]) if (s !== glazed) { plane("wall", 12, CEIL, s * 6.96, CEIL / 2, 6, -s * Math.PI / 2); b.box("white", 0.03, 0.1, 12, s * 6.945, 0.05, 6); }
  b.box("white", 14, 0.1, 0.03, 0, 0.05, 0.015);
  plane("glass", 14, CEIL, 0, CEIL / 2, 11.96);
  if (glazed) plane("glass", 12, CEIL, glazed * 6.96, CEIL / 2, 6, Math.PI / 2);
  b.box("bronze", 14, 0.09, 0.14, 0, 0.045, 11.9); b.box("bronze", 14, 0.05, 0.08, 0, 1.0, 11.95);
  for (const x of [-3.5, 3.5]) b.cyl("wall", 0.32, 0.32, CEIL, x, CEIL / 2, 11.1, 28);
  // Entrance
  b.box("walnut", 1.0, 2.2, 0.06, 0, 1.1, 0.03); b.box("dark", 0.06, 2.3, 0.1, -0.54, 1.15, 0.05); b.box("dark", 0.06, 2.3, 0.1, 0.54, 1.15, 0.05); b.box("dark", 1.14, 0.06, 0.1, 0, 2.27, 0.05);
  b.box("metal", 0.03, 0.4, 0.05, 0.38, 1.1, 0.1);
  // Services
  for (let x = -5.6; x <= 5.7; x += 2.8) for (let z = 2.2; z <= 10.5; z += 2.6) if (!vacant || Math.abs(x) < 0.1 || Math.abs(x) > 5) b.box("lamp", 0.16, 0.025, 1.9, x, CEIL - 0.012, z);
  for (let x = -4.2; x <= 4.3; x += 2.8) for (const z of [3.5, 9]) b.box("vent", 0.58, 0.02, 0.58, x, CEIL - 0.01, z);

  const people = [], screens = [], seats = [], meetSeats = [], coffeeSpots = [];
  // A task chair: curved back, lumbar, armrests, gas lift and castors
  const back = (() => {
    const g = new RoundedBoxGeometry(0.46, 0.56, 0.055, 4, 0.026, 6), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, p.getZ(i) + x * x * 0.75 - 0.035 * Math.cos((y + 0.12) * 5) - Math.max(0, y) * 0.12); p.setX(i, x * (1 - Math.max(0, y) * 0.35)); }
    g.computeVertexNormals(); return g;
  })();
  const seat = (() => {
    const g = new RoundedBoxGeometry(0.5, 0.075, 0.48, 4, 0.035), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + x * x * 0.18 - Math.max(0, z - 0.1) ** 2 * 0.9); }
    g.computeVertexNormals(); return g;
  })();
  const chair = (x, z, ry) => { // faces +z before rotation
    const c = Math.cos(ry), s = Math.sin(ry), at = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
    let q = at(0, 0);
    b.add("chair", seat.clone(), q[0], 0.455, q[1], ry); b.box("black", 0.3, 0.035, 0.26, q[0], 0.4, q[1], ry); b.cyl("metal", 0.022, 0.022, 0.16, q[0], 0.31, q[1], 14); b.cyl("black", 0.034, 0.034, 0.16, q[0], 0.18, q[1], 14);
    q = at(0, -0.27); b.add("chair", back.clone(), q[0], 0.85, q[1], ry);
    q = at(0, -0.275); b.box("black", 0.07, 0.36, 0.025, q[0], 0.6, q[1], ry);
    for (const k of [-1, 1]) { q = at(k * 0.285, -0.02); round("black", 0.06, 0.025, 0.25, 0.012, q[0], 0.655, q[1], ry); q = at(k * 0.285, -0.06); b.box("black", 0.025, 0.22, 0.045, q[0], 0.54, q[1], ry); q = at(k * 0.22, -0.06); b.box("black", 0.14, 0.02, 0.045, q[0], 0.43, q[1], ry); }
    for (let k = 0; k < 5; k++) {
      const a = ry + k * 1.2566;
      b.add("black", new THREE.CylinderGeometry(0.013, 0.02, 0.29, 8), x + Math.sin(a) * 0.15, 0.085, z + Math.cos(a) * 0.15, a, Math.PI / 2 + 0.08);
      b.add("black", new THREE.CylinderGeometry(0.028, 0.028, 0.04, 12), x + Math.sin(a) * 0.29, 0.03, z + Math.cos(a) * 0.29, a, 0, Math.PI / 2);
    }
    shade(0.95, 0.95, x, z);
  };
  const plant = (x, z, h = 1.5) => {
    b.cyl("pot", 0.24, 0.18, 0.46, x, 0.23, z, 36); b.cyl("soil", 0.22, 0.22, 0.02, x, 0.45, z, 24); shade(1.1, 1.1, x, z);
    group.add(furniture("potted_plant_02", x, z, { y: 0.4, scale: 1.15 * h, ry: r() * 6, only: /leaves/ }));
  };

  if (!vacant) {
    const kinds = { "Software Studio": "code", "Startup Loft": "code", "Finance Desk": "sheet", "Architecture Studio": "drawing", "Design Agency": "drawing" };
    const texs = [0, 1, 2].map((i) => texScreen(kinds[suite.type] ?? (i ? "mail" : "sheet"), suite.seed + i));
    const on = texs.map((t) => new THREE.MeshStandardMaterial({ color: "#050505", roughness: 0.3, emissive: "#ffffff", emissiveMap: t, emissiveIntensity: 0.8 }));
    const off = std("#0b0c0e", 0.2);
    const monitor = (x, z, ry, y = 0.74) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.58, 0.325), off);
      m.position.set(x + Math.sin(ry) * 0.016, y + 0.33, z + Math.cos(ry) * 0.016); m.rotation.y = ry; group.add(m);
      b.box("dark", 0.6, 0.35, 0.022, x, y + 0.33, z, ry); b.box("metal", 0.05, 0.2, 0.03, x, y + 0.1, z, ry); b.box("metal", 0.22, 0.012, 0.16, x, y + 0.006, z, ry);
      return { m, on: on[(r() * 3) | 0], off };
    };

    // Desk clusters, running towards the window
    const xs = [-4.6, 0, 4.6];
    const deskD = 0.8;
    xs.forEach((cx, ci) => {
      if (st.lounge && ci === 2) { // sofas instead of the last cluster
        shade(4.4, 4.4, cx, 7.8); round("pot", 3.6, 0.02, 3.4, 0.01, cx, 0.012, 7.8);
        for (const s of [-1, 1]) {
          round("sofa", 2.3, 0.28, 0.85, 0.07, cx, 0.3, 7.8 + s * 1.55); round("sofa", 2.3, 0.5, 0.24, 0.08, cx, 0.56, 7.8 + s * 1.9);
          for (const k of [-1, 1]) round("sofa", 0.2, 0.42, 0.85, 0.07, cx + k * 1.15, 0.4, 7.8 + s * 1.55);
        }
        b.cyl("wood", 0.5, 0.5, 0.05, cx, 0.38, 7.8, 36); b.cyl("dark", 0.05, 0.18, 0.36, cx, 0.18, 7.8, 20);
        b.box("book1", 0.24, 0.02, 0.17, cx + 0.12, 0.415, 7.86, 0.4);
        return;
      }
      b.box("fabric", 0.035, st.divider ?? 0.36, 4.4, cx, 0.74 + (st.divider ?? 0.36) / 2, 7.9);
      for (let k = 0; k < 3; k++) for (const s of [-1, 1]) {
        const z = 6.4 + k * 1.5, x = cx + s * (deskD / 2 + 0.02), face = s * Math.PI / 2;
        b.box("wood", deskD, 0.03, 1.48, x, 0.725, z);
        for (const e of [-1, 1]) { b.box("metal", 0.05, 0.71, 0.05, x + s * (deskD / 2 - 0.08), 0.355, z + e * 0.68); b.box("metal", 0.05, 0.71, 0.05, x - s * (deskD / 2 - 0.08), 0.355, z + e * 0.68); }
        shade(deskD + 0.6, 1.8, x, z);
        const mx = cx + s * 0.2;
        const scr = st.dual ? [monitor(mx, z - 0.32, face), monitor(mx, z + 0.32, face)] : [monitor(mx, z, face)];
        b.box("dark", 0.14, 0.018, 0.42, cx + s * (deskD - 0.2), 0.75, z); b.box("dark", 0.1, 0.025, 0.06, cx + s * (deskD - 0.2), 0.75, z - 0.32);
        if (r() < 0.5) b.cyl("white", 0.037, 0.032, 0.09, cx + s * 0.42, 0.785, z + 0.5, 14);
        if (r() < 0.45) b.box("white", 0.21, 0.02 + r() * 0.04, 0.29, cx + s * 0.45, 0.76, z + 0.48, r());
        if (r() < 0.3) b.box(`book${(r() * 5) | 0}`, 0.17, 0.03, 0.23, cx + s * 0.4, 0.755, z - 0.58, r());
        if (st.models && r() < 0.4) for (let q = 0; q < 5; q++) { const hh = 0.06 + r() * 0.24; b.box("white", 0.07, hh, 0.07, cx + s * 0.4 + (r() - 0.5) * 0.16, 0.74 + hh / 2, z + 0.5 + (r() - 0.5) * 0.2); }
        b.box("white", 0.38, 0.55, 0.42, x - s * 0.08, 0.29, z + 0.5);
        const sx = cx + s * (deskD + 0.3);
        chair(sx, z, -s * Math.PI / 2);
        seats.push({ x: sx, z, ry: -s * Math.PI / 2, pose: "sit", scr });
      }
    });

    // Meeting room (one back corner) and kitchenette (the other)
    const side = glazed ? -glazed : 1, mx = side * 4.1;
    for (const x of [mx - side * 2.9]) { plane("glass", 3.9, CEIL, x, CEIL / 2, 1.95, Math.PI / 2); b.box("dark", 0.05, 0.06, 3.9, x, 0.03, 1.95); b.box("dark", 0.05, 0.06, 3.9, x, CEIL - 0.03, 1.95); }
    plane("glass", 4.4, CEIL, mx + side * 0.7, CEIL / 2, 3.9);
    b.box("dark", 5.8, 0.06, 0.05, mx, CEIL - 0.03, 3.9); b.box("dark", 4.4, 0.06, 0.05, mx + side * 0.7, 0.03, 3.9);
    for (const x of [-2.9, -1.5, 0.7, 2.88]) b.box("dark", 0.05, CEIL, 0.05, mx + side * x, CEIL / 2, 3.9);
    b.add("wood", new THREE.CylinderGeometry(1, 1, 0.04, 48).scale(1.45, 1, 0.62), mx, 0.73, 1.95); b.box("dark", 1.3, 0.7, 0.1, mx, 0.36, 1.95); shade(4, 2.8, mx, 1.95);
    for (const k of [-0.85, 0, 0.85]) for (const s of [-1, 1]) { const z = 1.95 + s * 0.92, ry = s > 0 ? Math.PI : 0; chair(mx + k, z, ry); meetSeats.push({ x: mx + k, z, ry, pose: "sit" }); }
    plane("accent", 5.8, CEIL, mx, CEIL / 2, 0.012); plane("board", 2.4, 1.05, mx, 1.5, 0.03); b.box("metal", 2.46, 1.11, 0.02, mx, 1.5, 0.018);

    const kx = -side * 4.55;
    b.box("white", 4.2, 0.86, 0.6, kx, 0.45, 0.32); b.box("walnut", 4.26, 0.04, 0.66, kx, 0.9, 0.34); b.box("walnut", 4.2, 0.62, 0.34, kx, 1.95, 0.18);
    for (let k = -3; k < 4; k++) b.box("dark", 0.008, 0.78, 0.01, kx + k * 0.6, 0.45, 0.625);
    b.box("dark", 0.36, 0.42, 0.42, kx - 1.3, 1.13, 0.32); b.box("metal", 0.3, 0.03, 0.2, kx - 1.3, 0.95, 0.56); b.box("metal", 0.55, 0.02, 0.4, kx + 0.7, 0.925, 0.34); b.cyl("metal", 0.015, 0.015, 0.3, kx + 0.7, 1.07, 0.14, 8);
    b.box("metal", 0.72, 1.95, 0.68, kx + side * 2.55, 0.98, 0.35); b.box("dark", 0.02, 0.7, 0.03, kx + side * 2.3, 1.2, 0.71);
    for (let k = 0; k < 5; k++) b.cyl("white", 0.037, 0.032, 0.09, kx - 0.7 + k * 0.12, 0.965, 0.25, 12);
    b.cyl("wood", 0.42, 0.42, 0.035, kx, 1.05, 2.5, 32); b.cyl("dark", 0.035, 0.035, 1.03, kx, 0.52, 2.5, 12); b.cyl("dark", 0.26, 0.26, 0.02, kx, 0.012, 2.5, 28); shade(1.7, 1.7, kx, 2.5);
    coffeeSpots.push({ x: kx - 0.75, z: 2.5, ry: Math.PI / 2, pose: "stand" }, { x: kx + 0.7, z: 2.8, ry: -1.9, pose: "stand" }, { x: kx + 0.1, z: 1.7, ry: 0, pose: "stand" });

    // Solid side wall treatment
    const sw = glazed === 1 ? -1 : glazed === -1 ? 1 : -side;
    if (st.books) {
      for (let k = 0; k < 4; k++) {
        const z = 5.7 + k * 1.35, x = sw * 6.83;
        b.box("walnut", 0.32, 2.3, 0.04, x, 1.15, z - 0.66); b.box("walnut", 0.32, 2.3, 0.04, x, 1.15, z + 0.66);
        for (let s = 0; s < 6; s++) {
          b.box("walnut", 0.32, 0.03, 1.3, x, 0.08 + s * 0.44, z);
          if (s < 5) for (let q = -0.6; q < 0.58;) { const w = 0.03 + r() * 0.035, hh = 0.24 + r() * 0.12; if (r() < 0.92) b.box(`book${(r() * 5) | 0}`, 0.2, hh, w, x - sw * 0.02, 0.095 + s * 0.44 + hh / 2, z + q); q += w + 0.003; }
        }
      }
    } else if (st.pinup) { plane("paper", 5, 1.5, sw * 6.92, 1.6, 8, -sw * Math.PI / 2); b.box("wood", 0.03, 1.58, 5.08, sw * 6.94, 1.6, 8); }
    else plane("accent", 6.6, CEIL, sw * 6.945, CEIL / 2, 8.6, -sw * Math.PI / 2);
    plant(side * 0.85, 0.45, 1.5); if (glazed) plant(glazed * 6.4, 11.2, 1.7); plant(-6.5, 4.5, 1.2);

    // Put people where their day takes them
    const ax = 2.3;
    const loop = [[-ax, 4.75], [ax, 4.75], [ax, 11.05], [-ax, 11.05]].map(([x, z]) => [z > 11 ? x * 0.9 : x * 0.98, z > 11 ? 10.75 : z]);
    const order = seats.map((s) => [r(), s]).sort((p, q) => p[0] - q[0]).map((p) => p[1]);
    suite.people.forEach((p) => {
      let spot, act = p.act;
      if (act === "walk") spot = { x: 0, z: 4.75, pose: "walk", path: loop };
      else if (act === "meet") spot = meetSeats.splice((r() * meetSeats.length) | 0, 1)[0];
      else if (act === "coffee") spot = coffeeSpots.shift();
      if (!spot) { act = "work"; spot = order.pop(); }
      if (!spot) return;
      const o = createPerson({ ...p, act }, spot);
      if (spot.scr) screens.push({ list: spot.scr, person: p });
      group.add(o.root);
      people.push(o);
    });
  } else {
    // Bare shell, ready for fit-out: cable reels, pallet of tiles, step ladder
    for (const [x, z] of [[-3, 8], [4.6, 5]]) { round("white", 1.1, 0.5, 0.8, 0.02, x, 0.38, z, 0.3); b.box("walnut", 1.2, 0.13, 1, x, 0.065, z, 0.3); shade(2, 1.8, x, z); }
    for (const s of [-1, 1]) { b.add("metal", new THREE.BoxGeometry(0.05, 1.9, 0.03), 1.6 + s * 0.24, 0.92, 7.3, 0, 0.2); b.add("metal", new THREE.BoxGeometry(0.04, 1.9, 0.03), 1.6 + s * 0.24, 0.92, 7.75, 0, -0.2); }
    for (let k = 0; k < 6; k++) b.box("metal", 0.46, 0.025, 0.09, 1.6, 0.25 + k * 0.29, 7.2 + k * 0.06);
    shade(1.4, 1.6, 1.6, 7.5);
    for (let k = 0; k < 3; k++) b.box("metal", 0.5, 0.32, 11, -4.6 + k * 4.6, CEIL - 0.25, 6);
  }
  const parts = b.build();
  group.add(parts);

  // Soft area light under each run of ceiling luminaires
  const lights = [-4.2, 0, 4.2].flatMap((x) => [3.2, 8.6].map((z) => {
    const l = new THREE.RectAreaLight("#fff4e6", 0, 1.1, 3.6);
    l.position.set(x, CEIL - 0.06, z); l.rotation.x = -Math.PI / 2; group.add(l); return l;
  }));
  const fill = new THREE.HemisphereLight("#fffaf2", "#cfc8be", 0);
  group.add(fill);

  let level = null;
  return {
    group,
    /* Lift the lid off for the dollhouse view */
    setOpen(open) { parts.traverse((m) => { if ([M.ceil, M.lamp, M.vent].includes(m.material)) m.visible = !open; }); },
    get level() { return level ?? 0; },
    update(hour, dt, time, eye) {
      let n = 0;
      people.forEach((o) => { o.root.visible = isPresent(o.person, hour); if (!o.root.visible) return;
        n++;
        o.update(time, dt);
        // Someone walking past should not fill the screen
        const p = o.root.position;
        o.root.visible = Math.hypot(p.x - eye.x, p.z - eye.z) > 1.15;
      });
      screens.forEach((s) => s.list.forEach((x) => { x.m.material = isPresent(s.person, hour) ? x.on : x.off; }));
      const target = n ? 0.6 + 0.4 * env.uNight.value : 0;
      level = level === null ? target : level + (target - level) * (1 - Math.exp(-dt * 4));
      lights.forEach((l) => { l.intensity = level * 5; });
      fill.intensity = level * 1.2 + 0.03;
      M.lamp.emissiveIntensity = level * 2.2;
    },
    dispose() {
      // People share cached geometry and materials, so take them out first
      people.forEach((o) => group.remove(o.root));
      disposeTree(group);
      screens.forEach((s) => s.list.forEach((x) => { x.on.emissiveMap?.dispose(); x.on.dispose(); x.off.dispose(); }));
    },
  };
}
