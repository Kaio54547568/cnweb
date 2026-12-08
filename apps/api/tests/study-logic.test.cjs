const assert = require('node:assert/strict');
const test = require('node:test');
const { scheduleReview, cardStatus, previewIntervals } = require('../dist/study/srs.js');
const { addDays, streaks } = require('../dist/study/activity.js');
const { practiceExams, starterDecks } = require('../dist/study/content.js');

const day = 86_400_000;
const fresh = (now) => ({ ease: 2.5, intervalDays: 0, repetitions: 0, lapses: 0, dueAt: now, lastReviewedAt: null });

test('SM-2 schedules good answers 1, 6, then interval times ease', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const first = scheduleReview(fresh(now), 'GOOD', now);
  assert.equal(first.intervalDays, 1);
  assert.equal(first.dueAt.getTime(), now.getTime() + day);
  const second = scheduleReview(first, 'GOOD', now);
  assert.equal(second.intervalDays, 6);
  const third = scheduleReview(second, 'GOOD', now);
  assert.equal(third.intervalDays, Math.round(6 * second.ease));
  assert.equal(cardStatus(third), 'reviewing');
});

test('SM-2 again resets repetitions, relearns in one minute and lowers ease', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const learned = scheduleReview(scheduleReview(fresh(now), 'GOOD', now), 'GOOD', now);
  const lapse = scheduleReview(learned, 'AGAIN', now);
  assert.equal(lapse.repetitions, 0);
  assert.equal(lapse.lapses, 1);
  assert.equal(lapse.dueAt.getTime(), now.getTime() + 60_000);
  assert.ok(lapse.ease < learned.ease);
  assert.ok(lapse.ease >= 1.3);
});

test('SM-2 easy gives at least four days and preview labels match', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  const easy = scheduleReview(fresh(now), 'EASY', now);
  assert.equal(easy.intervalDays, 4);
  const preview = previewIntervals(fresh(now));
  assert.deepEqual(preview, { AGAIN: 0, HARD: 1, GOOD: 1, EASY: 4 });
  assert.equal(cardStatus({ intervalDays: 30, repetitions: 4 }), 'mastered');
});

test('streaks count consecutive days ending today or yesterday', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.deepEqual(streaks(['2026-12-06', '2026-12-07', '2026-12-08'], '2026-12-08'), { current: 3, longest: 3 });
  assert.deepEqual(streaks(['2026-12-06', '2026-12-07'], '2026-12-08'), { current: 2, longest: 2 });
  assert.deepEqual(streaks(['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-06'], '2026-12-08'),
    { current: 0, longest: 3 });
  assert.deepEqual(streaks([], '2026-12-08'), { current: 0, longest: 0 });
});

test('ported study content is complete and consistent', () => {
  assert.equal(starterDecks.length, 6);
  assert.equal(practiceExams.length, 5);
  for (const deck of starterDecks) {
    assert.ok(deck.title && deck.words.length > 0);
    for (const word of deck.words) assert.ok(word.word && word.reading && word.meaning);
  }
  const ids = new Set();
  for (const exam of practiceExams) {
    for (const question of exam.questions) {
      assert.ok(!ids.has(question.id), 'question IDs are unique');
      ids.add(question.id);
      assert.ok(question.correct >= 0 && question.correct < question.options.length);
      assert.ok(question.explanation);
    }
  }
});
