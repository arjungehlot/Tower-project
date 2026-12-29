import { lazy, Suspense, useCallback, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '@/components/ui'
import { useOfficeLive } from '@/components/business/FloorMap'
import { useDb } from '@/store/db'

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
  const props = { towers, floors, offices, live, staff, tenantName, onOpenOffice: (id: string) => nav(`/offices/${id}`) }
  return <div className="flex h-full min-h-0 flex-col gap-3">
    <PageHeader title="3D Tower Explorer" subtitle="Click a floor to open it, then an office — you walk in from the gate" />
    <div className="min-h-0 flex-1">
      <Suspense fallback={<div className="grid h-96 place-items-center text-sm text-slate-500">Loading 3D view…</div>}>
        {classic ? <Classic {...props} /> : <TowerGL {...props} onFail={() => setClassic(true)} />}
      </Suspense>
    </div>
  </div>
}
