import { motion } from 'framer-motion'
import clsx from 'clsx'
import { AGENT_ICON } from '../common/icons'
import { statusMeta, statusHex } from '../../lib/status'
import { Cpu } from 'lucide-react'

export function AgentNode({ agent, live, selected, onClick }) {
  const Icon = AGENT_ICON[agent.icon] || Cpu
  const status = live?.status || 'idle'
  const meta = statusMeta(status)
  const hex = statusHex(status)
  const active = status === 'running' || status === 'healing'

  return (
    <motion.button
      onClick={onClick}
      whileHover={{ scale: 1.05 }}
      whileTap={{ scale: 0.97 }}
      className={clsx(
        'relative flex flex-col items-center gap-1.5 px-2.5 py-2.5 rounded-xl border transition-colors w-[92px]',
        selected ? 'bg-black/[0.05]' : 'bg-black/[0.015] hover:bg-black/[0.035]'
      )}
      style={{ borderColor: selected ? meta.color : 'var(--line)' }}
    >
      <div className="relative">
        {active && (
          <span
            className="absolute inset-0 rounded-full animate-pulse-ring"
            style={{ '--ring-color': `${meta.glow}66` }}
          />
        )}
        <div
          className="relative w-9 h-9 rounded-full flex items-center justify-center border"
          style={{ background: `${hex}1a`, borderColor: `${hex}55` }}
        >
          <Icon size={15} style={{ color: meta.color }} />
        </div>
        <span
          className={clsx('absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-white', active && 'animate-breathe')}
          style={{ background: meta.color }}
        />
      </div>
      <div className="text-[9.5px] leading-tight text-center text-[var(--ink-soft)] font-medium line-clamp-2">
        {agent.name.replace(' Agent', '')}
      </div>
    </motion.button>
  )
}
