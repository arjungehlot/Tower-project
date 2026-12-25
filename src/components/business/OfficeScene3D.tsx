import { Fragment, memo, type CSSProperties, type ReactNode } from 'react'
import { Box, Plane, hs } from './t3parts'

/** The detailed "inside the office" cut-away shown when one office is opened: glass walls, carpet, desks with PCs,
 *  chairs, 3D people typing, people walking around, meeting table with visitors, plants, shelves and windows.
 *  It is built far away from the tower (OFFICE_Z) so the camera can fly to it. */
export const OFFICE_Z = -5200
export const OFFICE_H = 88

export function officeSize(roomW: number, roomD: number) {
  return { Wo: Math.round(Math.min(430, Math.max(250, roomW * 5.2))), Do: Math.round(Math.min(300, Math.max(230, roomD * 3.6))) }
}

const SH = ['#2f5fa8', '#b23a3a', '#2f6b2f', '#6a4c9c', '#c2622c', '#1f7f8f', '#a63d6e', '#3b4658']
const SK = ['#e8b98a', '#c98b5e', '#a8693f', '#7a4a2a', '#f1c9a0']
const HR = ['#2b1b10', '#4a2c17', '#111827', '#7a4a21', '#a16207']
const tone = (k: number): CSSProperties => ({ '--sh': SH[k % 8], '--sk': SK[(k >> 1) % 5], '--hr': HR[(k >> 2) % 5] } as CSSProperties)

/** Vertical plane (wall, window, board …): bottom edge at y, facing +z before rotation. */
function V({ w, h, x = 0, y = 0, z = 0, ry = 0, cls = '', style, children }: { w: number; h: number; x?: number; y?: number; z?: number; ry?: number; cls?: string; style?: CSSProperties; children?: ReactNode }) {
  return <i className={`t3-f t3-v ${cls}`} style={{ width: w, height: h, left: -w / 2, top: -h, transform: `translate3d(${x}px,${y}px,${z}px) rotateY(${ry}deg)`, backfaceVisibility: 'visible', ...style }}>{children}</i>
}

const OUTFIT = ['shirt', 'blazer', 'tee', 'shirt', 'blazer', 'tee', 'shirt', 'blazer'] as const
const tone2 = (k: number): CSSProperties => ({ ...tone(k), '--sh2': SH[(k * 3 + 1) % 8], '--pn': ['#1f2937', '#334155', '#3f3f46', '#1e293b'][(k >> 3) % 4] } as CSSProperties)

/** Head with hair and a face; long hair for some people. */
function Head({ y, z, k, long }: { y: number; z: number; k: number; long: boolean }) {
  return <>
    <Box w={2.8} h={2.6} d={2.8} y={y + 2.4} z={z} fcls="t3-skin" />
    <Box w={6.6} h={7.6} d={7} y={y} z={z} fcls="t3-headb t3-rd2" front={<span className="t3-face" />} />
    <Box w={7} h={3.6} d={7.4} y={y - 5} z={z - 0.2} fcls="t3-hair t3-rd2" />
    <Box w={7} h={5.4} d={1.8} y={y - 1.2} z={z - 3.6} fcls="t3-hair t3-rd" />
    {long && <Box w={7} h={9} d={2} y={y + 3.6} z={z - 3.8} fcls="t3-hair t3-rd" />}
    <Box w={1.6} h={3} d={1.6} y={y - 1.2} x={-3.9} z={z} fcls="t3-skin t3-rd" /><Box w={1.6} h={3} d={1.6} y={y - 1.2} x={3.9} z={z} fcls="t3-skin t3-rd" />
  </>
}

/** Upper body: shirt / blazer / t-shirt with collar, tie or neckline drawn on the front face. */
function Torso({ y, z, k, kind }: { y: number; z: number; k: number; kind: 'shirt' | 'blazer' | 'tee' }) {
  return <>
    <Box w={10.4} h={3.4} d={6.2} y={y} z={z} fcls="t3-pantsb t3-rd" />
    <Box w={11.2} h={11.5} d={6.2} y={y - 2.6} z={z} fcls={`t3-top3 ${kind} t3-rd`} front={kind === 'blazer' ? <span className="t3-lapel" /> : kind === 'shirt' ? <span className="t3-collar" /> : <span className="t3-neck" />} />
    <Box w={13.2} h={3.6} d={6.4} y={y - 11} z={z} fcls={`t3-top3 ${kind} t3-rd2`} />
  </>
}

