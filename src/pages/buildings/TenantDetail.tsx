import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Building2, Users, UserRoundCheck, Ticket, Phone, Mail, UserRound, Briefcase, Hash, Maximize2, CalendarClock, FileText, Layers } from 'lucide-react'
import { Avatar, Card, DataTable, StatusBadge, Tabs, Timeline } from '@/components/ui'
import { useDb } from '@/store/db'
import { useLookups } from '@/hooks/useLookups'
import { currency } from '@/utils/constants'
import { fmtDate, fmtDateTime, daysUntil } from '@/utils/dateUtils'

export default function TenantDetail() {
  const { id } = useParams(), nav = useNavigate(), L = useLookups(), { offices, visitors, tickets, officeEmployees, documents, auditLogs } = useDb(), [tab, setTab] = useState('offices')
  const t = L.tenant(id)
  if (!t) return <p className="p-6 text-muted">Company not found.</p>
  const os = offices.filter((o) => o.tenantId === t.id), ids = new Set(os.map((o) => o.id))
  const docs = documents.filter((d) => d.entityId === t.id), nextEnd = os.map((o) => o.leaseEnd).filter(Boolean).sort()[0]
  const emps = officeEmployees.filter((e) => ids.has(e.officeId)), vs = visitors.filter((v) => ids.has(v.officeId)), tk = tickets.filter((x) => ids.has(x.officeId))
  return <>
    <Link to="/tenants" className="mb-2 inline-flex items-center gap-1 text-xs text-muted hover:text-ink"><ArrowLeft size={12} />Companies</Link>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-3 overflow-hidden rounded-2xl border border-line bg-gradient-to-r from-brand-soft via-brand-soft/40 to-surface px-4 py-3.5 shadow-card">
      <div className="flex min-w-0 items-center gap-3.5">
        <span className="rounded-2xl shadow-card ring-2 ring-surface"><Avatar name={t.name} size={56} /></span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2"><h1 className="truncate text-xl font-bold leading-tight tracking-tight">{t.name}</h1><StatusBadge status={t.leaseStatus} /></div>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <span className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-muted ring-1 ring-line"><Briefcase size={12} />{t.industry || 'Industry —'}</span>
            {t.gst && <span className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 font-medium text-muted ring-1 ring-line"><Hash size={12} />GST {t.gst}</span>}
            {os.slice(0, 4).map((o) => <Link key={o.id} to={`/offices/${o.id}`} className="inline-flex items-center gap-1 rounded-md bg-brand/10 px-2 py-0.5 font-medium text-brand hover:bg-brand/20"><Layers size={12} />Office {o.number}</Link>)}{os.length > 4 && <span className="text-muted">+{os.length - 4} more</span>}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <a href={t.phone ? `tel:${t.phone}` : undefined} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface px-3 text-xs font-medium ring-1 ring-line transition-colors hover:bg-subtle"><Phone size={13} className="text-ok" />Call</a>
        <a href={t.email ? `mailto:${t.email}` : undefined} className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-surface px-3 text-xs font-medium ring-1 ring-line transition-colors hover:bg-subtle"><Mail size={13} className="text-info" />Email</a>
      </div>
    </div>
    <div className="mb-3 grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-card md:grid-cols-4 md:divide-y-0">
      {([[Building2, 'Offices', os.length, 'text-brand bg-brand-soft', 'offices'], [Users, 'Employees', emps.length, 'text-info bg-info/10', 'employees'], [UserRoundCheck, 'Visitors', vs.length, 'text-ok bg-ok/10', 'visitors'], [Ticket, 'Tickets', tk.length, 'text-warn bg-warn/10', 'tickets']] as const).map(([I, k, v, c, to]) =>
        <button key={k} type="button" onClick={() => setTab(to)} className="flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-subtle/60"><span className={`flex h-9 w-9 items-center justify-center rounded-lg ${c}`}><I size={17} /></span><span className="leading-tight"><span className="block text-[10.5px] font-semibold uppercase tracking-wider text-muted">{k}</span><span className="text-lg font-bold">{v}</span></span></button>)}
    </div>
    <div className="mb-3 grid gap-3 lg:grid-cols-3">
      <Card title="Contact" pad={false}><div className="grid gap-1.5 p-2.5">
        {([[UserRound, 'Person', t.contactPerson, 'bg-brand-soft text-brand'], [Phone, 'Phone', t.phone, 'bg-ok/10 text-ok'], [Mail, 'Email', t.email, 'bg-info/10 text-info']] as const).map(([I, k, v, c]) =>
          <div key={k} className="flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-1.5 text-xs"><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${c}`}><I size={14} /></span><span className="min-w-0 flex-1 truncate font-medium">{v || '—'}</span><span className="text-[10px] font-semibold uppercase tracking-wide text-faint">{k}</span></div>)}
      </div></Card>
      <Card title="Lease summary" pad={false}><div className="grid gap-1.5 p-2.5">
        {([[Maximize2, 'Total area', `${os.reduce((a, o) => a + o.area, 0).toLocaleString('en-IN')} sqft`, 'bg-info/10 text-info'], [CalendarClock, 'Next lease end', nextEnd ? `${fmtDate(nextEnd)} · ${daysUntil(nextEnd) < 0 ? 'expired' : `${daysUntil(nextEnd)}d left`}` : '—', 'bg-vis/10 text-vis'], [Building2, 'Offices', `${os.length} leased`, 'bg-brand-soft text-brand']] as const).map(([I, k, v, c]) =>
          <div key={k} className="flex items-center gap-2.5 rounded-lg border border-line px-2.5 py-1.5 text-xs"><span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md ${c}`}><I size={14} /></span><span className="min-w-0 flex-1 truncate font-medium">{v}</span><span className="text-[10px] font-semibold uppercase tracking-wide text-faint">{k}</span></div>)}
      </div></Card>
      <Card title="Documents" pad={false}><div className="p-2.5">{docs.length ? docs.map((d) => <p key={d.id} className="flex items-center gap-2 rounded-lg border border-line px-2.5 py-1.5 text-xs"><FileText size={14} className="text-brand" />{d.title}</p>) : <div className="flex flex-col items-center gap-1 py-5 text-xs text-muted"><FileText size={20} className="text-faint" />No documents attached</div>}</div></Card>
    </div>
    <Tabs value={tab} onChange={setTab} tabs={[{ id: 'offices', label: 'Offices', count: os.length }, { id: 'employees', label: 'Employees', count: emps.length }, { id: 'visitors', label: 'Visitors', count: vs.length }, { id: 'tickets', label: 'Tickets', count: tk.length }, { id: 'lease', label: 'Lease' }, { id: 'activity', label: 'Activity' }]} />
    <div className="mt-4">
      {tab === 'offices' && <DataTable rows={os} rowKey={(o) => o.id} onRowClick={(o) => nav(`/offices/${o.id}`)} columns={[{ key: 'n', header: 'Office', render: (o) => <b>{o.number}</b> }, { key: 'l', header: 'Location', render: (o) => L.location(o.towerId, o.floorId) }, { key: 'a', header: 'Area', render: (o) => `${o.area} sqft` }, { key: 's', header: 'Status', render: (o) => <StatusBadge status={o.status} /> }]} empty={{ title: 'No offices leased' }} />}
      {tab === 'employees' && <DataTable rows={emps} rowKey={(e) => e.id} searchText={(e) => e.name} columns={[{ key: 'n', header: 'Name', render: (e) => e.name }, { key: 'o', header: 'Office', render: (e) => L.officeNo(e.officeId) }, { key: 'd', header: 'Designation', render: (e) => e.designation }, { key: 'p', header: 'Phone', render: (e) => e.phone }]} />}
      {tab === 'visitors' && <DataTable rows={vs} rowKey={(v) => v.id} onRowClick={(v) => nav(`/visitors/${v.id}`)} columns={[{ key: 'n', header: 'Visitor', render: (v) => v.name }, { key: 'o', header: 'Office', render: (v) => L.officeNo(v.officeId) }, { key: 't', header: 'Time', render: (v) => fmtDateTime(v.requestedAt) }, { key: 's', header: 'Status', render: (v) => <StatusBadge status={v.status} /> }]} empty={{ title: 'No visitors' }} />}
      {tab === 'tickets' && <DataTable rows={tk} rowKey={(x) => x.id} onRowClick={(x) => nav(`/tickets/${x.id}`)} columns={[{ key: 'c', header: 'Ticket', render: (x) => <b>{x.code}</b> }, { key: 's', header: 'Subject', render: (x) => x.subject }, { key: 'st', header: 'Status', render: (x) => <StatusBadge status={x.status} /> }]} empty={{ title: 'No tickets' }} />}
      {tab === 'lease' && <DataTable rows={os} rowKey={(o) => o.id} columns={[{ key: 'n', header: 'Office', render: (o) => o.number }, { key: 's', header: 'Start', render: (o) => fmtDate(o.leaseStart) }, { key: 'e', header: 'End', render: (o) => fmtDate(o.leaseEnd) }, { key: 'd', header: 'Deposit', render: (o) => currency(o.deposit) }]} />}
      {tab === 'activity' && <Card><Timeline items={auditLogs.filter((a) => a.entity.includes(t.name)).map((a) => ({ at: a.timestamp, label: `${a.user} ${a.action}` })).concat(vs.slice(0, 3).map((v) => ({ at: v.requestedAt, label: `Visitor ${v.name} registered` }))).sort((a, b) => a.at.localeCompare(b.at))} /></Card>}
    </div>
  </>
}
