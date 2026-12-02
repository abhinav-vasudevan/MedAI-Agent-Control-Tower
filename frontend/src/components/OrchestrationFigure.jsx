// Fig. 1 — the real LangGraph topology, live. Every edge corresponds to a
// real graph.add_edge(...) or handoff(...) call site in
// backend/agents/pipeline.py; an edge lights while a real handoff on it is
// recent, and every node carries its agent's real status.
import { memo, useMemo, useState } from 'react'
import { PLATE_BY_ID, PLATES } from '../lib/agents'
import { useRecentHandoffs } from '../lib/live'
import { statusOf } from '../lib/status'
import { useNow } from '../lib/hooks'
import { useStore } from '../store/useStore'

const VW = 1560
const VH = 500
const NW = 104
const NH = 56

const NODES = {
  ems_dispatch: { x: 70, y: 230 },
  intake: { x: 205, y: 230 },
  triage: { x: 340, y: 230 },
  imaging: { x: 480, y: 95 },
  labs: { x: 480, y: 365 },
  diagnosis: { x: 620, y: 230 },
  router: { x: 760, y: 230 },
  clinical_review: { x: 900, y: 230 },
  pharmacy: { x: 1040, y: 230 },
  bed_allocation: { x: 1180, y: 230 },
  billing: { x: 1180, y: 70 },
  discharge_planning: { x: 1320, y: 230 },
  post_discharge: { x: 1460, y: 230 },
  vitals_monitor: { x: 620, y: 440 },
  verifier: { x: 830, y: 440 },
  supervisor: { x: 1040, y: 440 },
}

const EDGES = [
  { from: 'ems_dispatch', to: 'intake', why: 'arrived', kind: 'seq' },
  { from: 'intake', to: 'triage', why: 'registered', kind: 'seq' },
  { from: 'triage', to: 'imaging', why: 'STAT imaging', kind: 'seq' },
  { from: 'triage', to: 'labs', why: 'STAT labs', kind: 'seq' },
  { from: 'imaging', to: 'diagnosis', why: 'read', kind: 'seq' },
  { from: 'labs', to: 'diagnosis', why: 'read', kind: 'seq' },
  { from: 'diagnosis', to: 'router', why: 'differential', kind: 'seq' },
  { from: 'router', to: 'clinical_review', why: 'for sign-off', kind: 'seq' },
  { from: 'diagnosis', to: 'pharmacy', why: 'treatment lookup', kind: 'cond', curve: -150 },
  { from: 'clinical_review', to: 'pharmacy', why: 'approved', kind: 'seq' },
  { from: 'pharmacy', to: 'bed_allocation', why: 'cleared', kind: 'seq' },
  { from: 'bed_allocation', to: 'discharge_planning', why: 'bed assigned', kind: 'seq' },
  { from: 'bed_allocation', to: 'billing', why: 'concurrent', kind: 'conc' },
  { from: 'discharge_planning', to: 'post_discharge', why: 'discharged', kind: 'seq' },
  { from: 'vitals_monitor', to: 'clinical_review', why: 'EWS breach', kind: 'cond' },
  { from: 'triage', to: 'verifier', why: 'cross-check', kind: 'cond', curve: 60 },
  { from: 'diagnosis', to: 'verifier', why: 'cross-check', kind: 'cond' },
  { from: 'pharmacy', to: 'verifier', why: 'cross-check', kind: 'cond', curve: -40 },
]

const EDGE_FANOUT = { 'triage->diagnosis': ['triage->imaging', 'triage->labs'] }
const KIND = {
  seq: { stroke: 'rgb(21 26 36 / 0.32)', dash: null },
  cond: { stroke: 'rgb(133 90 6 / 0.55)', dash: '4 4' },
  conc: { stroke: 'rgb(21 26 36 / 0.4)', dash: '1 5' },
}
const ACTIVE_S = 9

