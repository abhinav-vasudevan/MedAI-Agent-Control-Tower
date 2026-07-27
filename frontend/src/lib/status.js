// Single source of truth mapping agent/case status -> validated color + label.
// Colors are the data-safe categorical/status steps from the palette (see index.css).
export const STATUS_META = {
  running: { color: 'var(--status-info)', glow: 'var(--blue-glow)', label: 'Running' },
  healthy: { color: 'var(--status-good)', glow: 'var(--teal-glow)', label: 'Healthy' },
  healed: { color: 'var(--status-info)', glow: 'var(--blue-glow)', label: 'Healed' },
  healing: { color: 'var(--status-warning)', glow: 'var(--amber-glow)', label: 'Retrying' },
  failed: { color: 'var(--status-critical)', glow: 'var(--crimson-glow)', label: 'Failed' },
  idle: { color: 'var(--status-idle)', glow: '#8b93a3', label: 'Idle' },
}

export function statusMeta(status) {
  return STATUS_META[status] || STATUS_META.idle
}

// Resolved hex values for contexts that can't resolve CSS custom properties
// — Three.js/WebGL materials and <canvas> 2D contexts have no DOM CSS cascade,
// so `var(--status-good)` silently fails there (renders gray). Must mirror
// the hex values in index.css exactly.
export const STATUS_HEX = {
  running: '#3f6fe0',
  healthy: '#12a88c',
  healed: '#3f6fe0',
  healing: '#b37f14',
  failed: '#db4a61',
  idle: '#5b6472',
}

export function statusHex(status) {
  return STATUS_HEX[status] || STATUS_HEX.idle
}

export const SEVERITY_META = {
  critical: { color: 'var(--status-critical)', label: 'Critical' },
  warning: { color: 'var(--status-warning)', label: 'Warning' },
  routine: { color: 'var(--status-good)', label: 'Routine' },
  urgent: { color: 'var(--status-warning)', label: 'Urgent' },
}
