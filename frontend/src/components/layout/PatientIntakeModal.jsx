import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { X, Upload, Image as ImageIcon, FileText, Loader2, UserPlus, FileUp } from 'lucide-react'
import { useStore } from '../../store/useStore'
import { VoiceRecorder } from './VoiceRecorder'

const EMPTY = {
  name: '', age: '', gender: 'F', allergies: '', current_meds: '',
  chief_complaint: '', proposed_drug: '',
  hr: '', sbp: '', dbp: '', spo2: '', temp: '',
  lab_report_text: '', image_kind: 'wound',
}

export function PatientIntakeModal({ open, onClose }) {
  const newCase = useStore((s) => s.newCase)
  const [fields, setFields] = useState(EMPTY)
  const [imageFile, setImageFile] = useState(null)
  const [reportFile, setReportFile] = useState(null)
  const [voiceBlob, setVoiceBlob] = useState(null)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')

  const set = (k) => (e) => setFields((f) => ({ ...f, [k]: e.target.value }))

  const submit = async (e) => {
    e.preventDefault()
    if (!fields.name.trim() || !fields.age || (!fields.chief_complaint.trim() && !voiceBlob)) {
      setError('Name, age, and a chief complaint (typed or spoken) are required.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      await newCase(fields, { image: imageFile, reportFile, voiceComplaint: voiceBlob })
      setFields(EMPTY)
      setImageFile(null)
      setReportFile(null)
      setVoiceBlob(null)
      onClose()
    } catch (err) {
      setError(err.message || 'Failed to launch case.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
        >
          <motion.div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
          <motion.form
            onSubmit={submit}
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 12 }}
            transition={{ type: 'spring', stiffness: 400, damping: 32 }}
            className="relative w-full max-w-2xl max-h-[88vh] overflow-y-auto glass-strong rounded-2xl border border-black/[0.08] shadow-2xl"
          >
            <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 border-b border-black/[0.07] bg-white/95 backdrop-blur">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'rgba(0,212,170,0.14)', border: '1px solid rgba(0,212,170,0.35)' }}>
                  <UserPlus size={15} className="text-[var(--teal-glow)]" />
                </div>
                <div>
                  <div className="font-display font-semibold text-[14px]">New Patient Intake</div>
                  <div className="text-[10.5px] text-[var(--ink-faint)]">Runs the real 14-agent pipeline on Qwen3-VL, locally — expect 30–90s, not instant.</div>
                </div>
              </div>
              <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-black/[0.05] text-[var(--ink-faint)]"><X size={16} /></button>
            </div>

            <div className="p-6 flex flex-col gap-5">
              <Section title="Demographics">
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Full name *" className="col-span-2">
                    <input required value={fields.name} onChange={set('name')} placeholder="Jane Doe" className="input" />
                  </Field>
                  <Field label="Age *">
                    <input required type="number" min="0" max="120" value={fields.age} onChange={set('age')} placeholder="45" className="input" />
                  </Field>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Gender">
                    <select value={fields.gender} onChange={set('gender')} className="input">
                      <option value="F">Female</option>
                      <option value="M">Male</option>
                      <option value="O">Other</option>
                    </select>
                  </Field>
                  <Field label="Allergies (comma-separated)" className="col-span-2">
                    <input value={fields.allergies} onChange={set('allergies')} placeholder="Penicillin, Sulfa drugs" className="input" />
                  </Field>
                </div>
                <Field label="Current medications (comma-separated)">
                  <input value={fields.current_meds} onChange={set('current_meds')} placeholder="Amlodipine 5mg, Atorvastatin 20mg" className="input" />
                </Field>
              </Section>

              <Section title="Presenting complaint">
                <Field label="Chief complaint — type it, or record it below *">
                  <textarea rows={3} value={fields.chief_complaint} onChange={set('chief_complaint')}
                    placeholder="e.g. Crushing chest pain radiating to the left arm, sweating, shortness of breath since this morning."
                    className="input resize-none" />
                </Field>
                <VoiceRecorder recordedFile={voiceBlob} onRecorded={setVoiceBlob} onClear={() => setVoiceBlob(null)} />
                <Field label="Medication being considered (optional) — checked against interactions">
                  <input value={fields.proposed_drug} onChange={set('proposed_drug')} placeholder="e.g. Aspirin 300mg" className="input" />
                </Field>
              </Section>

              <Section title="Vitals (optional — feeds the Triage Agent and live vitals monitor)">
                <div className="grid grid-cols-5 gap-2.5">
                  <Field label="HR"><input type="number" value={fields.hr} onChange={set('hr')} placeholder="78" className="input" /></Field>
                  <Field label="SBP"><input type="number" value={fields.sbp} onChange={set('sbp')} placeholder="118" className="input" /></Field>
                  <Field label="DBP"><input type="number" value={fields.dbp} onChange={set('dbp')} placeholder="76" className="input" /></Field>
                  <Field label="SpO2 %"><input type="number" value={fields.spo2} onChange={set('spo2')} placeholder="98" className="input" /></Field>
                  <Field label="Temp °C"><input type="number" step="0.1" value={fields.temp} onChange={set('temp')} placeholder="37.0" className="input" /></Field>
                </div>
              </Section>

              <Section title="Imaging (optional — analyzed by a real local vision model, Qwen3-VL)">
                <div className="flex items-center gap-3">
                  <label className="flex-1 flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-dashed border-black/[0.12] hover:border-[var(--teal-glow)]/50 cursor-pointer text-[12px] text-[var(--ink-soft)] transition-colors">
                    <Upload size={14} className="flex-none text-[var(--ink-faint)]" />
                    <span className="truncate">{imageFile ? imageFile.name : 'Upload a photo (wound) or scan (X-ray / CT / MRI)'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => setImageFile(e.target.files?.[0] || null)} />
                  </label>
                  {imageFile && (
                    <select value={fields.image_kind} onChange={set('image_kind')} className="input w-40 flex-none">
                      <option value="wound">Wound / injury photo</option>
                      <option value="scan">X-ray / CT / MRI scan</option>
                    </select>
                  )}
                </div>
                {imageFile && (
                  <div className="flex items-center gap-2 text-[10.5px] text-[var(--ink-faint)]">
                    <ImageIcon size={11} />
                    {fields.image_kind === 'wound' ? 'Read by the Triage Agent to help assign severity.' : 'Read by the Diagnostic Imaging Agent.'}
                  </div>
                )}
              </Section>

              <Section title="Lab / referral report (optional — paste text, or upload a real PDF/photo to be read)">
                <Field label={null}>
                  <textarea rows={2} value={fields.lab_report_text} onChange={set('lab_report_text')}
                    placeholder="Paste lab values, e.g. Troponin I: 4.8 ng/mL (ref <0.04), WBC 14.2..."
                    className="input resize-none font-mono text-[11px]" />
                </Field>
                <label className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg border border-dashed border-black/[0.12] hover:border-[var(--teal-glow)]/50 cursor-pointer text-[12px] text-[var(--ink-soft)] transition-colors">
                  <FileUp size={14} className="flex-none text-[var(--ink-faint)]" />
                  <span className="truncate">{reportFile ? reportFile.name : 'Or upload a PDF / photo of the report — extracted for real (pypdf / vision OCR)'}</span>
                  <input type="file" accept=".pdf,image/*,.txt" className="hidden" onChange={(e) => setReportFile(e.target.files?.[0] || null)} />
                </label>
              </Section>

              {error && <div className="text-[12px] text-[var(--crimson-glow)] px-3 py-2 rounded-lg bg-[rgba(219,74,97,0.1)] border border-[rgba(219,74,97,0.3)]">{error}</div>}

              <div className="flex items-center gap-3 pt-1">
                <button type="submit" disabled={submitting}
                  className="flex items-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-[13px] disabled:opacity-60"
                  style={{ background: 'rgba(0,212,170,0.16)', color: 'var(--teal-glow)', border: '1px solid rgba(0,212,170,0.4)' }}>
                  {submitting ? <Loader2 size={14} className="animate-spin" /> : <UserPlus size={14} />}
                  {submitting ? 'Launching case…' : 'Admit patient — run real pipeline'}
                </button>
                <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-lg text-[13px] text-[var(--ink-faint)] hover:text-[var(--ink)]">Cancel</button>
              </div>
            </div>
          </motion.form>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Section({ title, children }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div className="text-[10.5px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold flex items-center gap-1.5">
        {title}
      </div>
      {children}
    </div>
  )
}

function Field({ label, className, children }) {
  return (
    <label className={`flex flex-col gap-1 ${className || ''}`}>
      {label && <span className="text-[10.5px] text-[var(--ink-faint)]">{label}</span>}
      {children}
    </label>
  )
}
