import * as THREE from 'three'
import { CALL, carButton, CORE, floorY, LX, LZ, W, type Lift } from './tower'

/* The visitor's walk, shot by shot, in real time: gate → plaza → doors → lobby → lift button → lift → floor. */
export type P3 = [number, number, number]
/** one shot: the camera glides along `cam` (curve through 2–3 points), looking at `look` (1 = the visitor, 0 = the points in `aim`) */
export interface Step {
  dur: number; text: string; cam: P3[]; aim: P3[]; look: [number, number]; fov: [number, number]; cut?: boolean
  /** walk along this line, starting after `wait` seconds, then face `face` */
  path?: THREE.Vector3[]; wait?: number; face?: number
  /** stand here instead */
  stand?: P3
  /** finger on this point between two moments */
  press?: { at: () => P3; from: number; to: number }
  /** eyes on this point */
  watch?: () => P3
  /** camera and visitor travel with the lift car */
  aboard?: boolean; rel?: boolean
  /** what the building does during the shot, by seconds since its start */
  on?: (t: number) => void
}
export const PACE = 1.3
const sm = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
/** soften the corners of a walking line */
export function round(p: THREE.Vector3[], r = 0.9) {
  if (p.length < 3) return p; const o = [p[0]]
  for (let i = 1; i < p.length - 1; i++) { const a = p[i - 1], b = p[i], c = p[i + 1], k = Math.min(r, a.distanceTo(b) / 2.1, b.distanceTo(c) / 2.1), s = b.clone().lerp(a, k / a.distanceTo(b)), e = b.clone().lerp(c, k / b.distanceTo(c)); for (let j = 0; j <= 6; j++) { const t = j / 6; o.push(s.clone().multiplyScalar((1 - t) ** 2).addScaledVector(b, 2 * t * (1 - t)).addScaledVector(e, t * t)) } }
  o.push(p[p.length - 1]); return o
}
const len = (p: THREE.Vector3[]) => { let L = 0; for (let i = 1; i < p.length; i++) L += p[i].distanceTo(p[i - 1]); return L }
/** a walk that is still going when the picture cuts */
const walk = (...p: P3[]) => { const path = round(p.map((a) => V(...a))); return { path, dur: (len(path) / PACE) * 0.93 } }

