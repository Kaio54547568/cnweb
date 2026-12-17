export type DictationPiece = { text: string; word: boolean; length: number };
export type DictationMark = { expected?: string; actual?: string; kind: "match" | "replace" | "miss" | "extra" };

const segmenter = new Intl.Segmenter("ja", { granularity: "word" });
const answerCharacters = /[\p{L}\p{M}\p{N}]/u;

/** Ignore case, spacing and punctuation; accept equivalent kana widths and scripts. */
export function dictationCharacters(value: string): string[] {
  return Array.from(value.normalize("NFKC").toLowerCase().replace(/[ァ-ヶ]/gu, char =>
    String.fromCharCode(char.charCodeAt(0) - 0x60))).filter(char => answerCharacters.test(char));
}

export function dictationPieces(value: string): DictationPiece[] {
  return Array.from(segmenter.segment(value), ({ segment }) => ({
    text: segment,
    word: dictationCharacters(segment).length > 0,
    length: dictationCharacters(segment).length,
  }));
}

// A cue is inherently short, but bound the matrix even for pasted input or malformed transcripts.
const MAX_COMPARISON_CHARACTERS = 400;

/** Align first, then deduct matches disclosed as hints without charging the same error twice. */
export function compareDictation(
  pieces: readonly DictationPiece[],
  answer: string,
  revealed: ReadonlySet<number> = new Set(),
) {
  const expected: { char: string; hiddenCredit: boolean }[] = [];
  for (const [index, item] of pieces.entries()) {
    for (const char of dictationCharacters(item.text)) expected.push({ char, hiddenCredit: revealed.has(index) });
  }
  const actual = dictationCharacters(answer);
  const length = Math.min(expected.length, MAX_COMPARISON_CHARACTERS);
  const typedLength = Math.min(actual.length, MAX_COMPARISON_CHARACTERS);
  const distances = Array.from({ length: length + 1 }, () => new Uint16Array(typedLength + 1));
  for (let i = 0; i <= length; i++) distances[i][0] = i;
  for (let j = 0; j <= typedLength; j++) distances[0][j] = j;
  for (let i = 1; i <= length; i++) {
    for (let j = 1; j <= typedLength; j++) {
      const equal = expected[i - 1].char === actual[j - 1];
      distances[i][j] = Math.min(distances[i - 1][j - 1] + Number(!equal), distances[i - 1][j] + 1, distances[i][j - 1] + 1);
    }
  }
  let credit = 0;
  let i = length;
  let j = typedLength;
  const marks: DictationMark[] = [];
  while (i || j) {
    const target = expected[i - 1];
    const typed = actual[j - 1];
    const equal = target?.char === typed;
    if (i && j && distances[i][j] === distances[i - 1][j - 1] + Number(!equal)) {
      marks.push({ expected: target.char, actual: typed, kind: equal ? "match" : "replace" });
      if (equal && !target.hiddenCredit) credit++;
      i--; j--;
    } else if (i && distances[i][j] === distances[i - 1][j] + 1) {
      marks.push({ expected: target.char, kind: "miss" });
      i--;
    } else {
      marks.push({ actual: typed, kind: "extra" });
      j--;
    }
  }
  marks.reverse();
  const extra = marks.filter(mark => mark.kind === "extra").length + Math.max(0, actual.length - typedLength);
  const score = expected.length ? Math.round(100 * Math.max(0, credit - extra) / expected.length) : 0;
  return { score, marks, matches: credit, total: expected.length, exact: expected.length > 0 && expected.length === actual.length && expected.every((char, k) => char.char === actual[k]) };
}

/** Select a playable spoken cue at a scrub/start, or the next one in a gap. */
export function dictationCueAt(
  cues: readonly { seconds: number; endSeconds: number }[],
  eligible: readonly number[],
  time: number,
): number {
  let active = -1;
  for (const i of eligible) {
    const cue = cues[i];
    if (time < cue.seconds) return active >= 0 ? active : i;
    if (time < cue.endSeconds) active = i;
  }
  return active >= 0 ? active : eligible.at(-1) ?? -1;
}

export function dictationCueStart(cue: { seconds: number }, offset: number): number {
  return Math.max(0, cue.seconds - offset);
}

