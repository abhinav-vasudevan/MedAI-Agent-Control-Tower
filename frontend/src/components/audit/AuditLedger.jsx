import { useMemo, useState } from 'react'
import { FileText, ShieldCheck, ShieldAlert } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'

const TYPE_OPTIONS = [
  'all', 'case_start', 'case_complete', 'agent_start', 'agent_end', 'agent_fail',
  'self_heal_start', 'self_heal_resolved', 'tool_call', 'message', 'hitl_request',
  'hitl_resolved', 'alert', 'bed_update',
]

export function AuditLedger() {
  const events = useStore((s) => s.events)
  const [filter, setFilter] = useState('all')

  const chainIntact = useMemo(() => {
    for (let i = 1; i < events.length; i++) {
      if (events[i].prev_hash !== events[i - 1].hash) return false
    }
    return true
  }, [events])

  const filtered = useMemo(() => {
    const list = filter === 'all' ? events : events.filter((e) => e.type === filter)
    return list.slice(-400).reverse()
  }, [events, filter])

  return (
    <GlassPanel className="flex-1 flex flex-col overflow-hidden">
      <PanelHeader
        icon={FileText}
        title="Audit Ledger"
        subtitle="Immutable, hash-chained record of every agent action"
        right={
          <div className="flex items-center gap-1.5 text-[11px]" style={{ color: chainIntact ? 'var(--teal-glow)' : 'var(--crimson-glow)' }}>
            {chainIntact ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
            {chainIntact ? 'Chain verified' : 'Chain broken'}
          </div>
        }
      />
      <div className="px-4 pt-3 flex items-center gap-1.5 flex-wrap">
        {TYPE_OPTIONS.map((t) => (
          <button
            key={t}
            onClick={() => setFilter(t)}
            className="text-[10.5px] px-2.5 py-1 rounded-full border transition-colors"
            style={{
              borderColor: filter === t ? 'var(--teal-glow)' : 'var(--line)',
              background: filter === t ? 'rgba(18,168,140,0.12)' : 'transparent',
              color: filter === t ? 'var(--teal-glow)' : 'var(--ink-faint)',
            }}
          >
            {t.replace('_', ' ')}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <table className="w-full text-[11.5px] border-separate border-spacing-y-1">
          <thead>
            <tr className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] text-left">
              <th className="font-medium px-2 py-1">Time</th>
              <th className="font-medium px-2 py-1">Type</th>
              <th className="font-medium px-2 py-1">Patient</th>
              <th className="font-medium px-2 py-1">Detail</th>
              <th className="font-medium px-2 py-1">Hash</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((ev) => (
              <tr key={ev.id} className="bg-black/[0.015] hover:bg-black/[0.04]">
                <td className="px-2 py-1.5 rounded-l-lg tabular text-[var(--ink-faint)] whitespace-nowrap">{new Date(ev.ts * 1000).toLocaleTimeString()}</td>
                <td className="px-2 py-1.5 whitespace-nowrap">
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/[0.05] text-[var(--ink-soft)]">{ev.type}</span>
                </td>
                <td className="px-2 py-1.5 whitespace-nowrap text-[var(--ink-soft)]">{ev.patient_name || '—'}</td>
                <td className="px-2 py-1.5 text-[var(--ink-soft)] max-w-[420px] truncate">{ev.content || ev.message || ev.reason || (ev.agent && `${ev.agent}${ev.phase ? ' · ' + ev.phase : ''}`) || '—'}</td>
                <td className="px-2 py-1.5 rounded-r-lg font-mono text-[10px] text-[var(--ink-faint)]">{ev.hash}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </GlassPanel>
  )
}
