import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import clsx from 'clsx'
import { Sparkles, TriangleAlert, Wrench } from 'lucide-react'
import { Empty, Plate, Reading, Rich, StatusMark, Tag } from '../../ui'
import { PLATES } from '../../../lib/agents'
import { statusOf } from '../../../lib/status'
import { useStore } from '../../../store/useStore'

const DNA = { vision: 'Vision', reasoning: 'Reasoning', speed: 'Speed', confidence: 'Confidence', knowledge: 'Medical knowledge' }
const VISION = new Set(['Diagnostic Imaging Agent', 'Triage Agent'])

function Ticks({ value }) {
  return (
    <span className="flex gap-[3px]" aria-label={`${value} of 10`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className="w-[7px] h-[12px] rounded-[1px] border" style={{ background: i < value ? 'var(--color-ink)' : 'transparent', borderColor: i < value ? 'var(--color-ink)' : 'var(--color-rule-2)' }} />
      ))}
    </span>
  )
}

function Detail({ plate }) {
  const roster = useStore((s) => s.agentsRoster)
  const live = useStore((s) => s.agentsLive[plate.name])
  const timelines = useStore((s) => s.timelineByCase)
  const cases = useStore((s) => s.cases)
  const images = useStore((s) => s.imagesByCase)
  const meta = roster.find((a) => a.name === plate.name)
  const Icon = plate.icon

  const runs = useMemo(() => {
    const out = []
    for (const list of Object.values(timelines)) for (const e of list) if (e.agent === plate.name && e.type === 'agent_end' && !e.extra?.annotation) out.push(e)
    return out.sort((a, b) => b.id - a.id)
  }, [timelines, plate.name])
  const lastPretty = useMemo(() => {
    let best = null
    for (const list of Object.values(timelines)) for (const e of list) if (e.agent === plate.name && e.type === 'agent_end' && (!best || e.id > best.id)) best = e
    return best
  }, [timelines, plate.name])
  const last = runs[0]
  const avgLat = runs.length ? Math.round(runs.reduce((s, e) => s + (e.latency_ms || 0), 0) / runs.length) : 0
  const image = last && VISION.has(plate.name) ? images[last.case_id] : null

  return (
    <motion.div key={plate.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }} className="flex flex-col gap-5">
      <div className="flex items-start gap-3.5">
        <span className="w-11 h-11 flex-none rounded-[4px] border border-rule-2 bg-paper flex items-center justify-center"><Icon size={20} strokeWidth={1.6} /></span>
        <div className="min-w-0 flex-1">
          <p className={clsx('num text-[11px]', plate.human ? 'text-artery' : 'text-ink-3')}>PLATE {plate.numeral}{meta && ` · ${meta.department}`}</p>
          <h2 className="font-display text-[1.6rem] leading-tight font-semibold">{plate.name}</h2>
        </div>
        <StatusMark status={live?.status || 'idle'} className="mt-1" />
      </div>
      <p className="text-[14px] leading-relaxed text-ink-2">{plate.role}</p>
      {live?.reason && (live.status === 'healing' || live.status === 'failed') && (
        <p className="text-[13px] rounded-[4px] p-3 border border-ochre/50 bg-ochre-wash text-ochre-ink">Supervisor intervening: {live.reason}</p>
      )}

      {meta?.dna && (
        <div>
          <h3 className="text-[12.5px] font-medium text-ink mb-2.5">Capability profile</h3>
          <div className="flex flex-col gap-2">
            {Object.entries(meta.dna).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[140px_1fr_auto] items-center gap-3">
                <span className="text-[12.5px] text-ink-2">{DNA[k] || k}</span>
                <Ticks value={v} />
                <span className="num text-[11px] text-ink-3">{v}/10</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {last ? (
        <>
          <div className="flex flex-wrap gap-2">
            {last.llm_backed ? <Tag tone="vein"><Sparkles size={11} /> Real model call{last.model ? ` · ${last.model}` : ''}</Tag> : <Tag><Wrench size={11} /> Deterministic lookup, no model call</Tag>}
            {last.degraded && <Tag tone="ochre"><TriangleAlert size={11} /> Degraded to fallback</Tag>}
          </div>
          <div className="grid grid-cols-2 gap-x-8 gap-y-2 border-y border-rule py-3">
            <Reading label="Last latency" value={last.latency_ms ?? 0} unit="ms" />
            <Reading label="Average latency" value={avgLat} unit="ms" />
            <Reading label="Tokens in" value={last.tokens_in || 0} />
            <Reading label="Tokens out" value={last.tokens_out || 0} />
            <Reading label="Retries" value={last.retries || 0} />
            <Reading label="Runs this session" value={runs.length} />
          </div>
          {image && <img src={image} alt="Image this agent analysed" className="w-full max-h-64 object-contain rounded-[4px] border border-rule bg-paper" />}
          <div>
            <h3 className="text-[12.5px] font-medium text-ink mb-2">Last output{cases[last.case_id] && <span className="text-ink-3 font-normal"> · {cases[last.case_id].patient_name}</span>}</h3>
            <p className="text-[13.5px] leading-relaxed text-ink-2 rounded-[4px] border border-rule bg-paper p-4"><Rich text={lastPretty?.content || last.content} /></p>
          </div>
        </>
      ) : (
        <p className="text-[13px] text-ink-3">No completed runs yet this session.</p>
      )}
    </motion.div>
  )
}

export default function Agents() {
  const agentsLive = useStore((s) => s.agentsLive)
  const [selected, setSelected] = useState(() => PLATES.find((p) => ['running', 'healing'].includes(agentsLive[p.name]?.status))?.id || 'triage')
  const plate = PLATES.find((p) => p.id === selected)

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(380px,520px)] gap-6 items-start">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        {PLATES.map((p) => {
          const st = agentsLive[p.name]?.status || 'idle'
          const s = statusOf(st)
          const on = p.id === selected
          const Icon = p.icon
          const active = st === 'running' || st === 'healing'
          return (
            <button
              key={p.id}
              onClick={() => setSelected(p.id)}
              aria-pressed={on}
              className={clsx(
                'plate text-left p-3.5 flex flex-col gap-3 transition-[transform,box-shadow,border-color] duration-200 ease-[var(--ease-damped)] hover:-translate-y-0.5',
                on && '!border-ink -translate-y-0.5',
                active && 'breathe',
              )}
              style={on ? { boxShadow: 'var(--shadow-lift)' } : active ? { borderColor: s.color } : undefined}
            >
              <span className="flex items-center justify-between">
                <span className={clsx('num text-[11px]', p.human ? 'text-artery' : 'text-ink-3')}>{p.numeral}</span>
                <StatusMark status={st} showLabel={false} />
              </span>
              <Icon size={18} strokeWidth={1.6} className="text-ink-2" />
              <span className="text-[13px] font-semibold leading-tight text-ink">{p.short}</span>
            </button>
          )
        })}
      </div>
      <Plate className="p-5 xl:sticky xl:top-28">
        {plate ? <Detail plate={plate} /> : <Empty title="Select an agent" />}
      </Plate>
    </div>
  )
}
