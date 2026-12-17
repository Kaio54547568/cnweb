import { useId, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Eye, Keyboard, Pause, Play, RotateCcw, Settings, Zap } from "lucide-react";
import { compareDictation, dictationPieces } from "../lib/listening-dictation";

export type DictationDifficulty = "easy" | "normal" | "hard";

const levels: [DictationDifficulty, string][] = [["easy", "Dễ"], ["normal", "Thường"], ["hard", "Khó"]];
const labelByMark = { match: "Đúng", replace: "Chữ khác", miss: "Thiếu chữ", extra: "Thừa chữ" } as const;

export function ListeningDictation({
  original, number, total, difficulty, onDifficulty, playable, playing, rate, onRate, onPrevious, onReplay, onPlayPause, onNext, onSettings, onHelp,
}: {
  original: string;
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
  const pieces = useMemo(() => dictationPieces(original), [original]);
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [checked, setChecked] = useState(false);
  const result = checked ? compareDictation(pieces, answer, revealed) : undefined;
  const allRevealed = pieces.every((piece, index) => !piece.word || revealed.has(index));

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
        <button type="button" title="Phím tắt" aria-label="Phím tắt luyện nghe" onClick={onHelp}><Keyboard /></button>
      </div>
      {!playable && <p className="dictation-note" role="status">Điều khiển phát sẽ khả dụng khi tải xong video.</p>}
      <form onSubmit={(event) => {
        event.preventDefault();
        if (answer.trim()) setChecked(true);
      }}>
        <div className="dictation-input">
          <label htmlFor={inputId}>Gõ những gì bạn nghe được:</label>
          <textarea
            id={inputId}
            aria-describedby={infoId}
            lang="ja"
            spellCheck={false}
            autoComplete="off"
            value={answer}
            onChange={(event) => { setAnswer(event.target.value); setChecked(false); }}
            placeholder="Gõ câu trả lời của bạn ở đây…"
            maxLength={400}
            readOnly={checked}
            onKeyDown={(event) => {
              if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing && answer.trim()) {
                event.preventDefault();
                setChecked(true);
              }
            }}
          />
        </div>
        <div className="dictation-words" role="group" aria-label="Gợi ý từ">
          {pieces.map((piece, index) => {
            if (!piece.word) return <span key={index} className="dictation-punctuation" lang="ja">{piece.text}</span>;
            const tileId = `${inputId}-word-${index}`;
            const isRevealed = revealed.has(index);
            const wordNumber = pieces.slice(0, index + 1).filter(item => item.word).length;
            const firstCharacter = difficulty === "easy" ? Array.from(piece.text)[0] : "";
            const dots = difficulty === "hard" ? 3 : Math.min(8, Math.max(0, piece.length - Number(Boolean(firstCharacter))));
            return (
              <div className="dictation-word-group" key={index}>
                <button
                  type="button"
                  className="dictation-word-eye"
                  aria-label={`Hiện từ ${wordNumber}, ${piece.length} ký tự`}
                  aria-controls={tileId}
                  aria-pressed={isRevealed}
                  disabled={checked}
                  title={isRevealed ? "Từ đã được mở" : `Hiện từ ${wordNumber}`}
                  onClick={() => setRevealed((old) => old.has(index) ? old : new Set([...old, index]))}
                >
                  <Eye aria-hidden="true" />
                </button>
                <div id={tileId} className="dictation-word" title={`${piece.length} ký tự`} lang="ja" aria-live="polite">
                  {isRevealed ? piece.text : (
                    <span className="dictation-word-mask" aria-hidden="true">
                      {firstCharacter}
                      {Array.from({ length: dots }, (_, dot) => <span className="dictation-word-dot" key={dot} />)}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <p id={infoId} className="dictation-note">
          Bấm biểu tượng mắt phía trên ô để hiện riêng từ đó. Từ đã mở không tính điểm; rê chuột lên ô để xem số ký tự. Khi chấm, bỏ qua dấu câu và khoảng trắng; kana tương đương được chấp nhận.
        </p>
        {result && (
          <div className="dictation-result" role="status">
            <strong>{result.score}% {result.exact && !revealed.size ? "· Khớp câu gốc" : ""}</strong>
            <p>Câu gốc: <span lang="ja">{original}</span></p>
            <div className="dictation-comparison" lang="ja">
              {result.marks.map((mark, index) => (
                <span key={index} className={mark.kind} title={labelByMark[mark.kind]}>
                  {mark.kind === "replace" ? <><del>{mark.actual}</del><ins>{mark.expected}</ins></> : mark.kind === "extra" ? <del>{mark.actual}</del> : mark.kind === "miss" ? <ins>{mark.expected}</ins> : mark.expected}
                </span>
              ))}
            </div>
          </div>
        )}
        <div className="dictation-actions">
          <button type="submit" className="dictation-accent" disabled={checked || !answer.trim()}>So sánh với câu gốc</button>
          <button type="button" disabled={checked || allRevealed} onClick={() => setRevealed(new Set(pieces.flatMap((piece, index) => piece.word ? [index] : [])))}>Hiện tất cả từ</button>
          <button type="button" disabled={!onNext || !playable} onClick={onNext}>Tiếp theo <ChevronRight aria-hidden="true" /></button>
        </div>
      </form>
    </section>
  );
}
