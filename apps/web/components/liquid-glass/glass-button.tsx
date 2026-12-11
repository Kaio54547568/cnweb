'use client'

// GlassButton uses the app's CSS glass for routine controls. Opt in to WebGL for
// refraction, pointer swelling, and drag effects.
//
//   <GlassButton rendering="webgl" icon={<ArrowRight />}>Get started</GlassButton>
//   <GlassButton material="tinted" className="bg-blue-500 text-white">Save</GlassButton>
//   <GlassButton asChild><Link href="/docs">Read the docs</Link></GlassButton>       // any element
//
// Clear glass bends the page behind it. Tinted glass takes its colour from the button's
// own CSS background, so you colour it with a normal class. With `asChild` the glass goes
// on your own element (a router link, an <a>) instead of a <button>.
//
// A label or an icon that changes (Save → Saved) comes in out of a blur, letter by letter for
// plain text: that is GlassSwap of glass-layer.tsx, the same change Action Button makes.
//
// The button itself is UI SDK's: return a Promise from `onClick` and it stays pending
// (no second press, announced to screen readers) until it settles. Needs @ui-sdk/core
// and @ui-sdk/react. COPY VERBATIM. MIT.

import { Button } from '@ui-sdk/react/button'
import { Children, cloneElement, type ComponentProps, type ReactElement, type ReactNode } from 'react'

import type { GlassTempo } from './engine'
import { GlassLayer, GlassSwap, type GlassMaterial, type GlassOptics } from './glass-layer'

export type GlassButtonSize = 'sm' | 'md' | 'lg' | 'xl'

export type GlassButtonProps = {
  children?: ReactNode
  rendering?: 'css' | 'webgl'
  /** Glass look. Default `clear`. */
  material?: GlassMaterial
  size?: GlassButtonSize
  /** An icon element (e.g. a Hugeicons icon). */
  icon?: ReactNode
  iconPosition?: 'start' | 'end'
  /** Clear glass: how much tint covers the backdrop (0–1). */
  tint?: number
  /** Clear glass: backdrop frost blur in px (Apple Liquid Glass default ~7). */
  blur?: number
  /** Fine-tuning of the glass optics (rim glow, border, reflection…). */
  optics?: GlassOptics
  /** Hold and drag: the button follows the pointer a little way, stretches along the pull and swings back when let go. Default `true`. */
  pull?: boolean
  /** Render the glass on the single child element (e.g. a router `<Link>`) instead of a `<button>`. */
  asChild?: boolean
  /** `quick`: a label or an icon that changes comes in over 250 ms instead of about 400 (Emil Kowalski's timings). Default: the page's tempo (`setGlassTempo`), else `default`. */
  tempo?: GlassTempo
  className?: string
} & Omit<ComponentProps<typeof Button>, 'children' | 'className' | 'render'>

const sizes: Record<GlassButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-4 text-[13px] [&_svg]:size-3.5',
  md: 'h-10 gap-2 px-5 text-sm [&_svg]:size-4',
  lg: 'h-12 gap-2 px-6 text-[15px] [&_svg]:size-[18px]',
  xl: 'h-16 gap-2.5 px-8 text-lg [&_svg]:size-5',
}

// The look before the glass draws (first paint, and the permanent look without WebGL2).
const fallback: Record<GlassMaterial, string> = {
  // Text follows the glass's own tone once it draws, so it reads on any backdrop.
  clear:
    'border border-white/55 bg-white/38 text-neutral-900 shadow-[0_2px_10px_rgba(11,60,93,0.06)] backdrop-blur-md dark:border-white/18 dark:bg-white/10 dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900',
  tinted: '',
}

const CLEAR_APPLE_OPTICS: GlassOptics = {
  shadow: 0.3,
  shadowSoftness: 1.15,
  shadowOffset: 0.52,
  frostMix: 0.84,
  frostEdge: 1.14,
  saturation: 1.38,
  rim: 1.22,
  fresnel: 1.12,
  borderColor: '#ffffff',
  borderAlpha: 0.56,
  borderWidth: 0.85,
  outlineColor: '#0b3c5d',
  outlineAlpha: 0.09,
  outlineWidth: 0.6,
  dark: {
    tint: 0.24,
    tintColor: '#1a2236',
    borderColor: '#ffffff',
    borderAlpha: 0.34,
    outlineColor: '#ffffff',
    outlineAlpha: 0.08,
  },
}

const TINTED_APPLE_OPTICS: GlassOptics = {
  shadow: 0.34,
  shadowSoftness: 1.12,
  shadowOffset: 0.56,
  rim: 1.18,
}

export function GlassButton({
  children,
  rendering = 'webgl',
  material = 'clear',
  size = 'md',
  icon,
  iconPosition = 'end',
  tint,
  blur,
  optics,
  pull = true,
  asChild = false,
  tempo,
  className = '',
  type = 'button',
  ...rest
}: GlassButtonProps) {
  // A pill unless you bring your own corners: any `rounded-*` class replaces `rounded-full`
  // (the stylesheet's order, not the class order, would otherwise decide which one wins).
  const own = asChild ? `${(Children.only(children) as ReactElement<{ className?: string }>).props.className ?? ''} ${className}` : className
  const corners = /(^|\s)!?rounded-/.test(own) ? '' : 'rounded-full'
  const webgl = rendering === 'webgl'
  const surface = webgl ? fallback[material] : 'kotoba-glass-control kotoba-glass-button'
  const resolvedTint = material === 'clear' ? (tint ?? 0.24) : tint
  const resolvedBlur = material === 'clear' ? (blur ?? 7) : blur
  const resolvedOptics: GlassOptics =
    material === 'clear'
      ? {
          ...CLEAR_APPLE_OPTICS,
          ...optics,
          dark: { ...CLEAR_APPLE_OPTICS.dark, ...optics?.dark },
        }
      : {
          ...TINTED_APPLE_OPTICS,
          ...optics,
        }
  const classes = `inline-flex shrink-0 cursor-pointer items-center justify-center ${corners} font-semibold whitespace-nowrap select-none outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 aria-disabled:opacity-40 [&_svg]:shrink-0 ${sizes[size]} ${surface}`
  const host = { 'data-glass-host': webgl ? '' : undefined, 'data-glass-tempo': webgl ? tempo : undefined }
  // The glass layer must be the host's first child.
  const content = (label: ReactNode) => (
    <>
      {webgl && (
        <GlassLayer
          material={material}
          tint={resolvedTint}
          blur={resolvedBlur}
          pull={pull}
          optics={resolvedOptics}
        />
      )}
      {iconPosition === 'start' && (webgl ? <GlassSwap>{icon}</GlassSwap> : icon)}
      {webgl ? <GlassSwap>{label}</GlassSwap> : label}
      {iconPosition === 'end' && (webgl ? <GlassSwap>{icon}</GlassSwap> : icon)}
    </>
  )
  if (asChild) {
    const child = Children.only(children) as ReactElement<{ className?: string; children?: ReactNode }>
    return cloneElement(
      child,
      { ...rest, ...host, className: `${classes} ${child.props.className ?? ''} ${className}` } as Record<string, unknown>,
      content(child.props.children),
    )
  }
  return (
    <Button {...host} type={type} className={`${classes} ${className}`} {...rest}>
      {content(children)}
    </Button>
  )
}

export default GlassButton
