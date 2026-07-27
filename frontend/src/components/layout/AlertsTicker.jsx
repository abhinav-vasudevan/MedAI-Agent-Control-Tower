import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle } from 'lucide-react'
import { useStore } from '../../store/useStore'

export function AlertsTicker() {
  const alerts = useStore((s) => s.alerts)
  const recent = alerts.filter((a) => Date.now() / 1000 - a.ts < 45).slice(0, 3)

  return (
    <AnimatePresence>
      {recent.length > 0 && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="flex flex-col gap-1.5 overflow-hidden"
        >
          {recent.map((a) => (
            <motion.div
              key={a.id}
              initial={{ x: -12, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              className="flex items-center gap-2.5 px-4 py-2 rounded-xl border text-[12px]"
              style={{
                background: a.level === 'critical' ? 'rgba(219,74,97,0.1)' : 'rgba(179,127,20,0.1)',
                borderColor: a.level === 'critical' ? 'rgba(219,74,97,0.35)' : 'rgba(179,127,20,0.35)',
              }}
            >
              <AlertTriangle size={14} style={{ color: a.level === 'critical' ? 'var(--crimson-glow)' : 'var(--amber-glow)' }} className="flex-none" />
              <span className="font-medium text-[var(--ink)]">{a.agent}</span>
              <span className="text-[var(--ink-soft)] truncate">{a.message}</span>
            </motion.div>
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
