import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion, useMotionValueEvent, useScroll, useTransform, useSpring } from 'framer-motion'
import Lenis from 'lenis'
import { ArrowRight, ArrowUpRight, Award } from 'lucide-react'
import { Button, Kbd, Plate, PlateHead, Wordmark } from '../ui'
import { AtlasFlat } from '../atlas/AtlasFlat'
import { useAtlasStates } from '../atlas/useAtlasStates'
import { OrchestrationFigure } from '../OrchestrationFigure'
import { PLATE_BY_ID } from '../../lib/agents'
import { statusOf } from '../../lib/status'
import { go, useMediaQuery, usePrefersReducedMotion } from '../../lib/hooks'
import { useStore, useActiveCases } from '../../store/useStore'
import { useUI } from '../../store/ui'

const AtlasScene = lazy(() => import('../atlas/AtlasScene'))

const REPO = 'https://github.com/abhinav-vasudevan/MedAI-Agent-Control-Tower'

const CHAPTERS = [
  {
    title: 'Plate by plate.',
    body: 'Every agent lays down one transparent layer of the case. Triage settles on intake, diagnosis on the labs. Sixteen plates, stacked, are the patient record.',
    focus: [],
  },
  {
    title: 'Every judgment is a real model call.',
    body: 'Triage, imaging, labs and diagnosis each call the local model for real. Latency and tokens are measured per call, never estimated, and nothing on screen is a template.',
    focus: ['triage', 'imaging', 'labs', 'diagnosis'],
  },
  {
    title: 'Failures heal. Conclusions get checked.',
    body: 'A timeout or a malformed answer goes to the Supervisor, which retries or degrades with a visible alert. The Verifier independently re-checks triage, diagnosis and pharmacy against the same evidence.',
    focus: ['supervisor', 'verifier'],
  },
  {
    title: 'The clinician has the last word.',
    body: 'Plates VIII and XII are human. Reject a conclusion and the agent must reason again against your objection, up to two rounds, before your own call governs the case.',
    focus: ['clinical_review', 'discharge_planning'],
  },
  {
    title: 'One case, sealed.',
    body: 'Every event, handoff and decision is SHA-256 hash-chained into an audit ledger the console re-verifies live. The stack is complete, and it can prove it.',
    focus: [],
  },
]

const EASE = [0.16, 1, 0.3, 1]

function useLenis(enabled) {
  useEffect(() => {
    if (!enabled) return
    const lenis = new Lenis({ lerp: 0.11, smoothWheel: true })
    let id
    const raf = (t) => { lenis.raf(t); id = requestAnimationFrame(raf) }
    id = requestAnimationFrame(raf)
    return () => { cancelAnimationFrame(id); lenis.destroy() }
  }, [enabled])
}

function TopNav() {
  const connected = useStore((s) => s.connected)
  const openIntake = useUI((s) => s.openIntake)
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])
  return (
    <header className={`fixed top-0 inset-x-0 z-40 transition-[background-color,border-color,backdrop-filter] duration-300 border-b ${scrolled ? 'bg-paper/85 backdrop-blur-md border-rule' : 'border-transparent'}`}>
      <div className="mx-auto max-w-[1440px] px-4 sm:px-8 h-16 flex items-center justify-between">
        <a href="#/" className="no-underline"><Wordmark /></a>
        <nav className="flex items-center gap-1.5 sm:gap-3">
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[12px] text-ink-3 mr-2">
            <span className={`w-1.5 h-1.5 rounded-full ${connected ? 'bg-vein blink' : 'bg-artery'}`} />
            {connected ? 'Backend live' : 'Backend offline'}
          </span>
          <Button variant="quiet" size="sm" onClick={() => go('/console')} className="hidden sm:inline-flex">Control tower</Button>
          <Button variant="ink" size="sm" onClick={openIntake}>Admit a patient</Button>
        </nav>
      </div>
    </header>
  )
}

function HeroCopy() {
  const openIntake = useUI((s) => s.openIntake)
  return (
    <div>
      <h1 className="font-display text-[clamp(2.6rem,4.9vw,4.9rem)] leading-[0.95] font-semibold text-ink text-balance">
        Sixteen agents. One patient. Nothing simulated.
      </h1>
      <p className="mt-6 text-[clamp(1rem,1.25vw,1.15rem)] leading-relaxed text-ink-2 max-w-[46ch]">
        MED_AI runs a real patient from ambulance to follow-up through a 16-agent pipeline on a local model.
        A Supervisor heals failures, a Verifier checks every high-stakes conclusion, and a clinician signs off before anything reaches the patient.
      </p>
      <div className="mt-8 flex flex-wrap items-center gap-3">
        <Button variant="ink" size="lg" onClick={openIntake}>
          Admit a patient <ArrowRight size={17} />
        </Button>
        <Button variant="line" size="lg" onClick={() => go('/console')}>Open the control tower</Button>
      </div>
      <p className="mt-8 flex items-start gap-2 text-[12.5px] text-ink-3 max-w-[48ch]">
        <Award size={15} className="flex-none mt-px text-artery" />
        <span>Mercury Award winner, L&amp;T Technology Services Global Open Hack 2026, Bengaluru.</span>
      </p>
    </div>
  )
}

