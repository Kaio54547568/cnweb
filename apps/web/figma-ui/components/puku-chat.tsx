import { ArrowUp, X } from "lucide-react";
import { useEffect, useReducer, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import dynamic from "next/dynamic";
import { GlassLayer, type GlassOptics } from "@/components/liquid-glass";
import type { PukuContext, PukuReply, PukuRequest, PukuTurn } from "../../../../packages/shared/puku";
import { ApiError, api, errorMessage } from "../lib/api";
import { pukuComposer } from "../lib/puku-composer";
import { GlassPanel } from "./GlassPanel";
import { PukuEyes, type PukuMood } from "./kotoba-visuals";

export interface PukuTarget {
  context: PukuContext;
  label: string;
  question: string;
}

const suggestions = ["Làm sao để lưu từ vào Sổ tay?", "Làm sao để nghe lại một câu?"];
const signedInSuggestions = [...suggestions, "Gợi ý anime để luyện shadowing"];
const Markdown = dynamic(() => import("react-markdown"));
const answerElements = ["p", "strong", "em", "h3", "ul", "ol", "li", "br", "code"];
const pukuGlassOptics: GlassOptics = {
  shadow: 0.32,
  shadowOffset: 0.55,
  frostMix: 0.85,
  saturation: 1.38,
  borderColor: "#ffffff",
  borderAlpha: 0.58,
  dark: { tint: 0.24, tintColor: "#46526d", borderColor: "#dce8ff", borderAlpha: 0.5 },
};

const IDLE_EMOTES: readonly PukuMood[] = ["wink", "happy", "excited", "curious"];

interface PukuChatProps {
  open: boolean;
  target: PukuTarget | null;
  signedIn: boolean;
  onOpen: () => void;
  onClose: () => void;
  onLogin: () => void;
}

export function PukuChat({ open, target, signedIn, onOpen, onClose, onLogin }: PukuChatProps) {
  const launcher = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);
  const [threadMood, setThreadMood] = useState<PukuMood>("idle");
  const [idleEmote, setIdleEmote] = useState<PukuMood>("idle");
  const [phase, setPhase] = useState<"closed" | "open" | "closing">(open ? "open" : "closed");
  const closeTimer = useRef<number | null>(null);
  const context = target?.context;
  const threadKey = [context?.episodeId, context?.cueId, context?.term].join(":");

  // Quả cầu phóng mượt lên thành khung chat khi mở và thu gọn ngược lại thành quả cầu khi đóng
  useEffect(() => {
    if (closeTimer.current) {
      window.clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    if (open) {
      setPhase("open");
    } else {
      setPhase((prev) => {
        if (prev === "closed") return "closed";
        closeTimer.current = window.setTimeout(() => {
          closeTimer.current = null;
          setPhase("closed");
        }, 240);
        return "closing";
      });
    }
    return () => {
      if (closeTimer.current) window.clearTimeout(closeTimer.current);
    };
  }, [open]);

  // Khi đang idle, Puku thi thoảng biểu cảm vui, nháy mắt, >< hoặc tò mò cho sinh động
  useEffect(() => {
    if (hovered || threadMood !== "idle") {
      setIdleEmote("idle");
      return;
    }
    let emoteTimer: number | null = null;
    let resetTimer: number | null = null;
    let step = 0;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const scheduleNext = () => {
      const waitMs = 5200 + ((step * 1700) % 3600);
      emoteTimer = window.setTimeout(() => {
        setIdleEmote(IDLE_EMOTES[step % IDLE_EMOTES.length]);
        step += 1;
        resetTimer = window.setTimeout(() => {
          setIdleEmote("idle");
          scheduleNext();
        }, 2300);
      }, waitMs);
    };

    const syncActivity = () => {
      if (emoteTimer !== null) window.clearTimeout(emoteTimer);
      if (resetTimer !== null) window.clearTimeout(resetTimer);
      setIdleEmote("idle");
      if (!document.hidden && !reducedMotion.matches) scheduleNext();
    };
    syncActivity();
    document.addEventListener("visibilitychange", syncActivity);
    reducedMotion.addEventListener("change", syncActivity);
    return () => {
      document.removeEventListener("visibilitychange", syncActivity);
      reducedMotion.removeEventListener("change", syncActivity);
      if (emoteTimer !== null) window.clearTimeout(emoteTimer);
      if (resetTimer !== null) window.clearTimeout(resetTimer);
    };
  }, [hovered, threadMood]);

  const activeMood: PukuMood = threadMood !== "idle" ? threadMood : hovered ? "curious" : idleEmote;

  function close() {
    onClose();
    window.setTimeout(() => launcher.current?.focus(), 250);
  }

  return (
    <div className="puku-dock" data-open={open ? "true" : "false"}>
      <PukuThread
        key={threadKey}
        open={open}
        phase={phase}
        idleMood={idleEmote}
        target={target}
        signedIn={signedIn}
        onClose={close}
        onLogin={onLogin}
        onMoodChange={setThreadMood}
      />
      <button
        type="button"
        ref={launcher}
        className={`puku-launcher${open ? " is-expanded" : ""}`}
        data-glass-host=""
        title="Hỏi Puku"
        aria-label="Hỏi Puku"
        aria-expanded={open}
        aria-controls="puku-dialog"
        tabIndex={open ? -1 : 0}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onClick={open ? close : onOpen}
      >
        <GlassLayer material="clear" tint={0.22} blur={6.5} except=".puku-dock" optics={pukuGlassOptics} />
        <PukuEyes mood={activeMood} />
      </button>
    </div>
  );
}

function PukuThread({
  open,
  phase,
  idleMood,
  target,
  signedIn,
  onClose,
  onLogin,
  onMoodChange,
}: Omit<PukuChatProps, "onOpen"> & {
  phase: "closed" | "open" | "closing";
  idleMood: PukuMood;
  onMoodChange: (mood: PukuMood) => void;
}) {
  const [messages, setMessages] = useState<PukuTurn[]>([]);
  const [{ draft, pending, failed }, dispatch] = useReducer(pukuComposer, { draft: target?.question ?? "" });
  const [happy, setHappy] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const happyTimer = useRef<number | null>(null);

  const mood: PukuMood = pending ? "thinking" : happy ? "happy" : "idle";
  useEffect(() => {
    onMoodChange(mood);
  }, [mood, onMoodChange]);
  useEffect(() => () => {
    if (happyTimer.current) window.clearTimeout(happyTimer.current);
  }, []);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const log = transcript.current;
    if (open && log) log.scrollTop = log.scrollHeight;
  }, [open, messages, pending, failed]);

  async function send(value?: string) {
    const text = (value ?? draft).trim();
    if (!text || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const turn: PukuTurn = { role: "user", text };
    const body: PukuRequest = { messages: [...messages.slice(-6), turn], context: target?.context };
    dispatch({ type: "send", text, fromDraft: value === undefined });
    try {
      const { answer } = await api<PukuReply>("/puku", { method: "POST", body, signal: controller.signal });
      if (controller.signal.aborted) return;
      dispatch({ type: "answered" });
      setMessages((previous) => [...previous, turn, { role: "assistant", text: answer }]);
      setHappy(true);
      if (happyTimer.current) window.clearTimeout(happyTimer.current);
      happyTimer.current = window.setTimeout(() => setHappy(false), 3200);
    } catch (failure) {
      if (controller.signal.aborted) return;
      const code = failure instanceof ApiError ? failure.code : undefined;
      const reason = code === "PUKU_NOT_CONFIGURED"
        ? "Puku AI chưa được cấu hình. Bạn vẫn có thể hỏi về các thao tác cơ bản."
        : code === "PUKU_EMPTY"
          ? "Puku chưa có câu trả lời. Bạn thử diễn đạt lại câu hỏi nhé."
          : errorMessage(failure);
      dispatch({ type: "failed", reason });
    } finally {
      request.current = null;
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send();
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation();
    if (event.key === "Escape") onClose();
  }

  return (
    <div hidden={phase === "closed"} data-phase={phase} data-glass-skip="" className="puku-window">
      <GlassPanel variant="elevated" radius={26} className="puku-panel" id="puku-dialog" display="flex"
        role="dialog" aria-labelledby="puku-title" onKeyDown={handleKey}>
        <header className="puku-header">
          <span className="puku-avatar"><PukuEyes mood={mood !== "idle" ? mood : idleMood} scale={0.78} /></span>
          <h2 id="puku-title">Puku <small>Trợ lý Kotoba</small></h2>
          <button type="button" className="puku-icon" aria-label="Đóng Puku" onClick={onClose}><X size={19} /></button>
        </header>
        <div ref={transcript} className="puku-log" role="log" aria-label="Hội thoại với Puku">
          <p className="puku-message puku-assistant">
            Chào bạn, mình là Puku! Bạn muốn hỏi cách dùng Kotoba hay giải thích một từ tiếng Nhật?
          </p>
          {!target && messages.length === 0 && !pending && (
            <div className="puku-suggestions">
              {(signedIn ? signedInSuggestions : suggestions).map((question) => <button type="button" key={question} onClick={() => void send(question)}>{question}</button>)}
            </div>
          )}
          {messages.map(({ role, text }, index) => role === "assistant" ? (
            <div key={index} className="puku-message puku-assistant puku-answer">
              <Markdown allowedElements={answerElements} skipHtml unwrapDisallowed>{text}</Markdown>
            </div>
          ) : (
            <p key={index} className="puku-message puku-user">{text}</p>
          ))}
          {pending && <>
            <p className="puku-message puku-user">{pending}</p>
            <p className="puku-message puku-assistant" role="status">Puku đang trả lời…</p>
          </>}
          {failed && <>
            <p className="puku-message puku-user">{failed.text}</p>
            <p className="puku-error" role="alert">{failed.reason}</p>
            <div className="puku-suggestions">
              <button type="button" onClick={() => {
                input.current?.focus();
                void send(failed.text);
              }}>Thử lại</button>
            </div>
          </>}
        </div>
        <div className="puku-composer">
          {target && <div className="puku-context" title={target.label}>{target.label}</div>}
          {!signedIn && (
            <p className="puku-access"><button type="button" onClick={onLogin}>Đăng nhập</button> để hỏi AI về từ vựng và phụ đề.</p>
          )}
          <form onSubmit={submit} className="puku-form">
            <textarea
              ref={input}
              rows={2}
              maxLength={600}
              aria-label="Câu hỏi cho Puku"
              placeholder="Hỏi Puku…"
              value={draft}
              onChange={(event) => dispatch({ type: "edit", value: event.target.value })}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send();
                }
              }}
            />
            <button type="submit" className="puku-send" aria-label="Gửi câu hỏi" disabled={!draft.trim() || Boolean(pending)}><ArrowUp size={19} /></button>
          </form>
        </div>
      </GlassPanel>
    </div>
  );
}
