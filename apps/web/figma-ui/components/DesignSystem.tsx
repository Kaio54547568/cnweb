import React, { useEffect, useRef, useState } from "react";
import { GlassButton, GlassSelect, GlassTabs, type GlassOptics } from "@/components/liquid-glass";
import { endpoints } from "../lib/api";
import { preloadWatch } from "../lib/preload-watch";
import { EditorialIllustration, JapanesePoster, ScreentoneAccent } from "./kotoba-visuals";

/** Viền kính phát sáng ổn định cho nút đang được chọn (giảm nhẹ shadow theo style Apple Liquid Glass). */
const SELECTED_GLASS_OPTICS: GlassOptics = {
  rim: 1.38,
  rimWidth: 1.2,
  fresnel: 1.25,
  shadow: 0.34,
  shadowOffset: 0.55,
  borderColor: "#ffffff",
  borderAlpha: 0.48,
};

const HEART_SPARKS = [0, 60, 120, 180, 240, 300];
import { Switch as GlassSwitch } from "@/components/liquid-glass/controls/Switch";
import { GlassPanel } from "./GlassPanel";
import {
  Play,
  Heart,
  Search,
  Volume2,
  X,
  BookOpen,
  Home,
  Library,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Trash2,
  Sparkles,
  User,
  Sun,
  Moon,
  Settings,
  Layers3,
  ClipboardCheck,
} from "lucide-react";
import {
  RubySegment,
  JLPTLevel,
  SeriesItem,
  Episode,
  TranscriptItem,
  WordEntry,
} from "../data/mockData";

/* ============================================================================
 * 1. RubyText - Hiển thị tiếng Nhật có Furigana và tra từ khi bấm
 * ========================================================================== */
export const RubyText: React.FC<{
  segments: RubySegment[];
  onSelectWord?: (dictId: string) => void;
  activeDictId?: string | null;
  size?: "sm" | "md" | "lg" | "xl";
  showFurigana?: boolean;
}> = ({ segments, onSelectWord, activeDictId, size = "md", showFurigana = true }) => {
  const sizeClasses = {
    sm: "text-sm leading-7",
    md: "text-base leading-8",
    lg: "text-lg md:text-xl leading-9",
    xl: "text-xl md:text-2xl leading-[2.75rem]",
  }[size];

  return (
    <span className={`font-jp text-fg inline-flex flex-wrap items-baseline gap-y-1 ${sizeClasses}`}>
      {segments.map((seg, idx) => {
        const isInteractive = Boolean(seg.dictId && onSelectWord);
        const isSelected = seg.dictId && activeDictId === seg.dictId;

        const content =
          seg.furigana && showFurigana ? (
            <ruby className="mx-[1px]">
              {seg.kanji}
              <rt className="text-xs text-muted font-normal select-none">{seg.furigana}</rt>
            </ruby>
          ) : (
            <span>{seg.kanji}</span>
          );

        if (isInteractive && seg.dictId) {
          return (
            <button
              key={idx}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSelectWord?.(seg.dictId!);
              }}
              title="Nhấn để tra nghĩa"
              aria-pressed={Boolean(isSelected)}
              className={`inline-flex items-baseline rounded-[8px] px-1 transition-colors cursor-pointer ${
                isSelected
                  ? "bg-brand-tint text-on-brand-tint [&_rt]:text-inherit underline decoration-brand decoration-2 underline-offset-4"
                  : "hover:bg-elevated underline decoration-muted/60 decoration-dotted underline-offset-4"
              }`}
            >
              {content}
            </button>
          );
        }

        return <React.Fragment key={idx}>{content}</React.Fragment>;
      })}
    </span>
  );
};

/* ============================================================================
 * 2. Brand - Thương hiệu Kotoba độc lập, không dùng logo Akaiwa
 * ========================================================================== */
export const Brand: React.FC<{
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
  compact?: boolean;
  onClick?: () => void;
}> = ({ size = "md", showSubtitle = false, compact = false, onClick }) => {
  const boxSize =
    size === "sm" ? "w-8 h-8" : size === "lg" ? "w-11 h-11" : "w-10 h-10";
  const titleSize = size === "sm" ? "text-lg" : size === "lg" ? "text-2xl" : "text-xl";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Trang chủ Kotoba — Học tiếng Nhật qua video"
      className="inline-flex min-h-10 items-center gap-2.5 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-[10px] cursor-pointer"
    >
      <span className={`kotoba-mark relative ${boxSize} shrink-0 drop-shadow-[0_3px_8px_rgba(217,56,30,0.32)] motion-safe:transition-transform duration-200 motion-safe:group-hover:scale-105`} aria-hidden="true">
        <img src="/kotoba-icon.png" alt="" width={40} height={40} decoding="async" className="size-full" />
        {/* Trace the existing embossed 言 without replacing the glass artwork. */}
        <svg viewBox="0 0 248 248" className="absolute inset-0 size-full pointer-events-none"
          fill="none" stroke="white" strokeWidth="9" strokeLinecap="round" strokeLinejoin="round">
          <path pathLength="1" d="M95 61H161" />
          <path pathLength="1" d="M74 80H182" />
          <path pathLength="1" d="M94 99H162" />
          <path pathLength="1" d="M94 118H162" />
          <path pathLength="1" d="M92 138V169" />
          <path pathLength="1" d="M92 138H163V169" />
          <path pathLength="1" d="M92 164H163" />
        </svg>
      </span>
      {!compact && (
        <div className={`flex flex-col ${size === "sm" ? "max-[360px]:hidden" : ""}`}>
          <div className="flex items-center gap-1.5">
            <span className={`${titleSize} font-bold tracking-tight text-fg`}>Kotoba</span>
          </div>
          {showSubtitle && (
            <span className="text-xs text-muted">Học tiếng Nhật qua ngữ cảnh video</span>
          )}
        </div>
      )}
    </button>
  );
};

/* ============================================================================
 * 3. Button - Primary / Secondary / Ghost / Destructive + States
 * ========================================================================== */
export type ButtonVariant = "primary" | "tonal" | "secondary" | "ghost" | "destructive";
export type InteractiveVisualState =
  | "default"
  | "hover"
  | "focus"
  | "pressed"
  | "selected"
  | "disabled"
  | "loading";