/** A person sitting on an office chair, facing +z, typing. */
function Seated({ x, z, k, rot = 0, tag }: { x: number; z: number; k: number; rot?: number; tag?: string }) {
  const kind = OUTFIT[k % 8], long = k % 2 === 1
  return <div className="t3-box" style={{ transform: `translate3d(${x}px,0,${z}px) rotateY(${rot}deg)`, ...tone2(k) }}>
    <Plane w={26} d={22} x={0} z={2} y={0.1} cls="t3-pshadow" />
    <Box w={3} h={7} d={3} fcls="t3-chairp" /><Plane w={16} d={16} x={0} z={0} y={-0.4} cls="t3-chbase" />
    <Box w={16} h={3.2} d={15} y={-7} fcls="t3-chair t3-rd" />
    <Box w={15} h={17} d={2.6} y={-9} z={-7.6} fcls="t3-chair t3-rd" />
    <Box w={1.8} h={5} d={9} x={-8.6} y={-11} z={0} fcls="t3-chairp" /><Box w={1.8} h={5} d={9} x={8.6} y={-11} z={0} fcls="t3-chairp" />
    <Box w={4.8} h={4.4} d={11.5} x={-2.9} y={-10} z={3.4} fcls="t3-pantsb t3-rd" /><Box w={4.8} h={4.4} d={11.5} x={2.9} y={-10} z={3.4} fcls="t3-pantsb t3-rd" />
    <Box w={4.2} h={9.6} d={4.2} x={-2.9} y={0} z={9.6} fcls="t3-pantsb t3-rd" /><Box w={4.2} h={9.6} d={4.2} x={2.9} y={0} z={9.6} fcls="t3-pantsb t3-rd" />
    <Box w={4.6} h={2.4} d={7.4} x={-2.9} z={12.4} fcls="t3-shoe t3-rd" /><Box w={4.6} h={2.4} d={7.4} x={2.9} z={12.4} fcls="t3-shoe t3-rd" />
    <Torso y={-13.2} z={-1.2} k={k} kind={kind} />
    <Head y={-27.6} z={-0.9} k={k} long={long} />
    {[-1, 1].map((sd) => <Fragment key={sd}>
      <Box w={3.4} h={8.6} d={3.4} x={sd * 7.5} y={-15.2} z={-1.2} fcls={`t3-top3 ${kind} t3-rd`} />
      <div className="t3-box t3-typ" style={{ animationDelay: sd > 0 ? '-.25s' : '0s' }}><Box w={3} h={3} d={8} x={sd * 6.5} y={-15.4} z={4.6} fcls={`${kind === 'tee' ? 't3-skin' : 't3-top3 ' + kind} t3-rd`} /><Box w={3.1} h={1.9} d={3.2} x={sd * 6.5} y={-15.2} z={10.2} fcls="t3-skin t3-rd" /></div>
    </Fragment>)}
    {tag && <div className="t3-bill t3-vtag" style={{ '--by': '-54px' } as CSSProperties}><i /><b>{tag}</b></div>}
  </div>
}