function Chapter({ chapter, index }) {
  return (
    <motion.div
      key={index}
      initial={{ opacity: 0, y: 18, filter: 'blur(4px)' }}
      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -14, filter: 'blur(4px)' }}
      transition={{ duration: 0.42, ease: EASE }}
    >
      <h2 className="font-display text-[clamp(2.2rem,4.2vw,4rem)] leading-[0.98] font-semibold text-ink text-balance">
        {chapter.title}
      </h2>
      <p className="mt-6 text-[clamp(1rem,1.2vw,1.12rem)] leading-relaxed text-ink-2 max-w-[44ch]">{chapter.body}</p>
    </motion.div>
  )
}

function HoverCard({ id, states }) {
  const plate = id && PLATE_BY_ID[id]
  return (
    <AnimatePresence>
      {plate && (
        <motion.div
          key={id}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 6 }}
          transition={{ duration: 0.22, ease: EASE }}
          className="plate absolute right-6 bottom-8 w-[300px] p-4 pointer-events-none"
          style={{ boxShadow: 'var(--shadow-lift)' }}
        >
          <div className="flex items-baseline gap-2">
            <span className={`num text-[11px] ${plate.human ? 'text-artery' : 'text-ink-3'}`}>PLATE {plate.numeral}</span>
            <span className="text-[14px] font-semibold">{plate.name}</span>
          </div>
          <p className="mt-2 text-[12.5px] leading-relaxed text-ink-2">{plate.role}</p>
          <p className="mt-2 text-[12px] font-medium" style={{ color: statusOf(states[plate.id] === 'attention' ? 'failed' : states[plate.id]).color }}>
            {states[plate.id] === 'attention' ? 'Waiting for a clinician' : `Live: ${statusOf(states[plate.id]).label}`}
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

// Desktop: a 560vh track with a sticky viewport. The left column moves from
// the hero copy through five chapters; the right is the live 3D stack.
function PinnedAtlas() {
  const track = useRef()
  const states = useAtlasStates()
  const { scrollYProgress } = useScroll({ target: track, offset: ['start start', 'end end'] })
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 })
  const assemble = useTransform(smooth, [0.1, 0.92], [0, 1], { clamp: true })
  const [step, setStep] = useState(-1)
  const [hovered, setHovered] = useState(null)

  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    const next = v < 0.12 ? -1 : Math.min(CHAPTERS.length - 1, Math.floor(((v - 0.12) / 0.86) * CHAPTERS.length))
    setStep((s) => (s === next ? s : next))
  })

  const focus = useMemo(() => new Set(step >= 0 ? CHAPTERS[step].focus : []), [step])

  return (
    <section ref={track} className="relative" style={{ height: '560vh' }}>
      <div className="sticky top-0 h-screen overflow-hidden">
        <div className="absolute inset-0 grid grid-cols-12">
          <div className="col-span-7 col-start-6 relative">
            <Suspense fallback={<AtlasFlat states={states} className="absolute inset-0 m-auto w-[78%] h-[78%]" />}>
              <AtlasScene progress={assemble} states={states} focus={focus} hoveredId={hovered} onHover={setHovered} />
            </Suspense>
            <HoverCard id={hovered} states={states} />
          </div>
        </div>

        <div className="relative z-10 mx-auto max-w-[1440px] h-full px-8 grid grid-cols-12 items-center pointer-events-none">
          <div className="col-span-6 xl:col-span-5 pointer-events-auto">
            <AnimatePresence mode="wait">
              {step < 0 ? (
                <motion.div key="hero" exit={{ opacity: 0, y: -14, filter: 'blur(4px)' }} transition={{ duration: 0.38, ease: EASE }}>
                  <HeroCopy />
                </motion.div>
              ) : (
                <Chapter key={step} chapter={CHAPTERS[step]} index={step} />
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* chapter index — position in the sequence carries meaning */}
        <ol className="absolute left-8 bottom-10 z-10 flex items-center gap-2" aria-label="Chapters">
          {CHAPTERS.map((c, i) => (
            <li key={c.title} className="h-[3px] rounded-full transition-all duration-500 ease-[var(--ease-damped)]"
                style={{ width: i === step ? 36 : 14, background: i <= step ? 'var(--color-ink)' : 'var(--color-rule-2)' }} />
          ))}
        </ol>
        <AnimatePresence>
          {step < 0 && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}
              className="absolute left-8 bottom-16 z-10 flex items-center gap-3 text-[12px] text-ink-3"
            >
              Scroll to assemble the case
              <span className="block w-8 h-px bg-ink/40 breathe" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  )
}

