import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import '../business/tower3d.css'
import './towergl.css'
import type { Tower3DProps } from '../business/Tower3D'
import { Engine, type EnvInfo, type EnvInput, type Label, type Shot, type View } from './engine/Engine'
import { SEASONS, SITE, WEATHERS, type Quality, type Season, type Weather } from './engine/site'
import { siteNow } from './engine/sun'
import { AlarmBar, byUrgency, CatIcon, OfficeSearch, TicketCard, TicketRows, TONE, VisitorRows, type TicketPin, type VisitorPin } from './TowerDesk'

const KEY = 'towerflow.tower3d.quality'
const p2 = (n: number) => String(n).padStart(2, '0')
const hm = (h: number | null) => { if (h === null) return '—'; const t = Math.floor(h * 60 + 0.5) % 1440, H = Math.floor(t / 60); return `${H % 12 || 12}:${p2(t % 60)} ${H < 12 ? 'AM' : 'PM'}` }
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
function firstQuality(): Quality {
  try { const s = localStorage.getItem(KEY); if (s === 'low' || s === 'medium' || s === 'high') return s } catch { /* storage blocked */ }
  try { const g = document.createElement('canvas').getContext('webgl2'), x = g?.getExtension('WEBGL_debug_renderer_info'), n = x ? String(g!.getParameter(x.UNMASKED_RENDERER_WEBGL)) : ''; g?.getExtension('WEBGL_lose_context')?.loseContext(); if (/swiftshader|llvmpipe|basic render|software/i.test(n) || (navigator.hardwareConcurrency || 4) <= 2) return 'low' } catch { /* unknown card */ }
  return 'medium'
}
const SHOTS: [Shot, string][] = [['overview', 'Overview'], ['entrance', 'Entrance'], ['street', 'Street'], ['aerial', 'Aerial']]

