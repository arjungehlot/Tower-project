import { useEffect, useState } from 'react'
import { useDb } from '@/store/db'
import { useViewAs, useViewOffice, useViewOwner, hostIdFor } from '@/store/viewAs'
import { can, type Action, type Module } from '@/utils/permissions'

export function useMe() {
  const userId = useDb((s) => s.userId), users = useDb((s) => s.users), hosts = useDb((s) => s.officeEmployees), allOffices = useDb((s) => s.offices)
  const me = users.find((u) => u.id === userId) ?? null
  useViewOffice((s) => s.officeId); const viewOwner = useViewOwner((s) => s.owner)
  const host = hosts.find((h) => h.id === hostIdFor(me, hosts))
  const ownerName = me?.role === 'OWNER' ? viewOwner || me.refId : '', ownedIds = ownerName ? allOffices.filter((o) => o.ownerName === ownerName).map((o) => o.id) : []
  const viewAs = useViewAs((s) => s.staffId), empId = me?.role === 'STAFF' ? (viewAs || me.refId) : ''
  return { me, ownerName, empId, officeId: host?.officeId ?? '', ownedIds, host, can: (m: Module, a: Action) => can(me?.role, m, a) }
}
/** Re-render every `ms` — used for live duration timers. */
export function useNow(ms = 30000) {
  const [n, setN] = useState(Date.now())
  useEffect(() => { const i = setInterval(() => setN(Date.now()), ms); return () => clearInterval(i) }, [ms])
  return n
}
