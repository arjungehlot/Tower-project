import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Maximize2, IndianRupee, Wrench, CalendarClock, Users, Ticket, Building2, Layers, DoorOpen, UserRound, StickyNote, Phone, Mail, UserPlus, Pencil } from 'lucide-react'
import type { ReactNode } from 'react'
import { Badge, Button, Card, KV, PageHeader, StatusBadge, Tabs, Timeline, Select, DataTable, Avatar, Modal, Field, Input } from '@/components/ui'
import { useDb } from '@/store/db'
import { useLookups } from '@/hooks/useLookups'
import { changeOfficeStatus, assignOffice, vacateOffice, setRentTerms } from '@/services/officeService'
import { OFFICE_STATUSES, currency } from '@/utils/constants'
import { fmtDate, fmtDateTime, daysUntil } from '@/utils/dateUtils'
import { useMe } from '@/hooks/useMe'
import { canSeeRent } from '@/utils/permissions'
import { uid } from '@/utils/helpers'
import type { Tenant } from '@/types'

export default function OfficeDetail() {
  const { id } = useParams(), L = useLookups(), nav = useNavigate(), { can, me } = useMe(), isOwner = canSeeRent(me?.role), [rt, setRt] = useState<null | Record<string, string>>(null)
  const { visitors, tickets, officeEmployees, auditLogs, documents } = useDb(), [tab, setTab] = useState('overview')
  const o = L.office(id), tenants = useDb((s) => s.tenants), offices = useDb((s) => s.offices), [asg, setAsg] = useState(false), [nc, setNc] = useState<null | { name: string; industry: string; contactPerson: string; phone: string; email: string; gst: string }>(null), [f, setF] = useState({ tenantId: '', ownerName: '', contactPerson: '', contactNumber: '', email: '', leaseStart: '', leaseEnd: '', deposit: '' })
  if (!o) return <p className="p-6 text-muted">Office not found.</p>
  const openAssign = () => { setF({ tenantId: o.tenantId, ownerName: o.ownerName ?? '', contactPerson: o.contactPerson ?? '', contactNumber: o.contactNumber ?? '', email: o.email ?? '', leaseStart: o.leaseStart ?? '', leaseEnd: o.leaseEnd ?? '', deposit: o.deposit ? String(o.deposit) : '' }); setAsg(true); setNc(null) }
  const addCompany = () => { if (!nc || !nc.name.trim()) return; const tn = { id: uid('tn'), officeCount: 0, color: '#4f46e5', leaseStatus: 'Active', ...nc, name: nc.name.trim() } as unknown as Tenant; useDb.getState().add('tenants', tn); useDb.getState().toast(`Company ${tn.name} registered.`); setNc(null); pickTenant(tn.id) }
  const pickTenant = (tid: string) => { const tn = tenants.find((x) => x.id === tid); setF((p) => ({ ...p, tenantId: tid, contactPerson: p.contactPerson || tn?.contactPerson || '', contactNumber: p.contactNumber || tn?.phone || '', email: p.email || tn?.email || '' })) }
  const t = L.tenant(o.tenantId), emps = officeEmployees.filter((h) => h.officeId === o.id)
  const vis = visitors.filter((v) => v.officeId === o.id).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt)), tks = tickets.filter((x) => x.officeId === o.id)
  const left = o.leaseEnd ? daysUntil(o.leaseEnd) : null
  const rent = o.rent ?? 0, maint = o.maintenanceCharge ?? 0, monthsLeft = left && left > 0 ? Math.round(left / 30) : 0
  const openRt = () => setRt({ rent: String(rent || ''), maintenanceCharge: String(maint || ''), deposit: String(o.deposit || ''), leaseStart: o.leaseStart ?? '', leaseEnd: o.leaseEnd ?? '' })
  const total = o.leaseStart && o.leaseEnd ? Math.max(1, daysUntil(o.leaseEnd) - daysUntil(o.leaseStart)) : 0, pct = total && left !== null ? Math.min(100, Math.max(0, Math.round(((total - left) / total) * 100))) : 0
  const rentCard = isOwner && <Card title="Rent & lease" pad={false} action={<Button size="sm" variant="primary" icon={<Pencil size={13} />} onClick={openRt}>{rent ? 'Edit terms' : 'Add rent terms'}</Button>}>
    <div className="flex items-center gap-2.5 border-b bg-gradient-to-r from-brand-soft/70 to-transparent px-3 py-2">
      <Avatar name={t?.name ?? 'NA'} size={32} />
      <div className="min-w-0 flex-1 leading-tight"><p className="truncate text-[13px] font-semibold">{t?.name ?? 'Not rented'}</p><p className="truncate text-[11px] text-muted">{[o.contactPerson, o.contactNumber].filter(Boolean).join(' · ') || '—'}</p></div>
      {left !== null && <Badge tone={left < 0 ? 'red' : left < 60 ? 'orange' : 'green'}>{left < 0 ? `Expired ${-left}d ago` : `${left} days left`}</Badge>}
    </div>
    {o.leaseStart && <div className="px-3 pt-2.5"><div className="mb-1 flex justify-between text-[10.5px] text-muted"><span>{fmtDate(o.leaseStart)}</span><span>{pct}% elapsed</span><span>{fmtDate(o.leaseEnd)}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-subtle"><div className={`h-full rounded-full ${left !== null && left < 60 ? 'bg-warn' : 'bg-brand'}`} style={{ width: `${pct}%` }} /></div></div>}
    {!rent && <button type="button" onClick={openRt} className="mx-3 mt-2.5 flex w-[calc(100%-1.5rem)] items-center gap-2 rounded-lg border border-dashed border-brand/40 bg-brand-soft/40 px-3 py-1.5 text-left text-xs text-brand hover:border-brand"><IndianRupee size={13} />Rent & maintenance set nahi hai — click karke add karo</button>}
    <div className="grid grid-cols-2 gap-1.5 p-3 sm:grid-cols-3">
      {([['Monthly rent', rent ? currency(rent) : '—', 'text-ok'], ['Maintenance / mo', maint ? currency(maint) : '—', 'text-warn'], ['Total / month', rent || maint ? currency(rent + maint) : '—', 'text-brand'], ['Annual rent', rent ? currency(rent * 12) : '—', 'text-ink'], ['Security deposit', o.deposit ? currency(o.deposit) : '—', 'text-info'], [`Rent till end${monthsLeft ? ` (${monthsLeft} mo)` : ''}`, rent && monthsLeft ? currency(rent * monthsLeft) : '—', 'text-ink']] as [string, string, string][]).map(([k, v, tone]) => <div key={k} className="rounded-lg bg-subtle/60 px-2.5 py-1.5 leading-tight"><p className="truncate text-[9.5px] font-semibold uppercase tracking-wider text-muted">{k}</p><p className={`text-[13px] font-semibold tabular-nums ${tone}`}>{v}</p></div>)}
    </div>
  </Card>
  const act = [...vis.slice(0, 4).map((v) => ({ at: v.requestedAt, label: `Visitor ${v.name} — ${v.status.toLowerCase()}` })), ...tks.slice(0, 4).map((x) => ({ at: x.createdAt, label: `Ticket ${x.code}: ${x.subject}` })), ...auditLogs.filter((a) => a.entity === `Office ${o.number}`).map((a) => ({ at: a.timestamp, label: `${a.user} ${a.action}` }))].sort((a, b) => b.at.localeCompare(a.at))
  return <>
    <PageHeader back={<Link to="/offices" className="mb-1 inline-flex items-center gap-1 text-xs text-muted hover:text-ink"><ArrowLeft size={12} />Offices</Link>}
      title={<span className="flex items-center gap-2">Office {o.number} <StatusBadge status={o.status} /></span>} subtitle={`${t?.name ?? 'Unassigned'} · ${L.location(o.towerId, o.floorId)}`}
      actions={can('offices', 'update') && <div className="flex items-center gap-2"><Button variant="primary" icon={<UserPlus size={14} />} onClick={openAssign}>{o.tenantId ? 'Change company' : 'Assign office'}</Button><Select aria-label="Change status" className="w-44" value={o.status} onChange={(e) => changeOfficeStatus(o.id, e.target.value)} options={OFFICE_STATUSES} /></div>} />
    <Tabs value={tab} onChange={setTab} tabs={[{ id: 'overview', label: 'Overview' }, { id: 'employees', label: 'Employees', count: emps.length }, { id: 'visitors', label: 'Visitors', count: vis.length }, { id: 'tickets', label: 'Tickets', count: tks.length }, { id: 'lease', label: 'Lease' }, { id: 'activity', label: 'Activity' }]} />
    <div className="mt-3">
      {tab === 'overview' && <div className="space-y-2.5">
        <div className={`grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card md:grid-cols-3 md:divide-y-0 ${isOwner ? 'xl:grid-cols-6' : 'xl:grid-cols-4'}`}>
          {([[Maximize2, 'Area', `${o.area.toLocaleString('en-IN')} sqft`, 'text-info'], [CalendarClock, 'Lease ends', left === null ? '—' : left < 0 ? `Expired ${-left}d ago` : `in ${left} days`, left !== null && left < 60 ? 'text-bad' : 'text-vis'], [Users, 'Employees', String(emps.length), 'text-brand'], [Ticket, 'Tickets', String(tks.length), 'text-info'], ...(isOwner ? [[IndianRupee, 'Monthly rent', rent ? currency(rent) : '—', 'text-ok'], [Wrench, 'Maintenance', maint ? currency(maint) : '—', 'text-warn']] : [])] as [typeof Users, string, string, string][]).map(([Icon, k, v, tone]) => <div key={k} className="flex items-center gap-2.5 px-3 py-2.5"><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-subtle ${tone}`}><Icon size={16} /></span><div className="min-w-0 leading-tight"><p className="text-[10px] font-semibold uppercase tracking-wider text-muted">{k}</p><p className="truncate text-[13px] font-bold">{v}</p></div></div>)}
        </div>
        <div className="grid items-start gap-2.5 lg:grid-cols-2">
          {rentCard}
          <Card title="Unit details"><div className="grid grid-cols-2 gap-1.5">
            {([[Building2, 'Tower', L.tower(o.towerId)?.name], [Layers, 'Floor', L.floor(o.floorId)?.number], [Maximize2, 'Area', `${o.area} sqft`], [DoorOpen, 'Type', o.type], [UserRound, 'Owner', o.ownerName], [StickyNote, 'Notes', o.notes]] as [typeof Users, string, ReactNode][]).map(([Icon, k, v]) => <div key={k} className="flex items-center gap-2 rounded-lg bg-subtle/50 px-2.5 py-1.5"><Icon size={14} className="shrink-0 text-faint" /><div className="min-w-0 leading-tight"><p className="text-[9.5px] font-semibold uppercase tracking-wider text-muted">{k}</p><p className="truncate text-xs font-semibold">{v || '—'}</p></div></div>)}
          </div></Card>
          <Card title="Company & contact" pad={false}>
            <div className="flex items-center gap-3 border-b bg-gradient-to-r from-brand-soft/70 to-transparent px-3 py-2.5">
              <Avatar name={t?.name ?? 'Vacant'} size={38} />
              <div className="min-w-0 flex-1 leading-tight">{t ? <Link className="truncate text-sm font-bold text-brand hover:underline" to={`/tenants/${t.id}`}>{t.name}</Link> : <p className="text-sm font-bold text-muted">No company assigned</p>}<p className="text-[11px] text-muted">Contact: {o.contactPerson || '—'}</p></div>
              {t && <StatusBadge status={left !== null && left < 60 ? 'Expiring soon' : 'Active'} />}
            </div>
            <div className="grid gap-1.5 p-2.5">
              <a href={o.contactNumber ? `tel:${o.contactNumber}` : undefined} className="flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-1.5 text-xs transition-colors hover:bg-subtle/60"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-ok/15 text-ok"><Phone size={13} /></span><span className="font-medium tabular-nums">{o.contactNumber || '—'}</span><span className="ml-auto text-[10px] uppercase tracking-wide text-faint">Phone</span></a>
              <a href={o.email ? `mailto:${o.email}` : undefined} className="flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-1.5 text-xs transition-colors hover:bg-subtle/60"><span className="flex h-7 w-7 items-center justify-center rounded-md bg-info/15 text-info"><Mail size={13} /></span><span className="truncate font-medium">{o.email || '—'}</span><span className="ml-auto text-[10px] uppercase tracking-wide text-faint">Email</span></a>
            </div>
          </Card>
        </div></div>}
      {tab === 'employees' && <DataTable rows={emps} rowKey={(e) => e.id} pageSize={8} columns={[{ key: 'n', header: 'Name', render: (e) => <span className="flex items-center gap-2"><Avatar name={e.name} size={24} />{e.name}</span> }, { key: 'd', header: 'Designation', render: (e) => e.designation }, { key: 'p', header: 'Phone', render: (e) => e.phone }, { key: 'e', header: 'Email', render: (e) => e.email, hideMobile: true }]} empty={{ title: 'No employees registered' }} />}
      {tab === 'visitors' && <DataTable rows={vis} rowKey={(v) => v.id} pageSize={8} onRowClick={(v) => nav(`/visitors/${v.id}`)} columns={[{ key: 'n', header: 'Visitor', render: (v) => v.name }, { key: 'p', header: 'Purpose', render: (v) => v.purpose }, { key: 't', header: 'Requested', render: (v) => fmtDateTime(v.requestedAt) }, { key: 's', header: 'Status', render: (v) => <StatusBadge status={v.status} /> }]} empty={{ title: 'No visitors yet' }} />}
      {tab === 'tickets' && <DataTable rows={tks} rowKey={(x) => x.id} pageSize={8} onRowClick={(x) => nav(`/tickets/${x.id}`)} columns={[{ key: 'c', header: 'Ticket', render: (x) => <b>{x.code}</b> }, { key: 's', header: 'Subject', render: (x) => x.subject }, { key: 'p', header: 'Priority', render: (x) => <StatusBadge status={x.priority} /> }, { key: 'st', header: 'Status', render: (x) => <StatusBadge status={x.status} /> }]} empty={{ title: 'No tickets', text: 'This office has not raised any tickets.' }} />}
      {tab === 'lease' && <div className="grid gap-3 lg:grid-cols-2"><Card title="Lease information"><KV k="Lease start" v={fmtDate(o.leaseStart)} /><KV k="Lease end" v={fmtDate(o.leaseEnd)} /><KV k="Remaining" v={left === null ? '' : left < 0 ? <Badge tone="red">Expired {-left}d ago</Badge> : <Badge tone={left < 60 ? 'orange' : 'green'}>{left} days</Badge>} /></Card>{rentCard}
        <Card title="Documents">{documents.filter((d) => d.entityId === t?.id).map((d) => <p key={d.id} className="py-1 text-xs">{d.title} <span className="text-muted">· {d.size}</span></p>)}{!documents.some((d) => d.entityId === t?.id) && <p className="text-xs text-muted">No documents attached.</p>}</Card></div>}
      {tab === 'activity' && <Card>{act.length ? <Timeline items={act.slice(0, 12).reverse()} /> : <p className="text-xs text-muted">No activity recorded.</p>}</Card>}
    </div>
    {!t && <div className="mt-4"><Button onClick={() => nav('/offices')}>Back to offices</Button></div>}
    <Modal open={asg} onClose={() => setAsg(false)} title={`${o.tenantId ? 'Change company' : 'Assign'} · Office ${o.number}`} size="md"
      footer={<>{o.tenantId && <Button variant="danger" onClick={() => { vacateOffice(o.id); setAsg(false) }}>Make vacant</Button>}<Button onClick={() => setAsg(false)}>Cancel</Button><Button variant="primary" disabled={!f.tenantId} onClick={() => { assignOffice(o.id, { ...f, deposit: o.deposit ?? 0 }); setAsg(false) }}>Assign office</Button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Company" className="sm:col-span-2"><div className="flex gap-2"><Select className="flex-1" value={f.tenantId} onChange={(e) => pickTenant(e.target.value)} placeholder="Select company" options={tenants.map((x) => ({ value: x.id, label: `${x.name} · ${offices.filter((y) => y.tenantId === x.id).length} office(s)` }))} /><Button icon={<UserPlus size={14} />} onClick={() => setNc(nc ? null : { name: '', industry: '', contactPerson: '', phone: '', email: '', gst: '' })}>New company</Button></div></Field>
        {nc && <div className="grid gap-3 rounded-xl border border-brand/30 bg-brand-soft/40 p-3 sm:col-span-2 sm:grid-cols-2">
          <p className="text-xs font-semibold text-brand sm:col-span-2">Register new company</p>
          <Field label="Company name *"><Input autoFocus value={nc.name} onChange={(e) => setNc({ ...nc, name: e.target.value })} /></Field>
          <Field label="Industry"><Input value={nc.industry} onChange={(e) => setNc({ ...nc, industry: e.target.value })} /></Field>
          <Field label="Contact person"><Input value={nc.contactPerson} onChange={(e) => setNc({ ...nc, contactPerson: e.target.value })} /></Field>
          <Field label="Phone"><Input type="tel" value={nc.phone} onChange={(e) => setNc({ ...nc, phone: e.target.value })} /></Field>
          <Field label="Email"><Input type="email" value={nc.email} onChange={(e) => setNc({ ...nc, email: e.target.value })} /></Field>
          <Field label="GST number"><Input value={nc.gst} onChange={(e) => setNc({ ...nc, gst: e.target.value })} /></Field>
          <div className="flex justify-end gap-2 sm:col-span-2"><Button onClick={() => setNc(null)}>Cancel</Button><Button variant="primary" disabled={!nc.name.trim()} onClick={addCompany}>Save company</Button></div>
        </div>}
        <Field label="Owner"><Input value={f.ownerName} onChange={(e) => setF({ ...f, ownerName: e.target.value })} placeholder="Office owner" /></Field>
        <Field label="Contact person"><Input value={f.contactPerson} onChange={(e) => setF({ ...f, contactPerson: e.target.value })} /></Field>
        <Field label="Contact number"><Input type="tel" value={f.contactNumber} onChange={(e) => setF({ ...f, contactNumber: e.target.value })} /></Field>
        <Field label="Email"><Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Lease start"><Input type="date" value={f.leaseStart} onChange={(e) => setF({ ...f, leaseStart: e.target.value })} /></Field>
        <Field label="Lease end"><Input type="date" value={f.leaseEnd} onChange={(e) => setF({ ...f, leaseEnd: e.target.value })} /></Field>
      </div>
    </Modal>
    <Modal open={!!rt} onClose={() => setRt(null)} title={`Rent terms — Office ${o.number}`} size="md"
      footer={<><Button onClick={() => setRt(null)}>Cancel</Button><Button variant="primary" onClick={() => { if (!rt) return; setRentTerms(o.id, { rent: Number(rt.rent) || 0, maintenanceCharge: Number(rt.maintenanceCharge) || 0, deposit: Number(rt.deposit) || 0, leaseStart: rt.leaseStart, leaseEnd: rt.leaseEnd }); setRt(null) }}>Save</Button></>}>
      {rt && <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Monthly rent (₹)"><Input type="number" min={0} value={rt.rent} onChange={(e) => setRt({ ...rt, rent: e.target.value })} /></Field>
        <Field label="Maintenance / month (₹)"><Input type="number" min={0} value={rt.maintenanceCharge} onChange={(e) => setRt({ ...rt, maintenanceCharge: e.target.value })} /></Field>
        <Field label="Security deposit (₹)"><Input type="number" min={0} value={rt.deposit} onChange={(e) => setRt({ ...rt, deposit: e.target.value })} /></Field>
        <span />
        <Field label="Lease start"><Input type="date" value={rt.leaseStart} onChange={(e) => setRt({ ...rt, leaseStart: e.target.value })} /></Field>
        <Field label="Lease end"><Input type="date" value={rt.leaseEnd} onChange={(e) => setRt({ ...rt, leaseEnd: e.target.value })} /></Field>
      </div>}
    </Modal>
  </>
}
