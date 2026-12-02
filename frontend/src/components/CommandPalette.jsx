// Ctrl/⌘+K anywhere: jump to any view, admit a patient, or hold/release
// every active case. Keyboard-first: arrows move, Enter runs, Esc closes.
import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, BookOpen, Pause, Play, Plus, Search } from 'lucide-react'
import clsx from 'clsx'
import { Kbd } from './ui'
import { VIEWS } from './console/views'
import { go } from '../lib/hooks'
import { useStore, useActiveCases } from '../store/useStore'
import { useUI } from '../store/ui'

export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen)
  const setOpen = useUI((s) => s.setPalette)
  const openIntake = useUI((s) => s.openIntake)
  const active = useActiveCases()
  const pauseCase = useStore((s) => s.pauseCase)
  const resumeCase = useStore((s) => s.resumeCase)
  const pending = useStore((s) => s.hitlQueue.length)
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const input = useRef()

  useEffect(() => {
    const on = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(!useUI.getState().paletteOpen) }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [setOpen])

  useEffect(() => { if (open) { setQ(''); setI(0); setTimeout(() => input.current?.focus(), 30) } }, [open])

  const actions = useMemo(() => {
    const list = [
      { id: 'admit', label: 'Admit a patient', icon: Plus, run: openIntake, hint: 'New case' },
      ...VIEWS.map((v) => ({
        id: v.id, label: v.label, icon: v.icon, run: () => go(`/console/${v.id === 'overview' ? '' : v.id}`),
        hint: v.id === 'review' && pending ? `${pending} waiting` : 'Go to',
      })),
      { id: 'atlas', label: 'The atlas (landing page)', icon: BookOpen, run: () => go('/'), hint: 'Go to' },
    ]
    if (active.length) {
      const allPaused = active.every((c) => c.paused)
      list.push(allPaused
        ? { id: 'resume', label: 'Resume every active case', icon: Play, run: () => active.forEach((c) => resumeCase(c.case_id)), hint: `${active.length} held` }
        : { id: 'pause', label: 'Pause every active case', icon: Pause, run: () => active.forEach((c) => !c.paused && pauseCase(c.case_id)), hint: `${active.length} running` })
    }
    const needle = q.trim().toLowerCase()
    return needle ? list.filter((a) => a.label.toLowerCase().includes(needle)) : list
  }, [q, active, pending, openIntake, pauseCase, resumeCase])

  const run = (a) => { setOpen(false); a?.run() }

  const onKey = (e) => {
    if (e.key === 'Escape') setOpen(false)
    if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(actions.length - 1, x + 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)) }
    if (e.key === 'Enter') run(actions[i])
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[70] flex items-start justify-center pt-[14vh] px-4" role="dialog" aria-modal="true" aria-label="Command palette">
          <motion.div className="absolute inset-0 bg-ink/30" onClick={() => setOpen(false)} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} />
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.985 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="plate relative w-full max-w-[560px] overflow-hidden" style={{ boxShadow: 'var(--shadow-lift)' }}
          >
            <div className="flex items-center gap-3 px-4 h-14 border-b border-rule">
              <Search size={17} className="text-ink-3" />
              <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setI(0) }} onKeyDown={onKey}
                placeholder="Jump to a view or run an action…" className="flex-1 bg-transparent outline-none text-[15px] placeholder:text-ink-3"
                aria-activedescendant={actions[i] ? `cmd-${actions[i].id}` : undefined} />
              <Kbd>Esc</Kbd>
            </div>
            <ul className="max-h-[50vh] overflow-y-auto p-1.5" role="listbox" data-lenis-prevent>
              {actions.length === 0 && <li className="px-3 py-6 text-center text-[13px] text-ink-3">No matching action.</li>}
              {actions.map((a, k) => {
                const Icon = a.icon
                return (
                  <li key={a.id} id={`cmd-${a.id}`} role="option" aria-selected={k === i}
                    onMouseEnter={() => setI(k)} onClick={() => run(a)}
                    className={clsx('flex items-center gap-3 h-11 px-3 rounded-[4px] cursor-pointer text-[13.5px]', k === i ? 'bg-ink text-paper' : 'text-ink')}>
                    <Icon size={16} strokeWidth={1.7} className={k === i ? 'text-paper' : 'text-ink-3'} />
                    <span className="flex-1">{a.label}</span>
                    <span className={clsx('text-[11.5px]', k === i ? 'text-paper/70' : 'text-ink-3')}>{a.hint}</span>
                    {k === i && <ArrowRight size={14} />}
                  </li>
                )
              })}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
