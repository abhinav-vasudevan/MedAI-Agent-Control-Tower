import { AlertOctagon, RefreshCw, CheckCircle2, ShieldCheck } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'

const KIND = {
  agent_fail: { icon: AlertOctagon, color: 'var(--crimson-glow)', label: 'Real failure' },
  self_heal_start: { icon: RefreshCw, color: 'var(--amber-glow)', label: 'Retrying' },
  self_heal_resolved: { icon: CheckCircle2, color: 'var(--teal-glow)', label: 'Recovered' },
}

export function ErrorsBox() {
  const log = useStore((s) => s.selfHealLog)
  const recent = [...log].reverse().slice(0, 8)
  const failureCount = log.filter((e) => e.type === 'agent_fail').length

  return (
    <GlassPanel className="p-0 overflow-hidden">
      <PanelHeader
        icon={AlertOctagon}
        title="System Errors — what actually went wrong"
        subtitle="Real exceptions from the model/tool calls, not simulated"
        right={
          failureCount === 0 ? (
            <span className="flex items-center gap-1.5 text-[11px] text-[var(--teal-glow)]">
              <ShieldCheck size={13} /> No failures this session
            </span>
          ) : (
            <span className="text-[11px] text-[var(--crimson-glow)] tabular">{failureCount} real failure{failureCount === 1 ? '' : 's'}</span>
          )
        }
      />
      <div className="p-3 flex flex-col gap-1.5 max-h-[220px] overflow-y-auto">
        {recent.length === 0 && (
          <div className="text-[12px] text-[var(--ink-faint)] px-2 py-4 text-center">All agents nominal.</div>
        )}
        {recent.map((ev, i) => {
          const meta = KIND[ev.type]
          const Icon = meta.icon
          return (
            <div key={ev.id || i} className="flex items-start gap-2.5 px-3 py-2 rounded-lg bg-black/[0.025] border border-black/[0.06]">
              <Icon size={13} style={{ color: meta.color }} className="flex-none mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-[11.5px] text-[var(--ink)]">
                  <span className="font-medium">{ev.agent}</span>
                  <span className="text-[var(--ink-faint)]"> — {meta.label}{ev.attempt ? ` (attempt ${ev.attempt})` : ''}</span>
                </div>
                {ev.reason && <div className="text-[10.5px] text-[var(--ink-faint)] truncate font-mono">{ev.reason}</div>}
              </div>
              <span className="text-[9.5px] text-[var(--ink-faint)] tabular flex-none">{new Date(ev.ts * 1000).toLocaleTimeString()}</span>
            </div>
          )
        })}
      </div>
    </GlassPanel>
  )
}
