// The flat twin of the 3D atlas: the same sixteen plates drawn as an
// isometric SVG stack, each named by a leader line in the left margin.
// Used on small screens, with reduced motion, when WebGL is unavailable,
// and while the 3D chunk loads.
import { PLATES } from '../../lib/agents'

const TINT = {
  idle: '#fbfbf8', running: '#dce3f8', healing: '#f7e9c8', failed: '#f7d9d6',
  attention: '#f7d9d6', healthy: '#ffffff', healed: '#e4e9f8',
}
const EDGE = { failed: '#c22f28', attention: '#c22f28', running: '#2343b5', healing: '#b07e14' }
const SLIDE = { running: 22, healing: 26, failed: 30, attention: 28 }
const MARGIN = 150

export function AtlasFlat({ states = {}, className }) {
  const gap = 24
  const n = PLATES.length
  const top = 20
  const height = top + gap * (n - 1) + 120
  return (
    <svg viewBox={`0 0 ${MARGIN + 350} ${height}`} className={className} role="img" aria-label="Sixteen agent plates stacked into one patient case">
      {PLATES.map((p, i) => {
        const state = states[p.id] || 'idle'
        const y = top + (n - 1 - i) * gap
        const x = MARGIN + (SLIDE[state] || 0)
        const labelY = y + 62
        return (
          <g key={p.id}>
            <path
              transform={`translate(${x} ${y})`}
              d="M0 60 L170 0 L330 50 L160 110 Z"
              fill={TINT[state] || TINT.idle}
              fillOpacity={state === 'idle' ? 0.9 : 0.97}
              stroke={EDGE[state] || '#151a24'}
              strokeOpacity={0.75}
              strokeWidth="1"
            />
            <line x1={MARGIN - 8} y1={labelY - 3} x2={x + 2} y2={y + 60} stroke="#151a24" strokeOpacity=".3" strokeWidth=".8" />
            <text x={MARGIN - 12} y={labelY} textAnchor="end" fontFamily="JetBrains Mono Variable, monospace" fontSize="10.5"
                  fill={p.human ? '#c22f28' : EDGE[state] || '#3d4452'}>
              {p.numeral} {p.short}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
