import React from "react";
import { GlassButton, GlassTabs, type GlassOptics } from "@/components/liquid-glass";

/** Viền kính phát sáng ổn định cho nút đang được chọn (không tắt đột ngột sau khi bấm). */
const SELECTED_GLASS_OPTICS: GlassOptics = {
  rim: 1.45,
  rimWidth: 1.25,
  fresnel: 1.35,
  borderColor: "#ffffff",
  borderAlpha: 0.42,
};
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
  ChevronDown,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Clock,
  Trash2,
  Sparkles,
  User,
  Sun,
  Moon,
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
    size === "sm" ? "w-8 h-8" : size === "lg" ? "w-11 h-11" : "w-9 h-9";
  const titleSize = size === "sm" ? "text-base" : size === "lg" ? "text-xl" : "text-lg";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Trang chủ Kotoba — Học tiếng Nhật qua video"
      className="inline-flex min-h-10 items-center gap-2.5 text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-[10px] cursor-pointer"
    >
      <img
        src="/kotoba-icon.png"
        alt=""
        aria-hidden="true"
        className={`${boxSize} shrink-0 drop-shadow-[0_3px_8px_rgba(217,56,30,0.32)] transition-transform duration-200 group-hover:scale-105`}
      />
      {!compact && (
        <div className="flex flex-col">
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
    const glassVariant: Record<ButtonVariant, string> = {
      primary: "bg-brand text-on-brand",
      tonal: "bg-tonal text-on-tonal",
      secondary: "bg-surface text-fg",
      ghost: "bg-surface text-fg",
      destructive: "bg-danger-tint text-on-danger-tint",
    };
    const glassIcon = isLoading ? <Loader2 className="animate-spin" /> : iconLeft ?? iconRight;
    const glassIconPos: "start" | "end" = isLoading || iconLeft ? "start" : "end";
    return (
      <GlassButton
        type={type}
        material="tinted"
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
  forceState?: InteractiveVisualState;
  showAnnotation?: boolean;
  size?: "sm" | "md";
}> = ({
  icon,
  ariaLabel,
  onClick,
  active,
  variant = "surface",
  forceState = "default",
  showAnnotation = false,
  size = "md",
}) => {
  const isDisabled = forceState === "disabled";
  const isSelected = active || forceState === "selected";

  if (forceState === "default" && !showAnnotation) {
    const glassTone = isSelected
      ? "bg-brand-tint text-on-brand-tint"
      : variant === "brand"
        ? "bg-brand text-on-brand"
        : variant === "elevated"
          ? "bg-elevated text-fg"
          : "bg-surface text-fg";
    return (
      <GlassButton
        material="tinted"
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
export const SidebarItem: React.FC<{
  icon: React.ReactNode;
  label: string;
  selected?: boolean;
  collapsed?: boolean;
  badgeCount?: number;
  forceState?: InteractiveVisualState;
  onClick?: () => void;
}> = ({ icon, label, selected = false, collapsed = false, badgeCount, forceState = "default", onClick }) => {
  const isSelected = selected || forceState === "selected";
  const isHover = forceState === "hover";
  const isFocus = forceState === "focus";
  const isDisabled = forceState === "disabled";

  if (forceState === "default") {
    if (collapsed) {
      return (
        <div className="relative flex justify-center">
          <GlassButton
            material="tinted"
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
              isSelected ? "bg-brand-tint text-on-brand-tint" : "bg-surface text-fg"
            }`}
          />
          {typeof badgeCount === "number" && badgeCount > 0 && (
            <span className="pointer-events-none absolute -top-1 right-1 px-1.5 py-0.5 text-[10px] leading-none rounded-full bg-brand text-on-brand font-bold">
              {badgeCount}
            </span>
          )}
        </div>
      );
    }
    return (
      <GlassButton
        material="tinted"
        optics={isSelected ? SELECTED_GLASS_OPTICS : undefined}
        size="lg"
        pull={false}
        disabled={isDisabled}
        onClick={onClick}
        aria-current={isSelected ? "page" : undefined}
        className={`w-full !justify-between !px-4 text-sm ${
          isSelected ? "bg-brand-tint text-on-brand-tint font-semibold" : "bg-surface text-fg font-medium"
        }`}
      >
        <span className="flex items-center gap-3">
          <span className={isSelected ? "text-brand-ink" : "text-muted"}>{icon}</span>
          <span>{label}</span>
        </span>
        {typeof badgeCount === "number" && badgeCount > 0 && (
          <span
            className={`px-2 py-0.5 text-xs rounded-[8px] font-semibold ${
              isSelected ? "bg-brand text-on-brand" : "bg-elevated text-muted border border-line"
            }`}
          >
            {badgeCount}
          </span>
        )}
      </GlassButton>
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
        className={`h-12 px-3 rounded-[8px] bg-canvas text-base text-fg placeholder:text-muted/60 border transition-colors ${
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
          material="tinted"
          size="sm"
          onClick={() => {
            onChange("");
            onClear?.();
            inputRef.current?.focus();
          }}
          aria-label="Xóa từ khóa tìm kiếm"
          className="mr-2 w-8 !px-0 bg-surface text-muted hover:text-fg"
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
  return (
    <div className="inline-flex flex-col gap-1">
      {label && <span className="text-xs font-medium text-muted">{label}</span>}
      <div className="relative inline-flex items-center">
        <select
          aria-label={ariaLabel}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-12 pl-3 pr-9 rounded-[8px] bg-surface border border-line hover:border-muted/60 text-sm text-fg appearance-none cursor-pointer focus:outline-none focus:ring-2 focus:ring-focus"
        >
          {options.map((opt) => (
            <option key={opt.value} value={opt.value} className="bg-surface text-fg">
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown className="w-4 h-4 text-muted absolute right-3 pointer-events-none" />
      </div>
    </div>
  );
};

/* ============================================================================
 * 9. FilterChip - Thẻ lọc trình độ N5-N2 hoặc chủ đề
 * ========================================================================== */
export const FilterChip: React.FC<{
  label: string;
  selected?: boolean;
  onClick?: () => void;
  forceState?: InteractiveVisualState;
}> = ({ label, selected = false, onClick, forceState = "default" }) => {
  const isSelected = selected || forceState === "selected";
  const isFocus = forceState === "focus";
  const isHover = forceState === "hover";

  if (forceState === "default") {
    return (
      <GlassButton
        size="md"
        onClick={onClick}
        aria-pressed={isSelected}
        className={isSelected ? "bg-tonal text-on-tonal" : "text-fg"}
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
    level: "bg-transparent text-muted border-line",
    sub: "bg-canvas/80 text-fg border-line",
    neutral: "bg-elevated text-muted border-line",
  }[tone];

  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-[8px] text-xs font-medium border ${styles}`}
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
        className={`w-full ${heightClass} rounded-[8px] bg-canvas border border-line/50 overflow-hidden`}
        role="progressbar"
        aria-valuenow={clamped}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div
          className="h-full w-full origin-left bg-brand transition-transform duration-300"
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
      className="max-w-full bg-surface/90 border border-line"
      options={tabs.map((t) => ({
        value: t.id,
        label: (
          <span className="inline-flex items-center gap-2">
            <span>{t.label}</span>
            {typeof t.count === "number" && (
              <span className="px-2 rounded-full text-xs bg-surface/80 text-fg">{t.count}</span>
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
}) => {
  const initials = getInitials(userName);

  if (isMobile) {
    return (
      <header className="kotoba-glass kotoba-glass-chrome h-14 px-4 border-x-0 border-t-0 flex items-center justify-between gap-2 shrink-0 sticky top-0 z-30">
        <Brand size="sm" onClick={onNavigateHome} />
        <div className="flex items-center gap-2">
          <IconButton
            size="sm"
            icon={<Search className="w-4 h-4" />}
            ariaLabel="Tìm kiếm"
            onClick={onOpenMobileSearch}
            showAnnotation={showAnnotation}
          />
          {theme && onToggleTheme && <ThemeToggle size="sm" theme={theme} onToggle={onToggleTheme} />}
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
      </header>
    );
  }

  return (
    <header className="kotoba-glass kotoba-glass-chrome h-[72px] px-6 border-x-0 border-t-0 flex items-center justify-between gap-6 shrink-0 sticky top-0 z-30">
      <div className="w-full max-w-[460px]">
        <SearchField value={searchQuery} onChange={onSearchChange} />
      </div>
      <div className="flex items-center gap-3">
        {theme && onToggleTheme && <ThemeToggle theme={theme} onToggle={onToggleTheme} />}
        {isLoggedIn ? (
          <GlassButton
            material="tinted"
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
      className="kotoba-glass kotoba-glass-chrome px-2 py-2 border-x-0 border-b-0 flex items-center justify-center shrink-0 sticky bottom-0 z-30"
    >
      <GlassTabs
        aria-label="Điều hướng chính trên di động"
        size="lg"
        value={activeTab}
        onValueChange={onSelectTab}
        highlightClassName="bg-tonal text-on-tonal"
        className="w-full max-w-md justify-between bg-surface/90 border border-line"
        options={items.map((item) => ({
          value: item.id,
          "aria-label": item.label,
          label: (
            <span className="relative inline-flex flex-col items-center gap-0.5 leading-none py-0.5">
              {item.icon}
              <span className="text-[11px]">{item.label}</span>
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
 * Thumb - ảnh bìa; hiện khối giữ chỗ khi API chưa trả thumbnailUrl
 * -------------------------------------------------------------------------- */
export const Thumb: React.FC<{ src?: string }> = ({ src }) =>
  src ? (
    <img src={src} alt="" className="w-full h-full object-cover" loading="lazy" />
  ) : (
    <span
      aria-hidden="true"
      className="w-full h-full flex items-center justify-center bg-gradient-to-br from-elevated to-canvas text-muted"
    >
      <Play className="w-6 h-6 opacity-40" />
    </span>
  );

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
}> = ({ series, saved = false, onToggleSave, onWatch, showAnnotation = false }) => {
  const started = series.progressPercent > 0;
  return (
    <GlassPanel
      variant="surface"
      radius={18}
      className="group overflow-hidden flex-col transition-transform duration-200 hover:-translate-y-0.5"
    >
      <button
        type="button"
        onClick={() => onWatch(series)}
        aria-label={`Xem thông tin series ${series.title}`}
        className="relative block aspect-video w-full bg-canvas overflow-hidden text-left cursor-pointer"
      >
        <Thumb src={series.thumbnail} />
        {series.level && (
          <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-[8px] bg-black/65 border border-white/25 text-white text-xs font-semibold">
            {series.level}
          </span>
        )}
        {series.episodeCount !== undefined && (
          <span className="absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded-[8px] bg-black/65 border border-white/25 text-white text-xs">
            {series.episodeCount} tập
          </span>
        )}
        <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
          <span className="kotoba-glass-control w-11 h-11 rounded-full bg-black/40 border border-white/40 text-white flex items-center justify-center">
            {series.episodeCount === 0 ? <span aria-hidden="true">i</span> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </span>
        </span>
        {started && (
          <span className="absolute bottom-0 inset-x-0 h-1 bg-black/50">
            <span className="block h-full bg-brand" style={{ width: `${series.progressPercent}%` }} />
          </span>
        )}
      </button>

      <div className="p-4 flex-1 flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          {(series.category || series.channelName) && (
            <span className="text-xs text-muted">
              {[series.category, series.channelName].filter(Boolean).join(" · ")}
            </span>
          )}
          <h3 className="text-base font-semibold text-fg line-clamp-1">{series.title}</h3>
          {series.jpTitle.length > 0 && <RubyText segments={series.jpTitle} size="sm" />}
          {series.description && <p className="text-sm text-muted line-clamp-2">{series.description}</p>}
        </div>

        <div className="mt-auto flex items-center justify-between gap-2">
          <span className="text-xs text-muted">{started ? `Đã học ${series.progressPercent}%` : ""}</span>
          {onToggleSave && (
            <IconButton
              size="sm"
              active={saved}
              ariaLabel={
                saved ? `Bỏ lưu series ${series.title}` : `Lưu series ${series.title} vào Sổ tay`
              }
              icon={<Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink" : ""}`} />}
              onClick={() => onToggleSave(series.id)}
              showAnnotation={showAnnotation}
            />
          )}
        </div>
      </div>
    </GlassPanel>
  );
};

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
}> = ({
  episode,
  active = false,
  saved = false,
  onWatch,
  onToggleSave,
  showAnnotation = false,
}) => {
  const done = episode.progressPercent >= 100;
  const inProgress = episode.lastWatchedSecond > 0 && !done;
  const resumeLabel = `${String(Math.floor(episode.lastWatchedSecond / 60)).padStart(2, "0")}:${String(
    Math.floor(episode.lastWatchedSecond % 60),
  ).padStart(2, "0")}`;
  return (
    <GlassPanel
      variant={active ? "elevated" : "surface"}
      radius={18}
      className={`p-3 transition-colors flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        active ? "ring-1 ring-brand" : ""
      }`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onWatch(episode)}
          aria-label={`Xem tập: ${episode.title}`}
          className="relative w-28 aspect-video rounded-[8px] overflow-hidden bg-canvas shrink-0 cursor-pointer border border-line"
        >
          <Thumb src={episode.thumbnail} />
          {episode.duration && (
            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/70 text-xs font-mono text-white">
              {episode.duration}
            </span>
          )}
        </button>
        <div className="min-w-0 flex-1">
          <p className="text-xs text-muted">
            {[
              episode.number > 0 ? `Tập ${episode.number}` : "Tập lẻ",
              episode.level,
              episode.seriesTitle,
              episode.visibility === "SAMPLE" ? "Xem thử" : undefined,
            ]
              .filter(Boolean)
              .join(" · ")}
            {inProgress && ` · Xem dở ${resumeLabel}`}
            {done && " · Đã xem xong"}
          </p>
          <h4 className="text-sm font-semibold text-fg mt-0.5 truncate">{episode.title}</h4>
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
          variant={active || inProgress ? "tonal" : "secondary"}
          iconLeft={<Play className="w-3.5 h-3.5 fill-current" />}
          onClick={() => onWatch(episode)}
        >
          {inProgress ? "Xem tiếp" : done ? "Xem lại" : "Xem tập"}
        </Button>
        {onToggleSave && (
          <IconButton
            size="sm"
            active={saved}
            ariaLabel={saved ? `Đã lưu tập ${episode.title}` : `Lưu tập ${episode.title}`}
            icon={<Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink" : ""}`} />}
            onClick={() => onToggleSave(episode.id)}
            showAnnotation={showAnnotation}
          />
        )}
      </div>
    </GlassPanel>
  );
};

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
            icon={<Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink" : ""}`} />}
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
      className="kaio-float p-4 rounded-[16px] border border-line flex flex-col gap-3"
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
            icon={<Heart className={`w-4 h-4 ${saved ? "fill-brand text-brand-ink" : ""}`} />}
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
      className="kaio-float w-full max-w-md rounded-[28px] border border-line overflow-hidden"
    >
      <div className="p-5 border-b border-line flex items-start justify-between gap-4">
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
        <div className="px-5 py-3.5 bg-canvas border-t border-line flex items-center justify-end gap-2">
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
    <div className="w-full rounded-t-[28px] bg-elevated border-t border-x border-line overflow-hidden">
      <div className="pt-2.5 pb-1 flex justify-center">
        <span className="w-10 h-1 rounded-full bg-line" />
      </div>
      <div className="px-4 py-2.5 border-b border-line flex items-center justify-between">
        <h4 className="text-sm font-bold text-fg">{title}</h4>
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
      className={`animate-pulse rounded-[12px] bg-surface border border-line/50 p-4 flex flex-col gap-3 ${className}`}
    >
      <div className="w-full aspect-video rounded-[8px] bg-elevated" />
      <div className="h-4 w-2/3 rounded bg-elevated" />
      <div className="h-3 w-1/2 rounded bg-elevated" />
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
}> = ({ title, description, actionLabel, onAction }) => {
  return (
    <GlassPanel
      variant="surface"
      radius={20}
      className="p-8 flex-col items-center justify-center text-center gap-3"
    >
      <div className="w-12 h-12 rounded-[12px] bg-brand-tint flex items-center justify-center text-on-brand-tint">
        <BookOpen className="w-6 h-6" />
      </div>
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
