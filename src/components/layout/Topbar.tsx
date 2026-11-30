import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { UserCog, Bell, Building2, ChevronRight, Menu, Moon, Plus, Search, Sun, LogOut, User, UserRoundCheck, Ticket, ShieldAlert, CheckCheck, Settings2, BellOff, CreditCard, ClipboardList, DoorOpen, Users, Building } from 'lucide-react'
import { useDb } from '@/store/db'
import { useViewAs, setViewAs, setViewOffice, setViewOwner } from '@/store/viewAs'
import { useMe } from '@/hooks/useMe'
import { visibleTo, markRead, markAllRead } from '@/services/notificationService'
import { Avatar, Dropdown, Badge } from '@/components/ui'
import { ROLE_LABEL } from '@/utils/constants'
import { ago } from '@/utils/dateUtils'

const NOTI: Record<string, { icon: JSX.Element; tone: string }> = {
  Visitor: { icon: <UserRoundCheck size={15} />, tone: 'bg-info/15 text-info' }, Ticket: { icon: <Ticket size={15} />, tone: 'bg-warn/15 text-warn' }, Task: { icon: <ClipboardList size={15} />, tone: 'bg-ok/15 text-ok' },
  Security: { icon: <ShieldAlert size={15} />, tone: 'bg-bad/15 text-bad' }, Payment: { icon: <CreditCard size={15} />, tone: 'bg-vis/15 text-vis' }, System: { icon: <Settings2 size={15} />, tone: 'bg-subtle text-muted' },
}
function StaffSwitcher() {
  const staff = useDb((s) => s.employees).filter((e) => e.role === 'staff'), { empId, me } = useMe(), cur = useViewAs((s) => s.staffId) || me?.refId || ''
  return <label className="relative" title="View any staff member's dashboard (demo, until backend login is ready)">
    <UserCog size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-brand" />
    <select aria-label="View as staff" value={empId || cur} onChange={(e) => setViewAs(e.target.value)} className="input !h-7 !w-40 sm:!w-48 rounded-full !pl-7 text-[11.5px] font-medium">
      {staff.map((e) => <option key={e.id} value={e.id}>{e.name} · {e.category}</option>)}
    </select>
  </label>
}
function OwnerSwitcher() {
  const offices = useDb((s) => s.offices), { ownerName } = useMe()
  const owners = [...new Set(offices.map((o) => o.ownerName).filter(Boolean))].sort()
  return <label className="relative" title="Open any owner's portal (demo, until backend login is ready)">
    <User size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-brand" />
    <select aria-label="View as owner" value={ownerName} onChange={(e) => setViewOwner(e.target.value)} className="input !h-7 !w-44 rounded-full !pl-7 text-[11.5px] font-medium sm:!w-52">
      {owners.map((n) => <option key={n} value={n}>{n} · {offices.filter((o) => o.ownerName === n).length} office(s)</option>)}
    </select>
  </label>
}
function OfficeSwitcher() {
  const offices = useDb((s) => s.offices), hosts = useDb((s) => s.officeEmployees), tenants = useDb((s) => s.tenants), towers = useDb((s) => s.towers), { officeId } = useMe()
  const list = offices.filter((o) => hosts.some((h) => h.officeId === o.id))
  return <label className="relative" title="Open any office's workspace (demo, until backend login is ready)">
    <DoorOpen size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-brand" />
    <select aria-label="View as office" value={officeId} onChange={(e) => setViewOffice(e.target.value)} className="input !h-7 !w-44 rounded-full !pl-7 text-[11.5px] font-medium sm:!w-56">
      {list.map((o) => <option key={o.id} value={o.id}>{towers.find((t) => t.id === o.towerId)?.name.replace('Tower ', 'T-') ?? ''} · {o.number} · {tenants.find((t) => t.id === o.tenantId)?.name ?? 'Vacant'}</option>)}
    </select>
  </label>
}
const LABELS: Record<string, string> = { dashboard: 'Dashboard', visitors: 'Visitors', visitor: 'Visitors', register: 'Register', live: 'Live', tickets: 'Tickets', tasks: 'Tasks', staff: 'Staff', offices: 'Offices', tenants: 'Companies', towers: 'Towers', floors: 'Floors', notifications: 'Notifications', reports: 'Reports', analytics: 'Analytics', settings: 'Settings', 'audit-logs': 'Audit Logs', users: 'Users', roles: 'Permissions', whatsapp: 'WhatsApp', emails: 'Email Logs', office: 'Office', 'my-work': 'My Work', profile: 'Profile', leases: 'Leases', assets: 'Assets', maintenance: 'Maintenance', documents: 'Documents', emergency: 'Emergency', ratings: 'Ratings', supervisors: 'Supervisors', tracking: 'Tracking', history: 'History', gate: 'Gate Entries', availability: 'Availability', mine: 'My Tickets' }
export function Topbar({ openMenu, openSearch }: { openMenu: () => void; openSearch: () => void }) {
  const { me, officeId } = useMe(), loc = useLocation(), nav = useNavigate()
  const { theme, setTheme, logout, towers, towerFilter, setTowerFilter, notifications } = useDb()
  const crumbs = useMemo(() => loc.pathname.split('/').filter(Boolean), [loc.pathname])
  const mine = notifications.filter((n) => visibleTo(n, me)), unread = mine.filter((n) => !n.read)
  const [bell, setBell] = useState(false), bellRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!bell) return
    const down = (e: MouseEvent | TouchEvent) => { if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBell(false) }
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setBell(false)
    document.addEventListener('mousedown', down); document.addEventListener('touchstart', down); document.addEventListener('keydown', key)
    return () => { document.removeEventListener('mousedown', down); document.removeEventListener('touchstart', down); document.removeEventListener('keydown', key) }
  }, [bell])
  if (!me) return null
  const isAdm = ['SUPER_ADMIN', 'ADMIN'].includes(me.role)
  const create = [
    { label: me.role.startsWith('OFFICE') ? 'Invite Visitor' : 'Register Visitor', icon: <UserRoundCheck size={14} />, onClick: () => nav('/visitor/register'), hidden: !['SUPER_ADMIN', 'ADMIN', 'OFFICE_ADMIN', 'OFFICE_EMPLOYEE'].includes(me.role) },
    { label: 'Create Ticket', icon: <Ticket size={14} />, onClick: () => nav(me.role.startsWith('OFFICE') ? '/tickets/mine?new=1' : '/tickets?new=1'), hidden: me.role === 'STAFF' || me.role === 'OWNER' },
    { label: 'Assign Task', icon: <ClipboardList size={14} />, onClick: () => nav('/tasks?new=1'), hidden: !['SUPER_ADMIN', 'ADMIN', 'SUPERVISOR'].includes(me.role) },
    { label: 'Add Office', icon: <DoorOpen size={14} />, onClick: () => nav('/offices?new=1'), hidden: !isAdm },
    { label: 'Add Staff', icon: <Users size={14} />, onClick: () => nav('/staff?new=1'), hidden: !isAdm },
    { label: 'Add Company', icon: <Building size={14} />, onClick: () => nav('/tenants?new=1'), hidden: !isAdm },
  ]
  const rl = ROLE_LABEL[me.role]
  return (
    <header className="no-print sticky top-0 z-30 flex h-11 items-center gap-2 border-b bg-surface/85 px-3 backdrop-blur-md md:px-4">
      <span className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-brand/40 via-vis/30 to-info/30" />
      <button className="rounded-md p-1.5 text-muted hover:bg-subtle md:hidden" onClick={openMenu} aria-label="Open menu"><Menu size={18} /></button>
      <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-[11.5px] text-muted lg:flex">
        <Link to="/" className="rounded px-1 hover:bg-subtle hover:text-ink">Home</Link>
        {crumbs.map((c, i) => <span key={i} className="flex items-center gap-1"><ChevronRight size={11} className="text-faint" />{i === crumbs.length - 1 ? <span className="rounded-md bg-brand-soft px-1.5 py-0.5 font-semibold text-brand">{LABELS[c] ?? c}</span> : <span>{LABELS[c] ?? c}</span>}</span>)}
      </nav>
      <button onClick={openSearch} className="group mx-auto flex h-7 w-full max-w-sm items-center gap-2 rounded-full border border-line bg-subtle/70 px-3 text-[11.5px] text-muted transition-all hover:border-brand/40 hover:bg-surface hover:shadow-card lg:mx-0 lg:ml-auto" aria-label="Open search">
        <Search size={14} className="text-faint group-hover:text-brand" /><span className="flex-1 text-left">Search visitors, offices, tickets…</span><kbd className="hidden rounded border bg-surface px-1.5 py-px text-[10px] font-medium sm:block">Ctrl K</kbd>
      </button>
      {me.role === 'STAFF' && <StaffSwitcher />}
      {me.role.startsWith('OFFICE') && <OfficeSwitcher />}
      {me.role === 'OWNER' && <OwnerSwitcher />}
      {isAdm && towers.length > 1 && <label className="relative hidden md:block"><Building2 size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-brand" /><select aria-label="Select tower" value={towerFilter} onChange={(e) => setTowerFilter(e.target.value)} className="input !h-7 !w-32 rounded-full !pl-7 text-[11.5px] font-medium"><option value="all">All towers</option>{towers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
      {create.some((c) => !c.hidden) && <Dropdown trigger={<button className="inline-flex h-7 items-center gap-1 rounded-full bg-gradient-to-b from-brand to-brand-strong px-3 text-xs font-semibold text-white shadow-sm shadow-brand/30 hover:brightness-110 dark:text-slate-900"><Plus size={14} /><span className="hidden sm:inline">Create</span></button>} items={create} />}
      <div className="relative" ref={bellRef}>
        <button className="relative rounded-full p-1.5 text-muted transition-colors hover:bg-subtle hover:text-ink" onClick={() => setBell(!bell)} aria-label={`Notifications, ${unread.length} unread`}><Bell size={16} />{unread.length > 0 && <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-bad px-1 text-[9px] font-bold text-white ring-2 ring-surface">{unread.length > 99 ? '99+' : unread.length}</span>}</button>
        {bell && <><div className="absolute right-0 z-40 mt-2 w-[22rem] max-w-[92vw] origin-top-right animate-[pop_.14s_ease-out] overflow-hidden rounded-2xl border border-line bg-surface shadow-pop ring-1 ring-black/5">
          <div className="relative flex items-center justify-between border-b bg-gradient-to-r from-brand-soft to-surface px-4 py-3 text-ink">
            <div><p className="text-[13px] font-semibold leading-tight">Notifications</p><p className="text-[11px] text-muted">{unread.length ? `${unread.length} unread` : 'You\u2019re all caught up'}</p></div>
            {unread.length > 0 && <button onClick={() => markAllRead(me)} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-brand shadow-sm transition hover:bg-subtle"><CheckCheck size={12} />Mark all read</button>}
          </div>
          <ul className="max-h-[22rem] overflow-y-auto p-1.5">{mine.slice(0, 7).map((n) => { const k = NOTI[n.category] ?? NOTI.System; return <li key={n.id}><button onClick={() => { markRead(n.id); setBell(false); nav(n.link || '/notifications') }} className={`group flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors hover:bg-subtle ${n.read ? '' : 'bg-brand-soft/50'}`}>
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${k.tone}`}>{k.icon}</span>
            <span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className="truncate text-[12.5px] font-semibold">{n.title}</span><span className="flex shrink-0 items-center gap-1.5 text-[10.5px] text-faint">{ago(n.createdAt)}{!n.read && <span className="h-2 w-2 rounded-full bg-brand" />}</span></span><span className="line-clamp-2 text-[11.5px] leading-snug text-muted">{n.body}</span></span>
          </button></li> })}{mine.length === 0 && <li className="flex flex-col items-center gap-1 py-8 text-xs text-muted"><BellOff size={22} className="text-faint" />Nothing new right now</li>}</ul>
          <Link to="/notifications" onClick={() => setBell(false)} className="block border-t bg-subtle/50 px-3 py-2.5 text-center text-xs font-semibold text-brand transition-colors hover:bg-subtle">View all notifications</Link>
        </div></>}
      </div>
      <button className="rounded-full p-1.5 text-muted transition-colors hover:bg-subtle hover:text-ink" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Toggle dark mode">{theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}</button>
      <span className="hidden h-6 w-px bg-line sm:block" />
      <Dropdown trigger={<button className="flex items-center gap-2 rounded-full py-0.5 pl-0.5 pr-2.5 transition-colors hover:bg-subtle" aria-label="Profile menu"><span className="relative"><Avatar name={me.name} size={26} /><span className="absolute -bottom-px -right-px h-2 w-2 rounded-full bg-ok ring-2 ring-surface" /></span><span className="hidden whitespace-nowrap text-left leading-tight lg:block"><span className="block text-xs font-semibold">{me.name}</span><span className="block text-[10px] text-muted">{rl}</span></span></button>}
        items={[{ label: 'My profile', icon: <User size={14} />, onClick: () => nav('/profile') }, { label: 'Sign out', icon: <LogOut size={14} />, danger: true, onClick: () => { logout(); nav('/login') } }]} />
    </header>
  )
}
