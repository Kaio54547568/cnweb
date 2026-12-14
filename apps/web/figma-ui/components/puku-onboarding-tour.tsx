"use client";

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, LogIn, Sparkles, Volume2, VolumeX, X } from "lucide-react";
import { Button, IconButton } from "./DesignSystem";
import { PukuEyes, type PukuMood } from "./kotoba-visuals";

export const PUKU_TOUR_STORAGE_KEY = "kotoba-puku-tour-v1";

interface TourStep {
  id: string;
  title: string;
  text: string;
  audio: string;
  mood: PukuMood;
  targetSelector: string | null;
  preferSide?: "right" | "left" | "bottom" | "center";
  highlightRadius?: number;
}

const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "intro",
    title: "Xin chào! Mình là Puku",
    text: "Chào bạn! Mình là Puku, bạn đồng hành trên Kotoba nè. Cùng mình dạo một vòng ngắn xem có gì hay nhé!",
    audio: "/audio/puku-tour/step-0.mp3",
    mood: "happy",
    targetSelector: null,
    preferSide: "center",
  },
  {
    id: "library",
    title: "Kho nội dung",
    text: "Đầu tiên là Kho nội dung. Bạn chọn anime hay video tiếng Nhật đúng trình độ mình thích ở ngay đây nha!",
    audio: "/audio/puku-tour/step-1.mp3",
    mood: "curious",
    targetSelector: '[data-tour="library"]',
    preferSide: "right",
    highlightRadius: 999,
  },
  {
    id: "watch",
    title: "Xem video song ngữ",
    text: "Bấm Xem ngay để học cùng phụ đề song ngữ Nhật–Việt, chạm vào từ là tra nghĩa tức thì luôn!",
    audio: "/audio/puku-tour/step-2.mp3",
    mood: "excited",
    targetSelector: '[data-tour="watch-preview"]',
    preferSide: "left",
    highlightRadius: 22,
  },
  {
    id: "review",
    title: "Ôn tập Flashcard",
    text: "Mấy từ bạn lưu lại sẽ tự biến thành thẻ flashcard ở mục Ôn tập, nhắc lại đúng lúc sắp quên.",
    audio: "/audio/puku-tour/step-3.mp3",
    mood: "wink",
    targetSelector: '[data-tour="review"]',
    preferSide: "right",
    highlightRadius: 999,
  },
  {
    id: "exams",
    title: "Luyện thi JLPT",
    text: "Muốn thử sức thì ghé Luyện thi JLPT nhé, có đề bấm giờ và chấm điểm chi tiết từng phần.",
    audio: "/audio/puku-tour/step-4.mp3",
    mood: "happy",
    targetSelector: '[data-tour="exams"]',
    preferSide: "right",
    highlightRadius: 999,
  },
  {
    id: "progress",
    title: "Bảng tiến độ",
    text: "Còn đây là Tiến độ, nơi lưu chuỗi ngày học và số từ vựng bạn đã chinh phục mỗi ngày.",
    audio: "/audio/puku-tour/step-5.mp3",
    mood: "excited",
    targetSelector: '[data-tour="progress"]',
    preferSide: "right",
    highlightRadius: 999,
  },
  {
    id: "login",
    title: "Đăng nhập để lưu hành trình",
    text: "Cuối cùng, bấm Đăng nhập bằng Google để lưu sổ tay và đồng bộ hành trình học cùng Puku nhé!",
    audio: "/audio/puku-tour/step-6.mp3",
    mood: "wink",
    targetSelector: '[data-tour="login"]',
    preferSide: "bottom",
    highlightRadius: 999,
  },
];

type RectBox = { left: number; top: number; width: number; height: number };

