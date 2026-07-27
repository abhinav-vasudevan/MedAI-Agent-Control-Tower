import { useState } from 'react'
import {
  Hospital, Network, Cpu, ShieldAlert, UserCheck, History, FileText, BarChart3, UserPlus, ScrollText,
} from 'lucide-react'
import { FeatureCard, PulseBadge } from '../common/FeatureCard'
import { PatientIntakeModal } from './PatientIntakeModal'
import { AlertsTicker } from './AlertsTicker'
import { QueueWidget } from './QueueWidget'
import { ErrorsBox } from './ErrorsBox'
import { AgentOrchestrationFlow } from './AgentOrchestrationFlow'
import { CostEstimator } from './CostEstimator'
import { SystemMeters } from './SystemMeters'
import { MemoryPanel } from './MemoryPanel'
import { AgentStats3D } from '../three/AgentStats3D'
import {
  useStore, useActiveCases, useBedTotals, useAgentsHealthy, useRecentCases,
} from '../../store/useStore'
import { statusMeta } from '../../lib/status'

const CARD_TONE = {
  twin: 'teal', constellation: 'blue', mri: 'violet', selfheal: 'amber',
  hitl: 'crimson', replay: 'blue', audit: 'teal', analytics: 'violet', report: 'blue',
}

export function Dashboard({ onOpen }) {
  const activeCases = useActiveCases()
  const beds = useBedTotals()
  const agents = useAgentsHealthy()
  const agentsLive = useStore((s) => s.agentsLive)
  const agentsRoster = useStore((s) => s.agentsRoster)
  const hitlQueue = useStore((s) => s.hitlQueue)
  const selfHealLog = useStore((s) => s.selfHealLog)
  const events = useStore((s) => s.events)
  const recentCases = useRecentCases()
  const totalTokens = useStore((s) => s.totals.tokens)
  const avgLatency = useStore((s) => (s.totals.latencyCount ? Math.round(s.totals.latencyMsSum / s.totals.latencyCount) : 0))
  const completedCases = recentCases.filter((c) => c.status === 'completed')

  const lastActiveAgent = [...agentsRoster]
    .map((a) => ({ ...a, live: agentsLive[a.name] }))
    .filter((a) => a.live?.updated_at)
    .sort((a, b) => (b.live.updated_at || 0) - (a.live.updated_at || 0))[0]

  const lastHeal = selfHealLog[selfHealLog.length - 1]
  const [intakeOpen, setIntakeOpen] = useState(false)

  return (
    <div className="flex flex-col gap-4">
      <button
        onClick={() => setIntakeOpen(true)}
        className="w-full flex items-center justify-center gap-2.5 px-4 py-4 rounded-2xl font-semibold text-[14px] glass"
        style={{ background: 'rgba(0,212,170,0.12)', color: 'var(--teal-glow)', border: '1px solid rgba(0,212,170,0.4)' }}
      >
        <UserPlus size={18} />
        Admit a Patient — real intake, real 14-agent AI pipeline
      </button>

      <PatientIntakeModal open={intakeOpen} onClose={() => setIntakeOpen(false)} />

      <AlertsTicker />

      {/* Always the first thing below the ticker — the live orchestration
          flow is the most important real-time view in the app. */}
      <AgentOrchestrationFlow />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <FeatureCard layoutId="card-twin" icon={Hospital} title="Live Hospital Twin" tone={CARD_TONE.twin} onClick={() => onOpen('twin')}
          badge={activeCases.length > 0 && <PulseBadge tone="teal">{activeCases.length} in transit</PulseBadge>}>
          <div className="flex items-baseline gap-1.5 text-[12.5px] text-[var(--ink-soft)] whitespace-nowrap">
            <span className="font-display font-bold text-[15px] text-[var(--ink)] tabular">{beds.occupied}/{beds.capacity}</span>
            beds occupied · {activeCases.length} active case{activeCases.length === 1 ? '' : 's'}
          </div>
        </FeatureCard>

        <FeatureCard layoutId="card-constellation" icon={Network} title="Agent Constellation" tone={CARD_TONE.constellation} onClick={() => onOpen('constellation')}
          badge={agents.healthy < agents.total && <PulseBadge tone="amber">watching</PulseBadge>}>
          <div className="flex flex-wrap gap-1.5">
            {agentsRoster.slice(0, 15).map((a) => {
              const m = statusMeta(agentsLive[a.name]?.status || 'idle')
              return <span key={a.id} className="w-2.5 h-2.5 rounded-full" style={{ background: m.color, boxShadow: `0 0 6px ${m.glow}` }} />
            })}
          </div>
          <div className="text-[11px] text-[var(--ink-soft)]">{agents.healthy}/{agents.total} agents healthy</div>
        </FeatureCard>

        <FeatureCard layoutId="card-mri" icon={Cpu} title="Agent MRI" tone={CARD_TONE.mri} onClick={() => onOpen('mri')}>
          {lastActiveAgent ? (
            <div>
              <div className="text-[13px] font-medium text-[var(--ink)] truncate">{lastActiveAgent.name}</div>
              <div className="text-[11px] text-[var(--ink-soft)] capitalize">{lastActiveAgent.live?.status} · {lastActiveAgent.live?.phase?.replace('_', ' ')}</div>
            </div>
          ) : (
            <div className="text-[11px] text-[var(--ink-faint)]">No agent activity yet — admit a patient to begin.</div>
          )}
        </FeatureCard>

        <FeatureCard layoutId="card-selfheal" icon={ShieldAlert} title="Self-Healing Monitor" tone={CARD_TONE.selfheal} onClick={() => onOpen('selfheal')}
          badge={lastHeal?.type === 'self_heal_start' && <PulseBadge tone="amber">healing</PulseBadge>}>
          <div className="font-display text-2xl font-bold tabular">{selfHealLog.filter((e) => e.type === 'self_heal_resolved').length}</div>
          <div className="text-[10.5px] text-[var(--ink-faint)] uppercase tracking-wide">Real auto-recoveries this session</div>
        </FeatureCard>

        <FeatureCard layoutId="card-hitl" icon={UserCheck} title="HITL Review Queue" tone={CARD_TONE.hitl} onClick={() => onOpen('hitl')}
          badge={hitlQueue.length > 0 && <PulseBadge tone="crimson">{hitlQueue.length} waiting</PulseBadge>}>
          <div className="font-display text-2xl font-bold tabular">{hitlQueue.length}</div>
          <div className="text-[10.5px] text-[var(--ink-faint)] uppercase tracking-wide">Pending clinician approval</div>
        </FeatureCard>

        <FeatureCard layoutId="card-replay" icon={History} title="Case Replay" tone={CARD_TONE.replay} onClick={() => onOpen('replay')}>
          <div className="font-display text-2xl font-bold tabular">{completedCases.length}</div>
          <div className="text-[10.5px] text-[var(--ink-faint)] uppercase tracking-wide">Completed journeys to scrub</div>
        </FeatureCard>

        <FeatureCard layoutId="card-audit" icon={FileText} title="Audit Ledger" tone={CARD_TONE.audit} onClick={() => onOpen('audit')}>
          <div className="font-display text-2xl font-bold tabular">{events.length}</div>
          <div className="text-[10.5px] text-[var(--ink-faint)] uppercase tracking-wide">Hash-chained events recorded</div>
        </FeatureCard>

        <FeatureCard layoutId="card-analytics" icon={BarChart3} title="Analytics" tone={CARD_TONE.analytics} onClick={() => onOpen('analytics')}>
          <div className="flex items-end justify-between">
            <div>
              <div className="font-display text-2xl font-bold tabular">{totalTokens.toLocaleString()}</div>
              <div className="text-[10.5px] text-[var(--ink-faint)] uppercase tracking-wide">Real tokens processed</div>
            </div>
            <div className="text-[11px] text-[var(--ink-soft)] tabular">{avgLatency}ms avg</div>
          </div>
        </FeatureCard>

        <FeatureCard icon={ScrollText} title="Full Case Report" tone={CARD_TONE.report} onClick={() => onOpen('report')}>
          <div className="font-display text-2xl font-bold tabular">{completedCases.length}</div>
          <div className="text-[10.5px] text-[var(--ink-faint)] uppercase tracking-wide">Printable, ambulance to checkout</div>
        </FeatureCard>
      </div>

      <div className="pt-1 pb-0.5 flex items-center gap-2">
        <div className="h-px flex-1 bg-black/[0.06]" />
        <span className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold px-2">Full Explainability — everything below is live and real, nothing simulated</span>
        <div className="h-px flex-1 bg-black/[0.06]" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <QueueWidget />
        <ErrorsBox />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[1.4fr_1fr] gap-4">
        <CostEstimator />
        <SystemMeters />
      </div>

      <MemoryPanel />
      <AgentStats3D />
    </div>
  )
}
