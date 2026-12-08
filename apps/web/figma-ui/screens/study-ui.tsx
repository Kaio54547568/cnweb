import React, { useEffect, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Dialog } from "../components/DesignSystem";

/* Mảnh giao diện dùng chung cho Ôn tập, Luyện thi và Tiến độ (port từ HackKanji, theo token Kaio). */

export const screenWrapper = (isMobile: boolean) =>
  `${isMobile ? "p-4 gap-5" : "p-6 gap-6"} flex flex-col w-full max-w-[1280px] mx-auto`;

export const inputClass =
  "w-full min-h-12 rounded-[8px] border border-line bg-surface px-3 py-2.5 text-sm text-fg outline-none focus:ring-2 focus:ring-focus";

export const Panel: React.FC<{ children: React.ReactNode; className?: string; id?: string }> = ({
  children,
  className = "",
  id,
}) => (
  <section id={id} className={`rounded-[16px] bg-surface border border-line ${className}`}>
    {children}
  </section>
);

export const PageHeading: React.FC<{ title: string; subtitle?: string; actions?: React.ReactNode }> = ({
  title,
  subtitle,
  actions,
}) => (
  <header className="flex flex-wrap items-end justify-between gap-3">
    <div>
      <h1 className="md-headline-medium md-em text-ink">{title}</h1>
      {subtitle && <p className="text-sm text-muted mt-1">{subtitle}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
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
  <div className="flex items-center gap-3 rounded-[12px] bg-elevated/60 p-3.5 min-w-0">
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
  <button
    type="button"
    onClick={onClick}
    className="self-start inline-flex min-h-12 items-center gap-2 text-sm text-muted hover:text-brand-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus rounded-[8px]"
  >
    <ArrowLeft className="w-4 h-4" />
    {label}
  </button>
);

export const LevelBadge: React.FC<{ level: string | null | undefined }> = ({ level }) =>
  level ? (
    <span className="inline-flex items-center px-2 py-0.5 rounded-[8px] text-xs font-bold border border-line bg-brand-tint text-on-brand-tint">
      {level}
    </span>
  ) : null;

/** Hộp thoại có lớp phủ; Esc hoặc bấm nền để đóng. */
export const Modal: React.FC<{
  title: string;
  description?: string;
  onClose: () => void;
  children?: React.ReactNode;
  footer?: React.ReactNode;
}> = ({ title, description, onClose, children, footer }) => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <Dialog title={title} description={description} onClose={onClose} footer={footer}>
        {children}
      </Dialog>
    </div>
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