export interface Set3 { lift: Lift; N: number; fi: number; name: string; title: string; callLit(on: boolean, level: number): void; carLit(on: boolean, level: number): void }
export function journeySteps({ lift: l, N, fi, name, title, callLit, carLit }: Set3): Step[] {
  const G = 0.54, y = floorY(fi), z = LZ[0], start = Math.min(N, fi === 2 ? 4 : 3), y0 = l.level(start), g = l.level(0), up = l.level(fi + 1), east = Math.PI / 2, west = -Math.PI / 2, btn = carButton(fi + 1)
  const car = (h: number, o: number, dir: number) => { l.set(h, o); l.say(dir) }
  const fall = 6.2, down = (t: number) => { const k = sm(0, 1, t / fall); car(y0 + (g - y0) * k, 0, k < 1 ? -1 : 0) }
  const ride = 3.4 + (up - g) / 2.1, climb = (t: number) => { const k = sm(0, 1, t / ride); car(g + (up - g) * k, 0, k < 1 ? 1 : 0) }, first = fi > 1 ? ride * 0.52 : ride
  const enter = walk([-20.55, G, z], [-22.85, G, z], [-23.02, G, z + 0.62]), hall = walk([-15, G, -0.6], [-19.4, G, -3.6], [-21.37, G, CALL[2] + 0.17]), out = walk([LX, y + 0.02, z], [-21, y + 0.02, z], [-19, y + 0.02, -2.2])
  const steps: Step[] = [
    { ...walk([-13.1, 0.05, 69.5], [-13.1, 0.05, 58.5]), text: title, cam: [[-50, 26, 114], [-36, 14, 92], [-19.6, 2.3, 73]], aim: [[2, Math.min(24, y * 0.5 + 8), 0], [-14.2, 3, 60]], look: [0, 0.2], fov: [46, 38], on: () => { car(y0, 0, 0); callLit(false, 0); carLit(false, 0) } },
    { ...walk([-10.9, 0.07, 41.5], [-10.4, 0.07, 32], [-6.5, 0.07, 26.6]), text: 'Fountain plaza', cut: true, cam: [[-17.2, 1.5, 41], [-16.4, 1.7, 34], [-13.6, 1.9, 27.5]], aim: [[0, 2.2, 34], [-2, 2.4, 22]], look: [0.75, 0.7], fov: [36, 34] },
    { ...walk([-2.4, 0.07, 25.6], [-0.5, 0.07, 20.9], [-0.5, G, 18.5], [-0.5, G, 13.6]), text: 'Main entrance', cut: true, cam: [[-5, 1.6, 29], [-3.2, 1.7, 25.4], [-1.9, 2.05, 21.6]], aim: [[-0.4, 3.4, 15], [-0.4, 2.1, 12]], look: [0.55, 0.7], fov: [40, 34] },
    { ...walk([-0.5, G, 16.6], [-0.7, G, 10.5], [-3, G, 5.6]), text: 'Lobby', cut: true, cam: [[1.9, 2.0, 8.4], [1.7, 1.95, 5.4], [0.6, 1.95, 2.6]], aim: [[-0.4, 2, 15], [-1.5, 1.9, 9]], look: [0.8, 1], fov: [36, 32] },
    { ...walk([-2.6, G, 5.2], [-9, G, 1], [-16, G, -1.2]), text: 'Reception', cut: true, cam: [[-1.8, 1.95, 10], [-7, 1.9, 6.2], [-14.6, 1.95, 4.1]], aim: [[-1, 2.1, -6], [-12, 1.9, -3]], look: [0.45, 0.9], fov: [42, 36], watch: () => [0, 1.9, -5.8] },
    { path: hall.path, dur: hall.dur / 0.93 + 0.5, face: west, text: 'To the lifts', cut: true, cam: [[-13.4, 2.0, 1.3], [-15.6, 2.0, -0.6], [-17.4, 1.95, -2.2]], aim: [[-21.5, 2, -5], [-22, 1.95, -5.4]], look: [0.7, 0.5], fov: [40, 34] },
    { dur: 3.3, text: 'Calling the lift', cut: true, stand: [-21.37, G, CALL[2] + 0.17], face: west, press: { at: () => [CALL[0], CALL[1] + 0.53, CALL[2]], from: 0.35, to: 1.95 }, watch: () => [CALL[0], CALL[1] + 0.5, CALL[2]], cam: [[-21.1, 2.22, -7.05], [-21.25, 2.1, -6.85]], aim: [[-21.9, 1.68, -5.9], [-21.93, 1.68, -5.98]], look: [0, 0], fov: [38, 32], on: (t) => { callLit(t > 1.35, 0); down(Math.max(0, t - 1.6)) } },
    { dur: 4.9, text: 'Waiting for the lift', cut: true, path: [V(-21.37, G, CALL[2] + 0.17), V(-20.8, G, -5.1), V(-20.55, G, z)], face: west, watch: () => [-21.9, 3.0, z], cam: [[-18.3, 2.25, -7.9], [-18.5, 2.15, -7.2]], aim: [[-21.9, 2.55, -4.7], [-21.9, 2.35, -4.6]], look: [0.4, 0.4], fov: [42, 38], on: (t) => { callLit(true, 0); down(1.7 + t) } },
    { path: enter.path, wait: 1.5, dur: 1.5 + enter.dur / 0.93 + 0.4, face: east, text: 'Lift is here', cut: true, cam: [[-18.3, 2.1, -6.5], [-19.3, 2.05, -6.0]], aim: [[-22.3, 1.8, z], [-22.6, 1.72, z + 0.1]], look: [0.4, 0.5], fov: [40, 36], on: (t) => { callLit(t < 0.3, 0); car(g, sm(0.3, 1.9, t), 0) } },
    { dur: 3.6, text: `Pressing ${fi + 1} for ${name}`, cut: true, rel: true, aboard: true, stand: [-22.95, 0, z + 0.69], face: east, press: { at: () => [LX + btn[0], g + btn[1], z + btn[2]], from: 0.35, to: 2.0 }, watch: () => [LX + btn[0], g + btn[1], z + btn[2]], cam: [[-24.15, 1.72, -5.32], [-23.75, 1.66, -4.95]], aim: [[-22.45, 1.35, -3.6], [-22.4, 1.28, -3.56]], look: [0, 0], fov: [48, 36], on: (t) => { carLit(t > 1.4, fi + 1); car(g, 1, 0) } },
    { dur: 3.3, text: 'Doors closing', cut: true, aboard: true, path: [V(-23.0, g, z + 0.69), V(-23.35, g, z + 0.05)], face: east, cam: [[-19.6, 2.1, -5.3], [-19.9, 2.05, -5.0]], aim: [[-23, 1.85, z], [-22.3, 1.95, z]], look: [0.5, 0.3], fov: [36, 32], on: (t) => { carLit(true, fi + 1); car(g, 1 - sm(0.7, 2.5, t), 1) } },
    { dur: first, text: 'Going up', cut: true, aboard: true, rel: true, stand: [-23.35, 0, z + 0.05], face: west - 0.5, cam: [[-22.6, 1.72, -5.3], [-22.55, 1.7, -4.95]], aim: [[-27, 1.1, -2.8], [-27, 0.7, -3.4]], look: [0.25, 0.15], fov: [58, 54], on: (t) => { carLit(true, fi + 1); climb(t) } },
  ]
  if (first < ride) steps.push({ dur: ride - first, text: 'Going up', cut: true, aboard: true, stand: [-23.35, 0, z + 0.05], face: east, cam: [[-W / 2 - 15, g + (up - g) * 0.5 + 3, 7], [-W / 2 - 12, (up + g) / 2 + 5, 3], [-W / 2 - 8.5, up + 2.2, -0.6]], aim: [[LX, g + (up - g) * 0.5 + 1.4, z], [LX, up + 1.4, z]], look: [1, 1], fov: [38, 32], on: (t) => climb(first + t) })
  steps.push(
    { path: out.path, wait: 1.9, dur: 1.9 + out.dur, text: name, cut: true, face: east, cam: [[-18.1, y + 1.72, -6.9], [-18, y + 1.75, -6.2]], aim: [[-22, y + 1.5, z], [-20.6, y + 1.4, -3.6]], look: [0.4, 0.9], fov: [42, 38], on: (t) => { carLit(t < 0.4, fi + 1); car(up, sm(0.5, 2.1, t), 0) } },
    { ...walk([-20.2, y + 0.02, -3.6], [-17.9, y + 0.02, -0.5], [-W / 2 + CORE + 5, y + 0.02, -0.35]), text: name, cut: true, cam: [[-12.6, y + 1.66, 0.8], [-8.6, y + 1.7, 0.75]], aim: [[-18, y + 1.45, -1], [-15, y + 1.45, -0.3]], look: [0.8, 1], fov: [38, 36], on: (t) => car(up, 1 - sm(1.4, 3, t), 0) })
  return steps
}

