import { Suspense } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import clsx from 'clsx'
import { Plus, Search, TriangleAlert, X } from 'lucide-react'
import { Button, Kbd, Wordmark } from '../ui'
import { useNow, go } from '../../lib/hooks'
import { useStore, useActiveCases, useAgentsHealthy, useAvgLatency, useBedTotals } from '../../store/useStore'
import { useUI } from '../../store/ui'
import { VIEWS } from './views'

function NavList({ current, horizontal }) {
  const pending = useStore((s) => s.hitlQueue.length)
  return (
    <ul className={clsx(horizontal ? 'flex gap-1 overflow-x-auto px-4 pb-2' : 'flex flex-col gap-0.5')}>
      {VIEWS.map((v) => {
        const Icon = v.icon
        const on = current === v.id
        return (
          <li key={v.id}>
            <a
              href={`#/console/${v.id}`}
              aria-current={on ? 'page' : undefined}
              className={clsx(
                'relative flex items-center gap-2.5 rounded-[4px] no-underline whitespace-nowrap transition-colors duration-150',
                horizontal ? 'h-8 px-2.5 text-[12.5px]' : 'h-9 px-2.5 text-[13.5px]',
                on ? 'bg-sheet text-ink font-medium shadow-[0_1px_0_rgb(21_26_36/0.06),0_0_0_1px_rgb(21_26_36/0.1)]' : 'text-ink-2 hover:text-ink hover:bg-ink/[0.04]',
              )}
            >
              <Icon size={16} strokeWidth={1.7} className={on ? 'text-ink' : 'text-ink-3'} />
              <span className="flex-1">{v.label}</span>
              {v.id === 'review' && pending > 0 && (
                <span className="num min-w-[20px] h-[18px] px-1 rounded-[3px] bg-artery text-white text-[10.5px] flex items-center justify-center">{pending}</span>
              )}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

function Readings() {
  const active = useActiveCases()
  const beds = useBedTotals()
  const agents = useAgentsHealthy()
  const avg = useAvgLatency()
  const tokens = useStore((s) => s.totals.tokens)
  const sys = useStore((s) => s.systemMetrics)
  const connected = useStore((s) => s.connected)
  const items = [
    ['Active cases', active.length],
    ['Beds', `${beds.occupied}/${beds.capacity}`],
    ['Agents nominal', `${agents.healthy}/${agents.total}`],
    ['Avg latency', avg ? `${(avg / 1000).toFixed(1)}s` : '—'],
    ['Tokens', tokens.toLocaleString()],
    ['Model RAM', sys?.ollama_rss_mb == null ? '—' : sys.ollama_rss_mb >= 1024 ? `${(sys.ollama_rss_mb / 1024).toFixed(1)} GB` : `${sys.ollama_rss_mb} MB`],
    ['System RAM', sys ? `${sys.system_mem_used_pct}%` : '—'],
  ]
  return (
    <div className="flex items-center gap-x-6 gap-y-1 flex-wrap">
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium" style={{ color: connected ? 'var(--color-vein)' : 'var(--color-artery)' }}>
        <span className={clsx('w-1.5 h-1.5 rounded-full', connected ? 'bg-vein blink' : 'bg-artery')} />
        {connected ? 'Live' : 'Reconnecting'}
      </span>
      {items.map(([k, v]) => (
        <span key={k} className="inline-flex items-baseline gap-2 text-[12px]">
          <span className="text-ink-3">{k}</span>
          <span className="num font-medium text-ink">{v}</span>
        </span>
      ))}
    </div>
  )
}

function Alerts() {
  const alerts = useStore((s) => s.alerts)
  const now = useNow()
  const recent = alerts.filter((a) => now - a.ts < 40).slice(0, 3)
  return (
    <div className="no-print fixed right-4 top-4 z-50 w-[min(380px,calc(100vw-2rem))] flex flex-col gap-2 pointer-events-none" aria-live="polite">
      <AnimatePresence initial={false}>
        {recent.map((a) => (
          <motion.div
            key={a.id}
            layout
            initial={{ opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 24, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            className="plate pointer-events-auto p-3 flex items-start gap-2.5"
            style={{ boxShadow: 'var(--shadow-lift)', borderColor: a.level === 'critical' ? 'rgb(194 47 40 / 0.45)' : 'rgb(212 154 26 / 0.55)' }}
          >
            <TriangleAlert size={15} className="flex-none mt-0.5" style={{ color: a.level === 'critical' ? 'var(--color-artery)' : 'var(--color-ochre-ink)' }} />
            <div className="min-w-0 text-[12.5px] leading-snug">
              <p className="font-semibold text-ink">{a.agent}</p>
              <p className="text-ink-2 mt-0.5">{a.message}</p>
            </div>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function Console({ view }) {
  const openIntake = useUI((s) => s.openIntake)
  const setPalette = useUI((s) => s.setPalette)
  const current = VIEWS.find((v) => v.id === view) || VIEWS[0]
  const View = current.el

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="no-print hidden lg:flex flex-col sticky top-0 h-screen border-r border-rule px-3 py-5 bg-paper">
        <a href="#/" className="px-2 no-underline" title="Back to the atlas"><Wordmark /></a>
        <p className="px-2 mt-1.5 text-[11.5px] text-ink-3">Agent Control Tower</p>
        <Button variant="ink" className="mt-6 mx-1" onClick={openIntake}><Plus size={16} /> Admit a patient</Button>
        <nav className="mt-6 flex-1 overflow-y-auto" aria-label="Console">
          <NavList current={current.id} />
        </nav>
        <button
          onClick={() => setPalette(true)}
          className="mx-1 mt-3 h-9 px-2.5 rounded-[4px] border border-rule-2 bg-sheet flex items-center gap-2 text-[12.5px] text-ink-3 hover:text-ink hover:border-ink/40 transition-colors"
        >
          <Search size={14} /> <span className="flex-1 text-left">Jump to…</span> <Kbd>Ctrl</Kbd><Kbd>K</Kbd>
        </button>
      </aside>

      <div className="min-w-0 flex flex-col">
        <header className="no-print sticky top-0 z-30 bg-paper/92 backdrop-blur-md border-b border-rule">
          <div className="lg:hidden flex items-center justify-between px-4 h-14">
            <a href="#/" className="no-underline"><Wordmark /></a>
            <div className="flex items-center gap-1.5">
              <Button variant="quiet" size="sm" onClick={() => setPalette(true)} aria-label="Search"><Search size={16} /></Button>
              <Button variant="ink" size="sm" onClick={openIntake}><Plus size={15} /> Admit</Button>
            </div>
          </div>
          <div className="lg:hidden"><NavList current={current.id} horizontal /></div>
          <div className="px-4 sm:px-6 lg:px-8 py-3 overflow-x-auto"><Readings /></div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <div className="no-print mb-6 flex items-end justify-between gap-4">
            <h1 className="font-display text-[clamp(1.8rem,2.6vw,2.4rem)] leading-none font-semibold">{current.label}</h1>
            {current.id !== 'overview' && (
              <button onClick={() => go('/console')} className="text-[12.5px] text-ink-3 hover:text-ink inline-flex items-center gap-1.5">
                <X size={13} /> Close <Kbd>Esc</Kbd>
              </button>
            )}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={current.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            >
              <Suspense fallback={<div className="h-[60vh]" />}>
                <View />
              </Suspense>
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <Alerts />
    </div>
  )
}
