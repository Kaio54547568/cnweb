import { Fragment, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, CornerDownLeft, Eye, Keyboard, Pause, Play, RotateCcw, Settings, Zap } from "lucide-react";
import {
  compareDictation,
  dictationBlankCorrect,
  dictationBlanks,
  dictationCharacters,
  dictationPieces,
  dictationReading,
  dictationRuby,
  type DictationLevel,
  type DictationRubyPart,
} from "../lib/listening-dictation";

export type DictationDifficulty = DictationLevel;

const levels: [DictationDifficulty, string][] = [["easy", "Dễ"], ["normal", "Thường"], ["hard", "Khó"]];
const labelByMark = { match: "Đúng", replace: "Chữ khác", miss: "Thiếu chữ", extra: "Thừa chữ" } as const;

function Ruby({ parts }: { parts: readonly DictationRubyPart[] }) {
  return <>{parts.map((part, index) => part.furigana
    ? <ruby key={index}>{part.text}<rt>{part.furigana}</rt></ruby>
    : <Fragment key={index}>{part.text}</Fragment>)}</>;
}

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
  const cloze = difficulty !== "hard";
  const blanks = useMemo(() => dictationBlanks(pieces, difficulty, cueId), [pieces, difficulty, cueId]);
  const [answer, setAnswer] = useState("");
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [checked, setChecked] = useState(false);

  const targets = cloze ? [...blanks] : pieces.flatMap((piece, index) => piece.word ? [index] : []);
  const allRevealed = targets.every(index => revealed.has(index));
  const canCheck = cloze ? targets.some(index => (typed[index] ?? "").trim()) : !!answer.trim();
  const freeResult = checked && !cloze ? compareDictation(pieces, answer, revealed) : undefined;
  const blankCorrect = (index: number) => !revealed.has(index)
    && dictationBlankCorrect(pieces[index].text, dictationReading(rubyParts[index]), typed[index] ?? "");
  const clozeScore = checked && cloze && targets.length
    ? Math.round(100 * targets.filter(blankCorrect).length / targets.length) : undefined;
  const score = freeResult?.score ?? clozeScore;

  const check = () => { if (canCheck) setChecked(true); };
  const reveal = (index: number) => setRevealed(old => old.has(index) ? old : new Set([...old, index]));
  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing || event.shiftKey) return;
    if (!cloze && !(event.ctrlKey || event.metaKey) && !checked) return;
    event.preventDefault();
    if (checked) onNext?.();
    else check();
  };
  const focusBlank = (from: number, step: 1 | -1) => {
    const inputs = Array.from(formRef.current?.querySelectorAll<HTMLInputElement>("input.dictation-blank") ?? []);
    inputs[inputs.findIndex(input => input.dataset.index === String(from)) + step]?.focus();
  };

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
        <button type="button" title="Câu sau (→)" aria-label="Câu sau" onClick={onNext} disabled={!onNext || !playable}><ChevronRight /></button>
        <span className="dictation-spacer" />
        <button type="button" title="Đổi tốc độ ([ hoặc ])" aria-label={`Đổi tốc độ, hiện tại ${rate}x`} onClick={onRate} disabled={!playable}><Zap />{rate}x</button>
        <button type="button" title="Cài đặt" aria-label="Cài đặt luyện nghe" onClick={onSettings}><Settings /></button>
      </div>
      {!playable && <p className="dictation-note" role="status">Điều khiển phát sẽ khả dụng khi tải xong video.</p>}

      <form ref={formRef} className="dictation-card" data-checked={checked || undefined} onSubmit={(event) => { event.preventDefault(); check(); }}>
        <label className="dictation-label" htmlFor={cloze ? undefined : inputId}>Gõ những gì bạn nghe được:</label>

        {cloze ? (
          <div className="dictation-cloze" lang="ja" aria-describedby={infoId}>
            {pieces.map((piece, index) => {
              if (!piece.word) return <span key={index} className="dictation-punct">{piece.text}</span>;
              if (!blanks.has(index)) return <span key={index} className="dictation-chip"><Ruby parts={rubyParts[index]} /></span>;
              const reading = dictationReading(rubyParts[index]);
              const kana = dictationCharacters(reading).length;
              const isRevealed = revealed.has(index);
              const state = !checked ? "" : isRevealed ? "shown" : blankCorrect(index) ? "right" : "wrong";
              const blankNumber = targets.indexOf(index) + 1;
              return (
                <span key={index} className="dictation-slot" data-state={state || undefined}>
                  <button
                    type="button"
                    className="dictation-eye"
                    aria-label={`Hiện từ ${blankNumber}`}
                    title={isRevealed ? "Từ đã được mở (không tính điểm)" : "Hiện từ này"}
                    aria-pressed={isRevealed}
                    disabled={checked || isRevealed}
                    onClick={() => reveal(index)}
                  >
                    <Eye aria-hidden="true" />
                  </button>
                  <span className="dictation-count" aria-hidden="true">
                    {Array.from({ length: Math.min(kana, 10) }, (_, dot) => <i key={dot} />)}
                  </span>
                  {isRevealed ? (
                    <span className="dictation-chip revealed"><Ruby parts={rubyParts[index]} /></span>
                  ) : (
                    <input
                      className="dictation-blank"
                      data-index={index}
                      aria-label={`Ô trống ${blankNumber}, ${kana} chữ kana`}
                      title={`${kana} chữ kana`}
                      lang="ja"
                      autoComplete="off"
                      spellCheck={false}
                      size={1}
                      maxLength={40}
                      style={{ width: `${Math.min(8, Math.max(2.4, kana * 0.9 + 0.6))}em` }}
                      value={typed[index] ?? ""}
                      readOnly={checked}
                      onChange={(event) => setTyped(old => ({ ...old, [index]: event.target.value }))}
                      onKeyDown={(event) => {
                        onEnter(event);
                        if (event.defaultPrevented || event.nativeEvent.isComposing) return;
                        const input = event.currentTarget;
                        if (event.key === "ArrowRight" && input.selectionStart === input.value.length) { event.preventDefault(); focusBlank(index, 1); }
                        if (event.key === "ArrowLeft" && input.selectionEnd === 0) { event.preventDefault(); focusBlank(index, -1); }
                      }}
                    />
                  )}
                  {state === "wrong" && <span className="dictation-answer"><Ruby parts={rubyParts[index]} /></span>}
                </span>
              );
            })}
          </div>
        ) : (
          <>
            <textarea
              id={inputId}
              aria-describedby={infoId}
              lang="ja"
              spellCheck={false}
              autoComplete="off"
              value={answer}
              onChange={(event) => { setAnswer(event.target.value); setChecked(false); }}
              placeholder="Gõ cả câu bạn nghe được…"
              maxLength={400}
              readOnly={checked}
              onKeyDown={onEnter}
            />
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
                      disabled={checked || isRevealed}
                      title={isRevealed ? "Từ đã được mở (không tính điểm)" : `Hiện từ ${wordNumber}`}
                      onClick={() => reveal(index)}
                    >
                      <Eye aria-hidden="true" />
                    </button>
                    <span className={`dictation-chip${isRevealed ? " revealed" : " masked"}`} title={`${piece.length} ký tự`} lang="ja" aria-live="polite">
                      {isRevealed ? <Ruby parts={rubyParts[index]} /> : Array.from({ length: Math.min(8, piece.length) }, (_, dot) => <i key={dot} />)}
                    </span>
                  </span>
                );
              })}
            </div>
          </>
        )}

        {score !== undefined && (
          <div className="dictation-result" role="status">
            <strong>{score}%{(freeResult ? freeResult.exact : score === 100) && !revealed.size ? " · Chính xác!" : ""}</strong>
            {freeResult && (
              <>
                <p>Câu gốc: <span lang="ja">{original}</span></p>
                <div className="dictation-comparison" lang="ja">
                  {freeResult.marks.map((mark, index) => (
                    <span key={index} className={mark.kind} title={labelByMark[mark.kind]}>
                      {mark.kind === "replace" ? <><del>{mark.actual}</del><ins>{mark.expected}</ins></> : mark.kind === "extra" ? <del>{mark.actual}</del> : mark.kind === "miss" ? <ins>{mark.expected}</ins> : mark.expected}
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <div className="dictation-actions">
          {checked ? (
            <button type="button" className="dictation-accent" disabled={!onNext || !playable} onClick={onNext}>Câu tiếp <ChevronRight aria-hidden="true" /></button>
          ) : (
            <button type="submit" className="dictation-accent" disabled={!canCheck}><Check aria-hidden="true" /> Kiểm tra</button>
          )}
          <button type="button" disabled={checked || allRevealed} onClick={() => setRevealed(new Set(targets))}>Hiện tất cả</button>
        </div>

        <footer className="dictation-footer">
          <span><kbd>Space</kbd> Phát / dừng</span>
          <span><kbd><CornerDownLeft aria-hidden="true" /> Enter</kbd> {checked ? "Câu tiếp" : cloze ? "Kiểm tra" : "Ctrl + Enter: Kiểm tra"}</span>
          <button type="button" className="dictation-help" title="Phím tắt" aria-label="Phím tắt luyện nghe" onClick={onHelp}><Keyboard /></button>
        </footer>
        <p id={infoId} className="dictation-note">
          {cloze
            ? "Di chuột lên một ô trống để đếm số chữ kana. Gõ kanji hoặc kana đều được; từ đã mở không tính điểm."
            : "Bấm biểu tượng mắt để hiện riêng một từ (không tính điểm). Khi chấm, bỏ qua dấu câu và khoảng trắng."}
        </p>
      </form>
    </section>
  );
}