/** Photorealistic tower explorer (WebGL). Same props and same navigation as the classic explorer: tower → floor → office. */
export default function TowerGL({ towers, floors, offices, tenantName, live, onOpenOffice, initialTowerId, staff, onFail, tickets = [], visitors = [], onOpenTicket, onEmergency, startVisitor }: Tower3DProps & { onFail: () => void; tickets?: TicketPin[]; visitors?: VisitorPin[]; onOpenTicket?: (id: string) => void; onEmergency?: () => void; startVisitor?: string | null }) {
  const [towerId, setTowerId] = useState(initialTowerId ?? towers[0]?.id)
  const [view, setView] = useState<View>('tower')
  const [floorId, setFloorId] = useState<string | null>(null)
  const [officeId, setOfficeId] = useState<string | null>(null)
  const [hover, setHover] = useState<number | null>(null)
  const [labels, setLabels] = useState<Label[]>([])
  const [caption, setCaption] = useState<string | null>(null)
  const [touring, setTouring] = useState(false)
  const [trip, setTrip] = useState(false)
  const [fast, setFast] = useState(false)
  const seen = useRef(new Set<string>())
  const [ticketId, setTicketId] = useState<string | null>(null)
  const [pins, setPins] = useState(true)
  const [route, setRoute] = useState<VisitorPin | null>(null)
  const [alarm, setAlarm] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const [fs, setFs] = useState(false)
  const [panel, setPanel] = useState(false)
  const [quality, setQuality] = useState<Quality>(firstQuality)
  const [info, setInfo] = useState<EnvInfo | null>(null)
  const [env, setEnv] = useState<EnvInput>(() => ({ live: true, ...siteNow(), season: 'auto', weather: 'auto', cover: null, light: 1 }))
  const last = useRef(''), stage = useRef<HTMLDivElement>(null), engine = useRef<Engine | null>(null)

  const tower = towers.find((t) => t.id === towerId) ?? towers[0]
  const tFloors = useMemo(() => floors.filter((f) => f.towerId === tower?.id).sort((a, b) => a.number - b.number), [floors, tower])
  const byFloor = useMemo(() => new Map(tFloors.map((f) => [f.id, offices.filter((o) => o.floorId === f.id).sort((a, b) => a.number.localeCompare(b.number))])), [tFloors, offices])
  const floor = tFloors.find((f) => f.id === floorId) ?? null, fIdx = floor ? tFloors.indexOf(floor) : -1
  const list = floor ? byFloor.get(floor.id) ?? [] : [], sel = list.find((o) => o.id === officeId) ?? null

  /* ── navigation ── */
  const toTower = useCallback(() => { setRoute(null); setTicketId(null); engine.current?.cancel(); setView('tower'); setFloorId(null); setOfficeId(null) }, [])
  const enterFloor = useCallback((id: string) => { setFloorId(id); setOfficeId(null); setView('floor') }, [])
  /** first visit to a floor: gate → lobby → lift → floor. Later visits open the floor directly. */
  const toFloor = (id: string) => {
    const e = engine.current, calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!e || !ready || view !== 'tower' || seen.current.has(id) || calm || alarm) return enterFloor(id)
    seen.current.add(id); setHover(null); e.journey(tFloors.findIndex((f) => f.id === id), () => enterFloor(id))
  }
  const openOffice = (id: string) => { setRoute(null); setOfficeId(id); setView('office') }
  const goOffice = (id: string) => { setTicketId((t) => (tickets.find((x) => x.id === t)?.officeId === id ? t : null)); const e = engine.current; if (!e || view !== 'floor') openOffice(id); else e.guideTo(id, () => cb.current.open(id)) }
  const cb = useRef({ floor: (_: number) => {}, office: (_: string) => {}, open: (_: string) => {}, fail: () => {} })
  cb.current = { floor: (i) => { const f = tFloors[i]; if (f) toFloor(f.id) }, office: goOffice, open: openOffice, fail: onFail }

  /** straight to an office in any tower, without the walk (search results, tickets) */
  const flyTo = (o: { id: string; floorId: string; towerId: string }) => { setRoute(null); engine.current?.cancel(); setHover(null); setTowerId(o.towerId); setFloorId(o.floorId); setOfficeId(o.id); setView('office') }
  /** gate → lift → floor → office, under the visitor's own name */
  const startRoute = (v: VisitorPin) => { engine.current?.cancel(); setAlarm(null); setTicketId(null); setHover(null); setTowerId(v.towerId); setFloorId(null); setOfficeId(null); setView('tower'); setRoute(v) }

  /* ── engine ── */
  useEffect(() => {
    const el = stage.current; if (!el) return; let on = true
    let e: Engine
    try { e = new Engine(el, { floor: (i) => cb.current.floor(i), office: (id) => cb.current.office(id), hover: setHover, env: setInfo, labels: setLabels, caption: setCaption, tour: setTouring, trip: setTrip, lost: () => cb.current.fail() }, quality) } catch (err) { console.error(err); cb.current.fail(); return }
    last.current = ''; engine.current = e; if (import.meta.env.DEV) (window as unknown as { __tower: Engine }).__tower = e
    e.ready.then(() => { if (on) setReady(true) }, (err) => { console.error(err); if (on) cb.current.fail() })
    const ro = new ResizeObserver(e.resize); ro.observe(el); const io = new IntersectionObserver(([x]) => e.setShown(x.isIntersecting)); io.observe(el)
    return () => { on = false; ro.disconnect(); io.disconnect(); engine.current = null; e.dispose() }
    // the engine lives as long as the component; later changes are pushed through the effects below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const data = useMemo(() => tFloors.map((f) => ({ id: f.id, name: f.name, offices: (byFloor.get(f.id) ?? []).map((o) => ({ id: o.id, number: o.number, status: o.status, tenantId: o.tenantId, company: tenantName(o.tenantId), staff: staff ? staff(o.id) : 3, inside: live.get(o.id)?.inside ?? 0, pending: live.get(o.id)?.pending ?? 0 })) })), [tFloors, byFloor, tenantName, staff, live])
  // rebuild the building only when something visible in it really changed
  const sig = JSON.stringify(data)
  useEffect(() => { const k = (tower?.id ?? '') + sig; if (tower && last.current !== k) { last.current = k; engine.current?.setTower(tower.name, data) } }, [tower, sig]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { engine.current?.setView(view, fIdx, officeId) }, [view, fIdx, officeId, ready])
  useEffect(() => { engine.current?.setEnv(env) }, [env])
  useEffect(() => { if (engine.current) engine.current.rate = fast ? 2 : 1 }, [fast])

  /* ── tickets, visitors and emergency on the building ── */
  const open = useMemo(() => tickets.filter((t) => t.towerId === tower?.id).sort(byUrgency), [tickets, tower])
  const at = useMemo(() => { const m = new Map<string, TicketPin[]>(); for (const t of open) for (const k of [t.floorId, t.officeId]) if (k) m.set(k, [...(m.get(k) ?? []), t]); return m }, [open])
  useEffect(() => { engine.current?.setMarks(pins ? tFloors.flatMap((f, i) => (at.has(f.id) ? [i] : [])) : []) }, [at, pins, tFloors, ready])
  useEffect(() => { engine.current?.setAlarm(alarm ? tFloors.findIndex((f) => f.id === alarm) : null) }, [alarm, tFloors, ready])
  useEffect(() => { setAlarm(null) }, [towerId])
  const card = ticketId ? tickets.find((t) => t.id === ticketId) ?? null : null
  // a visitor's route runs in three legs; each leg starts when the view of the previous one is on screen
  useEffect(() => {
    if (!route || !ready || route.towerId !== tower?.id) return; const e = engine.current; if (!e) return
    if (view === 'tower') { const i = tFloors.findIndex((f) => f.id === route.floorId); if (i < 0) return setRoute(null); if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return flyTo({ id: route.officeId, floorId: route.floorId, towerId: route.towerId }); e.journey(i, () => enterFloor(route.floorId), route.name); return }
    if (view === 'floor' && floorId === route.floorId) { const t = setTimeout(() => e.guideTo(route.officeId, () => cb.current.open(route.officeId), route.name), 1500); return () => clearTimeout(t) }
    if (view === 'floor') setRoute(null)
  }, [route, view, floorId, ready, tower]) // eslint-disable-line react-hooks/exhaustive-deps
  const began = useRef(false)
  useEffect(() => { if (began.current || !ready || !startVisitor) return; began.current = true; const v = visitors.find((x) => x.id === startVisitor); if (v) startRoute(v) }, [ready, startVisitor, visitors]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { engine.current?.setQuality(quality); try { localStorage.setItem(KEY, quality) } catch { /* storage blocked */ } }, [quality])
  useEffect(() => { const h = () => setFs(!!document.fullscreenElement && document.fullscreenElement === stage.current); document.addEventListener('fullscreenchange', h); return () => document.removeEventListener('fullscreenchange', h) }, [])
  const toggleFs = () => { const el = stage.current; if (!el) return; if (document.fullscreenElement) void document.exitFullscreen?.(); else void el.requestFullscreen?.().catch(() => undefined) }

  /* ── environment: any manual change switches to Simulation, starting from what is on screen now ── */
  const sim = (p: Partial<EnvInput>) => setEnv((e) => { const n = e.live ? siteNow() : e; return { ...e, y: n.y, m: n.m, d: n.d, hour: n.hour, ...(e.live ? { season: 'auto' as const, weather: 'auto' as const, cover: null, light: 1 } : {}), live: false, ...p } })
  const goLive = () => setEnv((e) => ({ ...e, live: true }))
  const now = env.live ? (info ?? { ...siteNow() }) : env
  const occ = (id: string) => { const l = byFloor.get(id) ?? []; return { n: l.length, occ: l.filter((o) => o.tenantId).length } }
  const hov = hover !== null ? tFloors[hover] : null
  const num = (id: string) => offices.find((o) => o.id === id)?.number ?? '', tWhere = (t: { officeId: string; floorId: string }) => (num(t.officeId) ? `Office ${num(t.officeId)}` : floors.find((f) => f.id === t.floorId)?.name ?? 'Common area')
  const pickTicket = (t: TicketPin) => { const o = offices.find((x) => x.id === t.officeId); if (o) { if (officeId !== o.id) flyTo(o) } else if (tFloors.some((f) => f.id === t.floorId)) enterFloor(t.floorId); setTicketId(t.id) }
  const here = view === 'tower' ? open : floor ? (sel ? at.get(sel.id) : at.get(floor.id)) ?? [] : [], guests = visitors.filter((v) => v.towerId === tower?.id && (view === 'tower' || (sel ? v.officeId === sel.id : v.floorId === floorId)))
  if (!tower) return null
  const stop = { onPointerDown: (e: React.PointerEvent) => e.stopPropagation() }
  return (
    <div className="t3">
      <div ref={stage} className={`t3-stage tgl-stage ${trip ? 'film' : ''} ${alarm ? 'alarm' : ''}`}>
        {!ready && <div className="tgl-load"><i /><span>Preparing the township…</span></div>}
        {labels.filter((l) => l.show).map((l) => {
          const pos = { transform: `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px) translate(-50%,-100%)` }, side = { transform: `translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px) translate(14px,-50%)` }
          if (l.id.startsWith('f:')) { const f = tFloors[+l.id.slice(2)], ts = f && at.get(f.id); return ts ? <button key={l.id} className="tgl-tag tgd-pin" style={side} title={`${ts.length} open ${ts.length === 1 ? 'ticket' : 'tickets'} on ${f.name}`} onClick={() => enterFloor(f.id)}><i style={{ background: TONE[ts[0].priority] }}><CatIcon c={ts[0].category} size={11} /></i>{ts.length}</button> : null }
          if (l.id.startsWith('em:')) return <span key={l.id} className="tgl-tag tgd-flag bad" style={side}>{tFloors[+l.id.slice(3)]?.name} · emergency</span>
          if (l.id === 'as' || l.id === 'stairs') return <span key={l.id} className="tgl-tag tgd-flag ok" style={pos}>{l.id === 'as' ? 'Assembly point' : 'Stairs · way out'}</span>
          if (l.id === 'lift') return <span key={l.id} className="tgl-tag tgd-flag bad" style={pos}>Do not use the lift</span>
          if (l.id === '_guide') return <span key={l.id} className="tgl-tag guide" style={pos}><i />{l.text}</span>
          const ts = pins ? at.get(l.id) : undefined
          return <span key={l.id} className="tgl-tag tgd-office" style={pos}><button onClick={() => goOffice(l.id)}><i style={{ background: l.color }} />{l.text}</button>{ts && <button className="tk" style={{ background: TONE[ts[0].priority] }} title={ts[0].subject} aria-label={`${ts.length} open tickets in office ${l.text}`} onClick={() => setTicketId(ts[0].id)}><CatIcon c={ts[0].category} size={11} />{ts.length > 1 && ts.length}</button>}</span>
        })}

        <div className="t3-hud" style={{ left: 14, top: 14 }}><span className="t3-chip dark">{view === 'tower' ? (hov ? `${hov.name} · ${occ(hov.id).occ}/${occ(hov.id).n} occupied · click to enter` : `${tower.name} · ${tFloors.length} floors`) : view === 'floor' ? `${floor?.name} · click an office for details` : `Office ${sel?.number}${sel && tenantName(sel.tenantId) ? ' · ' + tenantName(sel.tenantId) : ''} — drag to look around · scroll to zoom`}</span></div>
        {view === 'tower' && !touring && !trip && <div className="tgl-hint">Drag: look around · Scroll: height · Ctrl+scroll: zoom · Right-drag: move</div>}
        <div className="tgl-film" aria-hidden={!trip}><i /><i /></div>
        {caption && !trip && <div className="tgl-cap">{caption}</div>}
        {trip && <><div className="tgl-title" key={/^(Lobby|Main)/.test(caption ?? '') ? caption : 't'}><small>{tower.name}</small><b>{caption}</b></div><div className="tgl-skip" {...stop}><button className={fast ? 'on' : ''} aria-pressed={fast} title="Play twice as fast" onClick={() => setFast((v) => !v)}>2×</button><button onClick={() => engine.current?.skip()}>Skip</button></div></>}

        {trip ? null : view === 'tower' ? <div className="tgl-shots" {...stop}>{SHOTS.map(([k, l]) => <button key={k} onClick={() => engine.current?.setShot(k)}>{l}</button>)}<button className={touring ? 'on' : ''} onClick={() => (touring ? engine.current?.stopTour() : engine.current?.startTour())}>{touring ? 'Stop tour' : 'Guided tour'}</button><button className={alarm ? 'on bad' : ''} onClick={() => setAlarm(alarm ? null : tFloors[Math.floor(tFloors.length / 2)]?.id ?? null)}>Emergency</button></div>
          : <div className="t3-ctrl" style={{ right: 14, top: 14 }}>{view === 'office' && <button className="t3-btn" onClick={() => { setOfficeId(null); setView('floor') }}>← Floor plan</button>}<button className="t3-btn" onClick={toTower}>⌂ Whole tower</button></div>}
        {view === 'tower' && !trip && <div className="t3-updn" {...stop}><button title="Camera up" onClick={() => engine.current?.nudge('up')}>▲</button><button title="Camera down" onClick={() => engine.current?.nudge('down')}>▼</button><button title="Zoom in" onClick={() => engine.current?.nudge('in')}>+</button><button title="Zoom out" onClick={() => engine.current?.nudge('out')}>−</button><button title="Reset view" onClick={() => engine.current?.nudge('reset')}>⟲</button></div>}

        {alarm && !trip && <AlarmBar floors={tFloors} value={alarm} onFloor={(id) => { setAlarm(id); if (view !== 'tower') enterFloor(id) }} onEnd={() => setAlarm(null)} onPage={onEmergency} />}
        {card && !trip && <TicketCard t={card} where={tWhere(card)} onClose={() => setTicketId(null)} onOpen={() => onOpenTicket?.(card.id)} onGo={officeId !== card.officeId && offices.some((o) => o.id === card.officeId) ? () => pickTicket(card) : undefined} />}

        {/* environment bar + panel */}
        <div className="tgl-env" {...stop}>
          {panel && <div className="tgl-panel">
            <div className="tgl-seg"><button className={env.live ? 'on' : ''} onClick={goLive}>Live</button><button className={env.live ? '' : 'on'} onClick={() => env.live && sim({})}>Simulation</button></div>
            <p className="tgl-note">{env.live ? `Sun, moon and season follow the real date and time at ${SITE.name}. Weather is typical for the season.` : 'Change anything below. Nothing here affects your building data.'}</p>
            {!env.live && <>
              <label>Date<input type="date" value={`${env.y}-${p2(env.m + 1)}-${p2(env.d)}`} onChange={(e) => { const [y, m, d] = e.target.value.split('-').map(Number); if (y > 1900 && m && d) sim({ y, m: m - 1, d }) }} /></label>
              <label>Season<select value={env.season} onChange={(e) => sim({ season: e.target.value as Season | 'auto' })}><option value="auto">From date</option>{SEASONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Weather<select value={env.weather} onChange={(e) => sim({ weather: e.target.value as Weather | 'auto', cover: null })}><option value="auto">Typical</option>{WEATHERS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Clouds<input type="range" min={0} max={1} step={0.01} value={env.cover ?? info?.cover ?? 0.2} onChange={(e) => sim({ cover: +e.target.value })} /></label>
              <label>Light<input type="range" min={0.4} max={1.6} step={0.01} value={env.light} onChange={(e) => sim({ light: +e.target.value })} /></label>
            </>}
            {info && <dl><div><dt>Sunrise</dt><dd>{hm(info.rise)}</dd></div><div><dt>Sunset</dt><dd>{hm(info.set)}</dd></div><div><dt>Sun height</dt><dd>{info.elevation.toFixed(0)}°</dd></div><div><dt>Season</dt><dd>{SEASONS.find(([k]) => k === info.season)?.[1]}</dd></div></dl>}
            <label>Graphics<span className="tgl-seg s">{(['low', 'medium', 'high'] as const).map((k) => <button key={k} className={quality === k ? 'on' : ''} onClick={() => setQuality(k)}>{k[0].toUpperCase() + k.slice(1)}</button>)}</span></label>
          </div>}
          <div className="tgl-bar">
            <button className={`tgl-live ${env.live ? 'on' : ''}`} onClick={goLive} title={env.live ? 'Following the real time' : 'Reset to live'}><i />{env.live ? 'Live' : 'Reset to live'}</button>
            <span className="tgl-when"><b>{hm(now.hour)}</b>{now.d} {MON[now.m]} · {info?.phase ?? ''}</span>
            <input className="tgl-time" aria-label="Time of day" type="range" min={0} max={23.98} step={1 / 60} value={now.hour} style={{ '--r': `${((info?.rise ?? 6) / 24) * 100}%`, '--s': `${((info?.set ?? 18) / 24) * 100}%` } as React.CSSProperties} onChange={(e) => sim({ hour: +e.target.value })} />
            <button className={panel ? 'on' : ''} onClick={() => setPanel((v) => !v)}>Environment</button>
          </div>
        </div>
        <button className="t3-fs" title={fs ? 'Exit full screen (Esc)' : 'Full screen'} {...stop} onClick={toggleFs}>{fs ? 'Exit full screen' : 'Full screen'}</button>
      </div>

      {/* side panel */}
      <aside className="t3-panel tgd-side">
        <OfficeSearch current={tower.id} towers={towers} floors={floors} offices={offices} tenantName={tenantName} onPick={(o) => { setTicketId(null); flyTo(o) }} />
        <div className="t3-tabs">{towers.map((t) => <button key={t.id} className={`t3-tab ${t.id === tower.id ? 'on' : ''}`} onClick={() => { setTowerId(t.id); toTower() }}>{t.name}</button>)}</div>
        <div className="t3-card"><div className="t3-crumb"><button onClick={toTower}>{tower.name}</button>{floor && <> › <button onClick={() => { setOfficeId(null); setView('floor') }}>{floor.name}</button></>}{sel && <> › <b>Office {sel.number}</b></>}</div></div>
        {view === 'tower' && <div className="t3-card"><div className="t3-h">Floors — click to enter</div><div className="t3-list">{[...tFloors].reverse().map((f) => { const c = occ(f.id), i = tFloors.indexOf(f); return <button key={f.id} className="t3-row" disabled={trip} onClick={() => toFloor(f.id)} onMouseEnter={() => { setHover(i); engine.current?.highlight(i) }} onMouseLeave={() => { setHover(null); engine.current?.highlight(null) }}><span className="n">{f.name}</span><span className="s">{c.occ}/{c.n}</span><span className="t3-bar"><i style={{ width: `${c.n ? (c.occ / c.n) * 100 : 0}%` }} /></span></button> })}</div></div>}
        {view === 'floor' && floor && (() => { const occN = list.filter((o) => o.tenantId).length, area = list.reduce((a, o) => a + o.area, 0), vis = list.reduce((a, o) => a + (live.get(o.id)?.inside ?? 0), 0), pend = list.reduce((a, o) => a + (live.get(o.id)?.pending ?? 0), 0)
          return <div className="t3-card"><div className="t3-h">{floor.name} · overview</div><div className="t3-kv"><div><small>Offices</small><span>{list.length}</span></div><div><small>Occupied</small><span>{occN} · {list.length - occN} vacant</span></div><div><small>Total area</small><span>{area.toLocaleString('en-IN')} sqft</span></div><div><small>Visitors inside</small><span>{vis}</span></div><div><small>Waiting</small><span>{pend}</span></div></div></div> })()}
        {view !== 'tower' && <div className="t3-card"><div className="t3-h">{floor?.name} · offices</div><div className="t3-list">{list.map((o) => <button key={o.id} className={`t3-row ${o.id === officeId ? 'on' : ''}`} onClick={() => goOffice(o.id)}><span className="n">{o.number}</span><span>{tenantName(o.tenantId) ?? '—'}</span><span className="s">{live.get(o.id)?.inside ? 'visitor inside' : live.get(o.id)?.pending ? 'visitor waiting' : o.status}</span></button>)}</div></div>}
        {sel && <div className="t3-card"><div className="t3-h">Office {sel.number}</div><div className="t3-kv"><div><small>Company</small><span>{tenantName(sel.tenantId) ?? 'Vacant'}</span></div><div><small>Status</small><span>{sel.status}</span></div><div><small>Area</small><span>{sel.area.toLocaleString('en-IN')} sqft</span></div><div><small>Type</small><span>{sel.type}</span></div><div><small>Visitors</small><span>{live.get(sel.id)?.inside ?? 0} in · {live.get(sel.id)?.pending ?? 0} waiting</span></div></div>{onOpenOffice && <div className="t3-act"><button className="p" onClick={() => onOpenOffice?.(sel.id)}>Open office →</button></div>}</div>}
        {here.length > 0 && <div className="t3-card"><div className="tgd-h"><span className="t3-h">Open tickets · {here.length}</span>{view !== 'office' && <label><input type="checkbox" checked={pins} onChange={(e) => setPins(e.target.checked)} />Show on building</label>}</div><TicketRows list={here} active={ticketId} where={tWhere} onPick={pickTicket} /></div>}
        {guests.length > 0 && <div className="t3-card"><div className="t3-h">Visitors · {guests.length}</div><VisitorRows list={guests} where={tWhere} busy={trip} onRoute={startRoute} /></div>}
        <div className="t3-card"><div className="t3-legend">{[['#22c55e', 'Occupied'], ['#94a3b8', 'Vacant'], ['#f59e0b', 'Visitor waiting'], ['#3b82f6', 'Visitor inside'], ['#ef4444', 'Maintenance'], ['#a855f7', 'Reserved']].map(([c, l]) => <span key={l}><i style={{ background: c }} />{l}</span>)}</div></div>
      </aside>
    </div>
  )
}
