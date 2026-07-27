import { useEffect, useMemo, useState } from 'react'
import { Waypoints, Cpu, Pause, Play } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { AGENT_ICON } from '../common/icons'
import { statusHex } from '../../lib/status'
import { useStore, useActiveCases } from '../../store/useStore'

// Fixed canvas coordinates for every real agent — mirrors the actual
// LangGraph topology in backend/agents/pipeline.py (build_graph + the real
// handoff() call sites), not an idealized/decorative diagram. Imaging and
// Lab sit above/below Triage because both are real sub-steps that run
// inside diagnostics_node and both feed Diagnosis Support independently.
// Billing sits above Bed & Resource because billing_auth_task genuinely
// runs as a concurrent asyncio task, not a sequential graph edge.
const CANVAS_W = 1550
const CANVAS_H = 480

const NODES = {
  ems_dispatch: { x: 60, y: 220 },
  intake: { x: 195, y: 220 },
  triage: { x: 325, y: 220 },
  imaging: { x: 470, y: 90 },
  labs: { x: 470, y: 350 },
  diagnosis: { x: 610, y: 220 },
  router: { x: 755, y: 220 },
  clinical_review: { x: 895, y: 220 },
  pharmacy: { x: 1035, y: 220 },
  bed_allocation: { x: 1170, y: 220 },
  billing: { x: 1170, y: 60 },
  discharge_planning: { x: 1305, y: 220 },
  post_discharge: { x: 1440, y: 220 },
  vitals_monitor: { x: 610, y: 415 },
  verifier: { x: 825, y: 415 },
  supervisor: { x: 1040, y: 415 },
}

// Static role blurb shown on hover — quick context without needing to
// click through to Agent MRI just to remember what an icon does.
const ROLE_BLURB = {
  ems_dispatch: 'Pre-alerts the ED from the paramedic report before the patient arrives.',
  intake: 'Registers the patient and pulls real prior-visit history (long-term memory).',
  triage: 'Assigns a real ESI 1–5 level from complaint, vitals and any injury photo.',
  imaging: 'Reads an uploaded X-ray/CT/MRI with the real local vision model.',
  labs: 'Flags critical/abnormal values from a pasted or uploaded lab report.',
  diagnosis: 'Produces a differential diagnosis, weighing live vitals and shared memory.',
  router: 'Confirms which specialist department the case is routed to.',
  clinical_review: 'Human-in-the-loop gate — a clinician signs off before anything proceeds.',
  pharmacy: 'Checks drug interactions/allergies; AI-recommended scripts need sign-off too.',
  bed_allocation: 'Assigns a real ward bed against live occupancy.',
  billing: 'Runs concurrently — ICD-10 lookup and pre-authorization, never blocks care.',
  vitals_monitor: 'Continuously live-monitors real vitals in the background, all visit long.',
  verifier: 'Independently cross-checks Triage/Diagnosis/Pharmacy conclusions against their evidence.',
  discharge_planning: 'Drafts the discharge note; gated by a clinician HITL approval.',
  post_discharge: 'Drafts the follow-up care plan and red-flag symptoms to watch for.',
  supervisor: 'Oversees every agent — retries failures, escalates, briefs the clinician.',
}

