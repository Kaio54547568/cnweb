const assert = require('node:assert/strict');
const test = require('node:test');
const { importCandidates } = require('../dist/anime-catalog');
const { assessVideo, episodeCandidate, scanChannel, validateEvidence } = require('../dist/catalog/anime-verification');
const { downloadJapaneseCaption, japaneseCaptions } = require('../dist/subtitles/youtube-captions');
const { alignTranscript, alignAsrSource } = require('../dist/transcript-import');

test('ASR uses verified source time and admin correction before clipping to the episode', () => {
  const original = [{ startMs: 0, endMs: 1200, text: 'こんにちは' }];
  assert.deepEqual(alignAsrSource(original), original);
  const shifted = alignAsrSource(original, 50.2, -300);
  assert.deepEqual(alignTranscript(shifted, 50_000, 51_000), [{ startMs: 0, endMs: 1000, text: 'こんにちは' }]);
  assert.equal(original[0].startMs, 0);
});
const manifest = require('../prisma/anime-catalog.json');

const evidence = {
  youtubeId: '___________', channelId: 'UC' + '_'.repeat(22),
  contentType: 'full_episode', originalAudio: 'ja', seasonNumber: 1, episodeNumber: 1,
  durationSeconds: 91, publisherSource: 'https://example.test/publisher',
  episodeSource: 'https://example.test/episode', reviewer: 'Test fixture',
};
const checkedAt = new Date('2026-12-09T00:00:00Z');
const video = {
  id: evidence.youtubeId,
  snippet: { channelId: evidence.channelId, defaultAudioLanguage: 'ja-JP', liveBroadcastContent: 'none' },
  status: { privacyStatus: 'public', embeddable: true },
  contentDetails: { duration: 'PT1M31S', regionRestriction: { allowed: ['VN'] } },
};

test('catalog contains 36 unique series across the three priorities', () => {
  assert.equal(manifest.length, 36);
  assert.equal(new Set(manifest.map((item) => item.slug)).size, 36);
  for (const [priority, size] of [['A', 10], ['B', 8], ['C', 18]]) {
    assert.equal(manifest.filter((item) => item.priority === priority).length, size);
  }
  assert.ok(manifest.every((item) => ['DISCOVERED', 'PENDING_VERIFICATION', 'VERIFIED'].includes(item.verificationStatus)));
});

test('import uses a single insert that skips unique conflicts and never updates editor changes', async () => {
  const persisted = new Map();
  const series = { createMany: async ({ skipDuplicates, data }) => {
    assert.equal(skipDuplicates, true);
    const newRows = data.filter((row) => !persisted.has(row.slug));
    newRows.forEach((row) => persisted.set(row.slug, row));
    return { count: newRows.length };
  } };
  assert.deepEqual(await importCandidates({ series }, manifest), { imported: 36, skipped: 0, needsReview: 36 });
  persisted.get(manifest[0].slug).level = 'N1';
  assert.deepEqual(await importCandidates({ series }, manifest), { imported: 0, skipped: 36, needsReview: 36 });
  assert.equal(persisted.get(manifest[0].slug).level, 'N1');
});

test('verification requires a video ID and editorial confirmation of full episodes', () => {
  validateEvidence(evidence);
  assert.throws(() => validateEvidence({ ...evidence, youtubeId: undefined }));
  assert.throws(() => validateEvidence({ ...evidence, contentType: 'trailer' }));
  assert.throws(() => validateEvidence({ ...evidence, originalAudio: 'en' }));
});

test('verification handles removal, embed denial, territory restrictions, audio and expiration', () => {
  const assess = (input, lookup) => assessVideo(input, lookup, checkedAt);
  assert.equal(assess(evidence, video).status, 'VERIFIED');
  assert.equal(assess(evidence, undefined).reason, 'not_public');
  assert.equal(assess(evidence, { ...video, status: { ...video.status, embeddable: false } }).reason, 'embed_disabled');
  assert.equal(assess(evidence, { ...video, status: { ...video.status, embeddable: false } }).status, 'EXTERNAL_ONLY');
  assert.equal(assess(evidence, {
    ...video, contentDetails: { duration: 'PT1M31S', regionRestriction: { allowed: [] } },
  }).reason, 'region_blocked');
  const unknownRegion = { ...video, contentDetails: { duration: 'PT1M31S' } };
  assert.equal(assess(evidence, unknownRegion).reason, 'region_unverified');
  assert.equal(assess({ ...evidence, vietnamPlaybackCheckedAt: checkedAt.toISOString() }, unknownRegion).status, 'VERIFIED');
  assert.equal(assess({ ...evidence, expiresAt: checkedAt.toISOString() }, video).status, 'EXPIRED');
  assert.equal(assess(evidence, {
    ...video, snippet: { ...video.snippet, defaultAudioLanguage: 'en' },
  }).reason, 'metadata_mismatch');
});