// Small screens and reduced motion: the same story, unpinned, on the flat twin.
function StackedAtlas() {
  const states = useAtlasStates()
  return (
    <section className="px-4 sm:px-8 pt-28 pb-16 mx-auto max-w-[1440px]">
      <HeroCopy />
      <AtlasFlat states={states} className="mt-10 w-full max-w-[520px] mx-auto h-auto" />
      <div className="mt-12 flex flex-col gap-12">
        {CHAPTERS.map((c) => (
          <div key={c.title}>
            <h2 className="font-display text-[2.1rem] leading-[1] font-semibold text-balance">{c.title}</h2>
            <p className="mt-4 text-[1rem] leading-relaxed text-ink-2 max-w-[60ch]">{c.body}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function Reveal({ children, className, delay = 0 }) {
  return (
    <motion.div
      className={className}
      initial={{ opacity: 0, y: 28, clipPath: 'inset(0 0 18% 0)' }}
      whileInView={{ opacity: 1, y: 0, clipPath: 'inset(0 0 0% 0)' }}
      viewport={{ once: true, margin: '-12% 0px' }}
      transition={{ duration: 0.8, ease: EASE, delay }}
    >
      {children}
    </motion.div>
  )
}

const TECH_HEAL = [
  ['A real failure', 'Model timeout, dropped connection or malformed JSON, caught as a real exception.'],
  ['Supervisor authorises a retry', 'A real Supervisor call hands the failing agent a fresh attempt, up to two times.'],
  ['Graceful degradation', 'Still failing? The case continues on a clearly labelled fallback and raises an alert instead of hanging.'],
]
const CLIN_HEAL = [
  ['The clinician rejects', 'At any gate (diagnosis, medication safety, prescription, discharge), with a reason.'],
  ['The objection is handed back', 'The Supervisor passes the stated reason to the agent being questioned.'],
  ['The agent reasons again', 'A new model call that has to reckon with the objection, not repeat itself.'],
  ['The Verifier re-checks', 'An independent cross-check of the revised conclusion against the evidence.'],
  ['Back to the same clinician', 'Up to two rounds. After that, the clinician’s own call governs.'],
]

function HealList({ steps, accent }) {
  return (
    <ol className="relative mt-6 flex flex-col">
      {steps.map(([t, d], i) => (
        <motion.li
          key={t}
          initial={{ opacity: 0, x: -10 }}
          whileInView={{ opacity: 1, x: 0 }}
          viewport={{ once: true, margin: '-10% 0px' }}
          transition={{ duration: 0.5, ease: EASE, delay: i * 0.08 }}
          className="grid grid-cols-[36px_1fr] gap-3 pb-6 last:pb-0 relative"
        >
          {i < steps.length - 1 && <span className="absolute left-[11px] top-7 bottom-1 w-px bg-rule-2" />}
          <span className="num w-[23px] h-[23px] rounded-[3px] border flex items-center justify-center text-[11px] bg-sheet"
                style={{ borderColor: accent, color: accent }}>{i + 1}</span>
          <div>
            <p className="text-[15px] font-semibold text-ink">{t}</p>
            <p className="mt-1 text-[14px] leading-relaxed text-ink-2 max-w-[48ch]">{d}</p>
          </div>
        </motion.li>
      ))}
    </ol>
  )
}

function SessionLedger() {
  const totals = useStore((s) => s.totals)
  const events = useStore((s) => s.events)
  const cases = useStore((s) => s.cases)
  const active = useActiveCases()
  const done = Object.values(cases).filter((c) => c.status === 'completed').length
  const avg = totals.latencyCount ? Math.round(totals.latencyMsSum / totals.latencyCount) : 0
  const chainOk = events.every((e, i) => i === 0 || e.prev_hash === events[i - 1].hash)
  const rows = [
    ['Cases completed', done], ['Cases running', active.length], ['Real model calls', totals.llmCalls],
    ['Tokens processed', totals.tokens.toLocaleString()], ['Average step latency', avg ? `${(avg / 1000).toFixed(1)} s` : '—'],
    ['Events on the ledger', events.length.toLocaleString()],
  ]
  return (
    <div>
      <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border-t border-rule">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 py-4 border-b border-rule sm:pr-8">
            <dt className="text-[14px] text-ink-2">{k}</dt>
            <dd className="num text-[22px] font-medium text-ink">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-[13px] text-ink-3">
        {events.length === 0
          ? 'Nothing has run in this session yet. Admit a patient and these fill with real measurements.'
          : chainOk ? 'Hash chain verified in this browser, event by event.' : 'Hash chain mismatch detected. See the audit ledger.'}
      </p>
    </div>
  )
}

export function Landing() {
  const reduced = usePrefersReducedMotion()
  const wide = useMediaQuery('(min-width: 1024px)')
  // Scroll-scrubbed 3D only moves when the visitor scrolls, so it stays on
  // for reduced-motion users too; reduced motion drops the smooth-scroll
  // inertia and ambient loops instead.
  const rich = wide
  const openIntake = useUI((s) => s.openIntake)
  useLenis(!reduced)

  return (
    <div className="grain relative">
      <TopNav />
      <main className="relative z-[1]">
        {rich ? <PinnedAtlas /> : <StackedAtlas />}

        <section className="mx-auto max-w-[1440px] px-4 sm:px-8 py-24 sm:py-32">
          <Reveal className="max-w-[760px]">
            <h2 className="font-display text-[clamp(2rem,3.6vw,3.4rem)] leading-[1] font-semibold text-balance">The real graph, running live.</h2>
            <p className="mt-5 text-[1.05rem] leading-relaxed text-ink-2 max-w-[60ch]">
              Agents never call each other directly. Every handoff passes through shared graph state and the event bus, and every line below lights only when a real handoff crosses it.
            </p>
          </Reveal>
          <Reveal delay={0.1} className="mt-10">
            <Plate className="overflow-hidden">
              <PlateHead fig="Fig. 1" title="Agent orchestration" note="Hover any plate for its role and live status." />
              <div className="p-3 sm:p-5"><OrchestrationFigure /></div>
            </Plate>
          </Reveal>
        </section>

        <section className="border-y border-rule bg-paper-2/60">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-24 sm:py-32 grid grid-cols-1 lg:grid-cols-12 gap-16">
            <div className="lg:col-span-4">
              <Reveal>
                <h2 className="font-display text-[clamp(2rem,3.6vw,3.4rem)] leading-[1] font-semibold text-balance">Self-healing that re-reasons, not just retries.</h2>
                <p className="mt-5 text-[1.05rem] leading-relaxed text-ink-2">Two distinct paths, both real. A human always has the last word; the system just isn’t allowed to ignore the first “no”.</p>
              </Reveal>
            </div>
            <div className="lg:col-span-4">
              <h3 className="text-[13px] font-semibold text-ochre-ink">When a call fails</h3>
              <HealList steps={TECH_HEAL} accent="var(--color-ochre-ink)" />
            </div>
            <div className="lg:col-span-4">
              <h3 className="text-[13px] font-semibold text-artery">When a clinician disagrees</h3>
              <HealList steps={CLIN_HEAL} accent="var(--color-artery)" />
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1440px] px-4 sm:px-8 py-24 sm:py-32 grid grid-cols-1 lg:grid-cols-12 gap-12">
          <Reveal className="lg:col-span-4">
            <h2 className="font-display text-[clamp(2rem,3.6vw,3.4rem)] leading-[1] font-semibold text-balance">This session, measured.</h2>
            <p className="mt-5 text-[1.05rem] leading-relaxed text-ink-2">Read straight from the live event stream: no seeded numbers, no demo counters.</p>
          </Reveal>
          <Reveal delay={0.1} className="lg:col-span-8"><SessionLedger /></Reveal>
        </section>

        <section className="bg-ink text-paper">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-24 sm:py-32">
            <Reveal>
              <h2 className="font-display text-[clamp(2.6rem,6vw,6rem)] leading-[0.95] font-semibold text-balance max-w-[14ch]">
                Put a patient on the table.
              </h2>
            </Reveal>
            <div className="mt-10 flex flex-wrap items-center gap-3">
              <Button variant="artery" size="lg" onClick={openIntake}>Admit a patient <ArrowRight size={17} /></Button>
              <Button variant="onInk" size="lg" onClick={() => go('/console')}>
                Open the control tower
              </Button>
              <span className="hidden md:inline-flex items-center gap-1.5 text-[12.5px] text-paper/60 ml-2">Anywhere: <Kbd>Ctrl</Kbd><Kbd>K</Kbd></span>
            </div>
          </div>
          <footer className="border-t border-paper/15">
            <div className="mx-auto max-w-[1440px] px-4 sm:px-8 py-8 flex flex-col md:flex-row md:items-center justify-between gap-4 text-[12.5px] text-paper/60">
              <span>MED_AI Agent Control Tower. Mercury Award, L&amp;T Technology Services Global Open Hack 2026, Bengaluru.</span>
              <span className="flex items-center gap-5">
                <span>Decision support only. Not a certified diagnostic device.</span>
                <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-paper hover:underline">
                  Source <ArrowUpRight size={13} />
                </a>
              </span>
            </div>
          </footer>
        </section>
      </main>
    </div>
  )
}
