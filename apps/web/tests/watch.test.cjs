const assert = require('node:assert/strict');
const test = require('node:test');
const { createCueClock } = require('../dist/test/cue-timing');
const { endpoints } = require('../dist/test/api');

const cues = [{ seconds: 0, endSeconds: 1 }, { seconds: 1, endSeconds: 2 }];

test('adjacent subtitles pause on the line just completed, once per crossing', () => {
  const sample = createCueClock();
  assert.deepEqual(sample(cues, 0.8, true, true, 1), { index: 0, pause: false });
  assert.deepEqual(sample(cues, 1.05, true, true, 1), { index: 0, pause: true, holding: true });
  assert.deepEqual(sample(cues, 1.05, false, true, 1), { index: 0, pause: false, holding: true });
  assert.deepEqual(sample(cues, 1.05, true, true, 1), { index: 0, pause: false, holding: true });
  assert.deepEqual(sample(cues, 1.3, true, true, 1), { index: 1, pause: false });
  sample(cues, 1.8, true, true, 1);
  assert.deepEqual(sample(cues, 2, true, true, 1), { index: 1, pause: true, holding: true });
});

test('seeks, resuming a checkpoint, changing offset and non-playing samples do not trigger pauses', () => {
  const sample = createCueClock();
  sample(cues, 0.8, true, true, 1);
  assert.deepEqual(sample(cues, 1.05, true, true, 1, true), { index: 1, pause: false });
  assert.equal(sample(cues, 0.1, true, true, 1).pause, false);
  assert.equal(sample(cues, 1.1, true, true, 1).pause, false);
  sample(cues, 0.8, true, true, 1, true);
  assert.equal(sample(cues, 1.05, false, true, 1).pause, false);
  sample(cues, 0.8, true, false, 1);
  assert.equal(sample(cues, 1.05, true, false, 1).pause, false);
  sample(cues, 0.8, true, true, 1);
  assert.equal(sample(cues, 1.05, true, true, 1).pause, true);
});

const rapid = [
  { seconds: 0, endSeconds: 1 },
  { seconds: 1, endSeconds: 1.1 },
  { seconds: 1.1, endSeconds: 1.18 },
  { seconds: 1.18, endSeconds: 3 },
];

test('each short line crossed in one tick gets one pause, even after the player drifts while stopping', () => {
  const sample = createCueClock();
  sample(rapid, 0.95, true, true, 2);
  for (const [index, time] of [1.2, 1.7, 2.2].entries()) {
    const result = sample(rapid, time, true, true, 2);
    assert.equal(result.index, index);
    assert.equal(result.pause, true);
    assert.equal(result.holding, true);
    const stopped = sample(rapid, time + 0.01, false, true, 2);
    assert.equal(stopped.index, index);
    assert.equal(stopped.pause, false);
    assert.equal(stopped.holding, true);
    assert.equal(sample(rapid, time + 0.01, true, true, 2).pause, false);
  }
  assert.deepEqual(sample(rapid, 2.5, true, true, 2), { index: 3, pause: false });
  assert.equal(sample(rapid, 3, true, true, 2).pause, true);
});

test('seeking, a large time jump or disabling auto-pause discards pending short lines', () => {
  for (const [time, autoPause, seek] of [[1.3, true, true], [2, true, false], [1.2, false, false]]) {
    const sample = createCueClock();
    sample(rapid, 0.95, true, true, 1);
    assert.equal(sample(rapid, 1.2, true, true, 1).pause, true);
    assert.deepEqual(sample(rapid, time, true, autoPause, 1, seek), { index: 3, pause: false });
    assert.deepEqual(sample(rapid, time + 0.1, true, true, 1), { index: 3, pause: false });
  }
});

test('a short cue entirely between ticks at double speed still pauses', () => {
  const sample = createCueClock();
  const list = [{ seconds: 1, endSeconds: 1.1 }, { seconds: 1.2, endSeconds: 2 }];
  assert.deepEqual(sample(list, 0.8, true, true, 2), { index: -1, pause: false });
  assert.deepEqual(sample(list, 1.3, true, true, 2), { index: 0, pause: true, holding: true });
  assert.deepEqual(sample([], 1.3, true, true, 2, true), { index: -1, pause: false });
});

function mockRoute(t) {
  // Exercise the actual route handler without starting Auth.js or a backend.
  const ts = require('typescript');
  const source = require('node:fs').readFileSync(require.resolve('../app/api/v1/[...path]/route.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const origin = 'https://example.test';
  const accountB = crypto.randomUUID();
  const upstream = t.mock.fn(async () => new Response(null, { status: 204 }));
  const imports = {
    '@/auth': { auth: async () => ({ accountId: accountB }) },
    '@/lib/backend': { backendFetch: upstream },
    '@/lib/login-rate': {},
    '@/lib/local-catalog': { publicCatalogUrl: () => null },
  };
  const route = {};
  new Function('exports', 'require', 'process', outputText)(route, (name) => imports[name], { env: { AUTH_URL: origin } });
  t.mock.method(global, 'fetch', async (path, options) => {
    const request = new Request(origin + path, { ...options, headers: { ...options.headers, origin } });
    const params = Promise.resolve({ path: path.slice('/api/v1/'.length).split('/').map(decodeURIComponent) });
    return route[options.method](request, { params });
  });
  return { upstream, accountB };
}

test('approval DELETE forwards the exact draft ID without changing other DELETE requests', async (t) => {
  const { upstream } = mockRoute(t);
  const episode = crypto.randomUUID();
  const draftId = crypto.randomUUID();
  const url = '/api/v1/editorial/episodes/' + episode;
  const options = { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ draftId }) };
  assert.equal((await fetch(url + '/approval', options)).status, 204);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(upstream.mock.calls[0].arguments[1].body)), { draftId });
  assert.equal((await fetch(url + '/publication', { method: 'DELETE' })).status, 204);
  assert.equal(upstream.mock.calls[1].arguments[1].body, undefined);
});

test('a stale tab cannot save bookmarks or a checkpoint under the new session', async (t) => {
  const { upstream, accountB } = mockRoute(t);
  const accountA = crypto.randomUUID();
  const episode = crypto.randomUUID();
  const conflict = { status: 409, code: 'ACCOUNT_CHANGED' };
  await assert.rejects(endpoints.saveCheckpoint(episode, 5000, accountA), conflict);
  await assert.rejects(endpoints.saveBookmark({ entryId: 'jmdict:123' }, accountA), conflict);
  await assert.rejects(endpoints.removeBookmark('word:jmdict:123', accountA), conflict);
  assert.equal(upstream.mock.callCount(), 0);
  await endpoints.saveCheckpoint(episode, 1000, accountB);
  assert.equal(upstream.mock.callCount(), 1);
  assert.equal(upstream.mock.calls[0].arguments[1].accountId, accountB);
});
