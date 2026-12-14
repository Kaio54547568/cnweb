import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, X } from "lucide-react";
import { GlassButton } from "@/components/liquid-glass";
import { GlassPanel } from "../components/GlassPanel";
import { IconButton } from "../components/DesignSystem";

/* Mảnh giao diện dùng chung cho Ôn tập, Luyện thi và Tiến độ (port từ HackKanji, theo token Kaio). */

export const screenWrapper = (isMobile: boolean) =>
  `${isMobile ? "p-4 gap-5" : "p-6 gap-6"} flex flex-col w-full max-w-[1280px] mx-auto`;

export const inputClass =
  "kotoba-glass-control w-full min-h-12 rounded-[14px] px-3.5 py-2.5 text-sm text-fg placeholder:text-muted outline-none focus:ring-2 focus:ring-focus transition-shadow";

export const Panel: React.FC<{
  children: React.ReactNode;
  className?: string;
  id?: string;
  style?: React.CSSProperties;
}> = ({
  children,
  className = "",
  id,
  style,
}) => (
  <GlassPanel id={id} variant="surface" radius={18} className={className} style={style}>
    {children}
  </GlassPanel>
);

export const PageHeading: React.FC<{
  title: string;
  subtitle?: string;
  titleAdornment?: React.ReactNode;
  actions?: React.ReactNode;
}> = ({
  title,
  subtitle,
  titleAdornment,
  actions,
}) => (
  <header className="flex flex-wrap items-start justify-between gap-3">
    <div className="min-w-0 flex-1 max-md:basis-full">
      <div className="flex items-center gap-2">
        <h1 className="md-headline-medium md-em text-ink">{title}</h1>
        {titleAdornment}
      </div>
      {subtitle && <p className="text-sm text-muted mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex max-w-full flex-wrap gap-2">{actions}</div>}
  </header>
);

export const SectionTitle: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h2 className="md-title-large md-em text-ink border-l-4 border-brand pl-3">{children}</h2>
);

export const StatTile: React.FC<{ label: string; value: React.ReactNode; icon?: React.ReactNode }> = ({
  label,
  value,
  icon,
}) => (
  <div className="kotoba-glass kotoba-glass-elevated flex items-center gap-3 rounded-[14px] p-3.5 min-w-0">
    {icon && (
      <div className="w-10 h-10 shrink-0 rounded-[12px] bg-brand-tint text-on-brand-tint flex items-center justify-center">
        {icon}
      </div>
    )}
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold tabular-nums text-fg">{value}</p>
    </div>
  </div>
);

export const BackButton: React.FC<{ label: string; onClick: () => void }> = ({ label, onClick }) => (
  <GlassButton
    material="clear"
    size="md"
    onClick={onClick}
    icon={<ArrowLeft />}
    iconPosition="start"
    className="self-start text-fg"
  >
    {label}
  </GlassButton>
);

const LEVEL_BADGE_TONE: Record<string, string> = {
  N5: "bg-emerald-500/16 text-emerald-800 border-emerald-400/45 dark:bg-emerald-400/20 dark:text-emerald-200",
  N4: "bg-sky-500/16 text-sky-800 border-sky-400/45 dark:bg-sky-400/20 dark:text-sky-200",
  N3: "bg-amber-500/16 text-amber-800 border-amber-400/45 dark:bg-amber-400/20 dark:text-amber-200",
  N2: "bg-rose-500/16 text-rose-800 border-rose-400/45 dark:bg-rose-400/20 dark:text-rose-200",
  N1: "bg-violet-500/16 text-violet-800 border-violet-400/45 dark:bg-violet-400/20 dark:text-violet-200",
};

export const LevelBadge: React.FC<{ level: string | null | undefined }> = ({ level }) =>
  level ? (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
        LEVEL_BADGE_TONE[level.toUpperCase()] ?? "border-[var(--glass-border)] bg-brand-tint text-on-brand-tint"
      }`}
    >
      {level}
    </span>
  ) : null;

/** Hộp thoại Liquid Glass nổi giữa màn hình; Esc hoặc bấm nền để đóng. */
export const Modal: React.FC<{
  title: string;
  description?: string;
  size?: "md" | "lg";
  onClose: () => void;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, description, size = "md", onClose, children, footer }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      data-glass-skip=""
      className="kotoba-animate-backdrop fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/35 dark:bg-black/65 backdrop-blur-[4px] p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`kotoba-glass-modal kotoba-animate-modal flex max-h-[88dvh] w-full ${size === "lg" ? "max-w-xl" : "max-w-md"} flex-col gap-4 overflow-hidden rounded-[28px] p-6 text-fg`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="md-title-large md-em text-ink">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted leading-relaxed">{description}</p>}
          </div>
          <IconButton size="sm" rendering="css" ariaLabel="Đóng hộp thoại" icon={<X className="w-4 h-4" />} onClick={onClose} />
        </div>
        {children && <div className="min-h-0 overflow-y-auto">{children}</div>}
        {footer && <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
};

/** Đồng hồ cập nhật theo chu kỳ; trả 0 trước khi chạy ở trình duyệt. */
export function useClock(interval = 15_000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), interval);
    return () => window.clearInterval(timer);
  }, [interval]);
  return now;
}

export const formatDateTime = (iso: string | number) =>
  new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(
    new Date(iso),
  );

/** Đọc từ tiếng Nhật bằng giọng có sẵn của trình duyệt (không cần file âm thanh). */
export function speakJapanese(text: string) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ja-JP";
  utterance.rate = 0.85;
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.startsWith("ja"));
  if (voice) utterance.voice = voice;
  window.speechSynthesis.speak(utterance);
  return true;
}