function path(a, b, curve) {
  if (!curve) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`
  const mx = (a.x + b.x) / 2
  return `M ${a.x} ${a.y} Q ${mx} ${(a.y + b.y) / 2 + curve} ${b.x} ${b.y}`
}

function Node({ id, pos, live, onEnter, onLeave, hovered }) {
  const plate = PLATE_BY_ID[id]
  const status = live?.status || 'idle'
  const s = statusOf(status)
  const active = status === 'running' || status === 'healing'
  const edge = status === 'failed' ? 'var(--color-artery)' : active ? s.color : plate.human ? 'var(--color-artery)' : 'var(--color-ink)'
  const fill = status === 'running' ? '#e6ebfa' : status === 'healing' ? '#f8edd3' : status === 'failed' ? '#f8e0dd' : '#fbfbf8'
  return (
    <g
      transform={`translate(${pos.x - NW / 2} ${pos.y - NH / 2})`}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
      onFocus={onEnter}
      onBlur={onLeave}
      tabIndex={0}
      role="img"
      aria-label={`${plate.name}: ${s.label}`}
      className="outline-none cursor-default"
    >
      {/* offset sheet behind = the plate beneath */}
      <rect x="4" y="4" width={NW} height={NH} rx="3" fill="#e9ebe5" stroke="rgb(21 26 36 / 0.18)" />
      <rect
        width={NW} height={NH} rx="3" fill={fill} stroke={edge}
        strokeWidth={hovered || active ? 1.6 : 1}
        style={{ transition: 'fill 300ms, stroke 300ms', transform: active ? 'translateY(-3px)' : 'none', transitionProperty: 'fill, stroke, transform' }}
      />
      <text x="9" y="17" fontFamily="var(--font-mono)" fontSize="10" fill={plate.human ? 'var(--color-artery)' : 'var(--color-ink-3)'}>
        {plate.numeral}
      </text>
      <rect x={NW - 15} y="9" width="7" height="7" rx="1.5" fill={status === 'idle' ? 'none' : s.hex} stroke={s.hex} strokeWidth="1.3" className={active ? 'blink' : undefined} />
      <text x="9" y="38" fontFamily="var(--font-sans)" fontSize="12.5" fontWeight="600" fill="var(--color-ink)">
        {plate.short.length > 13 ? plate.short.split(' ')[0] : plate.short}
      </text>
      {plate.short.length > 13 && (
        <text x="9" y="50" fontFamily="var(--font-sans)" fontSize="11" fill="var(--color-ink-2)">{plate.short.split(' ').slice(1).join(' ')}</text>
      )}
    </g>
  )
}

export const OrchestrationFigure = memo(function OrchestrationFigure({ compact = false }) {
  const roster = useStore((s) => s.agentsRoster)
  const agentsLive = useStore((s) => s.agentsLive)
  const recent = useRecentHandoffs()
  const now = useNow()
  const [hover, setHover] = useState(null)

  const byId = useMemo(() => Object.fromEntries(roster.map((a) => [a.id, a])), [roster])

  const live = useMemo(() => {
    const map = {}
    for (const m of recent) {
      if (!m.fromId || !m.toId || now - m.ts > ACTIVE_S) continue
      for (const k of EDGE_FANOUT[`${m.fromId}->${m.toId}`] || [`${m.fromId}->${m.toId}`]) {
        if (!map[k] || map[k].ts < m.ts) map[k] = m
      }
    }
    // real graph transitions that narrate no message still light from the
    // target agent's real agent_start
    for (const e of EDGES) {
      const k = `${e.from}->${e.to}`
      if (e.kind !== 'seq' || map[k]) continue
      const st = agentsLive[PLATE_BY_ID[e.to]?.name]
      if (st?.status === 'running' && now - (st.updated_at || 0) < ACTIVE_S) map[k] = { ts: st.updated_at }
    }
    return map
  }, [recent, now, agentsLive])

  const dynamic = useMemo(
    () => Object.entries(live)
      .filter(([k]) => !EDGES.some((e) => `${e.from}->${e.to}` === k))
      .map(([, m]) => m)
      .filter((m) => NODES[m.fromId] && NODES[m.toId]),
    [live],
  )

  const hp = hover && PLATE_BY_ID[hover]
  const hl = hp && agentsLive[hp.name]
  const hpos = hover && NODES[hover]

  return (
    <div className="relative">
      <div className="overflow-x-auto" data-lenis-prevent>
        <div className="relative min-w-[880px]">
          <svg viewBox={`0 0 ${VW} ${VH}`} className="w-full h-auto block" role="group" aria-label="Live agent orchestration graph">
            <defs>
              <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 L8 4 L0 8" fill="none" stroke="rgb(21 26 36 / 0.45)" strokeWidth="1.2" />
              </marker>
            </defs>
            {EDGES.map((e) => {
              const a = NODES[e.from]
              const b = NODES[e.to]
              const d = path(a, b, e.curve)
              const k = KIND[e.kind]
              const on = live[`${e.from}->${e.to}`]
              return (
                <g key={`${e.from}-${e.to}`}>
                  <path d={d} fill="none" stroke={k.stroke} strokeWidth="1.2" strokeDasharray={k.dash || undefined} />
                  {on && <path d={d} fill="none" stroke="var(--color-vein)" strokeWidth="2.4" className="edge-live" />}
                  {!compact && (e.kind !== "seq" || Math.hypot(b.x - a.x, b.y - a.y) > 150) && (
                    <text
                      x={(a.x + b.x) / 2}
                      y={(a.y + b.y) / 2 + (e.curve ? e.curve / 2 : 0) - 8}
                      textAnchor="middle"
                      fontFamily="var(--font-sans)"
                      fontSize="11"
                      fill={on ? 'var(--color-vein)' : 'var(--color-ink-3)'}
                      fontWeight={on ? 600 : 400}
                      paintOrder="stroke"
                      stroke="var(--color-sheet)"
                      strokeWidth="5"
                    >
                      {e.why}
                    </text>
                  )}
                </g>
              )
            })}
            {dynamic.map((m, i) => (
              <path key={`dyn-${i}`} d={path(NODES[m.fromId], NODES[m.toId])} fill="none" stroke="var(--color-ochre)" strokeWidth="2.2" className="edge-live" />
            ))}
            {roster.length > 0 && PLATES.map((p) => NODES[p.id] && byId[p.id] && (
              <Node
                key={p.id}
                id={p.id}
                pos={NODES[p.id]}
                live={agentsLive[p.name]}
                hovered={hover === p.id}
                onEnter={() => setHover(p.id)}
                onLeave={() => setHover((h) => (h === p.id ? null : h))}
              />
            ))}
          </svg>

          {hp && hpos && (
            <div
              className="pointer-events-none absolute z-10 w-[240px] plate p-3.5 -translate-x-1/2"
              style={{
                left: `${(hpos.x / VW) * 100}%`,
                top: hpos.y > VH * 0.55 ? undefined : `calc(${((hpos.y + NH / 2) / VH) * 100}% + 10px)`,
                bottom: hpos.y > VH * 0.55 ? `calc(${((VH - hpos.y + NH / 2) / VH) * 100}% + 10px)` : undefined,
                boxShadow: 'var(--shadow-lift)',
              }}
            >
              <div className="flex items-baseline gap-2">
                <span className="num text-[11px] text-ink-3">{hp.numeral}</span>
                <span className="text-[13px] font-semibold">{hp.name}</span>
              </div>
              <p className="mt-1.5 text-[12px] leading-relaxed text-ink-2">{hp.role}</p>
              <p className="mt-2 text-[11.5px] font-medium" style={{ color: statusOf(hl?.status).color }}>
                {statusOf(hl?.status).label}{hl?.reason ? `: ${hl.reason}` : ''}
              </p>
            </div>
          )}
        </div>
      </div>
      <Legend />
    </div>
  )
})

function Legend() {
  const item = (style, label, dash) => (
    <span className="inline-flex items-center gap-1.5">
      <svg width="22" height="6" aria-hidden="true"><line x1="0" y1="3" x2="22" y2="3" style={style} strokeDasharray={dash} strokeWidth="1.6" /></svg>
      {label}
    </span>
  )
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 px-5 pb-4 pt-1 text-[11.5px] text-ink-3">
      {item({ stroke: 'rgb(21 26 36 / 0.45)' }, 'Sequential')}
      {item({ stroke: 'rgb(133 90 6 / 0.7)' }, 'Conditional', '4 4')}
      {item({ stroke: 'rgb(21 26 36 / 0.5)' }, 'Concurrent', '1 4')}
      {item({ stroke: 'var(--color-vein)' }, 'Handoff in flight')}
      {item({ stroke: 'var(--color-ochre)' }, 'Supervisor oversight')}
      <span className="inline-flex items-center gap-1.5"><span className="num text-artery">VIII</span> Human gate</span>
    </div>
  )
}
