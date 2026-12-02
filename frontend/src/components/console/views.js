import { lazy } from 'react'
import { LayoutDashboard, UserCheck, Layers, Building2, ShieldPlus, History, ScrollText, BarChart3, FileText } from 'lucide-react'
import { Overview } from './Overview'

// Console view registry: the overview ships with the console; every detail
// view is its own lazily loaded chunk.
const Review = lazy(() => import('./views/Review'))
const Agents = lazy(() => import('./views/Agents'))
const Twin = lazy(() => import('./views/Twin'))
const Healing = lazy(() => import('./views/Healing'))
const Replay = lazy(() => import('./views/Replay'))
const Ledger = lazy(() => import('./views/Ledger'))
const Analytics = lazy(() => import('./views/Analytics'))
const Report = lazy(() => import('./views/Report'))

export const VIEWS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard, el: Overview },
  { id: 'review', label: 'Review queue', icon: UserCheck, el: Review },
  { id: 'agents', label: 'Agents', icon: Layers, el: Agents },
  { id: 'twin', label: 'Hospital twin', icon: Building2, el: Twin },
  { id: 'healing', label: 'Self-healing', icon: ShieldPlus, el: Healing },
  { id: 'replay', label: 'Case replay', icon: History, el: Replay },
  { id: 'ledger', label: 'Audit ledger', icon: ScrollText, el: Ledger },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, el: Analytics },
  { id: 'report', label: 'Case report', icon: FileText, el: Report },
]
