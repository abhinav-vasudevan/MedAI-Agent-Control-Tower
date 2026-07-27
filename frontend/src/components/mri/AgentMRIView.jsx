import { useEffect, useMemo, useState } from 'react'
import clsx from 'clsx'
import { Cpu } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { AgentMRI } from './AgentMRI'
import { AGENT_ICON } from '../common/icons'
import { statusMeta } from '../../lib/status'
import { useStore } from '../../store/useStore'

export function AgentMRIView() {
  const roster = useStore((s) => s.agentsRoster)
  const agentsLive = useStore((s) => s.agentsLive)
  const [selectedId, setSelectedId] = useState(null)

  const byId = useMemo(() => Object.fromEntries(roster.map((a) => [a.id, a])), [roster])

  useEffect(() => {
    if (selectedId || !roster.length) return
    const activeEntry = roster.find((a) => ['running', 'healing'].includes(agentsLive[a.name]?.status))
    setSelectedId((activeEntry || roster[0])?.id)
  }, [roster, agentsLive, selectedId])

  const selected = selectedId ? byId[selectedId] : null

  return (
    <GlassPanel className="flex-1 flex overflow-hidden">
      <div className="w-[260px] flex-none border-r border-black/[0.06] flex flex-col">
        <PanelHeader icon={Cpu} title="Agent MRI" subtitle="Deep inspect any agent" />
        <div className="flex-1 overflow-y-auto p-2">
          {roster.map((a) => {
            const Icon = AGENT_ICON[a.icon] || Cpu
            const meta = statusMeta(agentsLive[a.name]?.status || 'idle')
            return (
              <button
                key={a.id}
                onClick={() => setSelectedId(a.id)}
                className={clsx(
                  'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left transition-colors',
                  selectedId === a.id ? 'bg-black/[0.05]' : 'hover:bg-black/[0.03]'
                )}
              >
                <span className="w-1.5 h-1.5 rounded-full flex-none" style={{ background: meta.color, boxShadow: `0 0 6px ${meta.glow}` }} />
                <Icon size={13} className="text-[var(--ink-faint)] flex-none" />
                <span className="text-[11.5px] text-[var(--ink-soft)] truncate">{a.name}</span>
              </button>
            )
          })}
        </div>
      </div>
      <AgentMRI agent={selected} />
    </GlassPanel>
  )
}
