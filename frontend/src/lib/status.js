// The atlas state vocabulary. One map drives DOM colour, WebGL tint and the
// z-lift a plate takes in 3D ("depth is state").
//   idle     plain plate, resting
//   running  ultramarine, lifted          (vein = flow)
//   healing  ochre, lifted                (retrying under the Supervisor)
//   failed   vermilion, lifted highest    (artery = attention)
//   healthy  printed ink, settled         (done)
//   healed   ultramarine ink, settled     (recovered)
export const STATUS = {
  idle: { label: 'Idle', color: 'var(--color-ink-3)', hex: '#8a909b', lift: 0 },
  running: { label: 'Running', color: 'var(--color-vein)', hex: '#2343b5', lift: 1 },
  healing: { label: 'Retrying', color: 'var(--color-ochre-ink)', hex: '#d49a1a', lift: 1.2 },
  failed: { label: 'Failed', color: 'var(--color-artery)', hex: '#c22f28', lift: 1.5 },
  healthy: { label: 'Done', color: 'var(--color-ink)', hex: '#151a24', lift: 0 },
  healed: { label: 'Recovered', color: 'var(--color-vein)', hex: '#2343b5', lift: 0 },
}

export function statusOf(s) {
  return STATUS[s] || STATUS.idle
}

export const ALERT_COLOR = {
  critical: 'var(--color-artery)',
  warning: 'var(--color-ochre-ink)',
}

export function occupancyTone(frac) {
  if (frac >= 0.92) return { color: 'var(--color-artery)', label: 'Near capacity' }
  if (frac >= 0.75) return { color: 'var(--color-ochre-ink)', label: 'Filling' }
  return { color: 'var(--color-ink)', label: 'Available' }
}
