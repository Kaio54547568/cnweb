'use client'

// GlassSelect — Liquid Glass select control with fast CSS glass by default (120fps-friendly)
// and optional WebGL refraction (`rendering="webgl"`).
// UI SDK owns keyboard navigation, typeahead, focus, top-layer positioning, and ARIA.

import { Select, SelectContent, SelectItem, SelectItemIndicator, SelectLabel, SelectList, SelectTrigger, SelectValue } from '@ui-sdk/react/select'
import type { CSSProperties, ReactNode } from 'react'

import type { GlassTempo } from './engine'
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from './glass-popup'

export type GlassSelectOption = { value: string; label: ReactNode; disabled?: boolean }
export type GlassSelectSize = 'sm' | 'md' | 'lg'

export type GlassSelectProps = {
  label?: ReactNode
  'aria-label'?: string
  options: GlassSelectOption[]
  value?: string | null
  defaultValue?: string | null
  onValueChange?: (value: string | null) => void
  placeholder?: string
  disabled?: boolean
  name?: string
  size?: GlassSelectSize
  /** Highlight the trigger when a non-default filter is active. */
  active?: boolean
  rendering?: 'css' | 'webgl'
  tempo?: GlassTempo
  className?: string
  triggerClassName?: string
}

const triggerSizes: Record<GlassSelectSize, string> = {
  sm: 'h-9 px-3.5 text-sm gap-2',
  md: 'h-11 px-4 text-[15px] gap-2',
  lg: 'h-12 px-4 text-base gap-2.5',
}

function GlassSelectWebGL({
  label,
  'aria-label': ariaLabel,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  disabled,
  name,
  size = 'md',
  active = false,
  tempo,
  className = '',
  triggerClassName = '',
}: GlassSelectProps) {
  const popup = useGlassPopup({ matchWidth: true, tempo })
  const controlled = value !== undefined ? { value } : {}
  const initial = defaultValue !== undefined ? { defaultValue } : {}

  return (
    <Select
      {...controlled}
      {...initial}
      onValueChange={(next: unknown) => onValueChange?.((next as string | null) ?? null)}
      placeholder={placeholder}
      disabled={disabled}
      name={name}
    >
      <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
        {label ? <SelectLabel className="text-sm font-semibold text-fg/85 px-1">{label}</SelectLabel> : null}
        <SelectTrigger
          data-glass-host=""
          data-glass-fill={active ? '' : undefined}
          aria-label={!label ? ariaLabel : undefined}
          className={`flex w-full cursor-pointer items-center justify-between rounded-full border border-white/55 font-semibold outline-none select-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:border-white/18 ${
            active ? 'bg-tonal text-on-tonal' : 'bg-white/40 text-fg dark:bg-white/10'
          } ${triggerSizes[size]} ${triggerClassName}`}
        >
          <GlassPopupAnchor popup={popup} />
          <SelectValue className="truncate text-left" />
          <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0 opacity-70">
            <path d="m6 9 6 6 6-6" />
          </svg>
        </SelectTrigger>
      </div>
      <SelectContent
        data-glass-popup=""
        data-glass-skip=""
        sideOffset={10}
        className="z-[90] rounded-3xl p-1.5 text-[15px] text-fg outline-none"
      >
        <GlassPopupSurface popup={popup} />
        <SelectList className="max-h-72 overflow-y-auto rounded-[18px] outline-none">
          {options.map((o, i) => (
            <SelectItem
              key={o.value}
              value={o.value}
              disabled={o.disabled}
              style={{ '--glass-i': i } as CSSProperties}
              className="relative flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-2xl px-3.5 py-2 font-medium text-fg outline-none select-none data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 data-[highlighted]:bg-tonal/70 data-[highlighted]:text-on-tonal data-[selected]:font-semibold data-[selected]:text-ink"
            >
              <span className="truncate">{o.label}</span>
              <SelectItemIndicator className="shrink-0 text-focus">
                <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </Select>
  )
}

export function GlassSelect(props: GlassSelectProps) {
  if (props.rendering !== 'css') {
    return <GlassSelectWebGL {...props} />
  }

  const {
    label,
    'aria-label': ariaLabel,
    options,
    value,
    defaultValue,
    onValueChange,
    placeholder,
    disabled,
    name,
    size = 'md',
    active = false,
    className = '',
    triggerClassName = '',
  } = props

  const controlled = value !== undefined ? { value } : {}
  const initial = defaultValue !== undefined ? { defaultValue } : {}

  return (
    <Select
      {...controlled}
      {...initial}
      onValueChange={(next: unknown) => onValueChange?.((next as string | null) ?? null)}
      placeholder={placeholder}
      disabled={disabled}
      name={name}
    >
      <div className={`flex flex-col gap-1.5 min-w-0 ${className}`}>
        {label ? <SelectLabel className="text-xs font-semibold text-muted px-1">{label}</SelectLabel> : null}
        <SelectTrigger
          aria-label={!label ? ariaLabel : undefined}
          className={`kotoba-glass-control kotoba-glass-button flex w-full cursor-pointer items-center justify-between rounded-full font-semibold outline-none select-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 ${
            active
              ? 'kotoba-glass-selected !bg-tonal !text-on-tonal'
              : 'text-fg'
          } ${triggerSizes[size]} ${triggerClassName}`}
        >
          <SelectValue className="truncate text-left" />
          <svg
            aria-hidden
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="size-4 shrink-0 opacity-70 transition-transform duration-150 [[data-open]_&]:rotate-180"
          >
            <path d="m6 9 6 6 6-6" />
          </svg>
        </SelectTrigger>
      </div>
      <SelectContent
        sideOffset={8}
        className="kotoba-glass-popover z-[90] min-w-[var(--trigger-width,12rem)] max-w-[min(22rem,calc(100vw-2rem))] rounded-[22px] p-1.5 text-sm text-fg outline-none transition-[opacity,transform] duration-150 ease-out data-[starting-style]:scale-[0.96] data-[starting-style]:opacity-0 data-[ending-style]:scale-[0.97] data-[ending-style]:opacity-0"
      >
        <SelectList className="max-h-72 overflow-y-auto rounded-[16px] outline-none">
          {options.map((o) => (
            <SelectItem
              key={o.value}
              value={o.value}
              disabled={o.disabled}
              className="relative flex min-h-9 cursor-pointer items-center justify-between gap-2.5 rounded-[14px] px-3 py-2 text-sm font-medium text-fg outline-none select-none transition-colors duration-100 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-40 data-[highlighted]:bg-tonal/70 data-[highlighted]:text-on-tonal data-[selected]:bg-tonal/45 data-[selected]:font-semibold data-[selected]:text-ink"
            >
              <span className="truncate">{o.label}</span>
              <SelectItemIndicator className="shrink-0 text-focus">
                <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="size-3.5">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              </SelectItemIndicator>
            </SelectItem>
          ))}
        </SelectList>
      </SelectContent>
    </Select>
  )
}

export default GlassSelect
