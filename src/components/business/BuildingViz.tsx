import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Card, Tabs } from '@/components/ui'
import { Users, LogOut, Clock, Bookmark, Wrench, Check } from 'lucide-react'
import { useOfficeLive } from './FloorMap'
import type { Office } from '@/types'
import { useDb } from '@/store/db'
import { cx } from '@/utils/helpers'

const RECENT_MS = 3 * 3600_000
const ago = (ms: number) => { const m = Math.max(1, Math.round((Date.now() - ms) / 60000)); return m < 60 ? `${m}m ago` : `${Math.floor(m / 60)}h ago` }

/** One office cell: number + a state line so inside / pending / just-left / occupied / vacant / reserved all read differently. */
function cell(o: Office, lv?: { pending: number; inside: number; lastExit?: number }): { cls: string; icon?: ReactNode; label: string; show?: boolean; ink?: boolean; stripes?: boolean } {
  if (lv?.inside) return { cls: 'border-info bg-info text-white shadow-sm', icon: <Users size={9} />, label: `${lv.inside} inside`, show: true }
  if (lv?.pending) return { cls: 'border-warn bg-warn text-white shadow-sm animate-pulse', icon: <Clock size={9} />, label: 'Waiting', show: true }
  if (o.status === 'Under Maintenance') return { cls: 'border-bad/40 text-bad', icon: <Wrench size={9} />, label: 'Maintenance', stripes: true, show: true }
  if (o.status === 'Reserved') return { cls: 'border-dashed border-vis/60 bg-vis/5 text-vis', icon: <Bookmark size={9} />, label: 'Reserved', show: true }
  if (o.status === 'Vacant') return { cls: 'border-dashed border-line bg-transparent text-faint', label: 'Vacant' }
  if (lv?.lastExit && Date.now() - lv.lastExit < RECENT_MS) return { cls: 'border-teal-500/40 bg-teal-500/10 text-teal-700', icon: <LogOut size={9} />, label: `Left ${ago(lv.lastExit)}`, show: true }
  return { cls: 'border-ok/25 bg-ok/10 text-ok', icon: <Check size={11} strokeWidth={2.5} />, label: 'Occupied', show: false, ink: true }
}
const LEGEND: [string, string][] = [['bg-info', 'Visitor inside'], ['bg-warn', 'Waiting'], ['bg-teal-500', 'Just left'], ['bg-ok', 'Occupied'], ['border border-dashed border-faint', 'Vacant'], ['border border-dashed border-vis', 'Reserved'], ['bg-bad', 'Maintenance']]

/** Animated tower cross-section: floors stacked top-down, each office a live-status cell. */
export function BuildingViz() {
  const { towers, floors, offices, towerFilter, tenants } = useDb(), nav = useNavigate(), live = useOfficeLive()
  const [tw, setTw] = useState(towerFilter !== 'all' ? towerFilter : towers[0].id)
  const t = towers.find((x) => x.id === tw) ?? towers[0]
  const fl = floors.filter((f) => f.towerId === t.id).sort((a, b) => b.number - a.number)
  return (
    <Card title="Live building status" action={<div className="flex flex-wrap justify-end gap-x-3 gap-y-1 text-xxs text-muted">{LEGEND.map(([c, l]) => <span key={l} className="inline-flex items-center gap-1"><span className={cx('h-2 w-2 rounded-sm', c)} />{l}</span>)}</div>} className="xl:h-full">
      <div>
      <Tabs value={t.id} onChange={setTw} tabs={towers.map((x) => ({ id: x.id, label: x.name }))} />
      <div className="mt-2 max-h-[440px] space-y-1.5 overflow-y-auto pr-1">
        {fl.map((f, i) => (
          <motion.div key={f.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-2">
            <button onClick={() => nav(`/floors/${f.id}`)} className="w-14 shrink-0 self-stretch rounded-lg bg-subtle px-2 py-1 text-left text-xs font-semibold text-muted hover:bg-brand-soft hover:text-brand" aria-label={`Open floor ${f.number}`}>Floor {f.number}</button>
            <div className="grid flex-1 grid-cols-6 gap-1.5">
              {offices.filter((o) => o.floorId === f.id).sort((a, b) => a.number.localeCompare(b.number)).map((o) => { const lv = live.get(o.id), c = cell(o, lv), co = o.tenantId && o.status !== 'Vacant' ? tenants.find((x) => x.id === o.tenantId)?.name : undefined; return (
                <button key={o.id} onClick={() => nav(`/offices/${o.id}`)} title={`Office ${o.number} — ${c.label}${co ? ` · ${co}` : ''}`} aria-label={`Office ${o.number}, ${c.label}${co ? `, ${co}` : ''}`}
                  style={c.stripes ? { backgroundImage: 'repeating-linear-gradient(135deg, rgb(var(--bad) / 0.12) 0 4px, transparent 4px 8px)' } : undefined}
                  className={cx('flex min-w-0 flex-col gap-[3px] rounded-lg border px-2 py-1.5 text-left leading-none transition-all hover:-translate-y-px hover:shadow-card', c.cls)}>
                  <span className="flex items-center justify-between gap-1"><span className="text-[12.5px] font-bold tabular-nums">{o.number}</span><span className="inline-flex shrink-0 items-center gap-0.5 text-[9px] font-medium opacity-90">{c.icon}{c.show ? c.label : ''}</span></span>
                  <span className={cx('truncate text-[10.5px]', co ? 'font-medium' : 'opacity-70', c.ink && 'text-ink/80')}>{co ?? (o.status === 'Vacant' ? 'Available' : c.label)}</span>
                </button>) })}
            </div>
          </motion.div>
        ))}
      </div>
      </div>
    </Card>
  )
}
