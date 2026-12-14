const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHmac, randomBytes } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { PrismaClient } = require('@prisma/client');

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

test('study API: decks, SM-2 reviews, practice exams and dashboard', async () => {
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
    assert.equal((await call('/study/cards/' + card.id + '/review', 'POST', { rating: 'GOOD' }, other.id)).status, 404);
    const renamed = await json(await call('/study/decks/' + deck.id, 'PATCH', { name: 'Renamed ' + tag }), 200);
    assert.equal(renamed.name, 'Renamed ' + tag);
    const edited = await json(await call('/study/cards/' + card.id, 'PATCH',
      { word: '勉強', reading: 'べんきょう', meaning: 'việc học' }), 200);
    assert.equal(edited.meaning, 'việc học');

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
    assert.equal((await call('/study/cards/' + card.id + '/review', 'POST', { rating: 'MAYBE' })).status, 400);
    const reviewed = await json(await call('/study/cards/' + card.id + '/review', 'POST', { rating: 'GOOD' }), 200);
    assert.equal(reviewed.intervalDays, 1);
    assert.equal(reviewed.repetitions, 1);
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

    // Aggregate thresholds must match the per-card view, including an empty deck and a second account.
    const spare = await json(await call('/study/decks', 'POST', { name: 'Empty' }), 201);
    await db.reviewCard.createMany({ data: [[2, 21], [3, 20], [3, 21]].map(([repetitions, intervalDays]) => ({
      accountId: account.id, deckId: deck.id, word: '犬', reading: 'いぬ', meaning: 'dog', repetitions, intervalDays,
    })) });
    await db.reviewLog.create({ data: { accountId: account.id, rating: 'AGAIN' } });
    const grouped = await json(await call('/study/decks'), 200);
    assert.equal(grouped.decks.find((item) => item.id === spare.id).cardCount, 0);
    assert.equal(grouped.decks.find((item) => item.id === deck.id).cardCount, 5);
    assert.equal(grouped.stats.learning, listing.stats.cards);
    assert.equal(grouped.stats.reviewing, 2);
    assert.equal(grouped.stats.mastered, 1);
    assert.equal(grouped.stats.accuracy, 50);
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

