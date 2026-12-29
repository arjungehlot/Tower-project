import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Droplets, Flame, Hammer, Lightbulb, MapPin, Search, ShieldAlert, Sparkles, Wifi, Wind, Wrench, X, ArrowUpDown, type LucideIcon } from 'lucide-react'
import type { Priority, TicketStatus, VisitorStatus } from '@/types'

type Tower = { id: string; name: string }
type Floor = { id: string; name: string }
export type Office = { id: string; number: string; status: string; tenantId: string; towerId: string; floorId: string }

export interface TicketPin { id: string; code: string; subject: string; category: string; priority: Priority; status: TicketStatus; towerId: string; floorId: string; officeId: string; createdAt: string; dueAt: string; staff: string }
export interface VisitorPin { id: string; name: string; purpose: string; status: VisitorStatus; towerId: string; floorId: string; officeId: string; host: string }

const RANK: Record<Priority, number> = { CRITICAL: 0, HIGH: 1, MEDIUM: 2, LOW: 3 }
export const TONE: Record<Priority, string> = { CRITICAL: '#dc2626', HIGH: '#ea580c', MEDIUM: '#b7791f', LOW: '#64748b' }
const PNAME: Record<Priority, string> = { CRITICAL: 'Critical', HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }
const SNAME: Record<TicketStatus, string> = { OPEN: 'Open', ASSIGNED: 'Assigned', IN_PROGRESS: 'In progress', WAITING: 'Waiting', RESOLVED: 'Resolved', CLOSED: 'Closed' }
const ICON: Record<string, LucideIcon> = { Electrical: Lightbulb, HVAC: Wind, Plumbing: Droplets, 'Fire Safety': Flame, Security: ShieldAlert, Internet: Wifi, Lift: ArrowUpDown, Civil: Hammer, Housekeeping: Sparkles }
export const CatIcon = ({ c, size = 13 }: { c: string; size?: number }) => { const I = ICON[c] ?? Wrench; return <I size={size} /> }

