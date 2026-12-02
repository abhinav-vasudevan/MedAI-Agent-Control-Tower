// Hospital twin, drawn as a floor plan. Ward occupancy is section hatching
// whose density rises with occupancy; patients in transit are markers that
// glide between departments as their real running agent changes phase.
import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { Plate, PlateHead } from '../../ui'
import { occupancyTone } from '../../../lib/status'
import { useNow } from '../../../lib/hooks'
import { useStore, useActiveCases } from '../../../store/useStore'

const COLS = 12
const ROWS = 6
const ZONES = [
  { key: 'Ambulance', label: 'Ambulance bay', x: 0, y: 0, w: 3, h: 2 },
  { key: 'Emergency', label: 'Emergency', x: 3, y: 0, w: 4, h: 3, ward: 'Emergency Bay' },
  { key: 'Radiology', label: 'Radiology', x: 7, y: 0, w: 3, h: 2 },
  { key: 'Laboratory', label: 'Laboratory', x: 10, y: 0, w: 2, h: 2 },
  { key: 'Cardiology', label: 'Cardiology ward', x: 0, y: 2, w: 3, h: 2, ward: 'Cardiology Ward' },
  { key: 'ICU', label: 'ICU', x: 7, y: 2, w: 3, h: 2, ward: 'ICU' },
  { key: 'Pharmacy', label: 'Pharmacy', x: 10, y: 2, w: 2, h: 2 },
  { key: 'Surgical', label: 'Surgical ward', x: 4, y: 3, w: 3, h: 2, ward: 'Surgical Ward' },
  { key: 'General Medicine', label: 'General medicine', x: 0, y: 4, w: 4, h: 2, ward: 'General Medicine Ward' },
  { key: 'Orthopedics', label: 'Orthopaedics', x: 7, y: 4, w: 3, h: 2, ward: 'Orthopedics Ward' },
  { key: 'Discharge', label: 'Discharge & billing', x: 10, y: 4, w: 2, h: 2 },
  { key: 'Maternity', label: 'Maternity ward', x: 4, y: 5, w: 3, h: 1, ward: 'Maternity Ward' },
]
const DEPT_FOR_PHASE = {
  pre_hospital: 'Ambulance', arrival: 'Emergency', assessment: 'Emergency', diagnostics: 'Radiology',
  routing: 'Emergency', governance: 'Emergency', safety: 'Pharmacy', logistics: 'General Medicine',
  discharge: 'Discharge', follow_up: 'Discharge',
}