// The real, static topology — every edge here corresponds to an actual
// graph.add_edge(...) or an actual `await handoff(...)` call site.
const EDGES = [
  { from: 'ems_dispatch', to: 'intake', why: 'patient arrived', kind: 'sequential' },
  { from: 'intake', to: 'triage', why: 'registered', kind: 'sequential' },
  { from: 'triage', to: 'imaging', why: 'STAT imaging', kind: 'sequential' },
  { from: 'triage', to: 'labs', why: 'STAT labs', kind: 'sequential' },
  { from: 'imaging', to: 'diagnosis', why: 'imaging read', kind: 'sequential' },
  { from: 'labs', to: 'diagnosis', why: 'labs read', kind: 'sequential' },
  { from: 'diagnosis', to: 'router', why: 'differential ready', kind: 'sequential' },
  { from: 'router', to: 'clinical_review', why: 'routed for sign-off', kind: 'sequential' },
  { from: 'diagnosis', to: 'pharmacy', why: 'AI treatment lookup', kind: 'conditional', curve: 130, labelDy: -12 },
  { from: 'clinical_review', to: 'pharmacy', why: 'diagnosis approved', kind: 'sequential' },
  { from: 'pharmacy', to: 'bed_allocation', why: 'prescription cleared', kind: 'sequential' },
  { from: 'bed_allocation', to: 'discharge_planning', why: 'bed assigned', kind: 'sequential' },
  { from: 'bed_allocation', to: 'billing', why: 'concurrent — no dependency', kind: 'concurrent' },
  { from: 'discharge_planning', to: 'post_discharge', why: 'discharged', kind: 'sequential' },
  { from: 'vitals_monitor', to: 'clinical_review', why: 'critical EWS breach', kind: 'conditional', labelDy: 16 },
  { from: 'triage', to: 'verifier', why: 'cross-check', kind: 'conditional', curve: 55, labelDy: 8 },
  { from: 'diagnosis', to: 'verifier', why: 'cross-check', kind: 'conditional' },
  { from: 'pharmacy', to: 'verifier', why: 'cross-check', kind: 'conditional', curve: -55, labelDy: -8 },
]

const KIND_STYLE = {
  sequential: { stroke: 'rgba(24,26,30,0.22)', dash: null },
  conditional: { stroke: 'rgba(166,116,14,0.45)', dash: '3 4' },
  concurrent: { stroke: 'rgba(107,79,160,0.4)', dash: '1.5 5' },
}

const ACTIVE_WINDOW_S = 9 // how long a real handoff stays highlighted as "live"

// A few real handoff() call sites in pipeline.py narrate the target with a
// human-readable label instead of the exact registered agent name (e.g.
// "Specialist Router" instead of "Specialist Router Agent", or "Clinical
// Review (HITL)" instead of "Clinical Review Agent") — these still refer to
// the same real agent, so alias them for id-resolution rather than losing
// the live highlight over a display-string mismatch.
const NAME_ALIASES = {
  'Diagnostics (Imaging + Labs)': 'diagnosis',
  'Specialist Router': 'router',
  'Clinical Review (HITL)': 'clinical_review',
}

// Triage's real handoff narrates a single target ("Diagnostics (Imaging +
// Labs)") that isn't one static edge in this diagram — it's drawn as two
// (Triage->Imaging, Triage->Labs), since both are real independent agents.
// Fan the one real message out to both real edges instead of drawing a
// third line straight through the diamond they form.
const EDGE_FANOUT = {
  'triage->diagnosis': ['triage->imaging', 'triage->labs'],
}

function pct(v, total) {
  return (v / total) * 100
}

// Quadratic bezier path for edges that would otherwise sit exactly on top
// of the main backbone (e.g. Diagnosis -> Pharmacy skips over Router and
// Clinical Review, which share the same y as Diagnosis) — bows the line
// below the intermediate nodes instead of drawing straight through them.
function edgePath(a, b, curve) {
  if (!curve) return null
  const mx = (a.x + b.x) / 2
  const cy = (a.y + b.y) / 2 + curve
  return `M ${a.x} ${a.y} Q ${mx} ${cy} ${b.x} ${b.y}`
}

function edgeLabelPos(a, b, curve) {
  const mx = (a.x + b.x) / 2
  const my = curve ? (a.y + b.y) / 2 + curve / 2 : (a.y + b.y) / 2
  return { mx, my }
}

