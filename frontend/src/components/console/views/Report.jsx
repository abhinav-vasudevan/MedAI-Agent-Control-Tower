import { useMemo, useState } from 'react'
import { Printer } from 'lucide-react'
import { Button, Empty, Plate, Rich } from '../../ui'
import { CasePicker } from '../CasePicker'
import { PLATE_BY_NAME, CHECKPOINT_LABEL } from '../../../lib/agents'
import { clock } from '../../../lib/hooks'
import { useStore, useRecentCases } from '../../../store/useStore'

const SKIP = new Set(['supervisor_heartbeat', 'vitals', 'tool_call'])

function Section({ title, children }) {
  return (
    <section className="mt-9 break-inside-avoid-page">
      <h2 className="text-[13px] font-semibold text-ink border-b border-ink pb-1.5 mb-4">{title}</h2>
      {children}
    </section>
  )
}

export default function Report() {
  const cases = useRecentCases()
  const events = useStore((s) => s.events)
  const [sel, setSel] = useState(null)
  const caseId = sel || cases[0]?.case_id
  const info = cases.find((c) => c.case_id === caseId)

  const r = useMemo(() => {
    const ev = events.filter((e) => e.case_id === caseId && !SKIP.has(e.type)).sort((a, b) => a.ts - b.ts)
    // Triage/Diagnosis emit a raw step then a readable "annotation" carrying
    // the same real metering: keep the readable one, count it once.
    const journey = []
    for (const e of ev) {
      if (e.type !== 'agent_end') continue
      if (e.extra?.annotation && journey.length && journey.at(-1).agent === e.agent) journey[journey.length - 1] = e
      else if (!e.extra?.annotation) journey.push(e)
    }
    const mem = ev.filter((e) => e.type === 'memory')
    return {
      ev, journey,
      hitl: ev.filter((e) => e.type === 'hitl_resolved'),
      heals: ev.filter((e) => e.type === 'self_heal_start' || e.type === 'agent_fail'),
      alerts: ev.filter((e) => e.type === 'alert'),
      lastMem: mem.at(-1),
      ltm: mem.filter((e) => e.summarized_into_ltm),
      start: ev.find((e) => e.type === 'case_start'),
      done: ev.find((e) => e.type === 'case_complete'),
      totals: journey.reduce((a, e) => ({
        latency: a.latency + (e.latency_ms || 0), tin: a.tin + (e.tokens_in || 0), tout: a.tout + (e.tokens_out || 0),
        calls: a.calls + (e.llm_backed ? 1 : 0), degraded: a.degraded + (e.degraded ? 1 : 0),
      }), { latency: 0, tin: 0, tout: 0, calls: 0, degraded: 0 }),
    }
  }, [events, caseId])

  if (!cases.length) return <Plate><Empty title="No cases yet">A full, printable ambulance-to-follow-up report is generated for every case.</Empty></Plate>

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
      <div className="no-print flex flex-col gap-3 lg:sticky lg:top-28">
        <CasePicker cases={cases} selected={caseId} onSelect={setSel} />
        {info && <Button variant="ink" onClick={() => window.print()}><Printer size={15} /> Print or save as PDF</Button>}
      </div>

      {info && (
        <Plate as="article" className="px-6 sm:px-12 py-10 max-w-[880px] print:shadow-none print:border-0 print:p-0">
          <header className="flex flex-wrap items-start justify-between gap-4 pb-6 border-b border-rule">
            <div>
              <p className="num text-[11px] text-ink-3">{info.case_id}</p>
              <h1 className="font-display text-[2.2rem] leading-tight font-semibold mt-1">{info.patient_name}</h1>
              <p className="text-[13px] text-ink-2 mt-1.5">
                {info.esi_level ? `ESI ${info.esi_level}` : 'ESI pending'} · {info.department || 'Department pending'} · {info.status === 'completed' ? 'Completed' : 'In progress'}
              </p>
              {r.start && <p className="text-[12.5px] text-ink-3 mt-1">Admitted {new Date(r.start.ts * 1000).toLocaleString()}: “{r.start.chief_complaint}”</p>}
            </div>
            <div className="text-right text-[11.5px] text-ink-3">
              <p className="font-display text-[15px] font-semibold text-ink">MED<span className="text-artery">_</span>AI</p>
              <p>Case report</p>
            </div>
          </header>

          <Section title="Measured totals">
            <dl className="grid grid-cols-2 sm:grid-cols-5 gap-y-3 gap-x-6">
              {[['Total latency', `${(r.totals.latency / 1000).toFixed(1)} s`], ['Model calls', r.totals.calls], ['Tokens in', r.totals.tin.toLocaleString()],
                ['Tokens out', r.totals.tout.toLocaleString()], ['Degraded calls', r.totals.degraded]].map(([k, v]) => (
                <div key={k}><dt className="text-[11.5px] text-ink-3">{k}</dt><dd className="num text-[18px] font-medium mt-0.5" style={k === 'Degraded calls' && v ? { color: 'var(--color-ochre-ink)' } : undefined}>{v}</dd></div>
              ))}
            </dl>
          </Section>

          <Section title="Journey, plate by plate">
            <ol className="flex flex-col">
              {r.journey.map((e) => {
                const p = PLATE_BY_NAME[e.agent]
                return (
                  <li key={e.id} className="grid grid-cols-[44px_1fr] gap-3 py-3 border-b border-rule last:border-0 break-inside-avoid">
                    <span className={`num text-[12px] pt-0.5 ${p?.human ? 'text-artery' : 'text-ink-3'}`}>{p?.numeral || '·'}</span>
                    <div>
                      <p className="text-[13.5px] font-semibold text-ink">
                        {e.agent}
                        <span className="num font-normal text-[11px] text-ink-3 ml-2">
                          {e.llm_backed ? `model${e.model ? ` ${e.model}` : ''}` : 'lookup'}{e.latency_ms ? ` · ${e.latency_ms} ms` : ''}{(e.tokens_in || e.tokens_out) ? ` · ${e.tokens_in}+${e.tokens_out} tok` : ''}
                        </span>
                        {e.degraded && <span className="ml-2 text-[11px] text-ochre-ink">degraded</span>}
                      </p>
                      <p className="mt-1 text-[13px] leading-relaxed text-ink-2"><Rich text={e.content} /></p>
                    </div>
                  </li>
                )
              })}
              {!r.journey.length && <p className="text-[13px] text-ink-3">No completed steps yet.</p>}
            </ol>
          </Section>

          {r.hitl.length > 0 && (
            <Section title="Clinician decisions">
              <ul className="flex flex-col gap-2">
                {r.hitl.map((e) => (
                  <li key={e.id} className="text-[13px] text-ink-2">
                    <span className="font-semibold text-ink">{CHECKPOINT_LABEL[e.checkpoint] || e.checkpoint}</span>: {e.decision?.action?.toUpperCase()}
                    {e.decision?.note ? `, “${e.decision.note}”` : ''} <span className="num text-[11px] text-ink-3">{clock(e.ts)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {(r.heals.length > 0 || r.alerts.length > 0) && (
            <Section title="Self-healing and alerts">
              <ul className="flex flex-col gap-1.5 text-[12.5px]">
                {r.heals.map((e) => <li key={e.id} className="text-ochre-ink">{e.agent}: {e.reason}</li>)}
                {r.alerts.map((e) => <li key={e.id} className="text-artery">{e.agent}: {e.message}</li>)}
              </ul>
            </Section>
          )}

          {r.lastMem && (
            <Section title="Memory">
              <p className="text-[13px] text-ink-2">
                Short-term memory ended at <span className="num">{r.lastMem.stm_size}/{r.lastMem.stm_limit}</span> turns; {r.ltm.length} turn{r.ltm.length === 1 ? '' : 's'} summarised into SQLite long-term memory. Every agent read this shared window before reasoning.
              </p>
              {r.ltm.map((e) => <p key={e.id} className="mt-2 text-[12.5px] text-ink-3"><span className="num">{clock(e.ts)}</span> {e.summarized_into_ltm}</p>)}
            </Section>
          )}

          <Section title="Audit integrity">
            <p className="num text-[12px] text-ink-2">
              {r.ev.length} events, SHA-256 chained from {r.ev[0]?.hash}{r.done ? ` to ${r.done.hash}` : ' (case in progress)'}
            </p>
          </Section>

          <footer className="mt-10 pt-4 border-t border-rule text-[11px] text-ink-3 leading-relaxed">
            Generated {new Date().toLocaleString()} by MED_AI. Decision support only: every clinical output above was gated by a human clinician before acting on the patient. Not a certified diagnostic device.
          </footer>
        </Plate>
      )}
    </div>
  )
}
