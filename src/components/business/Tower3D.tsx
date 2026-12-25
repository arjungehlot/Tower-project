import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import './tower3d.css'
import { Box, Plane, hs } from './t3parts'
import { OfficeScene, officeSize, OFFICE_Z, OFFICE_H } from './OfficeScene3D'

export interface T3Tower { id: string; name: string; code: string }
export interface T3Floor { id: string; towerId: string; number: number; name: string }
export interface T3Office { id: string; number: string; towerId: string; floorId: string; status: string; tenantId: string; area: number; rent: number; type: string }
export interface Tower3DProps {
  towers: T3Tower[]; floors: T3Floor[]; offices: T3Office[]
  tenantName: (id: string) => string | undefined
  live: Map<string, { pending: number; inside: number }>
  onOpenOffice?: (officeId: string) => void
  initialTowerId?: string
  /** number of people working in an office (drives the animated staff behind the lit windows) */
  staff?: (officeId: string) => number
}

/* ── geometry (px, world units). x → right, y → down (up is negative), z → towards the viewer ── */
const W = 340, D = 200, FH = 30, FT = 27, ROOM_H = 14, CORR = 20, CORE_W = 52
const near = (target: number, cur: number) => target + 360 * Math.round((cur - target) / 360)

interface Room { o: T3Office; x: number; z: number; w: number; d: number; doorX: number }
function layoutRooms(list: T3Office[]): Room[] {
  const offs = [...list].sort((a, b) => a.number.localeCompare(b.number)), cols = Math.max(1, Math.ceil(offs.length / 2))
  const x0 = -W / 2 + CORE_W + 8, L = W - CORE_W - 8 - 10, gap = 6, rw = (L - gap * (cols - 1)) / cols, rd = D / 2 - CORR - 8
  return offs.map((o, i) => { const row = i < cols ? 0 : 1, c = row === 0 ? i : i - cols, x = x0 + c * (rw + gap) + rw / 2, z = (row === 0 ? -1 : 1) * (CORR + rd / 2); return { o, x, z, w: rw, d: rd, doorX: x } })
}
const roomCls = (o: T3Office, live?: { pending: number; inside: number }) =>
  live?.inside ? 'st-in' : live?.pending ? 'st-pen' : ({ Occupied: 'st-ok', Vacant: 'st-vac', Reserved: 'st-res', 'Under Maintenance': 'st-bad' } as Record<string, string>)[o.status] ?? 'st-vac'

type Phase = 'sunrise' | 'day' | 'sunset' | 'night'
const PHASES: [Phase | 'auto', string][] = [['auto', 'Auto'], ['sunrise', 'Sunrise'], ['day', 'Day'], ['sunset', 'Sunset'], ['night', 'Night']]
const phaseAt = (d: Date): Phase => { const h = d.getHours() + d.getMinutes() / 60; return h < 5.5 || h >= 19 ? 'night' : h < 7.5 ? 'sunrise' : h < 16.5 ? 'day' : 'sunset' }

/** Windows (cabins) on the front / back face of one floor: lit with people at desks (chair, table, PC) when occupied, dark glass when not. */
const Cabins = memo(function Cabins({ rooms, side, staff, people }: { rooms: Room[]; side: 'front' | 'back' | 'right'; staff: (id: string) => number; people: boolean }) {
  const maxX = Math.max(...rooms.map((r) => r.x))
  return <>{rooms.filter((r) => (side === 'right' ? r.x > maxX - 1 : side === 'front' ? r.z > 0 : r.z < 0)).map((r) => {
    const cw = side === 'right' ? r.d : r.w
    const on = r.o.status === 'Occupied', left = side === 'right' ? D / 2 - (r.z + r.d / 2) : side === 'front' ? r.x - r.w / 2 + W / 2 : W / 2 - (r.x + r.w / 2), h = hs(r.o.id)
    const sit = on && people ? Math.min(3, Math.max(1, staff(r.o.id))) : 0, slot = (cw - 4) / Math.max(1, sit)
    return <span key={r.o.id} className={`t3-cab ${on ? 'on' : 'off'}`} style={{ left, width: cw }}>
      {Array.from({ length: sit }, (_, k) => <i key={k} className={`t3-ws pc${(h + k * 3) % 5}`} style={{ left: 2 + k * slot + (slot - 8) / 2 }} />)}
      {sit >= 2 && h % 2 === 0 && <i className={`t3-pp walk pc${(h + 2) % 5}`} style={{ left: 3, '--rng': `${Math.max(6, cw - 12)}px`, animationDuration: `${10 + (h % 5)}s`, animationDelay: `-${(h % 7) * 1.3}s` } as CSSProperties}><b /></i>}
    </span>
  })}</>
})

const TREES: [number, number, number][] = [
  [-200, -190, 1], [-100, -190, 1.1], [0, -190, .95], [100, -190, 1], [200, -190, 1.05], [-300, -150, 1], [-300, 150, 1.05], [300, -150, 1], [300, 150, 1.05], [-300, 0, 1.1], [300, 0, 1.1],
  [-385, -200, 1.2], [-385, -90, 1.1], [-385, 20, 1.25], [-385, 130, 1.1], [-385, 230, 1.2], [385, -200, 1.1], [385, -90, 1.25], [385, 20, 1.1], [385, 130, 1.2], [385, 230, 1.1],
  [-300, -320, 1.2], [-150, -320, 1.1], [0, -325, 1.25], [150, -320, 1.1], [300, -320, 1.2], [-250, 395, 1.1], [-60, 400, 1.2], [70, 400, 1.1], [250, 395, 1.2]]
const CARS: { lane: 'a' | 'b'; dur: number; delay: number; c: number }[] = [
  { lane: 'a', dur: 34, delay: 0, c: 0 }, { lane: 'a', dur: 34, delay: -12, c: 2 }, { lane: 'a', dur: 34, delay: -23, c: 4 },
  { lane: 'b', dur: 42, delay: -5, c: 1 }, { lane: 'b', dur: 42, delay: -26, c: 3 }, { lane: 'b', dur: 42, delay: -35, c: 5 }]
const SHOPS = [['Brew & Co', 'cafe'], ['QuickMart', 'mart'], ['FreshBake', 'bake'], ['MediPlus', 'pharma'], ['StyleCut', 'salon'], ['ByteStore', 'tech']] as const
/** the land is one big disc: centre z and radius */
const GROUND_Z = -500, GROUND_R = 2700
const GATE_X = 110, WALL_X = 352, WALL_Z = 275

