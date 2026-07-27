import { Gauge } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore, useAvgLatency, useBedTotals } from '../../store/useStore'

const R = 54
const CIRC = 2 * Math.PI * R
// Same "Medium" illustrative cloud-pricing tier the Cost Calculator defaults
// to — this is a quick system-wide read, not a replacement for the
// customizable calculator above it.
const RATE = { input: 2.5, output: 10 }

function fmtUSD(n) {
  if (n < 0.01) return `$${n.toFixed(4)}`
  return `$${n.toFixed(2)}`
}

export function SystemMeters() {
  const tokensIn = useStore((s) => s.totals.tokensIn)
  const tokensOut = useStore((s) => s.totals.tokensOut)
  const avgLatency = useAvgLatency()
  const beds = useBedTotals()

  const costIn = (tokensIn / 1e6) * RATE.input
  const costOut = (tokensOut / 1e6) * RATE.output
  const totalCost = costIn + costOut
  const inFrac = totalCost > 0 ? costIn / totalCost : 0

  // Latency gauge zones: calm / busy / strained, real thresholds not
  // arbitrary — tuned around what a genuine local 4B model call takes.
  const LAT_MAX = 8000
  const latFrac = Math.min(1, avgLatency / LAT_MAX)
  const latColor = avgLatency < 2000 ? 'var(--teal-glow)' : avgLatency < 5000 ? 'var(--amber-glow)' : 'var(--crimson-glow)'
  const latLabel = avgLatency < 2000 ? 'Calm' : avgLatency < 5000 ? 'Busy' : 'Strained'

  // Same real occupancy thresholds as the Hospital Twin floor plan.
  const bedPct = beds.capacity > 0 ? beds.occupied / beds.capacity : 0
  const bedColor = bedPct >= 0.92 ? 'var(--crimson-glow)' : bedPct >= 0.75 ? 'var(--amber-glow)' : 'var(--teal-glow)'
  const bedLabel = bedPct >= 0.92 ? 'Near capacity' : bedPct >= 0.75 ? 'Filling up' : 'Available'

  return (
    <GlassPanel className="p-0 overflow-hidden">
      <PanelHeader icon={Gauge} title="System Meters — cost, latency & beds, live" subtitle="Real totals from every real call and every real bed this session" />
      <div className="p-5 flex flex-wrap items-center justify-around gap-8">
        <DonutTwoSegment
          totalLabel={fmtUSD(totalCost)}
          subLabel="Est. cost (medium tier)"
          fracA={inFrac}
          empty={totalCost === 0}
          colorA="var(--teal-glow)"
          colorB="var(--violet-glow)"
          legend={[
            { color: 'var(--teal-glow)', label: `Input · ${fmtUSD(costIn)}` },
            { color: 'var(--violet-glow)', label: `Output · ${fmtUSD(costOut)}` },
          ]}
        />
        <DonutGauge
          frac={latFrac}
          color={latColor}
          centerLabel={`${avgLatency}ms`}
          subLabel={`Avg latency — ${latLabel}`}
          legend={[
            { color: 'var(--teal-glow)', label: '< 2.0s calm' },
            { color: 'var(--amber-glow)', label: '2–5s busy' },
            { color: 'var(--crimson-glow)', label: '> 5s strained' },
          ]}
        />
        <DonutGauge
          frac={bedPct}
          color={bedColor}
          centerLabel={`${Math.round(bedPct * 100)}%`}
          subLabel={`${beds.occupied}/${beds.capacity} beds — ${bedLabel}`}
          legend={[
            { color: 'var(--teal-glow)', label: 'Under 75%' },
            { color: 'var(--amber-glow)', label: '75–92%' },
            { color: 'var(--crimson-glow)', label: 'Over 92%' },
          ]}
        />
      </div>
    </GlassPanel>
  )
}

function DonutTwoSegment({ totalLabel, subLabel, fracA, empty, colorA, colorB, legend }) {
  const lenA = fracA * CIRC
  const lenB = CIRC - lenA
  return (
    <div className="flex items-center gap-4">
      <svg width="132" height="132" viewBox="0 0 132 132">
        <circle cx="66" cy="66" r={R} fill="none" stroke="rgba(24,26,30,0.07)" strokeWidth="14" />
        {!empty && (
          <>
            <circle
              cx="66" cy="66" r={R} fill="none" stroke={colorB} strokeWidth="14"
              strokeDasharray={`${lenB} ${CIRC}`} strokeDashoffset={-lenA} transform="rotate(-90 66 66)" strokeLinecap="round"
            />
            <circle
              cx="66" cy="66" r={R} fill="none" stroke={colorA} strokeWidth="14"
              strokeDasharray={`${lenA} ${CIRC}`} strokeDashoffset="0" transform="rotate(-90 66 66)" strokeLinecap="round"
            />
          </>
        )}
        <text x="66" y="62" textAnchor="middle" className="font-display" fontSize="20" fontWeight="700" fill="var(--ink)">{totalLabel}</text>
        <text x="66" y="78" textAnchor="middle" fontSize="8.5" fill="var(--ink-faint)">{subLabel}</text>
      </svg>
      <div className="flex flex-col gap-1.5">
        {legend.map((l) => (
          <div key={l.label} className="flex items-center gap-1.5 text-[11px] text-[var(--ink-soft)]">
            <span className="w-2 h-2 rounded-full flex-none" style={{ background: l.color }} />
            {l.label}
          </div>
        ))}
      </div>
    </div>
  )
}

function DonutGauge({ frac, color, centerLabel, subLabel, legend }) {
  const len = frac * CIRC
  return (
    <div className="flex items-center gap-4">
      <svg width="132" height="132" viewBox="0 0 132 132">
        <circle cx="66" cy="66" r={R} fill="none" stroke="rgba(24,26,30,0.07)" strokeWidth="14" />
        <circle
          cx="66" cy="66" r={R} fill="none" stroke={color} strokeWidth="14"
          strokeDasharray={`${len} ${CIRC}`} strokeDashoffset="0" transform="rotate(-90 66 66)" strokeLinecap="round"
          style={{ transition: 'stroke-dasharray 0.4s ease' }}
        />
        <text x="66" y="62" textAnchor="middle" className="font-display tabular" fontSize="18" fontWeight="700" fill="var(--ink)">{centerLabel}</text>
        <text x="66" y="78" textAnchor="middle" fontSize="8.5" fill="var(--ink-faint)">{subLabel}</text>
      </svg>
      <div className="flex flex-col gap-1.5">
        {legend.map((l) => (
          <div key={l.label} className="flex items-center gap-1.5 text-[11px] text-[var(--ink-soft)]">
            <span className="w-2 h-2 rounded-full flex-none" style={{ background: l.color }} />
            {l.label}
          </div>
        ))}
      </div>
    </div>
  )
}
