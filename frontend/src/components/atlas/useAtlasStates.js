import { useMemo } from 'react'
import { useStore } from '../../store/useStore'
import { PLATES, PLATE_BY_ID } from '../../lib/agents'

const CHECKPOINT_PLATE = {
  diagnosis_review: 'clinical_review',
  medication_safety: 'pharmacy',
  prescription_approval: 'pharmacy',
  discharge_approval: 'discharge_planning',
}

// plate id -> atlas state, derived from the real live agent status plus any
// clinician decision that is waiting (which marks that plate for attention).
export function useAtlasStates() {
  const agentsLive = useStore((s) => s.agentsLive)
  const hitlQueue = useStore((s) => s.hitlQueue)
  return useMemo(() => {
    const out = {}
    for (const p of PLATES) out[p.id] = agentsLive[p.name]?.status || 'idle'
    for (const h of hitlQueue) {
      const id = CHECKPOINT_PLATE[h.checkpoint]
      if (id && PLATE_BY_ID[id]) out[id] = 'attention'
    }
    return out
  }, [agentsLive, hitlQueue])
}
