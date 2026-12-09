const assert = require('node:assert/strict');
const test = require('node:test');
const { importCandidates } = require('../dist/anime-catalog');
const { assessVideo, validateEvidence } = require('../dist/catalog/anime-verification');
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

test('catalog contains 35 unique staged candidates across the three priorities', () => {
  assert.equal(manifest.length, 35);
  assert.equal(new Set(manifest.map((item) => item.slug)).size, 35);
  for (const [priority, size] of [['A', 9], ['B', 8], ['C', 18]]) {
    assert.equal(manifest.filter((item) => item.priority === priority).length, size);
  }
  assert.ok(manifest.every((item) => ['DISCOVERED', 'PENDING_VERIFICATION'].includes(item.verificationStatus)));
});

test('import uses a single insert that skips unique conflicts and never updates editor changes', async () => {
  const persisted = new Map();
  const series = { createMany: async ({ skipDuplicates, data }) => {
    assert.equal(skipDuplicates, true);
    const newRows = data.filter((row) => !persisted.has(row.slug));
    newRows.forEach((row) => persisted.set(row.slug, row));
    return { count: newRows.length };
  } };
  assert.deepEqual(await importCandidates({ series }, manifest), { imported: 35, skipped: 0, needsReview: 35 });
  persisted.get(manifest[0].slug).level = 'N1';
  assert.deepEqual(await importCandidates({ series }, manifest), { imported: 0, skipped: 35, needsReview: 35 });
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