interface LayoutPos {
  orbX: number;
  orbY: number;
  orbSize: number;
  bubbleX: number;
  bubbleY: number;
  spotlight: RectBox | null;
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

function computeLayout(step: TourStep, targetEl: HTMLElement | null): LayoutPos {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const bubbleW = Math.min(388, vw - 28);
  const bubbleH = 260;
  const margin = 22;

  // Bước 0: Puku lớn nổi bật ở giữa màn hình
  if (!step.targetSelector || !targetEl) {
    const orbSize = vw < 640 ? 112 : 140;
    const orbX = Math.round(vw / 2 - orbSize / 2);
    const orbY = Math.round(Math.max(76, vh * 0.34 - orbSize / 2));
    const bubbleX = Math.round(clamp(vw / 2 - bubbleW / 2, margin, vw - bubbleW - margin));
    const bubbleY = Math.round(clamp(orbY + orbSize + 20, margin, vh - bubbleH - margin));
    return { orbX, orbY, orbSize, bubbleX, bubbleY, spotlight: null };
  }

  const r = targetEl.getBoundingClientRect();
  const pad = 6;
  const spotlight: RectBox = {
    left: Math.round(r.left - pad),
    top: Math.round(r.top - pad),
    width: Math.round(r.width + pad * 2),
    height: Math.round(r.height + pad * 2),
  };

  const orbSize = vw < 640 ? 60 : 72;
  const gap = 16;

  // Đặt Puku sát cạnh nút đang giới thiệu và đặt bong bóng chat ngay bên cạnh Puku
  if (step.preferSide === "right" && r.right + gap + orbSize + gap + bubbleW < vw - margin) {
    const orbX = Math.round(r.right + gap);
    const orbY = Math.round(clamp(r.top + r.height / 2 - orbSize / 2, margin, vh - orbSize - margin));
    const bubbleX = Math.round(orbX + orbSize + 14);
    const bubbleY = Math.round(clamp(orbY - 22, margin, vh - bubbleH - margin));
    return { orbX, orbY, orbSize, bubbleX, bubbleY, spotlight };
  }

  if (step.preferSide === "left" && r.left - gap - orbSize - 14 - bubbleW > margin) {
    const orbX = Math.round(r.left - gap - orbSize);
    const orbY = Math.round(clamp(r.top + r.height / 2 - orbSize / 2, margin + 8, vh - orbSize - margin));
    const bubbleX = Math.round(orbX - 14 - bubbleW);
    const bubbleY = Math.round(clamp(orbY - 12, margin + 8, vh - bubbleH - margin));
    return { orbX, orbY, orbSize, bubbleX, bubbleY, spotlight };
  }

  // Fallback gọn cho nút sát mép phải trên (như nút Đăng nhập) hoặc màn hình nhỏ
  const placeBelow = r.bottom + gap + orbSize + bubbleH < vh - margin;
  const orbX = Math.round(clamp(r.left + r.width / 2 - orbSize / 2, margin, vw - orbSize - margin));
  const orbY = Math.round(
    placeBelow ? r.bottom + gap : clamp(r.top - gap - orbSize, margin, vh - orbSize - bubbleH - 24),
  );
  const bubbleX = Math.round(clamp(orbX + orbSize / 2 - bubbleW / 2, margin, vw - bubbleW - margin));
  const bubbleY = Math.round(
    placeBelow
      ? clamp(orbY + orbSize + 12, margin, vh - bubbleH - margin)
      : clamp(orbY + orbSize + 12, margin, vh - bubbleH - margin),
  );
  return { orbX, orbY, orbSize, bubbleX, bubbleY, spotlight };
}

export interface PukuOnboardingTourProps {
  open: boolean;
  isLoggedIn: boolean;
  onFinish: () => void;
  onGoLogin: () => void;
}

export const PukuOnboardingTour: React.FC<PukuOnboardingTourProps> = ({
  open,
  isLoggedIn,
  onFinish,
  onGoLogin,
}) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [docking, setDocking] = useState(false);
  const [layout, setLayout] = useState<LayoutPos | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const simTimerRef = useRef<number | null>(null);
  const dockTimerRef = useRef<number | null>(null);

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  // Reset về bước 0 mỗi khi mở lại tour
  useEffect(() => {
    if (open) {
      if (dockTimerRef.current) {
        window.clearTimeout(dockTimerRef.current);
        dockTimerRef.current = null;
      }
      setDocking(false);
      setStepIndex(0);
      setAutoplayBlocked(false);
    }
  }, [open]);

  const stopAudio = useCallback(() => {
    if (simTimerRef.current) {
      window.clearTimeout(simTimerRef.current);
      simTimerRef.current = null;
    }
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setSpeaking(false);
  }, []);

  const playStepAudio = useCallback(
    (src: string, isMuted: boolean) => {
      stopAudio();
      if (isMuted) {
        // Khi tắt tiếng vẫn rung nhẹ 2.4s để Puku sống động
        setSpeaking(true);
        simTimerRef.current = window.setTimeout(() => setSpeaking(false), 2400);
        return;
      }
      let audio = audioRef.current;
      if (!audio) {
        audio = new Audio();
        audioRef.current = audio;
      }
      audio.src = src;
      audio.onplay = () => {
        setAutoplayBlocked(false);
        setSpeaking(true);
      };
      audio.onended = () => setSpeaking(false);
      audio.onerror = () => setSpeaking(false);
      void audio.play().catch(() => {
        // Trình duyệt chặn tự phát trước tương tác đầu tiên -> rung minh họa & hiện nút Bật tiếng
        setAutoplayBlocked(true);
        setSpeaking(true);
        simTimerRef.current = window.setTimeout(() => setSpeaking(false), 2800);
      });
    },
    [stopAudio],
  );

