import { ArrowUp, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent } from "react";
import Markdown from "react-markdown";
import { GlassLayer, type GlassOptics } from "@/components/liquid-glass";
import type { PukuContext, PukuReply, PukuRequest, PukuTurn } from "../../../../packages/shared/puku";
import { ApiError, api, errorMessage } from "../lib/api";
import { GlassPanel } from "./GlassPanel";

export interface PukuTarget {
  context: PukuContext;
  label: string;
  question: string;
}

const suggestions = ["Làm sao để lưu từ vào Sổ tay?", "Làm sao để nghe lại một câu?"];
const answerElements = ["p", "strong", "em", "h3", "ul", "ol", "li", "br", "code"];
const pukuGlassOptics: GlassOptics = {
  dark: { tint: 0.28, tintColor: "#6f7a92", borderColor: "#dce8ff", borderAlpha: 0.56 },
};

function Face() {
  return <span className="puku-face" aria-hidden="true"><i /><i /></span>;
}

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
  const context = target?.context;
  const threadKey = [context?.episodeId, context?.cueId, context?.term].join(":");

  function close() {
    onClose();
    launcher.current?.focus();
  }

  return (
    <div className="puku-dock">
      <PukuThread key={threadKey} open={open} target={target} signedIn={signedIn} onClose={close} onLogin={onLogin} />
      <button
        type="button"
        ref={launcher}
        className="puku-launcher"
        data-glass-host=""
        title="Hỏi Puku"
        aria-label="Hỏi Puku"
        aria-expanded={open}
        aria-controls="puku-dialog"
        onClick={open ? close : onOpen}
      >
        <GlassLayer material="clear" tint={0.12} except=".puku-dock" optics={pukuGlassOptics} />
        <Face />
      </button>
    </div>
  );
}

function PukuThread({ open, target, signedIn, onClose, onLogin }: Omit<PukuChatProps, "onOpen">) {
  const [messages, setMessages] = useState<PukuTurn[]>([]);
  const [draft, setDraft] = useState(target?.question ?? "");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const input = useRef<HTMLTextAreaElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    const log = transcript.current;
    if (open && log) log.scrollTop = log.scrollHeight;
  }, [open, messages, pending, error]);

  async function send(value: string) {
    const text = value.trim();
    if (!text || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    const turn: PukuTurn = { role: "user", text };
    const body: PukuRequest = { messages: [...messages.slice(-6), turn], context: target?.context };
    setPending(text);
    setError("");
    setDraft("");
    try {
      const { answer } = await api<PukuReply>("/puku", { method: "POST", body, signal: controller.signal });
      setMessages((previous) => [...previous, turn, { role: "assistant", text: answer }]);
    } catch (failure) {
      if (controller.signal.aborted) return;
      if (failure instanceof ApiError && failure.code === "PUKU_NOT_CONFIGURED") {
        setError("Puku AI chưa được cấu hình. Bạn vẫn có thể hỏi về các thao tác cơ bản.");
      } else if (failure instanceof ApiError && failure.code === "PUKU_EMPTY") {
        setError("Puku chưa có câu trả lời. Bạn thử diễn đạt lại câu hỏi nhé.");
      } else {
        setError(errorMessage(failure));
      }
      setDraft(text);
    } finally {
      if (!controller.signal.aborted) setPending("");
      request.current = null;
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void send(draft);
  }

  function handleKey(event: KeyboardEvent<HTMLDivElement>) {
    event.stopPropagation();
    if (event.key === "Escape") onClose();
  }

  return (
    <div hidden={!open} className="puku-window">
      <GlassPanel variant="elevated" radius={26} className="puku-panel" id="puku-dialog" display="flex"
        role="dialog" aria-labelledby="puku-title" onKeyDown={handleKey}>
        <header className="puku-header">
          <span className="puku-avatar"><Face /></span>
          <h2 id="puku-title">Puku <small>Trợ lý Kotoba</small></h2>
          <button type="button" className="puku-icon" aria-label="Đóng Puku" onClick={onClose}><X size={19} /></button>
        </header>
        <div ref={transcript} className="puku-log" role="log" aria-label="Hội thoại với Puku">
          <p className="puku-message puku-assistant">
            Chào bạn, mình là Puku! Bạn muốn hỏi cách dùng Kotoba hay giải thích một từ tiếng Nhật?
          </p>
          {!target && messages.length === 0 && !pending && (
            <div className="puku-suggestions">
              {suggestions.map((question) => <button type="button" key={question} onClick={() => void send(question)}>{question}</button>)}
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
          {error && <p className="puku-error" role="alert">{error}</p>}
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
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void send(draft);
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
