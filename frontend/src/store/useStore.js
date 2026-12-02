import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { api, wsUrl } from '../lib/api'

const EVENTS_CAP = 3000
const ALERTS_CAP = 120
const MESSAGES_CAP = 60
const TIMELINE_CAP_PER_CASE = 200

// Map raw event type -> agent constellation status
const STATUS_FOR_EVENT = {
  agent_start: 'running',
  agent_fail: 'failed',
  self_heal_start: 'healing',
  self_heal_resolved: 'healed',
  agent_end: 'healthy',
}

let socket = null
let reconnectTimer = null
let lastEventId = 0 // events are applied once, in id order

// Pure event reducer: (state, event) -> partial next state. Shared by the
// live socket and the one-shot history load at startup.
function reduceEvent(s, ev, bulk = false) {
  const next = {}

  // rolling event log (audit ledger + replay source of truth); a bulk load
  // appends the whole batch once instead of copying the log per event
  if (!bulk) {
    const events = s.events.length >= EVENTS_CAP ? s.events.slice(1) : s.events.slice()
    events.push(ev)
    next.events = events
  }

  if (ev.type === 'agent_end' && !ev.extra?.annotation) {
    next.totals = {
      tokens: s.totals.tokens + (ev.tokens_in || 0) + (ev.tokens_out || 0),
      tokensIn: s.totals.tokensIn + (ev.tokens_in || 0),
      tokensOut: s.totals.tokensOut + (ev.tokens_out || 0),
      llmCalls: s.totals.llmCalls + (ev.llm_backed ? 1 : 0),
      latencyMsSum: s.totals.latencyMsSum + (ev.latency_ms || 0),
      latencyCount: s.totals.latencyCount + (ev.latency_ms ? 1 : 0),
      eventCount: s.totals.eventCount + 1,
    }
  }

  switch (ev.type) {
    case 'case_start': {
      next.cases = {
        ...s.cases,
        [ev.case_id]: {
          case_id: ev.case_id,
          patient_id: ev.patient_id,
          patient_name: ev.patient_name,
          scenario: ev.scenario,
          chief_complaint: ev.chief_complaint,
          status: 'running',
          started_at: ev.ts,
          esi_level: null,
          paused: false,
        },
      }
      break
    }
    case 'case_paused':
    case 'case_resumed': {
      const prev = s.cases[ev.case_id]
      if (prev) {
        next.cases = { ...s.cases, [ev.case_id]: { ...prev, paused: ev.type === 'case_paused' } }
      }
      break
    }
    case 'case_complete': {
      const prev = s.cases[ev.case_id]
      if (prev) {
        next.cases = {
          ...s.cases,
          [ev.case_id]: {
            ...prev,
            status: 'completed',
            total_latency_ms: ev.total_latency_ms,
            total_tokens: ev.total_tokens,
            llm_calls: ev.llm_calls,
            agent_events: ev.agent_events,
            finished_at: ev.ts,
          },
        }
      }
      break
    }
    case 'agent_start':
    case 'agent_end':
    case 'agent_fail':
    case 'self_heal_start':
    case 'self_heal_resolved': {
      const status = STATUS_FOR_EVENT[ev.type]
      next.agentsLive = {
        ...s.agentsLive,
        [ev.agent]: {
          status,
          phase: ev.phase,
          case_id: ev.case_id,
          reason: ev.reason,
          severity: ev.severity,
          updated_at: ev.ts,
        },
      }
      if (ev.type === 'agent_end') {
        const list = s.timelineByCase[ev.case_id] || []
        const trimmed = list.length >= TIMELINE_CAP_PER_CASE ? list.slice(1) : list.slice()
        trimmed.push(ev)
        next.timelineByCase = { ...s.timelineByCase, [ev.case_id]: trimmed }
      }
      if (ev.type === 'self_heal_start' || ev.type === 'self_heal_resolved' || ev.type === 'agent_fail') {
        const log = s.selfHealLog.length >= 200 ? s.selfHealLog.slice(1) : s.selfHealLog.slice()
        log.push(ev)
        next.selfHealLog = log
      }
      break
    }
    case 'message': {
      const messages = s.messages.length >= MESSAGES_CAP ? s.messages.slice(1) : s.messages.slice()
      messages.push(ev)
      next.messages = messages
      // Triage's handoff carries esi_level/department in context_transferred —
      // the only place that structured data appears in the event stream.
      if (ev.from_agent === 'Triage Agent' && ev.context_transferred?.esi_level) {
        const c = s.cases[ev.case_id]
        if (c) next.cases = { ...s.cases, [ev.case_id]: { ...c, ...ev.context_transferred } }
      }
      break
    }
    case 'tool_call': {
      const list = s.timelineByCase[ev.case_id] || []
      const trimmed = list.length >= TIMELINE_CAP_PER_CASE ? list.slice(1) : list.slice()
      trimmed.push(ev)
      next.timelineByCase = { ...s.timelineByCase, [ev.case_id]: trimmed }
      break
    }
    case 'vitals': {
      next.vitalsByPatient = { ...s.vitalsByPatient, [ev.patient_id]: ev }
      break
    }
    case 'memory': {
      next.memoryByPatient = {
        ...s.memoryByPatient,
        [ev.patient_id]: {
          patient_name: ev.patient_name, stm_size: ev.stm_size, stm_limit: ev.stm_limit,
          summarized_into_ltm: ev.summarized_into_ltm, ts: ev.ts,
        },
      }
      break
    }
    case 'alert': {
      const alerts = [ev, ...s.alerts].slice(0, ALERTS_CAP)
      next.alerts = alerts
      // run_prepared_case reports a crashed case only through this alert
      if (ev.agent === 'Control Tower' && ev.message?.startsWith('Case failed') && s.cases[ev.case_id]) {
        next.cases = { ...s.cases, [ev.case_id]: { ...s.cases[ev.case_id], status: 'failed', finished_at: ev.ts } }
      }
      break
    }
    case 'bed_update': {
      next.beds = s.beds.map((b) => (b.ward === ev.ward ? { ...b, occupied: ev.occupied, capacity: ev.capacity } : b))
      break
    }
    case 'hitl_request': {
      next.hitlQueue = [...s.hitlQueue, ev]
      break
    }
    case 'hitl_resolved':
    case 'hitl_ack': {
      next.hitlQueue = s.hitlQueue.filter(
        (h) => !(h.case_id === ev.case_id && h.checkpoint === ev.checkpoint)
      )
      break
    }
    case 'supervisor_heartbeat': {
      if (ev.agent_status) {
        const merged = { ...s.agentsLive }
        for (const [name, st] of Object.entries(ev.agent_status)) {
          merged[name] = { ...merged[name], ...st }
        }
        next.agentsLive = merged
      }
      if (ev.system_metrics) next.systemMetrics = ev.system_metrics
      break
    }
    default:
      break
  }
  return next
}

