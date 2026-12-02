import clsx from 'clsx'
import { Tag } from '../ui'

export function CasePicker({ cases, selected, onSelect }) {
  if (!cases.length) return null
  return (
    <ul className="flex flex-col gap-1" aria-label="Cases">
      {cases.map((c) => {
        const on = c.case_id === selected
        return (
          <li key={c.case_id}>
            <button
              onClick={() => onSelect(c.case_id)}
              aria-pressed={on}
              className={clsx(
                'w-full text-left px-3 py-2.5 rounded-[4px] transition-colors',
                on ? 'bg-sheet shadow-[0_0_0_1px_rgb(21_26_36/0.14),var(--shadow-plate)]' : 'hover:bg-ink/[0.04]',
              )}
            >
              <span className="block text-[13px] font-medium text-ink truncate">{c.patient_name}</span>
              <span className="mt-1 flex items-center gap-1.5">
                <Tag tone={c.status === 'running' ? 'vein' : c.status === 'failed' ? 'artery' : 'ink'} className="!h-[18px] !text-[10.5px]">{{ running: 'Running', completed: 'Completed', failed: 'Failed' }[c.status] || c.status}</Tag>
                {c.esi_level && <span className="num text-[10.5px] text-ink-3">ESI {c.esi_level}</span>}
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
