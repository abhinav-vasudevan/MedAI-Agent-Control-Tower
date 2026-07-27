import { motion } from 'framer-motion'
import { GlassPanel } from './GlassPanel'
import { TONE_HEX } from '../../lib/colors'

export function FeatureCard({ layoutId, icon: Icon, title, tone = 'teal', badge, onClick, children }) {
  const toneVar = { teal: 'var(--teal-glow)', amber: 'var(--amber-glow)', crimson: 'var(--crimson-glow)', blue: 'var(--blue-glow)', violet: 'var(--violet-glow)' }[tone]
  const toneHex = TONE_HEX[tone] || TONE_HEX.teal
  return (
    <GlassPanel
      layoutId={layoutId}
      onClick={onClick}
      whileHover={{ scale: 1.015, y: -2 }}
      whileTap={{ scale: 0.99 }}
      transition={{ type: 'spring', stiffness: 400, damping: 30 }}
      className="p-4 flex flex-col gap-3 min-h-[168px] group relative overflow-hidden"
    >
      <div
        className="absolute -top-10 -right-10 w-32 h-32 rounded-full blur-3xl opacity-0 group-hover:opacity-20 transition-opacity duration-300 pointer-events-none"
        style={{ background: toneVar }}
      />
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-2.5">
          <div
            className="w-8 h-8 rounded-lg flex items-center justify-center border"
            style={{ background: `${toneHex}14`, borderColor: `${toneHex}33` }}
          >
            <Icon size={15} style={{ color: toneVar }} />
          </div>
          <div className="font-display font-semibold text-[13.5px] text-[var(--ink)]">{title}</div>
        </div>
        {badge}
      </div>
      <div className="flex-1 flex flex-col justify-end gap-2">{children}</div>
    </GlassPanel>
  )
}

export function PulseBadge({ tone = 'crimson', children }) {
  const toneVar = { teal: 'var(--teal-glow)', amber: 'var(--amber-glow)', crimson: 'var(--crimson-glow)', blue: 'var(--blue-glow)' }[tone]
  const toneHex = TONE_HEX[tone] || TONE_HEX.crimson
  return (
    <motion.div
      initial={{ scale: 0.8, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold"
      style={{ background: `${toneHex}1f`, color: toneVar, border: `1px solid ${toneHex}44` }}
    >
      <span className="w-1.5 h-1.5 rounded-full animate-breathe" style={{ background: toneVar }} />
      {children}
    </motion.div>
  )
}
