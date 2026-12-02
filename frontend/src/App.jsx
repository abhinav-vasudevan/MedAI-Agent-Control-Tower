import { useEffect } from 'react'
import { Landing } from './components/landing/Landing'
import { Console } from './components/console/Console'
import { IntakeSheet } from './components/IntakeSheet'
import { CommandPalette } from './components/CommandPalette'
import { go, useRoute } from './lib/hooks'
import { useStore } from './store/useStore'
import { useUI } from './store/ui'

export default function App() {
  const init = useStore((s) => s.init)
  const { area, view } = useRoute()

  useEffect(() => { init() }, [init])

  // Esc closes a detail view back to the console overview (when no sheet or
  // palette is open — those own Esc themselves).
  useEffect(() => {
    const on = (e) => {
      const ui = useUI.getState()
      if (e.key !== 'Escape' || ui.intakeOpen || ui.paletteOpen) return
      if (area === 'console' && view !== 'overview') go('/console')
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [area, view])

  useEffect(() => { window.scrollTo(0, 0) }, [area])

  return (
    <>
      {area === 'console' ? <Console view={view} /> : <Landing />}
      <IntakeSheet />
      <CommandPalette />
    </>
  )
}
