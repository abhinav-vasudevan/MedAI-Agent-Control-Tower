// CSS custom properties can't be alpha-suffixed as strings (`var(--x)18` is
// invalid CSS) — components that need a translucent wash of a token color
// need the literal hex. This mirrors the accent/status hex values in
// index.css so JS can build `${hex}18`-style rgba-via-hex-alpha strings.
export const TONE_HEX = {
  teal: '#128a73',
  amber: '#a6740e',
  crimson: '#c43e55',
  blue: '#2f5fa3',
  violet: '#6b4fa0',
}

export const STATUS_TOKEN_HEX = {
  'var(--status-good)': '#12a88c',
  'var(--status-warning)': '#b37f14',
  'var(--status-critical)': '#db4a61',
  'var(--status-info)': '#3f6fe0',
  'var(--status-idle)': '#9a9ea6',
  'var(--teal-glow)': '#128a73',
  'var(--amber-glow)': '#a6740e',
  'var(--crimson-glow)': '#c43e55',
  'var(--blue-glow)': '#2f5fa3',
  'var(--violet-glow)': '#6b4fa0',
  'var(--ink-faint)': '#83868f',
}

// Resolve either a bare CSS var() reference or an already-literal hex/color
// string to a literal hex, so callers can safely do `${resolveHex(x)}18`.
export function resolveHex(value) {
  return STATUS_TOKEN_HEX[value] || value
}
