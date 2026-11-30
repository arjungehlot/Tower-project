import { db } from '@/store/db'
import { auditLog } from './core'
export function changeOfficeStatus(id: string, status: string) { db().patch('offices', id, { status: status as never }); const o = db().offices.find((x) => x.id === id)!; auditLog(`changed Office ${o.number} status to ${status}`, 'Offices', `Office ${o.number}`); db().toast('Office updated.') }
export function syncTenantOfficeCounts() { db().tenants.forEach((t) => { const c = db().offices.filter((o) => o.tenantId === t.id).length; if (c !== t.officeCount) db().patch('tenants', t.id, { officeCount: c }) }) }

export interface Assignment { tenantId: string; ownerName: string; contactPerson: string; contactNumber: string; email: string; leaseStart: string; leaseEnd: string; deposit: number }
/** Give an office to a company: sets tenant, contacts and lease, marks it Occupied and refreshes company office counts. */
export function assignOffice(id: string, a: Assignment) {
  db().patch('offices', id, { ...a, status: 'Occupied' as never }); syncTenantOfficeCounts()
  const o = db().offices.find((x) => x.id === id)!, t = db().tenants.find((x) => x.id === a.tenantId)
  auditLog(`assigned Office ${o.number} to ${t?.name ?? 'company'}`, 'Offices', `Office ${o.number}`); db().toast(`Office ${o.number} assigned to ${t?.name ?? 'company'}.`)
}
/** Owner-only: rent, maintenance and deposit terms of an office. */
export function setRentTerms(id: string, t: { rent: number; maintenanceCharge: number; deposit: number; leaseStart: string; leaseEnd: string }) {
  db().patch('offices', id, t as never); const o = db().offices.find((x) => x.id === id)!
  auditLog(`updated rent terms of Office ${o.number}`, 'Offices', `Office ${o.number}`); db().toast('Rent terms saved.')
}
export function vacateOffice(id: string) {
  db().patch('offices', id, { tenantId: '', ownerName: '', contactPerson: '', contactNumber: '', email: '', leaseStart: '', leaseEnd: '', status: 'Vacant' as never }); syncTenantOfficeCounts()
  const o = db().offices.find((x) => x.id === id)!; auditLog(`vacated Office ${o.number}`, 'Offices', `Office ${o.number}`); db().toast(`Office ${o.number} is now vacant.`, 'info')
}
