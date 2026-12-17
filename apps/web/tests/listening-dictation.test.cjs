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

test("easy hides fewer words than normal, hard hides all, and the choice is stable", () => {
  const { dictationBlanks } = require("../dist/test/listening-dictation");
  const pieces = dictationPieces("ミア、そうだね。大丈夫？");
  const words = pieces.filter(piece => piece.word).length;
  const easy = dictationBlanks(pieces, "easy", "cue-1");
  const normal = dictationBlanks(pieces, "normal", "cue-1");
  assert.ok(easy.size >= 1 && easy.size < normal.size && normal.size < words);
  assert.equal(dictationBlanks(pieces, "hard", "cue-1").size, words);
  assert.deepEqual([...dictationBlanks(pieces, "easy", "cue-1")], [...easy]);
  for (const index of normal) assert.ok(pieces[index].word);
  assert.equal(dictationBlanks(dictationPieces("…"), "easy", "x").size, 0);
});

test("ruby follows word pieces and blanks accept the written form or its reading", () => {
  const { dictationRuby, dictationReading, dictationBlankCorrect } = require("../dist/test/listening-dictation");
  const text = "大丈夫だね";
  const pieces = dictationPieces(text);
  const ruby = dictationRuby(text, pieces, [{ kanji: "大丈夫", furigana: "だいじょうぶ" }, { kanji: "だね" }]);
  const index = pieces.findIndex(piece => piece.text === "大丈夫");
  assert.deepEqual(ruby[index], [{ text: "大丈夫", furigana: "だいじょうぶ" }]);
  assert.equal(dictationReading(ruby[index]), "だいじょうぶ");
  assert.equal(dictationBlankCorrect("大丈夫", "だいじょうぶ", "ダイジョウブ"), true);
  assert.equal(dictationBlankCorrect("大丈夫", "だいじょうぶ", "大丈夫"), true);
  assert.equal(dictationBlankCorrect("大丈夫", "だいじょうぶ", "だいじょぶ"), false);
  assert.equal(dictationBlankCorrect("大丈夫", "だいじょうぶ", " "), false);
  assert.deepEqual(dictationRuby("猫", dictationPieces("猫"), [{ kanji: "犬" }]), [[{ text: "猫" }]]);
});

test("blanks are judged while typing against the word or its reading", () => {
  const { dictationBlankState } = require("../dist/test/listening-dictation");
  assert.equal(dictationBlankState("震源", "しんげん", ""), "empty");
  assert.equal(dictationBlankState("震源", "しんげん", "しん"), "partial");
  assert.equal(dictationBlankState("震源", "しんげん", "シンゲン"), "right");
  assert.equal(dictationBlankState("震源", "しんげん", "震"), "partial");
  assert.equal(dictationBlankState("震源", "しんげん", "震源"), "right");
  assert.equal(dictationBlankState("震源", "しんげん", "dsadsa"), "wrong");
  assert.equal(dictationBlankState("震源", "しんげん", "しんけ"), "wrong");
});

test("free typing accepts each word written or read, and completes only on the whole sentence", () => {
  const { dictationProgress } = require("../dist/test/listening-dictation");
  const words = [["今日", "きょう"], ["は"], ["猫"]];
  assert.deepEqual(dictationProgress(words, "今日"), { matched: 1, total: 3, wrong: false, complete: false });
  assert.deepEqual(dictationProgress(words, "きょ"), { matched: 0, total: 3, wrong: false, complete: false });
  assert.equal(dictationProgress(words, "今日が").wrong, true);
  assert.equal(dictationProgress(words, "きょうは 猫").complete, true);
  assert.equal(dictationProgress(words, "今日は、猫。").complete, true);
  const extra = dictationProgress(words, "今日は猫犬");
  assert.equal(extra.complete, false);
  assert.equal(extra.wrong, true);
});
