import { useEffect, useState, useSyncExternalStore } from 'react'

// One shared 1s clock for every "Ns ago" label, instead of an interval per
// component — subscribers re-render together, once a second.
let nowSec = Date.now() / 1000
const listeners = new Set()
let timer = null
function subscribeNow(cb) {
  listeners.add(cb)
  if (!timer) {
    timer = setInterval(() => {
      nowSec = Date.now() / 1000
      listeners.forEach((l) => l())
    }, 1000)
  }
  return () => {
    listeners.delete(cb)
    if (!listeners.size) { clearInterval(timer); timer = null }
  }
}
export function useNow() {
  return useSyncExternalStore(subscribeNow, () => nowSec)
}

export function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)'
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setReduced(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return reduced
}

export function useMediaQuery(query) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const on = () => setMatch(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return match
}

// Tiny hash router: '#/' landing, '#/console', '#/console/<view>'.
function readHash() {
  const h = window.location.hash.replace(/^#/, '') || '/'
  const parts = h.split('/').filter(Boolean)
  return { area: parts[0] || 'home', view: parts[1] || 'overview' }
}
export function useRoute() {
  const [route, setRoute] = useState(readHash)
  useEffect(() => {
    const on = () => setRoute(readHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])
  return route
}
export function go(path) {
  window.location.hash = path
}

export function ago(now, ts) {
  const s = Math.max(0, Math.round(now - ts))
  if (s < 60) return `${s}s ago`
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  return new Date(ts * 1000).toLocaleTimeString()
}

export function clock(ts) {
  return new Date(ts * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}
