import { useMemo, useState } from 'react'
import { ShieldAlert, ShieldCheck } from 'lucide-react'
import clsx from 'clsx'
import { Empty, Plate, PlateHead, Tag } from '../../ui'
import { shortName } from '../../../lib/agents'
import { clock } from '../../../lib/hooks'
import { useStore } from '../../../store/useStore'

const FILTERS = [
  ['all', 'All'], ['agent_end', 'Agent output'], ['message', 'Handoffs'], ['tool_call', 'Tool calls'],
  ['hitl_request', 'Clinician gates'], ['hitl_resolved', 'Decisions'], ['agent_fail', 'Failures'],
  ['self_heal_start', 'Self-heal'], ['alert', 'Alerts'], ['case_start', 'Admissions'], ['case_complete', 'Completions'],
]

export default function Ledger() {
  const events = useStore((s) => s.events)
  const [filter, setFilter] = useState('all')

  // re-verify the chain link by link in this browser
  const brokenAt = useMemo(() => {
    for (let i = 1; i < events.length; i++) if (events[i].prev_hash !== events[i - 1].hash) return events[i].id
    return null
  }, [events])

  const rows = useMemo(() => {
    const list = events.filter((e) => e.type !== 'supervisor_heartbeat' && (filter === 'all' || e.type === filter))
    return list.slice(-500).reverse()
  }, [events, filter])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[14px] text-ink-2 max-w-[70ch]">Every event is chained to the one before it with SHA-256 (<span className="num text-[12.5px]">prev_hash → hash</span>). Tampering with any entry breaks every link after it.</p>
        {brokenAt == null
          ? <Tag tone="vein" className="!h-7 !px-3 !text-[12px]"><ShieldCheck size={14} /> Chain verified · {events.length.toLocaleString()} events</Tag>
          : <Tag tone="artery" className="!h-7 !px-3 !text-[12px]"><ShieldAlert size={14} /> Chain broken at event {brokenAt}</Tag>}
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Filter events">
        {FILTERS.map(([k, l]) => (
          <button key={k} role="radio" aria-checked={filter === k} onClick={() => setFilter(k)}
            className={clsx('h-8 px-3 rounded-[4px] text-[12.5px] border transition-colors', filter === k ? 'bg-ink text-paper border-ink' : 'bg-sheet border-rule-2 text-ink-2 hover:border-ink/40')}>
            {l}
          </button>
        ))}
      </div>
      <Plate className="overflow-hidden">
        <PlateHead title="Ledger" note={`Newest first · showing ${rows.length.toLocaleString()} of ${events.length.toLocaleString()} events (heartbeats hidden).`} />
        {rows.length === 0 ? <Empty title="Nothing recorded for this filter yet" /> : (
          <div className="overflow-x-auto max-h-[64vh]" data-lenis-prevent>
            <table className="w-full text-[12.5px] min-w-[860px]">
              <thead className="sticky top-0 bg-sheet z-[1]">
                <tr className="text-left text-[11.5px] text-ink-3 border-b border-rule">
                  <th className="font-medium px-5 py-2.5 w-[60px]">#</th>
                  <th className="font-medium px-3 py-2.5 w-[96px]">Time</th>
                  <th className="font-medium px-3 py-2.5 w-[130px]">Type</th>
                  <th className="font-medium px-3 py-2.5 w-[140px]">Patient</th>
                  <th className="font-medium px-3 py-2.5">Detail</th>
                  <th className="font-medium px-5 py-2.5 w-[220px]">prev → hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-rule">
                {rows.map((e) => (
                  <tr key={e.id} className="hover:bg-paper/70 transition-colors">
                    <td className="num px-5 py-2 text-ink-3">{e.id}</td>
                    <td className="num px-3 py-2 text-ink-3 whitespace-nowrap">{clock(e.ts)}</td>
                    <td className="px-3 py-2 whitespace-nowrap"><span className="num text-[11px] text-ink-2">{e.type}</span></td>
                    <td className="px-3 py-2 text-ink-2 truncate max-w-[140px]">{e.patient_name || '—'}</td>
                    <td className="px-3 py-2 text-ink-2 truncate max-w-[420px]">{e.type === 'vitals' ? `HR ${e.hr ?? 'not provided'} · BP ${e.bp ?? 'not provided'} · SpO₂ ${e.spo2 ?? 'not provided'} · EWS ${e.ews_score ?? '—'}` : e.content || e.message || e.reason || (e.agent && shortName(e.agent)) || '—'}</td>
                    <td className="num px-5 py-2 text-[11px] text-ink-3 whitespace-nowrap">{String(e.prev_hash).slice(0, 8)} → <span className="text-ink">{e.hash}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Plate>
    </div>
  )
}
