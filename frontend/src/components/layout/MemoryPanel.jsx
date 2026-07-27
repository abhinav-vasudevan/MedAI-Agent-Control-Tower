import { MemoryStick, Database, Cpu } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'

export function MemoryPanel() {
  const systemMetrics = useStore((s) => s.systemMetrics)
  const memoryByPatient = useStore((s) => s.memoryByPatient)
  const patients = Object.values(memoryByPatient).sort((a, b) => b.ts - a.ts)

  return (
    <GlassPanel className="p-0 overflow-hidden">
      <PanelHeader icon={MemoryStick} title="Memory Usage — real, not simulated" subtitle="Agent context window (STM/LTM) + actual process RAM (psutil)" />
      <div className="p-3.5 flex flex-col gap-3.5">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-2 flex items-center gap-1.5">
            <Cpu size={11} /> System RAM (live, psutil)
          </div>
          {systemMetrics ? (
            <div className="grid grid-cols-2 gap-2">
              <MiniBar label="Ollama (model weights)" mb={systemMetrics.ollama_rss_mb} color="var(--violet-glow)" />
              <MiniBar label="Backend process" mb={systemMetrics.backend_rss_mb} color="var(--blue-glow)" />
              <div className="col-span-2 text-[10.5px] text-[var(--ink-faint)] flex justify-between">
                <span>System memory: {systemMetrics.system_mem_used_pct}% used</span>
                <span>{systemMetrics.system_mem_available_gb}GB free of {systemMetrics.system_mem_total_gb}GB</span>
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-[var(--ink-faint)]">Waiting for first heartbeat…</div>
          )}
        </div>

        <div>
          <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-2 flex items-center gap-1.5 justify-between">
            <span className="flex items-center gap-1.5"><Database size={11} /> Per-patient context memory (STM → LTM)</span>
            {patients.length > 0 && <span className="text-[var(--ink-faint)] normal-case tracking-normal">{patients.length} patient{patients.length === 1 ? '' : 's'}</span>}
          </div>
          {patients.length === 0 ? (
            <div className="text-[11px] text-[var(--ink-faint)]">No patient context loaded yet.</div>
          ) : (
            <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
              {patients.map((p) => (
                <div key={p.patient_name} className="flex items-center gap-2.5">
                  <span className="text-[11px] text-[var(--ink-soft)] w-28 truncate flex-none">{p.patient_name}</span>
                  <div className="flex-1 h-1.5 rounded-full bg-black/[0.06] overflow-hidden">
                    <div className="h-full rounded-full bg-[var(--teal-glow)]" style={{ width: `${(p.stm_size / p.stm_limit) * 100}%` }} />
                  </div>
                  <span className="text-[10px] tabular text-[var(--ink-faint)] w-14 text-right flex-none">{p.stm_size}/{p.stm_limit} turns</span>
                </div>
              ))}
              {patients.some((p) => p.summarized_into_ltm) && (
                <div className="text-[10px] text-[var(--ink-faint)] mt-0.5">
                  Oldest turns get summarized into long-term memory (SQLite) when the window overflows.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </GlassPanel>
  )
}

function MiniBar({ label, mb, color }) {
  return (
    <div className="rounded-lg bg-black/[0.025] border border-black/[0.06] px-2.5 py-2">
      <div className="text-[9.5px] uppercase tracking-wide text-[var(--ink-faint)] mb-0.5">{label}</div>
      <div className="font-display font-semibold text-[13px] tabular" style={{ color }}>
        {mb != null ? `${mb.toLocaleString()} MB` : '—'}
      </div>
    </div>
  )
}
