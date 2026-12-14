"use client";

import React, { useEffect } from "react";
import { createPortal } from "react-dom";
import { Globe, Moon, RotateCcw, Settings, Sparkles, Sun, Type, X } from "lucide-react";
import { GlassSelect, GlassTabs } from "@/components/liquid-glass";
import { Switch as GlassSwitch } from "@/components/liquid-glass/controls/Switch";
import { Button, IconButton } from "./DesignSystem";

export type FontScale = "sm" | "md" | "lg";
export type SiteLanguage = "vi";

export interface SiteSettings {
  language: SiteLanguage;
  kanjiBackground: boolean;
  fontScale: FontScale;
  showPuku: boolean;
}

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  language: "vi",
  kanjiBackground: true,
  fontScale: "md",
  showPuku: true,
};

export const SITE_SETTINGS_STORAGE_KEY = "kotoba-site-settings-v1";

export function readSiteSettings(): SiteSettings {
  if (typeof window === "undefined") return DEFAULT_SITE_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SITE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<SiteSettings>;
    return {
      language: "vi",
      kanjiBackground: typeof parsed.kanjiBackground === "boolean" ? parsed.kanjiBackground : true,
      fontScale: parsed.fontScale === "sm" || parsed.fontScale === "lg" ? parsed.fontScale : "md",
      showPuku: typeof parsed.showPuku === "boolean" ? parsed.showPuku : true,
    };
  } catch {
    return DEFAULT_SITE_SETTINGS;
  }
}

export interface SiteSettingsModalProps {
  open: boolean;
  onClose: () => void;
  theme: "dark" | "light";
  onSetTheme: (theme: "dark" | "light") => void;
  settings: SiteSettings;
  onUpdate: (patch: Partial<SiteSettings>) => void;
  onReset: () => void;
  onReplayTour?: () => void;
}

export const SiteSettingsModal: React.FC<SiteSettingsModalProps> = ({
  open,
  onClose,
  theme,
  onSetTheme,
  settings,
  onUpdate,
  onReset,
  onReplayTour,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <div
      data-glass-skip=""
      className="kotoba-animate-backdrop fixed inset-0 z-[85] flex items-center justify-center bg-slate-950/35 dark:bg-black/65 backdrop-blur-[5px] p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="site-settings-title"
        className="kotoba-glass-modal kotoba-animate-modal relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-[28px] text-fg"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[var(--glass-border)] px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-[14px] bg-sky-500/15 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Settings className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 id="site-settings-title" className="md-title-large md-em text-ink">
                Cài đặt trang web
              </h2>
              <p className="text-xs font-medium text-muted">
                Tùy chỉnh giao diện và trải nghiệm học trên thiết bị này
              </p>
            </div>
          </div>
          <IconButton size="sm" rendering="css" ariaLabel="Đóng cài đặt" icon={<X className="w-4 h-4" />} onClick={onClose} />
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 flex flex-col gap-5">
          {/* 1. Giao diện Sáng / Tối */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                {theme === "dark" ? (
                  <Moon className="w-4 h-4 text-violet-600 dark:text-violet-300" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-600" />
                )}
                <span>Giao diện</span>
              </div>
              <GlassTabs
                key={theme}
                aria-label="Chọn chế độ giao diện"
                size="md"
                value={theme}
                onValueChange={onSetTheme}
                highlightClassName="bg-tonal text-on-tonal"
                options={[
                  { value: "light", label: "Sáng", icon: <Sun className="w-3.5 h-3.5" /> },
                  { value: "dark", label: "Tối", icon: <Moon className="w-3.5 h-3.5" /> },
                ]}
              />
            </div>
          </div>

          {/* 2. Ngôn ngữ hiển thị */}
          <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-4">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <Globe className="w-4 h-4 text-sky-600 dark:text-sky-300" />
              <span>Ngôn ngữ hiển thị</span>
            </div>
            <GlassSelect
              aria-label="Ngôn ngữ hiển thị"
              size="md"
              rendering="css"
              value={settings.language}
              onValueChange={() => onUpdate({ language: "vi" })}
              options={[
                { value: "vi", label: "Tiếng Việt (Khả dụng)" },
                { value: "en", label: "English (Sắp ra mắt)", disabled: true },
                { value: "ja", label: "日本語 (Sắp ra mắt)", disabled: true },
              ]}
            />
            <p className="text-xs text-muted">
              Hiện tại chỉ có tiếng Việt khả dụng. Các ngôn ngữ khác sẽ sớm được bổ sung.
            </p>
          </div>

          {/* 3. Cỡ chữ đọc */}
          <div className="flex flex-col gap-2 border-t border-[var(--glass-border)] pt-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                <Type className="w-4 h-4 text-emerald-600 dark:text-emerald-300" />
                <span>Cỡ chữ đọc</span>
              </div>
              <GlassTabs
                key={`font-${theme}`}
                aria-label="Chọn cỡ chữ đọc"
                size="sm"
                value={settings.fontScale}
                onValueChange={(fontScale) => onUpdate({ fontScale })}
                highlightClassName="bg-tonal text-on-tonal"
                options={[
                  { value: "sm", label: "Nhỏ" },
                  { value: "md", label: "Chuẩn" },
                  { value: "lg", label: "Lớn" },
                ]}
              />
            </div>
          </div>

          {/* 4. Hiệu ứng & Trợ lý */}
          <div className="flex flex-col gap-3.5 border-t border-[var(--glass-border)] pt-4">
            <div className="flex items-center gap-2 text-sm font-bold text-ink">
              <Sparkles className="w-4 h-4 text-rose-600 dark:text-rose-300" />
              <span>Hiệu ứng & Trợ lý</span>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">Hoa anh đào trôi ở nền</p>
                <p className="text-xs text-muted">Hiển thị cánh hoa anh đào trôi chéo ở màn hình chính</p>
              </div>
              <GlassSwitch
                checked={settings.kanjiBackground}
                onChange={(kanjiBackground) => onUpdate({ kanjiBackground })}
                label=""
                size="sm"
                color="#D9381E"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-fg">Linh thú trợ lý Puku</p>
                <p className="text-xs text-muted">Hiển thị nút bong bóng Puku ở góc dưới màn hình</p>
              </div>
              <GlassSwitch
                checked={settings.showPuku}
                onChange={(showPuku) => onUpdate({ showPuku })}
                label=""
                size="sm"
                color="#D9381E"
              />
            </div>

            {onReplayTour && (
              <div className="flex items-center justify-between gap-4 pt-1">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-fg">Hướng dẫn mở đầu cùng Puku</p>
                  <p className="text-xs text-muted">Xem lại phần Puku giới thiệu các tính năng kèm giọng nói</p>
                </div>
                <Button
                  size="sm"
                  rendering="css"
                  variant="tonal"
                  onClick={() => {
                    onClose();
                    onReplayTour();
                  }}
                >
                  Xem lại
                </Button>
              </div>
            )}
          </div>
        </div>

        <footer className="flex items-center justify-between gap-3 border-t border-[var(--glass-border)] px-6 py-3.5">
          <Button
            size="sm"
            rendering="css"
            variant="ghost"
            iconLeft={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={onReset}
          >
            Mặc định
          </Button>
          <Button size="md" rendering="css" variant="primary" onClick={onClose}>
            Xong
          </Button>
        </footer>
      </div>
    </div>,
    document.body,
  );
};
