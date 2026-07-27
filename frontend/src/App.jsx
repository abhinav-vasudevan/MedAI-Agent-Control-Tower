import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { TopBar } from './components/layout/TopBar'
import { Dashboard } from './components/layout/Dashboard'
import { HospitalTwin } from './components/twin/HospitalTwin'
import { AgentConstellation } from './components/constellation/AgentConstellation'
import { AgentMRIView } from './components/mri/AgentMRIView'
import { HITLView } from './components/hitl/HITLView'
import { SelfHealView } from './components/selfheal/SelfHealView'
import { AuditLedger } from './components/audit/AuditLedger'
import { CaseReplay } from './components/replay/CaseReplay'
import { Analytics } from './components/analytics/Analytics'
import { FullCaseReport } from './components/report/FullCaseReport'
import { useStore } from './store/useStore'

const VIEWS = {
  twin: HospitalTwin,
  constellation: AgentConstellation,
  mri: AgentMRIView,
  hitl: HITLView,
  selfheal: SelfHealView,
  replay: CaseReplay,
  audit: AuditLedger,
  analytics: Analytics,
  report: FullCaseReport,
}

export default function App() {
  const init = useStore((s) => s.init)
  const [view, setView] = useState('dashboard')

  useEffect(() => {
    init()
  }, [init])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setView('dashboard') }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const DetailView = view !== 'dashboard' ? VIEWS[view] : null

  return (
    <div className="min-h-screen flex flex-col">
      <TopBar view={view} onBack={() => setView('dashboard')} />
      <main className="flex-1 max-w-[1700px] w-full mx-auto p-5 flex flex-col min-h-0">
        <AnimatePresence mode="wait">
          {view === 'dashboard' ? (
            <motion.div key="dashboard" exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
              <Dashboard onOpen={setView} />
            </motion.div>
          ) : (
            <motion.div
              key={view}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex-1 flex min-h-[calc(100vh-140px)]"
            >
              <DetailView full />
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  )
}