/** A person walking along a straight path and back: slim low-poly figure, natural stride with knee bend, opposite arm swing. */
function Walker({ a, b, k, dur, delay }: { a: [number, number]; b: [number, number]; k: number; dur: number; delay: number }) {
  const r0 = (Math.atan2(b[0] - a[0], b[1] - a[1]) * 180) / Math.PI, kind = OUTFIT[k % 8], long = k % 2 === 1
  const LEG = 26, H = LEG / 2
  const dl = (sd: number, off = 0) => ({ animationDelay: `${sd > 0 ? 0 : -0.55}s` })
  return <div className="t3-box t3-patrol" style={{ '--ax': `${a[0]}px`, '--az': `${a[1]}px`, '--bx': `${b[0]}px`, '--bz': `${b[1]}px`, '--r0': `${r0}deg`, '--r1': `${r0 + 180}deg`, animationDuration: `${dur}s`, animationDelay: `-${delay}s`, ...tone2(k) } as CSSProperties}>
    <Plane w={22} d={18} x={0} z={0} y={0.1} cls="t3-pshadow" />
    {[-1, 1].map((sd) => <div key={`l${sd}`} className="t3-box t3-legs" style={{ '--sx': `${sd * 2.6}px`, '--sy': `-${LEG}px`, ...dl(sd) } as CSSProperties}>
      <Box w={4.6} h={H} d={4.8} y={H} fcls="t3-pantsb t3-rd" />
      <div className="t3-box t3-shin" style={{ '--kn': `${H}px`, ...dl(sd) } as CSSProperties}><Box w={4.1} h={H} d={4.3} y={H} fcls="t3-pantsb t3-rd" /><Box w={4.4} h={2.4} d={8} y={H} z={1.8} fcls="t3-shoe t3-rd" /></div>
    </div>)}
    <div className="t3-box t3-bob">
      <Box w={9.8} h={3.4} d={5.2} y={-LEG + 2.4} fcls="t3-pantsb t3-rd" />
      <Box w={10} h={13.6} d={5.2} y={-LEG - 1} fcls={`t3-top3 ${kind} t3-rd`} />
      <Box w={11.6} h={3.4} d={5.4} y={-LEG - 11.6} fcls={`t3-top3 ${kind} t3-rd2`} />
      <Head y={-LEG - 16.2} z={0} k={k} long={long} />
      {[-1, 1].map((sd) => <div key={`a${sd}`} className="t3-box t3-arms" style={{ '--sx': `${sd * 6.9}px`, '--sy': `-${LEG + 12.6}px`, ...dl(sd) } as CSSProperties}>
        <Box w={3.3} h={7} d={3.5} y={7} fcls={`t3-top3 ${kind} t3-rd`} />
        <div className="t3-box" style={{ transform: 'translate3d(0,7px,0) rotateX(20deg)' }}><Box w={2.8} h={8.4} d={3} y={8.4} fcls="t3-skin t3-rd" /></div>
      </div>)}
    </div>
  </div>
}

const Plant = ({ x, z, s = 1 }: { x: number; z: number; s?: number }) => <div className="t3-box" style={{ transform: `translate3d(${x}px,0,${z}px)` }}>
  <Box w={9 * s} h={8 * s} d={9 * s} fcls="t3-pot" /><span className="t3-plant" style={{ '--k': s } as CSSProperties} /></div>

export interface OfficeSceneProps {
  w: number; d: number; id: string; number: string; company?: string; status: string; staff: number; inside: number; pending: number
}

