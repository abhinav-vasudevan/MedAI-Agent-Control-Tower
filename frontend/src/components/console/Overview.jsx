import { useState } from 'react'
import { ArrowRight, Pause, Play, Plus, ShieldCheck } from 'lucide-react'
import { Button, Empty, Meter, Plate, PlateHead, Reading, Tag } from '../ui'
import { OrchestrationFigure } from '../OrchestrationFigure'
import { useRecentHandoffs } from '../../lib/live'
import { CaseRail } from './CaseRail'
import { CHECKPOINT_LABEL, shortName } from '../../lib/agents'
import { occupancyTone } from '../../lib/status'
import { ago, clock, go, useNow } from '../../lib/hooks'
import { useStore, useActiveCases, useAvgLatency, useBedTotals } from '../../store/useStore'
import { useUI } from '../../store/ui'

function DecisionStrip() {
  const queue = useStore((s) => s.hitlQueue)
  if (!queue.length) return null
  const first = queue[0]
  return (
    <div className="plate p-4 sm:p-5 flex flex-wrap items-center gap-4 justify-between"
         style={{ borderColor: 'rgb(194 47 40 / 0.5)', background: 'linear-gradient(0deg, var(--color-artery-wash), var(--color-artery-wash)), var(--color-sheet)' }}>
      <div className="flex items-start gap-3 min-w-0">
        <span className="num mt-0.5 w-8 h-8 flex-none rounded-[4px] bg-artery text-white flex items-center justify-center text-[14px] font-semibold">{queue.length}</span>
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-ink">
            {queue.length === 1 ? 'A decision is waiting for a clinician' : `${queue.length} decisions are waiting for a clinician`}
          </p>
          <p className="text-[13px] text-ink-2 mt-0.5 truncate">
            {first.patient_name}: {CHECKPOINT_LABEL[first.checkpoint] || first.checkpoint}, from {shortName(first.agent)}.
            {first.payload?.revision_round > 0 && ` Revised after rejection (round ${first.payload.revision_round}).`}
          </p>
        </div>
      </div>
      <Button variant="artery" onClick={() => go('/console/review')}>Review now <ArrowRight size={15} /></Button>
    </div>
  )
}

function Gateway() {
  const active = useActiveCases()
  const pauseCase = useStore((s) => s.pauseCase)
  const resumeCase = useStore((s) => s.resumeCase)
  if (!active.length) return null
  const paused = active.filter((c) => c.paused).length
  const all = paused === active.length
  const toggle = () => active.forEach((c) => (all ? resumeCase(c.case_id) : !c.paused && pauseCase(c.case_id)))
  return (
    <Button size="sm" variant={all ? 'vein' : 'line'} onClick={toggle} title="Gates every active case at its next real agent step">
      {all ? <Play size={13} /> : <Pause size={13} />}
      {all ? 'Resume all' : paused ? `Pause all (${paused}/${active.length} held)` : 'Pause all'}
    </Button>
  )
}

