import { useEffect, useMemo, useState } from 'react'
import { Network } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { AgentNode } from './AgentNode'
import { AgentMRI } from '../mri/AgentMRI'
import { useStore } from '../../store/useStore'

const PIPELINE_IDS = [
  'ems_dispatch', 'intake', 'triage', 'imaging', 'labs', 'diagnosis', 'router',
  'clinical_review', 'pharmacy', 'bed_allocation', 'discharge_planning', 'post_discharge',
]
const OVERSIGHT_IDS = ['vitals_monitor', 'billing', 'supervisor', 'verifier']

export function AgentConstellation({ full }) {
  const roster = useStore((s) => s.agentsRoster)
  const agentsLive = useStore((s) => s.agentsLive)
  const [selectedId, setSelectedId] = useState(null)

  const byId = useMemo(() => Object.fromEntries(roster.map((a) => [a.id, a])), [roster])
  const pipeline = PIPELINE_IDS.map((id) => byId[id]).filter(Boolean)
  const oversight = OVERSIGHT_IDS.map((id) => byId[id]).filter(Boolean)

  useEffect(() => {
    if (selectedId || !roster.length) return
    const activeEntry = roster.find((a) => ['running', 'healing'].includes(agentsLive[a.name]?.status))
    setSelectedId((activeEntry || roster[0])?.id)
  }, [roster, agentsLive, selectedId])

  const selected = selectedId ? byId[selectedId] : null

  return (
    <GlassPanel className={full ? 'flex-1 flex overflow-hidden' : 'p-0 overflow-hidden'}>
      <div className="flex-1 flex flex-col min-w-0">
        <PanelHeader icon={Network} title="Agent Constellation" subtitle="14 hospital agents + Supervisor · click to inspect" />
        <div className="p-4 flex flex-col gap-5 overflow-y-auto">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-2">Patient Journey Pipeline</div>
            <div className="flex flex-wrap gap-2">
              {pipeline.map((a) => (
                <AgentNode key={a.id} agent={a} live={agentsLive[a.name]} selected={selectedId === a.id} onClick={() => setSelectedId(a.id)} />
              ))}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-2">Continuous & Oversight</div>
            <div className="flex flex-wrap gap-2">
              {oversight.map((a) => (
                <AgentNode key={a.id} agent={a} live={agentsLive[a.name]} selected={selectedId === a.id} onClick={() => setSelectedId(a.id)} />
              ))}
            </div>
          </div>
        </div>
      </div>
      {full && (
        <div className="w-[380px] flex-none border-l border-black/[0.06] flex flex-col">
          <AgentMRI agent={selected} />
        </div>
      )}
    </GlassPanel>
  )
}