export const useStore = create((set, get) => ({
  connected: false,
  booted: false,

  patients: [],
  agentsRoster: [], // static metadata from /api/agents (dna, department, icon)
  agentsLive: {}, // name -> { status, phase, case_id, reason, updated_at }
  beds: [],
  cases: {}, // case_id -> summary
  events: [],
  alerts: [],
  messages: [], // handoffs, for constellation edges
  hitlQueue: [], // pending approvals
  vitalsByPatient: {},
  memoryByPatient: {}, // patient_id -> real STM/LTM state from memory.py, live
  timelineByCase: {}, // case_id -> [ {agent, phase, content, ...} ]
  selfHealLog: [],
  imagesByCase: {}, // case_id -> object URL of the image the user uploaded at intake
  systemMetrics: null, // real psutil snapshot, refreshed every supervisor heartbeat

  totals: { tokens: 0, tokensIn: 0, tokensOut: 0, llmCalls: 0, latencyMsSum: 0, latencyCount: 0, eventCount: 0 },

  async init() {
    if (get().booted) return
    set({ booted: true })
    let patients, agents, beds, caseList
    try {
      ;[patients, agents, beds, caseList] = await Promise.all([
        api.patients(),
        api.agents(),
        api.beds(),
        api.cases(),
      ])
    } catch {
      // Backend not up yet (it can take 10-20s to start) — retry instead of
      // leaving the dashboard permanently empty.
      set({ booted: false })
      setTimeout(() => get().init(), 2000)
      return
    }
    const agentsLive = {}
    for (const a of agents) agentsLive[a.name] = { status: a.status || 'idle' }
    // Seed every case the backend knows about: the socket only replays the
    // last 300 events, so a fresh browser could otherwise miss a case_start.
    const cases = {}
    for (const c of caseList || []) {
      cases[c.case_id] = c
    }
    set((s) => ({ patients, agentsRoster: agents, agentsLive, beds, cases: { ...cases, ...s.cases } }))
    // Load the full event history in one batch so a fresh browser sees every
    // finished plate, handoff and decision, not just the socket's last 300.
    try { get()._applyMany(await api.audit(5000)) } catch { /* the socket replay still fills in */ }
    get().connect()
  },

  connect() {
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return
    socket = new WebSocket(wsUrl())
    socket.onopen = () => set({ connected: true })
    socket.onclose = () => {
      set({ connected: false })
      clearTimeout(reconnectTimer)
      reconnectTimer = setTimeout(() => get().connect(), 1500)
    }
    socket.onerror = () => socket?.close()
    socket.onmessage = (msg) => {
      const data = JSON.parse(msg.data)
      if (data.type === '__replay__') {
        // A replay whose newest id is below ours means the backend restarted
        // and its event ids began again at 1: start the client view clean.
        const newest = data.events.at(-1)?.id || 0
        if (newest < lastEventId) {
          lastEventId = 0
          set({ events: [], alerts: [], messages: [], hitlQueue: [], timelineByCase: {}, selfHealLog: [], cases: {},
            totals: { tokens: 0, tokensIn: 0, tokensOut: 0, llmCalls: 0, latencyMsSum: 0, latencyCount: 0, eventCount: 0 } })
        }
        get()._applyMany(data.events)
      } else {
        get()._apply(data)
      }
    }
  },

  _apply(ev) {
    if (ev.id != null) {
      if (ev.id <= lastEventId) return
      lastEventId = ev.id
    }
    set((s) => reduceEvent(s, ev))
  },

  // Apply many events with a single store update (history load, replay).
  _applyMany(list) {
    const fresh = list.filter((ev) => ev.id == null || ev.id > lastEventId)
    if (!fresh.length) return
    lastEventId = Math.max(lastEventId, ...fresh.map((ev) => ev.id || 0))
    set((s) => {
      let st = s
      for (const ev of fresh) st = { ...st, ...reduceEvent(st, ev, true) }
      return { ...st, events: s.events.concat(fresh).slice(-EVENTS_CAP) }
    })
  },

  async newCase(fields, files = {}) {
    const res = await api.newCase(fields, files)
    if (files.image && res.case_id) {
      set((s) => ({ imagesByCase: { ...s.imagesByCase, [res.case_id]: URL.createObjectURL(files.image) } }))
    }
    return res
  },
  async approve(caseId, checkpoint, action, note) {
    await api.approve(caseId, checkpoint, action, note)
  },
  async pauseCase(caseId) {
    await api.pauseCase(caseId)
  },
  async resumeCase(caseId) {
    await api.resumeCase(caseId)
  },
}))