test('segments accept only verified bounds inside the source video and use relative duration', () => {
  const segment = { ...evidence, contentType: 'segment', startSeconds: 20, endSeconds: 51 };
  validateEvidence(segment);
  assert.equal(assessVideo(segment, video, checkedAt).duration, 31);
  assert.throws(() => validateEvidence({ ...segment, endSeconds: 92 }));
  assert.throws(() => validateEvidence({ ...segment, endSeconds: undefined }));
  validateEvidence({ ...evidence, contentType: 'compilation', episodeNumber: null });
});

test('channel scan follows upload and public playlist pages and filters videos by source and content', async (t) => {
  const ids = { trailer: 'Trailer0000', late: 'LaterEp0001', other: 'OtherEp0001', shortEpisode: 'ShortEp0001' };
  function entry(id) { return { snippet: { resourceId: { videoId: id } } }; }
  t.mock.method(globalThis, 'fetch', async (url) => {
    const p = url.searchParams;
    const path = url.pathname.split('/').at(-1);
    if (path === 'channels') return Response.json({ items: [{ id: evidence.channelId,
      contentDetails: { relatedPlaylists: { uploads: 'uploads' } } }] });
    if (path === 'playlists') return Response.json({ items: [{ id: 'public', status: { privacyStatus: 'public' } }] });
    if (path === 'playlistItems') {
      if (p.get('playlistId') === 'public') return Response.json({ items: [entry(ids.late), entry(ids.shortEpisode)] });
      if (p.get('pageToken')) return Response.json({ items: [entry(ids.late), entry(ids.other)] });
      return Response.json({ items: [entry(ids.trailer)], nextPageToken: 'more' });
    }
    const titles = { [ids.trailer]: '第200話 予告', [ids.other]: 'Episode 99',
      [ids.late]: '公式 第２００話', [ids.shortEpisode]: '第1話' };
    return Response.json({ items: p.get('id').split(',').map((id) => ({
      ...video, id, snippet: { ...video.snippet, title: titles[id], channelId: id === ids.other ? 'other' : evidence.channelId,
        description: '配信期間：2026年12月19日まで' },
    })) });
  });
  const scan = await scanChannel('@example', 'mock-key');
  assert.deepEqual(scan.checkedPlaylists, ['uploads', 'public']);
  assert.equal(scan.videosChecked, 4);
  assert.equal(scan.truncated, false);
  assert.deepEqual(scan.candidates.map(({ title }) => title), ['公式 第２００話', '第1話']);
  assert.ok(scan.candidates.every(({ status, releaseNotes }) => status === 'DISCOVERED' && releaseNotes.length === 1));
  assert.ok(episodeCandidate({
    ...video, snippet: { ...video.snippet, title: '【期間限定配信】宇宙船サジタリウス ＜1～3話＞' },
  }, evidence.channelId));
});

test('caption discovery prefers standard Japanese and keeps download separately authorized', async (t) => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, config) => {
    calls.push(url.pathname);
    if (url.pathname.endsWith('/standard')) {
      assert.equal(config.headers.Authorization, 'Bearer authorized');
      return new Response('WEBVTT');
    }
    return Response.json({ items: [
      { id: 'auto', snippet: { videoId: evidence.youtubeId, language: 'ja', trackKind: 'ASR', status: 'serving' } },
      { id: 'english', snippet: { videoId: evidence.youtubeId, language: 'en', trackKind: 'standard', status: 'serving' } },
      { id: 'standard', snippet: { videoId: evidence.youtubeId, language: 'ja-JP', trackKind: 'standard', status: 'serving' } },
    ] });
  });
  const tracks = await japaneseCaptions(evidence.youtubeId, { key: 'test' });
  assert.deepEqual(tracks.map(({ kind }) => kind), ['STANDARD', 'ASR']);
  assert.equal(calls.length, 1);
  await assert.rejects(downloadJapaneseCaption(evidence.youtubeId, ''), { status: 401 });
  assert.equal(calls.length, 1);
  const downloaded = await downloadJapaneseCaption(evidence.youtubeId, 'authorized');
  assert.equal(downloaded.track.id, 'standard');
  assert.equal(downloaded.content, 'WEBVTT');
  assert.deepEqual(alignTranscript([{ startMs: 100, endMs: 400, text: 'あ' }, { startMs: 410, endMs: 900, text: 'い' }],
    200, 600), [{ startMs: 0, endMs: 200, text: 'あ' }, { startMs: 210, endMs: 400, text: 'い' }]);
});
