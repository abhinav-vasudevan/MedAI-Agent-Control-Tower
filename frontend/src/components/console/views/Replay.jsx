import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { Button, Empty, Plate, Rich } from '../../ui'
import { CasePicker } from '../CasePicker'
import { shortName } from '../../../lib/agents'
import { clock } from '../../../lib/hooks'
import { useStore, useRecentCases } from '../../../store/useStore'

const SKIP = new Set(['supervisor_heartbeat', 'vitals'])
const TYPE_LABEL = {
  case_start: 'Admitted', case_complete: 'Case complete', agent_start: 'Started', agent_end: 'Finished',
  agent_fail: 'Failed', self_heal_start: 'Self-heal', self_heal_resolved: 'Recovered', tool_call: 'Tool call',
  message: 'Handoff', hitl_request: 'Clinician gate', hitl_resolved: 'Clinician decided', alert: 'Alert', memory: 'Memory',
}

function describe(e) {
  if (e.type === 'case_start') return `“${e.chief_complaint}”`
  if (e.type === 'message') return `${shortName(e.from_agent)} → ${shortName(e.to_agent)}: ${e.content}`
  if (e.type === 'hitl_resolved') return `${e.decision?.action?.toUpperCase()}${e.decision?.note ? `: ${e.decision.note}` : ''}`
  if (e.type === 'tool_call') return `${e.tool}: ${e.output}`
  if (e.type === 'memory') return `Short-term memory ${e.stm_size}/${e.stm_limit}${e.summarized_into_ltm ? ' · summarised into long-term memory' : ''}`
  if (e.type === 'case_complete') return `${(e.total_latency_ms / 1000).toFixed(1)}s · ${e.total_tokens} tokens · ${e.llm_calls} model calls`
  return e.content || e.message || e.reason || ''
}

export default function Replay() {
  const cases = useRecentCases()
  const events = useStore((s) => s.events)
  const [sel, setSel] = useState(null)
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(false)
  const listRef = useRef()
  const caseId = sel || cases[0]?.case_id

  const timeline = useMemo(() => events.filter((e) => e.case_id === caseId && !SKIP.has(e.type)), [events, caseId])
  const pick = (id) => { setSel(id); setIdx(0); setPlaying(false) }

  useEffect(() => {
    if (!playing) return
    if (idx >= timeline.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setIdx((i) => i + 1), 700)
    return () => clearTimeout(t)
  }, [playing, idx, timeline.length])

  useEffect(() => {
    listRef.current?.querySelector('[data-current="true"]')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [idx])

  useEffect(() => {
    const on = (e) => {
      if (e.target.closest('input, textarea, select')) return
      if (e.key === 'ArrowRight') setIdx((i) => Math.min(timeline.length - 1, i + 1))
      if (e.key === 'ArrowLeft') setIdx((i) => Math.max(0, i - 1))
      if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [timeline.length])

  if (!cases.length) return <Plate><Empty title="No journeys yet">Every admitted case can be replayed here, event by event, once it starts.</Empty></Plate>

  const cur = timeline[idx]
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
      <CasePicker cases={cases} selected={caseId} onSelect={pick} />
      <Plate className="overflow-hidden flex flex-col">
        <div ref={listRef} className="max-h-[58vh] overflow-y-auto p-5 flex flex-col" data-lenis-prevent>
          {timeline.slice(0, idx + 1).map((e, i) => (
            <motion.div
              key={e.id}
              data-current={i === idx}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: i === idx ? 1 : 0.55, y: 0 }}
              transition={{ duration: 0.25 }}
              className="grid grid-cols-[96px_1fr] gap-4 py-2 border-b border-rule last:border-0"
            >
              <span className="num text-[11px] text-ink-3 pt-0.5">{clock(e.ts)}</span>
              <div className="min-w-0">
                <p className="text-[12.5px]"><span className="font-semibold text-ink">{e.agent ? shortName(e.agent) : TYPE_LABEL[e.type] || e.type}</span>
                  {e.agent && <span className="text-ink-3"> · {TYPE_LABEL[e.type] || e.type}</span>}</p>
                <p className="text-[12.5px] text-ink-2 leading-relaxed mt-0.5 break-words"><Rich text={describe(e)} /></p>
              </div>
            </motion.div>
          ))}
        </div>
        <div className="border-t border-rule px-5 py-3 flex items-center gap-3">
          <Button size="sm" variant="quiet" onClick={() => setIdx((i) => Math.max(0, i - 1))} aria-label="Previous event"><SkipBack size={15} /></Button>
          <Button size="sm" variant="ink" onClick={() => { if (idx >= timeline.length - 1) setIdx(0); setPlaying((p) => !p) }} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? <Pause size={14} /> : <Play size={14} />}
          </Button>
          <Button size="sm" variant="quiet" onClick={() => setIdx((i) => Math.min(timeline.length - 1, i + 1))} aria-label="Next event"><SkipForward size={15} /></Button>
          <input type="range" className="range flex-1" min={0} max={Math.max(0, timeline.length - 1)} value={idx}
            style={{ '--pct': `${timeline.length > 1 ? (idx / (timeline.length - 1)) * 100 : 0}%` }}
            onChange={(e) => setIdx(Number(e.target.value))} aria-label="Scrub timeline" />
          <span className="num text-[11.5px] text-ink-3 w-[64px] text-right">{timeline.length ? idx + 1 : 0}/{timeline.length}</span>
        </div>
        <AnimatePresence>
          {cur && <motion.p key={cur.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="px-5 pb-3 text-[11.5px] text-ink-3">Arrow keys step, space plays.</motion.p>}
        </AnimatePresence>
      </Plate>
    </div>
  )
}
