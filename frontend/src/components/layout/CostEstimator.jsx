import { useState } from 'react'
import { DollarSign, Pencil } from 'lucide-react'
import { GlassPanel, PanelHeader } from '../common/GlassPanel'
import { useStore } from '../../store/useStore'

// Illustrative cloud-API pricing tiers ($ per 1M tokens), representative of
// budget / flagship / premium hosted-model pricing as of this build — not
// pulled from a live pricing feed, so labeled "illustrative" rather than
// presented as a real bill. The point isn't precision, it's the real,
// measured token counts against a plausible comparison — this pipeline's
// actual cost is $0, it runs on local Ollama.
const TIERS = {
  low: { label: 'Low', hint: 'budget cloud model', input: 0.15, output: 0.6 },
  medium: { label: 'Medium', hint: 'flagship cloud model', input: 2.5, output: 10 },
  high: { label: 'High', hint: 'premium cloud model', input: 15, output: 75 },
}

function fmtUSD(n) {
  if (n < 0.01) return `$${n.toFixed(4)}`
  return `$${n.toFixed(2)}`
}

// Slider (knob) control alongside the existing numeric field — either one
// edits the same real state, so dragging the knob recalculates the cost
// live, same as typing a number does.
function RateSlider({ label, value, onChange, min, max, step, accent }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-[11.5px] text-[var(--ink-soft)] w-[150px] flex-none">{label}</span>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range-slider flex-1"
        style={{ '--accent': accent, '--pct': `${((value - min) / (max - min)) * 100}%` }}
      />
      <input
        type="number" step={step} min={min} value={value}
        onChange={(e) => onChange(Number(e.target.value) || 0)}
        className="input w-20 flex-none"
      />
    </div>
  )
}

export function CostEstimator() {
  const tokensIn = useStore((s) => s.totals.tokensIn)
  const tokensOut = useStore((s) => s.totals.tokensOut)
  const llmCalls = useStore((s) => s.totals.llmCalls)
  const [tier, setTier] = useState('medium')
  const [editing, setEditing] = useState(false)
  const [customIn, setCustomIn] = useState(2.5)
  const [customOut, setCustomOut] = useState(10)

  const rate = tier === 'custom' ? { input: customIn, output: customOut } : TIERS[tier]
  const cost = (tokensIn / 1e6) * (rate.input || 0) + (tokensOut / 1e6) * (rate.output || 0)
  const costIn = (tokensIn / 1e6) * (rate.input || 0)
  const costOut = (tokensOut / 1e6) * (rate.output || 0)

  return (
    <GlassPanel className="p-0 overflow-hidden">
      <PanelHeader
        icon={DollarSign}
        title="Real-Time Cost Calculator"
        subtitle="Real measured tokens — this pipeline itself runs at $0, 100% local. Figures below are an illustrative cloud-API comparison."
      />
      <div className="p-4 flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-6">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[var(--ink-faint)] font-semibold mb-1">
              Equivalent cost on {tier === 'custom' ? 'custom' : TIERS[tier].label.toLowerCase()} cloud pricing
            </div>
            <div className="font-display text-3xl font-bold tabular text-[var(--ink)]">{fmtUSD(cost)}</div>
          </div>
          <div className="flex items-center gap-4 text-[11.5px] text-[var(--ink-soft)] pb-1">
            <span className="tabular">{tokensIn.toLocaleString()} tokens in <span className="text-[var(--ink-faint)]">({fmtUSD(costIn)})</span></span>
            <span className="tabular">{tokensOut.toLocaleString()} tokens out <span className="text-[var(--ink-faint)]">({fmtUSD(costOut)})</span></span>
            <span className="tabular text-[var(--ink-faint)]">{llmCalls} real LLM calls</span>
          </div>
          <div className="ml-auto flex items-center gap-2 pb-1">
            <span
              className="text-[10px] px-2 py-0.5 rounded-full font-semibold"
              style={{ background: 'var(--teal-pastel)', color: 'var(--teal-glow)', border: '1px solid rgba(18,138,115,0.3)' }}
            >
              Actual local cost: $0.00
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {Object.entries(TIERS).map(([key, t]) => (
            <button
              key={key}
              onClick={() => { setTier(key); setEditing(false) }}
              className="px-3 py-1.5 rounded-lg text-[11.5px] font-medium transition-colors border"
              style={
                tier === key
                  ? { background: 'var(--blue-pastel)', color: 'var(--blue-glow)', borderColor: 'rgba(47,95,163,0.3)' }
                  : { background: 'transparent', color: 'var(--ink-soft)', borderColor: 'var(--line)' }
              }
            >
              {t.label} <span className="text-[var(--ink-faint)] font-normal">· {t.hint}</span>
            </button>
          ))}
          <button
            onClick={() => { setTier('custom'); setEditing(true) }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11.5px] font-medium transition-colors border"
            style={
              tier === 'custom'
                ? { background: 'var(--violet-pastel)', color: 'var(--violet-glow)', borderColor: 'rgba(107,79,160,0.3)' }
                : { background: 'transparent', color: 'var(--ink-soft)', borderColor: 'var(--line)' }
            }
          >
            <Pencil size={11} /> Custom rate
          </button>
        </div>

        {tier === 'custom' && editing && (
          <div className="flex flex-col gap-3.5 px-3.5 py-3 rounded-lg bg-black/[0.02] border border-black/[0.06]">
            <RateSlider
              label="$ per 1M input tokens" value={customIn} onChange={setCustomIn}
              min={0} max={20} step={0.05} accent="var(--teal-glow)"
            />
            <RateSlider
              label="$ per 1M output tokens" value={customOut} onChange={setCustomOut}
              min={0} max={100} step={0.25} accent="var(--violet-glow)"
            />
          </div>
        )}
      </div>
    </GlassPanel>
  )
}