export function AgentOrchestrationFlow() {
  const roster = useStore((s) => s.agentsRoster)
  const agentsLive = useStore((s) => s.agentsLive)
  const messages = useStore((s) => s.messages)
  const activeCases = useActiveCases()
  const pauseCase = useStore((s) => s.pauseCase)
  const resumeCase = useStore((s) => s.resumeCase)
  const [now, setNow] = useState(() => Date.now() / 1000)
  const [hoveredId, setHoveredId] = useState(null)

  const pausedCount = activeCases.filter((c) => c.paused).length
  const allPaused = activeCases.length > 0 && pausedCount === activeCases.length

  const toggleGateway = () => {
    for (const c of activeCases) {
      if (allPaused) resumeCase(c.case_id)
      else if (!c.paused) pauseCase(c.case_id)
    }
  }

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000)
    return () => clearInterval(t)
  }, [])

  const byId = useMemo(() => Object.fromEntries(roster.map((a) => [a.id, a])), [roster])
  const nameToId = useMemo(() => Object.fromEntries(roster.map((a) => [a.name, a.id])), [roster])

  // Real recent handoffs, newest first, with the id-mapping resolved and a
  // computed "step duration" — the gap since the previous real handoff in
  // the same case, i.e. genuinely how long that pipeline stage took.
  const recent = useMemo(() => {
    const byCaseLast = {}
    const out = []
    for (const m of messages) {
      const fromId = nameToId[m.from_agent] || NAME_ALIASES[m.from_agent]
      const toId = nameToId[m.to_agent] || NAME_ALIASES[m.to_agent]
      const stepMs = byCaseLast[m.case_id] ? Math.round((m.ts - byCaseLast[m.case_id]) * 1000) : null
      byCaseLast[m.case_id] = m.ts
      out.push({ ...m, fromId, toId, stepMs })
    }
    return out.reverse()
  }, [messages, nameToId])

  // Most recent real event per static edge (or a dynamic Supervisor edge)
  // within the active window — this is what actually lights up the line.
  // Two real signals feed this, not just explicit handoffs: several real
  // graph transitions (clinical_review->pharmacy, pharmacy->bed_allocation,
  // bed_allocation->discharge_planning, discharge_planning->post_discharge)
  // are genuine LangGraph edges that never narrate an explicit `message`
  // event — so a sequential edge also lights up from its target agent's
  // real agent_start timestamp, the same real event that turns that node's
  // status ring blue.
  const activeByEdge = useMemo(() => {
    const map = {}
    for (const m of recent) {
      if (!m.fromId || !m.toId) continue
      if (now - m.ts > ACTIVE_WINDOW_S) continue
      const key = `${m.fromId}->${m.toId}`
      const keys = EDGE_FANOUT[key] || [key]
      for (const k of keys) {
        if (!map[k] || map[k].ts < m.ts) map[k] = m
      }
    }
    for (const e of EDGES) {
      if (e.kind !== 'sequential') continue
      const key = `${e.from}->${e.to}`
      if (map[key]) continue
      const toAgent = byId[e.to]
      const live = toAgent && agentsLive[toAgent.name]
      if (live?.status === 'running' && now - (live.updated_at || 0) < ACTIVE_WINDOW_S) {
        map[key] = { ts: live.updated_at, content: null }
      }
    }
    return map
  }, [recent, now, byId, agentsLive])

  const dynamicEdges = useMemo(() => {
    // Supervisor's target varies per call — draw it live only when active,
    // using whatever coordinates its real target node has.
    const out = []
    for (const [key, m] of Object.entries(activeByEdge)) {
      const isStatic = EDGES.some((e) => `${e.from}->${e.to}` === key)
      if (!isStatic && NODES[m.fromId] && NODES[m.toId]) {
        out.push({ from: m.fromId, to: m.toId, why: 'oversight', kind: 'dynamic' })
      }
    }
    return out
  }, [activeByEdge])

  return (
    <GlassPanel className="p-0 overflow-hidden">
      <PanelHeader
        icon={Waypoints}
        title="Agent Orchestration & Handshake Flow"
        subtitle="The real LangGraph topology, live — agents never call each other directly, every handoff passes through the event bus"
        right={
          <div className="flex items-center gap-3">
            <LegendRow />
            {activeCases.length > 0 && (
              <button
                onClick={toggleGateway}
                title={allPaused
                  ? 'Resume — releases the real asyncio gate every active case is waiting on'
                  : 'Pause gateway — real-time, blocks every active case at its next agent step'}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[10.5px] font-semibold border transition-colors"
                style={allPaused
                  ? { background: 'var(--teal-pastel)', color: 'var(--teal-glow)', borderColor: 'rgba(18,138,115,0.3)' }
                  : pausedCount > 0
                    ? { background: 'var(--amber-pastel)', color: 'var(--amber-glow)', borderColor: 'rgba(166,116,14,0.3)' }
                    : { background: 'transparent', color: 'var(--ink-faint)', borderColor: 'var(--line)' }}
              >
                {allPaused ? <Play size={11} /> : <Pause size={11} />}
                {allPaused ? 'Resume gateway' : pausedCount > 0 ? `Pause gateway (${pausedCount}/${activeCases.length} paused)` : 'Pause gateway'}
              </button>
            )}
          </div>
        }
      />

      {pausedCount > 0 && (
        <div className="px-4 py-2 text-[11px] font-medium flex items-center gap-1.5"
             style={{ background: 'var(--amber-pastel)', color: 'var(--amber-glow)' }}>
          <Pause size={11} /> {pausedCount} case{pausedCount === 1 ? '' : 's'} paused — held at a real asyncio gate before their next agent step.
        </div>
      )}

      <div className="w-full">
        <div className="relative w-full" style={{ aspectRatio: `${CANVAS_W} / ${CANVAS_H}` }}>
          <svg
            viewBox={`0 0 ${CANVAS_W} ${CANVAS_H}`}
            className="absolute inset-0 w-full h-full"
          >
            {EDGES.map((e, i) => {
              const a = NODES[e.from]
              const b = NODES[e.to]
              const style = KIND_STYLE[e.kind]
              const key = `${e.from}->${e.to}`
              const active = activeByEdge[key]
              const d = edgePath(a, b, e.curve)
              const Tag = d ? 'path' : 'line'
              return (
                <g key={i}>
                  <Tag {...(d ? { d } : { x1: a.x, y1: a.y, x2: b.x, y2: b.y })}
                       fill="none" stroke={style.stroke} strokeWidth={1.5}
                       strokeDasharray={style.dash || undefined} />
                  {active && (
                    <Tag {...(d ? { d } : { x1: a.x, y1: a.y, x2: b.x, y2: b.y })}
                         fill="none" stroke="var(--teal-glow)" strokeWidth={2.5}
                         className="animate-marching" opacity={0.85} />
                  )}
                </g>
              )
            })}
            {dynamicEdges.map((e, i) => {
              const a = NODES[e.from]
              const b = NODES[e.to]
              return (
                <line key={`dyn-${i}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y}
                      stroke="var(--violet-glow)" strokeWidth={2.5} className="animate-marching" opacity={0.85} />
              )
            })}
          </svg>

          {/* static "why" labels at each edge midpoint — small, always visible */}
          {EDGES.map((e, i) => {
            const a = NODES[e.from]
            const b = NODES[e.to]
            const { mx, my: myBase } = edgeLabelPos(a, b, e.curve)
            const my = myBase + (e.labelDy || 0)
            const key = `${e.from}->${e.to}`
            const active = activeByEdge[key]
            return (
              <div
                key={`lbl-${i}`}
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none whitespace-nowrap"
                style={{ left: pct(mx, CANVAS_W) + '%', top: pct(my, CANVAS_H) + '%' }}
              >
                <span
                  className="text-[9.5px] px-1 rounded font-medium"
                  style={{
                    color: active ? 'var(--teal-glow)' : 'var(--ink-faint)',
                    background: active ? 'var(--teal-pastel)' : 'transparent',
                  }}
                >
                  {e.why}
                </span>
              </div>
            )
          })}

          {Object.values(byId).length === 0 ? null : Object.entries(NODES).map(([id, pos]) => {
            const agent = byId[id]
            if (!agent) return null
            const Icon = AGENT_ICON[agent.icon] || Cpu
            const live = agentsLive[agent.name]
            const status = live?.status || 'idle'
            const hex = statusHex(status)
            const isActiveNode = status === 'running' || status === 'healing'
            const isHovered = hoveredId === id
            const tooltipAbove = pos.y > CANVAS_H * 0.55
            return (
              <div
                key={id}
                className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-1.5 w-[118px] z-0 hover:z-20"
                style={{ left: pct(pos.x, CANVAS_W) + '%', top: pct(pos.y, CANVAS_H) + '%' }}
                onMouseEnter={() => setHoveredId(id)}
                onMouseLeave={() => setHoveredId((h) => (h === id ? null : h))}
              >
                <div className="relative">
                  {isActiveNode && (
                    <span className="absolute inset-0 rounded-full animate-pulse-ring" style={{ '--ring-color': `${hex}55` }} />
                  )}
                  <div
                    className="relative w-12 h-12 rounded-full flex items-center justify-center border bg-white cursor-default transition-transform"
                    style={{ borderColor: `${hex}66`, transform: isHovered ? 'scale(1.12)' : 'scale(1)' }}
                  >
                    <Icon size={19} style={{ color: hex }} />
                  </div>
                </div>
                <div className="text-[11px] leading-tight text-center text-[var(--ink-soft)] font-medium line-clamp-2">
                  {agent.name.replace(' Agent', '')}
                </div>

                {isHovered && (
                  <div
                    className="absolute left-1/2 -translate-x-1/2 w-[200px] rounded-xl p-3 shadow-xl pointer-events-none"
                    style={{
                      [tooltipAbove ? 'bottom' : 'top']: tooltipAbove ? 'calc(100% + 10px)' : 'calc(100% + 46px)',
                      background: '#fff', border: '1px solid rgba(24,26,30,0.1)',
                    }}
                  >
                    <div className="text-[11.5px] font-semibold text-[var(--ink)] mb-0.5">{agent.name}</div>
                    <div className="text-[9.5px] text-[var(--ink-faint)] uppercase tracking-wide mb-1.5">{agent.department} · {agent.phase.replace('_', ' ')}</div>
                    <div className="text-[10.5px] text-[var(--ink-soft)] leading-relaxed mb-1.5">{ROLE_BLURB[id]}</div>
                    <div className="text-[9.5px] font-medium capitalize" style={{ color: hex }}>
                      {status}{live?.reason ? ` — ${live.reason}` : ''}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="border-t border-black/[0.06] p-3">
        <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-2">
          Recent handoffs — what actually passed, and how long that step took
        </div>
        <div className="flex flex-col gap-1.5 max-h-[180px] overflow-y-auto">
          {recent.length === 0 && (
            <div className="text-[12px] text-[var(--ink-faint)] px-2 py-3 text-center">No handoffs yet — admit a patient to see agents exchange context.</div>
          )}
          {recent.slice(0, 10).map((m, i) => {
            const age = Math.max(0, Math.round(now - m.ts))
            return (
              <div key={m.id || i} className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-black/[0.02] border border-black/[0.05]">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--ink)] flex-none w-[210px] truncate">
                  <span className="truncate">{m.from_agent?.replace(' Agent', '')}</span>
                  <span className="text-[var(--ink-faint)]">→</span>
                  <span className="truncate">{m.to_agent?.replace(' Agent', '')}</span>
                </div>
                <div className="text-[11px] text-[var(--ink-soft)] leading-relaxed flex-1 min-w-0 truncate">{m.content}</div>
                <div className="flex-none flex items-center gap-2 text-[9.5px] text-[var(--ink-faint)] tabular">
                  {m.stepMs != null && <span>{(m.stepMs / 1000).toFixed(1)}s step</span>}
                  <span>{age < 60 ? `${age}s ago` : new Date(m.ts * 1000).toLocaleTimeString()}</span>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </GlassPanel>
  )
}

function LegendRow() {
  return (
    <div className="hidden lg:flex items-center gap-3 text-[9.5px] text-[var(--ink-faint)]">
      <LegendItem style={{ background: 'rgba(24,26,30,0.35)' }} label="Sequential" />
      <LegendItem style={{ background: 'rgba(166,116,14,0.6)' }} label="Conditional" />
      <LegendItem style={{ background: 'rgba(107,79,160,0.55)' }} label="Concurrent" />
      <LegendItem style={{ background: 'var(--teal-glow)' }} label="Live now" />
    </div>
  )
}

function LegendItem({ style, label }) {
  return (
    <span className="flex items-center gap-1">
      <span className="w-3 h-[2px] rounded-full" style={style} />
      {label}
    </span>
  )
}