// ---- derived selectors ----
// These build new arrays/objects on every call, so every hook below is
// wrapped in useShallow — otherwise useSyncExternalStore sees a "changed"
// snapshot on every render and spins forever (React's "Maximum update depth
// exceeded" / "getSnapshot should be cached" failure mode).
const selectActiveCases = (s) => Object.values(s.cases).filter((c) => c.status === 'running')
const selectRecentCases = (s) => Object.values(s.cases).sort((a, b) => (b.started_at || 0) - (a.started_at || 0))
const selectBedTotals = (s) => {
  const occupied = s.beds.reduce((sum, b) => sum + b.occupied, 0)
  const capacity = s.beds.reduce((sum, b) => sum + b.capacity, 0)
  return { occupied, capacity }
}
const selectAgentsHealthy = (s) => {
  const values = Object.values(s.agentsLive)
  const healthy = values.filter((a) => a.status === 'healthy' || a.status === 'idle' || a.status === 'healed').length
  return { healthy, total: s.agentsRoster.length || values.length }
}

export const useActiveCases = () => useStore(useShallow(selectActiveCases))
export const useRecentCases = () => useStore(useShallow(selectRecentCases))
export const useBedTotals = () => useStore(useShallow(selectBedTotals))
export const useAgentsHealthy = () => useStore(useShallow(selectAgentsHealthy))
export const useAvgLatency = () =>
  useStore((s) => (s.totals.latencyCount ? Math.round(s.totals.latencyMsSum / s.totals.latencyCount) : 0))
