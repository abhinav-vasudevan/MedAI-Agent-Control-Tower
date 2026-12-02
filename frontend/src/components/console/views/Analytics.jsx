// Analytics drawn on one shared graticule: hand-built SVG charts (no chart
// library), every value from the real event stream.
import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { Empty, Plate, PlateHead } from '../../ui'
import { shortName } from '../../../lib/agents'
import { occupancyTone } from '../../../lib/status'
import { useStore } from '../../../store/useStore'

function niceMax(v) {
  if (v <= 0) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  return Math.ceil(v / p) * p
}

function BarList({ rows, unit, max: fixedMax, format = (v) => v }) {
  const max = fixedMax || niceMax(Math.max(...rows.map((r) => r.value), 0))
  // unique integer tick values, so small counts never repeat a label
  const ticks = [...new Set([0, 0.25, 0.5, 0.75, 1].map((t) => Math.round(max * t)))]
  return (
    <div className="px-5 py-4">
      <div className="grid grid-cols-[minmax(110px,160px)_1fr_64px] gap-x-4">
        <span />
        <div className="relative h-5">
          {ticks.map((v) => (
            <span key={v} className="num absolute -translate-x-1/2 text-[10px] text-ink-3" style={{ left: `${(v / max) * 100}%` }}>{format(v)}</span>
          ))}
        </div>
        <span />
      </div>
      <ul className="flex flex-col">
        {rows.map((r, i) => (
          <li key={r.name} className="grid grid-cols-[minmax(110px,160px)_1fr_64px] gap-x-4 items-center h-8">
            <span className="text-[12.5px] text-ink-2 truncate">{r.name}</span>
            <span className="relative h-full graticule border-x border-rule" style={{ backgroundSize: '25% 100%' }}>
              <motion.span
                className="absolute left-0 top-1/2 -translate-y-1/2 h-[12px] origin-left"
                style={{ width: `${(r.value / max) * 100}%`, background: r.color || 'var(--color-ink)' }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1], delay: i * 0.03 }}
              />
            </span>
            <span className="num text-[12px] text-ink text-right">{format(r.value)}{unit}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

function TokenCurve({ series }) {
  const [hover, setHover] = useState(null)
  const W = 1100
  const PAD = 56
  const H = 240
  const max = niceMax(series.at(-1)?.tokens || 0)
  const x = (i) => (series.length > 1 ? (i / (series.length - 1)) * W : 0)
  const y = (v) => H - (v / max) * H
  const d = series.map((p, i) => `${i ? 'L' : 'M'} ${x(i).toFixed(1)} ${y(p.tokens).toFixed(1)}`).join(' ')
  const h = hover != null ? series[hover] : null
  return (
    <div className="px-5 py-4">
      <div className="relative">
        <svg viewBox={`0 0 ${W + PAD} ${H + 6}`} className="w-full h-auto max-h-[300px]"
          onMouseMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const i = Math.round((((e.clientX - r.left) / r.width) * (W + PAD) / W) * (series.length - 1))
            setHover(Math.max(0, Math.min(series.length - 1, i)))
          }}
          onMouseLeave={() => setHover(null)}
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => (
            <g key={t}>
              <line x1="0" x2={W} y1={H * t} y2={H * t} stroke="rgb(21 26 36 / 0.09)" />
              <text x={W + 8} y={H * t + 4} fontSize="12" fontFamily="var(--font-mono)" fill="#5f6673">{Math.round(max * (1 - t)).toLocaleString()}</text>
            </g>
          ))}
          <path d={`${d} L ${W} ${H} L 0 ${H} Z`} fill="url(#hatchArea)" opacity="0.6" />
          <defs>
            <pattern id="hatchArea" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke="#2343b5" strokeOpacity=".35" strokeWidth="1.2" />
            </pattern>
          </defs>
          <motion.path d={d} fill="none" stroke="#2343b5" strokeWidth="1.8" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }} />
          {h && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="#151a24" strokeOpacity=".4" strokeDasharray="3 3" />
              <rect x={x(hover) - 4} y={y(h.tokens) - 4} width="8" height="8" rx="1.5" fill="#fbfbf8" stroke="#2343b5" strokeWidth="1.6" />
            </g>
          )}
        </svg>
        {h && (
          <div className="plate absolute top-0 px-2.5 py-1.5 text-[11.5px] pointer-events-none -translate-x-1/2" style={{ left: `${(x(hover) / (W + PAD)) * 100}%`, boxShadow: 'var(--shadow-lift)' }}>
            <span className="num">{h.tokens.toLocaleString()}</span> tokens after call {hover + 1}
          </div>
        )}
      </div>
    </div>
  )
}

