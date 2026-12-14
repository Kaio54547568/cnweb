const assert = require('node:assert/strict');
const test = require('node:test');
const { Puku } = require('../dist/puku/puku.js');
const { ApiProblem } = require('../dist/http.js');
const { episodeReadAccess } = require('../dist/catalog/access.js');

const episodeId = '00000000-0000-4000-8000-000000000001';
const cueId = '00000000-0000-4000-8000-000000000002';
const request = { messages: [{ role: 'user', text: '食べる nghĩa là gì?' }] };

function service(overrides = {}) {
  return new Puku(
    overrides.db ?? {},
    overrides.dictionary ?? {},
    overrides.identity ?? { requireActor: async () => { throw new ApiProblem(401, 'UNAUTHENTICATED', 'Sign in'); } },
    overrides.limit ?? {},
  );
}

function configureGemini(t) {
  const previous = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-only';
  t.after(() => {
    if (previous === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previous;
  });
}

test('Puku serves the Sổ tay guide without a session or Gemini', async () => {
  const result = await service().answer({ messages: [{ role: 'user', text: 'Làm sao để lưu từ vào Sổ tay?' }] });
  assert.match(result.answer, /Lưu vào sổ tay/);
});

test('Puku requires a session for language questions and validates context IDs', async () => {
  const puku = service();
  await assert.rejects(puku.answer(request), { code: 'UNAUTHENTICATED' });
  await assert.rejects(puku.answer({ ...request, context: { episodeId } }), { code: 'INVALID_PUKU_REQUEST' });
});

test('Puku looks up the published cue and forwards only its learning context to Gemini', async (t) => {
  configureGemini(t);
  const now = new Date('2026-12-11T00:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now });
  const rateChecks = [];
  const puku = service({
    db: { episode: { findFirst: async (query) => {
      assert.deepEqual(query.where, { id: episodeId, ...episodeReadAccess(true) });
      assert.deepEqual(query.select.published.where, { approvedAt: { not: null } });
      assert.equal(query.select.published.select.lines.where.cueId, cueId);
      return { published: { lines: [{ text: '魚を食べる。', translationVi: 'Ăn cá.' }] } };
    } } },
    dictionary: { lookup: async (term) => {
      assert.equal(term, '食べる');
      return { entries: [{ headword: term, readings: ['たべる'], glosses: [{ lang: 'vi', text: 'ăn' }] }] };
    } },
    identity: { requireActor: async () => ({ id: 'private-account-id' }) },
    limit: { check: async (bucket) => rateChecks.push(bucket) },
  });
  const gemini = t.mock.method(global, 'fetch', async (url, options) => {
    assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com');
    assert.equal(options.headers['x-goog-api-key'], 'test-only');
    assert.match(options.body, /魚を食べる/);
    assert.match(options.body, /たべる/);
    assert.doesNotMatch(options.body, /private-account-id|00000000-0000-4000/);
    return Response.json({ candidates: [{ content: { parts: [{ text: '食べる đọc là たべる, nghĩa là ăn.' }] } }] });
  });
  assert.match((await puku.answer({ ...request, context: { episodeId, cueId } })).answer, /nghĩa là ăn/);
  assert.deepEqual(rateChecks, ['puku-minute', 'puku-day']);
  assert.equal(gemini.mock.callCount(), 1);
});

test('Puku refuses a cue outside the published revision before calling Gemini', async (t) => {
  configureGemini(t);
  const gemini = t.mock.method(global, 'fetch', async () => { throw new Error('Unexpected Gemini call'); });
  const puku = service({
    db: { episode: { findFirst: async () => ({ published: { lines: [] } }) } },
    identity: { requireActor: async () => ({ id: 'test-account' }) },
    limit: { check: async () => assert.fail('A missing cue must not consume quota') },
  });
  await assert.rejects(puku.answer({ ...request, context: { episodeId, cueId } }), { code: 'PUKU_CUE_NOT_FOUND' });
  assert.equal(gemini.mock.callCount(), 0);
});
