import { ListOrdered, ArrowRight, Pause, Play } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore, useActiveCases } from '../../store/useStore'
import { AGENT_ICON } from '../common/icons'
import { Cpu } from 'lucide-react'

// Real pipeline order — matches the LangGraph edges in backend/agents/pipeline.py.
const PIPELINE_STEPS = [
  'EMS Dispatch Agent', 'Intake Agent', 'Triage Agent', 'Diagnostic Imaging Agent',
  'Lab Agent', 'Diagnosis Support Agent', 'Specialist Router Agent', 'Clinical Review Agent',
  'Pharmacy Agent', 'Bed & Resource Agent', 'Discharge Planning Agent', 'Post-Discharge Follow-up Agent',
]
const AFTER_HITL = {
  diagnosis_review: 'Pharmacy Agent',
  medication_safety: 'Bed & Resource Agent',
  prescription_approval: 'Bed & Resource Agent',
  discharge_approval: 'Post-Discharge Follow-up Agent',
}
const AGENT_BY_ID = {
  'EMS Dispatch Agent': 'ambulance', 'Intake Agent': 'clipboard', 'Triage Agent': 'activity',
  'Diagnostic Imaging Agent': 'scan', 'Lab Agent': 'flask', 'Diagnosis Support Agent': 'brain',
  'Specialist Router Agent': 'route', 'Clinical Review Agent': 'user-check', 'Pharmacy Agent': 'pill',
  'Bed & Resource Agent': 'bed', 'Discharge Planning Agent': 'log-out', 'Post-Discharge Follow-up Agent': 'calendar-check',
}

export function QueueWidget() {
  const activeCases = useActiveCases()
  const agentsLive = useStore((s) => s.agentsLive)
  const hitlQueue = useStore((s) => s.hitlQueue)
  const pauseCase = useStore((s) => s.pauseCase)
  const resumeCase = useStore((s) => s.resumeCase)

  const rows = activeCases.map((c) => {
    const running = Object.entries(agentsLive).find(
      ([, live]) => live.case_id === c.case_id && ['running', 'healing'].includes(live.status)
    )
    const hitl = hitlQueue.find((h) => h.case_id === c.case_id)

    if (running) {
      const idx = PIPELINE_STEPS.indexOf(running[0])
      return { case: c, now: running[0], nowStatus: agentsLive[running[0]].status, next: PIPELINE_STEPS[idx + 1] || 'Case completion' }
    }
    if (hitl) {
      return { case: c, now: `Awaiting clinician — ${hitl.checkpoint.replace('_', ' ')}`, nowStatus: 'hitl', next: AFTER_HITL[hitl.checkpoint] || '—' }
    }
    return { case: c, now: 'Between steps', nowStatus: 'idle', next: '—' }
  })

  return (
    <GlassPanel className="p-0 overflow-hidden">
      <PanelHeader icon={ListOrdered} title="Live Queue — Now / Next" subtitle="What every active case is doing right now" />
      <div className="p-3 flex flex-col gap-2 max-h-[220px] overflow-y-auto">
        {rows.length === 0 && (
          <div className="text-[12px] text-[var(--ink-faint)] px-2 py-4 text-center">No active cases right now.</div>
        )}
        {rows.map(({ case: c, now, nowStatus, next }) => {
          const NowIcon = AGENT_ICON[AGENT_BY_ID[now]] || Cpu
          const NextIcon = AGENT_ICON[AGENT_BY_ID[next]] || Cpu
          return (
            <div key={c.case_id} className="flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors"
                 style={c.paused
                   ? { background: 'var(--amber-pastel)', borderColor: 'rgba(166,116,14,0.3)' }
                   : { background: 'rgba(24,26,30,0.025)', borderColor: 'rgba(24,26,30,0.06)' }}>
              <div className="w-24 flex-none min-w-0">
                <div className="text-[12px] font-medium text-[var(--ink)] truncate">{c.patient_name}</div>
                <div className="text-[9.5px] text-[var(--ink-faint)]">{c.esi_level ? `ESI-${c.esi_level}` : c.case_id.slice(0, 12)}</div>
              </div>
              <div className="flex-1 flex items-center gap-2 min-w-0">
                {c.paused ? (
                  <span className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold truncate" style={{ color: 'var(--amber-glow)' }}>
                    <Pause size={12} className="flex-none" /> Paused — gate held before {now}
                  </span>
                ) : (
                  <>
                    <span className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium truncate"
                          style={{ background: nowStatus === 'hitl' ? 'rgba(219,74,97,0.12)' : 'rgba(0,212,170,0.12)', color: nowStatus === 'hitl' ? 'var(--crimson-glow)' : 'var(--teal-glow)' }}>
                      <NowIcon size={12} className="flex-none" />
                      <span className="truncate">{now}</span>
                    </span>
                    <ArrowRight size={13} className="text-[var(--ink-faint)] flex-none" />
                    <span className="flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] text-[var(--ink-faint)] truncate">
                      <NextIcon size={12} className="flex-none" />
                      <span className="truncate">{next}</span>
                    </span>
                  </>
                )}
              </div>
              <button
                onClick={() => (c.paused ? resumeCase(c.case_id) : pauseCase(c.case_id))}
                title={c.paused ? 'Resume — releases the real asyncio gate the next agent step is waiting on' : 'Pause — real-time, blocks the next agent step until resumed'}
                className="flex-none flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-medium border transition-colors"
                style={c.paused
                  ? { background: 'var(--teal-pastel)', color: 'var(--teal-glow)', borderColor: 'rgba(18,138,115,0.3)' }
                  : { background: 'transparent', color: 'var(--ink-faint)', borderColor: 'var(--line)' }}
              >
                {c.paused ? <Play size={11} /> : <Pause size={11} />}
                {c.paused ? 'Resume' : 'Pause'}
              </button>
            </div>
          )
        })}
      </div>
    </GlassPanel>
  )
}
