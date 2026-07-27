import { useState } from 'react'
import { UserCheck, Check, X, Pencil, SearchCheck, TriangleAlert, RefreshCw } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'

const CHECKPOINT_LABEL = {
  diagnosis_review: 'Diagnosis Review',
  medication_safety: 'Medication Safety',
  prescription_approval: 'AI-Recommended Prescription',
  discharge_approval: 'Discharge Approval',
}

export function HITLView() {
  const hitlQueue = useStore((s) => s.hitlQueue)
  const approve = useStore((s) => s.approve)
  const [notes, setNotes] = useState({})

  const act = (item, action) => {
    approve(item.case_id, item.checkpoint, action, notes[item.case_id + item.checkpoint] || '')
  }

  return (
    <GlassPanel className="flex-1 flex flex-col overflow-hidden">
      <PanelHeader icon={UserCheck} title="Human-in-the-Loop Review Queue" subtitle="Nothing reaches the patient without clinician sign-off" />
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
        {hitlQueue.length === 0 && (
          <div className="flex-1 flex items-center justify-center text-[13px] text-[var(--ink-faint)]">
            No approvals pending — the queue is clear.
          </div>
        )}
        {hitlQueue.map((item) => (
          <div key={`${item.case_id}-${item.checkpoint}`} className="rounded-xl border border-black/[0.07] bg-black/[0.02] p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="font-display font-semibold text-[13.5px]">{item.patient_name}</div>
                <div className="text-[11px] text-[var(--ink-faint)]">{CHECKPOINT_LABEL[item.checkpoint] || item.checkpoint} · requested by {item.agent}</div>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-semibold" style={{ background: 'rgba(219,74,97,0.14)', color: 'var(--crimson-glow)', border: '1px solid rgba(219,74,97,0.35)' }}>
                Awaiting decision
              </span>
            </div>

            {item.payload?.revision_round > 0 && (
              <div
                className="text-[12px] leading-relaxed rounded-lg p-3 flex items-start gap-2"
                style={{ background: 'var(--violet-pastel)', border: '1px solid rgba(122,90,209,0.3)', color: 'var(--ink)' }}
              >
                <RefreshCw size={14} className="flex-none mt-0.5" style={{ color: 'var(--violet-glow)' }} />
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide mb-1" style={{ color: 'var(--violet-glow)' }}>
                    Revision {item.payload.revision_round} — self-healed after rejection
                  </div>
                  You rejected the previous proposal ("{item.payload.prior_rejection_note}") — Supervisor + Verifier
                  had the agent reconsider. Review the updated conclusion below.
                </div>
              </div>
            )}

            {item.payload?.supervisor_case_brief && (
              <div className="text-[12px] leading-relaxed rounded-lg p-3" style={{ background: 'var(--blue-pastel)', border: '1px solid rgba(47,95,163,0.25)', color: 'var(--ink)' }}>
                <div className="text-[10px] font-semibold uppercase tracking-wide mb-1" style={{ color: 'var(--blue-glow)' }}>Supervisor Agent — case brief</div>
                {item.payload.supervisor_case_brief}
              </div>
            )}

            {item.payload?.verifier_note && (
              <div
                className="text-[12px] leading-relaxed rounded-lg p-3 flex items-start gap-2"
                style={{
                  background: item.payload.verifier_confirmed ? 'var(--teal-pastel)' : 'var(--amber-pastel)',
                  border: `1px solid ${item.payload.verifier_confirmed ? 'rgba(18,138,115,0.3)' : 'rgba(166,116,14,0.35)'}`,
                  color: 'var(--ink)',
                }}
              >
                {item.payload.verifier_confirmed
                  ? <SearchCheck size={14} className="flex-none mt-0.5" style={{ color: 'var(--teal-glow)' }} />
                  : <TriangleAlert size={14} className="flex-none mt-0.5" style={{ color: 'var(--amber-glow)' }} />}
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wide mb-1"
                       style={{ color: item.payload.verifier_confirmed ? 'var(--teal-glow)' : 'var(--amber-glow)' }}>
                    Verifier Agent — {item.payload.verifier_confirmed ? 'confirmed' : 'flagged a concern'}
                  </div>
                  {item.payload.verifier_note}
                </div>
              </div>
            )}

            <pre className="text-[11px] font-mono text-[var(--ink-soft)] bg-black/[0.03] border border-black/[0.05] rounded-lg p-3 overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(item.payload, null, 2)}
            </pre>

            <input
              placeholder="Optional clinician note…"
              value={notes[item.case_id + item.checkpoint] || ''}
              onChange={(e) => setNotes({ ...notes, [item.case_id + item.checkpoint]: e.target.value })}
              className="text-[12px] bg-black/[0.02] border border-black/[0.08] rounded-lg px-3 py-2 outline-none focus:border-[var(--teal-glow)]/50"
            />

            <div className="flex items-center gap-2">
              <button onClick={() => act(item, 'approve')} className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg font-medium" style={{ background: 'rgba(18,168,140,0.14)', color: 'var(--teal-glow)', border: '1px solid rgba(18,168,140,0.35)' }}>
                <Check size={13} /> Approve
              </button>
              <button onClick={() => act(item, 'edit')} className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg font-medium" style={{ background: 'rgba(179,127,20,0.14)', color: 'var(--amber-glow)', border: '1px solid rgba(179,127,20,0.35)' }}>
                <Pencil size={13} /> Approve with edit
              </button>
              <button onClick={() => act(item, 'reject')} className="flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-lg font-medium" style={{ background: 'rgba(219,74,97,0.14)', color: 'var(--crimson-glow)', border: '1px solid rgba(219,74,97,0.35)' }}>
                <X size={13} /> Reject
              </button>
            </div>
          </div>
        ))}
      </div>
    </GlassPanel>
  )
}
