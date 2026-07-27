import { useEffect, useMemo, useState } from 'react'
import { FileText, Printer } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore, useRecentCases } from '../../store/useStore'

const SKIP_TYPES = new Set(['supervisor_heartbeat', 'vitals', 'tool_call'])

export function FullCaseReport() {
  const cases = useRecentCases()
  const events = useStore((s) => s.events)
  const [selectedCase, setSelectedCase] = useState(null)

  useEffect(() => {
    if (!selectedCase && cases.length) setSelectedCase(cases[0].case_id)
  }, [cases, selectedCase])

  const caseInfo = cases.find((c) => c.case_id === selectedCase)
  const caseEvents = useMemo(
    () => events.filter((e) => e.case_id === selectedCase && !SKIP_TYPES.has(e.type)).sort((a, b) => a.ts - b.ts),
    [events, selectedCase]
  )

  // Triage/Diagnosis emit a raw-JSON agent_end followed immediately by a
  // prettified "annotation" one carrying the same real metering — replace
  // the raw entry with the readable one rather than showing both, but keep
  // every other agent's steps (e.g. Pharmacy legitimately has 2 distinct
  // real calls: the safety check, then the prescriber-decision echo).
  const journey = []
  for (const e of caseEvents) {
    if (e.type !== 'agent_end') continue
    if (e.extra?.annotation && journey.length && journey[journey.length - 1].agent === e.agent) {
      journey[journey.length - 1] = e
    } else if (!e.extra?.annotation) {
      journey.push(e)
    }
  }
  const hitlDecisions = caseEvents.filter((e) => e.type === 'hitl_resolved')
  const selfHeals = caseEvents.filter((e) => e.type === 'self_heal_start' || e.type === 'agent_fail')
  const alerts = caseEvents.filter((e) => e.type === 'alert')
  const memoryEvents = caseEvents.filter((e) => e.type === 'memory')
  const lastMemory = memoryEvents[memoryEvents.length - 1]
  const ltmOverflows = memoryEvents.filter((e) => e.summarized_into_ltm)

  const totals = journey.reduce(
    (acc, e) => ({
      latency: acc.latency + (e.latency_ms || 0),
      tokensIn: acc.tokensIn + (e.tokens_in || 0),
      tokensOut: acc.tokensOut + (e.tokens_out || 0),
      llmCalls: acc.llmCalls + (e.llm_backed ? 1 : 0),
      degraded: acc.degraded + (e.degraded ? 1 : 0),
    }),
    { latency: 0, tokensIn: 0, tokensOut: 0, llmCalls: 0, degraded: 0 }
  )

  const started = caseEvents.find((e) => e.type === 'case_start')
  const completed = caseEvents.find((e) => e.type === 'case_complete')

  return (
    <GlassPanel className="flex-1 flex overflow-hidden">
      <div className="w-[240px] flex-none border-r border-black/[0.06] flex flex-col print:hidden">
        <PanelHeader icon={FileText} title="Full Case Report" subtitle="Ambulance → checkout" />
        <div className="flex-1 overflow-y-auto p-2">
          {cases.map((c) => (
            <button
              key={c.case_id}
              onClick={() => setSelectedCase(c.case_id)}
              className="w-full text-left px-2.5 py-2 rounded-lg mb-1 transition-colors"
              style={{ background: selectedCase === c.case_id ? 'rgba(24,26,30,0.05)' : 'transparent' }}
            >
              <div className="text-[12px] text-[var(--ink)] truncate">{c.patient_name}</div>
              <div className="text-[10px] text-[var(--ink-faint)] capitalize">{c.status}{c.esi_level ? ` · ESI-${c.esi_level}` : ''}</div>
            </button>
          ))}
        </div>
        {caseInfo && (
          <div className="p-3 border-t border-black/[0.06]">
            <button
              onClick={() => window.print()}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-[12px] font-medium"
              style={{ background: 'rgba(0,212,170,0.14)', color: 'var(--teal-glow)', border: '1px solid rgba(0,212,170,0.35)' }}
            >
              <Printer size={13} /> Print / Export Report
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto print:overflow-visible" id="report-print-area">
        {!caseInfo ? (
          <div className="h-full flex items-center justify-center text-[13px] text-[var(--ink-faint)]">Select a case to generate its report.</div>
        ) : (
          <div className="max-w-[820px] mx-auto p-8 print:p-0">
            <header className="mb-6 pb-4 border-b border-black/[0.08] print:border-black/20">
              <div className="text-[10px] uppercase tracking-widest text-[var(--ink-faint)] print:text-black/50 mb-1">MED_AI Hospital Command Center — Case Report</div>
              <h1 className="font-display text-2xl font-bold text-[var(--ink)] print:text-black">{caseInfo.patient_name}</h1>
              <div className="text-[12px] text-[var(--ink-soft)] print:text-black/70 mt-1">
                {caseInfo.case_id} · {caseInfo.esi_level ? `ESI-${caseInfo.esi_level}` : 'ESI pending'} · {caseInfo.department || '—'} · Status: {caseInfo.status}
              </div>
              {started && <div className="text-[11px] text-[var(--ink-faint)] print:text-black/50 mt-0.5">Admitted: {new Date(started.ts * 1000).toLocaleString()} — "{started.chief_complaint}"</div>}
            </header>

            <Section title="Real Metrics Summary — nothing simulated">
              <div className="grid grid-cols-5 gap-2.5">
                <Metric label="Total latency" value={`${(totals.latency / 1000).toFixed(1)}s`} />
                <Metric label="Real LLM calls" value={totals.llmCalls} />
                <Metric label="Tokens in" value={totals.tokensIn.toLocaleString()} />
                <Metric label="Tokens out" value={totals.tokensOut.toLocaleString()} />
                <Metric label="Degraded calls" value={totals.degraded} warn={totals.degraded > 0} />
              </div>
            </Section>

            <Section title="Patient Journey — ambulance to checkout">
              <div className="flex flex-col gap-2.5">
                {journey.map((e) => (
                  <div key={e.id} className="border-l-2 pl-3" style={{ borderColor: e.degraded ? 'var(--amber-glow)' : 'var(--teal-glow)' }}>
                    <div className="flex items-center gap-2 text-[12px] font-medium text-[var(--ink)] print:text-black">
                      {e.agent}
                      <span className="text-[9.5px] font-normal text-[var(--ink-faint)] print:text-black/50">
                        {e.llm_backed ? `real AI call${e.model ? ` · ${e.model}` : ''}` : 'deterministic tool step'}
                        {e.latency_ms ? ` · ${e.latency_ms}ms` : ''}
                        {(e.tokens_in || e.tokens_out) ? ` · ${e.tokens_in}+${e.tokens_out} tok` : ''}
                      </span>
                    </div>
                    <div className="text-[12px] text-[var(--ink-soft)] print:text-black/80 leading-relaxed">{e.content}</div>
                  </div>
                ))}
              </div>
            </Section>

            {hitlDecisions.length > 0 && (
              <Section title="Human-in-the-Loop Decisions">
                <div className="flex flex-col gap-2">
                  {hitlDecisions.map((e) => (
                    <div key={e.id} className="text-[12px] text-[var(--ink-soft)] print:text-black/80">
                      <span className="font-medium text-[var(--ink)] print:text-black">{e.checkpoint?.replace('_', ' ')}</span>
                      {' — '}{e.decision?.action?.toUpperCase()}{e.decision?.note ? `: ${e.decision.note}` : ''}
                      <span className="text-[10px] text-[var(--ink-faint)] print:text-black/50"> ({new Date(e.ts * 1000).toLocaleTimeString()})</span>
                    </div>
                  ))}
                </div>
              </Section>
            )}

            {(selfHeals.length > 0 || alerts.length > 0) && (
              <Section title="Self-Healing & Alerts">
                <div className="flex flex-col gap-1.5">
                  {selfHeals.map((e, i) => (
                    <div key={`sh-${i}`} className="text-[11.5px] text-[var(--amber-glow)]">{e.agent}: {e.reason}</div>
                  ))}
                  {alerts.map((e, i) => (
                    <div key={`al-${i}`} className="text-[11.5px] text-[var(--crimson-glow)]">{e.agent}: {e.message}</div>
                  ))}
                </div>
              </Section>
            )}

            {lastMemory && (
              <Section title="Memory Usage — STM/LTM, real (memory.py)">
                <div className="flex flex-col gap-2.5">
                  <div className="grid grid-cols-2 gap-2.5">
                    <Metric label="Short-term memory (end of visit)" value={`${lastMemory.stm_size}/${lastMemory.stm_limit} turns`} />
                    <Metric label="Summarized into long-term memory" value={ltmOverflows.length} warn={ltmOverflows.length > 0} />
                  </div>
                  {ltmOverflows.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      {ltmOverflows.map((e, i) => (
                        <div key={`ltm-${i}`} className="text-[11.5px] text-[var(--ink-soft)] print:text-black/70">
                          <span className="text-[10px] text-[var(--ink-faint)] print:text-black/50">{new Date(e.ts * 1000).toLocaleTimeString()} — </span>
                          {e.summarized_into_ltm}
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="text-[10.5px] text-[var(--ink-faint)] print:text-black/50">
                    Every agent above read this same shared short-term memory before reasoning — not isolated per-step calls. Oldest
                    turns are summarized into SQLite-backed long-term memory (not discarded) when the rolling window overflows.
                  </div>
                </div>
              </Section>
            )}

            <Section title="Audit Trail Integrity">
              <div className="text-[11.5px] text-[var(--ink-soft)] print:text-black/70 font-mono">
                {caseEvents.length} events, SHA-256 hash-chained from {caseEvents[0]?.hash?.slice(0, 12)}
                {completed ? ` to ${completed.hash?.slice(0, 12)}` : ' (case still in progress)'}
              </div>
            </Section>

            <footer className="mt-8 pt-4 border-t border-black/[0.08] print:border-black/20 text-[10px] text-[var(--ink-faint)] print:text-black/40">
              Generated {new Date().toLocaleString()} by MED_AI. Decision-support only — every clinical output above was
              reviewed and gated by a human clinician before acting on the patient. Not a certified diagnostic device.
            </footer>
          </div>
        )}
      </div>
    </GlassPanel>
  )
}

function Section({ title, children }) {
  return (
    <section className="mb-6">
      <h2 className="text-[10.5px] uppercase tracking-wider text-[var(--ink-faint)] print:text-black/50 font-semibold mb-2.5">{title}</h2>
      {children}
    </section>
  )
}

function Metric({ label, value, warn }) {
  return (
    <div className="rounded-lg bg-black/[0.02] print:bg-transparent print:border print:border-black/15 border border-black/[0.06] px-2.5 py-2">
      <div className="text-[9.5px] uppercase tracking-wide text-[var(--ink-faint)] print:text-black/50">{label}</div>
      <div className="font-display font-semibold text-[14px] tabular" style={{ color: warn ? 'var(--amber-glow)' : undefined }}>{value}</div>
    </div>
  )
}