/** The chosen exercise stays on its cue even when the next subtitle overlaps. */
export function dictationCueEnded(cue: { endSeconds: number }, offset: number, mediaTime: number): boolean {
  return mediaTime >= Math.max(0, cue.endSeconds - offset);
}

export type DictationLevel = "easy" | "normal" | "hard";
export type DictationRubyPart = { text: string; furigana?: string };

/** Share of words hidden per level; hard hides every word and uses free typing. */
const BLANK_RATIO: Record<DictationLevel, number> = { easy: 0.35, normal: 0.6, hard: 1 };

function hash(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Pick which words become blanks: stable for a cue, preferring multi-character words. */
export function dictationBlanks(pieces: readonly DictationPiece[], level: DictationLevel, seed: string): Set<number> {
  const words = pieces.flatMap((piece, index) => piece.word ? [index] : []);
  if (!words.length) return new Set();
  const count = Math.min(words.length, Math.max(1, Math.round(words.length * BLANK_RATIO[level])));
  const ranked = [...words].sort((a, b) =>
    Number(pieces[b].length > 1) - Number(pieces[a].length > 1) || hash(`${seed}:${a}`) - hash(`${seed}:${b}`));
  return new Set(ranked.slice(0, count));
}

/** Split ruby segments along the word pieces so given words can keep their furigana. */
export function dictationRuby(
  original: string,
  pieces: readonly DictationPiece[],
  segments: readonly { kanji: string; furigana?: string }[] = [],
): DictationRubyPart[][] {
  const parts: DictationRubyPart[][] = pieces.map(() => []);
  if (segments.map(segment => segment.kanji).join("") !== original) {
    return pieces.map(piece => [{ text: piece.text }]);
  }
  const ranges: [number, number][] = [];
  let offset = 0;
  for (const piece of pieces) { ranges.push([offset, offset + piece.text.length]); offset += piece.text.length; }
  let start = 0;
  for (const segment of segments) {
    const end = start + segment.kanji.length;
    ranges.forEach(([from, to], index) => {
      if (to <= start || from >= end) return;
      if (segment.furigana && from <= start && end <= to) parts[index].push({ text: segment.kanji, furigana: segment.furigana });
      else parts[index].push({ text: original.slice(Math.max(from, start), Math.min(to, end)) });
    });
    start = end;
  }
  return parts;
}

/** Reading of a word in kana (furigana where known), used for counts and kana answers. */
export function dictationReading(parts: readonly DictationRubyPart[]): string {
  return parts.map(part => part.furigana ?? part.text).join("");
}

/** A blank is correct when it matches the written word or its kana reading. */
export function dictationBlankCorrect(expected: string, reading: string, typed: string): boolean {
  const answer = dictationCharacters(typed).join("");
  return answer.length > 0 && (answer === dictationCharacters(expected).join("") || answer === dictationCharacters(reading).join(""));
}

export type DictationBlankState = "empty" | "partial" | "right" | "wrong";

/** Live state of one blank while typing: a correct beginning of the word or its reading stays neutral. */
export function dictationBlankState(expected: string, reading: string, typed: string): DictationBlankState {
  const answer = dictationCharacters(typed).join("");
  if (!answer) return "empty";
  const forms = [dictationCharacters(expected).join(""), dictationCharacters(reading).join("")];
  if (forms.includes(answer)) return "right";
  return forms.some(form => form.startsWith(answer)) ? "partial" : "wrong";
}

/**
 * Free typing (hard): walk the sentence word by word, accepting each word written or as its reading,
 * and report how far the typing is correct without disclosing what comes next.
 */
export function dictationProgress(words: readonly (readonly string[])[], typed: string) {
  const actual = dictationCharacters(typed).join("");
  let position = 0;
  let matched = 0;
  let wrong = false;
  for (const forms of words) {
    const options = forms.map(form => dictationCharacters(form).join("")).filter(Boolean).sort((a, b) => b.length - a.length);
    const rest = actual.slice(position);
    const hit = options.find(option => rest.startsWith(option));
    if (hit) { position += hit.length; matched++; continue; }
    wrong = rest.length > 0 && !options.some(option => option.startsWith(rest));
    break;
  }
  if (matched === words.length && position < actual.length) wrong = true;
  return { matched, total: words.length, wrong, complete: words.length > 0 && matched === words.length && position === actual.length };
}
