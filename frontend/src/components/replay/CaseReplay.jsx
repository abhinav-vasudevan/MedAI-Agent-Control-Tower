import { useEffect, useMemo, useState } from 'react'
import { History, Play, Pause, SkipBack, SkipForward } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore, useRecentCases } from '../../store/useStore'

const SKIP_TYPES = new Set(['supervisor_heartbeat', 'vitals'])

export function CaseReplay() {
  const cases = useRecentCases()
  const events = useStore((s) => s.events)
  const [selectedCase, setSelectedCase] = useState(null)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    if (!selectedCase && cases.length) setSelectedCase(cases[0].case_id)
  }, [cases, selectedCase])

  const timeline = useMemo(
    () => events.filter((e) => e.case_id === selectedCase && !SKIP_TYPES.has(e.type)),
    [events, selectedCase]
  )

  useEffect(() => setIndex(0), [selectedCase])

  useEffect(() => {
    if (!playing) return
    if (index >= timeline.length - 1) { setPlaying(false); return }
    const t = setTimeout(() => setIndex((i) => Math.min(i + 1, timeline.length - 1)), 650)
    return () => clearTimeout(t)
  }, [playing, index, timeline.length])

  const current = timeline[index]

  return (
    <GlassPanel className="flex-1 flex overflow-hidden">
      <div className="w-[240px] flex-none border-r border-black/[0.06] flex flex-col">
        <PanelHeader icon={History} title="Case Replay" subtitle="Scrub any journey" />
        <div className="flex-1 overflow-y-auto p-2">
          {cases.map((c) => (
            <button
              key={c.case_id}
              onClick={() => setSelectedCase(c.case_id)}
              className="w-full text-left px-2.5 py-2 rounded-lg mb-1 transition-colors"
              style={{ background: selectedCase === c.case_id ? 'rgba(24,26,30,0.05)' : 'transparent' }}
            >
              <div className="text-[12px] text-[var(--ink)] truncate">{c.patient_name}</div>
              <div className="text-[10px] text-[var(--ink-faint)] flex items-center gap-1.5">
                <span className="capitalize">{c.status}</span>
                {c.esi_level && <span>· ESI-{c.esi_level}</span>}
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 flex flex-col min-w-0">
        {!timeline.length ? (
          <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--ink-faint)]">Select a case to replay its journey.</div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-2">
              {timeline.slice(0, index + 1).map((ev, i) => (
                <div key={ev.id} className={`px-3.5 py-2.5 rounded-xl border transition-opacity ${i === index ? 'border-[var(--teal-glow)]/50 bg-[rgba(18,168,140,0.08)]' : 'border-black/[0.06] bg-black/[0.015] opacity-70'}`}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11.5px] font-medium text-[var(--ink)]">{ev.agent || ev.type}</span>
                    <span className="text-[10px] tabular text-[var(--ink-faint)]">{new Date(ev.ts * 1000).toLocaleTimeString()}</span>
                  </div>
                  <div className="text-[11.5px] text-[var(--ink-soft)] leading-relaxed">
                    {ev.type === 'case_start'
                      ? `Patient admitted — "${ev.chief_complaint}"`
                      : ev.content || ev.message || JSON.stringify(ev.decision || ev.payload || ev.context_transferred || {})}
                  </div>
                </div>
              ))}
            </div>

            <div className="border-t border-black/[0.06] p-4 flex items-center gap-3">
              <button onClick={() => setIndex((i) => Math.max(0, i - 1))} className="p-1.5 rounded-lg hover:bg-black/[0.05]"><SkipBack size={15} /></button>
              <button onClick={() => setPlaying((p) => !p)} className="p-2 rounded-full" style={{ background: 'rgba(18,168,140,0.16)', color: 'var(--teal-glow)' }}>
                {playing ? <Pause size={15} /> : <Play size={15} />}
              </button>
              <button onClick={() => setIndex((i) => Math.min(timeline.length - 1, i + 1))} className="p-1.5 rounded-lg hover:bg-black/[0.05]"><SkipForward size={15} /></button>
              <input
                type="range"
                min={0}
                max={Math.max(0, timeline.length - 1)}
                value={index}
                onChange={(e) => setIndex(Number(e.target.value))}
                className="flex-1 accent-[var(--teal-glow)]"
              />
              <span className="text-[10.5px] tabular text-[var(--ink-faint)] flex-none">{index + 1}/{timeline.length}</span>
            </div>
          </>
        )}
      </div>
    </GlassPanel>
  )
}
