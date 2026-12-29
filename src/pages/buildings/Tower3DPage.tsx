import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { PageHeader } from '@/components/ui'
import { useOfficeLive } from '@/components/business/FloorMap'
import { useDb } from '@/store/db'
import { useMe } from '@/hooks/useMe'
import type { TicketPin, VisitorPin } from '@/components/tower3d/TowerDesk'

// both explorers load on demand, so the rest of the app stays as light as before
const TowerGL = lazy(() => import('@/components/tower3d/TowerGL'))
const Classic = lazy(() => import('@/components/business/Tower3D').then((m) => ({ default: m.Tower3D })))
const hasWebGL2 = () => { try { return !!document.createElement('canvas').getContext('webgl2') } catch { return false } }

export default function Tower3DPage() {
  const towers = useDb((s) => s.towers), floors = useDb((s) => s.floors), offices = useDb((s) => s.offices), tenants = useDb((s) => s.tenants), officeEmployees = useDb((s) => s.officeEmployees)
  const staffBy = useMemo(() => { const m = new Map<string, number>(); officeEmployees.forEach((e) => m.set(e.officeId, (m.get(e.officeId) ?? 0) + 1)); return m }, [officeEmployees])
  const names = useMemo(() => new Map(tenants.map((t) => [t.id, t.name])), [tenants])
  const live = useOfficeLive(), nav = useNavigate()
  const [classic, setClassic] = useState(() => !hasWebGL2())
  const staff = useCallback((id: string) => staffBy.get(id) ?? 1, [staffBy]), tenantName = useCallback((id: string) => names.get(id), [names])
  const { me, can } = useMe(), [query] = useSearchParams(), rawTickets = useDb((s) => s.tickets), rawVisitors = useDb((s) => s.visitors), employees = useDb((s) => s.employees)
  const guard = me?.role === 'SECURITY_GUARD', seeTickets = can('tickets', 'view'), seeVisitors = can('visitors', 'view')
  const tickets = useMemo<TicketPin[]>(() => (seeTickets ? rawTickets.filter((t) => t.status !== 'RESOLVED' && t.status !== 'CLOSED').map((t) => ({ id: t.id, code: t.code, subject: t.subject, category: t.category, priority: t.priority, status: t.status, towerId: t.towerId, floorId: t.floorId, officeId: t.officeId, createdAt: t.createdAt, dueAt: t.dueAt, staff: employees.find((e) => e.id === t.assignedEmployeeId)?.name ?? '' })) : []), [rawTickets, employees, seeTickets])
  const visitors = useMemo<VisitorPin[]>(() => { const o = { APPROVED: 0, PENDING: 1, INSIDE: 2 } as Record<string, number>; return seeVisitors ? rawVisitors.filter((v) => v.status in o).sort((a, b) => o[a.status] - o[b.status]).map((v) => ({ id: v.id, name: v.name, purpose: v.purpose, status: v.status, towerId: v.towerId, floorId: v.floorId, officeId: v.officeId, host: officeEmployees.find((e) => e.id === v.hostId)?.name ?? '' })) : [] }, [rawVisitors, officeEmployees, seeVisitors])
  const props = { towers, floors, offices, live, staff, tenantName, onOpenOffice: guard ? undefined : (id: string) => nav(`/offices/${id}`) }
  return <div className="flex h-full min-h-0 flex-col gap-3">
    <PageHeader title="3D Tower Explorer" subtitle="Click a floor to open it, then an office — you walk in from the gate" />
    <div className="min-h-0 flex-1">
      <Suspense fallback={<div className="grid h-96 place-items-center text-sm text-slate-500">Loading 3D view…</div>}>
        {classic ? <Classic {...props} /> : <TowerGL {...props} tickets={tickets} visitors={visitors} startVisitor={query.get('visitor')} onOpenTicket={(id) => nav(`/tickets/${id}`)} onEmergency={() => nav(guard ? '/guard/emergency' : '/emergency')} onFail={() => setClassic(true)} />}
      </Suspense>
    </div>
  </div>
}
