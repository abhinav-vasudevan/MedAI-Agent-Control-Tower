import { forwardRef } from 'react'
import clsx from 'clsx'
import { statusOf } from '../lib/status'

// The atlas mark: three offset plates, the top one in vermilion ink.
export function Mark({ size = 28, className }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="4" y="16" width="19" height="11" rx="1.5" fill="#2343b5" fillOpacity=".12" stroke="#151a24" strokeWidth="1.3" />
      <rect x="6.5" y="11" width="19" height="11" rx="1.5" fill="#fbfbf8" stroke="#151a24" strokeWidth="1.3" />
      <rect x="9" y="6" width="19" height="11" rx="1.5" fill="#c22f28" fillOpacity=".1" stroke="#c22f28" strokeWidth="1.5" />
    </svg>
  )
}

export function Wordmark({ className }) {
  return (
    <span className={clsx('inline-flex items-center gap-2.5', className)}>
      <Mark />
      <span className="font-display text-[17px] font-semibold leading-none tracking-tight">
        MED<span className="text-artery">_</span>AI
      </span>
    </span>
  )
}

export function Plate({ as: Tag = 'section', className, children, ...rest }) {
  return (
    <Tag className={clsx('plate', className)} {...rest}>
      {children}
    </Tag>
  )
}

// Plate header: a figure label (Fig. / plate numeral) set beside the title on
// one baseline — never stacked above it.
export function PlateHead({ fig, title, note, right, className }) {
  return (
    <header className={clsx('flex items-start justify-between gap-4 px-5 pt-4 pb-3 border-b border-rule', className)}>
      <div className="min-w-0">
        <h2 className="flex items-baseline gap-2.5 text-[15px] font-semibold text-ink leading-tight">
          {fig && <span className="num text-[11px] font-medium text-ink-3">{fig}</span>}
          <span className="truncate">{title}</span>
        </h2>
        {note && <p className="mt-1 text-[12.5px] leading-snug text-ink-3 max-w-[70ch]">{note}</p>}
      </div>
      {right && <div className="flex-none flex items-center gap-2">{right}</div>}
    </header>
  )
}

const BUTTON = {
  ink: 'bg-ink text-paper hover:bg-[#262d3b] shadow-[0_1px_0_rgb(21_26_36/0.1),0_8px_16px_-10px_rgb(21_26_36/0.6)]',
  artery: 'bg-artery text-white hover:bg-[#a92620] shadow-[0_8px_16px_-10px_rgb(194_47_40/0.7)]',
  vein: 'bg-vein text-white hover:bg-[#1c379a] shadow-[0_8px_16px_-10px_rgb(35_67_181/0.7)]',
  line: 'bg-sheet text-ink border border-rule-2 hover:border-ink/50 hover:bg-white',
  quiet: 'text-ink-2 hover:text-ink hover:bg-ink/[0.05]',
  onInk: 'text-paper border border-paper/35 hover:bg-paper/10 hover:border-paper/60',
}
const SIZE = {
  sm: 'h-8 px-3 text-[12.5px] gap-1.5',
  md: 'h-10 px-4 text-[13.5px] gap-2',
  lg: 'h-12 px-5 text-[15px] gap-2.5',
}

export const Button = forwardRef(function Button(
  { variant = 'line', size = 'md', className, children, type = 'button', ...rest }, ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={clsx(
        'inline-flex items-center justify-center rounded-[5px] font-medium whitespace-nowrap select-none',
        'transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-[var(--ease-damped)]',
        'active:translate-y-px disabled:opacity-50 disabled:pointer-events-none',
        BUTTON[variant], SIZE[size], className,
      )}
      {...rest}
    >
      {children}
    </button>
  )
})

// Status as a printed mark: a small square swatch plus its word.
export function StatusMark({ status, className, showLabel = true }) {
  const s = statusOf(status)
  const active = status === 'running' || status === 'healing'
  return (
    <span className={clsx('inline-flex items-center gap-1.5 text-[11.5px] font-medium', className)} style={{ color: s.color }}>
      <span
        className={clsx('w-2 h-2 rounded-[2px] flex-none', active && 'blink')}
        style={{ background: status === 'idle' ? 'transparent' : s.color, border: `1.5px solid ${s.color}` }}
      />
      {showLabel && s.label}
    </span>
  )
}

