import { useMemo } from 'react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip,
  BarChart, Bar, Cell,
} from 'recharts'
import { BarChart3 } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'

const CHART_INK = 'var(--ink-faint)'
const GRID = 'rgba(24,26,30,0.09)'

function ChartTooltip({ active, payload, label, unit = '' }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-black/[0.08] bg-white px-3 py-2 text-[11px] shadow-xl">
      <div className="text-[var(--ink-faint)] mb-0.5">{label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="text-[var(--ink)] font-medium tabular">{p.value}{unit}</div>
      ))}
    </div>
  )
}

export function Analytics() {
  const events = useStore((s) => s.events)
  const cases = useStore((s) => s.cases)
  const beds = useStore((s) => s.beds)

  const tokenSeries = useMemo(() => {
    let cum = 0
    const out = []
    for (const ev of events) {
      if (ev.type === 'agent_end' && !ev.extra?.annotation && (ev.tokens_in || ev.tokens_out)) {
        cum += (ev.tokens_in || 0) + (ev.tokens_out || 0)
        out.push({ t: out.length, tokens: cum })
      }
    }
    return out.slice(-120)
  }, [events])

  const latencyByAgent = useMemo(() => {
    const agg = {}
    for (const ev of events) {
      // skip the prettified "annotation" duplicate (Triage/Diagnosis) — it
      // carries the same real metering as the call right before it, so
      // counting both would double-count those two agents' call volume.
      if (ev.type === 'agent_end' && ev.latency_ms && !ev.extra?.annotation) {
        const key = ev.agent.replace(' Agent', '')
        agg[key] = agg[key] || { name: key, total: 0, count: 0 }
        agg[key].total += ev.latency_ms
        agg[key].count += 1
      }
    }
    return Object.values(agg)
      .map((a) => ({ name: a.name, latency: Math.round(a.total / a.count) }))
      .sort((a, b) => b.latency - a.latency)
      .slice(0, 10)
  }, [events])

  const esiDistribution = useMemo(() => {
    const buckets = { 'ESI-1/2 Critical': 0, 'ESI-3 Urgent': 0, 'ESI-4/5 Routine': 0 }
    for (const c of Object.values(cases)) {
      if (!c.esi_level) continue
      if (c.esi_level <= 2) buckets['ESI-1/2 Critical']++
      else if (c.esi_level === 3) buckets['ESI-3 Urgent']++
      else buckets['ESI-4/5 Routine']++
    }
    return [
      { name: 'ESI-1/2 Critical', value: buckets['ESI-1/2 Critical'], color: 'var(--status-critical)' },
      { name: 'ESI-3 Urgent', value: buckets['ESI-3 Urgent'], color: 'var(--status-warning)' },
      { name: 'ESI-4/5 Routine', value: buckets['ESI-4/5 Routine'], color: 'var(--status-good)' },
    ]
  }, [cases])

  const bedOccupancy = useMemo(
    () =>
      beds
        .map((b) => {
          const pct = b.occupied / b.capacity
          const color = pct >= 0.92 ? 'var(--status-critical)' : pct >= 0.75 ? 'var(--status-warning)' : 'var(--status-good)'
          return { name: b.ward.replace(' Ward', '').replace(' / Observation', ''), pct: Math.round(pct * 100), color }
        })
        .sort((a, b) => b.pct - a.pct),
    [beds]
  )

  return (
    <GlassPanel className="flex-1 flex flex-col overflow-hidden">
      <PanelHeader icon={BarChart3} title="Analytics" subtitle="Hospital KPIs — real latency, real tokens, real throughput" />
      <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ChartCard title="Cumulative real tokens processed">
          <ResponsiveContainer width="100%" height={220}>
            <AreaChart data={tokenSeries} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="tokensFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="var(--cat-1)" stopOpacity={0.35} />
                  <stop offset="100%" stopColor="var(--cat-1)" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="t" tick={false} axisLine={{ stroke: GRID }} tickLine={false} />
              <YAxis tick={{ fill: CHART_INK, fontSize: 10 }} axisLine={false} tickLine={false} width={44} />
              <Tooltip content={<ChartTooltip unit=" tok" />} />
              <Area type="monotone" dataKey="tokens" stroke="var(--cat-1)" strokeWidth={2} fill="url(#tokensFill)" dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Average latency by agent (ms)">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={latencyByAgent} layout="vertical" margin={{ top: 8, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} horizontal={false} />
              <XAxis type="number" tick={{ fill: CHART_INK, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fill: CHART_INK, fontSize: 10 }} axisLine={false} tickLine={false} width={110} />
              <Tooltip content={<ChartTooltip unit="ms" />} cursor={{ fill: 'rgba(24,26,30,0.035)' }} />
              <Bar dataKey="latency" fill="var(--cat-2)" radius={[0, 4, 4, 0]} maxBarSize={14} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Case severity distribution">
          <ResponsiveContainer width="100%" height={180}>
            <BarChart data={esiDistribution} layout="vertical" margin={{ top: 8, right: 30, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fill: CHART_INK, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fill: CHART_INK, fontSize: 10 }} axisLine={false} tickLine={false} width={130} />
              <Tooltip content={<ChartTooltip />} cursor={{ fill: 'rgba(24,26,30,0.035)' }} />
              <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={16}>
                {esiDistribution.map((d) => <Cell key={d.name} fill={d.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Bed occupancy by ward (%)">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={bedOccupancy} layout="vertical" margin={{ top: 8, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid stroke={GRID} horizontal={false} />
              <XAxis type="number" domain={[0, 100]} tick={{ fill: CHART_INK, fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis type="category" dataKey="name" tick={{ fill: CHART_INK, fontSize: 10 }} axisLine={false} tickLine={false} width={130} />
              <Tooltip content={<ChartTooltip unit="%" />} cursor={{ fill: 'rgba(24,26,30,0.035)' }} />
              <Bar dataKey="pct" radius={[0, 4, 4, 0]} maxBarSize={12}>
                {bedOccupancy.map((d) => <Cell key={d.name} fill={d.color} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>
    </GlassPanel>
  )
}

function ChartCard({ title, children }) {
  return (
    <div className="rounded-xl border border-black/[0.06] bg-black/[0.015] p-4">
      <div className="text-[11px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-2">{title}</div>
      {children}
    </div>
  )
}
