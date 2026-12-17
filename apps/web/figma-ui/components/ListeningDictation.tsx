import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, CornerDownLeft, Eye, Keyboard, Pause, Play, RotateCcw, Settings, Zap } from "lucide-react";
import {
  dictationBlanks,
  dictationBlankState,
  dictationCharacters,
  dictationPieces,
  dictationProgress,
  dictationReading,
  dictationRuby,
  type DictationLevel,
  type DictationRubyPart,
} from "../lib/listening-dictation";

export type DictationDifficulty = DictationLevel;

const levels: [DictationDifficulty, string][] = [["easy", "Dễ"], ["normal", "Thường"], ["hard", "Khó"]];

function Ruby({ parts }: { parts: readonly DictationRubyPart[] }) {
  return <>{parts.map((part, index) => part.furigana
    ? <ruby key={index}>{part.text}<rt>{part.furigana}</rt></ruby>
    : <Fragment key={index}>{part.text}</Fragment>)}</>;
}

/**
 * Listening practice. Answers are judged while typing and never disclosed by Enter:
 * the sentence is finished only when every hidden word is typed correctly or opened with its eye button.
 */
export function ListeningDictation({
  cueId, original, ruby, number, total, difficulty, onDifficulty, playable, playing, rate, onRate, onPrevious, onReplay, onPlayPause, onNext, onSettings, onHelp,
}: {
  cueId: string;
  original: string;
  ruby?: readonly { kanji: string; furigana?: string }[];
  number: number;
  total: number;
  difficulty: DictationDifficulty;
  onDifficulty: (level: DictationDifficulty) => void;
  playable: boolean;
  playing: boolean;
  rate: number;
  onRate: () => void;
  onPrevious?: () => void;
  onReplay: () => void;
  onPlayPause: () => void;
  onNext?: () => void;
  onSettings: () => void;
  onHelp: () => void;
}) {
  const inputId = useId();
  const infoId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const pieces = useMemo(() => dictationPieces(original), [original]);
  const rubyParts = useMemo(() => dictationRuby(original, pieces, ruby), [original, pieces, ruby]);
  const readings = useMemo(() => rubyParts.map(dictationReading), [rubyParts]);
  const cloze = difficulty !== "hard";
  const blanks = useMemo(() => dictationBlanks(pieces, difficulty, cueId), [pieces, difficulty, cueId]);
  const targets = useMemo(() => cloze ? [...blanks] : pieces.flatMap((piece, index) => piece.word ? [index] : []), [cloze, blanks, pieces]);

  const [answer, setAnswer] = useState("");
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [composing, setComposing] = useState(false);
  const [nudge, setNudge] = useState(0);

  const stateOf = (index: number) => revealed.has(index) ? "shown" as const
    : dictationBlankState(pieces[index].text, readings[index], typed[index] ?? "");
  const resolved = (index: number) => { const state = stateOf(index); return state === "shown" || state === "right"; };
  const progress = cloze ? undefined : dictationProgress(targets.map(index => [pieces[index].text, readings[index]]), answer);
  const allRevealed = targets.every(index => revealed.has(index));
  const complete = cloze ? targets.length > 0 && targets.every(resolved) : allRevealed || !!progress?.complete;
  const remaining = cloze ? targets.filter(index => !resolved(index)).length : 0;
  const score = !complete || !targets.length ? undefined : cloze
    ? Math.round(100 * targets.filter(index => stateOf(index) === "right").length / targets.length)
    : allRevealed && !progress?.complete ? 0 : Math.round(100 * targets.filter(index => !revealed.has(index)).length / targets.length);

  const blankInputs = () => Array.from(formRef.current?.querySelectorAll<HTMLInputElement>("input.dictation-blank") ?? []);
  const focusNextOpen = (after = -1) => {
    const inputs = blankInputs();
    (inputs.find(input => Number(input.dataset.index) > after) ?? inputs[0])?.focus({ preventScroll: true });
  };

  // Start typing straight away when a sentence opens, unless the learner is busy elsewhere on the page.
  useEffect(() => {
    const active = document.activeElement;
    if (!active || active === document.body) {
      if (cloze) focusNextOpen();
      else formRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // When the sentence is done, keep focus in the card so Enter goes on and Space still plays.
  useEffect(() => {
    if (complete && formRef.current && !formRef.current.contains(document.activeElement)) formRef.current.focus({ preventScroll: true });
    else if (complete && document.activeElement instanceof HTMLInputElement) formRef.current?.focus({ preventScroll: true });
  }, [complete]);

  const updateBlank = (index: number, value: string, settled: boolean) => {
    setTyped(old => ({ ...old, [index]: value }));
    if (settled && dictationBlankState(pieces[index].text, readings[index], value) === "right") {
      requestAnimationFrame(() => focusNextOpen(index));
    }
  };
  const reveal = (index: number) => {
    setRevealed(old => old.has(index) ? old : new Set([...old, index]));
    if (cloze) requestAnimationFrame(() => focusNextOpen(index));
  };
  const submit = () => {
    if (complete) { onNext?.(); return; }
    setNudge(value => value + 1);
    if (cloze) {
      const firstOpen = blankInputs().find(input => !resolved(Number(input.dataset.index)));
      firstOpen?.focus({ preventScroll: true });
    }
  };
  const onKey = (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing || composing) return;
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(); return; }
    // Space on an empty field plays or pauses instead of typing a blank.
    if (event.key === " " && !event.currentTarget.value) { event.preventDefault(); onPlayPause(); }
  };

  const status = complete
    ? `Hoàn thành · ${score}%${score === 100 ? " · Chính xác!" : ""}`
    : cloze
      ? `Còn ${remaining} ô chưa đúng`
      : progress && progress.matched > 0
        ? `Đúng ${progress.matched}/${progress.total} từ${progress.wrong ? " · phần sau đang sai" : ""}`
        : progress?.wrong ? "Từ đầu tiên chưa đúng" : `Câu có ${targets.length} từ`;

  return (
    <section aria-label="Luyện nghe chép chính tả" className="tv-dictation" data-glass-skip="">
      <header className="dictation-header">
        <div>
          <h2>Luyện nghe</h2>
          <p>Câu {number}/{total}</p>
        </div>
        <div className="dictation-levels" role="group" aria-label="Độ khó">
          {levels.map(([value, label]) => (
            <button key={value} type="button" aria-pressed={difficulty === value} onClick={() => onDifficulty(value)}>{label}</button>
          ))}
        </div>
      </header>
      <div className="dictation-transport" role="group" aria-label="Điều khiển luyện nghe">
        <button type="button" title="Câu trước (←)" aria-label="Câu trước" onClick={onPrevious} disabled={!onPrevious || !playable}><ChevronLeft /></button>
        <button type="button" title="Nghe lại (R)" aria-label="Nghe lại câu" onClick={onReplay} disabled={!playable}><RotateCcw /></button>
        <button type="button" title={playing ? "Tạm dừng (Space)" : "Phát câu (Space)"} aria-label={playing ? "Tạm dừng" : "Phát câu"} onClick={onPlayPause} disabled={!playable}>{playing ? <Pause /> : <Play />}</button>
        <button type="button" title="Bỏ qua, sang câu sau (→)" aria-label="Câu sau" onClick={onNext} disabled={!onNext || !playable}><ChevronRight /></button>
        <span className="dictation-spacer" />
        <button type="button" title="Đổi tốc độ ([ hoặc ])" aria-label={`Đổi tốc độ, hiện tại ${rate}x`} onClick={onRate} disabled={!playable}><Zap />{rate}x</button>
        <button type="button" title="Cài đặt" aria-label="Cài đặt luyện nghe" onClick={onSettings}><Settings /></button>
      </div>
      {!playable && <p className="dictation-note" role="status">Điều khiển phát sẽ khả dụng khi tải xong video.</p>}

      <form
        ref={formRef}
        tabIndex={-1}
        className="dictation-card"
        data-complete={complete || undefined}
        onSubmit={(event) => { event.preventDefault(); submit(); }}
        onKeyDown={(event) => {
          if (event.target === event.currentTarget && event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); submit(); }
        }}
      >
        <label className="dictation-label" htmlFor={cloze ? undefined : inputId}>Gõ những gì bạn nghe được:</label>

        {cloze ? (
          <div className="dictation-cloze" lang="ja" aria-describedby={infoId}>
            {pieces.map((piece, index) => {
              if (!piece.word) return <span key={index} className="dictation-punct">{piece.text}</span>;
              if (!blanks.has(index)) return <span key={index} className="dictation-chip"><Ruby parts={rubyParts[index]} /></span>;
              const kana = dictationCharacters(readings[index]).length;
              const state = stateOf(index);
              const showWrong = !composing && (state === "wrong" || (nudge > 0 && state !== "right"));
              const blankNumber = targets.indexOf(index) + 1;
              return (
                <span key={index} className="dictation-slot" data-state={state === "shown" || state === "right" ? state : showWrong ? "wrong" : undefined}>
                  <button
                    type="button"
                    className="dictation-eye"
                    aria-label={`Hiện từ ${blankNumber}`}
                    title={state === "shown" ? "Từ đã được mở (không tính điểm)" : "Hiện từ này"}
                    aria-pressed={state === "shown"}
                    disabled={state === "shown" || state === "right"}
                    onClick={() => reveal(index)}
                  >
                    <Eye aria-hidden="true" />
                  </button>
                  <span className="dictation-count" aria-hidden="true">
                    {Array.from({ length: Math.min(kana, 10) }, (_, dot) => <i key={dot} />)}
                  </span>
                  {state === "shown" || state === "right" ? (
                    <span className={`dictation-chip ${state === "shown" ? "revealed" : "correct"}`} aria-label={state === "shown" ? `Từ ${blankNumber} đã mở` : `Từ ${blankNumber} đúng`}>
                      <Ruby parts={rubyParts[index]} />
                    </span>
                  ) : (
                    <input
                      className="dictation-blank"
                      data-index={index}
                      aria-label={`Ô trống ${blankNumber}, ${kana} chữ kana`}
                      aria-invalid={showWrong || undefined}
                      title={`${kana} chữ kana`}
                      lang="ja"
                      autoComplete="off"
                      spellCheck={false}
                      size={1}
                      maxLength={40}
                      style={{ width: `${Math.min(10, Math.max(2.4, kana * 0.9 + 0.6, Array.from(typed[index] ?? "").length * 0.95 + 0.8))}em` }}
                      value={typed[index] ?? ""}
                      onChange={(event) => updateBlank(index, event.target.value, !(event.nativeEvent as InputEvent).isComposing)}
                      onCompositionStart={() => setComposing(true)}
                      onCompositionEnd={(event) => { setComposing(false); updateBlank(index, event.currentTarget.value, true); }}
                      onKeyDown={onKey}
                    />
                  )}
                </span>
              );
            })}
          </div>
        ) : (
          <>
            <textarea
              id={inputId}
              aria-describedby={infoId}
              aria-invalid={(!composing && progress?.wrong) || (nudge > 0 && !complete) || undefined}
              className={!composing && progress?.wrong ? "wrong" : complete ? "right" : undefined}
              lang="ja"
              spellCheck={false}
              autoComplete="off"
              value={answer}
              onChange={(event) => setAnswer(event.target.value)}
              onCompositionStart={() => setComposing(true)}
              onCompositionEnd={() => setComposing(false)}
              placeholder="Gõ cả câu bạn nghe được…"
              maxLength={400}
              readOnly={complete}
              onKeyDown={onKey}
            />
            <div className="dictation-meter" aria-hidden="true">
              <span style={{ width: `${progress && progress.total ? 100 * (complete ? 1 : progress.matched / progress.total) : 0}%` }} />
            </div>
            <div className="dictation-words" role="group" aria-label="Gợi ý từ">
              {pieces.map((piece, index) => {
                if (!piece.word) return <span key={index} className="dictation-punct" lang="ja">{piece.text}</span>;
                const isRevealed = revealed.has(index);
                const wordNumber = targets.indexOf(index) + 1;
                return (
                  <span className="dictation-slot" key={index}>
                    <button
                      type="button"
                      className="dictation-eye"
                      aria-label={`Hiện từ ${wordNumber}, ${piece.length} ký tự`}
                      aria-pressed={isRevealed}
                      disabled={complete || isRevealed}
                      title={isRevealed ? "Từ đã được mở (không tính điểm)" : `Hiện từ ${wordNumber}`}
                      onClick={() => reveal(index)}
                    >
                      <Eye aria-hidden="true" />
                    </button>
                    <span className={`dictation-chip${isRevealed || complete ? " revealed" : " masked"}`} title={`${piece.length} ký tự`} lang="ja" aria-live="polite">
                      {isRevealed || complete ? <Ruby parts={rubyParts[index]} /> : Array.from({ length: Math.min(8, piece.length) }, (_, dot) => <i key={dot} />)}
                    </span>
                  </span>
                );
              })}
            </div>
          </>
        )}

        <p className={`dictation-status${complete ? " done" : nudge > 0 ? " pending" : ""}`} role="status" aria-live="polite">{status}</p>

        <div className="dictation-actions">
          <button type="submit" className="dictation-accent" disabled={complete && (!onNext || !playable)} title={complete ? "Sang câu tiếp (Enter)" : "Kiểm tra (Enter)"}>
            {complete ? <>Câu tiếp <ChevronRight aria-hidden="true" /></> : "Kiểm tra"}
          </button>
          <button type="button" disabled={complete || allRevealed} onClick={() => setRevealed(new Set(targets))}>Hiện tất cả</button>
        </div>

        <footer className="dictation-footer">
          <span><kbd>Space</kbd> Phát / dừng</span>
          <span><kbd><CornerDownLeft aria-hidden="true" /> Enter</kbd> {complete ? "Câu tiếp" : "Kiểm tra"}</span>
          <button type="button" className="dictation-help" title="Phím tắt" aria-label="Phím tắt luyện nghe" onClick={onHelp}><Keyboard /></button>
        </footer>
        <p id={infoId} className="dictation-note">
          {cloze
            ? "Ô đúng tự chuyển xanh, ô sai hiện đỏ. Điền đúng hết hoặc bấm mắt để mở từ mới sang được câu tiếp. Gõ kanji hay kana đều được; từ đã mở không tính điểm."
            : "Câu được so dần khi bạn gõ, gõ kanji hay kana đều được. Gõ đúng cả câu hoặc mở hết từ mới sang được câu tiếp; từ đã mở không tính điểm."}
        </p>
      </form>
    </section>
  );
}