  // Phát thoại mỗi khi đổi bước hoặc mở tour
  useEffect(() => {
    if (!open) {
      stopAudio();
      return;
    }
    playStepAudio(step.audio, muted);
    return () => stopAudio();
  }, [open, step.audio, muted, playStepAudio, stopAudio]);

  // Dọn audio & timer khi unmount
  useEffect(
    () => () => {
      stopAudio();
      if (dockTimerRef.current) window.clearTimeout(dockTimerRef.current);
    },
    [stopAudio],
  );

  // Tìm phần tử đích, cuộn gọn vào khung nhìn và tính vị trí cho Puku + spotlight + bong bóng chat
  const syncPosition = useCallback(() => {
    if (!open || docking) return;
    let targetEl: HTMLElement | null = null;
    if (step.targetSelector) {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(step.targetSelector));
      targetEl = candidates.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }) ?? null;
    }
    setLayout(computeLayout(step, targetEl));
  }, [open, docking, step]);

  useLayoutEffect(() => {
    if (!open || docking) return;
    if (step.targetSelector) {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>(step.targetSelector));
      const target = candidates.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      if (target) {
        const r = target.getBoundingClientRect();
        const outside = r.top < 78 || r.bottom > window.innerHeight - 36;
        if (outside) {
          target.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }
    }
    syncPosition();
    const t1 = window.setTimeout(syncPosition, 160);
    const t2 = window.setTimeout(syncPosition, 420);
    window.addEventListener("resize", syncPosition);
    window.addEventListener("scroll", syncPosition, true);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", syncPosition);
      window.removeEventListener("scroll", syncPosition, true);
    };
  }, [open, docking, step.targetSelector, syncPosition]);

  // Bay mượt Puku về đúng góc dưới-phải của nút chatbot rồi mới bàn giao cho PukuChat
  const handleClose = useCallback(() => {
    if (docking) return;
    stopAudio();
    if (typeof window === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onFinish();
      return;
    }
    const dockSize = 64;
    const dockX = Math.round(window.innerWidth - 16 - dockSize);
    const dockY = Math.round(window.innerHeight - 18 - dockSize);
    setDocking(true);
    setLayout((prev) => ({
      orbX: dockX,
      orbY: dockY,
      orbSize: dockSize,
      bubbleX: prev?.bubbleX ?? dockX - 360,
      bubbleY: prev?.bubbleY ?? dockY - 140,
      spotlight: null,
    }));
    dockTimerRef.current = window.setTimeout(() => {
      dockTimerRef.current = null;
      onFinish();
    }, 640);
  }, [docking, onFinish, stopAudio]);

  const handleNext = useCallback(() => {
    if (docking) return;
    if (isLast) {
      if (isLoggedIn) handleClose();
      else {
        stopAudio();
        onGoLogin();
      }
    } else {
      setStepIndex((i) => Math.min(TOUR_STEPS.length - 1, i + 1));
    }
  }, [docking, handleClose, isLast, isLoggedIn, onGoLogin, stopAudio]);

  const handlePrev = useCallback(() => {
    if (docking) return;
    setStepIndex((i) => Math.max(0, i - 1));
  }, [docking]);

  // Phím tắt Esc / mũi tên trái phải
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        handleClose();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        handleNext();
      } else if (event.key === "ArrowLeft" && !isFirst) {
        event.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, handleClose, handleNext, handlePrev, isFirst]);

  if (!open || !layout || typeof document === "undefined") return null;

  const currentMood: PukuMood = docking ? "happy" : speaking && step.mood === "idle" ? "speaking" : step.mood;
  const eyeScale = layout.orbSize >= 110 ? 1.85 : layout.orbSize <= 66 ? 1 : 1.08;

  return createPortal(
    <div data-glass-skip="" role="dialog" aria-modal="true" aria-label="Hướng dẫn giới thiệu cùng Puku">
      {/* Lớp nền dịu khi chưa có spotlight (bước 0 giữa màn hình) */}
      {!docking && !layout.spotlight && (
        <div
          className="kotoba-animate-backdrop fixed inset-0 z-[91] bg-slate-950/38 dark:bg-black/62 backdrop-blur-[3px]"
          onClick={handleClose}
        />
      )}

      {/* Khung bôi sáng (spotlight) ôm quanh từng nút chức năng */}
      {!docking && layout.spotlight && (
        <>
          <div className="fixed inset-0 z-[91]" onClick={handleClose} aria-hidden="true" />
          <div
            aria-hidden="true"
            className="puku-tour-spotlight"
            style={{
              left: layout.spotlight.left,
              top: layout.spotlight.top,
              width: layout.spotlight.width,
              height: layout.spotlight.height,
              borderRadius: step.highlightRadius ?? 20,
            }}
          />
        </>
      )}

      {/* Bong bóng Puku bay tới từng vị trí & hạ cánh về góc chatbot khi hoàn tất */}
      <div
        className="puku-tour-orb-wrap"
        style={{
          transform: `translate3d(${layout.orbX}px, ${layout.orbY}px, 0)`,
        }}
      >
        <div
          className={`puku-tour-orb${speaking && !docking ? " is-speaking" : ""}`}
          style={{ width: layout.orbSize, height: layout.orbSize }}
        >
          <span className="puku-voice-ring" aria-hidden="true" />
          <span className="puku-voice-ring r2" aria-hidden="true" />
          <PukuEyes mood={currentMood} scale={eyeScale} />
        </div>
      </div>

      {/* Bong bóng chat hướng dẫn ngay cạnh Puku (ẩn mượt khi Puku bay về góc) */}
      <div
        className={`puku-tour-bubble-wrap${docking ? " opacity-0 pointer-events-none" : ""}`}
        style={{
          transform: `translate3d(${layout.bubbleX}px, ${layout.bubbleY}px, 0)`,
          transition: docking
            ? "opacity 180ms ease-out"
            : "transform 560ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out",
        }}
      >
        <div className="kotoba-glass-modal puku-tour-bubble flex flex-col gap-3 text-fg">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-brand-tint text-on-brand-tint text-xs font-bold">
                <Sparkles className="w-3 h-3" />
                Puku · {stepIndex + 1}/{TOUR_STEPS.length}
              </span>
              {speaking && (
                <span className="kotoba-eq text-brand-ink" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <IconButton
                size="sm"
                ariaLabel={muted ? "Bật giọng Puku" : "Tắt giọng Puku"}
                icon={muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                onClick={() => {
                  if (autoplayBlocked && !muted) {
                    playStepAudio(step.audio, false);
                  } else {
                    setMuted((m) => !m);
                  }
                }}
              />
              <IconButton size="sm" ariaLabel="Bỏ qua hướng dẫn" icon={<X className="w-4 h-4" />} onClick={handleClose} />
            </div>
          </div>

          <div key={step.id} className="kotoba-sub-enter flex flex-col gap-1">
            <h3 className="text-base font-bold text-ink">{step.title}</h3>
            <p className="text-sm font-medium text-fg leading-relaxed">{step.text}</p>
          </div>

          {autoplayBlocked && !muted && (
            <button
              type="button"
              onClick={() => playStepAudio(step.audio, false)}
              className="self-start inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/15 text-sky-800 dark:text-sky-200 text-xs font-bold cursor-pointer hover:bg-sky-500/25 transition-colors"
            >
              <Volume2 className="w-3.5 h-3.5" /> Nghe giọng Puku
            </button>
          )}

          {/* Thanh chấm tiến độ + nút điều hướng */}
          <div className="flex items-center justify-between gap-2 flex-wrap pt-1">
            <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
              {TOUR_STEPS.map((s, i) => (
                <span
                  key={s.id}
                  className={`h-1.5 rounded-full transition-all duration-200 ${
                    i === stepIndex ? "w-5 bg-brand" : i < stepIndex ? "w-1.5 bg-brand/55" : "w-1.5 bg-line"
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 ml-auto">
              {isFirst ? (
                <Button size="sm" variant="ghost" onClick={handleClose}>
                  Bỏ qua
                </Button>
              ) : (
                <IconButton
                  size="sm"
                  ariaLabel="Bước trước"
                  icon={<ArrowLeft className="w-4 h-4" />}
                  onClick={handlePrev}
                />
              )}

              {isLast && !isLoggedIn ? (
                <>
                  <Button size="sm" variant="ghost" onClick={handleClose}>
                    Để sau
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    iconLeft={<LogIn className="w-3.5 h-3.5" />}
                    onClick={handleNext}
                  >
                    Đăng nhập ngay
                  </Button>
                </>
              ) : (
                <Button
                  size="sm"
                  variant="primary"
                  iconRight={<ArrowRight className="w-3.5 h-3.5" />}
                  onClick={handleNext}
                >
                  {isFirst ? "Bắt đầu" : isLast ? "Hoàn tất" : "Tiếp"}
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