/** Compound: boundary wall with entry / exit gates, parking, shops, garden, ring road and traffic. */
const Landscape = memo(function Landscape() {
  const LX = 290, LZ = 215
  const wall = (w: number, d: number, x: number, z: number, k: string) => <Box key={k} w={w} h={9} d={d} x={x} z={z} fcls="t3-wall" />
  const slotsCar = Array.from({ length: 24 }, (_, i) => i).filter((i) => (hs(`c${i}`) % 5) > 0)
  const slotsBike = Array.from({ length: 34 }, (_, i) => i).filter((i) => (hs(`b${i}`) % 4) > 0)
  const gate = (x: number, kind: 'entry' | 'exit', n: number) => <Fragment key={kind}>
    <Box w={6} h={16} d={6} x={x - 22} z={WALL_Z} fcls="t3-pillar" /><Box w={6} h={16} d={6} x={x + 22} z={WALL_Z} fcls="t3-pillar" /><Box w={50} h={4} d={6} x={x} y={-16} z={WALL_Z} fcls="t3-pillar" />
    <Box w={22} h={1.6} d={1.8} x={x - (kind === 'entry' ? 8 : -8)} y={-6} z={WALL_Z - 8} fcls="t3-boom" />
    <Box w={9} h={11} d={9} x={x + (kind === 'entry' ? 34 : -34)} z={WALL_Z - 6} fcls="t3-booth" />
    <Plane w={44} d={34} x={x} z={WALL_Z - 10} y={2.3} cls="t3-road a" />
    <div className="t3-box" style={{ transform: `translate3d(${x}px,-22px,${WALL_Z}px)` }}><span className={`t3-gsign ${kind}`}><b>GATE {n}</b><small>{kind === 'entry' ? 'ENTRY' : 'EXIT'}</small></span></div>
  </Fragment>
  return <>
    <Plane w={GROUND_R * 2} d={GROUND_R * 2} x={0} z={GROUND_Z} y={3} cls="t3-ground" />
    {/* outer street + gate aprons */}
    <Plane w={2600} d={40} x={0} z={WALL_Z + 55} y={2.5} cls="t3-road h" />
    <Plane w={44} d={34} x={-GATE_X} z={WALL_Z + 18} y={2.3} cls="t3-road a" /><Plane w={44} d={34} x={GATE_X} z={WALL_Z + 18} y={2.3} cls="t3-road a" />
    {/* ring road + sidewalk */}
    <Plane w={2 * (LX + 44)} d={40} x={0} z={-(LZ + 22)} y={2.4} cls="t3-road h" /><Plane w={2 * (LX + 44)} d={40} x={0} z={LZ + 22} y={2.4} cls="t3-road h" />
    <Plane w={40} d={2 * LZ + 4} x={-(LX + 22)} z={0} y={2.4} cls="t3-road v" /><Plane w={40} d={2 * LZ + 4} x={LX + 22} z={0} y={2.4} cls="t3-road v" />
    <Plane w={2 * LX + 24} d={2 * LZ + 24} x={0} z={0} y={2.2} cls="t3-walkway" />
    {/* lawn */}
    <Plane w={2 * LX} d={2 * LZ} x={0} z={0} y={2} cls="t3-turf" />
    <Plane w={W + 150} d={D + 150} x={0} z={0} y={1.4} cls="t3-turf2" />
    <Plane w={W + 120} d={D + 120} x={0} z={0} y={1} cls="t3-shadow" />
    {/* entrance path, plaza, fountain */}
    <Plane w={58} d={104} x={0} z={D / 2 + 66} y={1.2} cls="t3-path" /><Plane w={58} d={24} x={0} z={LZ + 8} y={1.2} cls="t3-path" />
    <Plane w={84} d={84} x={0} z={D / 2 + 66} y={1.1} cls="t3-plaza" /><Plane w={42} d={42} x={0} z={D / 2 + 66} y={0.9} cls="t3-fount" />
    {[-1, 1].map((sd) => <Plane key={sd} w={80} d={18} x={sd * 112} z={D / 2 + 24} y={1.2} cls="t3-bed" />)}
    {[-1, 1].map((sd) => <Plane key={`b${sd}`} w={74} d={22} x={sd * 190} z={-D / 2 - 40} y={1.2} cls="t3-bed alt" />)}
    {/* franchise shops */}
    {[-1, 1].flatMap((sd) => [0, 1, 2].map((k) => { const [name, kind] = SHOPS[(sd < 0 ? 0 : 3) + k], x = sd * (100 + k * 56)
      return <Box key={name} w={50} h={17} d={26} x={x} z={D / 2 + 86} cls={`t3-shop ${kind}`} fcls={`t3-shop ${kind}`} front={<><span className="t3-awn" /><span className="t3-shwin" /></>} label={<><i /><b>{name}</b></>} lup={k % 2 ? 7 : -4} top={<i className="t3-shroof" />} /> }))}
    {/* parking: cars on the right, bikes on the left */}
    <Plane w={76} d={340} x={250} z={-20} y={2.1} cls="t3-lot car" /><Plane w={62} d={340} x={-258} z={-20} y={2.1} cls="t3-lot bike" />
    {slotsCar.map((i) => <div key={`pc${i}`} className="t3-box" style={{ transform: `translate3d(${242 + ((hs(`o${i}`) % 3) - 1)}px,0,${-182 + i * 13.4}px)` }}><Box w={17} h={4.5} d={8} y={-1} fcls={`t3-car cc${hs(`k${i}`) % 6}`} /><Box w={9} h={3.4} d={7} x={-1} y={-5.5} only="top" fcls="t3-cabin" /></div>)}
    {slotsBike.map((i) => <div key={`pb${i}`} className="t3-box" style={{ transform: `translate3d(-258px,0,${-180 + i * 9.6}px)` }}><Box w={11} h={2.6} d={2.4} y={-2} fcls={`t3-bike bc${hs(`m${i}`) % 4}`} /><Box w={3.6} h={2} d={2.6} x={-1.5} y={-4.6} only="top" fcls="t3-seat" /></div>)}
    <div className="t3-box" style={{ transform: `translate3d(250px,0,-196px)` }}><span className="t3-psign car"><b>P</b>CARS</span></div>
    <div className="t3-box" style={{ transform: `translate3d(-258px,0,-196px)` }}><span className="t3-psign bike"><b>P</b>BIKES</span></div>
    {/* boundary wall with gates */}
    {wall(2 * WALL_X, 4, 0, -WALL_Z, 'wb')}{wall(4, 2 * WALL_Z, -WALL_X, 0, 'wl')}{wall(4, 2 * WALL_Z, WALL_X, 0, 'wr')}
    {wall(WALL_X - GATE_X - 24, 4, -(WALL_X + GATE_X + 24) / 2, WALL_Z, 'f1')}{wall(2 * (GATE_X - 24), 4, 0, WALL_Z, 'f2')}{wall(WALL_X - GATE_X - 24, 4, (WALL_X + GATE_X + 24) / 2, WALL_Z, 'f3')}
    {gate(-GATE_X, 'entry', 1)}{gate(GATE_X, 'exit', 2)}
    {TREES.map(([x, z, k], i) => <div key={i} className="t3-box" style={{ transform: `translate3d(${x}px,0,${z}px)` }}><span className={`t3-tree tv${i % 3}`} style={{ '--k': k } as CSSProperties} /></div>)}
    {/* traffic: ring road + street */}
    {CARS.map((c, i) => <div key={i} className={`t3-box t3-carwrap ${c.lane}`} style={{ animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` }}>
      <Box w={17} h={4.5} d={8.5} y={-1} fcls={`t3-car cc${c.c}`} /><Box w={9} h={3.6} d={7.4} x={-1} y={-5.5} fcls="t3-cabin" />
    </div>)}
    {[0, 1, 2].map((i) => <div key={`s${i}`} className="t3-box t3-carwrap s" style={{ animationDuration: `${26 + i * 4}s`, animationDelay: `${-i * 9}s`, animationDirection: i === 1 ? 'reverse' : 'normal' }}>
      <div className="t3-box" style={{ transform: `translateZ(${i === 1 ? 12 : -4}px)` }}><Box w={17} h={4.5} d={8.5} y={-1} fcls={`t3-car cc${(i * 2 + 1) % 6}`} /><Box w={9} h={3.6} d={7.4} x={-1} y={-5.5} fcls="t3-cabin" /></div>
    </div>)}
  </>
})

/** Distant skyline: a cluster of tall towers on the left (4), on the right (6) and a hazy back row behind the colony. [x, z, w, h] */
const SKY: [number, number, number, number][] = [
  [-1010, -140, 92, 300], [-1150, -430, 84, 250], [-1020, -720, 100, 340], [-1290, -260, 78, 210],
  [1000, -90, 96, 280], [1130, -380, 86, 340], [1010, -660, 98, 260], [1280, -200, 80, 230], [1260, -560, 94, 310], [1150, -900, 88, 220],
  ...Array.from({ length: 9 }, (_, i) => { const k = hs(`sky${i}`); return [-1300 + i * 330 + (k % 40), -1380 - ((k >> 3) % 90), 70 + (k % 34), 130 + ((k >> 5) % 130)] as [number, number, number, number] }),
]
const COLONY_X = 700
const FAR_CARS: { x0: number; z0: number; x1: number; z1: number; r: number; dur: number; delay: number; c: number }[] = [
  { x0: -1100, z0: -620, x1: 1100, z1: -620, r: 0, dur: 60, delay: 0, c: 1 }, { x0: 1100, z0: -600, x1: -1100, z1: -600, r: 180, dur: 70, delay: -20, c: 3 },
  { x0: -478, z0: -620, x1: -478, z1: 380, r: -90, dur: 52, delay: -8, c: 0 }, { x0: -462, z0: 380, x1: -462, z1: -620, r: 90, dur: 58, delay: -30, c: 2 }, { x0: 478, z0: -620, x1: 478, z1: 380, r: -90, dur: 56, delay: -18, c: 4 }, { x0: 462, z0: 380, x1: 462, z1: -620, r: 90, dur: 62, delay: -44, c: 1 },
  { x0: -1100, z0: 322, x1: 1100, z1: 322, r: 0, dur: 50, delay: -12, c: 2 }, { x0: 1100, z0: 338, x1: -1100, z1: 338, r: 180, dur: 54, delay: -33, c: 0 },
  { x0: -708, z0: -700, x1: -708, z1: 330, r: -90, dur: 48, delay: -6, c: 3 }, { x0: 692, z0: 330, x1: 692, z1: -700, r: 90, dur: 56, delay: -27, c: 5 }]

/** A residential colony: plots with compound walls, houses facing a tree-lined internal street. */
function Colony({ sd }: { sd: 1 | -1 }) {
  const xs = sd * COLONY_X
  const rows = Array.from({ length: 10 }, (_, i) => i)
  return <>
    <Plane w={330} d={1000} x={xs} z={-250} y={2.6} cls="t3-colony" />
    <Plane w={32} d={1000} x={xs} z={-250} y={2.8} cls="t3-road v" />
    <Plane w={9} d={1000} x={xs - 21} z={-250} y={2.7} cls="t3-walk" /><Plane w={9} d={1000} x={xs + 21} z={-250} y={2.7} cls="t3-walk" />
    {[-1, 1].flatMap((c) => rows.map((i) => {
      const x = xs + c * 70, z = -700 + i * 92, k = hs(`h${sd}${c}${i}`), w = 30 + (k % 12), d = 26 + ((k >> 3) % 10), h = 15 + ((k >> 5) % 8), hx = x + c * 14
      return <Fragment key={`${c}${i}`}>
        <Plane w={100} d={78} x={x} z={z} y={3} cls="t3-plot" />
        <Plane w={40} d={14} x={x - c * 22} z={z + 14} y={3.2} cls="t3-drive" />
        <div className="t3-box" style={{ transform: `translate3d(${hx}px,0,${z}px) rotateY(${-c * 90}deg)` }}>
          <Box w={w} h={h} d={d} fcls={`t3-house hc${k % 6}`} /><Box w={w + 5} h={5} d={d + 5} y={-h} only="top" fcls={`t3-hroof rc${(k >> 2) % 3}`} /><Box w={w * .5} h={5} d={d * .6} y={-h - 5} only="top" fcls={`t3-hroof rc${(k >> 2) % 3}`} />
        </div>
                {k % 3 !== 0 && <div className="t3-box" style={{ transform: `translate3d(${x + c * 40}px,0,${z - 24}px)` }}><span className={`t3-tree tv${k % 3}`} style={{ '--k': 0.8 } as CSSProperties} /></div>}
      </Fragment>
    }))}
  </>
}

/** Surroundings: distant skyline, colonies, side roads, avenue trees, far traffic. */
const Surroundings = memo(function Surroundings() {
  return <>
    <Plane w={2600} d={40} x={0} z={-610} y={2.5} cls="t3-road h" />
    <Plane w={40} d={1040} x={-470} z={-110} y={2.5} cls="t3-road v" /><Plane w={40} d={1040} x={470} z={-110} y={2.5} cls="t3-road v" />
    {SKY.map(([x, z, w, h], i) => <Box key={`sk${i}`} w={w} h={h} d={w * .8} x={x} z={z} fcls={`t3-far fb${i % 4}`} />)}
    <Colony sd={-1} /><Colony sd={1} />
    {Array.from({ length: 18 }, (_, i) => { const sd = i % 2 ? 1 : -1, row = i >> 1; return [`l${i}`, sd * (470 + (row % 2 ? 30 : -30)), -540 + row * 105] as const }).map(([key, x, z]) =>
      <div key={key} className="t3-box" style={{ transform: `translate3d(${x}px,0,${z}px)` }}><span className="t3-tree tv1" style={{ '--k': 1 } as CSSProperties} /></div>)}
    {Array.from({ length: 16 }, (_, i) => <div key={`bt${i}`} className="t3-box" style={{ transform: `translate3d(${-1050 + i * 140}px,0,${i % 2 ? -650 : -575}px)` }}><span className={`t3-tree tv${i % 3}`} style={{ '--k': 1 } as CSSProperties} /></div>)}
    {FAR_CARS.map((c, i) => <div key={`fc${i}`} className="t3-box t3-carwrap g" style={{ '--x0': `${c.x0}px`, '--z0': `${c.z0}px`, '--x1': `${c.x1}px`, '--z1': `${c.z1}px`, '--cr': `${c.r}deg`, animationDuration: `${c.dur}s`, animationDelay: `${c.delay}s` } as CSSProperties}>
      <Box w={17} h={4.5} d={8.5} y={-1} fcls={`t3-car cc${c.c}`} /><Box w={9} h={3.6} d={7.4} x={-1} y={-5.5} fcls="t3-cabin" /></div>)}
  </>
})

/** Inside the tower (visible through the glass): a zig-zag staircase with people, plus two lifts running up and down a glass shaft. */
const InnerCore = memo(function InnerCore({ n, show, lite }: { n: number; show: boolean; lite: boolean }) {
  const X = -W / 2 + 14, ZC = 38, RUN = 52, ang = (Math.atan(FH / (2 * RUN)) * 180) / Math.PI, L = Math.hypot(2 * RUN, FH), H = n * FH
  const LX = -W / 2 + 25, LZ = -D / 2 + 34
  return <div className="t3-box t3-xstairs" style={{ opacity: show ? 1 : 0 }}>
    {Array.from({ length: n }, (_, i) => {
      const up = i % 2 === 0, zs = ZC + (up ? RUN : -RUN), ze = ZC + (up ? -RUN : RUN), y0 = -i * FH - 3, y1 = -(i + 1) * FH - 3, ym = (y0 + y1) / 2
      return <Fragment key={i}>
        <Plane w={22} d={L} x={X} z={ZC} y={ym} cls="t3-flight" style={{ transform: `translate3d(${X}px,${ym}px,${ZC}px) rotateX(${90 + (up ? -ang : ang)}deg)` }} />
        <Plane w={22} d={22} x={X} z={ze + (ze > ZC ? 11 : -11)} y={y1} cls="t3-landing" />
        {[-1, 1].map((sd) => <i key={`rl${sd}`} className="t3-f t3-rail" style={{ width: L, height: 9, left: -L / 2, top: -9, transform: `translate3d(${X + sd * 11}px,${ym}px,${ZC}px) rotateY(90deg) rotateZ(${up ? -ang : ang}deg)`, backfaceVisibility: 'visible' }} />)}
        {(lite ? [0] : [0, 1]).map((p) => <div key={p} className="t3-box t3-climb" style={{ '--y0': `${y0}px`, '--z0': `${zs}px`, '--y1': `${y1}px`, '--z1': `${ze}px`, '--cx': `${X + (p ? 5 : -5)}px`, animationDuration: `${16 + ((i * 3 + p * 5) % 6)}s`, animationDelay: `-${(i * 5 + p * 9) % 17}s`, animationDirection: p ? 'alternate-reverse' : 'alternate' } as CSSProperties}><span className={`t3-walker pc${(i + p * 2) % 5}`} /></div>)}
      </Fragment>
    })}
    {/* solid interior walls behind the stairs / lifts, so the landscape no longer shows through the building */}
    <i className="t3-f t3-iwall" style={{ width: D - 4, height: H, left: -(D - 4) / 2, top: -H, transform: `translate3d(${-W / 2 + CORE_W + 2}px,0,0) rotateY(-90deg)` }} />
    <i className="t3-f t3-iwall s" style={{ width: CORE_W, height: H, left: -CORE_W / 2, top: -H, transform: `translate3d(${-W / 2 + CORE_W / 2 + 1}px,0,${-D / 2 + 2}px)` }} />
    <i className="t3-f t3-iwall s" style={{ width: CORE_W, height: H, left: -CORE_W / 2, top: -H, transform: `translate3d(${-W / 2 + CORE_W / 2 + 1}px,0,${D / 2 - 2}px) rotateY(180deg)` }} />
    <Box w={46} h={H} d={58} x={LX} z={LZ} fcls="t3-shaft" />
    {[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => <Box key={`sp${a}${b}`} w={2.5} h={H} d={2.5} x={LX + a * 23} z={LZ + b * 29} fcls="t3-xcol" />)}
    {[0, 1].map((k) => <div key={`lf${k}`} className="t3-box t3-lift" style={{ '--lx': `${LX + (k ? 11 : -11)}px`, '--lz': `${LZ}px`, '--base': '-3px', '--mid': `${-3 - Math.round(n / 2) * FH}px`, '--top': `${-3 - (n - 1) * FH}px`, animationDuration: `${26 + k * 9}s`, animationDelay: `-${k * 13}s` } as CSSProperties}>
      <Box w={20} h={27} d={30} fcls="t3-liftcar" front={<span className="t3-ldoor" />} /><span className={`t3-walker pc${k * 3}`} style={{ marginLeft: -3 }} /><span className={`t3-walker pc${k + 1}`} style={{ marginLeft: 4 }} />
    </div>)}
  </div>
})

/** Inside one office (floor / office view): glass cubicles, desks, chairs, PCs and people working or walking around. */
const RoomInterior = memo(function RoomInterior({ w, d, id, on, n }: { w: number; d: number; id: string; on: boolean; n: number }) {
  const rows = Math.max(1, Math.floor((d - 8) / 17)), cols = Math.max(1, Math.floor((w - 4) / 22)), cap = rows * cols
  const desks = on ? Math.min(cap, Math.max(2, n)) : 0, cw = (w - 4) / cols, rh = (d - 8) / rows, h = hs(id)
  const spots = Array.from({ length: desks }, (_, i) => { const r = i % rows, c = Math.floor(i / rows) % cols; return { x: -w / 2 + 2 + cw * (c + 0.5), z: -d / 2 + 4 + rh * (r + 0.5), k: (h + i * 3) % 5 } })
  return <>
    <Plane w={w - 1} d={d - 1} x={0} z={0} y={-0.4} cls="t3-rfloor" />
    {spots.map((p, i) => <Fragment key={i}>
      <i className="t3-f t3-part" style={{ width: cw * 0.92, height: 10, left: -cw * 0.46, top: -10, transform: `translate3d(${p.x}px,0,${p.z - rh * 0.46}px)`, backfaceVisibility: 'visible' }} />
      <Plane w={cw * 0.78} d={rh * 0.36} x={p.x} z={p.z + rh * 0.12} y={-5.5} cls="t3-desk" />
      <div className="t3-box" style={{ transform: `translate3d(${p.x}px,0,${p.z - rh * 0.1}px)` }}><span className={`t3-w3 pc${p.k}`} /></div>
    </Fragment>)}
    {on && Array.from({ length: desks >= 5 ? 2 : 1 }, (_, k) => <div key={`w${k}`} className="t3-box t3-rwalk" style={{ '--wx': `${-w / 2 + 6 + ((h >> k) % 3) * Math.max(2, (w - 12) / 3)}px`, '--z0': `${-d / 2 + 6}px`, '--z1': `${d / 2 - 6}px`, animationDuration: `${9 + ((h + k * 5) % 6)}s`, animationDelay: `-${(h + k * 4) % 9}s`, animationDirection: k ? 'alternate-reverse' : 'alternate' } as CSSProperties}><span className={`t3-walker pc${(h + k * 2) % 5}`} /></div>)}
  </>
})

type View = 'tower' | 'floor' | 'office'

export function Tower3D({ towers, floors, offices, tenantName, live, onOpenOffice, initialTowerId, staff }: Tower3DProps) {
  const [towerId, setTowerId] = useState(initialTowerId ?? towers[0]?.id)
  const [view, setView] = useState<View>('tower')
  const [floorId, setFloorId] = useState<string | null>(null)
  const [officeId, setOfficeId] = useState<string | null>(null)
  const [hoverFloor, setHoverFloor] = useState<string | null>(null)
  const [yaw, setYaw] = useState(48)
  const [look, setLook] = useState(0.1)
  const [zoom, setZoom] = useState(1)
  const [oy, setOy] = useState(-24)
  const [op, setOp] = useState(40)
  const [oz, setOz] = useState(1)
  const [lite, setLite] = useState(false)
  const [fs, setFs] = useState(false)
  const [visible, setVisible] = useState(true)
  const [pan, setPan] = useState({ x: 0, z: 0 })
  const [dragging, setDragging] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [roomsOn, setRoomsOn] = useState(false)
  const [tod, setTod] = useState<Phase | 'auto'>('auto')
  const [clock, setClock] = useState(() => new Date())
  useEffect(() => { const t = setInterval(() => setClock(new Date()), 60000); return () => clearInterval(t) }, [])
  const phase: Phase = tod === 'auto' ? phaseAt(clock) : tod
  const staffOf = useCallback((id: string) => (staff ? staff(id) : 2 + (hs(id) % 4)), [staff])
  const [size, setSize] = useState({ w: 900, h: 600 })
  const stageRef = useRef<HTMLDivElement>(null), run = useRef(0), drag = useRef<{ x: number; y: number; yaw: number; look: number; px: number; pz: number; pan: boolean; moved: boolean } | null>(null), moved = useRef(false), raf = useRef(0), sTowerRef = useRef(1), yawRef = useRef(yaw), lookRef = useRef(0.1), panRef = useRef({ x: 0, z: 0 }), zoomRef = useRef(1)
  yawRef.current = yaw; lookRef.current = look; panRef.current = pan; zoomRef.current = zoom

  const tower = towers.find((t) => t.id === towerId) ?? towers[0]
  const tFloors = useMemo(() => floors.filter((f) => f.towerId === tower?.id).sort((a, b) => a.number - b.number), [floors, tower])
  const N = tFloors.length, towerH = N * FH
  const floor = tFloors.find((f) => f.id === floorId) ?? null, fIdx = floor ? tFloors.indexOf(floor) : -1
  const fOffices = useMemo(() => (floor ? offices.filter((o) => o.floorId === floor.id) : []), [offices, floor])
  const rooms = useMemo(() => layoutRooms(fOffices), [fOffices])
  const roomsByFloor = useMemo(() => new Map(tFloors.map((f) => [f.id, layoutRooms(offices.filter((o) => o.floorId === f.id))])), [tFloors, offices])
  const room = rooms.find((r) => r.o.id === officeId) ?? null

  useEffect(() => {
    const el = stageRef.current; if (!el) return
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight })); ro.observe(el)
    setSize({ w: el.clientWidth, h: el.clientHeight }); return () => ro.disconnect()
  }, [])

  /* pause every animation while the explorer is scrolled out of view */
  useEffect(() => {
    const el = stageRef.current; if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting)); io.observe(el); return () => io.disconnect()
  }, [])

  /* scroll up / down = move the camera up / down the building (ground level → higher view) */
  useEffect(() => {
    const el = stageRef.current; if (!el || (view !== 'tower' && view !== 'office')) return
    const onWheel = (e: WheelEvent) => { e.preventDefault(); if (view === 'office') { setOz((z) => Math.min(2.4, Math.max(0.55, z * Math.exp(-e.deltaY * 0.0015)))); return }
      if (e.ctrlKey) setZoom((z) => Math.min(2.6, Math.max(0.45, z * Math.exp(-e.deltaY * 0.01)))); else setLook((l) => Math.min(1, Math.max(0, l - e.deltaY * 0.0011))) }
    el.addEventListener('wheel', onWheel, { passive: false }); return () => el.removeEventListener('wheel', onWheel)
  }, [view])

  const changeView = useCallback((next: () => void) => { setSwitching(true); next(); setTimeout(() => setSwitching(false), 1000) }, [])

  /* ── navigation ── */
  const reset = () => { setOfficeId(null) }
  const toTower = () => { run.current++; changeView(() => { setView('tower'); reset(); setRoomsOn(false); setTimeout(() => setFloorId(null), 700) }) }
  const toFloor = (id: string) => {
    run.current++
    changeView(() => { setFloorId(id); setView('floor'); reset(); setYaw((y) => near(-6, y)) })
    setRoomsOn(false); setTimeout(() => setRoomsOn(true), 650)
  }
  const goToOffice = (id: string) => { if (!rooms.some((x) => x.o.id === id)) return; run.current++; setOfficeId(id); setView('office'); setSwitching(true); setTimeout(() => setSwitching(false), 1000) }
  const clickRoom = (id: string) => goToOffice(id)
  const backToFloor = () => { run.current++; changeView(() => { setView('floor'); reset() }) }

  /* ── drag to orbit (tower view) ── */
  const onDown = (e: React.PointerEvent) => {
    if ((view !== 'tower' && view !== 'office') || (e.target as HTMLElement).closest('.t3-tod,.t3-updn,.t3-ctrl,.t3-fs')) return
    moved.current = false; drag.current = { x: e.clientX, y: e.clientY, yaw: view === 'office' ? oy : yawRef.current, look: view === 'office' ? op : lookRef.current, px: panRef.current.x, pz: panRef.current.z, pan: e.button === 2 || e.shiftKey, moved: false }; setDragging(true)
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y; if (Math.abs(dx) + Math.abs(dy) > 5) moved.current = true
    if (raf.current) return
    raf.current = requestAnimationFrame(() => { raf.current = 0
    if (view === 'office') { setOy(Math.min(40, Math.max(-60, d.yaw + dx * 0.3))); setOp(Math.min(68, Math.max(16, d.look + dy * 0.2))); return }
    if (d.pan) { // grab the ground and drag it
      const th = (yawRef.current * Math.PI) / 180, sc = Math.max(0.3, sTowerRef.current), vx = -dx / sc, vz = (-dy / sc) * 1.4
      setPan({ x: Math.max(-900, Math.min(900, d.px + vx * Math.cos(th) - vz * Math.sin(th))), z: Math.max(-900, Math.min(900, d.pz + vx * Math.sin(th) + vz * Math.cos(th))) })
    } else { setYaw(d.yaw + dx * 0.4); setLook(Math.min(1, Math.max(0, d.look + dy * 0.0035))) }
    })
  }
  const onUp = () => { drag.current = null; setDragging(false) }

  /* ── camera ── */
  const sw = size.w, sh = size.h
  const sTower = 0.66 * Math.min(sh / (towerH * 1.25), sw / (W * 2.5)); sTowerRef.current = sTower * zoom
  const sFloor = Math.min(sw / (W * 1.12), sh / (D * 0.95 + 120))
  const ryFixed = near(-6, yaw)
  let cam = { s: sTower * zoom, rx: -(4 + look * 66), ry: yaw, fx: pan.x, fy: -towerH * (0.3 + 0.3 * look), fz: pan.z }
  const topWorldY = -(fIdx * FH + FT) - 4
  if (view === 'floor') cam = { s: sFloor, rx: -58, ry: ryFixed, fx: 0, fy: topWorldY, fz: 0 }
  let worldTransition: string | undefined
  if (view === 'office' && room) {
    const { Wo, Do } = officeSize(room.w, room.d)
    cam = { s: Math.min(sw / (Wo * 1.45), sh / (Do * 0.82 + OFFICE_H * 1.3)) * oz, rx: -op, ry: oy, fx: 0, fy: -OFFICE_H * 0.28, fz: OFFICE_Z }
  }
  const camStyle = { transform: `scale(${cam.s}) rotateX(${cam.rx}deg) rotateY(${cam.ry}deg)`, '--rx': `${cam.rx}deg`, '--ry': `${cam.ry}deg` } as CSSProperties
  const worldStyle: CSSProperties = { transform: `translate3d(${-cam.fx}px,${-cam.fy}px,${-cam.fz}px)`, transition: worldTransition }
  const useAnim = switching || view !== 'tower'
  const faceFront = Math.cos((cam.ry * Math.PI) / 180) > -0.05
  const faceRight = Math.sin((cam.ry * Math.PI) / 180) < 0.05
  // screen y where the land ends in the viewing direction: the distant skyline is placed exactly there, so it stands on the ground
  const hz = (() => {
    const a = (cam.ry * Math.PI) / 180, p = (Math.abs(cam.rx) * Math.PI) / 180, ux = Math.sin(a), uz = -Math.cos(a), oz0 = cam.fz - GROUND_Z
    const b = cam.fx * ux + oz0 * uz, R = -b + Math.sqrt(Math.max(0, b * b - (cam.fx ** 2 + oz0 ** 2) + (GROUND_R * 0.97) ** 2)), Y = 3 - cam.fy
    return sh * 0.5 + ((sh * 0.02 + cam.s * (Y * Math.cos(p) - R * Math.sin(p))) * 1500) / (1500 + Y * Math.sin(p) + R * Math.cos(p))
  })()

  const occ = (fid: string) => { const l = offices.filter((o) => o.floorId === fid); return { n: l.length, occ: l.filter((o) => o.tenantId).length } }
  const hov = hoverFloor ? tFloors.find((f) => f.id === hoverFloor) : null
  const selOffice = room?.o
  useEffect(() => {
    const on = () => setFs(!!document.fullscreenElement && document.fullscreenElement === stageRef.current)
    document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggleFs = () => {
    const el = stageRef.current; if (!el) return
    if (document.fullscreenElement) void document.exitFullscreen?.()
    else if (el.requestFullscreen) void el.requestFullscreen().catch(() => undefined)
  }

  if (!tower) return null
  return (
    <div className="t3">
      <div ref={stageRef} className={`t3-stage t3-ph-${phase} ${view !== 'tower' || !visible ? 't3-calm' : ''} ${dragging ? 'drag t3-moving' : ''} ${view === 'office' ? 't3-inside' : ''} ${lite ? 't3-lite' : ''}`} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerLeave={onUp} onContextMenu={(e) => { if (view === 'tower') e.preventDefault() }} onClickCapture={(e) => { if (moved.current) { e.stopPropagation(); moved.current = false } }}>
        <span className="t3-stars" /><span className="t3-orb" />
        {view === 'tower' && <span className="t3-hz" style={{ top: hz - 84, height: Math.max(sh - hz + 90, 120) }}><i className="t3-city" /><i className="t3-hills" /></span>}
        <span className="t3-cloud" style={{ width: 150, height: 26, top: '12%', animationDuration: '70s' }} />
        <span className="t3-cloud" style={{ width: 110, height: 20, top: '26%', animationDuration: '95s', animationDelay: '-40s', opacity: .6 }} />
        <span className="t3-cloud" style={{ width: 190, height: 30, top: '6%', animationDuration: '120s', animationDelay: '-80s', opacity: .5 }} />

        <div className={`t3-cam ${useAnim ? 'anim' : ''}`} style={camStyle}>
          <div className="t3-world" style={worldStyle}>
            <div className="t3-box" style={{ display: view === 'office' ? 'none' : undefined }}>
            <Landscape />{!lite && <div className="t3-box" style={{ display: view === 'tower' ? undefined : 'none' }}><Surroundings /></div>}
            <Box w={W + 36} h={7} d={D + 36} fcls="t3-podium" />
            <InnerCore n={N} show={view === 'tower'} lite={lite} />
            <Box w={96} h={3} d={30} x={0} y={-24} z={D / 2 + 15} fcls="t3-canopy" />
            {[-42, 42].map((x) => <Box key={`cp${x}`} w={3} h={17} d={3} x={x} y={-7} z={D / 2 + 26} fcls="t3-xcol" />)}

            {/* floors */}
            {tFloors.map((f, i) => {
              const focused = view !== 'tower' && f.id === floorId, above = view !== 'tower' && i > fIdx, below = view !== 'tower' && i < fIdx
              const lift = above ? 520 : focused ? 4 : 0
              return (
                <div key={f.id} className={`t3-box t3-floor ${focused ? 'on' : ''} ${above ? 'gone' : ''} ${below ? 'dim below' : ''}`}
                  style={{ transform: `translate3d(0,${-i * FH - lift}px,0)` }}
                  onClick={(e) => { if (!above && !below && view === 'tower') { e.stopPropagation(); toFloor(f.id) } else if (below) { e.stopPropagation(); toFloor(f.id) } }}
                  onMouseEnter={() => setHoverFloor(f.id)} onMouseLeave={() => setHoverFloor(null)}>
                  <Box w={W} h={FT} d={D} fcls={`t3-glass ${i % 2 ? 'alt' : ''}`}
                    front={<><Cabins rooms={roomsByFloor.get(f.id) ?? []} side="front" staff={staffOf} people={!lite && faceFront} />{i === 0 ? <><span className="t3-door" style={{ position: 'absolute', left: W / 2 - 34, bottom: 0, width: 68, height: FT - 2 }} /></> : i === Math.min(N - 1, 2) ? <span className="t3-sign" style={{ position: 'absolute', left: W / 2 - 80, top: 3, width: 160, height: FT - 7, borderRadius: 3 }}>{tower.name}</span> : undefined}</>} back={<Cabins rooms={roomsByFloor.get(f.id) ?? []} side="back" staff={staffOf} people={!lite && !faceFront} />}
                    right={<Cabins rooms={roomsByFloor.get(f.id) ?? []} side="right" staff={staffOf} people={!lite && faceRight} />} />

                  {/* floor plan (only for the focused floor) */}
                  {focused && <>
                    <Plane w={W - CORE_W - 12} d={CORR * 2} x={CORE_W / 2 + 1} z={0} y={-FT - 0.6} cls="t3-corr" />
                    <Box w={CORE_W - 4} h={ROOM_H + 8} d={60} x={-W / 2 + CORE_W / 2 + 2} y={-FT} z={-D / 2 + 34} fcls="t3-core" top={<span className="t3-core-t">LIFT</span>} />
                    {/* L-shaped staircase: landing in the bottom-left corner, walk up the bottom-row flight, turn at the landing, keep climbing toward the lift side */}
                    <Box w={22} h={15} d={22} x={-157} y={-FT} z={80} fcls="t3-stairs" />
                    {[0, 1, 2, 3].map((n) => <Box key={`sa${n}`} w={22} h={18.5 + n * 3.5} d={9} x={-157} y={-FT} z={64.5 - n * 9} fcls="t3-stairs" />)}
                    {[0, 1, 2].map((n) => <Box key={`sb${n}`} w={9} h={11 - n * 3.5} d={22} x={-141.5 + n * 9} y={-FT} z={80} fcls="t3-stairs" />)}
                    {rooms.map((r, k) => {
                      const lv = live.get(r.o.id), sel = r.o.id === officeId, cls = roomCls(r.o, lv)
                      return <Box key={r.o.id} w={r.w} h={ROOM_H} d={r.d} x={r.x} y={-FT} z={r.z} sy={roomsOn ? 1 : 0.001} cls={`t3-room ${cls} ${sel ? 'sel' : ''} ${view === 'office' && !sel ? 'fade' : ''}`}
                        style={{ transitionDelay: roomsOn ? `${k * 60}ms` : '0ms' }} onClick={() => clickRoom(r.o.id)}
                        label={<><i /><b>{r.o.number}</b></>} lup={r.w < 46 && k % 2 ? 12 : 0}
                        kids={<RoomInterior w={r.w} d={r.d} id={r.o.id} on={r.o.status === 'Occupied'} n={staffOf(r.o.id)} />} />
                    })}
                  </>}
                </div>
              )
            })}

            {/* roof + antenna (hidden when exploring a floor) */}
            <div className="t3-box" style={{ transform: `translate3d(0,${-towerH - (view === 'tower' ? 0 : 520)}px,0)`, transition: 'transform .95s cubic-bezier(.6,.02,.2,1)' }}>
              <Box w={W * 0.5} h={9} d={D * 0.5} fcls="t3-roof" />
              <Box w={3} h={46} d={3} y={-9} fcls="t3-ant" />
              <Box w={34} h={11} d={22} x={-W * 0.17} z={D * 0.1} y={-9} fcls="t3-hvac" /><Box w={26} h={9} d={18} x={W * 0.14} z={-D * 0.08} y={-9} fcls="t3-hvac" /><Box w={18} h={14} d={18} x={-W * 0.06} z={-D * 0.13} y={-9} fcls="t3-tank" />
              <Box w={7} h={7} d={7} y={-55} fcls="t3-beacon" />
            </div>
            </div>
            {view === 'office' && room && selOffice && <div className="t3-box" style={{ transform: `translate3d(0,0,${OFFICE_Z}px)` }}>
              <OfficeScene w={room.w} d={room.d} id={selOffice.id} number={selOffice.number} company={tenantName(selOffice.tenantId)} status={selOffice.status} staff={staffOf(selOffice.id)} inside={live.get(selOffice.id)?.inside ?? 0} pending={live.get(selOffice.id)?.pending ?? 0} />
            </div>}
          </div>
        </div>

        {/* HUD */}
        <div className="t3-hud" style={{ left: 14, top: 14 }}>
          <span className="t3-chip dark">{view === 'tower' ? (hov ? `${hov.name} · ${occ(hov.id).occ}/${occ(hov.id).n} occupied · click to enter` : `${tower.name} · ${N} floors — drag to look around · scroll = height · right-drag / Shift+drag = move · Ctrl+scroll = zoom`) : view === 'floor' ? `${floor?.name} · click an office for details` : `Office ${selOffice?.number}${selOffice && tenantName(selOffice.tenantId) ? ' · ' + tenantName(selOffice.tenantId) : ''} — drag to look around · scroll to zoom`}</span>
        </div>
        <div className="t3-tod" onPointerDown={(e) => e.stopPropagation()}>{PHASES.map(([k, l]) => <button key={k} className={tod === k ? 'on' : ''} onClick={() => setTod(k)} title={k === 'auto' ? `Follows your clock (now: ${phaseAt(clock)})` : l}>{l}</button>)}<button className={lite ? 'on lite' : 'lite'} title='Lite mode for slow computers: hides the far colony / skyline and the people at desks, and stops the traffic' onClick={() => setLite((v) => !v)}>⚡ Lite</button></div>
        <button className="t3-fs" title={fs ? 'Exit full screen (Esc)' : 'Full screen'} onPointerDown={(e) => e.stopPropagation()} onClick={toggleFs}>{fs ? '⤡ Exit full screen' : '⛶ Full screen'}</button>
        {view === 'tower' && <div className="t3-updn" onPointerDown={(e) => e.stopPropagation()}><button title="Camera up" onClick={() => setLook((l) => Math.min(1, l + 0.2))}>▲</button><i><b style={{ height: `${look * 100}%` }} /></i><button title="Camera down (ground level)" onClick={() => setLook((l) => Math.max(0, l - 0.2))}>▼</button><button title="Zoom in" onClick={() => setZoom((z) => Math.min(2.6, z * 1.2))}>+</button><button title="Zoom out" onClick={() => setZoom((z) => Math.max(0.45, z / 1.2))}>−</button><button title="Reset view" onClick={() => { setYaw(48); setLook(0.1); setZoom(1); setPan({ x: 0, z: 0 }) }}>⟲</button></div>}
        {view !== 'tower' && <div className="t3-ctrl" style={{ right: 14, top: 14 }}>
          {view === 'office' && <button className="t3-btn" onClick={backToFloor}>← Floor plan</button>}
          <button className="t3-btn" onClick={toTower}>⌂ Whole tower</button>
        </div>}
      </div>

      {/* side panel */}
      <aside className="t3-panel">
        <div className="t3-tabs">{towers.map((t) => <button key={t.id} className={`t3-tab ${t.id === tower.id ? 'on' : ''}`} onClick={() => { run.current++; setTowerId(t.id); setView('tower'); setFloorId(null); setOfficeId(null); setRoomsOn(false) }}>{t.name}</button>)}</div>
        <div className="t3-card">
          <div className="t3-crumb"><button onClick={toTower}>{tower.name}</button>{floor && <> › <button onClick={backToFloor}>{floor.name}</button></>}{selOffice && <> › <b>Office {selOffice.number}</b></>}</div>
        </div>
        {view === 'tower' && <div className="t3-card"><div className="t3-h">Floors — click to enter</div>
          <div className="t3-list">{[...tFloors].reverse().map((f) => { const c = occ(f.id); return <button key={f.id} className="t3-row" onClick={() => toFloor(f.id)} onMouseEnter={() => setHoverFloor(f.id)} onMouseLeave={() => setHoverFloor(null)}><span className="n">{f.name}</span><span className="s">{c.occ}/{c.n}</span><span className="t3-bar"><i style={{ width: `${c.n ? (c.occ / c.n) * 100 : 0}%` }} /></span></button> })}</div></div>}
        {view === 'floor' && floor && (() => { const l = fOffices, occN = l.filter((o) => o.tenantId).length, area = l.reduce((a, o) => a + o.area, 0), rent = l.reduce((a, o) => a + (o.rent || 0), 0), vis = l.reduce((a, o) => a + (live.get(o.id)?.inside ?? 0), 0), pend = l.reduce((a, o) => a + (live.get(o.id)?.pending ?? 0), 0)
          return <div className="t3-card"><div className="t3-h">{floor.name} · overview</div>
            <div className="t3-kv"><div><small>Offices</small><span>{l.length}</span></div><div><small>Occupied</small><span>{occN} · {l.length - occN} vacant</span></div><div><small>Total area</small><span>{area.toLocaleString('en-IN')} sqft</span></div><div><small>Visitors inside</small><span>{vis}</span></div><div><small>Waiting</small><span>{pend}</span></div></div></div> })()}
        {view !== 'tower' && <div className="t3-card"><div className="t3-h">{floor?.name} · offices</div>
          <div className="t3-list">{rooms.map((r) => <button key={r.o.id} className={`t3-row ${r.o.id === officeId ? 'on' : ''}`} onClick={() => clickRoom(r.o.id)}><span className="n">{r.o.number}</span><span>{tenantName(r.o.tenantId) ?? '—'}</span><span className="s">{live.get(r.o.id)?.inside ? 'visitor inside' : live.get(r.o.id)?.pending ? 'visitor waiting' : r.o.status}</span></button>)}</div></div>}
        {selOffice && <div className="t3-card"><div className="t3-h">Office {selOffice.number}</div>
          <div className="t3-kv"><div><small>Company</small><span>{tenantName(selOffice.tenantId) ?? 'Vacant'}</span></div><div><small>Status</small><span>{selOffice.status}</span></div><div><small>Area</small><span>{selOffice.area.toLocaleString('en-IN')} sqft</span></div><div><small>Type</small><span>{selOffice.type}</span></div><div><small>Visitors</small><span>{(live.get(selOffice.id)?.inside ?? 0)} in · {(live.get(selOffice.id)?.pending ?? 0)} waiting</span></div></div>
          <div className="t3-act"><button className="p" onClick={() => onOpenOffice?.(selOffice.id)}>Open office →</button></div></div>}
        <div className="t3-card"><div className="t3-legend">{[['#4ade80', 'Occupied'], ['#cbd5e1', 'Vacant'], ['#fbbf24', 'Visitor waiting'], ['#60a5fa', 'Visitor inside'], ['#f87171', 'Maintenance'], ['#c084fc', 'Reserved']].map(([c, l]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</div></div>
      </aside>
    </div>
  )
}
