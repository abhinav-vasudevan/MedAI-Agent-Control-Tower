import { useMemo } from 'react'
import { Cpu, Clock, Coins, Repeat, Gauge, Sparkles, Wrench, TriangleAlert } from 'lucide-react'
import { AGENT_ICON } from '../common/icons'
import { statusMeta } from '../../lib/status'
import { resolveHex } from '../../lib/colors'
import { useStore } from '../../store/useStore'

const DNA_LABELS = { vision: 'Vision', reasoning: 'Reasoning', speed: 'Speed', confidence: 'Confidence', knowledge: 'Med Knowledge' }
const VISION_AGENTS = new Set(['Diagnostic Imaging Agent', 'Triage Agent'])

export function AgentMRI({ agent }) {
  const agentsLive = useStore((s) => s.agentsLive)
  const timelineByCase = useStore((s) => s.timelineByCase)
  const cases = useStore((s) => s.cases)
  const imagesByCase = useStore((s) => s.imagesByCase)

  const live = agent ? agentsLive[agent.name] : null
  const meta = statusMeta(live?.status || 'idle')
  const metaHex = resolveHex(meta.color)
  const Icon = agent ? AGENT_ICON[agent.icon] || Cpu : Cpu

  const lastRun = useMemo(() => {
    if (!agent) return null
    let best = null
    for (const list of Object.values(timelineByCase)) {
      for (const ev of list) {
        if (ev.agent === agent.name && ev.type === 'agent_end') {
          // use the monotonic event id, not ts — two emits in the same
          // tick (raw JSON + prettified annotation) can share a timestamp
          if (!best || ev.id > best.id) best = ev
        }
      }
    }
    return best
  }, [agent, timelineByCase])

  if (!agent) {
    return (
      <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--ink-faint)]">
        Select an agent from the constellation to inspect its execution.
      </div>
    )
  }

  const caseInfo = lastRun ? cases[lastRun.case_id] : null
  const caseImage = lastRun && VISION_AGENTS.has(agent.name) ? imagesByCase[lastRun.case_id] : null

  return (
    <div className="flex-1 flex flex-col gap-4 p-5 overflow-y-auto">
      <div className="flex items-center gap-3">
        <div className="w-11 h-11 rounded-xl flex items-center justify-center border" style={{ background: `${metaHex}18`, borderColor: `${metaHex}55` }}>
          <Icon size={20} style={{ color: meta.color }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display font-semibold text-[15px]">{agent.name}</div>
          <div className="text-[11px] text-[var(--ink-faint)]">{agent.department} · {agent.phase.replace('_', ' ')}</div>
        </div>
        <span className="text-[10px] px-2.5 py-1 rounded-full font-semibold capitalize" style={{ background: `${metaHex}1f`, color: meta.color, border: `1px solid ${metaHex}44` }}>
          {meta.label}
        </span>
      </div>

      {live?.reason && (live.status === 'healing' || live.status === 'failed') && (
        <div className="text-[11.5px] px-3 py-2 rounded-lg" style={{ background: 'var(--amber-pastel)', border: '1px solid rgba(166,116,14,0.3)', color: 'var(--amber-glow)' }}>
          Supervisor Agent intervening: {live.reason}
        </div>
      )}

      <div>
        <div className="text-[10.5px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-2">Agent Genome</div>
        <div className="flex flex-col gap-2">
          {Object.entries(agent.dna).map(([k, v]) => (
            <div key={k} className="flex items-center gap-2.5">
              <span className="text-[11px] text-[var(--ink-soft)] w-24 flex-none">{DNA_LABELS[k]}</span>
              <div className="flex-1 h-1.5 rounded-full bg-black/[0.06] overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${v * 10}%`, background: 'var(--violet-glow)' }} />
              </div>
              <span className="text-[10.5px] tabular text-[var(--ink-faint)] w-6 text-right">{v}/10</span>
            </div>
          ))}
        </div>
      </div>

      {lastRun ? (
        <>
          <div className="flex items-center gap-2">
            {lastRun.llm_backed ? (
              <Badge icon={Sparkles} color="var(--violet-glow)" label={lastRun.model ? `Real AI call · ${lastRun.model}` : 'Real AI call'} />
            ) : (
              <Badge icon={Wrench} color="var(--ink-faint)" label="Deterministic tool / lookup — no model call" />
            )}
            {lastRun.degraded && <Badge icon={TriangleAlert} color="var(--amber-glow)" label="Degraded — AI unavailable, used fallback" />}
          </div>

          <div className="grid grid-cols-4 gap-2.5">
            <MiniStat icon={Clock} label="Latency" value={`${lastRun.latency_ms}ms`} />
            <MiniStat icon={Gauge} label="Tokens in" value={lastRun.tokens_in || 0} />
            <MiniStat icon={Coins} label="Tokens out" value={lastRun.tokens_out || 0} />
            <MiniStat icon={Repeat} label="Retries" value={lastRun.retries || 0} />
          </div>

          {caseImage && (
            <div>
              <div className="text-[10.5px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-1.5">Analyzed image</div>
              <img src={caseImage} alt="Uploaded for analysis" className="w-full max-h-56 object-contain rounded-xl border border-black/[0.08] bg-black/[0.03]" />
            </div>
          )}

          <div>
            <div className="text-[10.5px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-1.5">
              Last output {caseInfo && `· ${caseInfo.patient_name}`}
            </div>
            <div className="text-[12.5px] leading-relaxed text-[var(--ink-soft)] bg-black/[0.02] border border-black/[0.06] rounded-xl p-3.5">
              {lastRun.content}
            </div>
          </div>
        </>
      ) : (
        <div className="text-[12px] text-[var(--ink-faint)]">No completed runs yet this session.</div>
      )}
    </div>
  )
}

function Badge({ icon: Icon, color, label }) {
  const hex = resolveHex(color)
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-medium" style={{ background: `${hex}18`, color, border: `1px solid ${hex}44` }}>
      <Icon size={11} />
      {label}
    </span>
  )
}

function MiniStat({ icon: Icon, label, value }) {
  return (
    <div className="rounded-lg bg-black/[0.02] border border-black/[0.06] px-2.5 py-2">
      <div className="flex items-center gap-1.5 text-[var(--ink-faint)] mb-0.5">
        <Icon size={11} />
        <span className="text-[9.5px] uppercase tracking-wide">{label}</span>
      </div>
      <div className="font-display font-semibold text-[13px] tabular">{value}</div>
    </div>
  )
}