export const Button: React.FC<{
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  rendering?: "css" | "webgl";
  forceState?: InteractiveVisualState;
  loading?: boolean;
  disabled?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  children: React.ReactNode;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  type?: "button" | "submit";
  className?: string;
  fullWidth?: boolean;
  ariaLabel?: string;
}> = ({
  variant = "primary",
  size = "md",
  rendering = "webgl",
  forceState = "default",
  loading = false,
  disabled = false,
  iconLeft,
  iconRight,
  children,
  onClick,
  type = "button",
  className = "",
  fullWidth = false,
  ariaLabel,
}) => {
  const isDisabled = disabled || forceState === "disabled";
  const isLoading = loading || forceState === "loading";

  if (forceState === "default") {
    const isNeutral = variant === "secondary" || variant === "ghost";
    const glassVariant: Record<ButtonVariant, string> = {
      primary: "bg-brand text-on-brand",
      tonal: "bg-tonal text-on-tonal",
      secondary: "text-fg",
      ghost: "text-fg",
      destructive: "bg-danger-tint text-on-danger-tint",
    };
    const glassIcon = isLoading ? <Loader2 className="animate-spin" /> : iconLeft ?? iconRight;
    const glassIconPos: "start" | "end" = isLoading || iconLeft ? "start" : "end";
    return (
      <GlassButton
        type={type}
        rendering={rendering}
        material={isNeutral ? "clear" : "tinted"}
        size={size}
        disabled={isDisabled || isLoading}
        onClick={onClick ? (event) => onClick(event as React.MouseEvent<HTMLButtonElement>) : undefined}
        aria-label={ariaLabel}
        icon={glassIcon}
        iconPosition={glassIconPos}
        className={`${glassVariant[variant]} ${fullWidth ? "w-full" : ""} ${className}`}
      >
        {children}
        {!isLoading && iconLeft && iconRight ? <span className="ml-1 inline-flex">{iconRight}</span> : null}
      </GlassButton>
    );
  }

  const sizeStyles = {
    // Nút thấp hơn 48px được nới vùng bấm bằng ::after.
    sm: "relative h-10 px-4 text-sm gap-1.5 rounded-full after:absolute after:inset-x-0 after:-inset-y-1",
    md: "relative h-10 px-5 text-sm gap-2 rounded-full after:absolute after:inset-x-0 after:-inset-y-1",
    lg: "h-12 px-7 text-base gap-2.5 rounded-full",
  }[size];

  const variantStyles: Record<ButtonVariant, string> = {
    primary:
      forceState === "hover"
        ? "bg-brand-hover text-on-brand border border-transparent"
        : forceState === "pressed"
          ? "bg-brand-active text-on-brand scale-[0.99]"
          : "bg-brand hover:bg-brand-hover active:bg-brand-active text-on-brand border border-transparent",
    tonal: "bg-tonal text-on-tonal hover:bg-[color-mix(in_srgb,var(--md-sys-color-secondary-container)_92%,var(--md-sys-color-on-secondary-container))] border border-transparent",
    secondary:
      forceState === "hover"
        ? "bg-elevated text-fg border border-muted/50"
        : forceState === "selected"
          ? "bg-tonal text-on-tonal border border-transparent"
          : "bg-surface hover:bg-elevated text-fg border border-line",
    ghost:
      forceState === "hover"
        ? "bg-elevated text-fg"
        : forceState === "selected"
          ? "bg-tonal text-on-tonal"
          : "bg-transparent hover:bg-elevated text-muted hover:text-fg",
    destructive: "bg-danger-tint text-on-danger-tint border border-danger hover:bg-[color-mix(in_srgb,var(--md-sys-color-error-container)_92%,var(--md-sys-color-on-error-container))]",
  };

  const focusRing =
    forceState === "focus"
      ? "ring-2 ring-focus ring-offset-2 ring-offset-canvas"
      : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-canvas";

  return (
    <button
      type={type}
      disabled={isDisabled || isLoading}
      onClick={onClick}
      aria-label={ariaLabel}
      className={`kotoba-glass-control kotoba-glass-button inline-flex shrink-0 items-center justify-center whitespace-nowrap font-semibold select-none cursor-pointer ${sizeStyles} ${variantStyles[variant]} ${focusRing} ${forceState === "selected" ? "kotoba-glass-selected" : ""} ${
        isDisabled ? "opacity-40 pointer-events-none cursor-not-allowed" : ""
      } ${fullWidth ? "w-full" : ""} ${className}`}
    >
      {isLoading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : iconLeft}
      <span>{children}</span>
      {!isLoading && iconRight}
    </button>
  );
};

/* ============================================================================
 * 4. IconButton - Nút chỉ chứa icon, bắt buộc có ariaLabel và annotation
 * ========================================================================== */
export const IconButton: React.FC<{
  icon: React.ReactNode;
  ariaLabel: string;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  active?: boolean;
  variant?: "surface" | "elevated" | "ghost" | "brand";
  rendering?: "css" | "webgl";
  forceState?: InteractiveVisualState;
  showAnnotation?: boolean;
  size?: "sm" | "md";
}> = ({
  icon,
  ariaLabel,
  onClick,
  active,
  variant = "surface",
  rendering = "webgl",
  forceState = "default",
  showAnnotation = false,
  size = "md",
}) => {
  const isDisabled = forceState === "disabled";
  const isSelected = active || forceState === "selected";

  if (forceState === "default" && !showAnnotation) {
    const isTinted = isSelected || variant === "brand";
    const glassTone = isSelected
      ? "bg-brand-tint text-on-brand-tint"
      : variant === "brand"
        ? "bg-brand text-on-brand"
        : "text-fg";
    return (
      <GlassButton
        rendering={rendering}
        material={isTinted ? "tinted" : "clear"}
        optics={isSelected ? SELECTED_GLASS_OPTICS : undefined}
        size={size === "sm" ? "md" : "lg"}
        disabled={isDisabled}
        onClick={onClick ? (event) => onClick(event as React.MouseEvent<HTMLButtonElement>) : undefined}
        aria-label={ariaLabel}
        aria-pressed={active}
        title={ariaLabel}
        icon={icon}
        iconPosition="start"
        className={`${size === "sm" ? "w-10 !px-0" : "w-12 !px-0"} ${glassTone}`}
      />
    );
  }

  const dimensions = size === "sm" ? "relative w-10 h-10 after:absolute after:-inset-1" : "w-12 h-12";

  const baseColor = isSelected
    ? "bg-brand-tint text-on-brand-tint border-transparent"
    : variant === "brand"
      ? "bg-brand hover:bg-brand-hover text-on-brand border-transparent"
      : variant === "elevated"
        ? "bg-elevated hover:bg-line text-fg border-line"
        : variant === "ghost"
          ? "bg-transparent hover:bg-elevated text-muted hover:text-fg border-transparent"
          : "bg-surface hover:bg-elevated text-muted hover:text-fg border-line";

  const forcedRing =
    forceState === "focus"
      ? "ring-2 ring-focus"
      : forceState === "hover"
        ? "bg-elevated text-fg"
        : "";

  return (
    <div className="relative inline-flex flex-col items-center">
      <button
        type="button"
        disabled={isDisabled}
        onClick={onClick}
        aria-label={ariaLabel}
        aria-pressed={forceState === "selected" ? true : active}
        title={ariaLabel}
        className={`kotoba-glass-control kotoba-glass-button ${dimensions} rounded-full border inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${baseColor} ${forcedRing} ${
          isDisabled ? "opacity-40 pointer-events-none" : ""
        }`}
      >
        {icon}
      </button>
      {showAnnotation && (
        <span className="mt-1 px-1.5 py-0.5 rounded bg-canvas border border-focus/60 text-xs font-mono text-focus whitespace-nowrap">
          aria: &quot;{ariaLabel}&quot;
        </span>
      )}
    </div>
  );
};

/* ============================================================================
 * 5. SidebarItem - Mục điều hướng trên Sidebar 240px
 * ========================================================================== */
export type SidebarIconTone = "brand" | "sky" | "rose" | "emerald" | "violet" | "amber";

const SIDEBAR_TONE_STYLES: Record<SidebarIconTone, { idle: string; selected: string }> = {
  brand: {
    idle: "bg-rose-500/14 text-rose-600 dark:bg-rose-400/20 dark:text-rose-300",
    selected: "bg-brand text-on-brand",
  },
  sky: {
    idle: "bg-sky-500/14 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300",
    selected: "bg-sky-600 text-white",
  },
  rose: {
    idle: "bg-pink-500/14 text-pink-700 dark:bg-pink-400/20 dark:text-pink-300",
    selected: "bg-pink-600 text-white",
  },
  emerald: {
    idle: "bg-emerald-500/14 text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300",
    selected: "bg-emerald-600 text-white",
  },
  violet: {
    idle: "bg-violet-500/14 text-violet-700 dark:bg-violet-400/20 dark:text-violet-300",
    selected: "bg-violet-600 text-white",
  },
  amber: {
    idle: "bg-amber-500/15 text-amber-700 dark:bg-amber-400/20 dark:text-amber-300",
    selected: "bg-amber-600 text-white",
  },
};

const JLPT_PILL_STYLES: Record<string, string> = {
  N5: "bg-emerald-600/90 text-white border-emerald-200/50",
  N4: "bg-sky-600/90 text-white border-sky-200/50",
  N3: "bg-amber-600/90 text-white border-amber-200/50",
  N2: "bg-rose-600/90 text-white border-rose-200/50",
  N1: "bg-violet-600/90 text-white border-violet-200/50",
};