export default function Twin() {
  const beds = useStore((s) => s.beds)
  const alerts = useStore((s) => s.alerts)
  const agentsLive = useStore((s) => s.agentsLive)
  const active = useActiveCases()
  const now = useNow()
  const bedBy = useMemo(() => Object.fromEntries(beds.map((b) => [b.ward, b])), [beds])
  const alerting = useMemo(() => new Set(alerts.filter((a) => now - a.ts < 20).map((a) => DEPT_FOR_PHASE[a.phase] || 'Emergency')), [alerts, now])

  const dots = active.map((c, i) => {
    const run = Object.values(agentsLive).find((v) => v.case_id === c.case_id && (v.status === 'running' || v.status === 'healing'))
    const zone = ZONES.find((z) => z.key === (DEPT_FOR_PHASE[run?.phase] || 'Emergency'))
    return { c, zone, i }
  })

  return (
    <div className="flex flex-col gap-6">
      <Plate className="overflow-hidden">
        <PlateHead fig="Fig. 2" title="Floor plan" note="Hatching density is live ward occupancy. Markers are patients in transit, placed by the phase of their running agent." />
        <div className="p-4 sm:p-6 overflow-x-auto" data-lenis-prevent>
          <div className="relative min-w-[760px]" style={{ aspectRatio: `${COLS} / ${ROWS}` }}>
            <svg viewBox={`0 0 ${COLS * 100} ${ROWS * 100}`} className="absolute inset-0 w-full h-full">
              <defs>
                {[0.25, 0.5, 0.75, 0.92].map((d) => (
                  <pattern key={d} id={`hatch-${d}`} patternUnits="userSpaceOnUse" width={Math.round(22 - d * 16)} height={Math.round(22 - d * 16)} patternTransform="rotate(45)">
                    <line x1="0" y1="0" x2="0" y2="40" stroke={d >= 0.92 ? '#c22f28' : d >= 0.75 ? '#b07e14' : '#151a24'} strokeWidth="1.4" strokeOpacity={d >= 0.75 ? 0.55 : 0.32} />
                  </pattern>
                ))}
              </defs>
              {ZONES.map((z) => {
                const bed = z.ward && bedBy[z.ward]
                const frac = bed ? bed.occupied / bed.capacity : 0
                const level = frac >= 0.92 ? 0.92 : frac >= 0.75 ? 0.75 : frac >= 0.5 ? 0.5 : 0.25
                const tone = occupancyTone(frac)
                const hot = alerting.has(z.key)
                const x = z.x * 100 + 6
                const y = z.y * 100 + 6
                const w = z.w * 100 - 12
                const h = z.h * 100 - 12
                return (
                  <g key={z.key}>
                    <rect x={x} y={y} width={w} height={h} fill={hot ? '#f7e1de' : '#fbfbf8'} stroke={hot ? '#c22f28' : '#151a24'} strokeOpacity={hot ? 0.9 : 0.55} strokeWidth={hot ? 2 : 1.2} style={{ transition: 'fill 400ms, stroke 400ms' }} />
                    {bed && <rect x={x} y={y + h * (1 - frac)} width={w} height={h * frac} fill={`url(#hatch-${level})`} style={{ transition: 'y 700ms cubic-bezier(.22,1,.36,1), height 700ms cubic-bezier(.22,1,.36,1)' }} />}
                    <text x={x + 12} y={y + 24} fontFamily="var(--font-sans)" fontSize="15" fontWeight="600" fill="#151a24">{z.label}</text>
                    {bed && (
                      <text x={x + 12} y={y + 44} fontFamily="var(--font-mono)" fontSize="13" fill={tone.color === 'var(--color-ink)' ? '#5f6673' : frac >= 0.92 ? '#c22f28' : '#855a06'}>
                        {bed.occupied}/{bed.capacity} beds
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
            {dots.map(({ c, zone, i }) => (
              <motion.div
                key={c.case_id}
                className="absolute z-10 -translate-x-1/2 -translate-y-1/2 flex items-center gap-1.5"
                initial={false}
                animate={{ left: `${((zone.x + zone.w / 2) / COLS) * 100 + (i % 3) * 2}%`, top: `${((zone.y + zone.h / 2) / ROWS) * 100 + (i % 2) * 4}%` }}
                transition={{ type: 'spring', stiffness: 90, damping: 20 }}
              >
                <span className="w-3.5 h-3.5 rounded-[3px] bg-vein border-2 border-sheet shadow-[0_2px_6px_rgb(35_67_181/0.45)]" />
                <span className="text-[11px] font-medium bg-sheet/95 px-1.5 rounded-[3px] border border-rule">{c.patient_name}</span>
              </motion.div>
            ))}
          </div>
        </div>
        <div className="px-6 pb-5 flex flex-wrap gap-5 text-[12px] text-ink-3">
          <span className="inline-flex items-center gap-2"><svg width="16" height="12"><rect width="16" height="12" fill="url(#hatch-0.25)" stroke="#151a24" strokeOpacity=".4" /></svg>Under 75%</span>
          <span className="inline-flex items-center gap-2"><svg width="16" height="12"><rect width="16" height="12" fill="url(#hatch-0.75)" stroke="#151a24" strokeOpacity=".4" /></svg>75–92%</span>
          <span className="inline-flex items-center gap-2"><svg width="16" height="12"><rect width="16" height="12" fill="url(#hatch-0.92)" stroke="#151a24" strokeOpacity=".4" /></svg>Over 92%</span>
          <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-[2px] bg-vein" />Patient in transit</span>
          <span className="inline-flex items-center gap-2"><span className="w-3 h-3 rounded-[2px] border-2 border-artery" />Alert in the last 20 s</span>
        </div>
      </Plate>

      <Plate>
        <PlateHead title="Ward census" />
        <ul className="divide-y divide-rule">
          {beds.map((b) => {
            const frac = b.occupied / b.capacity
            const tone = occupancyTone(frac)
            return (
              <li key={b.ward} className="px-5 py-3 grid grid-cols-[minmax(140px,220px)_1fr_auto] items-center gap-5">
                <span className="text-[13px] text-ink">{b.ward}</span>
                <span className="relative h-[8px] border-y border-rule graticule">
                  <span className="absolute inset-y-0 left-0 transition-[width] duration-700 ease-[var(--ease-damped)]" style={{ width: `${frac * 100}%`, background: tone.color }} />
                </span>
                <span className="num text-[12px]" style={{ color: tone.color }}>{b.occupied}/{b.capacity}</span>
              </li>
            )
          })}
        </ul>
      </Plate>
    </div>
  )
}
