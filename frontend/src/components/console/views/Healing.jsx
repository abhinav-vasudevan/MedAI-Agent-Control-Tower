import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import { Empty, Plate, PlateHead } from '../../ui'
import { shortName } from '../../../lib/agents'
import { clock } from '../../../lib/hooks'
import { useStore } from '../../../store/useStore'

const META = {
  agent_fail: { icon: AlertTriangle, color: 'var(--color-artery)', label: 'Failure detected' },
  self_heal_start: { icon: RefreshCw, color: 'var(--color-ochre-ink)', label: 'Supervisor intervening' },
  self_heal_resolved: { icon: CheckCircle2, color: 'var(--color-vein)', label: 'Recovered' },
}

export default function Healing() {
  const log = useStore((s) => s.selfHealLog)
  const recovered = log.filter((e) => e.type === 'self_heal_resolved').length
  const failures = log.filter((e) => e.type === 'agent_fail').length
  const rethinks = log.filter((e) => e.type === 'self_heal_start' && e.strategy === 'rethink').length

  return (
    <div className="flex flex-col gap-6">
      <dl className="grid grid-cols-1 sm:grid-cols-3 border-t border-rule">
        {[['Real failures', failures, 'var(--color-artery)'], ['Recoveries', recovered, 'var(--color-vein)'], ['Clinician-driven rethinks', rethinks, 'var(--color-ochre-ink)']].map(([k, v, c]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 py-4 border-b border-rule sm:pr-8">
            <dt className="text-[14px] text-ink-2">{k}</dt>
            <dd className="num text-[24px] font-medium" style={{ color: v ? c : 'var(--color-ink-3)' }}>{v}</dd>
          </div>
        ))}
      </dl>
      <Plate>
        <PlateHead title="Supervisor log" note="Each retry is a real Supervisor model call; each rethink is a clinician rejection being reasoned through." />
        {log.length === 0 ? (
          <Empty title="All agents nominal">No self-healing events yet this session. Failures here are real exceptions, never simulated.</Empty>
        ) : (
          <ol className="relative px-5 py-4">
            <span className="absolute left-[31px] top-6 bottom-6 w-px bg-rule-2" aria-hidden="true" />
            {[...log].reverse().map((e, i) => {
              const m = META[e.type]
              const Icon = m.icon
              return (
                <li key={e.id || i} className="relative grid grid-cols-[24px_1fr_auto] gap-4 py-2.5 items-start">
                  <span className="relative z-[1] w-6 h-6 rounded-[4px] bg-sheet border flex items-center justify-center" style={{ borderColor: m.color }}>
                    <Icon size={13} style={{ color: m.color }} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13.5px] text-ink">
                      <span className="font-semibold">{shortName(e.agent)}</span>
                      <span style={{ color: m.color }}> · {e.strategy === 'rethink' ? 'Rethinking after clinician rejection' : m.label}</span>
                      {e.attempt ? <span className="text-ink-3"> · attempt {e.attempt}</span> : null}
                      {e.attempts ? <span className="text-ink-3"> · after {e.attempts} attempt{e.attempts > 1 ? 's' : ''}</span> : null}
                    </p>
                    {e.reason && <p className="num text-[11.5px] text-ink-3 mt-0.5 break-words">{e.reason}</p>}
                  </div>
                  <span className="num text-[11px] text-ink-3 mt-1">{clock(e.ts)}</span>
                </li>
              )
            })}
          </ol>
        )}
      </Plate>
    </div>
  )
}
