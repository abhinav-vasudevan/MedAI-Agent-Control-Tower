import { useMemo } from 'react'
import { motion } from 'framer-motion'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { Hospital } from 'lucide-react'
import { useStore, useActiveCases } from '../../store/useStore'

// Fixed floor-plan layout — department zones on a 12-col grid.
const ZONES = [
  { key: 'Ambulance', label: 'Ambulance Bay', x: 0, y: 0, w: 3, h: 2, ward: null },
  { key: 'Emergency', label: 'Emergency', x: 3, y: 0, w: 4, h: 3, ward: 'Emergency Bay' },
  { key: 'Radiology', label: 'Radiology', x: 7, y: 0, w: 3, h: 2, ward: null },
  { key: 'Laboratory', label: 'Laboratory', x: 10, y: 0, w: 2, h: 2, ward: null },
  { key: 'ICU', label: 'ICU', x: 7, y: 2, w: 3, h: 2, ward: 'ICU' },
  { key: 'Pharmacy', label: 'Pharmacy', x: 10, y: 2, w: 2, h: 2, ward: null },
  { key: 'Cardiology', label: 'Cardiology Ward', x: 0, y: 2, w: 3, h: 2, ward: 'Cardiology Ward' },
  { key: 'General Medicine', label: 'General Medicine', x: 0, y: 4, w: 4, h: 2, ward: 'General Medicine Ward' },
  { key: 'Surgical', label: 'Surgical Ward', x: 4, y: 3, w: 3, h: 2, ward: 'Surgical Ward' },
  { key: 'Orthopedics', label: 'Orthopedics', x: 7, y: 4, w: 3, h: 2, ward: 'Orthopedics Ward' },
  { key: 'Discharge', label: 'Discharge / Billing', x: 10, y: 4, w: 2, h: 2, ward: null },
  { key: 'Maternity', label: 'Maternity Ward', x: 4, y: 5, w: 3, h: 1, ward: 'Maternity Ward' },
]

const DEPT_FOR_PHASE = {
  pre_hospital: 'Ambulance', arrival: 'Emergency', assessment: 'Emergency',
  diagnostics: 'Radiology', routing: 'Emergency', governance: 'Emergency',
  safety: 'Pharmacy', logistics: 'General Medicine', discharge: 'Discharge', follow_up: 'Discharge',
}

function occupancyColor(pct) {
  if (pct >= 0.92) return 'var(--status-critical)'
  if (pct >= 0.75) return 'var(--status-warning)'
  return 'var(--status-good)'
}

export function HospitalTwin({ full }) {
  const beds = useStore((s) => s.beds)
  const activeCases = useActiveCases()
  const agentsLive = useStore((s) => s.agentsLive)
  const alerts = useStore((s) => s.alerts)

  const bedByWard = useMemo(() => Object.fromEntries(beds.map((b) => [b.ward, b])), [beds])
  const recentAlertDepts = useMemo(() => {
    const now = Date.now() / 1000
    return new Set(alerts.filter((a) => now - a.ts < 20).map((a) => DEPT_FOR_PHASE[a.phase] || 'Emergency'))
  }, [alerts])

  const patientDots = useMemo(() => {
    return activeCases.map((c, i) => {
      const runningAgent = Object.entries(agentsLive).find(([, v]) => v.case_id === c.case_id && (v.status === 'running' || v.status === 'healing'))
      const phase = runningAgent?.[1]?.phase
      const deptKey = DEPT_FOR_PHASE[phase] || 'Emergency'
      const zone = ZONES.find((z) => z.key === deptKey) || ZONES[1]
      return { case: c, zone, wobble: i }
    })
  }, [activeCases, agentsLive])

  const cols = 12
  const rows = 6

  return (
    <GlassPanel className={full ? 'flex-1 flex flex-col overflow-hidden' : 'p-0 overflow-hidden'}>
      <PanelHeader icon={Hospital} title="Live Hospital Twin" subtitle="Digital floor plan · real-time occupancy & patient flow" />
      <div className="relative p-4" style={{ aspectRatio: full ? undefined : `${cols}/${rows}`, flex: full ? 1 : undefined }}>
        <div
          className="relative w-full h-full grid gap-1"
          style={{ gridTemplateColumns: `repeat(${cols}, 1fr)`, gridTemplateRows: `repeat(${rows}, 1fr)` }}
        >
          {ZONES.map((z) => {
            const bed = z.ward ? bedByWard[z.ward] : null
            const pct = bed ? bed.occupied / bed.capacity : null
            const alerting = recentAlertDepts.has(z.key)
            const color = pct != null ? occupancyColor(pct) : 'var(--status-idle)'
            return (
              <div
                key={z.key}
                className="relative rounded-lg border overflow-hidden flex flex-col justify-between p-1.5"
                style={{
                  gridColumn: `${z.x + 1} / span ${z.w}`,
                  gridRow: `${z.y + 1} / span ${z.h}`,
                  borderColor: alerting ? 'var(--crimson-glow)' : 'var(--line)',
                  background: alerting ? 'rgba(219,74,97,0.08)' : 'rgba(24,26,30,0.018)',
                  boxShadow: alerting ? '0 0 20px -8px rgba(219,74,97,0.35)' : 'none',
                }}
              >
                {alerting && <div className="absolute inset-0 animate-breathe" style={{ background: 'rgba(219,74,97,0.08)' }} />}
                <div className="text-[9px] font-medium text-[var(--ink-soft)] relative z-10 truncate">{z.label}</div>
                {bed && (
                  <div className="relative z-10">
                    <div className="h-1 rounded-full bg-black/[0.06] overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct * 100}%`, background: color }} />
                    </div>
                    <div className="text-[8.5px] tabular text-[var(--ink-faint)] mt-0.5">{bed.occupied}/{bed.capacity}</div>
                  </div>
                )}
              </div>
            )
          })}

          {patientDots.map(({ case: c, zone, wobble }) => (
            <motion.div
              key={c.case_id}
              className="absolute w-3 h-3 rounded-full z-20 pointer-events-none"
              style={{ background: 'var(--blue-glow)', border: '2px solid white', boxShadow: '0 0 10px -2px var(--blue-glow)' }}
              animate={{
                left: `${((zone.x + zone.w / 2) / cols) * 100}%`,
                top: `${((zone.y + zone.h / 2) / rows) * 100}%`,
                y: [0, -3, 0],
              }}
              transition={{ left: { type: 'spring', stiffness: 90, damping: 16 }, top: { type: 'spring', stiffness: 90, damping: 16 }, y: { duration: 2 + (wobble % 3) * 0.4, repeat: Infinity } }}
              title={c.patient_name}
            />
          ))}
        </div>
      </div>
      {full && (
        <div className="px-5 py-3 border-t border-black/[0.06] flex items-center gap-4 text-[10.5px] text-[var(--ink-faint)]">
          <Legend color="var(--status-good)" label="Under 75% capacity" />
          <Legend color="var(--status-warning)" label="75–92% capacity" />
          <Legend color="var(--status-critical)" label="Over 92% capacity" />
          <Legend color="var(--blue-glow)" label="Patient in transit" dot />
        </div>
      )}
    </GlassPanel>
  )
}

function Legend({ color, label, dot }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={dot ? 'w-2.5 h-2.5 rounded-full' : 'w-2.5 h-1.5 rounded-sm'} style={{ background: color }} />
      {label}
    </div>
  )
}
