const assert = require('node:assert/strict');
const test = require('node:test');
const { endpoints } = require('../dist/test/api');
const { loadBank } = require('../dist/test/past-bank');

const ids = ['n2-2026-07-1', 'n2-2026-07-2'];
const paper = { level: 'N2', title: 'A', sub: '', mode: 'exam', ids, resultKey: 'n2|2026-07|all' };
const key = Object.fromEntries(ids.map((id) => [id, { a: 1, o: ['a', 'b'] }]));

function sessionStore(t) {
  let saved = null;
  const localStorage = { getItem: () => saved, setItem: (_, value) => { saved = value; } };
  global.window = { localStorage };
  t.after(() => { delete global.window; });
  function open() {
    delete require.cache[require.resolve('../dist/test/past-papers-store')];
    const store = require('../dist/test/past-papers-store');
    return { ...store.pastActions, snapshot: store.currentPaper };
  }
  return { actions: open(), open, read: () => JSON.parse(saved) };
}

for (const expired of [false, true]) {
  test('missing questions preserve score and answers ' + (expired ? 'on expiry' : 'on submit'), async (t) => {
    const { actions, read } = sessionStore(t);
    const answer = async () => {
      assert.equal(await actions.start(paper), true);
      for (const id of ids) await actions.answer(read().session.id, id, 1, 1);
    };
    await answer();
    assert.equal(await actions.grade(read().session.id, key), true);
    await answer();
    await actions.answer(read().session.id, ids[1], 2, 1);
    if (expired) await actions.setTimer(read().session.id, Date.now() - 1000);
    const before = read();
    assert.deepEqual(before.results[paper.resultKey].slice(0, 2), [2, 2]);
    for (const incomplete of [{}, { [ids[0]]: key[ids[0]] }, { ...key, [ids[1]]: { a: 3, o: ['a'] } }]) {
      assert.equal(await actions.grade(before.session.id, incomplete), false);
      assert.deepEqual(read(), before);
    }
    assert.equal(await actions.grade(before.session.id, key), true);
    assert.deepEqual(read().results[paper.resultKey].slice(0, 2), [1, 2]);
    assert.equal(await actions.grade(before.session.id, key), false);
  });
}

test('replacing a saved draft requires confirmation, including after reload', async (t) => {
  const { actions, open, read } = sessionStore(t);
  await actions.start(paper);
  await actions.answer(read().session.id, ids[0], 1, 1);
  await actions.setTimer(read().session.id, Date.now() + 60000);
  const before = read();
  const reloaded = open();
  const next = { ...paper, title: 'B', mode: 'instant' };
  assert.equal(await reloaded.start(next), false);
  assert.deepEqual(read(), before);
  assert.equal(await reloaded.start(next, { confirmed: reloaded.snapshot() }), true);
  assert.equal(read().session.title, 'B');
  assert.deepEqual(read().session.answers, {});
  assert.equal(await reloaded.grade(before.session.id, key), false);
  assert.equal(read().session.graded, false);
});

test('a background tab cannot overwrite, submit or clear the newer session before storage events arrive', async (t) => {
  const { actions: a, open, read } = sessionStore(t);
  const b = open();
  await a.start(paper);
  const old = read().session.id;
  await a.answer(old, ids[0], 1, 1);
  assert.equal(await b.start({ ...paper, title: 'B' }), false);
  assert.equal(await b.start({ ...paper, title: 'B' }, { confirmed: b.snapshot() }), true);
  const id = read().session.id;
  await b.answer(id, ids[0], 2, 1);
  const expected = read().session;
  await a.setLevel('N5');
  await a.setFilter({ kw: 'test' });
  assert.equal(await a.quit(old), false);
  assert.equal(await a.answer(old, ids[0], 1, 1), false);
  assert.equal(await a.setTimer(old, 1), false);
  assert.equal(await a.setTab(old, 'goi'), false);
  assert.equal(await a.grade(old, key), false);
  assert.deepEqual(read().session, expected);
});

test('a change during confirmation cancels replacement, and a stopped timer cannot submit', async (t) => {
  const { actions: a, open, read } = sessionStore(t);
  await a.start(paper);
  const b = open();
  const id = read().session.id;
  const end = Date.now() - 5;
  await a.setTimer(id, end);
  const snapshot = a.snapshot();
  await b.answer(id, ids[1], 1, 1);
  assert.equal(await a.start({ ...paper, title: 'B' }, { confirmed: snapshot }), false);
  assert.equal(read().session.answers[ids[1]], 1);
  await b.setTimer(id, null);
  assert.equal(await a.grade(id, key, end), false);
  await b.setTimer(id, end);
  assert.equal(await a.grade(id, key, end), true);
  assert.deepEqual(read().results[paper.resultKey].slice(0, 2), [1, 2]);
});

test('a delayed confirmation cannot recreate a discarded draft or undo grading', async (t) => {
  const { actions, read } = sessionStore(t);
  await actions.start(paper);
  const confirmed = actions.snapshot();
  await actions.grade(confirmed.id, key);
  assert.equal(await actions.start({ ...paper, title: 'B' }, { confirmed }), false);
  assert.equal(read().session.graded, true);
  await actions.quit(confirmed.id);
  assert.equal(await actions.start({ ...paper, title: 'B' }, { confirmed }), false);
  assert.equal(read().session, null);
});

test('two tabs serialize changes to the same exam and merge independent answers', async (t) => {
  const { actions: a, open, read } = sessionStore(t);
  const b = open();
  let tail = Promise.resolve();
  window.navigator = { locks: { request(name, callback) {
    assert.equal(name, 'cnweb-jlpt-past-v1');
    tail = tail.then(callback);
    return tail;
  } } };
  assert.deepEqual(await Promise.all([a.start(paper), b.start(paper)]), [true, false]);
  const id = read().session.id;
  await Promise.all([a.answer(id, ids[0], 1, 1), b.answer(id, ids[1], 2, 1)]);
  assert.deepEqual(read().session.answers, { [ids[0]]: 1, [ids[1]]: 2 });
  assert.deepEqual(await Promise.all([b.grade(id, key), a.grade(id, key)]), [true, false]);
});

test('the active screen synchronizes on storage events and unsubscribes on unmount', async (t) => {
  const { actions, open } = sessionStore(t);
  let handle, cleanup, current;
  window.addEventListener = (event, listener) => { assert.equal(event, 'storage'); handle = listener; };
  window.removeEventListener = (event, listener) => { assert.equal(handle, listener); handle = null; };
  t.mock.method(require('react'), 'useSyncExternalStore', (subscribe, get) => {
    cleanup = subscribe(() => { current = get(); });
    return get();
  });
  open();
  current = require('../dist/test/past-papers-store').usePastStore();
  await actions.start(paper);
  handle({ key: 'other' });
  assert.equal(current.session, null);
  handle({ key: 'cnweb-jlpt-past-v1' });
  assert.equal(current.session.title, 'A');
  cleanup();
  assert.equal(handle, null);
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
