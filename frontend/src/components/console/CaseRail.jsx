// The one moving part: a case's progress rail. Twelve journey plates in real
// execution order; a single marker travels plate to plate on a damped axis
// (no overshoot) as real agent events land.
import { memo } from 'react'
import { Pause, Play } from 'lucide-react'
import clsx from 'clsx'
import { Button, Tag } from '../ui'
import { JOURNEY, PLATE_BY_NAME, CHECKPOINT_LABEL, shortName } from '../../lib/agents'
import { useCasePosition } from '../../lib/live'
import { useStore } from '../../store/useStore'

export const CaseRail = memo(function CaseRail({ c }) {
  const pauseCase = useStore((s) => s.pauseCase)
  const resumeCase = useStore((s) => s.resumeCase)
  const { done, current, idx, mode, hitl, next } = useCasePosition(c.case_id)
  const vitals = useStore((s) => s.vitalsByPatient[c.patient_id])
  const markerColor = c.paused ? 'var(--color-ochre)' : mode === 'hitl' ? 'var(--color-artery)' : mode === 'healing' ? 'var(--color-ochre)' : 'var(--color-vein)'

  return (
    <div className="plate p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h3 className="text-[16px] font-semibold text-ink">{c.patient_name}</h3>
            <span className="num text-[11.5px] text-ink-3">{c.case_id}</span>
            {c.esi_level && <Tag tone={c.esi_level <= 2 ? 'artery' : c.esi_level === 3 ? 'ochre' : 'ink'}>ESI {c.esi_level}</Tag>}
            {c.department && <Tag>{c.department}</Tag>}
          </div>
          {c.chief_complaint && <p className="mt-1 text-[12.5px] text-ink-3 truncate max-w-[80ch]">“{c.chief_complaint}”</p>}
        </div>
        <Button size="sm" variant={c.paused ? 'vein' : 'line'} onClick={() => (c.paused ? resumeCase(c.case_id) : pauseCase(c.case_id))}
          title={c.paused ? 'Release the real asyncio gate this case is held at' : 'Hold this case at its next agent step'}>
          {c.paused ? <Play size={13} /> : <Pause size={13} />} {c.paused ? 'Resume' : 'Pause'}
        </Button>
      </div>

      <div className="mt-4 overflow-x-auto py-1" data-lenis-prevent>
        <ol className="relative grid grid-cols-12 gap-1.5 min-w-[720px] px-[3px]">
          {/* the single marker: one cell wide, travelling by transform only */}
          <span
            aria-hidden="true"
            className="absolute -top-[3px] -bottom-[3px] left-0 rounded-[5px] border-2 z-[1] pointer-events-none transition-[transform,border-color] duration-500 ease-[var(--ease-damped)]"
            style={{
              width: 'calc((100% - 6px - 11 * 0.375rem) / 12 + 6px)',
              transform: `translateX(calc(${Math.max(0, idx)} * ((100% - 6px) + 0.375rem)))`,
              borderColor: markerColor,
            }}
          />
          {JOURNEY.map((name) => {
            const plate = PLATE_BY_NAME[name]
            const isDone = done.has(name)
            return (
              <li key={name} className="relative">
                <div className={clsx(
                  'relative h-[52px] rounded-[3px] border px-2 py-1.5 flex flex-col justify-between transition-colors duration-300',
                  isDone ? 'bg-ink border-ink text-paper' : 'bg-sheet border-rule-2 text-ink',
                )}>
                  <span className={clsx('num text-[10px]', isDone ? 'text-paper/70' : plate.human ? 'text-artery' : 'text-ink-3')}>{plate.numeral}</span>
                  <span className="text-[11px] font-medium leading-tight truncate">{plate.short}</span>
                </div>
              </li>
            )
          })}
        </ol>
      </div>

      <div className="mt-3 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
      <p className="text-[12.5px] text-ink-2 flex flex-wrap items-center gap-x-2">
        {c.paused ? (
          <span className="text-ochre-ink font-medium">Paused. Held at a real gate before {shortName(current)}.</span>
        ) : mode === 'hitl' ? (
          <span className="text-artery font-medium">Waiting for a clinician: {CHECKPOINT_LABEL[hitl.checkpoint] || hitl.checkpoint}.</span>
        ) : mode === 'running' || mode === 'healing' ? (
          <span><span className="font-medium" style={{ color: markerColor }}>{shortName(current)}</span> {mode === 'healing' ? 'is retrying under the Supervisor' : 'is reasoning now'}.</span>
        ) : (
          <span>Between steps.</span>
        )}
        {next && <span className="text-ink-3">Next: {shortName(next)}</span>}
      </p>
      <Vitals v={vitals} />
      </div>
    </div>
  )
})

// The Vitals Monitoring Agent's real stream. A vital that was never measured
// reads "not provided", never a fabricated normal value.
function Vitals({ v }) {
  if (!v) return null
  const ews = v.ews_score
  const ewsColor = ews == null ? 'var(--color-ink-3)' : ews >= 5 ? 'var(--color-artery)' : ews >= 3 ? 'var(--color-ochre-ink)' : 'var(--color-ink)'
  const item = (k, val, unit) => (
    <span className="inline-flex items-baseline gap-1.5">
      <span className="text-ink-3">{k}</span>
      {val == null || String(val).includes('not provided') && !String(val).includes('/')
        ? <span className="text-ink-3 italic">not provided</span>
        : <span className="num font-medium text-ink">{String(val).replace('not provided', '—')}{unit && <span className="text-ink-3 text-[10.5px]">{unit}</span>}</span>}
    </span>
  )
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[12px]" aria-label="Live vitals">
      <span className="inline-flex items-center gap-1.5 text-ink-3"><span className="w-1.5 h-1.5 rounded-full bg-artery blink" />Live vitals</span>
      {item('HR', v.hr, ' bpm')}
      {item('BP', v.bp)}
      {item('SpO₂', v.spo2, '%')}
      {item('Temp', v.temp, '°C')}
      <span className="inline-flex items-baseline gap-1.5"><span className="text-ink-3">EWS</span><span className="num font-semibold" style={{ color: ewsColor }}>{ews ?? '—'}</span></span>
    </div>
  )
}