export function Tag({ tone = 'ink', children, className }) {
  const tones = {
    ink: 'text-ink-2 border-rule-2 bg-paper',
    artery: 'text-artery border-artery/35 bg-artery-wash',
    vein: 'text-vein border-vein/30 bg-vein-wash',
    ochre: 'text-ochre-ink border-ochre/45 bg-ochre-wash',
  }
  return (
    <span className={clsx('inline-flex items-center gap-1 h-[22px] px-2 rounded-[3px] border text-[11px] font-medium whitespace-nowrap', tones[tone], className)}>
      {children}
    </span>
  )
}

export function Kbd({ children }) {
  return (
    <kbd className="num inline-flex items-center justify-center min-w-[20px] h-5 px-1 rounded-[3px] border border-rule-2 bg-sheet text-[10.5px] text-ink-2 shadow-[0_1px_0_rgb(21_26_36/0.12)]">
      {children}
    </kbd>
  )
}

export function Empty({ title, children, action }) {
  return (
    <div className="flex flex-col items-center justify-center text-center gap-2 px-6 py-10">
      <svg width="54" height="40" viewBox="0 0 54 40" aria-hidden="true" className="mb-1 opacity-70">
        <rect x="2" y="16" width="34" height="20" rx="2" fill="none" stroke="#151a24" strokeOpacity=".35" strokeDasharray="3 3" />
        <rect x="9" y="9" width="34" height="20" rx="2" fill="none" stroke="#151a24" strokeOpacity=".5" strokeDasharray="3 3" />
        <rect x="16" y="2" width="34" height="20" rx="2" fill="#fbfbf8" stroke="#151a24" strokeOpacity=".7" />
      </svg>
      <p className="text-[13.5px] font-medium text-ink">{title}</p>
      {children && <p className="text-[12.5px] text-ink-3 max-w-[46ch] leading-relaxed">{children}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}

// A measured value set as text on the shared graticule — label left, value right.
export function Reading({ label, value, unit, tone, className }) {
  return (
    <div className={clsx('flex items-baseline justify-between gap-3', className)}>
      <span className="text-[12px] text-ink-3">{label}</span>
      <span className="num text-[13px] font-medium" style={tone ? { color: tone } : undefined}>
        {value}{unit && <span className="text-ink-3 text-[11px] ml-0.5">{unit}</span>}
      </span>
    </div>
  )
}

// Horizontal meter drawn on the graticule: hairline track, ink fill.
export function Meter({ frac, color = 'var(--color-ink)', className }) {
  const pct = Math.max(0, Math.min(1, frac || 0)) * 100
  return (
    <div className={clsx('relative h-[6px] graticule border-y border-rule', className)}>
      <div
        className="absolute inset-y-0 left-0 origin-left transition-[width] duration-500 ease-[var(--ease-damped)]"
        style={{ width: `${pct}%`, background: color }}
      />
    </div>
  )
}

// Model output often carries light Markdown. Render **bold** as <strong>
// and drop heading hashes and list bullets, without ever using innerHTML.
export function Rich({ text, className }) {
  if (text == null) return null
  const lines = String(text).split('\n').map((l) => l.replace(/^\s{0,3}#{1,6}\s+/, '').replace(/^\s*[-*]\s+/, '• '))
  return (
    <span className={clsx('whitespace-pre-wrap', className)}>
      {lines.map((line, i) => (
        <span key={i}>
          {line.split(/(\*\*[^*]+\*\*)/g).map((part, j) => (
            part.startsWith('**') && part.endsWith('**') && part.length > 4
              ? <strong key={j} className="font-semibold text-ink">{part.slice(2, -2)}</strong>
              : part.replace(/\*\*/g, '')
          ))}
          {i < lines.length - 1 && '\n'}
        </span>
      ))}
    </span>
  )
}
