import { useMemo, useRef, useState, type KeyboardEvent } from 'react'

import { fuzzyScore } from '../fuzzy'
import type { ServiceTypePreset } from '../maintenance-types'

export type ServiceSelection = {
  key: string
  /** Non-empty only when the custom option was chosen. */
  custom: string
}

type Props = {
  id: string
  value: string
  customValue?: string
  options: ServiceTypePreset[]
  onChange: (selection: ServiceSelection) => void
  placeholder?: string
  ariaLabel?: string
  /** Preset keys to leave out, e.g. services already on the record. */
  exclude?: string[]
  invalid?: boolean
  /** Clear the input after choosing, for an add-another control. */
  resetAfterSelect?: boolean
  /** Keep the list open after choosing so several can be added in one go. */
  keepOpenOnSelect?: boolean
}

type RenderedOption = ServiceTypePreset & {
  customValue?: string
}

/**
 * A searchable service combobox with fuzzy subsequence matching. Presets come
 * first; free text can always be selected as a custom service. Enter selects
 * the highlighted option and never submits the surrounding form.
 */
export function ServicePicker({
  id,
  value,
  customValue = '',
  options,
  onChange,
  placeholder,
  ariaLabel,
  exclude,
  invalid = false,
  resetAfterSelect = false,
  keepOpenOnSelect = false,
}: Props) {
  const selectedLabel =
    value === 'custom'
      ? customValue
      : (options.find((option) => option.key === value)?.label ?? '')
  const [query, setQuery] = useState(selectedLabel)
  const [open, setOpen] = useState(false)
  const [highlight, setHighlight] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listId = `${id}-listbox`

  const available = useMemo(
    () => options.filter((option) => !exclude?.includes(option.key)),
    [options, exclude],
  )
  const trimmed = query.trim()

  const matches = useMemo(() => {
    if (!trimmed) {
      return available
    }
    return available
      .map((option) => ({
        option,
        score: fuzzyScore(
          trimmed,
          `${option.label} ${option.key.replace(/_/g, ' ')}`,
        ),
      }))
      .filter(
        (entry): entry is { option: ServiceTypePreset; score: number } =>
          entry.score !== null,
      )
      .sort(
        (a, b) =>
          b.score - a.score || a.option.label.localeCompare(b.option.label),
      )
      .map((entry) => entry.option)
  }, [available, trimmed])

  const customText =
    trimmed &&
    !available.some(
      (option) => option.label.toLowerCase() === trimmed.toLowerCase(),
    )
      ? trimmed
      : null

  const rendered: RenderedOption[] = useMemo(() => {
    const presetOptions = matches.map((option) => ({ ...option }))
    if (!customText) {
      return presetOptions
    }
    return [
      ...presetOptions,
      {
        key: 'custom',
        label: `Use custom “${customText}”`,
        customValue: customText,
      },
    ]
  }, [matches, customText])

  const choose = (option: RenderedOption) => {
    if (option.customValue !== undefined) {
      onChange({ key: 'custom', custom: option.customValue })
      setQuery(
        resetAfterSelect || keepOpenOnSelect ? '' : option.customValue,
      )
    } else {
      onChange({ key: option.key, custom: '' })
      setQuery(resetAfterSelect || keepOpenOnSelect ? '' : option.label)
    }
    setOpen(keepOpenOnSelect)
    setHighlight(0)
  }

  const clearQuery = () => {
    // Focus first: its handler restores the selected label, which the clear
    // then replaces with an empty query.
    inputRef.current?.focus()
    setQuery('')
    setOpen(true)
    setHighlight(0)
  }

  const finishSelecting = () => {
    setOpen(false)
    inputRef.current?.blur()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      // A picker inside a form must never submit it on Enter.
      event.preventDefault()
      if (!open) {
        setOpen(true)
        return
      }
      const option = rendered[highlight] ?? rendered[0]
      if (option) {
        choose(option)
      }
      return
    }
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setOpen(true)
      setHighlight((current) =>
        Math.min(current + 1, Math.max(rendered.length - 1, 0)),
      )
      return
    }
    if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlight((current) => Math.max(current - 1, 0))
      return
    }
    if (event.key === 'Escape') {
      setOpen(false)
      setQuery(selectedLabel)
      setHighlight(0)
    }
  }

  return (
    <div className="service-picker">
      <div className="service-picker__field">
        <input
          ref={inputRef}
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={
            open && rendered[highlight]
              ? `${id}-option-${highlight}`
              : undefined
          }
          aria-invalid={invalid || undefined}
          aria-label={ariaLabel}
          autoComplete="off"
          spellCheck={false}
          value={open ? query : selectedLabel}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true)
            setQuery(selectedLabel)
            setHighlight(0)
            inputRef.current?.select()
            // On a phone the keyboard shrinks the viewport; put the field at
            // the top so the list below it stays visible.
            if (
              typeof window !== 'undefined' &&
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(max-width: 767px)').matches
            ) {
              window.setTimeout(() => {
                const input = inputRef.current
                if (input && typeof input.scrollIntoView === 'function') {
                  input.scrollIntoView({
                    block: 'start',
                    behavior: 'smooth',
                  })
                }
              }, 250)
            }
          }}
          onChange={(event) => {
            setQuery(event.target.value)
            setOpen(true)
            setHighlight(0)
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setOpen(false)
            setQuery(selectedLabel)
          }}
        />
        {open && query ? (
          <button
            type="button"
            className="service-picker__clear"
            aria-label="Clear service search"
            onMouseDown={(event) => event.preventDefault()}
            onPointerDown={(event) => event.preventDefault()}
            onClick={clearQuery}
          >
            ×
          </button>
        ) : null}
      </div>
      {open ? (
        <div
          className="service-picker__menu"
          onMouseDown={(event) => event.preventDefault()}
          onPointerDown={(event) => event.preventDefault()}
        >
          <ul
            id={listId}
            className="service-picker__list"
            role="listbox"
            aria-label={ariaLabel}
          >
            {rendered.length === 0 ? (
              <li className="service-picker__empty">No services match.</li>
            ) : (
              rendered.map((option, index) => (
                <li
                  key={option.key}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={index === highlight}
                  className={`service-picker__option${
                    index === highlight ? ' is-active' : ''
                  }`}
                  onMouseEnter={() => setHighlight(index)}
                  onClick={() => choose(option)}
                >
                  {option.label}
                </li>
              ))
            )}
          </ul>
          {keepOpenOnSelect ? (
            <button
              type="button"
              className="service-picker__done"
              onClick={finishSelecting}
            >
              Done
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}