/** along the corridor to an office door: from the front, then over the shoulder up to the door */
export function corridorSteps(from: THREE.Vector3, door: number, side: number, lane: number, y: number, text: string): Step[] {
  const dir = Math.sign(door - from.x) || 1, far = Math.abs(door - from.x), steps: Step[] = [], last = Math.min(far, 8)
  if (far > 11) { const run = Math.min(far - last, 9), a = from.x, b = a + dir * run; steps.push({ ...walk([a, y, from.z], [a + dir * 1.2, y, lane], [b, y, lane]), text, cut: true, cam: [[a + dir * 6.5, y + 1.66, -lane * 1.6], [b + dir * 3.6, y + 1.7, -lane * 1.6]], aim: [[a, y + 1.45, lane], [b, y + 1.45, lane]], look: [0.9, 1], fov: [38, 36] }) }
  const s = far > 11 ? door - dir * last : from.x, z0 = far > 11 ? lane : from.z, w = walk([s, y, z0], [door - dir * 0.7, y, lane * 0.6], [door, y, side * 2.5])
  steps.push({ ...w, dur: Math.max(1.6, w.dur), text, cut: true, cam: [[s - dir * 3.2, y + 1.75, -side * 0.9], [door - dir * 2.6, y + 1.72, -side * 1.15]], aim: [[door, y + 1.5, side * 1.4], [door + dir * 0.1, y + 1.45, side * 2]], look: [0.6, 0.6], fov: [44, 38] })
  return steps
}