export const OfficeScene = memo(function OfficeScene({ w, d, id, number, company, status, staff, inside, pending }: OfficeSceneProps) {
  const { Wo, Do } = officeSize(w, d), H = OFFICE_H, h = hs(id), on = status === 'Occupied'
  const cols = Math.max(1, Math.floor((Wo - 70) / 74)), rows = 2, cap = cols * rows
  const n = on ? Math.min(cap, Math.max(2, staff)) : 0
  const cw = (Wo - 70) / cols, z0 = -Do / 2 + 66
  const desks = Array.from({ length: n }, (_, i) => { const r = i % rows, c = Math.floor(i / rows); return { x: -Wo / 2 + 52 + cw * (c + 0.5) - 8, z: z0 + r * 70, k: h + i * 5 } })
  const meet = on && Wo >= 250
  const mx = Wo / 2 - 64, mz = Do / 2 - 56
  const chairsAt: [number, number, number][] = [[mx - 20, mz, 90], [mx + 20, mz, -90], [mx - 8, mz - 22, 0], [mx + 8, mz + 22, 180]]
  return <>
    {/* floor slab + carpet */}
    <Box w={Wo + 8} h={7} d={Do + 8} x={0} y={7} z={0} fcls="t3-oslab" only="top" />
    <Plane w={Wo} d={Do} x={0} z={0} y={0} cls="t3-ofloor t3-o" />
    <Plane w={Wo - 14} d={Do - 14} x={0} z={0} y={-0.2} cls="t3-orug" />
    {on && <><Plane w={90} d={70} x={-Wo / 2 + 60} z={-Do / 2 + 90} y={-0.3} cls="t3-opool" /><Plane w={90} d={70} x={Wo / 2 - 100} z={-Do / 2 + 90} y={-0.3} cls="t3-opool" /></>}
    <Plane w={60} d={Do * 0.9} x={-Wo / 2 + 52} z={0} y={-0.4} cls="t3-osun" />
    {/* walls: back + left are solid, right + front are low glass so the room stays open */}
    <V w={Wo} h={H} x={0} y={0} z={-Do / 2} cls="t3-owall t3-o"><i className="t3-skirt" /><i className="t3-wstripe" /></V>
    <V w={Do} h={H} x={-Wo / 2} y={0} z={0} ry={90} cls="t3-owall side t3-o"><i className="t3-skirt" /></V>
    <V w={Do} h={13} x={Wo / 2} y={0} z={0} ry={-90} cls="t3-glassw" /><V w={Wo} h={13} x={0} y={0} z={Do / 2} cls="t3-glassw" />
    <Box w={3} h={H} d={3} x={-Wo / 2} z={-Do / 2} fcls="t3-opost" /><Box w={3} h={13} d={3} x={Wo / 2} z={-Do / 2} fcls="t3-opost" /><Box w={3} h={13} d={3} x={-Wo / 2} z={Do / 2} fcls="t3-opost" /><Box w={3} h={13} d={3} x={Wo / 2} z={Do / 2} fcls="t3-opost" />
    {/* windows with the city outside (left wall) */}
    {[-0.3, 0, 0.3].map((f) => <V key={f} w={Do * 0.24} h={58} x={-Wo / 2 + 0.8} y={-14} z={Do * f} ry={90} cls="t3-owin"><i className="t3-mull" /></V>)}
    {/* back wall: company sign, whiteboard, clock, frames */}
    {(() => {
      const name = company ?? (on ? 'Company' : 'Available'), sw = Math.round(Math.min(164, Wo * 0.56)), sh = 29
      const mark = name.split(/\s+/).filter(Boolean).slice(0, 2).map((t) => t[0]).join('').toUpperCase()
      // the wall face itself is 4x larger and scaled down, so the browser draws the lettering sharp
      const size = Math.min(46, Math.floor((sw * 4 - 150) / Math.max(1, name.length * 0.56)))
      return <V w={sw * 4} h={sh * 4} cls="t3-osign" style={{ transformOrigin: '50% 100%', transform: `translate3d(0px,-57px,${-Do / 2 + 1.2}px) scale(.25)` }}>
        <span className="t3-plate" style={{ '--bh': hs(name) % 360 } as CSSProperties}>
          <span className="t3-logo">{mark}</span>
          <span className="t3-names"><b style={{ fontSize: size }}>{name}</b><small>Office {number}</small></span>
        </span>
      </V>
    })()}
    <V w={74} h={38} x={-Wo * 0.22} y={-18} z={-Do / 2 + 0.8} cls="t3-wboard" />
    <V w={15} h={15} x={Wo * 0.37} y={-60} z={-Do / 2 + 0.8} cls="t3-clock" />
    <V w={22} h={15} x={Wo * 0.12} y={-40} z={-Do / 2 + 0.8} cls="t3-frame f1" /><V w={14} h={19} x={Wo * 0.22} y={-36} z={-Do / 2 + 0.8} cls="t3-frame f2" />
    {/* shelf, plants, water cooler */}
    <Box w={12} h={56} d={52} x={-Wo / 2 + 7} z={Do * 0.18} fcls="t3-shelf" />
    <Plant x={Wo / 2 - 20} z={-Do / 2 + 30} s={1.3} /><Plant x={-Wo / 2 + 24} z={Do / 2 - 18} s={1.1} /><Plant x={Wo / 2 - 22} z={Do / 2 - 18} s={1} />
    <Box w={8} h={22} d={8} x={Wo / 2 - 44} z={-Do / 2 + 12} fcls="t3-cooler" top={<i />} /><Box w={6} h={10} d={6} x={Wo / 2 - 44} y={-22} z={-Do / 2 + 12} fcls="t3-bottle" />
    {!on && <div className="t3-box" style={{ transform: `translate3d(0,0,${Do * 0.1}px)` }}><div className="t3-bill t3-vtag t3-avail" style={{ '--by': '-30px' } as CSSProperties}><b>{status === 'Vacant' ? 'Available · to let' : status}</b></div></div>}

    {/* desks, PCs and people */}
    {desks.map((p, i) => <Fragment key={i}>
      <Box w={60} h={2.4} d={26} x={p.x} y={-14.6} z={p.z + 18} fcls="t3-deskt" />
      <Box w={2.4} h={14.6} d={24} x={p.x - 28} z={p.z + 18} fcls="t3-deskl" /><Box w={2.4} h={14.6} d={24} x={p.x + 28} z={p.z + 18} fcls="t3-deskl" />
      <Box w={56} h={9} d={1.4} x={p.x} y={-5} z={p.z + 30} fcls="t3-deskl" />
      <Box w={8} h={1} d={5} x={p.x} y={-17} z={p.z + 21} fcls="t3-stand" /><Box w={2.2} h={5} d={2.2} x={p.x} y={-18} z={p.z + 21} fcls="t3-stand" />
      <Box w={21} h={12.5} d={1.8} x={p.x} y={-23} z={p.z + 21} fcls="t3-monitor" front={<span className="t3-scr" style={{ animationDelay: `-${i * 0.9}s` }} />} />
      <Plane w={15} d={5.5} x={p.x} z={p.z + 12} y={-17.1} cls="t3-keys" /><Plane w={3.6} d={5} x={p.x + 12} z={p.z + 12.5} y={-17.1} cls="t3-keys" />
      <Box w={11} h={6.5} d={9} x={p.x + 21} y={-17} z={p.z + 24} fcls="t3-pc" />
      <Seated x={p.x} z={p.z} k={p.k} />
    </Fragment>)}

    {/* meeting corner with visitors */}
    {meet && <>
      <Plane w={86} d={70} x={mx} z={mz} y={-0.3} cls="t3-omrug" />
      <Box w={5} h={14} d={5} x={mx} z={mz} fcls="t3-stand" /><Box w={50} h={2.4} d={28} x={mx} y={-14} z={mz} fcls="t3-deskt" />
      {chairsAt.map(([cx, cz, rot], i) => <div key={i} className="t3-box" style={{ transform: `translate3d(${cx}px,0,${cz}px) rotateY(${rot}deg)` }}><Box w={14} h={3} d={14} y={-7} fcls="t3-chair" /><Box w={14} h={15} d={2.4} y={-9} z={-7} fcls="t3-chair" /><Box w={3} h={7} d={3} fcls="t3-chairp" /></div>)}
      {Array.from({ length: Math.min(3, inside) }, (_, i) => <Seated key={`v${i}`} x={chairsAt[i][0] + (chairsAt[i][2] === 90 ? 3 : chairsAt[i][2] === -90 ? -3 : 0)} z={chairsAt[i][1]} k={h + 40 + i} rot={chairsAt[i][2] + 180} tag={i === 0 ? 'Visitor inside' : undefined} />)}
    </>}
    {pending > 0 && <div className="t3-box" style={{ transform: `translate3d(${Wo / 2 - 30}px,0,${Do / 2 - 22}px)` }}><Walker a={[0, 0]} b={[0, 0.1]} k={h + 77} dur={4} delay={0} /><div className="t3-bill t3-vtag t3-wait" style={{ '--by': '-50px' } as CSSProperties}><i /><b>Visitor waiting</b></div></div>}

    {/* people walking around the office */}
    {on && <>
      <Walker a={[-Wo / 2 + 40, Do / 2 - 34]} b={[Wo / 2 - 40, Do / 2 - 34]} k={h + 11} dur={15 + (h % 5)} delay={h % 9} />
      <Walker a={[Wo / 2 - 22, -Do / 2 + 30]} b={[Wo / 2 - 22, Do / 2 - 90]} k={h + 23} dur={13 + (h % 4)} delay={(h >> 3) % 9} />
      {n >= 5 && <Walker a={[-Wo / 2 + 26, -Do / 2 + 26]} b={[-Wo / 2 + 26, Do / 2 - 30]} k={h + 31} dur={17} delay={5} />}
    </>}
  </>
})
