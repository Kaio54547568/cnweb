const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHmac, randomBytes, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { Editorial } = require('../dist/subtitles/editorial');
const { expireAnime } = require('../dist/anime-catalog');
const { episodeMeta } = require('../dist/catalog/views');
const { Learning } = require('../dist/learning/learning');
const { Puku } = require('../dist/puku/puku');

test('verified licensed media can play before subtitle publication', () => {
  const url = 'https://upload.wikimedia.org/wikipedia/commons/0/00/test.webm';
  const episode = {
    youtubeId: 'commons:test-media', animeStatus: 'VERIFIED', animeVerifiedUntil: new Date(Date.now() + 60_000),
    genre: 'Education', animeEvidence: {
      licensedMedia: { url, attribution: 'Test', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' },
    },
  };
  const card = episodeMeta(episode);
  assert.equal(card.videoStatus, 'VIDEO_PLAYABLE');
  assert.equal(card.subtitleStatus, 'SUBTITLE_NOT_AVAILABLE');
  assert.equal(card.externalMedia.url, url);
  assert.equal(card.youtubeUrl, null);
  assert.equal(episodeMeta({ ...episode, animeVerifiedUntil: new Date(0) }).externalMedia, null);
});

const key = randomBytes(32).toString('hex');
const port = process.env.CATALOG_TEST_PORT ?? '3302';
const base = 'http://127.0.0.1:' + port + '/api/v1';

function bearer(sub) {
  const iat = Math.floor(Date.now() / 1000);
  const encoded = Buffer.from(JSON.stringify({
    iss: 'cnweb-web', aud: 'cnweb-api', purpose: 'session', sub, iat, exp: iat + 30,
  })).toString('base64url');
  const signature = createHmac('sha256', Buffer.from(key, 'hex')).update(encoded).digest('base64url');
  return 'Bearer ' + encoded + '.' + signature;
}

async function seedEpisode(db, data, withSubtitles = true) {
  const episode = await db.episode.create({ data: { youtubeId: randomBytes(8).toString('base64url').slice(0, 11), ...data } });
  if (!withSubtitles) return episode;
  const revision = await db.subtitleRevision.create({
    data: { episodeId: episode.id, requestId: randomUUID(), nlpStatus: 'READY', approvedAt: new Date() },
  });
  const cueId = randomUUID();
  await db.subtitleCue.create({ data: { episodeId: episode.id, id: cueId } });
  await db.subtitleLine.create({ data: {
    revisionId: revision.id, episodeId: episode.id, cueId, ordinal: 0, startMs: 0, endMs: 1000,
    text: 'こんにちは', translationVi: 'Xin chào',
  } });
  return db.episode.update({ where: { id: episode.id }, data: { publishedId: revision.id, draftId: revision.id } });
}

test('catalog and learning expose card metadata', async (t) => {
  assert.ok(process.env.DATABASE_URL && process.env.REDIS_URL, 'Use a test PostgreSQL and Redis');
  const db = new PrismaClient();
  const tag = randomBytes(4).toString('hex');
  const output = [];
  const api = spawn(process.execPath, ['dist/api.js'], {
    env: { ...process.env, PORT: port, BACKEND_ASSERTION_KEY: key },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [api.stdout, api.stderr]) stream.on('data', (chunk) => output.push(chunk.toString()));
  const request = (path, options = {}) => fetch(base + path, { ...options, signal: AbortSignal.timeout(3000) });

  try {
    const channel = await db.channel.create({ data: { name: 'Channel ' + tag } });
    const series = await db.series.create({ data: {
      slug: 'series-' + tag, title: 'Series ' + tag, description: 'Mô tả ' + tag, level: 'N4', channelId: channel.id,
    } });
    const second = await seedEpisode(db, { title: 'B ' + tag, seriesId: series.id, episodeNumber: 2, visibility: 'SAMPLE' });
    const first = await seedEpisode(db, {
      title: 'A ' + tag, seriesId: series.id, episodeNumber: 1, durationMs: 90_000,
    });
    await seedEpisode(db, { title: 'Hidden ' + tag, seriesId: series.id, episodeNumber: 3 }, false);
    const account = await db.account.create({ data: {} });
    for (const [episode, positionMs] of [[first, 30_000], [second, 5_000]]) {
      await db.checkpoint.create({ data: { accountId: account.id, episodeId: episode.id, positionMs } });
    }

    for (let attempt = 0; attempt < 60; attempt += 1) {
      if ((await request('/health/live').catch(() => null))?.ok) break;
      await delay(200);
    }

    // Series list: counts only published episodes, thumbnail from episode number 1.
    const list = await (await request('/series')).json();
    const found = list.find((item) => item.slug === series.slug);
    assert.equal(found.description, 'Mô tả ' + tag);
    assert.equal(found.episodeCount, 2);
    assert.equal(found.thumbnailUrl, `https://i.ytimg.com/vi/${first.youtubeId}/hqdefault.jpg`);

    // Episode search carries the card fields.
    const search = await (await request('/episodes?series=' + series.slug)).json();
    assert.deepEqual(search.episodes.map((item) => item.title), ['A ' + tag, 'B ' + tag]);
    assert.equal(search.episodes[0].durationMs, 90_000);
    assert.equal(search.episodes[0].level, 'N4');
    assert.equal(search.episodes[0].channelName, 'Channel ' + tag);
    assert.equal(search.episodes[0].thumbnailUrl, `https://i.ytimg.com/vi/${first.youtubeId}/hqdefault.jpg`);

    // Episode detail carries series metadata next to the cues.
    const detail = await (await request('/episodes/' + second.id, { headers: { Authorization: bearer(account.id) } })).json();
    assert.equal(detail.seriesSlug, series.slug);
    assert.equal(detail.seriesTitle, series.title);
    assert.equal(detail.episodeNumber, 2);
    assert.equal(detail.visibility, 'SAMPLE');
    assert.equal(detail.level, 'N4');
    assert.equal(detail.cues.length, 1);

    // Checkpoints: default latest list, then an explicit ID list.
    const headers = { Authorization: bearer(account.id) };
    const latest = await (await request('/learning/checkpoints', { headers })).json();
    assert.equal(latest.items.length, 2);
    const requested = await (await request(
      '/learning/checkpoints?episodeId=' + first.id + '&episodeId=' + first.id, { headers: { Authorization: bearer(account.id) } },
    )).json();
    assert.equal(requested.items.length, 1);
    assert.equal(requested.items[0].episodeId, first.id);
    assert.equal(requested.items[0].positionMs, 30_000);
    assert.equal(requested.items[0].durationMs, 90_000);
    assert.equal(requested.items[0].episodeNumber, 1);
    assert.equal(requested.items[0].seriesTitle, series.title);
    assert.equal(requested.items[0].title, 'A ' + tag);

    // CMS can set and clear the duration through grouping.
    const editor = await db.account.create({ data: { role: 'EDITOR' } });
    const standalone = await seedEpisode(db, { title: 'Solo ' + tag, channelId: channel.id }, false);
    const put = (body) => request('/editorial/episodes/' + standalone.id + '/grouping', {
      method: 'PUT', body: JSON.stringify(body),
      headers: { Authorization: bearer(editor.id), 'Content-Type': 'application/json' },
    });
    assert.equal((await (await put({ durationMs: 123_000 })).json()).durationMs, 123_000);
    assert.equal((await (await put({})).json()).durationMs, 123_000);
    assert.equal((await (await put({ durationMs: null })).json()).durationMs, null);
    assert.equal((await put({ durationMs: -5 })).status, 400);

    const tooMany = Array.from({ length: 33 }, () => 'episodeId=' + randomUUID()).join('&');
    assert.equal((await request('/learning/checkpoints?' + tooMany, { headers: { Authorization: bearer(account.id) } })).status, 400);
    assert.equal((await request('/learning/checkpoints?episodeId=nope', { headers: { Authorization: bearer(account.id) } })).status, 400);

    // Bookmarks: ruby on cues, word source, summary.
    const ruby = [['今日', 'きょう'], ['は', null]];
    const rubyEpisode = await seedEpisode(db, { title: 'Ruby ' + tag });
    await db.subtitleLine.updateMany({ where: { episodeId: rubyEpisode.id }, data: { tokens: ruby } });
    const rubyCue = (await db.subtitleLine.findFirst({ where: { episodeId: rubyEpisode.id } })).cueId;
    const entryId = 'jmdict:' + (9_000_000 + Math.floor(Math.random() * 99_999));
    await db.dictionaryEntry.create({ data: { id: entryId, headword: '今日', readings: ['きょう'], glosses: [] } });
    const json = { Authorization: bearer(account.id), 'Content-Type': 'application/json' };
    const post = (body) => request('/learning/bookmarks', {
      method: 'POST', body: JSON.stringify(body), headers: { ...json, Authorization: bearer(account.id) },
    });
    assert.equal((await post({ episodeId: rubyEpisode.id, cueId: rubyCue })).status, 200);
    assert.equal((await post({ entryId, sourceEpisodeId: rubyEpisode.id })).status, 400);
    assert.equal((await post({ entryId, sourceEpisodeId: rubyEpisode.id, sourceCueId: randomUUID() })).status, 404);
    assert.equal((await post({ entryId, sourceEpisodeId: rubyEpisode.id, sourceCueId: rubyCue })).status, 200);
    assert.equal((await post({ episodeId: rubyEpisode.id, cueId: rubyCue, sourceCueId: rubyCue })).status, 400);

    const read = () => request('/learning/bookmarks', { headers: { Authorization: bearer(account.id) } }).then((r) => r.json());
    let items = (await read()).items;
    const cueItem = items.find((item) => item.kind === 'cue');
    assert.deepEqual(cueItem.cue.ruby, ruby);
    assert.equal(cueItem.cue.id, rubyCue);
    const wordItem = items.find((item) => item.kind === 'word');
    assert.deepEqual(wordItem.source, { episodeId: rubyEpisode.id, episodeTitle: 'Ruby ' + tag, cueId: rubyCue, startMs: 0 });
    const summary = await (await request('/learning/bookmarks/summary', { headers: { Authorization: bearer(account.id) } })).json();
    assert.deepEqual(summary, { words: 1, cues: 1 });

    // Unpublishing hides the source but keeps the word bookmark.
    await db.episode.update({ where: { id: rubyEpisode.id }, data: { publishedId: null } });
    items = (await read()).items;
    assert.equal(items.find((item) => item.kind === 'word').source, null);
    assert.equal(items.find((item) => item.kind === 'cue').available, false);


    // Dictionary entries carry parts of speech and an optional JLPT level.
    const posId = 'jmdict:' + (8_000_000 + Math.floor(Math.random() * 99_999));
    await db.dictionaryEntry.create({ data: { id: posId, headword: '勉強' + tag, readings: ['べんきょう'],
      glosses: [], partsOfSpeech: ['noun (common) (futsuumeishi)'] } });
    await db.dictionaryTerm.create({ data: { term: '勉強' + tag, entryId: posId } });
    const looked = await (await request('/dictionary?q=' + encodeURIComponent('勉強' + tag))).json();
    assert.deepEqual(looked.entries[0].partsOfSpeech, ['noun (common) (futsuumeishi)']);
    assert.equal(looked.entries[0].jlptLevel, null);
    await post({ entryId: posId });
    const wordsAfter = (await read()).items.filter((item) => item.kind === 'word');
    assert.deepEqual(wordsAfter.find((item) => item.entry.id === posId).entry.partsOfSpeech,
      ['noun (common) (futsuumeishi)']);


    // Standalone episodes carry their own level and genre; series episodes inherit.
    const genreName = 'Genre' + tag;
    const labelled = await seedEpisode(db, { title: 'Labelled ' + tag });
    const label = (episodeId, body) => request('/editorial/episodes/' + episodeId + '/grouping', {
      method: 'PUT', body: JSON.stringify(body),
      headers: { Authorization: bearer(editor.id), 'Content-Type': 'application/json' },
    });
    const labelled200 = await (await label(labelled.id, { level: 'N3', genre: genreName })).json();
    assert.equal(labelled200.level, 'N3');
    assert.equal(labelled200.genre, genreName);
    assert.equal((await label(labelled.id, { level: 'N9' })).status, 400);
    assert.equal((await label(labelled.id, { seriesId: series.id, level: 'N3' })).status, 400);

    const byLevel = await (await request('/episodes?level=N3&q=' + tag)).json();
    assert.deepEqual(byLevel.episodes.map((item) => item.title), ['Labelled ' + tag]);
    assert.equal(byLevel.episodes[0].level, 'N3');
    assert.equal(byLevel.episodes[0].genre, genreName);
    const byGenre = await (await request('/episodes?genre=' + genreName.toLowerCase())).json();
    assert.deepEqual(byGenre.episodes.map((item) => item.title), ['Labelled ' + tag]);
    const byQuery = await (await request('/episodes?q=' + genreName)).json();
    assert.deepEqual(byQuery.episodes.map((item) => item.title), ['Labelled ' + tag]);
    const filters = await (await request('/episodes/filters')).json();
    assert.ok(filters.levels.includes('N3'));
    assert.ok(filters.genres.includes(genreName));
    // Series level filter still finds series episodes.
    const seriesLevel = await (await request('/episodes?level=N4&series=' + series.slug)).json();
    assert.equal(seriesLevel.episodes.length, 2);

    // Joining a series clears the standalone labels.
    const joined = await (await label(labelled.id, { seriesId: series.id, episodeNumber: 9 })).json();
    assert.equal(joined.level, null);
    assert.equal(joined.genre, null);

    // Creating an episode accepts level and genre for standalone episodes only.
    const create = (body) => request('/editorial/episodes', {
      method: 'POST', body: JSON.stringify({ youtubeId: 'abcdefghijk', title: 'Created ' + tag, ...body }),
      headers: { Authorization: bearer(editor.id), 'Content-Type': 'application/json' },
    });
    const created = await create({ level: 'N2', genre: genreName, durationMs: 60_000 });
    assert.equal(created.status, 201);
    const createdBody = await created.json();
    assert.equal(createdBody.level, 'N2');
    assert.equal(createdBody.genre, genreName);
    assert.equal(createdBody.durationMs, 60_000);
    assert.equal((await create({ level: 'N0' })).status, 400);
    assert.equal((await create({ seriesId: series.id, genre: genreName })).status, 400);
    const inherited = await (await create({ seriesId: series.id, episodeNumber: 20 })).json();
    assert.equal(inherited.level, null);
    assert.equal(inherited.genre, null);

    // Series detail lists readable episodes in order; unknown or empty series are 404.
    const seriesPage = await (await request('/series/' + series.slug)).json();
    assert.equal(seriesPage.title, series.title);
    assert.equal(seriesPage.episodeCount, 3);
    assert.deepEqual(seriesPage.episodes.map((item) => item.episodeNumber), [1, 2, 9]);
    assert.equal(seriesPage.episodes[0].thumbnailUrl, seriesPage.thumbnailUrl);
    assert.equal((await request('/series/missing-' + tag)).status, 404);
    assert.equal((await request('/series/Bad_Slug')).status, 404);
    const emptySeries = await db.series.create({ data: { slug: 'empty-' + tag, title: 'Empty ' + tag } });
    assert.equal((await request('/series/' + emptySeries.slug)).status, 404);

    const anime = await db.series.create({ data: {
      slug: 'anime-' + tag, title: 'アニメ' + tag, titleRomaji: 'Anime ' + tag, titleEn: 'Animation ' + tag,
      animeNarrative: 'SERIALIZED', level: 'N3', animeJlpt: ['N3', 'N2'], genre: 'Anime ' + tag,
    } });
    const future = new Date(Date.now() + 86400000);
    const animeSecondSeason = await seedEpisode(db, {
      title: 'S2', seriesId: anime.id, seasonNumber: 2, episodeNumber: 1, visibility: 'SAMPLE',
      animeStatus: 'PUBLISHED', animeVerifiedUntil: future,
    });
    const animeFirstSeason = await seedEpisode(db, {
      title: 'S1', seriesId: anime.id, episodeNumber: 1, visibility: 'SAMPLE',
      animeStatus: 'PUBLISHED', animeVerifiedUntil: future,
    });
    const unverified = await seedEpisode(db, {
      title: 'Unverified', seriesId: anime.id, episodeNumber: 2, visibility: 'SAMPLE',
    });
    const unavailable = await seedEpisode(db, {
      title: 'Unavailable', seriesId: anime.id, episodeNumber: 3, visibility: 'SAMPLE',
      animeStatus: 'UNAVAILABLE', animeVerifiedUntil: future,
    });
    const expired = await seedEpisode(db, {
      title: 'Expired', seriesId: anime.id, episodeNumber: 4, visibility: 'SAMPLE',
      animeStatus: 'PUBLISHED', animeVerifiedUntil: new Date(0),
    });
    const animeEpisodeIds = [animeFirstSeason.id, animeSecondSeason.id];
    for (const title of [anime.title, anime.titleRomaji, anime.titleEn]) {
      const params = new URLSearchParams({ q: title, series: anime.slug, level: 'N2', genre: anime.genre,
        narrative: 'SERIALIZED' });
      const result = await (await request('/episodes?' + params)).json();
      assert.deepEqual(result.episodes.map((item) => item.id), animeEpisodeIds);
    }
    assert.equal((await request('/episodes/' + animeFirstSeason.id)).status, 200);
    for (const hidden of [unverified, unavailable, expired]) {
      assert.equal((await request('/episodes/' + hidden.id)).status, 404);
    }
    const animeDetail = await (await request('/series/' + anime.slug)).json();
    assert.deepEqual(animeDetail.episodes.map((item) => item.id), animeEpisodeIds);
    await t.test('series counts use the request time for both expiry and verification', async () => {
      const counts = async (expected) => {
        const list = await (await request('/series')).json();
        const detail = await (await request('/series/' + anime.slug)).json();
        assert.equal(list.find((item) => item.slug === anime.slug).episodeCount, expected);
        assert.equal(detail.episodeCount, expected);
        assert.equal(detail.episodes.filter((item) => item.videoStatus === 'VIDEO_PLAYABLE').length, expected);
      };
      const where = { id: animeSecondSeason.id };
      await counts(2);
      // The cutoff is after API startup but before the next request. No sleeps or restarts.
      const cutoff = new Date();
      try {
        await db.episode.update({ where, data: { animeExpiresAt: cutoff } });
        await counts(1);
        await db.episode.update({ where, data: { animeExpiresAt: null, animeVerifiedUntil: cutoff } });
        await counts(1);
      } finally {
        await db.episode.update({ where, data: { animeExpiresAt: null, animeVerifiedUntil: future } });
      }
      await counts(2);
    });
    const editorial = new Editorial(db);
    const publication = { draftId: unverified.draftId };
    await assert.rejects(editorial.publish(unverified.id, publication, randomUUID(), account.id),
      { code: 'ANIME_TRANSCRIPT_RIGHTS_REQUIRED' });
    await db.episode.update({ where: { id: unverified.id }, data: {
      animeStatus: 'PENDING_EDITORIAL', animeVerifiedUntil: future, publishedId: null,
    } });
    await assert.rejects(editorial.publish(unverified.id, publication, randomUUID(), account.id),
      { code: 'ANIME_TRANSCRIPT_RIGHTS_REQUIRED' });
    const videoOnlyResponse = await request('/episodes/' + unverified.id);
    assert.equal(videoOnlyResponse.status, 200);
    const videoOnly = await videoOnlyResponse.json();
    assert.equal(videoOnly.youtubeId, unverified.youtubeId);
    assert.equal(videoOnly.subtitleStatus, 'SUBTITLE_PENDING');
    assert.equal(videoOnly.revisionId, null);
    assert.deepEqual(videoOnly.cues, []);
    await db.episode.update({ where: { id: unverified.id }, data: {
      animeTranscriptRights: { draftId: unverified.draftId },
    } });
    await editorial.publish(unverified.id, publication, randomUUID(), account.id);
    assert.equal((await request('/episodes/' + unverified.id)).status, 200);

    const segment = await seedEpisode(db, {
      title: 'Segment', seriesId: anime.id, episodeNumber: 5, youtubeId: animeFirstSeason.youtubeId,
      visibility: 'SAMPLE', animeStatus: 'VERIFIED', animeVerifiedUntil: future, startSeconds: 1492,
      endSeconds: 2985, durationMs: 1493000,
    }, false);
    const external = await seedEpisode(db, {
      title: 'External', seriesId: anime.id, episodeNumber: 6, visibility: 'SAMPLE',
      animeStatus: 'EXTERNAL_ONLY', animeVerifiedUntil: future,
    }, false);
    const segmentDetail = await (await request('/episodes/' + segment.id)).json();
    assert.equal(segmentDetail.youtubeId, animeFirstSeason.youtubeId);
    assert.equal(segmentDetail.startSeconds, 1492);
    assert.equal(segmentDetail.endSeconds, 2985);
    assert.equal(segmentDetail.subtitleStatus, 'SUBTITLE_NOT_AVAILABLE');
    assert.equal((await request('/episodes/' + external.id)).status, 404);
    const listed = await (await request('/episodes?includeStatus=1&series=' + anime.slug)).json();
    assert.equal(listed.episodes.find((item) => item.id === external.id).youtubeUrl,
      `https://www.youtube.com/watch?v=${external.youtubeId}&t=0s`);
    assert.equal(listed.episodes.find((item) => item.id === external.id).videoStatus, 'VIDEO_EXTERNAL_ONLY');
    assert.equal((await request('/learning/checkpoints/' + segment.id, {
      method: 'PUT', headers: { authorization: bearer(account.id), 'content-type': 'application/json' },
      body: JSON.stringify({ positionMs: 13000 }),
    })).status, 200);
    const savedSegment = await db.checkpoint.findUnique({
      where: { accountId_episodeId: { accountId: account.id, episodeId: segment.id } },
    });
    assert.equal(savedSegment.positionMs, 13000);
    const pendingEarlier = await seedEpisode(db, {
      title: 'Pending earlier episode', seriesId: anime.id, episodeNumber: 7, seasonNumber: 1,
      animeStatus: 'PENDING_VERIFICATION', animeEvidence: { reason: 'region_unverified' },
    }, false);
    const all = await (await request('/episodes?includeStatus=1&series=' + anime.slug)).json();
    const allIds = all.episodes.map(({ id }) => id);
    assert.ok(allIds.indexOf(animeSecondSeason.id) < allIds.indexOf(pendingEarlier.id));
    const onlyPlayable = await (await request('/episodes?includeStatus=0&series=' + anime.slug)).json();
    assert.ok(onlyPlayable.episodes.every(({ videoStatus }) => videoStatus === 'VIDEO_PLAYABLE'));
    assert.ok(onlyPlayable.episodes.some(({ id }) => id === animeSecondSeason.id));
    await db.episode.update({ where: { id: segment.id }, data: { animeExpiresAt: new Date(0) } });
    assert.equal((await request('/episodes/' + segment.id)).status, 404);
    await expireAnime(db);
    const afterExpiry = await db.episode.findUnique({ where: { id: segment.id }, include: { checkpoints: true } });
    assert.equal(afterExpiry.animeStatus, 'EXPIRED');
    assert.equal(afterExpiry.checkpoints[0].positionMs, 13000);

    const blocked = await seedEpisode(db, {
      title: 'Transcript-only', seriesId: anime.id, episodeNumber: 8, visibility: 'SAMPLE', animeStatus: 'UNAVAILABLE',
    }, false);
    const textInput = { expectedDraftId: null, format: 'json', content: {
      cues: [{ startMs: 100, endMs: 1500, text: 'こんにちは', translation: 'Xin chào' }],
    } };
    const source = { youtubeId: blocked.youtubeId, provenance: { sourceType: 'MANUAL', original: 'こんにちは' } };
    await assert.rejects(editorial.replaceDraft(blocked.id, textInput, randomUUID(), null, source));
    assert.equal(await db.subtitleRevision.count({ where: { episodeId: blocked.id } }), 0);
    await db.transcriptIngest.create({ data: { episodeId: blocked.id, status: 'IMPORT_AUTHORIZED' } });
    const textDraft = await editorial.replaceDraft(blocked.id, textInput, randomUUID(), null, source);
    await assert.rejects(editorial.replaceDraft(blocked.id, textInput, randomUUID(), null, source), { code: 'REVISION_CONFLICT' });
    await db.episode.update({ where: { id: blocked.id }, data: { animeTranscriptRights: { draftId: textDraft.id } } });
    await assert.rejects(editorial.publish(blocked.id, { draftId: textDraft.id }, randomUUID(), account.id),
      { code: 'APPROVAL_REQUIRED' });
    await editorial.approve(blocked.id, { draftId: textDraft.id }, randomUUID(), account.id);
    await editorial.publish(blocked.id, { draftId: textDraft.id }, randomUUID(), account.id);
    const persistedText = await (await request('/episodes/' + blocked.id)).json();
    assert.equal(persistedText.youtubeId, null);
    assert.equal(persistedText.cues[0].startMs, 100);
    assert.equal(persistedText.cues[0].text, 'こんにちは');

    await t.test('playable anime keeps video but hides unapproved cues even after warming the cache', async () => {
      const detail = () => request('/episodes/' + unverified.id).then((r) => r.json());
      const warm = await detail();
      const where = { id: warm.revisionId };
      const { approvedAt } = await db.subtitleRevision.findUniqueOrThrow({ where });
      const bookmark = { episodeId: unverified.id, cueId: warm.cues[0].id };
      assert.equal((await post(bookmark)).status, 200);
      try {
        await db.subtitleRevision.update({ where, data: { approvedAt: null } });
        const hidden = await detail();
        assert.equal(hidden.youtubeId, unverified.youtubeId);
        assert.equal(hidden.revisionId, null);
        assert.deepEqual(hidden.cues, []);
        assert.equal(hidden.subtitleStatus, 'SUBTITLE_PENDING');
        assert.equal(hidden.canReadTranscript, false);
        const list = await (await request('/episodes?series=' + anime.slug)).json();
        assert.equal(list.episodes.find((e) => e.id === unverified.id).subtitleStatus, 'SUBTITLE_PENDING');
        const filtered = await (await request('/episodes?learning=VI&series=' + anime.slug)).json();
        assert.equal(filtered.episodes.some((e) => e.id === unverified.id), false);
        assert.equal((await post(bookmark)).status, 404);
        assert.equal((await post({ entryId, sourceEpisodeId: unverified.id, sourceCueId: bookmark.cueId })).status, 404);
        const saved = (await read()).items.find((item) => item.key === 'cue:' + bookmark.episodeId + ':' + bookmark.cueId);
        assert.equal(saved.available, false);
        assert.equal(saved.cue, undefined);
      } finally {
        await db.subtitleRevision.update({ where, data: { approvedAt } });
      }
      assert.deepEqual((await detail()).cues, warm.cues);
    });

    await t.test('Puku reads the same approved transcript and charges only usable cues', async (t) => {
      const oldKey = process.env.GEMINI_API_KEY;
      process.env.GEMINI_API_KEY = 'test-only';
      t.after(() => {
        if (oldKey === undefined) delete process.env.GEMINI_API_KEY;
        else process.env.GEMINI_API_KEY = oldKey;
      });
      const gemini = t.mock.method(global, 'fetch', async (_, options) => {
        assert.match(options.body, /こんにちは/);
        return Response.json({ candidates: [{ content: { parts: [{ text: 'Xin chào' }] } }] });
      });
      const charges = [];
      const assistant = new Puku(db, {}, { requireActor: async () => account },
        { check: async (bucket) => charges.push(bucket) });
      const ask = (cueId) => assistant.answer({
        messages: [{ role: 'user', text: 'Giải thích câu này' }], context: { episodeId: blocked.id, cueId },
      });
      const cueId = persistedText.cues[0].id;
      assert.equal((await ask(cueId)).answer, 'Xin chào');
      await assert.rejects(ask(randomUUID()), { code: 'PUKU_CUE_NOT_FOUND' });
      const where = { id: persistedText.revisionId };
      const revision = await db.subtitleRevision.findUniqueOrThrow({ where });
      try {
        await db.subtitleRevision.update({ where, data: { independentRead: false } });
        await assert.rejects(ask(cueId), { code: 'PUKU_CUE_NOT_FOUND' });
        await db.subtitleRevision.update({ where, data: { independentRead: true, approvedAt: null } });
        await assert.rejects(ask(cueId), { code: 'PUKU_CUE_NOT_FOUND' });
        await db.episode.update({ where: { id: blocked.id }, data: { animeStatus: 'VERIFIED', animeVerifiedUntil: future } });
        await assert.rejects(ask(cueId), { code: 'PUKU_CUE_NOT_FOUND' });
      } finally {
        await db.episode.update({ where: { id: blocked.id }, data: { animeStatus: 'UNAVAILABLE', animeVerifiedUntil: null } });
        await db.subtitleRevision.update({ where, data: { independentRead: true, approvedAt: revision.approvedAt } });
      }
      assert.deepEqual(charges, ['puku-minute', 'puku-day']);
      assert.equal(gemini.mock.callCount(), 1);
    });

    // Cue grammar notes and levels go through the JSON draft, publication and episode view.
    const cms = (path, method, body) => request('/editorial/episodes/' + createdBody.id + path, {
      method, body: JSON.stringify(body),
      headers: { Authorization: bearer(editor.id), 'Content-Type': 'application/json' },
    });
    const noteCue = { startMs: 0, endMs: 1000, text: '食べてもいい', translation: 'Ăn cũng được',
      grammarNote: '〜てもいい: được phép', level: 'N4' };
    assert.equal((await cms('/draft', 'PUT', { expectedDraftId: null, format: 'json',
      content: { cues: [{ ...noteCue, level: 'N7' }] } })).status, 400);
    assert.equal((await cms('/draft', 'PUT', { expectedDraftId: null, format: 'json',
      content: { cues: [{ ...noteCue, grammarNote: 'x'.repeat(2001) }] } })).status, 400);
    const draft = await (await cms('/draft', 'PUT', { expectedDraftId: null, format: 'json',
      content: { cues: [noteCue, { startMs: 1000, endMs: 2000, text: 'はい', translation: 'Vâng' }] } })).json();
    const draftCues = (await (await cms('/draft', 'GET')).json()).cues;
    assert.equal(draftCues[0].grammarNote, noteCue.grammarNote);
    assert.equal(draftCues[0].level, 'N4');
    assert.equal('grammarNote' in draftCues[1], false);
    // Publication needs an approved draft; saving a new draft withdraws the approval.
    const approval = () => cms('/approval', 'POST', { draftId: draft.id });
    const published = () => cms('/publish', 'POST', { draftId: draft.id });
    const refused = await published();
    assert.equal(refused.status, 422);
    assert.equal((await refused.json()).error.code, 'APPROVAL_REQUIRED');
    assert.equal((await cms('/draft', 'GET').then((response) => response.json())).approvedAt, null);
    assert.equal((await cms('/approval', 'POST', { draftId: randomUUID() })).status, 409);
    assert.equal((await cms('/approval', 'POST', {})).status, 400);
    const approved = await (await approval()).json();
    assert.equal(approved.draftId, draft.id);
    assert.equal(approved.approvedById, editor.id);
    assert.equal((await (await approval()).json()).approvedAt, approved.approvedAt, 'approving twice keeps the first record');
    const approvedDraft = await (await cms('/draft', 'GET')).json();
    assert.equal(approvedDraft.approvedAt, approved.approvedAt);
    assert.equal((await cms('/approval', 'DELETE', {})).status, 400);
    assert.equal((await cms('/approval', 'DELETE', { draftId: draft.id })).status, 204);
    assert.equal((await published()).status, 422, 'revoked approval blocks publication');
    await approval();
    const resaved = await (await cms('/draft', 'PUT', { expectedDraftId: draft.id, format: 'json',
      content: { cues: [noteCue, { startMs: 1000, endMs: 2000, text: 'はい', translation: 'Vâng' }] } })).json();
    assert.notEqual(resaved.id, draft.id);
    assert.equal((await (await cms('/draft', 'GET')).json()).approvedAt, null, 'a new draft starts unapproved');
    assert.equal((await published()).status, 409, 'the old draft is no longer current');
    const approvedNew = await (await cms('/approval', 'POST', { draftId: resaved.id })).json();
    assert.ok(approvedNew.approvedAt);
    const stale = await cms('/approval', 'DELETE', { draftId: draft.id });
    assert.equal(stale.status, 409);
    assert.equal((await stale.json()).error.code, 'REVISION_CONFLICT');
    assert.equal((await (await cms('/draft', 'GET')).json()).approvedAt, approvedNew.approvedAt);
    draft.id = resaved.id;
    const untranslated = await (await cms('/draft', 'PUT', { expectedDraftId: draft.id, format: 'json',
      content: { cues: [{ startMs: 0, endMs: 500, text: 'はい' }] } })).json();
    const missingTranslation = await cms('/approval', 'POST', { draftId: untranslated.id });
    assert.equal(missingTranslation.status, 422);
    assert.equal((await missingTranslation.json()).error.code, 'TRANSLATION_REQUIRED');
    const final = await (await cms('/draft', 'PUT', { expectedDraftId: untranslated.id, format: 'json',
      content: { cues: [noteCue, { startMs: 1000, endMs: 2000, text: 'はい', translation: 'Vâng' }] } })).json();
    draft.id = final.id;
    const reviewer = new Editorial(db);
    process.env.EDITORIAL_FOUR_EYES = 'true';
    try {
      await assert.rejects(reviewer.approve(createdBody.id, { draftId: draft.id }, randomUUID(), editor.id),
        { code: 'SELF_APPROVAL_FORBIDDEN' });
      await reviewer.approve(createdBody.id, { draftId: draft.id }, randomUUID(), randomUUID());
    } finally {
      delete process.env.EDITORIAL_FOUR_EYES;
    }
    const publishedResponse = await published();
    assert.equal(publishedResponse.status, 200);
    const publishedRevision = await db.subtitleRevision.findUniqueOrThrow({ where: { id: (await publishedResponse.json()).id } });
    assert.ok(publishedRevision.approvedAt, 'the published copy keeps the approval');
    const publicView = () => request('/episodes/' + createdBody.id, { headers: { Authorization: bearer(account.id) } });
    assert.equal((await publicView()).status, 200);
    await db.subtitleRevision.update({ where: { id: publishedRevision.id }, data: { approvedAt: null } });
    assert.equal((await publicView()).status, 404, 'a published revision without approval is not readable');
    await db.subtitleRevision.update({ where: { id: publishedRevision.id }, data: { approvedAt: publishedRevision.approvedAt } });
    const viewed = await (await request('/episodes/' + createdBody.id, { headers: { Authorization: bearer(account.id) } })).json();
    assert.equal(viewed.cues[0].grammarNote, noteCue.grammarNote);
    assert.equal(viewed.cues[0].level, 'N4');
    assert.equal((await post({ episodeId: createdBody.id, cueId: viewed.cues[0].id })).status, 200);
    const noted = (await read()).items.find((item) => item.kind === 'cue' && item.cue?.id === viewed.cues[0].id);
    assert.equal(noted.cue.grammarNote, noteCue.grammarNote);
    assert.equal(noted.cue.level, 'N4');

  } catch (error) {
    error.message += '\n' + output.join('');
    throw error;
  } finally {
    api.kill();
    await db.$disconnect();
  }
});

test('notebook pages without episode references stay independent of subtitle lookups', async () => {
  const word = { key: 'word:jmdict:1', episodeId: null, cueId: null, sourceEpisodeId: null, sourceCueId: null,
    entry: { id: 'jmdict:1', headword: '青', readings: [], glosses: [] } };
  const cue = { key: 'cue:episode:line', episodeId: 'episode', cueId: 'line',
    sourceEpisodeId: null, sourceCueId: null, entry: null };
  let rows = [];
  const db = { bookmark: { findMany: async () => rows }, episode: {
    findMany: async () => { throw new Error('catalog offline'); },
  } };
  const learning = new Learning(db, {});
  assert.deepEqual(await learning.bookmarks('demo'), { items: [], page: 1, hasMore: false });
  rows = [word];
  assert.equal((await learning.bookmarks('demo')).items[0].entry.headword, '青');
  rows = [...Array(25).fill(word), cue];
  assert.equal((await learning.bookmarks('demo')).hasMore, true);
  for (const linked of [cue, { ...word, sourceEpisodeId: 'episode', sourceCueId: 'line' }]) {
    rows = [linked];
    await assert.rejects(learning.bookmarks('demo'), /catalog offline/);
  }
});
