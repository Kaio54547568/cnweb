const assert = require('node:assert/strict');
const test = require('node:test');
const { endpoints } = require('../dist/test/api');
const { loadBank } = require('../dist/test/past-bank');

const ids = ['n2-2026-07-1', 'n2-2026-07-2'];
const paper = { level: 'N2', title: 'A', sub: '', mode: 'exam', ids, resultKey: 'n2|2026-07|all' };
const key = Object.fromEntries(ids.map((id) => [id, { a: 1, o: ['a', 'b'] }]));

function sessionStore(t) {
  let saved;
  const localStorage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  global.window = { localStorage, confirm: () => false };
  t.after(() => { delete global.window; });
  function open() {
    delete require.cache[require.resolve('../dist/test/past-papers-store')];
    return require('../dist/test/past-papers-store').pastActions;
  }
  return { actions: open(), open, read: () => JSON.parse(saved) };
}

for (const expired of [false, true]) {
  test('missing questions preserve score and answers ' + (expired ? 'on expiry' : 'on submit'), (t) => {
    const { actions, read } = sessionStore(t);
    const answer = () => {
      assert.equal(actions.start(paper), true);
      for (const id of ids) actions.answer(id, 1, 1);
    };
    answer();
    assert.equal(actions.grade(read().session.id, key), true);
    answer();
    actions.answer(ids[1], 2, 1);
    if (expired) actions.setTimer(Date.now() - 1000);
    const before = read();
    assert.deepEqual(before.results[paper.resultKey].slice(0, 2), [2, 2]);
    for (const incomplete of [{}, { [ids[0]]: key[ids[0]] }, { ...key, [ids[1]]: { a: 3, o: ['a'] } }]) {
      assert.equal(actions.grade(before.session.id, incomplete), false);
      assert.deepEqual(read(), before);
    }
    assert.equal(actions.grade(before.session.id, key), true);
    assert.deepEqual(read().results[paper.resultKey].slice(0, 2), [1, 2]);
    assert.equal(actions.grade(before.session.id, key), false);
  });
}

test('replacing a saved draft requires confirmation, including after reload', (t) => {
  const { actions, open, read } = sessionStore(t);
  actions.start(paper);
  actions.answer(ids[0], 1, 1);
  actions.setTimer(Date.now() + 60000);
  const before = read();
  const reloaded = open();
  const next = { ...paper, title: 'B', mode: 'instant' };
  assert.equal(reloaded.start(next), false);
  assert.deepEqual(read(), before);
  window.confirm = () => true;
  assert.equal(reloaded.start(next), true);
  assert.equal(read().session.title, 'B');
  assert.deepEqual(read().session.answers, {});
  assert.equal(reloaded.grade(before.session.id, key), false);
  assert.equal(read().session.graded, false);
});

test('a partial bank is retried and explicit retry refreshes even a cached index', async (t) => {
  let fail = true;
  let calls = 0;
  t.mock.method(global, 'fetch', async (url) => {
    calls++;
    if (url.endsWith('index.json')) return Response.json({ tags: ['2026-07', '2025-12'] });
    const tag = url.split('/').pop().slice(0, -5);
    if (fail && tag === '2026-07') return new Response(null, { status: 503 });
    return Response.json({ tag, mondai: [{ no: 1, sec: 'goi', type: 'yomi',
      qs: [{ n: 1, a: 1, o: ['a', 'b'], g: -1 }] }] });
  });
  assert.equal((await loadBank('N2')).byId[ids[0]], undefined);
  fail = false;
  assert.ok((await loadBank('N2')).byId[ids[0]]);
  await loadBank('N2');
  assert.equal(calls, 6);
  await loadBank('N2', true);
  assert.equal(calls, 9);
});

test('review request carries only the rating, request ID and displayed version', async (t) => {
  const reviewId = crypto.randomUUID();
  const card = { id: crypto.randomUUID(), version: 0, word: 'test' };
  t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(url, '/api/v1/study/cards/' + card.id + '/review');
    assert.deepEqual(JSON.parse(options.body), { rating: 'GOOD', reviewId, cardVersion: 0 });
    return Response.json({ ...card, version: 1 });
  });
  assert.equal((await endpoints.review(card, 'GOOD', reviewId)).version, 1);
});
