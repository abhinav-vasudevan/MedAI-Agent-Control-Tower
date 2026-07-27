import { ShieldAlert, AlertTriangle, RefreshCw, CheckCircle2 } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'

const EVENT_META = {
  agent_fail: { icon: AlertTriangle, color: 'var(--crimson-glow)', label: 'Failure detected' },
  self_heal_start: { icon: RefreshCw, color: 'var(--amber-glow)', label: 'Supervisor retrying' },
  self_heal_resolved: { icon: CheckCircle2, color: 'var(--teal-glow)', label: 'Recovered' },
}

export function SelfHealView() {
  const log = useStore((s) => s.selfHealLog)
  const resolved = log.filter((e) => e.type === 'self_heal_resolved').length
  const failures = log.filter((e) => e.type === 'agent_fail').length

  return (
    <GlassPanel className="flex-1 flex flex-col overflow-hidden">
      <PanelHeader
        icon={ShieldAlert}
        title="Self-Healing Monitor"
        subtitle="Supervisor Agent — transient failure detection, retry & recovery"
        right={
          <div className="flex items-center gap-3 text-[11px] text-[var(--ink-soft)]">
            <span><span className="tabular font-semibold text-[var(--teal-glow)]">{resolved}</span> recovered</span>
            <span><span className="tabular font-semibold text-[var(--crimson-glow)]">{failures}</span> total failures</span>
          </div>
        }
      />
      <div className="flex-1 overflow-y-auto p-4">
        {log.length === 0 && (
          <div className="h-full flex items-center justify-center text-[13px] text-[var(--ink-faint)]">
            All agents nominal — no self-healing events yet this session.
          </div>
        )}
        <div className="flex flex-col gap-2">
          {[...log].reverse().map((ev, i) => {
            const meta = EVENT_META[ev.type]
            const Icon = meta.icon
            return (
              <div key={ev.id || i} className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl border border-black/[0.06] bg-black/[0.015]">
                <Icon size={14} style={{ color: meta.color }} className="flex-none" />
                <div className="flex-1 min-w-0">
                  <div className="text-[12px] text-[var(--ink)]">
                    <span className="font-medium">{ev.agent}</span> — {meta.label}
                    {ev.attempt ? <span className="text-[var(--ink-faint)]"> (attempt {ev.attempt})</span> : null}
                    {ev.attempts ? <span className="text-[var(--ink-faint)]"> after {ev.attempts} attempt{ev.attempts > 1 ? 's' : ''}</span> : null}
                  </div>
                  {ev.reason && <div className="text-[11px] text-[var(--ink-faint)] truncate">{ev.reason}</div>}
                </div>
                <div className="text-[10px] text-[var(--ink-faint)] tabular flex-none">{new Date(ev.ts * 1000).toLocaleTimeString()}</div>
              </div>
            )
          })}
        </div>
      </div>
    </GlassPanel>
  )
}
