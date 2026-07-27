import { useMemo, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'
import { statusHex } from '../../lib/status'

const METRIC_UNIT = { latency: 'ms', tokens: 'tok', calls: 'x' }

export function AgentStats3D() {
  const events = useStore((s) => s.events)
  const agentsLive = useStore((s) => s.agentsLive)
  const [metric, setMetric] = useState('latency')

  const stats = useMemo(() => {
    const agg = {}
    for (const ev of events) {
      if (ev.type !== 'agent_end' || ev.extra?.annotation) continue
      const key = ev.agent
      agg[key] = agg[key] || { latencySum: 0, tokensSum: 0, count: 0 }
      agg[key].latencySum += ev.latency_ms || 0
      agg[key].tokensSum += (ev.tokens_in || 0) + (ev.tokens_out || 0)
      agg[key].count += 1
    }
    return agg
  }, [events])

  const bars = useMemo(() => {
    const entries = Object.entries(stats)
    if (!entries.length) return []
    const raws = entries.map(([, s]) =>
      metric === 'latency' ? s.latencySum / s.count : metric === 'tokens' ? s.tokensSum / s.count : s.count
    )
    const max = Math.max(...raws, 1)
    return entries
      .map(([name, s], i) => ({
        name,
        shortName: name.replace(' Agent', ''),
        raw: raws[i],
        pct: Math.max((raws[i] / max) * 100, 3),
        color: statusHex(agentsLive[name]?.status || 'idle'),
        active: ['running', 'healing'].includes(agentsLive[name]?.status),
        value: metric === 'latency' ? `${Math.round(raws[i])}ms` : metric === 'tokens' ? `${Math.round(raws[i])} tok` : `${s.count}x`,
        count: s.count,
      }))
      .sort((a, b) => b.raw - a.raw)
  }, [stats, metric, agentsLive])

  // Real "what took most" insight — computed off the same aggregates, not
  // a separate guess.
  const insight = useMemo(() => {
    if (!bars.length) return null
    const top = bars[0]
    const avgMs = stats[top.name] ? stats[top.name].latencySum / stats[top.name].count : 0
    if (metric === 'latency') {
      return `${top.shortName} took the most time this session — ${(avgMs / 1000).toFixed(1)}s avg over ${top.count} real call${top.count === 1 ? '' : 's'}.`
    }
    if (metric === 'tokens') {
      return `${top.shortName} used the most tokens per call — ${Math.round(top.raw)} avg over ${top.count} real call${top.count === 1 ? '' : 's'}.`
    }
    return `${top.shortName} was called the most this session — ${top.count} real call${top.count === 1 ? '' : 's'}.`
  }, [bars, metric, stats])

  return (
    <GlassPanel className="p-0 overflow-hidden">
      <PanelHeader
        icon={BarChart3}
        title="Agent Performance"
        subtitle="Real average latency/tokens/calls per agent this session"
        right={
          <div className="flex items-center gap-1">
            {['latency', 'tokens', 'calls'].map((m) => (
              <button
                key={m}
                onClick={() => setMetric(m)}
                className="text-[10px] px-2 py-1 rounded-full border capitalize transition-colors"
                style={{
                  borderColor: metric === m ? 'var(--teal-glow)' : 'var(--line)',
                  color: metric === m ? 'var(--teal-glow)' : 'var(--ink-faint)',
                  background: metric === m ? 'var(--teal-pastel)' : 'transparent',
                }}
              >
                {m}
              </button>
            ))}
          </div>
        }
      />
      <div className="p-5">
        {bars.length === 0 ? (
          <div className="h-[220px] flex items-center justify-center text-[12px] text-[var(--ink-faint)]">
            Admit a patient to populate real per-agent performance data.
          </div>
        ) : (
          <>
            <div className="flex items-end gap-3 h-[220px] px-1 overflow-x-auto">
              {bars.map((b) => (
                <div key={b.name} className="flex flex-col items-center gap-1.5 flex-none w-[68px] h-full justify-end">
                  <span className="text-[10px] font-semibold tabular whitespace-nowrap" style={{ color: b.color }}>{b.value}</span>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      className="w-full rounded-t-md transition-all duration-500"
                      style={{
                        height: `${b.pct}%`,
                        background: b.color,
                        opacity: b.active ? 1 : 0.7,
                        boxShadow: b.active ? `0 0 0 2px ${b.color}33` : 'none',
                      }}
                    />
                  </div>
                  <span className="text-[9px] text-[var(--ink-faint)] text-center leading-tight line-clamp-2 h-[22px]">{b.shortName}</span>
                </div>
              ))}
            </div>
            {insight && (
              <div className="mt-4 pt-3 border-t border-black/[0.06] text-[11.5px] text-[var(--ink-soft)]">
                <span className="font-semibold text-[var(--ink)]">Summary — </span>{insight}
              </div>
            )}
          </>
        )}
      </div>
    </GlassPanel>
  )
}
