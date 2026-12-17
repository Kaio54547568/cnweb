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
