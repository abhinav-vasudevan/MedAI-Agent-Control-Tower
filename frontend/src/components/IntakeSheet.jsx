// Patient intake as a side sheet: the one working form both the landing page
// and the console open. Submits to the real /api/cases/new endpoint.
import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { FileUp, ImagePlus, Loader2, X } from 'lucide-react'
import { Button } from './ui'
import { VoiceRecorder } from './VoiceRecorder'
import { go } from '../lib/hooks'
import { useStore } from '../store/useStore'
import { useUI } from '../store/ui'

const EMPTY = {
  name: '', age: '', gender: 'F', allergies: '', current_meds: '', chief_complaint: '', proposed_drug: '',
  hr: '', sbp: '', dbp: '', spo2: '', temp: '', lab_report_text: '', image_kind: 'wound',
}

function Group({ title, note, children }) {
  return (
    <fieldset className="flex flex-col gap-3 pt-6 first:pt-0">
      <legend className="text-[14px] font-semibold text-ink">{title}</legend>
      {note && <p className="-mt-1.5 text-[12px] text-ink-3 leading-relaxed">{note}</p>}
      {children}
    </fieldset>
  )
}

function Field({ label, className, children }) {
  return (
    <label className={`flex flex-col gap-1.5 ${className || ''}`}>
      <span className="text-[12px] text-ink-2">{label}</span>
      {children}
    </label>
  )
}

function FilePick({ icon: Icon, file, accept, onPick, prompt }) {
  return (
    <label className="flex items-center gap-3 min-h-11 px-3.5 py-2.5 rounded-[4px] border border-dashed border-rule-2 bg-white cursor-pointer text-[12.5px] text-ink-2 hover:border-vein hover:text-ink transition-colors">
      <Icon size={16} className="flex-none text-ink-3" />
      <span className="truncate">{file ? file.name : prompt}</span>
      <input type="file" accept={accept} className="sr-only" onChange={(e) => onPick(e.target.files?.[0] || null)} />
    </label>
  )
}

