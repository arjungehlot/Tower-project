import type { CSSProperties, ReactNode } from 'react'

/* shared 3D building blocks: x → right, y → down (up is negative), z → towards the viewer */
export function Box({ w, h, d, x = 0, y = 0, z = 0, sy, cls = '', fcls = '', style, top, front, back, right, label, lup, onClick, onEnter, onLeave, only, kids }: {
  w: number; h: number; d: number; x?: number; y?: number; z?: number; sy?: number; cls?: string; fcls?: string; style?: CSSProperties
  top?: ReactNode; front?: ReactNode; back?: ReactNode; right?: ReactNode; label?: ReactNode; lup?: number; onClick?: () => void; onEnter?: () => void; onLeave?: () => void; only?: 'top'; kids?: ReactNode
}) {
  const f = (name: string, fw: number, fh: number, left: number, topPx: number, tf: string, kids?: ReactNode, extra?: CSSProperties) =>
    <i className={`t3-f t3-${name} ${fcls}`} style={{ width: fw, height: fh, left, top: topPx, transform: tf, ...extra }}>{kids}</i>
  return (
    <div className={`t3-box ${cls}`} style={{ transform: `translate3d(${x}px,${y}px,${z}px)${sy === undefined ? '' : ` scaleY(${sy})`}`, ...style }} onClick={onClick} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      {only !== 'top' && <>
        {f('front', w, h, -w / 2, -h, `translateZ(${d / 2}px)`, front)}
        {f('back', w, h, -w / 2, -h, `rotateY(180deg) translateZ(${d / 2}px)`, back)}
        {f('right', d, h, -d / 2, -h, `rotateY(90deg) translateZ(${w / 2}px)`, right)}
        {f('left', d, h, -d / 2, -h, `rotateY(-90deg) translateZ(${w / 2}px)`)}
      </>}
      {f('top', w, d, -w / 2, -h / 2 - d / 2, `rotateX(90deg) translateZ(${h / 2}px)`, top)}
      {kids}
      {label && <div className="t3-bill" style={{ '--by': `${-h - 15 - (lup ?? 0)}px`, fontSize: Math.max(6.5, Math.min(11, w * 0.22)) } as CSSProperties}>{label}</div>}
    </div>
  )
}
/** Flat rectangle lying on the ground plane of its parent (y = height above parent base). */
export function Plane({ w, d, x, z, y = 0, cls = '', style }: { w: number; d: number; x: number; z: number; y?: number; cls?: string; style?: CSSProperties }) {
  return <i className={`t3-f ${cls}`} style={{ width: w, height: d, left: -w / 2, top: -d / 2, transform: `translate3d(${x}px,${y}px,${z}px) rotateX(90deg)`, backfaceVisibility: 'visible', ...style }} />
}


export const hs = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
