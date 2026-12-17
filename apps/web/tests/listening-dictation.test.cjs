const test = require("node:test");
const assert = require("node:assert/strict");
const { dictationPieces, compareDictation } = require("../dist/test/listening-dictation");

test("accepts half-width kana, equivalent hiragana, and punctuation differences", () => {
  const pieces = dictationPieces("コンニチハ、世界！");
  assert.deepEqual(pieces.filter(piece => !piece.word).map(piece => piece.text), ["、", "！"]);
  assert.equal(compareDictation(pieces, "こんにち は世界").score, 100);
  assert.equal(compareDictation(pieces, "ｺﾝﾆﾁﾊ 世界").exact, true);
});

test("aligns omissions and incorrect letters; extra input cannot increase the score", () => {
  const pieces = dictationPieces("今日は猫");
  const missing = compareDictation(pieces, "今日は");
  assert.equal(missing.score, 75);
  assert.equal(missing.marks.at(-1).kind, "miss");
  assert.equal(compareDictation(pieces, "今日は犬").marks.at(-1).kind, "replace");
  assert.equal(compareDictation(pieces, "今日は猫犬").score, 75);
});

test("revealed words do not count toward the score, and all-reveal scores zero", () => {
  const pieces = dictationPieces("猫、犬。");
  assert.equal(compareDictation(pieces, "猫犬", new Set([0])).score, 50);
  assert.equal(compareDictation(pieces, "鳥犬", new Set([0])).score, 50);
  assert.equal(compareDictation(pieces, "猫犬", new Set([0, 2])).score, 0);
});

test("punctuation-only cues are not scored, and long pasted text is bounded", () => {
  assert.equal(compareDictation(dictationPieces("…！"), "").score, 0);
  assert.equal(compareDictation(dictationPieces("猫"), "猫".repeat(5000)).score, 0);
});

test("chooses only speech cues on starts or scrubs and preserves the selected cue on overlap", () => {
  const { dictationCueAt, dictationCueStart, dictationCueEnded } = require("../dist/test/listening-dictation");
  const cues = [{ seconds: 1, endSeconds: 2 }, { seconds: 2, endSeconds: 3 }, { seconds: 2.8, endSeconds: 4 }, { seconds: 5, endSeconds: 6 }];
  const eligible = [1, 2, 3];
  assert.equal(dictationCueAt(cues, eligible, 0), 1);
  assert.equal(dictationCueAt(cues, eligible, 2.9), 2);
  assert.equal(dictationCueAt(cues, eligible, 4.9), 3);
  assert.equal(dictationCueAt(cues, eligible, 20), 3);
  assert.equal(dictationCueAt(cues, [], 0), -1);
  assert.equal(dictationCueStart(cues[1], 0.5), 1.5);
  assert.equal(dictationCueStart(cues[1], 5), 0);
  assert.equal(dictationCueEnded(cues[1], 0.5, 2.4), false);
  assert.equal(dictationCueEnded(cues[1], 0.5, 2.5), true);
});
