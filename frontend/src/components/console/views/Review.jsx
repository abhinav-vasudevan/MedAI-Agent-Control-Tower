import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Pencil, RefreshCw, SearchCheck, TriangleAlert, X } from 'lucide-react'
import { Button, Empty, Plate, Rich, Tag } from '../../ui'
import { CHECKPOINT_LABEL, shortName } from '../../../lib/agents'
import { ago, useNow } from '../../../lib/hooks'
import { useStore } from '../../../store/useStore'

const SHOWN_ELSEWHERE = new Set(['supervisor_case_brief', 'verifier_note', 'verifier_confirmed', 'revision_round', 'prior_rejection_note'])

function label(k) {
  return k.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
}

function Value({ v }) {
  if (v == null || v === '') return <span className="text-ink-3">not provided</span>
  if (Array.isArray(v)) {
    if (!v.length) return <span className="text-ink-3">none</span>
    if (v.every((x) => typeof x !== 'object')) return <span>{v.join(', ')}</span>
    return (
      <ul className="flex flex-col gap-2">
        {v.map((x, i) => <li key={i} className="pb-2 border-b border-rule last:border-0 last:pb-0"><Value v={x} /></li>)}
      </ul>
    )
  }
  if (typeof v === 'object') {
    return (
      <dl className="grid grid-cols-[minmax(90px,auto)_1fr] gap-x-4 gap-y-1">
        {Object.entries(v).map(([k, x]) => (
          <div key={k} className="contents">
            <dt className="text-[12px] text-ink-3">{label(k)}</dt>
            <dd className="text-[13px] text-ink min-w-0"><Value v={x} /></dd>
          </div>
        ))}
      </dl>
    )
  }
  if (typeof v === 'boolean') return <span>{v ? 'Yes' : 'No'}</span>
  return <Rich text={String(v)} />
}

function Note({ tone, icon: Icon, title, children }) {
  const c = { vein: 'var(--color-vein)', artery: 'var(--color-artery)', ochre: 'var(--color-ochre-ink)' }[tone]
  const bg = { vein: 'var(--color-vein-wash)', artery: 'var(--color-artery-wash)', ochre: 'var(--color-ochre-wash)' }[tone]
  return (
    <div className="rounded-[4px] border p-3.5 flex gap-2.5" style={{ borderColor: `color-mix(in srgb, ${c} 35%, transparent)`, background: bg }}>
      <Icon size={15} className="flex-none mt-0.5" style={{ color: c }} />
      <div className="text-[13px] leading-relaxed text-ink">
        <p className="font-semibold" style={{ color: c }}>{title}</p>
        <div className="mt-0.5">{children}</div>
      </div>
    </div>
  )
}

function Item({ item }) {
  const approve = useStore((s) => s.approve)
  const now = useNow()
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(null)
  const p = item.payload || {}
  const fields = Object.entries(p).filter(([k]) => !SHOWN_ELSEWHERE.has(k))

  const act = async (action) => {
    if (action === 'reject' && !note.trim()) {
      setBusy('need-note')
      return
    }
    setBusy(action)
    try { await approve(item.case_id, item.checkpoint, action, note) } finally { setBusy(null) }
  }

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: 40, transition: { duration: 0.2 } }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="plate overflow-hidden"
      style={{ borderColor: 'rgb(194 47 40 / 0.4)' }}
    >
      <header className="px-5 py-4 border-b border-rule flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-[17px] font-semibold text-ink">{item.patient_name}</h2>
          <p className="text-[12.5px] text-ink-3 mt-0.5">
            {CHECKPOINT_LABEL[item.checkpoint] || item.checkpoint} · requested by {shortName(item.agent)} · {ago(now, item.ts)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {p.revision_round > 0 && <Tag tone="ochre"><RefreshCw size={11} /> Revision {p.revision_round}</Tag>}
          <Tag tone="artery">Awaiting decision</Tag>
        </div>
      </header>

      <div className="p-5 grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6">
        <div className="flex flex-col gap-3 min-w-0">
          {p.revision_round > 0 && (
            <Note tone="ochre" icon={RefreshCw} title={`Reconsidered after your rejection`}>
              You rejected the previous proposal (“{p.prior_rejection_note}”). The Supervisor handed your objection back, the agent reasoned again, and the Verifier re-checked it.
            </Note>
          )}
          {p.supervisor_case_brief && <Note tone="vein" icon={SearchCheck} title="Supervisor case brief"><Rich text={p.supervisor_case_brief} /></Note>}
          {p.verifier_note && (
            <Note tone={p.verifier_confirmed ? 'vein' : 'ochre'} icon={p.verifier_confirmed ? SearchCheck : TriangleAlert}
                  title={`Verifier ${p.verifier_confirmed ? 'confirmed' : 'flagged a concern'}`}>
              <Rich text={p.verifier_note} />
            </Note>
          )}
          <dl className="divide-y divide-rule border-y border-rule">
            {fields.map(([k, v]) => (
              <div key={k} className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-1 sm:gap-4 py-2.5">
                <dt className="text-[12.5px] text-ink-3">{label(k)}</dt>
                <dd className="text-[13px] text-ink min-w-0"><Value v={v} /></dd>
              </div>
            ))}
          </dl>
          <details className="text-[12px] text-ink-3">
            <summary className="cursor-pointer hover:text-ink">Raw payload</summary>
            <pre className="num mt-2 p-3 rounded-[4px] bg-paper border border-rule overflow-x-auto text-[11px]">{JSON.stringify(p, null, 2)}</pre>
          </details>
        </div>

        <div className="xl:border-l xl:border-rule xl:pl-6 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-[12.5px] font-medium text-ink">Clinician note</span>
            <textarea
              className="field"
              rows={4}
              value={note}
              onChange={(e) => { setNote(e.target.value); if (busy === 'need-note') setBusy(null) }}
              placeholder="Your reasoning. Required to reject: the agent must reason against it."
            />
            {busy === 'need-note' && <span className="text-[12px] text-artery">Add a reason so the agent has something to reconsider.</span>}
          </label>
          <Button variant="ink" onClick={() => act('approve')} disabled={!!busy && busy !== 'need-note'}><Check size={15} /> Approve</Button>
          <Button variant="line" onClick={() => act('edit')} disabled={!!busy && busy !== 'need-note'}><Pencil size={14} /> Approve with edit</Button>
          <Button variant="line" onClick={() => act('reject')} disabled={!!busy && busy !== 'need-note'} className="!text-artery hover:!border-artery/60">
            <X size={15} /> Reject and send back
          </Button>
          <p className="text-[11.5px] text-ink-3 leading-relaxed">A rejection triggers a genuine rethink: up to two revised proposals come back here before your call governs.</p>
        </div>
      </div>
    </motion.article>
  )
}

export default function Review() {
  const queue = useStore((s) => s.hitlQueue)
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[14px] text-ink-2 max-w-[70ch]">Nothing reaches the patient without a clinician’s sign-off. Each pending gate below is a genuinely suspended step in a live case.</p>
      {queue.length === 0 && (
        <Plate><Empty title="The queue is clear">Gates for diagnosis, medication safety, prescriptions and discharge appear here the moment a case reaches them.</Empty></Plate>
      )}
      <AnimatePresence initial={false}>
        {queue.map((item) => <Item key={`${item.case_id}-${item.checkpoint}`} item={item} />)}
      </AnimatePresence>
    </div>
  )
}