export const byUrgency = (a: TicketPin, b: TicketPin) => RANK[a.priority] - RANK[b.priority] || a.createdAt.localeCompare(b.createdAt)
export const isLate = (t: TicketPin) => new Date(t.dueAt).getTime() < Date.now()
export function since(iso: string) { const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000)); return m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} hr` : `${Math.floor(m / 1440)} day${m >= 2880 ? 's' : ''}` }

/** Finds an office by number, company or floor, in any tower. */
export function OfficeSearch({ towers, floors, offices, tenantName, current, onPick }: { current?: string; towers: Tower[]; floors: Floor[]; offices: Office[]; tenantName: (id: string) => string | undefined; onPick: (o: Office) => void }) {
  const [q, setQ] = useState(''), [at, setAt] = useState(0)
  const hits = useMemo(() => {
    const k = q.trim().toLowerCase(); if (!k) return []
    return offices.map((o) => { const n = o.number.toLowerCase(), c = (tenantName(o.tenantId) ?? '').toLowerCase(), f = (floors.find((x) => x.id === o.floorId)?.name ?? '').toLowerCase(); return { o, r: n === k ? 0 : n.startsWith(k) ? 1 : c.startsWith(k) ? 2 : c.includes(k) ? 3 : f.includes(k) ? 4 : 9 } }).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || +(b.o.towerId === current) - +(a.o.towerId === current) || a.o.number.localeCompare(b.o.number)).slice(0, 7).map((x) => x.o)
  }, [q, offices, floors, tenantName, current])
  const pick = (o?: Office) => { if (o) { setQ(''); setAt(0); onPick(o) } }
  return <div className="tgd-search">
    <Search size={14} /><input value={q} placeholder="Find an office or company" aria-label="Find an office or company" onChange={(e) => { setQ(e.target.value); setAt(0) }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(hits.length - 1, i + 1)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(0, i - 1)) } else if (e.key === 'Enter') pick(hits[at]); else if (e.key === 'Escape') setQ('') }} />
    {q && <button aria-label="Clear search" onClick={() => setQ('')}><X size={13} /></button>}
    {q.trim() && <ul>{hits.map((o, i) => <li key={o.id}><button className={i === at ? 'on' : ''} onMouseEnter={() => setAt(i)} onClick={() => pick(o)}><b>{o.number}</b><span>{tenantName(o.tenantId) ?? o.status}</span><small>{towers.find((t) => t.id === o.towerId)?.name} · {floors.find((f) => f.id === o.floorId)?.name}</small></button></li>)}{!hits.length && <li className="none">No office matches “{q.trim()}”.</li>}</ul>}
  </div>
}

export function TicketRows({ list, active, where, onPick }: { list: TicketPin[]; active?: string | null; where: (t: TicketPin) => string; onPick: (t: TicketPin) => void }) {
  return <div className="t3-list tgd-list">{list.map((t) => <button key={t.id} className={`tgd-row ${active === t.id ? 'on' : ''}`} onClick={() => onPick(t)}><i style={{ background: TONE[t.priority] }}><CatIcon c={t.category} size={12} /></i><span><b>{t.subject}</b><small>{where(t)} · {isLate(t) ? <em>overdue</em> : `open ${since(t.createdAt)}`}</small></span></button>)}</div>
}

/** Small card over the 3D view with the essentials of one ticket. */
export function TicketCard({ t, where, onClose, onOpen, onGo }: { t: TicketPin; where: string; onClose: () => void; onOpen: () => void; onGo?: () => void }) {
  return <div className="tgd-card" role="dialog" aria-label={`Ticket ${t.code}`} onPointerDown={(e) => e.stopPropagation()}>
    <header><i style={{ background: TONE[t.priority] }}><CatIcon c={t.category} size={15} /></i><div><b>{t.subject}</b><small>{t.code} · {t.category} · {where}</small></div><button aria-label="Close" onClick={onClose}><X size={15} /></button></header>
    <dl><div><dt>Priority</dt><dd style={{ color: TONE[t.priority] }}>{PNAME[t.priority]}</dd></div><div><dt>Status</dt><dd>{SNAME[t.status]}</dd></div><div><dt>Open for</dt><dd>{since(t.createdAt)}{isLate(t) && <em> · overdue</em>}</dd></div><div><dt>Staff</dt><dd>{t.staff || 'Not assigned'}</dd></div></dl>
    <footer>{onGo && <button onClick={onGo}><MapPin size={13} />Go to office</button>}<button className="p" onClick={onOpen}>Open ticket<ArrowRight size={13} /></button></footer>
  </div>
}

export function VisitorRows({ list, where, busy, onRoute }: { list: VisitorPin[]; where: (v: VisitorPin) => string; busy: boolean; onRoute: (v: VisitorPin) => void }) {
  return <div className="t3-list tgd-list">{list.map((v) => <div key={v.id} className="tgd-row flat"><i style={{ background: v.status === 'INSIDE' ? '#2563eb' : v.status === 'APPROVED' ? '#15803d' : '#b7791f' }}>{v.name[0]}</i><span><b>{v.name}</b><small>{where(v)} · {v.status === 'INSIDE' ? 'inside' : v.status === 'APPROVED' ? 'approved' : 'waiting'}</small></span><button disabled={busy} onClick={() => onRoute(v)}>Show route</button></div>)}</div>
}

/** Bar shown while the emergency view is on. It only draws the way out; alerts are sent from the Emergency page. */
export function AlarmBar({ floors, value, onFloor, onEnd, onPage }: { floors: Floor[]; value: string; onFloor: (id: string) => void; onEnd: () => void; onPage?: () => void }) {
  return <div className="tgd-alarm" role="status" onPointerDown={(e) => e.stopPropagation()}><AlertTriangle size={16} /><label>Emergency on <select value={value} onChange={(e) => onFloor(e.target.value)}>{[...floors].reverse().map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></label><span>Practice view. No alert has been sent.</span>{onPage && <button onClick={onPage}>Send a real alert</button>}<button className="end" onClick={onEnd}>End</button></div>
}