const GENRE_PILL_STYLES: Record<string, string> = {
  "đời thường": "bg-emerald-500/12 text-emerald-800 dark:bg-emerald-400/18 dark:text-emerald-200",
  "đời sống": "bg-emerald-500/12 text-emerald-800 dark:bg-emerald-400/18 dark:text-emerald-200",
  "hành động": "bg-rose-500/12 text-rose-800 dark:bg-rose-400/18 dark:text-rose-200",
  "du lịch": "bg-sky-500/12 text-sky-800 dark:bg-sky-400/18 dark:text-sky-200",
  "du lịch & đi lại": "bg-sky-500/12 text-sky-800 dark:bg-sky-400/18 dark:text-sky-200",
  education: "bg-violet-500/12 text-violet-800 dark:bg-violet-400/18 dark:text-violet-200",
  "giáo dục": "bg-violet-500/12 text-violet-800 dark:bg-violet-400/18 dark:text-violet-200",
  anime: "bg-amber-500/14 text-amber-800 dark:bg-amber-400/18 dark:text-amber-200",
};

export const SidebarItem: React.FC<{
  icon: React.ReactNode;
  iconTone?: SidebarIconTone;
  label: string;
  selected?: boolean;
  collapsed?: boolean;
  badgeCount?: number;
  dataTour?: string;
  forceState?: InteractiveVisualState;
  onClick?: () => void;
  onPrefetch?: () => void;
}> = ({ icon, iconTone = "brand", label, selected = false, collapsed = false, badgeCount, dataTour, forceState = "default", onClick, onPrefetch }) => {
  const isSelected = selected || forceState === "selected";
  const isHover = forceState === "hover";
  const isFocus = forceState === "focus";
  const isDisabled = forceState === "disabled";
  const prevBadgeRef = useRef(badgeCount ?? 0);
  const [badgePulse, setBadgePulse] = useState(0);

  useEffect(() => {
    const next = badgeCount ?? 0;
    if (next > prevBadgeRef.current) setBadgePulse((p) => p + 1);
    prevBadgeRef.current = next;
  }, [badgeCount]);

  if (forceState === "default") {
    if (collapsed) {
      return (
        <div
          className="relative flex justify-center"
          data-tour={dataTour}
          onMouseEnter={onPrefetch}
          onFocus={onPrefetch}
        >
          <GlassButton
            material={isSelected ? "tinted" : "clear"}
            optics={isSelected ? SELECTED_GLASS_OPTICS : undefined}
            size="lg"
            pull={false}
            disabled={isDisabled}
            onClick={onClick}
            aria-label={label}
            aria-current={isSelected ? "page" : undefined}
            title={label}
            icon={icon}
            iconPosition="start"
            className={`w-12 !px-0 ${
              isSelected ? "bg-brand-tint text-on-brand-tint" : "text-fg"
            }`}
          />
          {typeof badgeCount === "number" && badgeCount > 0 && (
            <span
              key={badgePulse}
              className={`pointer-events-none absolute -top-1 right-1 px-1.5 py-0.5 text-[10px] leading-none rounded-full bg-brand text-on-brand font-bold ${
                badgePulse > 0 ? "kotoba-punch" : ""
              }`}
            >
              {badgeCount}
            </span>
          )}
        </div>
      );
    }
    return (
      <div data-tour={dataTour} className="w-full" onMouseEnter={onPrefetch} onFocus={onPrefetch}>
        <GlassButton
          material={isSelected ? "tinted" : "clear"}
          optics={isSelected ? SELECTED_GLASS_OPTICS : undefined}
          size="lg"
          pull={false}
          disabled={isDisabled}
          onClick={onClick}
          aria-current={isSelected ? "page" : undefined}
          className={`w-full !justify-between !px-4 text-[15px] ${
            isSelected ? "bg-brand-tint text-on-brand-tint font-semibold" : "text-fg font-medium"
          }`}
        >
          <span className="flex items-center gap-3">
            <span
              className={`w-7 h-7 rounded-[9px] inline-flex items-center justify-center shrink-0 transition-colors ${
                isSelected ? SIDEBAR_TONE_STYLES[iconTone].selected : SIDEBAR_TONE_STYLES[iconTone].idle
              }`}
            >
              {icon}
            </span>
            <span>{label}</span>
          </span>
          {typeof badgeCount === "number" && badgeCount > 0 && (
            <span
              key={badgePulse}
              className={`px-2 py-0.5 text-xs rounded-[8px] font-semibold ${
                isSelected ? "bg-brand text-on-brand" : "bg-elevated text-muted border border-line"
              } ${badgePulse > 0 ? "kotoba-punch" : ""}`}
            >
              {badgeCount}
            </span>
          )}
        </GlassButton>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={onClick}
      aria-current={isSelected ? "page" : undefined}
      className={`kotoba-glass-control kotoba-glass-button w-full h-12 px-4 rounded-full flex items-center justify-between text-sm font-medium cursor-pointer ${
        isSelected
          ? "bg-brand-tint text-on-brand-tint font-semibold border border-transparent"
          : isHover
            ? "bg-elevated text-fg border border-transparent"
            : "bg-transparent hover:bg-elevated text-muted hover:text-fg border border-transparent"
      } ${
        isFocus
          ? "ring-2 ring-focus"
          : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      } ${isDisabled ? "opacity-40 pointer-events-none" : ""}`}
    >
      <span className="flex items-center gap-3">
        <span className={isSelected ? "text-brand-ink" : "text-muted"}>{icon}</span>
        <span>{label}</span>
      </span>
      {typeof badgeCount === "number" && badgeCount > 0 && (
        <span
          className={`px-2 py-0.5 text-xs rounded-[8px] font-semibold ${
            isSelected
              ? "bg-brand text-on-brand"
              : "bg-elevated text-muted border border-line"
          }`}
        >
          {badgeCount}
        </span>
      )}
    </button>
  );
};

/* ============================================================================
 * 6. TextField - Input có Label / Helper / Error + States
 * ========================================================================== */
export const TextField: React.FC<{
  label: string;
  placeholder?: string;
  value: string;
  onChange: (val: string) => void;
  type?: "text" | "email" | "password";
  helperText?: string;
  errorText?: string;
  forceState?: "default" | "hover" | "focus" | "disabled" | "error";
  id?: string;
}> = ({
  label,
  placeholder,
  value,
  onChange,
  type = "text",
  helperText,
  errorText,
  forceState = "default",
  id,
}) => {
  const hasError = Boolean(errorText) || forceState === "error";
  const isDisabled = forceState === "disabled";
  const isFocus = forceState === "focus";

  return (
    <div className="flex flex-col gap-1.5 w-full">
      <label htmlFor={id} className="text-sm font-medium text-fg">
        {label}
      </label>
      <input
        id={id}
        aria-invalid={hasError || undefined}
        type={type}
        disabled={isDisabled}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={`h-12 px-3.5 rounded-[12px] bg-surface text-base text-fg placeholder:text-muted/70 border transition-colors ${
          hasError
            ? "border-danger ring-1 ring-danger"
            : isFocus
              ? "border-focus ring-2 ring-focus"
              : forceState === "hover"
                ? "border-muted"
                : "border-line hover:border-muted/70 focus:outline-none focus:border-focus focus:ring-2 focus:ring-focus"
        } ${isDisabled ? "opacity-45 cursor-not-allowed" : ""}`}
      />
      {hasError && errorText ? (
        <div className="flex items-center gap-1.5 text-xs text-danger">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{errorText}</span>
        </div>
      ) : helperText ? (
        <span className="text-xs text-muted">{helperText}</span>
      ) : null}
    </div>
  );
};

/* ============================================================================
 * 7. SearchField - Thanh tìm kiếm (lấy cảm hứng từ bố cục Akaiwa)
 * ========================================================================== */
export const SearchField: React.FC<{
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  onClear?: () => void;
  forceState?: "default" | "focus" | "disabled";
  className?: string;
  autoFocus?: boolean;
}> = ({
  value,
  onChange,
  placeholder = "Tìm series hoặc chủ đề…",
  onClear,
  forceState = "default",
  className = "",
  autoFocus = false,
}) => {
  const isFocus = forceState === "focus";
  const isDisabled = forceState === "disabled";
  const inputRef = React.useRef<HTMLInputElement>(null);

  return (
    <div
      className={`kotoba-glass-control relative flex items-center h-12 w-full rounded-full border border-[var(--glass-border)] ${
        isFocus
          ? "border-focus ring-2 ring-focus"
          : "focus-within:border-focus focus-within:ring-2 focus-within:ring-focus"
      } ${isDisabled ? "opacity-45 pointer-events-none" : ""} ${className}`}
    >
      <Search className="w-4 h-4 text-muted ml-4 shrink-0" aria-hidden="true" />
      <input
        ref={inputRef}
        type="text"
        value={value}
        disabled={isDisabled}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label="Tìm series hoặc chủ đề"
        className="w-full min-w-0 h-full bg-transparent px-3 text-base text-fg placeholder:text-muted focus:outline-none"
      />
      {value && !isDisabled && (
        <GlassButton
          material="clear"
          size="sm"
          onClick={() => {
            onChange("");
            onClear?.();
            inputRef.current?.focus();
          }}
          aria-label="Xóa từ khóa tìm kiếm"
          className="mr-2 w-8 !px-0 text-muted hover:text-fg"
          icon={<X />}
        />
      )}
    </div>
  );
};

/* ============================================================================
 * 8. Select - Dropdown chọn trình độ JLPT hoặc sắp xếp
 * ========================================================================== */
export const Select: React.FC<{
  label?: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (val: string) => void;
  ariaLabel: string;
}> = ({ label, value, options, onChange, ariaLabel }) => {
  const sentinel = "__EMPTY__";
  const mappedOptions = options.map((opt) => ({
    value: opt.value === "" ? sentinel : opt.value,
    label: opt.label,
  }));
  return (
    <GlassSelect
      label={label}
      aria-label={ariaLabel}
      size="lg"
      value={value === "" ? sentinel : value}
      active={Boolean(value)}
      onValueChange={(next) => onChange(!next || next === sentinel ? "" : next)}
      options={mappedOptions}
      className="min-w-[10rem]"
    />
  );
};

/* ============================================================================
 * 9. FilterChip - Thẻ lọc trình độ N5-N2 hoặc chủ đề
 * ========================================================================== */
export const FilterChip: React.FC<{
  label: string;
  selected?: boolean;
  onClick?: () => void;
  rendering?: "css" | "webgl";
  forceState?: InteractiveVisualState;
}> = ({ label, selected = false, onClick, rendering = "webgl", forceState = "default" }) => {
  const isSelected = selected || forceState === "selected";
  const isFocus = forceState === "focus";
  const isHover = forceState === "hover";

  if (forceState === "default") {
    return (
      <GlassButton
        rendering={rendering}
        material={isSelected ? "tinted" : "clear"}
        optics={isSelected ? SELECTED_GLASS_OPTICS : undefined}
        size="md"
        onClick={onClick}
        aria-pressed={isSelected}
        className={isSelected ? "kotoba-glass-selected bg-tonal text-on-tonal" : "text-fg"}
      >
        {label}
      </GlassButton>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isSelected}
      className={`kotoba-glass-control kotoba-glass-button relative after:absolute after:inset-x-0 after:-inset-y-1 h-10 px-4 rounded-[8px] text-sm font-medium cursor-pointer inline-flex items-center gap-1.5 border ${
        isSelected
          ? "bg-tonal text-on-tonal border-transparent"
          : isHover
            ? "bg-elevated text-fg border-line"
            : "bg-surface hover:bg-elevated text-muted hover:text-fg border-line"
      } ${
        isFocus
          ? "ring-2 ring-focus"
          : "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      }`}
    >
      <span>{label}</span>
    </button>
  );
};

/* ============================================================================
 * 10. Badge - Nhãn cấp độ JLPT (N5, N4, N3, N2), phụ đề NHẬT-VIỆT, số tập
 * ========================================================================== */
export const Badge: React.FC<{
  children: React.ReactNode;
  tone?: "brand" | "level" | "neutral" | "sub";
}> = ({ children, tone = "neutral" }) => {
  const styles = {
    brand: "bg-brand text-on-brand border-transparent",
    level: "kotoba-glass-control text-ink",
    sub: "kotoba-glass-control text-fg",
    neutral: "kotoba-glass-control text-muted",
  }[tone];

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border border-[var(--glass-border)] ${styles}`}
    >
      {children}
    </span>
  );
};

/* ============================================================================
 * 11. ProgressBar - Thanh tiến độ học tập
 * ========================================================================== */
export const ProgressBar: React.FC<{
  percent: number;
  label?: string;
  showValue?: boolean;
  size?: "sm" | "md";
}> = ({ percent, label, showValue = false, size = "sm" }) => {
  const clamped = Math.max(0, Math.min(100, percent));
  const heightClass = size === "sm" ? "h-1.5" : "h-2.5";

  return (
    <div className="w-full flex flex-col gap-1">
      {(label || showValue) && (
        <div className="flex items-center justify-between text-xs text-muted">
          {label && <span>{label}</span>}
          {showValue && <span className="font-medium text-fg">{clamped}%</span>}
        </div>
      )}
      <div
        className={`w-full ${heightClass} rounded-full bg-[var(--glass-button)] border border-[var(--glass-border)] overflow-hidden`}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full w-full origin-left rounded-full bg-brand transition-transform duration-300"
          style={{ transform: `scaleX(${clamped / 100})` }}
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * 12. Tab - Chuyển đổi tab (Từ vựng / Mẫu câu / Các tập)
 * ========================================================================== */
export const Tab: React.FC<{
  tabs: { id: string; label: string; count?: number }[];
  activeId: string;
  onChange: (id: string) => void;
}> = ({ tabs, activeId, onChange }) => {
  return (
    <GlassTabs
      aria-label="Chuyển mục"
      size="lg"
      value={activeId}
      onValueChange={onChange}
      highlightClassName="bg-tonal text-on-tonal"
      className="max-w-full"
      options={tabs.map((t) => ({
        value: t.id,
        label: (
          <span className="inline-flex items-center gap-2">
            <span>{t.label}</span>
            {typeof t.count === "number" && (
              <span className="px-2 rounded-full text-xs bg-white/70 dark:bg-white/15 text-fg">{t.count}</span>
            )}
          </span>
        ),
      }))}
    />
  );
};

/* ============================================================================
 * 13. Header - Desktop 72px (Tìm kiếm + Đăng nhập hoặc Avatar), Mobile gọn
 * ========================================================================== */
export const getInitials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "HV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
};

export const ThemeToggle: React.FC<{
  theme: "dark" | "light";
  onToggle: () => void;
  size?: "sm" | "md";
}> = ({ theme, onToggle, size = "md" }) => (
  <IconButton
    size={size}
    ariaLabel={theme === "dark" ? "Chuyển sang chế độ sáng" : "Chuyển sang chế độ tối"}
    icon={theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
    onClick={onToggle}
  />
);

export const Toggle: React.FC<{
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <div className="inline-flex items-center min-h-12">
    <GlassSwitch checked={checked} onChange={onChange} label={label} size="sm" color="#D9381E" />
  </div>
);

export const Header: React.FC<{
  isMobile?: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onOpenMobileSearch?: () => void;
  isLoggedIn: boolean;
  userName?: string;
  onOpenAuth: () => void;
  onNavigateHome?: () => void;
  showAnnotation?: boolean;
  theme?: "dark" | "light";
  onToggleTheme?: () => void;
  onOpenSettings?: () => void;
}> = ({
  isMobile = false,
  searchQuery,
  onSearchChange,
  onOpenMobileSearch,
  isLoggedIn,
  userName = "Minh Anh",
  onOpenAuth,
  onNavigateHome,
  showAnnotation = false,
  theme,
  onToggleTheme,
  onOpenSettings,
}) => {
  const initials = getInitials(userName);

  if (isMobile) {
    return (
      <header className="kotoba-glass kotoba-glass-chrome h-14 overflow-clip px-4 max-[360px]:px-2 border-x-0 border-t-0 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-30">
        <Brand size="sm" onClick={onNavigateHome} />
        <div className="flex items-center gap-2">
          <IconButton
            size="sm"
            icon={<Search className="w-4 h-4" />}
            ariaLabel="Tìm kiếm"
            onClick={onOpenMobileSearch}
            showAnnotation={showAnnotation}
          />
          {onOpenSettings ? (
            <IconButton
              size="sm"
              ariaLabel="Cài đặt trang web"
              icon={<Settings className="w-4 h-4" />}
              onClick={onOpenSettings}
            />
          ) : (
            theme && onToggleTheme && <ThemeToggle size="sm" theme={theme} onToggle={onToggleTheme} />
          )}
          <div data-tour="login" className="inline-flex">
            {isLoggedIn ? (
              <GlassButton
                material="tinted"
                size="md"
                onClick={onOpenAuth}
                aria-label={`Tài khoản ${userName}`}
                className="w-10 !px-0 bg-brand-tint text-on-brand-tint text-xs font-bold"
              >
                {initials}
              </GlassButton>
            ) : (
              <Button size="md" variant="tonal" onClick={onOpenAuth}>
                Đăng nhập
              </Button>
            )}
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="kotoba-glass kotoba-glass-chrome h-[72px] overflow-x-clip px-6 border-x-0 border-t-0 flex items-center justify-between gap-6 shrink-0 sticky top-0 z-30">
      <div className="w-full max-w-[460px]">
        <SearchField value={searchQuery} onChange={onSearchChange} />
      </div>
      <div className="flex items-center gap-3">
        {onOpenSettings ? (
          <IconButton
            ariaLabel="Cài đặt trang web"
            icon={<Settings className="w-4 h-4" />}
            onClick={onOpenSettings}
          />
        ) : (
          theme && onToggleTheme && <ThemeToggle theme={theme} onToggle={onToggleTheme} />
        )}
        <div data-tour="login" className="inline-flex">
          {isLoggedIn ? (
            <GlassButton
              material="clear"
              size="lg"
              onClick={onOpenAuth}
              aria-label={`Tài khoản ${userName}`}
              className="!pl-2 !pr-4 text-fg font-medium"
            >
              <span className="inline-flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-full bg-brand-tint text-xs font-bold flex items-center justify-center text-on-brand-tint">
                  {initials}
                </span>
                <span>{userName}</span>
              </span>
            </GlassButton>
          ) : (
            <Button
              variant="tonal"
              size="lg"
              onClick={onOpenAuth}
              iconLeft={<User className="w-4 h-4" />}
            >
              Đăng nhập
            </Button>
          )}
        </div>
      </div>
    </header>
  );
};

/* ============================================================================
 * 14. MobileNavigation - Bottom Navigation: Trang chủ, Kho nội dung, Ôn tập, Luyện thi, Sổ tay
 * ========================================================================== */
export type MobileTab = "home" | "library" | "review" | "exams" | "notebook";

export const MobileNavigation: React.FC<{
  activeTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
  savedCount?: number;
  /** Ẩn các mục học tập (Ôn tập, Luyện thi), ví dụ trong trang trình diễn 3 mục. */
  compact?: boolean;
}> = ({ activeTab, onSelectTab, savedCount = 0, compact = false }) => {
  const all: { id: MobileTab; label: string; icon: React.ReactNode }[] = [
    { id: "home", label: "Trang chủ", icon: <Home className="w-4 h-4" /> },
    { id: "library", label: compact ? "Kho nội dung" : "Kho", icon: <Library className="w-4 h-4" /> },
    { id: "review", label: "Ôn tập", icon: <Layers3 className="w-4 h-4" /> },
    { id: "exams", label: "Luyện thi", icon: <ClipboardCheck className="w-4 h-4" /> },
    { id: "notebook", label: "Sổ tay", icon: <BookOpen className="w-4 h-4" /> },
  ];
  const items = compact ? all.filter((item) => item.id !== "review" && item.id !== "exams") : all;

  return (
    <nav
      aria-label="Điều hướng chính trên di động"
      className="kotoba-mobile-nav overflow-clip kotoba-glass kotoba-glass-chrome px-2 border-x-0 border-b-0 flex items-center justify-center shrink-0 sticky bottom-0 z-30"
    >
      <GlassTabs
        aria-label="Điều hướng chính trên di động"
        size="lg"
        value={activeTab}
        onValueChange={onSelectTab}
        highlightClassName="bg-tonal text-on-tonal"
        className="w-full min-w-0 max-w-md [&>button]:min-w-0 [&>button]:flex-1 [&>button]:px-0 [&>button]:h-11"
        options={items.map((item) => ({
          value: item.id,
          "aria-label": item.label,
          label: (
            <span className="relative inline-flex flex-col items-center gap-0.5 leading-none py-0.5">
              {item.icon}
              <span className="text-[11px] max-[360px]:text-[10px]">{item.label}</span>
              {item.id === "notebook" && savedCount > 0 && (
                <span className="absolute -top-1 -right-2 px-1 rounded-full bg-brand text-[10px] font-bold text-on-brand">
                  {savedCount}
                </span>
              )}
            </span>
          ),
        }))}
      />
    </nav>
  );
};

/* ----------------------------------------------------------------------------
 * Thumb - ảnh bìa; tự động dùng JapanesePoster khi thiếu ảnh, URL YouTube không hợp lệ
 * (ví dụ commons:...) hoặc YouTube trả ảnh placeholder xám 120x90 khi 404
 * -------------------------------------------------------------------------- */
const YT_THUMB_VALID_RE = /^https?:\/\/i\.ytimg\.com\/vi\/([\w-]{11})\//;
function isBrokenThumbUrl(url?: string): boolean {
  if (!url) return true;
  if (url.includes("i.ytimg.com/vi/") && !YT_THUMB_VALID_RE.test(url)) return true;
  return false;
}

/** Chọn độ phân giải thumbnail YouTube phù hợp kích thước hiển thị (mqdefault 320×180 nhẹ hơn ~3× so với hqdefault 480×360 và đúng tỷ lệ 16:9). */
function optimizeThumbUrl(url: string | undefined, size: "sm" | "md" | "lg"): string | undefined {
  if (!url || size === "lg") return url;
  const match = YT_THUMB_VALID_RE.exec(url);
  if (!match) return url;
  return `https://i.ytimg.com/vi/${match[1]}/mqdefault.jpg`;
}

export const Thumb: React.FC<{
  src?: string;
  size?: "sm" | "md" | "lg";
  title?: string;
  subtitle?: string;
  genre?: string | null;
  level?: string | null;
  seed?: string;
  className?: string;
}> = ({ src, size = "md", title, subtitle, genre, level, seed, className = "" }) => {
  const resolvedSrc = optimizeThumbUrl(src, size);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const broken = isBrokenThumbUrl(resolvedSrc) || failedSrc === resolvedSrc;
  const dims = size === "sm" ? { width: 160, height: 90 } : size === "lg" ? { width: 480, height: 270 } : { width: 320, height: 180 };

  if (!broken && resolvedSrc) {
    return (
      <img
        src={resolvedSrc}
        alt=""
        width={dims.width}
        height={dims.height}
        decoding="async"
        className={`w-full h-full object-cover ${className}`}
        loading="lazy"
        onError={() => setFailedSrc(resolvedSrc)}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (resolvedSrc.includes("i.ytimg.com") && img.naturalWidth <= 120 && img.naturalHeight <= 90) {
            setFailedSrc(resolvedSrc);
          }
        }}
      />
    );
  }

  if (title) {
    return (
      <JapanesePoster
        title={title}
        subtitle={subtitle}
        genre={genre}
        level={level}
        seed={seed}
        className={`w-full h-full ${className}`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      className={`w-full h-full flex items-center justify-center bg-gradient-to-br from-elevated to-canvas text-muted ${className}`}
    >
      <Play className="w-6 h-6 opacity-40" />
    </span>
  );
};

// Ignore quick flyovers. Clicking still loads the destination immediately.
function useHoverPrefetch(key: string | undefined, prefetch: () => void) {
  const timer = useRef<number | undefined>(undefined);
  function cancel() {
    window.clearTimeout(timer.current);
    timer.current = undefined;
  }
  useEffect(() => cancel, [key]);
  return {
    onMouseEnter() {
      const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (!key || connection?.saveData) return;
      cancel();
      timer.current = window.setTimeout(prefetch, 200);
    },
    onMouseLeave: cancel,
  };
}

/* ============================================================================
 * 15. ContentCard - Thẻ Series tỷ lệ 16:9 chuẩn (cảm hứng lưới Akaiwa)
 * ========================================================================== */
export const ContentCard: React.FC<{
  series: SeriesItem;
  saved?: boolean;
  /** Bỏ qua để ẩn nút tim (đã bỏ tính năng lưu series khỏi MVP). */
  onToggleSave?: (seriesId: string) => void;
  onWatch: (series: SeriesItem) => void;
  showAnnotation?: boolean;
}> = React.memo(({ series, saved = false, onToggleSave, onWatch, showAnnotation = false }) => {
  const hover = useHoverPrefetch(series.slug, () => {
    if (series.slug) endpoints.prefetchSeriesDetail(series.slug);
  });
  const started = series.progressPercent > 0;
  return (
    <GlassPanel
      variant="surface"
      radius={20}
      {...hover}
      className="group overflow-hidden flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:border-[var(--glass-selected-border)]"
    >
      <button
        type="button"
        onClick={() => onWatch(series)}
        aria-label={`Xem danh sách tập của series ${series.title}`}
        className="relative block aspect-video w-full bg-canvas/70 overflow-hidden text-left cursor-pointer"
      >
        <Thumb
          src={series.thumbnail}
          title={series.title}
          subtitle={series.channelName || undefined}
          genre={series.category}
          level={series.level}
          seed={series.slug || series.id}
          className="transition-transform duration-300 ease-out group-hover:scale-[1.04]"
        />
        {series.level && (
          <span
            className={`absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full backdrop-blur-sm border text-xs font-bold shadow-xs ${
              JLPT_PILL_STYLES[series.level] ?? "bg-slate-950/65 border-white/25 text-white"
            }`}
          >
            {series.level}
          </span>
        )}
        {series.episodeCount !== undefined && (
          <span className="absolute bottom-2.5 right-2.5 px-2.5 py-0.5 rounded-full bg-slate-950/65 backdrop-blur-sm border border-white/25 text-white text-xs font-semibold">
            {series.episodeCount} tập
          </span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-slate-950/20 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-200">
          <span className="kotoba-glass-control w-12 h-12 rounded-full bg-slate-950/55 border border-white/40 text-white flex items-center justify-center scale-90 group-hover:scale-100 transition-transform duration-200 ease-out">
            {series.episodeCount === 0 ? <span aria-hidden="true" className="font-bold">i</span> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </span>
        </span>
        {started && (
          <span className="absolute bottom-0 inset-x-0 h-1 bg-black/50">
            <span className="block h-full bg-brand" style={{ width: `${series.progressPercent}%` }} />
          </span>
        )}
      </button>

      <div className="p-4 flex-1 flex flex-col gap-3">
        <button
          type="button"
          onClick={() => onWatch(series)}
          className="flex flex-col gap-1.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-[8px]"
        >
          {(series.category || series.channelName) && (
            <div className="flex items-center gap-1.5 flex-wrap">
              {series.category && (
                <span
                  className={`px-2 py-0.5 rounded-full text-xs font-bold ${
                    GENRE_PILL_STYLES[series.category.trim().toLowerCase()] ??
                    "bg-sky-500/12 text-sky-800 dark:bg-sky-400/18 dark:text-sky-200"
                  }`}
                >
                  {series.category}
                </span>
              )}
              {series.channelName && (
                <span className="text-[13px] font-medium text-muted truncate">{series.channelName}</span>
              )}
            </div>
          )}
          <h3 className="text-lg font-bold text-ink group-hover:text-focus transition-colors line-clamp-1">
            {series.title}
          </h3>
          {series.jpTitle.length > 0 && <RubyText segments={series.jpTitle} size="sm" />}
          {series.description && <p className="text-[15px] text-muted leading-relaxed line-clamp-2">{series.description}</p>}
        </button>

        <div className="mt-auto flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-muted">{started ? `Đã học ${series.progressPercent}%` : ""}</span>
          {onToggleSave && (
            <IconButton
              size="sm"
              active={saved}
              ariaLabel={
                saved ? `Bỏ lưu series ${series.title}` : `Lưu series ${series.title} vào Sổ tay`
              }
              icon={
              <span className="relative inline-flex items-center justify-center">
                <Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink kotoba-heart-pop" : ""}`} />
                {saved && (
                  <span className="kotoba-heart-sparks" aria-hidden="true">
                    {HEART_SPARKS.map((deg) => (
                      <i key={deg} style={{ "--spark-a": `${deg}deg` } as React.CSSProperties} />
                    ))}
                  </span>
                )}
              </span>
            }
              onClick={() => onToggleSave(series.id)}
              showAnnotation={showAnnotation}
            />
          )}
        </div>
      </div>
    </GlassPanel>
  );
});
ContentCard.displayName = "ContentCard";

/* ============================================================================
 * 16. EpisodeRow - Hàng tập phim có thời lượng, tiến độ và nút xem tiếp
 * ========================================================================== */
export const EpisodeRow: React.FC<{
  episode: Episode;
  active?: boolean;
  saved?: boolean;
  onWatch: (ep: Episode) => void;
  onToggleSave?: (epId: string) => void;
  showAnnotation?: boolean;
}> = React.memo(({
  episode,
  active = false,
  saved = false,
  onWatch,
  onToggleSave,
  showAnnotation = false,
}) => {
  const hover = useHoverPrefetch(episode.id, () => {
    endpoints.prefetchEpisode(episode.id);
    preloadWatch();
  });
  const done = episode.progressPercent >= 100;
  const inProgress = episode.lastWatchedSecond > 0 && !done;
  const resumeLabel = `${String(Math.floor(episode.lastWatchedSecond / 60)).padStart(2, "0")}:${String(
    Math.floor(episode.lastWatchedSecond % 60),
  ).padStart(2, "0")}`;
  return (
    <GlassPanel
      variant={active ? "elevated" : "surface"}
      radius={18}
      {...hover}
      className={`p-3.5 transition-colors flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        active ? "ring-1 ring-brand" : "hover:border-[var(--glass-selected-border)]"
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <button
          type="button"
          onClick={() => onWatch(episode)}
          aria-label={`Xem tập: ${episode.title}`}
          className="relative w-32 aspect-video rounded-[10px] overflow-hidden bg-canvas shrink-0 cursor-pointer border border-[var(--glass-border)]"
        >
          <Thumb
            src={episode.thumbnail}
            size="sm"
            title={episode.title}
            subtitle={episode.seriesTitle || undefined}
            level={episode.level}
            seed={episode.id}
            className="transition-transform duration-300 ease-out hover:scale-[1.04]"
          />
          {episode.duration && (
            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full bg-slate-950/75 text-xs font-mono text-white">
              {episode.duration}
            </span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-muted">
            {[
              episode.number > 0 ? `Tập ${episode.number}` : episode.seriesTitle ? undefined : "Tập lẻ",
              episode.level,
              episode.seriesTitle,
            ]
              .filter(Boolean)
              .join(" · ")}
            {inProgress && ` · Xem dở ${resumeLabel}`}
            {done && " · Đã xem xong"}
          </p>
          <h4 className="text-base font-bold text-fg mt-0.5 truncate">{episode.title}</h4>
          {episode.jpTitle.length > 0 && (
            <div className="truncate">
              <RubyText segments={episode.jpTitle} size="sm" />
            </div>
          )}
          {inProgress && episode.progressPercent > 0 && (
            <div className="mt-1.5 max-w-[200px]">
              <ProgressBar percent={episode.progressPercent} />
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
        <Button
          size="sm"
          rendering="css"
          variant={active || inProgress ? "tonal" : "secondary"}
          iconLeft={<Play className="w-3.5 h-3.5 fill-current" />}
          onClick={() => onWatch(episode)}
        >
          {inProgress ? "Xem tiếp" : done ? "Xem lại" : "Xem tập"}
        </Button>
        {onToggleSave && (
          <IconButton
            size="sm"
            rendering="css"
            active={saved}
            ariaLabel={saved ? `Đã lưu tập ${episode.title}` : `Lưu tập ${episode.title}`}
            icon={
              <span className="relative inline-flex items-center justify-center">
                <Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink kotoba-heart-pop" : ""}`} />
                {saved && (
                  <span className="kotoba-heart-sparks" aria-hidden="true">
                    {HEART_SPARKS.map((deg) => (
                      <i key={deg} style={{ "--spark-a": `${deg}deg` } as React.CSSProperties} />
                    ))}
                  </span>
                )}
              </span>
            }
            onClick={() => onToggleSave(episode.id)}
            showAnnotation={showAnnotation}
          />
        )}
      </div>
    </GlassPanel>
  );
});
EpisodeRow.displayName = "EpisodeRow";

/* ============================================================================
 * 17. TranscriptRow - Dòng phụ đề song ngữ Nhật (Furigana) – Việt + nút Tim lưu
 * ========================================================================== */
export const TranscriptRow: React.FC<{
  item: TranscriptItem;
  active?: boolean;
  saved?: boolean;
  activeDictId?: string | null;
  onSeek: (seconds: number) => void;
  onToggleSaveSentence: (item: TranscriptItem) => void;
  onSelectWord: (dictId: string) => void;
  showAnnotation?: boolean;
  showFurigana?: boolean;
  showTranslation?: boolean;
}> = ({
  item,
  active = false,
  saved = false,
  activeDictId,
  onSeek,
  onToggleSaveSentence,
  onSelectWord,
  showAnnotation = false,
  showFurigana = true,
  showTranslation = true,
}) => {
  return (
    <div
      id={`sub-${item.id}`}
      role="button"
      tabIndex={0}
      aria-current={active ? "true" : undefined}
      aria-label={`Tua tới ${item.startTime}`}
      onClick={() => onSeek(item.seconds)}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onSeek(item.seconds);
        }
      }}
      className={`kotoba-glass p-3.5 rounded-[16px] cursor-pointer ${
        active ? "kotoba-glass-elevated border-brand ring-1 ring-brand" : "hover:bg-[var(--glass-elevated)]"
      }`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-muted">
          <span
            className={`px-2 py-0.5 rounded-[8px] font-mono font-medium ${
              active ? "bg-brand text-on-brand" : "bg-canvas text-muted"
            }`}
          >
            {item.startTime}
          </span>
          <span>{item.speaker}</span>
        </div>

        <div onClick={(e) => e.stopPropagation()}>
          <IconButton
            size="sm"
            variant="ghost"
            active={saved}
            ariaLabel={saved ? "Bỏ lưu câu khỏi Sổ tay" : "Lưu câu này vào Sổ tay"}
            icon={
              <span className="relative inline-flex items-center justify-center">
                <Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink kotoba-heart-pop" : ""}`} />
                {saved && (
                  <span className="kotoba-heart-sparks" aria-hidden="true">
                    {HEART_SPARKS.map((deg) => (
                      <i key={deg} style={{ "--spark-a": `${deg}deg` } as React.CSSProperties} />
                    ))}
                  </span>
                )}
              </span>
            }
            onClick={() => onToggleSaveSentence(item)}
            showAnnotation={showAnnotation}
          />
        </div>
      </div>

      <div className="mt-2">
        <RubyText
          segments={item.segments}
          onSelectWord={onSelectWord}
          activeDictId={activeDictId}
          size="md"
          showFurigana={showFurigana}
        />
      </div>

      {showTranslation && <p className="mt-1 text-sm text-muted leading-relaxed">{item.vi}</p>}

      {item.grammarNote && (
        <p className="mt-2 pt-2 border-t border-line/60 text-xs text-muted">
          <span className="font-semibold text-fg">Ngữ pháp · </span>
          {item.grammarNote}
        </p>
      )}
    </div>
  );
};

