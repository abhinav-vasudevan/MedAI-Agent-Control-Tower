// Derived live-state hooks shared across views. Each reads only the store
// slices it needs so unrelated events do not re-render its callers.
import { useMemo } from 'react'
import { useStore } from '../store/useStore'
import { JOURNEY, NAME_ALIASES, AFTER_HITL } from './agents'

export function useRecentHandoffs() {
  const messages = useStore((s) => s.messages)
  const roster = useStore((s) => s.agentsRoster)
  return useMemo(() => {
    const nameToId = Object.fromEntries(roster.map((a) => [a.name, a.id]))
    const last = {}
    const out = []
    for (const m of messages) {
      const fromId = nameToId[m.from_agent] || NAME_ALIASES[m.from_agent]
      const toId = nameToId[m.to_agent] || NAME_ALIASES[m.to_agent]
      const stepMs = last[m.case_id] ? Math.round((m.ts - last[m.case_id]) * 1000) : null
      last[m.case_id] = m.ts
      out.push({ ...m, fromId, toId, stepMs })
    }
    return out.reverse()
  }, [messages, roster])
}

const CHECKPOINT_AGENT = {
  diagnosis_review: 'Clinical Review Agent',
  medication_safety: 'Pharmacy Agent',
  prescription_approval: 'Pharmacy Agent',
  discharge_approval: 'Discharge Planning Agent',
}

export function useCasePosition(caseId) {
  const agentsLive = useStore((s) => s.agentsLive)
  const timeline = useStore((s) => s.timelineByCase[caseId])
  const hitl = useStore((s) => s.hitlQueue.find((h) => h.case_id === caseId))
  return useMemo(() => {
    const done = new Set((timeline || []).filter((e) => e.type === 'agent_end').map((e) => e.agent))
    const runningEntry = Object.entries(agentsLive).find(([, v]) => v.case_id === caseId && (v.status === 'running' || v.status === 'healing'))
    let current = null
    let mode = 'between'
    if (hitl) { current = CHECKPOINT_AGENT[hitl.checkpoint]; mode = 'hitl' }
    else if (runningEntry && JOURNEY.includes(runningEntry[0])) { current = runningEntry[0]; mode = runningEntry[1].status }
    else {
      const lastDone = [...JOURNEY].reverse().find((n) => done.has(n))
      current = lastDone ? JOURNEY[Math.min(JOURNEY.length - 1, JOURNEY.indexOf(lastDone) + 1)] : JOURNEY[0]
    }
    const idx = JOURNEY.indexOf(current)
    const next = mode === 'hitl' ? AFTER_HITL[hitl.checkpoint] : JOURNEY[idx + 1]
    return { done, current, idx, mode, hitl, next }
  }, [agentsLive, timeline, hitl, caseId])
}
