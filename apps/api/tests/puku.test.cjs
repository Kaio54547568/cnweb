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

const notes = require('../dist/puku/video-summaries.json');
const { describeVideo, videoQuestion } = require('../dist/puku/video-context.js');
const { readableEpisodes } = require('../dist/catalog/access.js');
const search = (text) => ({ messages: [{ role: 'user', text }] });
const screenshot = 'Tôi muốn tìm một bộ anime, khung cảnh đẹp và nhiều cơ hội để thực hành shading hãy rcmp cho tôi xem bộ nào';
const video = {
  title: '第1話〜第5話「だからそーじゃなくてっ」ほか', youtubeId: '4NB_z3N9ZrA', episodeNumber: 1, startSeconds: 0,
  endSeconds: null, series: { slug: 'atashinchi', title: 'あたしンち', genre: 'Đời thường', description: '' },
  published: { _count: { lines: 2 } }, durationMs: 60000,
};

function catalog(findMany) {
  return service({
    db: { episode: { findMany } },
    identity: { requireActor: async () => ({ id: 'private-account-id' }) },
    limit: { check: async () => {} },
  });
}

test('Puku has one note per catalog source segment and never reuses it for a replacement', () => {
  const sources = require('../prisma/anime-video-sources.json');
  const series = require('../prisma/anime-catalog.json');
  assert.equal(notes.videos.length, sources.length);
  assert.deepEqual(notes.series.map(s => s.slug).sort(), series.map(s => s.slug).sort());
  for (const source of sources) {
    const id = new URL(source.sourceUrl).searchParams.get('v');
    const clip = notes.videos.filter(v => v.series === source.slug && v.youtubeId === id &&
      v.startSeconds === (source.startSeconds ?? 0) && v.endSeconds === (source.endSeconds ?? null));
    assert.equal(clip.length, 1);
    assert.equal(clip[0].titleJa, source.titleJa);
    assert.ok(clip[0].summaryVi && ['title', 'series-and-range', 'catalog-note'].includes(clip[0].basis));
  }
  assert.equal(describeVideo({ ...video, startSeconds: 30 }).summary, undefined);
  assert.equal(describeVideo({ ...video, youtubeId: 'new-source1' }).summary, undefined);
  assert.equal(describeVideo({ ...video, series: null }).summary, undefined);
  assert.equal(videoQuestion('Làm thế nào để xem video?'), undefined);
});

test('Puku suggests a playable anime for shadowing, even if Gemini only gives navigation steps', async (t) => {
  configureGemini(t);
  const now = new Date('2026-12-14T00:00:00Z');
  t.mock.timers.enable({ apis: ['Date'], now });
  let query;
  const puku = catalog(async (q) => { query = q; return [video]; });
  const gemini = t.mock.method(global, 'fetch', async () => Response.json({
    candidates: [{ content: { parts: [{ text: 'Bạn hãy mở Kho nội dung.' }] } }],
  }));
  const { answer } = await puku.answer(search(screenshot));
  assert.deepEqual(query.where.AND[0], readableEpisodes(true, now));
  assert.ok(query.where.AND.some((f) => f.series?.is.animeNarrative));
  assert.deepEqual(query.select.published.where, { approvedAt: { not: null } });
  assert.equal(gemini.mock.callCount(), 1);
  const body = gemini.mock.calls[0].arguments[1].body;
  assert.match(body, /Tachibana/);
  assert.doesNotMatch(body, /private-account-id|4NB_z3N9ZrA|Conan|animeEvidence|youtubeId/);
  assert.match(answer, /Atashin'chi/);
  assert.match(answer, /Theo tiêu đề/);
  assert.match(answer, /chưa có dữ liệu để đánh giá hình ảnh/);
  assert.match(answer, /shadowing/);
});

test('Puku selects the named series and episode, and preserves a grounded model answer', async (t) => {
  configureGemini(t);
  let query;
  const puku = catalog(async (q) => { query = q; return [video]; });
  const text = "Theo tiêu đề Atashin'chi tập 1, câu chuyện xoay quanh nhà Tachibana.";
  t.mock.method(global, 'fetch', async () => Response.json({ candidates: [{ content: { parts: [{ text }] } }] }));
  assert.equal((await puku.answer(search('Tóm tắt あたしンち tập 1'))).answer, text);
  assert.ok(query.where.AND.some(f => f.series?.is.slug === 'atashinchi'));
  assert.ok(query.where.AND.some(f => f.episodeNumber === 1));
});

test('An empty or unavailable catalog never advertises offline notes as playable', async (t) => {
  configureGemini(t);
  const gemini = t.mock.method(global, 'fetch', async () => { throw new Error('unexpected model call'); });
  const request = search('Gợi ý anime để luyện shadowing');
  await assert.rejects(service().answer(request), { code: 'UNAUTHENTICATED' });
  const empty = await catalog(async () => []).answer(request);
  assert.match(empty.answer, /chưa tìm được/);
  assert.doesNotMatch(empty.answer, /Chiikawa|Rilakkuma/);
  const outage = await catalog(async () => { throw new Error('internal db error'); }).answer(request);
  assert.match(outage.answer, /chưa xác nhận/);
  assert.match(outage.answer, /Rilakkuma/);
  assert.doesNotMatch(outage.answer, /http|internal db error|Tập 1/);
  assert.equal(gemini.mock.callCount(), 0);
});

test('Puku uses approved video metadata on model outage without exposing identifiers', async (t) => {
  configureGemini(t);
  const puku = catalog(async () => [video]);
  t.mock.method(global, 'fetch', async () => new Response(null, { status: 503 }));
  const { answer } = await puku.answer(search('Tôi muốn tìm một bộ anime, khung cảnh đẹp và nhiều cơ hội để thực hành shadowing. Gợi ý cho tôi một bộ.'));
  assert.match(answer, /Atashin'chi/);
  assert.doesNotMatch(answer, /4NB_z3N9ZrA|private-account-id/);
});