export default function Analytics() {
  const events = useStore((s) => s.events)
  const cases = useStore((s) => s.cases)
  const beds = useStore((s) => s.beds)

  const series = useMemo(() => {
    let cum = 0
    const out = []
    for (const e of events) {
      if (e.type === 'agent_end' && !e.extra?.annotation && (e.tokens_in || e.tokens_out)) {
        cum += (e.tokens_in || 0) + (e.tokens_out || 0)
        out.push({ tokens: cum })
      }
    }
    return out.slice(-200)
  }, [events])

  const latency = useMemo(() => {
    const agg = {}
    for (const e of events) {
      if (e.type === 'agent_end' && e.latency_ms && !e.extra?.annotation) {
        const k = shortName(e.agent)
        agg[k] = agg[k] || { total: 0, n: 0 }
        agg[k].total += e.latency_ms
        agg[k].n += 1
      }
    }
    return Object.entries(agg).map(([name, a]) => ({ name, value: Math.round(a.total / a.n) })).sort((a, b) => b.value - a.value).slice(0, 12)
  }, [events])

  const esi = useMemo(() => {
    const b = [0, 0, 0]
    for (const c of Object.values(cases)) {
      if (!c.esi_level) continue
      b[c.esi_level <= 2 ? 0 : c.esi_level === 3 ? 1 : 2]++
    }
    return [
      { name: 'ESI 1–2 critical', value: b[0], color: 'var(--color-artery)' },
      { name: 'ESI 3 urgent', value: b[1], color: 'var(--color-ochre)' },
      { name: 'ESI 4–5 routine', value: b[2], color: 'var(--color-ink)' },
    ]
  }, [cases])

  const occupancy = useMemo(() => beds.map((b) => {
    const f = b.occupied / b.capacity
    return { name: b.ward.replace(' Ward', ''), value: Math.round(f * 100), color: occupancyTone(f).color }
  }).sort((a, b) => b.value - a.value), [beds])

  const slowest = latency[0]

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <Plate className="xl:col-span-2">
        <PlateHead fig="Fig. 3" title="Cumulative tokens" note="Every real model call this session, in order." />
        {series.length < 2 ? <Empty title="Not enough calls yet">The curve draws itself after the second real model call.</Empty> : <TokenCurve series={series} />}
      </Plate>
      <Plate>
        <PlateHead fig="Fig. 4" title="Average latency by agent" note={slowest ? `${slowest.name} takes the longest, ${(slowest.value / 1000).toFixed(1)}s per call on average.` : 'Measured per real call.'} />
        {latency.length ? <BarList rows={latency} unit=" s" format={(v) => (v / 1000).toFixed(1)} /> : <Empty title="No measured calls yet" />}
      </Plate>
      <div className="flex flex-col gap-6">
        <Plate>
          <PlateHead fig="Fig. 5" title="Case severity" />
          <BarList rows={esi} />
        </Plate>
        <Plate>
          <PlateHead fig="Fig. 6" title="Bed occupancy by ward" />
          <BarList rows={occupancy} unit="%" max={100} />
        </Plate>
      </div>
    </div>
  )
}
