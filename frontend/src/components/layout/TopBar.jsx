import { Activity, BedDouble, Cpu, Gauge, Timer, Wifi, WifiOff, Siren, MemoryStick } from 'lucide-react'
import { useStore, useActiveCases, useBedTotals, useAgentsHealthy, useAvgLatency } from '../../store/useStore'
import { StatTile } from '../common/StatTile'

export function TopBar({ view, onBack }) {
  const connected = useStore((s) => s.connected)
  const activeCases = useActiveCases()
  const beds = useBedTotals()
  const agents = useAgentsHealthy()
  const avgLatency = useAvgLatency()
  const totalTokens = useStore((s) => s.totals.tokens)
  const systemMetrics = useStore((s) => s.systemMetrics)
  const alerts = useStore((s) => s.alerts)
  const criticalAlerts = alerts.filter((a) => a.level === 'critical' && Date.now() / 1000 - a.ts < 120).length

  return (
    <header className="sticky top-0 z-40 border-b border-black/[0.06] backdrop-blur-xl bg-[#f7f7f5cc]">
      <div className="max-w-[1700px] mx-auto px-5 py-3 flex items-center gap-4">
        <div className="flex items-center gap-3 flex-none">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#dcf2ec] to-[#eef8f5] border border-black/[0.06] flex items-center justify-center shadow-[0_0_14px_-4px_rgba(18,138,115,0.3)]">
            <Activity size={17} className="text-[var(--teal-glow)]" />
          </div>
          <div>
            <div className="font-display font-bold text-[15px] leading-tight tracking-tight text-[var(--ink)]">MED_AI</div>
            <div className="text-[9.5px] uppercase tracking-[0.14em] text-[var(--ink-faint)] -mt-0.5">Hospital Command Center</div>
          </div>
          {view !== 'dashboard' && (
            <button
              onClick={onBack}
              className="ml-3 text-[11px] px-3 py-1.5 rounded-lg border border-black/[0.08] bg-black/[0.02] hover:bg-black/[0.05] transition-colors text-[var(--ink-soft)]"
            >
              ← Back to Command Center
            </button>
          )}
        </div>

        <div className="flex-1 flex items-center gap-2 overflow-x-auto scroll-fade py-0.5">
          <StatTile icon={Siren} label="Active Cases" value={activeCases.length} tone="blue" pulse={activeCases.length > 0} />
          <StatTile icon={BedDouble} label="Beds" value={`${beds.occupied}/${beds.capacity}`} tone="teal" />
          <StatTile icon={Cpu} label="Agents" value={`${agents.healthy}/${agents.total}`} tone={agents.healthy < agents.total ? 'amber' : 'teal'} />
          <StatTile icon={Timer} label="Avg Latency" value={avgLatency} unit="ms" tone="violet" />
          <StatTile icon={Gauge} label="Tokens" value={totalTokens.toLocaleString()} tone="amber" />
          {systemMetrics && (
            <StatTile icon={MemoryStick} label="Ollama RAM" value={systemMetrics.ollama_rss_mb ?? '—'} unit="MB" tone="blue" />
          )}
          {criticalAlerts > 0 && <StatTile icon={Siren} label="Critical" value={criticalAlerts} tone="crimson" pulse />}
        </div>

        <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full glass flex-none">
          {connected ? <Wifi size={12} className="text-[var(--teal-glow)]" /> : <WifiOff size={12} className="text-[var(--crimson-glow)]" />}
          <span className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)]">{connected ? 'Live' : 'Reconnecting'}</span>
        </div>
      </div>
    </header>
  )
}
