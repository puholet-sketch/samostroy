import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react'
import { formatDateRu } from '../../lib/userDisplay'

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'] as const

function pad2(n: number) {
  return String(n).padStart(2, '0')
}

function todayIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}

function parseIso(iso: string): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.slice(0, 10))
  if (!m) return null
  return { y: Number(m[1]), m: Number(m[2]), d: Number(m[3]) }
}

function toIso(y: number, m: number, d: number): string {
  return `${y}-${pad2(m)}-${pad2(d)}`
}

function monthLabel(year: number, monthIndex: number): string {
  const name = new Date(year, monthIndex, 1).toLocaleString('ru-RU', { month: 'long' })
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${year}`
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate()
}

/** Monday-first pad count for month grid. */
function mondayPad(year: number, monthIndex: number): number {
  return (new Date(year, monthIndex, 1).getDay() + 6) % 7
}

function clampIso(iso: string, min?: string, max?: string): string {
  if (min && iso < min) return min
  if (max && iso > max) return max
  return iso
}

function isDisabledDay(iso: string, min?: string, max?: string): boolean {
  if (min && iso < min) return true
  if (max && iso > max) return true
  return false
}

export type SoftDatePickerProps = {
  value: string
  onChange: (iso: string) => void
  min?: string
  max?: string
  disabled?: boolean
  required?: boolean
  id?: string
  name?: string
  className?: string
  title?: string
  'aria-label'?: string
  /** No outer chrome — for embedded period strip. */
  bare?: boolean
  placeholder?: string
  allowClear?: boolean
}

/**
 * Soft pastel date picker (Mon–Sun RU). Value is ISO `yyyy-mm-dd`; display DD.MM.YYYY.
 */
export function SoftDatePicker({
  value,
  onChange,
  min,
  max,
  disabled = false,
  required = false,
  id,
  name,
  className = '',
  title,
  'aria-label': ariaLabel,
  bare = false,
  placeholder = 'ДД.ММ.ГГГГ',
  allowClear = false,
}: SoftDatePickerProps) {
  const autoId = useId()
  const triggerId = id ?? autoId
  const panelId = `${triggerId}-panel`
  const rootRef = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  const selected = parseIso(value)
  const initialView = selected ?? parseIso(todayIso())!
  const [viewY, setViewY] = useState(initialView.y)
  const [viewM, setViewM] = useState(initialView.m - 1)

  const openPicker = useCallback(() => {
    if (disabled) return
    const base = parseIso(value) ?? parseIso(todayIso())!
    setViewY(base.y)
    setViewM(base.m - 1)
    setOpen(true)
  }, [disabled, value])

  const closePicker = useCallback(() => setOpen(false), [])

  useEffect(() => {
    if (!open) return
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) closePicker()
    }
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        closePicker()
      }
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open, closePicker])

  const pad = mondayPad(viewY, viewM)
  const count = daysInMonth(viewY, viewM)
  const today = todayIso()

  const cells = useMemo(() => {
    return Array.from({ length: count }, (_, i) => {
      const day = i + 1
      const iso = toIso(viewY, viewM + 1, day)
      return { day, iso, disabled: isDisabledDay(iso, min, max) }
    })
  }, [viewY, viewM, count, min, max])

  function shiftMonth(delta: number) {
    const d = new Date(viewY, viewM + delta, 1)
    setViewY(d.getFullYear())
    setViewM(d.getMonth())
  }

  function pick(iso: string) {
    if (isDisabledDay(iso, min, max)) return
    onChange(clampIso(iso, min, max))
    closePicker()
  }

  function onTriggerKey(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      if (open) closePicker()
      else openPicker()
    } else if (e.key === 'ArrowDown' && !open) {
      e.preventDefault()
      openPicker()
    }
  }

  const display = value ? formatDateRu(value) : ''
  const defaultFieldCls =
    'inline-flex h-8 max-h-8 min-h-8 w-full items-center rounded-md border border-gray-300 bg-white px-2 text-xs leading-none shadow-sm transition-colors hover:border-sky-300 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400 disabled:cursor-not-allowed disabled:opacity-50'
  const triggerCls = bare
    ? `inline-flex h-8 max-h-8 min-h-8 w-full min-w-0 items-center border-0 bg-transparent p-0 text-left text-xs leading-none tabular-nums outline-none ${
        display ? 'text-gray-900' : 'text-gray-400'
      } ${className}`
    : `${defaultFieldCls} text-left tabular-nums ${
        display ? 'text-gray-900' : 'text-gray-400'
      } ${className}`

  return (
    <div ref={rootRef} className={`relative ${bare ? 'min-w-0 flex-1' : 'w-full'}`}>
      {name ? <input type="hidden" name={name} value={value} required={required} /> : null}
      <button
        type="button"
        id={triggerId}
        title={title}
        aria-label={ariaLabel ?? title ?? 'Выбор даты'}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        disabled={disabled}
        className={triggerCls}
        onClick={() => (open ? closePicker() : openPicker())}
        onKeyDown={onTriggerKey}
      >
        {display || placeholder}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-modal="false"
          aria-label="Календарь"
          className="absolute left-0 top-full z-50 mt-1 w-[17.5rem] rounded-lg border border-gray-200 bg-white p-2.5 shadow-lg"
        >
          <div className="mb-2 flex items-center justify-between gap-1">
            <button
              type="button"
              aria-label="Предыдущий месяц"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
              onClick={() => shiftMonth(-1)}
            >
              ‹
            </button>
            <p className="text-xs font-semibold capitalize text-gray-800">{monthLabel(viewY, viewM)}</p>
            <button
              type="button"
              aria-label="Следующий месяц"
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
              onClick={() => shiftMonth(1)}
            >
              ›
            </button>
          </div>

          <div className="mb-1 grid grid-cols-7 gap-0.5">
            {WEEKDAYS.map((d) => (
              <div
                key={d}
                className="pb-0.5 text-center text-[10px] font-medium leading-none text-gray-400"
              >
                {d}
              </div>
            ))}
            {Array.from({ length: pad }).map((_, i) => (
              <div key={`pad-${i}`} />
            ))}
            {cells.map((c) => {
              const isSelected = c.iso === value
              const isToday = c.iso === today
              let dayCls =
                'border border-transparent bg-gray-50 text-gray-700 hover:border-sky-200 hover:bg-sky-50'
              if (c.disabled) {
                dayCls = 'border border-transparent bg-gray-50 text-gray-300 cursor-not-allowed'
              } else if (isSelected) {
                dayCls = 'border border-sky-300 bg-sky-100 text-sky-800'
              } else if (isToday) {
                dayCls = 'border border-rose-200 bg-rose-50 text-rose-800 ring-1 ring-rose-300'
              }
              return (
                <button
                  key={c.iso}
                  type="button"
                  disabled={c.disabled}
                  title={c.iso}
                  onClick={() => pick(c.iso)}
                  className={`flex h-7 w-full items-center justify-center rounded-md text-xs font-semibold tabular-nums leading-none ${dayCls}`}
                >
                  {c.day}
                </button>
              )
            })}
          </div>

          <div className="mt-2 flex items-center justify-between gap-2 border-t border-gray-100 pt-2">
            <div className="flex gap-1.5">
              <button
                type="button"
                className="rounded-md border border-sky-200 bg-sky-100 px-2 py-1 text-xs font-medium text-sky-800 hover:bg-sky-200 disabled:opacity-40"
                disabled={isDisabledDay(today, min, max)}
                onClick={() => pick(today)}
              >
                Сегодня
              </button>
              {allowClear && (
                <button
                  type="button"
                  className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
                  onClick={() => {
                    onChange('')
                    closePicker()
                  }}
                >
                  Очистить
                </button>
              )}
            </div>
            <button
              type="button"
              className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs font-medium text-gray-600 hover:bg-gray-50"
              onClick={closePicker}
            >
              Закрыть
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default SoftDatePicker