/* ============================================================================
 * 18. DictionaryPopover - Hộp tra từ nhanh Nhật – Việt có nút Tim lưu từ
 * ========================================================================== */
export const DictionaryPopover: React.FC<{
  entry: WordEntry;
  saved: boolean;
  onToggleSaveWord: (entry: WordEntry) => void;
  onClose: () => void;
  showAnnotation?: boolean;
}> = ({ entry, saved, onToggleSaveWord, onClose, showAnnotation = false }) => {
  return (
    <div
      role="dialog"
      aria-label={`Tra từ điển: ${entry.word}`}
      className="kotoba-glass-popover p-4 rounded-[20px] flex flex-col gap-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <span className="text-sm font-jp text-muted">{entry.furigana}</span>
          <h4 className="text-2xl font-bold font-jp text-fg leading-tight">{entry.word}</h4>
        </div>
        <div className="flex items-center gap-1.5">
          <IconButton
            size="sm"
            active={saved}
            ariaLabel={saved ? `Bỏ lưu từ ${entry.word}` : `Lưu từ ${entry.word} vào Sổ tay`}
            icon={
              <span className="relative inline-flex items-center justify-center">
                <Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink kotoba-heart-pop" : ""}`} />
                {saved && (
                  <span className="kotoba-heart-sparks" aria-hidden="true">
                    {HEART_SPARKS.map((deg) => (
                      <i key={deg} style={{ "--spark-a": `${deg}deg` } as React.CSSProperties} />
                    ))}
                  </span>
                )}
              </span>
            }
            onClick={() => onToggleSaveWord(entry)}
            showAnnotation={showAnnotation}
          />
          <IconButton
            size="sm"
            ariaLabel="Đóng hộp tra từ"
            icon={<X className="w-4 h-4" />}
            onClick={onClose}
            showAnnotation={showAnnotation}
          />
        </div>
      </div>

      <div>
        <p className="text-base font-semibold text-fg">{entry.meaningVi}</p>
        {(entry.pos || entry.level) && (
          <p className="text-xs text-muted mt-0.5">{[entry.pos, entry.level].filter(Boolean).join(" · ")}</p>
        )}
      </div>

      {entry.exampleJp.length > 0 && (
        <div className="p-3 rounded-[8px] border border-line flex flex-col gap-1">
          <RubyText segments={entry.exampleJp} size="sm" />
          {entry.exampleVi && <span className="text-sm text-muted">{entry.exampleVi}</span>}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 19. SavedWordCard - Thẻ từ vựng đã lưu trong Sổ tay
 * ========================================================================== */
export const SavedWordCard: React.FC<{
  entry: WordEntry;
  onRemove: (id: string) => void;
  onJumpToEpisode?: () => void;
  showAnnotation?: boolean;
}> = ({ entry, onRemove, onJumpToEpisode, showAnnotation = false }) => {
  return (
    <GlassPanel variant="surface" radius={18} className="p-4 flex-col justify-between gap-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          {(entry.level || entry.pos) && (
            <div className="flex items-center gap-2">
              {entry.level && <Badge tone="level">{entry.level}</Badge>}
              {entry.pos && <span className="text-xs text-muted">{entry.pos}</span>}
            </div>
          )}
          <div className="mt-2 font-jp">
            <ruby className="text-xl font-bold text-fg">
              {entry.word}
              <rt className="text-xs text-muted font-normal">{entry.furigana}</rt>
            </ruby>
          </div>
          <p className="text-sm font-medium text-fg mt-1">{entry.meaningVi}</p>
        </div>
        <IconButton
          size="sm"
          ariaLabel={`Xóa từ ${entry.word} khỏi Sổ tay`}
          icon={<Trash2 className="w-4 h-4 text-muted hover:text-danger" />}
          onClick={() => onRemove(entry.id)}
          showAnnotation={showAnnotation}
        />
      </div>

      {entry.exampleJp.length > 0 && (
        <div className="p-3 rounded-[8px] bg-canvas border border-line/60 flex flex-col gap-1">
          <RubyText segments={entry.exampleJp} size="sm" />
          {entry.exampleVi && <span className="text-xs text-muted">{entry.exampleVi}</span>}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-muted">
        <span>
          {entry.episodeTitle && (
            <>
              Nguồn: <strong className="text-fg">{entry.episodeTitle}</strong>
              {entry.timestamp && ` (${entry.timestamp})`}
            </>
          )}
        </span>
        {onJumpToEpisode && (
          <Button size="sm" variant="ghost" onClick={onJumpToEpisode}>
            Mở video →
          </Button>
        )}
      </div>
    </GlassPanel>
  );
};

/* ============================================================================
 * 20. SavedSentenceCard - Thẻ câu phụ đề đã lưu trong Sổ tay
 * ========================================================================== */
export const SavedSentenceCard: React.FC<{
  sentence: TranscriptItem;
  episodeTitle?: string;
  onRemove: (id: string) => void;
  onWatchSentence?: (seconds: number) => void;
  showAnnotation?: boolean;
}> = ({
  sentence,
  episodeTitle = "",
  onRemove,
  onWatchSentence,
  showAnnotation = false,
}) => {
  return (
    <GlassPanel variant="surface" radius={18} className="p-4 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {sentence.level && <Badge tone="level">{sentence.level}</Badge>}
          <span className="text-xs font-mono px-2 py-0.5 rounded bg-canvas text-muted">
            {sentence.startTime}
          </span>
          <span className="text-xs text-muted">{episodeTitle}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {onWatchSentence && (
            <Button
              size="sm"
              variant="secondary"
              iconLeft={<Play className="w-3 h-3 fill-current" />}
              onClick={() => onWatchSentence(sentence.seconds)}
            >
              Nghe lại
            </Button>
          )}
          <IconButton
            size="sm"
            ariaLabel="Bỏ lưu câu khỏi Sổ tay"
            icon={<Heart className="w-4 h-4 fill-brand text-brand-ink" />}
            onClick={() => onRemove(sentence.id)}
            showAnnotation={showAnnotation}
          />
        </div>
      </div>

      <div>
        <RubyText segments={sentence.segments} size="md" />
        <p className="text-sm text-muted mt-1">{sentence.vi}</p>
      </div>

      {sentence.grammarNote && (
        <div className="text-xs text-muted bg-canvas/60 p-2.5 rounded-[10px] border border-[var(--glass-border)]">
          {sentence.grammarNote}
        </div>
      )}
    </GlassPanel>
  );
};

/* ============================================================================
 * 21. Dialog - Hộp thoại xác nhận / Đăng nhập trên Desktop
 * ========================================================================== */
export const Dialog: React.FC<{
  title: string;
  description?: string;
  children: React.ReactNode;
  onClose: () => void;
  footer?: React.ReactNode;
}> = ({ title, description, children, onClose, footer }) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="kotoba-glass-modal w-full max-w-md rounded-[28px] overflow-hidden"
    >
      <div className="p-5 border-b border-[var(--glass-border)] flex items-start justify-between gap-4">
        <div>
          <h3 className="md-title-large md-em text-ink">{title}</h3>
          {description && <p className="text-xs text-muted mt-1">{description}</p>}
        </div>
        <IconButton
          size="sm"
          ariaLabel="Đóng hộp thoại"
          icon={<X className="w-4 h-4" />}
          onClick={onClose}
        />
      </div>
      <div className="p-5">{children}</div>
      {footer && (
        <div className="px-5 py-3.5 border-t border-[var(--glass-border)] flex items-center justify-end gap-2">
          {footer}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * 22. BottomSheet - Khay trượt từ dưới lên trên Mobile (Tra từ / Tìm kiếm)
 * ========================================================================== */
export const BottomSheet: React.FC<{
  title: string;
  children: React.ReactNode;
  onClose: () => void;
}> = ({ title, children, onClose }) => {
  return (
    <div className="kotoba-glass-modal w-full rounded-t-[28px] border-b-0 overflow-hidden">
      <div className="pt-2.5 pb-1 flex justify-center">
        <span className="w-10 h-1 rounded-full bg-[var(--glass-border)]" />
      </div>
      <div className="px-4 py-2.5 border-b border-[var(--glass-border)] flex items-center justify-between">
        <h4 className="text-sm font-bold text-ink">{title}</h4>
        <IconButton
          size="sm"
          ariaLabel="Đóng khay thông tin"
          icon={<X className="w-4 h-4" />}
          onClick={onClose}
        />
      </div>
      <div className="p-4">{children}</div>
    </div>
  );
};

/* ============================================================================
 * 23. Toast - Thông báo phản hồi khi lưu kiến thức hoặc cập nhật tiến độ
 * ========================================================================== */
export const Toast: React.FC<{
  message: string;
  tone?: "success" | "error";
  onClose?: () => void;
}> = ({ message, tone = "success", onClose }) => {
  return (
    <div
      role="status"
      className={`px-4 py-3 rounded-[8px] border inline-flex items-center gap-3 text-sm font-medium ${
        tone === "error"
          ? "bg-danger-tint border-danger text-on-danger-tint"
          : "bg-[var(--md-sys-color-inverse-surface)] border-transparent text-[var(--md-sys-color-inverse-on-surface)]"
      }`}
    >
      {tone === "error" ? (
        <AlertCircle className="w-4 h-4 text-danger shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      )}
      <span>{message}</span>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="Đóng thông báo"
          className="-my-3 -mr-3 w-12 h-12 shrink-0 inline-flex items-center justify-center rounded-full cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

/* ============================================================================
 * 24. Skeleton - Trạng thái đang tải nội dung
 * ========================================================================== */
export const Skeleton: React.FC<{ className?: string }> = ({ className = "h-32 w-full" }) => {
  return (
    <div
      aria-hidden="true"
      className={`kotoba-glass animate-pulse rounded-[18px] p-4 flex flex-col gap-3 ${className}`}
    >
      <div className="w-full aspect-video rounded-[12px] bg-elevated/80" />
      <div className="h-4 w-2/3 rounded-full bg-elevated/80" />
      <div className="h-3 w-1/2 rounded-full bg-elevated/80" />
    </div>
  );
};

/* ============================================================================
 * 25. EmptyState - Trạng thái rỗng khi không tìm thấy kết quả hoặc Sổ tay trống
 * ========================================================================== */
export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  illustration?: "study-desk" | "cinema-login" | "celebration" | "empty-video";
}> = ({ title, description, actionLabel, onAction, illustration = "study-desk" }) => {
  return (
    <GlassPanel
      variant="surface"
      radius={22}
      className="relative overflow-hidden p-8 flex-col items-center justify-center text-center gap-3"
    >
      <ScreentoneAccent className="absolute top-0 right-0 w-44 h-32" />
      <EditorialIllustration variant={illustration} className="w-44 h-28 shrink-0" />
      <h4 className="md-title-large md-em text-ink">{title}</h4>
      <p className="text-sm font-medium text-fg max-w-sm leading-relaxed">{description}</p>
      {actionLabel && onAction && (
        <div className="mt-2">
          <Button size="md" variant="tonal" onClick={onAction}>
            {actionLabel}
          </Button>
        </div>
      )}
    </GlassPanel>
  );
};
