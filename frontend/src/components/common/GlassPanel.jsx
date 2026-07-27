import clsx from 'clsx'
import { motion } from 'framer-motion'

export function GlassPanel({ children, className, glow, onClick, layoutId, as: As = motion.div, ...rest }) {
  return (
    <As
      layoutId={layoutId}
      onClick={onClick}
      className={clsx(
        'glass rounded-2xl shadow-[0_1px_2px_rgba(20,22,26,0.05),0_16px_32px_-20px_rgba(20,22,26,0.16)]',
        onClick && 'cursor-pointer',
        className
      )}
      style={glow ? { boxShadow: `0 0 0 1px ${glow}22, 0 0 32px -8px ${glow}55` } : undefined}
      {...rest}
    >
      {children}
    </As>
  )
}

export function PanelHeader({ icon: Icon, title, subtitle, right }) {
  return (
    <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-black/[0.06]">
      <div className="flex items-center gap-2.5 min-w-0">
        {Icon && (
          <div className="w-7 h-7 rounded-lg bg-black/[0.03] border border-black/[0.07] flex items-center justify-center flex-none">
            <Icon size={14} className="text-[var(--ink-soft)]" />
          </div>
        )}
        <div className="min-w-0">
          <div className="font-display font-semibold text-[13px] text-[var(--ink)] truncate">{title}</div>
          {subtitle && <div className="text-[10.5px] text-[var(--ink-faint)] truncate">{subtitle}</div>}
        </div>
      </div>
      {right}
    </div>
  )
}