function Handoffs() {
  const recent = useRecentHandoffs()
  const now = useNow()
  return (
    <Plate>
      <PlateHead title="Recent handoffs" note="What actually passed between agents, and how long that step took." />
      {recent.length === 0 ? (
        <Empty title="No handoffs yet">Admit a patient and every context transfer between agents appears here.</Empty>
      ) : (
        <ul className="divide-y divide-rule max-h-[340px] overflow-y-auto" data-lenis-prevent>
          {recent.slice(0, 14).map((m, i) => (
            <li key={m.id || i} className="px-5 py-3 grid grid-cols-[minmax(0,210px)_1fr_auto] gap-4 items-baseline">
              <span className="text-[12.5px] font-medium text-ink truncate">
                {shortName(m.from_agent)} <span className="text-ink-3">→</span> {shortName(m.to_agent)}
              </span>
              <span className="text-[12.5px] text-ink-2 truncate">{m.content}</span>
              <span className="num text-[11px] text-ink-3 whitespace-nowrap">
                {m.stepMs != null && `${(m.stepMs / 1000).toFixed(1)}s · `}{ago(now, m.ts)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Plate>
  )
}

const HEAL_KIND = {
  agent_fail: { label: 'Failed', color: 'var(--color-artery)' },
  self_heal_start: { label: 'Retrying', color: 'var(--color-ochre-ink)' },
  self_heal_resolved: { label: 'Recovered', color: 'var(--color-vein)' },
}

function Errors() {
  const log = useStore((s) => s.selfHealLog)
  const fails = log.filter((e) => e.type === 'agent_fail').length
  const recent = [...log].reverse().slice(0, 8)
  return (
    <Plate>
      <PlateHead
        title="Errors & recoveries"
        note="Real exceptions from real model and tool calls."
        right={fails === 0
          ? <Tag tone="vein"><ShieldCheck size={12} /> No failures</Tag>
          : <Tag tone="artery">{fails} failure{fails === 1 ? '' : 's'}</Tag>}
      />
      {recent.length === 0 ? (
        <Empty title="All agents nominal">Zero entries here means zero real failures this session.</Empty>
      ) : (
        <ul className="divide-y divide-rule">
          {recent.map((e, i) => (
            <li key={e.id || i} className="px-5 py-2.5 flex items-baseline gap-3">
              <span className="text-[11.5px] font-medium w-[72px] flex-none" style={{ color: HEAL_KIND[e.type].color }}>{HEAL_KIND[e.type].label}</span>
              <span className="min-w-0 flex-1">
                <span className="text-[12.5px] text-ink font-medium">{shortName(e.agent)}</span>
                {e.reason && <span className="block num text-[11px] text-ink-3 truncate">{e.reason}</span>}
              </span>
              <span className="num text-[11px] text-ink-3">{clock(e.ts)}</span>
            </li>
          ))}
        </ul>
      )}
    </Plate>
  )
}

function Memory() {
  const sys = useStore((s) => s.systemMetrics)
  const mem = useStore((s) => s.memoryByPatient)
  const patients = Object.values(mem).sort((a, b) => b.ts - a.ts)
  const total = sys ? sys.system_mem_total_gb * 1024 : 0
  return (
    <Plate>
      <PlateHead title="Memory" note="Process RAM via psutil, plus each patient's short-term context window." />
      <div className="px-5 py-4 flex flex-col gap-4">
        {sys ? (
          <div className="flex flex-col gap-2.5">
            <Reading label="Model process (Ollama)" value={sys.ollama_rss_mb != null ? sys.ollama_rss_mb.toLocaleString() : '—'} unit="MB" />
            <Meter frac={total ? (sys.ollama_rss_mb || 0) / total : 0} color="var(--color-vein)" />
            <Reading label="Backend process" value={sys.backend_rss_mb.toLocaleString()} unit="MB" />
            <Meter frac={total ? sys.backend_rss_mb / total : 0} />
            <Reading label="System memory in use" value={sys.system_mem_used_pct} unit="%" tone={sys.system_mem_used_pct > 90 ? 'var(--color-artery)' : undefined} />
            <p className="text-[11.5px] text-ink-3">{sys.system_mem_available_gb} GB free of {sys.system_mem_total_gb} GB</p>
          </div>
        ) : (
          <p className="text-[12.5px] text-ink-3">Waiting for the first Supervisor heartbeat…</p>
        )}
        <div className="border-t border-rule pt-4">
          <p className="text-[12.5px] font-medium text-ink mb-2.5">Short-term memory → long-term memory</p>
          {patients.length === 0 ? (
            <p className="text-[12.5px] text-ink-3">No patient context loaded yet.</p>
          ) : (
            <ul className="flex flex-col gap-2 max-h-[180px] overflow-y-auto" data-lenis-prevent>
              {patients.map((p) => (
                <li key={p.patient_name} className="grid grid-cols-[120px_1fr_auto] items-center gap-3">
                  <span className="text-[12.5px] text-ink-2 truncate">{p.patient_name}</span>
                  <Meter frac={p.stm_size / p.stm_limit} color="var(--color-ink)" />
                  <span className="num text-[11px] text-ink-3">{p.stm_size}/{p.stm_limit}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Plate>
  )
}

const TIERS = {
  budget: { label: 'Budget', input: 0.15, output: 0.6 },
  flagship: { label: 'Flagship', input: 2.5, output: 10 },
  premium: { label: 'Premium', input: 15, output: 75 },
}
const usd = (n) => (n < 0.01 ? `$${n.toFixed(4)}` : `$${n.toFixed(2)}`)

function CostAndLoad() {
  const tIn = useStore((s) => s.totals.tokensIn)
  const tOut = useStore((s) => s.totals.tokensOut)
  const calls = useStore((s) => s.totals.llmCalls)
  const avg = useAvgLatency()
  const beds = useBedTotals()
  const [tier, setTier] = useState('flagship')
  const [custom, setCustom] = useState({ input: 2.5, output: 10 })
  const rate = tier === 'custom' ? custom : TIERS[tier]
  const cost = (tIn / 1e6) * rate.input + (tOut / 1e6) * rate.output
  const bedFrac = beds.capacity ? beds.occupied / beds.capacity : 0
  const bedTone = occupancyTone(bedFrac)
  const latFrac = Math.min(1, avg / 8000)
  const latColor = avg < 2000 ? 'var(--color-ink)' : avg < 5000 ? 'var(--color-ochre)' : 'var(--color-artery)'

  return (
    <Plate>
      <PlateHead
        title="Cost & load"
        note="This pipeline runs at $0, entirely local. The figure is an illustrative cloud-API comparison against real measured tokens, not a bill."
        right={<Tag tone="vein">Actual cost $0.00</Tag>}
      />
      <div className="grid grid-cols-1 xl:grid-cols-2">
        <div className="px-5 py-5 xl:border-r border-rule">
          <p className="text-[12.5px] text-ink-3">Same tokens on {tier === 'custom' ? 'your custom' : `a ${TIERS[tier].label.toLowerCase()}`} cloud model</p>
          <p className="num text-[2.4rem] leading-none font-medium mt-2 text-ink">{usd(cost)}</p>
          <p className="num text-[11.5px] text-ink-3 mt-2">{tIn.toLocaleString()} in · {tOut.toLocaleString()} out · {calls} calls</p>
          <div className="mt-4 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Pricing tier">
            {[...Object.entries(TIERS), ['custom', { label: 'Custom' }]].map(([k, t]) => (
              <button key={k} role="radio" aria-checked={tier === k} onClick={() => setTier(k)}
                className={`h-8 px-3 rounded-[4px] text-[12.5px] border transition-colors ${tier === k ? 'bg-ink text-paper border-ink' : 'bg-sheet border-rule-2 text-ink-2 hover:border-ink/40'}`}>
                {t.label}
              </button>
            ))}
          </div>
          {tier === 'custom' && (
            <div className="mt-4 flex flex-col gap-3">
              {[['input', '$ / 1M input tokens', 20, 0.05], ['output', '$ / 1M output tokens', 100, 0.25]].map(([k, label, max, step]) => (
                <label key={k} className="grid grid-cols-[140px_1fr_70px] items-center gap-3 text-[12px] text-ink-2">
                  {label}
                  <input type="range" className="range" min={0} max={max} step={step} value={custom[k]}
                    style={{ '--pct': `${(custom[k] / max) * 100}%` }}
                    onChange={(e) => setCustom((c) => ({ ...c, [k]: Number(e.target.value) }))} />
                  <input type="number" className="field num !py-1 !text-[12px]" min={0} step={step} value={custom[k]}
                    onChange={(e) => setCustom((c) => ({ ...c, [k]: Number(e.target.value) || 0 }))} />
                </label>
              ))}
            </div>
          )}
        </div>
        <div className="px-5 py-5 flex flex-col gap-5 border-t xl:border-t-0 border-rule">
          <div>
            <Reading label="Average step latency" value={avg ? (avg / 1000).toFixed(2) : '—'} unit="s" tone={latColor} />
            <Meter className="mt-2" frac={latFrac} color={latColor} />
            <p className="mt-1.5 text-[11.5px] text-ink-3">Scale 0–8 s. Under 2 s calm, 2–5 s busy, over 5 s strained.</p>
          </div>
          <div>
            <Reading label="Bed occupancy" value={`${beds.occupied}/${beds.capacity}`} tone={bedTone.color} />
            <Meter className="mt-2" frac={bedFrac} color={bedTone.color} />
            <p className="mt-1.5 text-[11.5px] text-ink-3">{Math.round(bedFrac * 100)}%: {bedTone.label.toLowerCase()}.</p>
          </div>
        </div>
      </div>
    </Plate>
  )
}

export function Overview() {
  const active = useActiveCases()
  const openIntake = useUI((s) => s.openIntake)
  return (
    <div className="flex flex-col gap-6">
      <DecisionStrip />

      <section aria-label="Cases on the table" className="flex flex-col gap-3">
        {active.length === 0 ? (
          <Plate>
            <Empty
              title="No case on the table"
              action={<Button variant="ink" onClick={openIntake}><Plus size={15} /> Admit a patient</Button>}
            >
              Admit a patient to watch the case move plate by plate through all sixteen agents. A full journey takes 30–90 seconds of real inference.
            </Empty>
          </Plate>
        ) : active.map((c) => <CaseRail key={c.case_id} c={c} />)}
      </section>

      <Plate className="overflow-hidden">
        <PlateHead fig="Fig. 1" title="Agent orchestration" note="The real LangGraph topology. Hover a plate for its role and live status." right={<Gateway />} />
        <div className="p-3 sm:p-4"><OrchestrationFigure /></div>
      </Plate>

      <Handoffs />

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Errors />
        <Memory />
      </div>

      <CostAndLoad />
    </div>
  )
}
