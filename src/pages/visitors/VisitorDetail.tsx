import { useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMe } from '@/hooks/useMe'
import { Route as RouteIcon, ArrowLeft, MessageCircle, Mail, Phone, AtSign, IdCard, Users, Clock, LogIn, LogOut, Timer, Building2, MapPin, UserRound, ShieldCheck, DoorClosed, Check, Bell, Briefcase } from 'lucide-react'
import { Avatar, Card, Modal, StatusBadge } from '@/components/ui'
import { VisitorActions } from '@/components/business/VisitorActions'
import { LiveDuration } from '@/components/business/VisitorCard'
import { useDb } from '@/store/db'
import { useLookups } from '@/hooks/useLookups'
import { fmtDateTime, fmtTime } from '@/utils/dateUtils'

function Photo({ name, src }: { name: string; src?: string }) {
  const [open, setOpen] = useState(false)
  if (!src) return <Avatar name={name} size={96} />
  return <>
    <button type="button" onClick={() => setOpen(true)} aria-label="View photo" className="group relative h-24 w-24 shrink-0 overflow-hidden rounded-2xl border border-line shadow-card"><img src={src} alt={name} className="h-full w-full object-cover transition-transform group-hover:scale-105" /></button>
    <Modal open={open} onClose={() => setOpen(false)} title={name}><img src={src} alt={name} className="mx-auto max-h-[70vh] w-full rounded-xl object-contain" /></Modal>
  </>
}
function Stat({ icon, label, value, tone, bg }: { icon: ReactNode; label: string; value: ReactNode; tone: string; bg: string }) {
  return <div className={`flex items-center gap-2.5 rounded-xl border border-line/70 bg-gradient-to-br ${bg} to-transparent px-3 py-2`}><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface shadow-sm ${tone}`}>{icon}</span><div className="min-w-0 leading-tight"><p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted">{label}</p><p className="truncate text-[13px] font-semibold">{value || '—'}</p></div></div>
}
function Item({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return <div className="flex items-center gap-2 rounded-lg bg-subtle/50 px-2.5 py-1.5"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface text-brand shadow-sm">{icon}</span><div className="min-w-0 leading-tight"><p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted">{label}</p><div className="truncate text-xs font-semibold">{children || '—'}</div></div></div>
}
function Chip({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-surface/80 px-2.5 py-0.5 text-[11.5px] text-ink/80">{icon}{children}</span>
}

export default function VisitorDetail() {
  const { me } = useMe(), { id } = useParams(), L = useLookups(), v = useDb((s) => s.visitors.find((x) => x.id === id)), allMsgs = useDb((s) => s.messages), msgs = allMsgs.filter((m) => m.related === id)
  if (!v) return <p className="p-6 text-muted">Visitor not found.</p>
  const host = L.host(v.hostId), guard = L.user(v.guardId)
  return <div className="space-y-2.5">
    <Link to="/visitors" className="inline-flex items-center gap-1 text-xs text-muted hover:text-ink"><ArrowLeft size={12} />Visitors</Link>
    <div className="relative overflow-hidden rounded-xl border border-line bg-surface shadow-card">
      <div className="flex flex-wrap items-center gap-x-3.5 gap-y-2 px-4 py-3">
        <Photo name={v.name} src={v.photo} />
        <div className="min-w-[220px] flex-1 pb-0.5">
          <div className="flex flex-wrap items-center gap-2"><h1 className="text-lg font-bold leading-tight">{v.name}</h1><StatusBadge status={v.status} /><span className="rounded-md bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] font-semibold text-muted">{v.id.toUpperCase()}</span></div>
          <div className="mt-1.5 flex flex-wrap gap-1.5"><Chip icon={<Phone size={12} className="text-ok" />}>{v.mobile}</Chip>{v.email && <Chip icon={<AtSign size={12} className="text-info" />}>{v.email}</Chip>}<Chip icon={<IdCard size={12} className="text-vis" />}>{v.idType} · {v.idNumber}</Chip></div>
        </div>
        <div className="flex flex-wrap gap-2 pb-0.5">{['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR'].includes(me?.role ?? '') && ['PENDING', 'APPROVED', 'INSIDE'].includes(v.status) && <Link to={`/tower-3d?visitor=${v.id}`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-xs font-medium hover:bg-subtle"><RouteIcon size={14} />Show route in 3D</Link>}<VisitorActions v={v} size="sm" /></div>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t bg-subtle/30 p-2.5 md:grid-cols-4">
        <Stat icon={<LogIn size={15} />} label="Entry" value={v.entryAt ? fmtTime(v.entryAt) : ''} tone="text-ok" bg="from-ok/10" />
        <Stat icon={<LogOut size={15} />} label="Exit" value={v.exitAt ? fmtTime(v.exitAt) : ''} tone="text-warn" bg="from-warn/10" />
        <Stat icon={<Timer size={15} />} label="Duration" value={v.entryAt && <LiveDuration from={v.entryAt} to={v.exitAt} />} tone="text-info" bg="from-info/10" />
        <Stat icon={<Clock size={15} />} label="Expected" value={v.expectedDuration} tone="text-vis" bg="from-vis/10" />
      </div>
    </div>
    {v.status === 'INFO_REQUESTED' && <p className="rounded-lg bg-vis/10 px-3 py-2 text-xs text-vis">More information requested: {v.remark}</p>}
    <div className="grid items-start gap-2.5 lg:grid-cols-[1fr_300px]">
      <Card title="Visit information"><div className="grid grid-cols-2 gap-1.5 md:grid-cols-3">
        <Item icon={<Building2 size={13} />} label="Office"><Link className="text-brand" to={`/offices/${v.officeId}`}>{L.officeNo(v.officeId)} · {L.officeTenant(v.officeId)?.name}</Link></Item>
        <Item icon={<MapPin size={13} />} label="Location">{L.location(v.towerId, v.floorId)}</Item>
        <Item icon={<Briefcase size={13} />} label="Purpose">{v.purpose}</Item>
        <Item icon={<UserRound size={13} />} label="Host">{host?.name}</Item>
        <Item icon={<Phone size={13} />} label="Host phone">{host?.phone}</Item>
        <Item icon={<Users size={13} />} label="Visitors">{v.count}</Item>
        <Item icon={<ShieldCheck size={13} />} label="Guard">{guard?.name}</Item>
        <Item icon={<DoorClosed size={13} />} label="Gate">{v.gate}</Item>
        <Item icon={<Clock size={13} />} label="Requested">{fmtDateTime(v.requestedAt)}</Item>
      </div></Card>
      <Card title="Timeline" action={<span className="rounded-full bg-subtle px-2 py-0.5 text-[10.5px] font-semibold text-muted">{v.timeline.length} steps</span>}><ol className="relative space-y-2 pl-1">{v.timeline.map((t, i) => { const last = i === v.timeline.length - 1; return <li key={i} className="relative flex items-center gap-2.5">{i < v.timeline.length - 1 && <span className="absolute left-[9px] top-5 h-[calc(100%+0.25rem)] w-px bg-line" />}<span className={`z-10 flex h-[19px] w-[19px] shrink-0 items-center justify-center rounded-full ${last ? 'bg-brand text-white ring-4 ring-brand/15' : 'bg-ok/15 text-ok'}`}><Check size={11} strokeWidth={3} /></span><p className={`flex-1 text-xs ${last ? 'font-semibold' : 'font-medium'}`}>{t.label}</p><p className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[10.5px] text-muted">{fmtTime(t.at)}</p></li> })}</ol></Card>
    </div>
    <Card title="Notifications sent" action={<span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2 py-0.5 text-[10.5px] font-semibold text-muted"><Bell size={10} />{msgs.length}</span>}>{msgs.length === 0 ? <p className="text-xs text-muted">No messages logged for this visit.</p> : <ul className="grid gap-1.5 md:grid-cols-2">{msgs.map((m) => <li key={m.id} className="flex items-start gap-2.5 rounded-lg bg-subtle/50 px-2.5 py-1.5"><span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface shadow-sm ${m.channel === 'whatsapp' ? 'text-ok' : 'text-info'}`}>{m.channel === 'whatsapp' ? <MessageCircle size={13} /> : <Mail size={13} />}</span><div className="min-w-0 flex-1"><p className="line-clamp-2 text-xs">{m.message}</p><p className="text-xxs text-muted">To {m.recipient} · {fmtTime(m.sentAt)}</p></div><StatusBadge status={m.status} /></li>)}</ul>}</Card>
  </div>
}
