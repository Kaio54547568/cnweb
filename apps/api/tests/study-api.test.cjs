const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHmac, randomBytes, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { addDays } = require('../dist/study/activity');

const key = randomBytes(32).toString('hex');
const port = process.env.STUDY_TEST_PORT ?? '3303';
const base = 'http://127.0.0.1:' + port + '/api/v1';

function bearer(sub) {
  const iat = Math.floor(Date.now() / 1000);
  const encoded = Buffer.from(JSON.stringify({
    iss: 'cnweb-web', aud: 'cnweb-api', purpose: 'session', sub, iat, exp: iat + 30,
  })).toString('base64url');
  const signature = createHmac('sha256', Buffer.from(key, 'hex')).update(encoded).digest('base64url');
  return 'Bearer ' + encoded + '.' + signature;
}

test('study API: decks, SM-2 reviews, practice exams and dashboard', async (t) => {
  assert.ok(process.env.DATABASE_URL && process.env.REDIS_URL, 'Use a test PostgreSQL and Redis');
  const db = new PrismaClient();
  const tag = randomBytes(4).toString('hex');
  const output = [];
  const api = spawn(process.execPath, ['dist/api.js'], {
    env: { ...process.env, PORT: port, BACKEND_ASSERTION_KEY: key },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [api.stdout, api.stderr]) stream.on('data', (chunk) => output.push(chunk.toString()));

  try {
    const account = await db.account.create({ data: {} });
    const other = await db.account.create({ data: {} });
    const call = (path, method = 'GET', body, who = account.id) => fetch(base + path, {
      method, signal: AbortSignal.timeout(3000),
      headers: { Authorization: bearer(who), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const json = async (response, status) => {
      assert.equal(response.status, status, await response.clone().text());
      return response.status === 204 ? undefined : response.json();
    };

    for (let attempt = 0; attempt < 60; attempt += 1) {
      if ((await fetch(base + '/health/live').catch(() => null))?.ok) break;
      await delay(200);
    }

    // Every study route needs a session.
    assert.equal((await fetch(base + '/study/decks')).status, 401);

    const empty = await json(await call('/study/decks'), 200);
    assert.deepEqual(empty.stats, { cards: 0, due: 0, learning: 0, reviewing: 0, mastered: 0, reviews: 0, accuracy: 0 });
    assert.equal((await json(await call('/study/dashboard'), 200)).totals.averageScore, 0);

    // Starter decks import once per account.
    const starters = await json(await call('/study/starter-decks'), 200);
    assert.equal(starters.decks[0].id, 'daily');
    const imported = await json(await call('/study/starter-decks/daily/import', 'POST'), 200);
    const again = await json(await call('/study/starter-decks/daily/import', 'POST'), 200);
    assert.equal(again.id, imported.id);
    assert.equal((await call('/study/starter-decks/missing/import', 'POST')).status, 404);

    // Personal decks and cards; validation and ownership.
    assert.equal((await call('/study/decks', 'POST', { name: '' })).status, 400);
    assert.equal((await call('/study/decks', 'POST', { name: 'x', extra: 1 })).status, 400);
    const deck = await json(await call('/study/decks', 'POST', { name: 'Deck ' + tag, description: 'Mô tả' }), 201);
    const card = await json(await call('/study/decks/' + deck.id + '/cards', 'POST',
      { word: '勉強', reading: 'べんきょう', meaning: 'học' }), 201);
    assert.equal(card.status, 'learning');
    assert.deepEqual(card.intervals, { AGAIN: 0, HARD: 1, GOOD: 1, EASY: 4 });
    assert.equal((await call('/study/decks/' + deck.id + '/cards', 'POST', { word: '勉強' })).status, 400);
    assert.equal((await call('/study/decks/' + deck.id, 'GET', undefined, other.id)).status, 404);
    const reviewPath = '/study/cards/' + card.id + '/review';
    const first = { rating: 'GOOD', reviewId: randomUUID(), cardVersion: card.version };
    assert.equal(card.version, 0);
    assert.equal((await call(reviewPath, 'POST', first, other.id)).status, 404);
    const renamed = await json(await call('/study/decks/' + deck.id, 'PATCH', { name: 'Renamed ' + tag }), 200);
    assert.equal(renamed.name, 'Renamed ' + tag);
    const edited = await json(await call('/study/cards/' + card.id, 'PATCH',
      { word: '勉強', reading: 'べんきょう', meaning: 'việc học' }), 200);
    assert.equal(edited.meaning, 'việc học');
    assert.equal(edited.version, 1);
    assert.equal((await json(await call(reviewPath, 'POST', first), 409)).error.code, 'STALE_CARD');

    // Saved notebook words become cards once.
    const entryId = 'jmdict:9' + String(Date.now()).slice(-9);
    await db.dictionaryEntry.create({ data: { id: entryId, headword: '猫', readings: ['ねこ'],
      glosses: [{ lang: 'en', text: 'cat' }] } });
    await db.bookmark.create({ data: { accountId: account.id, key: 'word:' + entryId, entryId } });
    assert.deepEqual(await json(await call('/study/decks/' + deck.id + '/bookmarks', 'POST'), 200), { added: 1 });
    assert.deepEqual(await json(await call('/study/decks/' + deck.id + '/bookmarks', 'POST'), 200), { added: 0 });
    const detail = await json(await call('/study/decks/' + deck.id), 200);
    assert.deepEqual(detail.cards.map((item) => item.word), ['勉強', '猫']);
    assert.equal(detail.cards[1].meaning, 'cat');

    // Reviews follow SM-2 and leave the card out of the due list.
    const due = await json(await call('/study/decks/' + deck.id + '/due'), 200);
    assert.equal(due.total, 2);
    const request = { ...first, cardVersion: due.cards.find((item) => item.id === card.id).version };
    for (const invalid of [{ rating: 'GOOD' }, { ...request, rating: 'MAYBE' }, { ...request, reviewId: 'x' },
      { ...request, cardVersion: -1 }, { ...request, cardVersion: 0.5 }, { ...request, cardVersion: '1' }]) {
      assert.equal((await call(reviewPath, 'POST', invalid)).status, 400);
    }
    const [reviewed, retry] = await Promise.all([request, request].map(async (body) =>
      json(await call(reviewPath, 'POST', body), 200)));
    assert.deepEqual(retry, reviewed);
    assert.deepEqual(await json(await call(reviewPath, 'POST', request), 200), reviewed);
    assert.equal(reviewed.version, edited.version + 1);
    assert.equal(reviewed.intervalDays, 1);
    assert.equal(reviewed.repetitions, 1);
    for (const body of [{ ...request, rating: 'EASY' }, { ...request, cardVersion: reviewed.version }]) {
      assert.equal((await json(await call(reviewPath, 'POST', body), 409)).error.code, 'REVIEW_ID_CONFLICT');
    }
    const otherPath = '/study/cards/' + detail.cards[1].id + '/review';
    assert.equal((await json(await call(otherPath, 'POST', request), 409)).error.code, 'REVIEW_ID_CONFLICT');
    assert.equal((await json(await call(reviewPath, 'POST', { ...request, reviewId: randomUUID() }), 409)).error.code,
      'STALE_CARD');
    assert.equal(await db.reviewLog.count({ where: { accountId: account.id } }), 1);
    assert.equal((await json(await call('/study/decks/' + deck.id + '/due'), 200)).total, 1);
    const listing = await json(await call('/study/decks'), 200);
    assert.equal(listing.stats.reviews, 1);
    assert.equal(listing.stats.accuracy, 100);
    assert.equal(listing.decks.find((item) => item.id === deck.id).dueCount, 1);

    // Practice exams hide answers until submitted and are scored on the server.
    const exams = await json(await call('/study/exams'), 200);
    assert.equal(exams.exams.length, 5);
    const exam = await json(await call('/study/exams/n5-practice'), 200);
    assert.equal('correct' in exam.questions[0], false);
    assert.equal((await call('/study/exams/missing')).status, 404);
    assert.equal((await call('/study/exams/n5-practice/attempts', 'POST',
      { answers: { 'n5-1': 9 }, durationSeconds: 10 })).status, 400);
    assert.equal((await call('/study/exams/n5-practice/attempts', 'POST',
      { answers: {}, durationSeconds: 99999 })).status, 400);
    const result = await json(await call('/study/exams/n5-practice/attempts', 'POST',
      { answers: { 'n5-1': 0, 'n5-2': 0 }, durationSeconds: 42 }), 201);
    assert.equal(result.correct, 1);
    assert.equal(result.total, exam.questions.length);
    assert.equal(result.review[0].correct, 0);
    assert.equal(result.review[1].answer, 0);
    assert.ok(result.review[0].explanation);
    assert.equal((await json(await call('/study/attempts/' + result.id), 200)).id, result.id);
    assert.equal((await call('/study/attempts/' + result.id, 'GET', undefined, other.id)).status, 404);
    assert.equal((await json(await call('/study/exams'), 200)).stats.taken, 1);

    // Dashboard counts today's review and exam.
    const dashboard = await json(await call('/study/dashboard'), 200);
    assert.equal(dashboard.today.reviews, 1);
    assert.equal(dashboard.today.exams, 1);
    assert.equal(dashboard.streak.current, 1);
    assert.equal(dashboard.totals.exams, 1);
    assert.equal(dashboard.totals.savedWords, 1);

    await t.test('streaks include all history, with separate yearly and heatmap windows', async () => {
      const today = dashboard.today.day;
      const day = (offset) => new Date(addDays(today, offset) + 'T00:00:00Z');
      const activity = (offset) => ({ accountId: account.id, day: day(offset), watch: 1 });
      await db.studyDay.createMany({ data: [
        ...Array.from({ length: 399 }, (_, i) => activity(-i - 1)),
        activity(1),
      ] });
      const full = await json(await call('/study/dashboard'), 200);
      assert.deepEqual(full.streak, { current: 400, longest: 400, activeDays: 366 });
      assert.equal(full.heatmap.length, 91);
      assert.equal(full.heatmapFrom, addDays(today, -90));
      assert.equal(full.heatmap.at(-1).day, today);
      assert.deepEqual(full.today, dashboard.today);

      // An older record remains the longest even after a break in recent activity.
      await db.studyDay.update({ where: { accountId_day: { accountId: account.id, day: day(-2) } },
        data: { watch: 0 } });
      const broken = await json(await call('/study/dashboard'), 200);
      assert.deepEqual(broken.streak, { current: 2, longest: 397, activeDays: 365 });
    });

    // Two tabs submit distinct actions based on the same version. Only one can advance it.
    const race = await Promise.all([randomUUID(), randomUUID()].map((reviewId) =>
      call(reviewPath, 'POST', { ...request, reviewId, cardVersion: reviewed.version })));
    assert.deepEqual(race.map((r) => r.status).sort(), [200, 409]);
    const next = await race.find((r) => r.ok).json();
    assert.equal(next.intervalDays, 6);
    assert.deepEqual(await json(await call(reviewPath, 'POST', request), 200), next);
    assert.equal((await json(await call('/study/dashboard'), 200)).today.reviews, 2);
    assert.equal(await db.reviewLog.count({ where: { accountId: account.id } }), 2);

    // Aggregate thresholds must match the per-card view, including an empty deck and a second account.
    const spare = await json(await call('/study/decks', 'POST', { name: 'Empty' }), 201);
    await db.reviewCard.createMany({ data: [[2, 21], [3, 20], [3, 21]].map(([repetitions, intervalDays]) => ({
      accountId: account.id, deckId: deck.id, word: '犬', reading: 'いぬ', meaning: 'dog', repetitions, intervalDays,
    })) });
    await db.reviewLog.create({ data: { accountId: account.id, rating: 'AGAIN' } });
    const grouped = await json(await call('/study/decks'), 200);
    assert.equal(grouped.decks.find((item) => item.id === spare.id).cardCount, 0);
    assert.equal(grouped.decks.find((item) => item.id === deck.id).cardCount, 5);
    assert.equal(grouped.stats.learning, listing.stats.cards - 1);
    assert.equal(grouped.stats.reviewing, 3);
    assert.equal(grouped.stats.mastered, 1);
    assert.equal(grouped.stats.accuracy, 67);
    assert.deepEqual((await json(await call('/study/decks', 'GET', undefined, other.id), 200)).stats, empty.stats);

    // Weight every attempt equally, regardless of question count.
    await db.examAttempt.create({ data: { accountId: account.id, examId: 'n5-practice', answers: {},
      correct: 1, total: 1, durationSeconds: 1 } });
    const updated = await json(await call('/study/dashboard'), 200);
    assert.equal(updated.totals.mastered, grouped.stats.mastered);
    assert.equal(updated.totals.due, grouped.stats.due);
    assert.equal(updated.totals.averageScore, Math.round((100 / result.total + 100) / 2));

    // Deleting a deck removes its cards; closing the account erases study data.
    await json(await call('/study/decks/' + imported.id, 'DELETE'), 204);
    assert.equal(await db.reviewCard.count({ where: { deckId: imported.id } }), 0);
    await json(await call('/identity/me', 'DELETE'), 204);
    for (const table of ['deck', 'reviewCard', 'reviewLog', 'examAttempt', 'studyDay']) {
      assert.equal(await db[table].count({ where: { accountId: account.id } }), 0, table);
    }
    await db.dictionaryEntry.delete({ where: { id: entryId } });
  } catch (error) {
    error.message += '\n' + output.join('');
    throw error;
  } finally {
    api.kill();
    await db.$disconnect();
  }
});