export function IntakeSheet() {
  const open = useUI((s) => s.intakeOpen)
  const close = useUI((s) => s.closeIntake)
  const newCase = useStore((s) => s.newCase)
  const [f, setF] = useState(EMPTY)
  const [image, setImage] = useState(null)
  const [report, setReport] = useState(null)
  const [voice, setVoice] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const first = useRef()

  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }))

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => first.current?.focus(), 250)
    const onKey = (e) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    document.documentElement.style.overflow = 'hidden'
    return () => { clearTimeout(t); window.removeEventListener('keydown', onKey); document.documentElement.style.overflow = '' }
  }, [open, close])

  const submit = async (e) => {
    e.preventDefault()
    if (!f.name.trim() || !f.age || (!f.chief_complaint.trim() && !voice)) {
      setError('Name, age and a chief complaint (typed or spoken) are required.')
      return
    }
    setError('')
    setBusy(true)
    try {
      await newCase(f, { image, reportFile: report, voiceComplaint: voice })
      setF(EMPTY); setImage(null); setReport(null); setVoice(null)
      close()
      go('/console')
    } catch (err) {
      setError(err.message || 'The case could not be started.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-labelledby="intake-title">
          <motion.div className="absolute inset-0 bg-ink/40" onClick={close}
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
          <motion.form
            onSubmit={submit}
            initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 38, mass: 0.9 }}
            className="absolute right-0 top-0 h-full w-full max-w-[600px] bg-paper border-l border-rule flex flex-col shadow-[-30px_0_60px_-30px_rgb(21_26_36/0.4)]"
          >
            <header className="flex items-start justify-between gap-4 px-6 sm:px-8 pt-6 pb-5 border-b border-rule">
              <div>
                <h2 id="intake-title" className="font-display text-[1.7rem] leading-tight font-semibold">Admit a patient</h2>
                <p className="text-[12.5px] text-ink-3 mt-1 max-w-[52ch]">Runs the real 16-agent pipeline on the local model. Expect 30–90 seconds of genuine inference; you can watch every plate land in the console.</p>
              </div>
              <button type="button" onClick={close} className="p-1.5 -mr-1.5 rounded text-ink-3 hover:text-ink hover:bg-ink/5" aria-label="Close"><X size={18} /></button>
            </header>

            <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-6 divide-y divide-rule [&>fieldset]:pb-6" data-lenis-prevent>
              <Group title="Patient">
                <div className="grid grid-cols-[1fr_96px] gap-3">
                  <Field label="Full name *"><input ref={first} className="field" value={f.name} onChange={set('name')} placeholder="Jane Doe" autoComplete="off" /></Field>
                  <Field label="Age *"><input className="field num" type="number" min="0" max="120" value={f.age} onChange={set('age')} placeholder="45" /></Field>
                </div>
                <div className="grid grid-cols-[140px_1fr] gap-3">
                  <Field label="Sex">
                    <select className="field" value={f.gender} onChange={set('gender')}>
                      <option value="F">Female</option><option value="M">Male</option><option value="O">Other</option>
                    </select>
                  </Field>
                  <Field label="Allergies, comma-separated"><input className="field" value={f.allergies} onChange={set('allergies')} placeholder="Penicillin, sulfa drugs" /></Field>
                </div>
                <Field label="Current medications, comma-separated"><input className="field" value={f.current_meds} onChange={set('current_meds')} placeholder="Amlodipine 5mg, atorvastatin 20mg" /></Field>
              </Group>

              <Group title="Presenting complaint">
                <Field label="Chief complaint, typed or recorded *">
                  <textarea className="field" rows={3} value={f.chief_complaint} onChange={set('chief_complaint')}
                    placeholder="Crushing chest pain radiating to the left arm, sweating and breathlessness since this morning." />
                </Field>
                <VoiceRecorder recorded={voice} onRecorded={setVoice} onClear={() => setVoice(null)} />
                <Field label="Medication under consideration (checked for interactions)"><input className="field" value={f.proposed_drug} onChange={set('proposed_drug')} placeholder="Aspirin 300mg" /></Field>
              </Group>

              <Group title="Vitals" note="Optional. They feed Triage and the live vitals monitor. Anything left blank stays “not provided” everywhere; it is never defaulted to a normal value.">
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">
                  {[['hr', 'HR bpm', '78'], ['sbp', 'SBP', '118'], ['dbp', 'DBP', '76'], ['spo2', 'SpO₂ %', '98'], ['temp', 'Temp °C', '37.0']].map(([k, l, ph]) => (
                    <Field key={k} label={l}><input className="field num" type="number" step={k === 'temp' ? '0.1' : '1'} value={f[k]} onChange={set(k)} placeholder={ph} /></Field>
                  ))}
                </div>
              </Group>

              <Group title="Imaging" note="Optional. Read by the local vision model.">
                <FilePick icon={ImagePlus} file={image} accept="image/*" onPick={setImage} prompt="Upload a wound photo, or an X-ray, CT or MRI scan" />
                {image && (
                  <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Image type">
                    {[['wound', 'Wound or injury photo', 'Read by Triage'], ['scan', 'X-ray, CT or MRI', 'Read by Diagnostic Imaging']].map(([k, l, d]) => (
                      <button type="button" key={k} role="radio" aria-checked={f.image_kind === k} onClick={() => setF((s) => ({ ...s, image_kind: k }))}
                        className={`text-left px-3 py-2.5 rounded-[4px] border transition-colors ${f.image_kind === k ? 'border-ink bg-white' : 'border-rule-2 hover:border-ink/40'}`}>
                        <span className="block text-[12.5px] font-medium">{l}</span>
                        <span className="block text-[11.5px] text-ink-3">{d}</span>
                      </button>
                    ))}
                  </div>
                )}
              </Group>

              <Group title="Lab or referral report" note="Optional. Paste values, or upload a PDF or photo; it is genuinely read (text layer via pypdf, otherwise vision OCR).">
                <textarea className="field num !text-[12px]" rows={2} value={f.lab_report_text} onChange={set('lab_report_text')} placeholder="Troponin I 4.8 ng/mL (ref <0.04), WBC 14.2…" />
                <FilePick icon={FileUp} file={report} accept=".pdf,image/*,.txt" onPick={setReport} prompt="Upload a PDF or photo of the report" />
              </Group>
            </div>

            <footer className="px-6 sm:px-8 py-4 border-t border-rule bg-sheet flex flex-wrap items-center gap-3">
              {error && <p className="w-full text-[12.5px] text-artery" role="alert">{error}</p>}
              <Button type="submit" variant="ink" size="lg" disabled={busy} className="flex-1 sm:flex-none">
                {busy ? <Loader2 size={16} className="animate-spin" /> : null}
                {busy ? 'Starting the case…' : 'Admit and run the pipeline'}
              </Button>
              <Button variant="quiet" size="lg" onClick={close}>Cancel</Button>
            </footer>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  )
}
