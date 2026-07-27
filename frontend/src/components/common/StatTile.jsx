import clsx from 'clsx'

export function StatTile({ icon: Icon, label, value, unit, tone = 'teal', pulse }) {
  const toneVar = { teal: 'var(--teal-glow)', amber: 'var(--amber-glow)', crimson: 'var(--crimson-glow)', blue: 'var(--blue-glow)', violet: 'var(--violet-glow)' }[tone]
  return (
    <div className="flex items-center gap-2.5 px-3.5 py-1.5 rounded-full glass">
      <div className="relative w-2 h-2 flex-none">
        <div className={clsx('w-2 h-2 rounded-full', pulse && 'animate-breathe')} style={{ background: toneVar, boxShadow: `0 0 8px ${toneVar}` }} />
      </div>
      {Icon && <Icon size={13} className="text-[var(--ink-faint)] flex-none" />}
      <span className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-medium whitespace-nowrap">{label}</span>
      <span className="font-display font-semibold text-[13px] tabular text-[var(--ink)] whitespace-nowrap">
        {value}
        {unit && <span className="text-[var(--ink-faint)] font-normal text-[11px] ml-0.5">{unit}</span>}
      </span>
    </div>
  )
}
