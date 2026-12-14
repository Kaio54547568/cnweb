const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { createHmac, randomBytes, randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { PrismaClient } = require('@prisma/client');
const { Editorial } = require('../dist/subtitles/editorial');
const { TranscriptIngestService, youtubeIdFromUrl } = require('../dist/subtitles/transcript-ingest');

const key = randomBytes(32).toString('hex');
const port = process.env.INGEST_TEST_PORT ?? '3303';
const base = 'http://127.0.0.1:' + port + '/api/v1';
const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:02.500\nこんにちは\n\n00:00:03.000 --> 00:00:04.000\nありがとう\n';
const rights = 'https://example.com/permission';

function bearer(sub) {
  const iat = Math.floor(Date.now() / 1000);
  const encoded = Buffer.from(JSON.stringify({
    iss: 'cnweb-web', aud: 'cnweb-api', purpose: 'session', sub, iat, exp: iat + 30,
  })).toString('base64url');
  const signature = createHmac('sha256', Buffer.from(key, 'hex')).update(encoded).digest('base64url');
  return 'Bearer ' + encoded + '.' + signature;
}

/** Replaces fetch for the YouTube API only; every other request (the local API) goes through. */
function fakeYoutube(handler) {
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url ?? String(input));
    if (url.hostname !== 'youtube.googleapis.com') return real(input, init);
    return handler(url);
  };
  return () => { globalThis.fetch = real; };
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const track = (videoId) => ({ id: 'track-1', snippet: { videoId, language: 'ja', trackKind: 'standard', status: 'serving', isDraft: false } });

function youtubeWith(videoId, mode) {
  return (url) => {
    if (mode === 'forbidden') return json({}, 403);
    if (url.pathname === '/youtube/v3/videos') return json({ items: [{ id: videoId, contentDetails: { caption: 'true' } }] });
    if (url.pathname === '/youtube/v3/captions') return json({ items: mode === 'none' ? [] : [track(videoId)] });
    if (url.pathname === '/youtube/v3/captions/track-1') return new Response(vtt);
    return json({}, 404);
  };
}

test('YouTube links are reduced to a video id', () => {
  const id = 'M7lc1UVf-VE';
  for (const link of [`https://www.youtube.com/watch?v=${id}&t=5`, `https://youtu.be/${id}?si=x`,
    `https://youtube.com/shorts/${id}`, `https://m.youtube.com/live/${id}`, `https://www.youtube.com/embed/${id}`]) {
    assert.equal(youtubeIdFromUrl(link), id, link);
  }
  for (const link of ['http://www.youtube.com/watch?v=' + id, 'https://evil.example/watch?v=' + id,
    'https://user:pw@www.youtube.com/watch?v=' + id, 'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/playlist?list=' + id, 42, null]) {
    assert.equal(youtubeIdFromUrl(link), null, String(link));
  }
});

test('transcript imports run from the service: caption discovery, queueing, retry and rights', async () => {
  assert.ok(process.env.DATABASE_URL && process.env.REDIS_URL, 'Use a test PostgreSQL and Redis');
  const db = new PrismaClient();
  const service = new TranscriptIngestService(db, new Editorial(db));
  const tag = randomBytes(4).toString('hex');
  const savedToken = process.env.YOUTUBE_CAPTIONS_TOKEN;
  const savedKey = process.env.YOUTUBE_API_KEY;
  const episode = (suffix, extra = {}) => db.episode.create({ data: {
    title: 'Import ' + suffix + ' ' + tag, youtubeId: randomBytes(8).toString('base64url').slice(0, 11), ...extra,
  } });
  const requester = async () => ({ by: (await db.account.create({ data: { role: 'EDITOR' } })).id, requestId: randomUUID() });
  let restore = () => {};
  try {
    process.env.YOUTUBE_CAPTIONS_TOKEN = 'test-token';
    delete process.env.YOUTUBE_API_KEY;

    // Discovery classifies a video as having captions, having none, or needing permission.
    const withCaptions = await episode('captions');
    restore = fakeYoutube(youtubeWith(withCaptions.youtubeId, 'ok'));
    const found = await service.discoverEpisode(withCaptions.id, await requester());
    assert.equal(found.status, 'CAPTIONS_DETECTED');
    assert.equal(found.discovery.tracks[0].id, 'track-1');
    restore();
    const noCaptions = await episode('none');
    restore = fakeYoutube(youtubeWith(noCaptions.youtubeId, 'none'));
    assert.equal((await service.discoverEpisode(noCaptions.id)).status, 'NO_CAPTIONS');
    restore();
    const blocked = await episode('blocked');
    restore = fakeYoutube(youtubeWith(blocked.youtubeId, 'forbidden'));
    assert.equal((await service.discoverEpisode(blocked.id)).status, 'NEEDS_PERMISSION');
    restore();
    await assert.rejects(service.discoverEpisode(randomUUID()), { status: 404 });

    // Queue a YouTube caption job and import it: the draft belongs to the editor who asked.
    const youtubeJob = { sourceType: 'YOUTUBE', sourceUrl: 'https://www.youtube.com/watch?v=' + withCaptions.youtubeId,
      rightsUrl: rights, language: 'ja', timeline: 'episode', format: 'vtt', trackId: 'track-1' };
    const asker = await requester();
    await assert.rejects(service.queue(withCaptions.id, { ...youtubeJob, language: 'en' }, { local: false, requester: asker }),
      { code: 'INVALID_IMPORT' });
    await assert.rejects(service.queue(withCaptions.id, { ...youtubeJob, rightsUrl: 'http://insecure.example' }, { local: false, requester: asker }),
      { code: 'INVALID_IMPORT' });
    await assert.rejects(service.queue(withCaptions.id, { ...youtubeJob, sourceType: 'AUTHORIZED_ASR', asrReason: 'NO_CAPTIONS' },
      { local: false, requester: asker }), { code: 'INVALID_IMPORT' });
    await assert.rejects(service.queue(withCaptions.id, { ...youtubeJob, mediaPath: 'C:/x.mp4' }, { local: false, requester: asker }),
      { code: 'INVALID_IMPORT' });
    assert.deepEqual(await service.queue(withCaptions.id, youtubeJob, { local: false, requester: asker }),
      { episodeId: withCaptions.id, status: 'IMPORT_AUTHORIZED' });
    await assert.rejects(service.queue(withCaptions.id, youtubeJob, { local: false, requester: asker }), { code: 'TRANSCRIPT_EXISTS' });
    const summary = await service.summary(withCaptions.id);
    assert.equal(summary.status, 'IMPORT_AUTHORIZED');
    assert.equal(summary.job.sourceType, 'YOUTUBE');
    assert.equal(summary.job.content, undefined, 'the status view never exposes the job body');

    // A permission error is reported as NEEDS_PERMISSION and can be retried.
    restore = fakeYoutube(youtubeWith(withCaptions.youtubeId, 'forbidden'));
    let [result] = (await service.runDue({ includeLocalMedia: false })).filter((item) => item.episodeId === withCaptions.id);
    assert.equal(result.status, 'NEEDS_PERMISSION');
    restore();
    assert.equal((await service.summary(withCaptions.id)).status, 'NEEDS_PERMISSION');
    assert.equal(await service.retry(randomUUID()), false);
    assert.equal(await service.retry(withCaptions.id), true);
    assert.equal(await service.retry(withCaptions.id), false, 'a job that is already queued is not retried again');

    restore = fakeYoutube(youtubeWith(withCaptions.youtubeId, 'ok'));
    [result] = (await service.runDue({ includeLocalMedia: false })).filter((item) => item.episodeId === withCaptions.id);
    restore();
    assert.equal(result.status, 'IMPORTED');
    assert.equal(result.segments, 2);
    const stored = await db.episode.findUniqueOrThrow({ where: { id: withCaptions.id },
      include: { draft: { include: { lines: { orderBy: { ordinal: 'asc' } } } } } });
    assert.equal(stored.draft.id, result.draftId);
    assert.equal(stored.draft.authorId, asker.by);
    assert.equal(stored.draft.requestId, asker.requestId);
    assert.deepEqual(stored.draft.lines.map((line) => line.text), ['こんにちは', 'ありがとう']);
    assert.equal(stored.draft.provenance.sourceType, 'YOUTUBE');
    assert.equal((await service.summary(withCaptions.id)).status, 'IMPORTED');
    await assert.rejects(service.queue(withCaptions.id, youtubeJob, { local: false, requester: asker }), { code: 'TRANSCRIPT_EXISTS' });

    // A file job with inline subtitles needs no YouTube access. After five failures the job is left alone.
    const inline = await episode('inline');
    const fileJob = { sourceType: 'FILE', sourceUrl: 'https://example.com/source', rightsUrl: rights, language: 'ja',
      timeline: 'episode', format: 'vtt', content: vtt };
    await assert.rejects(service.queue(inline.id, { ...fileJob, content: 'not subtitles' }, { local: false, requester: asker }),
      { status: 400 });
    await service.queue(inline.id, fileJob, { local: false, requester: asker });
    [result] = (await service.runDue({ includeLocalMedia: false })).filter((item) => item.episodeId === inline.id);
    assert.equal(result.status, 'IMPORTED');

    const exhausted = await episode('exhausted');
    await service.queue(exhausted.id, { ...fileJob, content: vtt }, { local: false, requester: asker });
    // A crash after the last claim must not force an operator to edit the database.
    const where = { episodeId: exhausted.id };
    await db.transcriptIngest.update({ where, data: { attempts: 5, nextAttemptAt: new Date(Date.now() + 60_000) } });
    await service.runDue({ includeLocalMedia: false });
    assert.equal((await service.summary(exhausted.id)).status, 'IMPORT_AUTHORIZED');
    assert.equal(await service.retry(exhausted.id), false);
    await db.transcriptIngest.update({ where, data: { nextAttemptAt: new Date(0) } });
    await Promise.all([service.runDue({ includeLocalMedia: false }), service.runDue({ includeLocalMedia: false })]);
    const timedOut = await service.summary(exhausted.id);
    assert.equal(timedOut.status, 'IMPORT_FAILED');
    assert.equal(timedOut.attempts, 5);
    assert.ok(timedOut.lastError);
    assert.equal(await db.subtitleRevision.count({ where }), 0);
    assert.equal(await service.retry(exhausted.id), true);
    assert.equal((await service.summary(exhausted.id)).attempts, 0);
    await db.transcriptIngest.update({ where, data: { attempts: 5, nextAttemptAt: new Date(0) } });
    await service.runDue({ includeLocalMedia: false });
    assert.equal((await service.runDue({ includeLocalMedia: false })).some((item) => item.episodeId === exhausted.id), false);

    // A failed job can only be replaced deliberately, using the version the editor saw.
    const failedAt = (await service.summary(exhausted.id)).updatedAt.toISOString();
    const exported = { id: randomUUID(), startMs: 0, endMs: 1000, text: '日', translation: 'Ngày', level: 'N5' };
    const corrected = { ...fileJob, replaceFailedAt: failedAt, format: 'json', content: { cues: [exported] } };
    const other = await requester();
    const options = { local: false, requester: other };
    await assert.rejects(service.queue(exhausted.id, fileJob, options), { code: 'TRANSCRIPT_EXISTS' });
    await assert.rejects(service.queue(exhausted.id, { ...corrected, content: '{' }, options), { status: 400 });
    await assert.rejects(service.queue(exhausted.id, { ...corrected,
      content: { cues: [{ ...exported, speakerId: randomUUID() }] } }, options), { code: 'INVALID_SPEAKER' });
    await assert.rejects(service.queue(exhausted.id, { ...corrected, replaceFailedAt: new Date(0).toISOString() },
      options), { code: 'IMPORT_CHANGED' });
    assert.equal((await service.summary(exhausted.id)).attempts, 5);
    await service.queue(exhausted.id, corrected, options);
    await assert.rejects(service.queue(exhausted.id, corrected, options), { code: 'IMPORT_CHANGED' });
    assert.equal((await service.summary(exhausted.id)).attempts, 0);
    assert.equal(await service.retry(exhausted.id), false);
    // A previous worker finishing late must roll back its tentative draft and leave the replacement queued.
    await assert.rejects(new Editorial(db).replaceDraft(exhausted.id, {
      expectedDraftId: null, format: 'vtt', content: vtt,
    }, randomUUID(), asker.by, { youtubeId: exhausted.youtubeId, leaseUntil: new Date(0), provenance: {} }),
    { code: 'P2025' });
    assert.equal(await db.subtitleRevision.count({ where: { episodeId: exhausted.id } }), 0);
    assert.equal((await service.summary(exhausted.id)).status, 'IMPORT_AUTHORIZED');

    // CLI-only media queued earlier must not fill up the worker's first page.
    const media = await Promise.all(Array.from({ length: 20 }, (_, i) => episode('media-' + i)));
    await db.transcriptIngest.createMany({ data: media.map(({ id, youtubeId }) => ({
      episodeId: id, status: 'IMPORT_AUTHORIZED', nextAttemptAt: new Date(0),
      job: { sourceType: 'AUTHORIZED_ASR', youtubeId, mediaPath: 'test-only.webm' },
    })) });
    const processed = await service.runDue({ includeLocalMedia: false, limit: 20 });
    assert.equal(processed.find((row) => row.episodeId === exhausted.id)?.status, 'IMPORTED');
    assert.equal(await db.transcriptIngest.count({ where: { episodeId: { in: media.map((e) => e.id) }, attempts: 0 } }), 20);
    const repaired = await db.episode.findUniqueOrThrow({ where: { id: exhausted.id },
      include: { draft: { include: { lines: true } } } });
    assert.equal(repaired.draft.authorId, other.by);
    assert.equal(repaired.draft.requestId, other.requestId);
    assert.notEqual(repaired.draft.lines[0].cueId, exported.id);
    assert.equal(repaired.draft.lines[0].translationVi, exported.translation);
    assert.equal(repaired.draft.lines[0].level, exported.level);
    assert.deepEqual(repaired.draft.provenance.original, corrected.content);
    await assert.rejects(service.queue(exhausted.id, corrected, options), { code: 'TRANSCRIPT_EXISTS' });

    // Transcript rights attach to exactly one draft and fail when the draft moved on.
    const rightsInput = { draftId: stored.draft.id, transcriptSource: 'https://example.com/transcript',
      translationSource: 'https://example.com/translation', permissionSource: rights };
    await assert.rejects(service.rights(withCaptions.id, { ...rightsInput, permissionSource: 'ftp://x' }, asker.by), { code: 'INVALID_RIGHTS' });
    await assert.rejects(service.rights(withCaptions.id, { ...rightsInput, draftId: randomUUID() }, asker.by), { code: 'REVISION_CONFLICT' });
    await assert.rejects(service.rights(randomUUID(), rightsInput, asker.by), { status: 404 });
    assert.deepEqual(await service.rights(withCaptions.id, rightsInput, asker.by),
      { episodeId: withCaptions.id, draftId: stored.draft.id, rights: 'approved' });
    const recorded = (await db.episode.findUniqueOrThrow({ where: { id: withCaptions.id } })).animeTranscriptRights;
    assert.equal(recorded.draftId, stored.draft.id);
    assert.equal(recorded.reviewer, asker.by);
  } finally {
    restore();
    if (savedToken === undefined) delete process.env.YOUTUBE_CAPTIONS_TOKEN; else process.env.YOUTUBE_CAPTIONS_TOKEN = savedToken;
    if (savedKey === undefined) delete process.env.YOUTUBE_API_KEY; else process.env.YOUTUBE_API_KEY = savedKey;
    await db.$disconnect();
  }
});

test('CMS import routes require an editor and create a reviewable draft', async () => {
  assert.ok(process.env.DATABASE_URL && process.env.REDIS_URL, 'Use a test PostgreSQL and Redis');
  const db = new PrismaClient();
  const output = [];
  const api = spawn(process.execPath, ['dist/api.js'], {
    env: { ...process.env, PORT: port, BACKEND_ASSERTION_KEY: key, YOUTUBE_API_KEY: '', YOUTUBE_CAPTIONS_TOKEN: '' },
    windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [api.stdout, api.stderr]) stream.on('data', (chunk) => output.push(chunk.toString()));
  const send = (path, as, method = 'GET', body) => fetch(base + path, { method, signal: AbortSignal.timeout(5000),
    headers: { Authorization: bearer(as), ...(body !== undefined && { 'Content-Type': 'application/json' }) },
    ...(body !== undefined && { body: JSON.stringify(body) }) });
  try {
    const editor = await db.account.create({ data: { role: 'EDITOR' } });
    const learner = await db.account.create({ data: {} });
    for (let attempt = 0; attempt < 60; attempt += 1) {
      if ((await fetch(base + '/health/live').catch(() => null))?.ok) break;
      await delay(200);
    }
    const videoId = randomBytes(8).toString('base64url').slice(0, 11);
    const link = 'https://www.youtube.com/watch?v=' + videoId;
    assert.equal((await send('/editorial/imports', learner.id, 'POST', { youtubeUrl: link, title: 'Nope' })).status, 403);
    assert.equal((await send('/editorial/imports', editor.id, 'POST', { youtubeUrl: 'https://example.com/x', title: 'Bad' })).status, 400);
    assert.equal((await send('/editorial/imports', editor.id, 'POST', { youtubeUrl: link })).status, 400, 'a title is required');

    const started = await send('/editorial/imports', editor.id, 'POST', { youtubeUrl: link, title: 'Tập nhập ' + videoId });
    assert.equal(started.status, 201);
    const { episode, import: first } = await started.json();
    assert.equal(episode.youtubeId, videoId);
    assert.equal(first.status, 'NOT_CHECKED', 'without YouTube credentials the editor can still queue a file');

    const path = '/editorial/imports/' + episode.id;
    assert.equal((await send(path, learner.id)).status, 403);
    assert.equal((await (await send(path, editor.id)).json()).import.requestedById, editor.id);
    assert.equal((await send(path + '/retry', editor.id, 'POST')).status, 409);
    const job = { sourceType: 'FILE', sourceUrl: 'https://example.com/source', rightsUrl: rights, language: 'ja',
      timeline: 'episode', format: 'vtt', content: vtt };
    assert.equal((await send(path + '/queue', editor.id, 'POST', { ...job, mediaPath: 'C:/audio.mp4' })).status, 400);
    assert.equal((await send(path + '/queue', editor.id, 'POST', { ...job, content: 42 })).status, 400);
    const queued = await send(path + '/queue', editor.id, 'POST', job);
    assert.equal(queued.status, 202);
    assert.equal((await queued.json()).import.status, 'IMPORT_AUTHORIZED');
    assert.equal((await send(path + '/queue', editor.id, 'POST', job)).status, 409);
    await db.transcriptIngest.update({ where: { episodeId: episode.id }, data: { status: 'NEEDS_PERMISSION' } });
    const failed = (await (await send(path, editor.id)).json()).import;
    const replacement = { ...job, replaceFailedAt: failed.updatedAt };
    assert.equal((await send(path + '/queue', learner.id, 'POST', replacement)).status, 403);
    assert.equal((await send(path + '/queue', editor.id, 'POST', replacement)).status, 202);
    assert.equal((await send(path + '/queue', editor.id, 'POST', replacement)).status, 409);

    // The worker's step, run here against the same database, produces a draft credited to the editor.
    const service = new TranscriptIngestService(db, new Editorial(db));
    const [result] = (await service.runDue({ includeLocalMedia: false })).filter((item) => item.episodeId === episode.id);
    assert.equal(result.status, 'IMPORTED');
    const draft = await (await send('/editorial/episodes/' + episode.id + '/draft', editor.id)).json();
    assert.equal(draft.id, result.draftId);
    assert.equal(draft.cues.length, 2);
    assert.equal(draft.approvedAt, null, 'an imported draft always waits for review');
    const approval = await send('/editorial/episodes/' + episode.id + '/approval', editor.id, 'POST', { draftId: draft.id });
    assert.equal(approval.status, 422, 'imported cues have no translation yet');

    const needed = (await (await send(path, editor.id)).json()).rights;
    assert.deepEqual([needed.required, needed.current, needed.record], [true, false, null],
      'an imported draft needs rights recorded for exactly that draft');
    const body = { draftId: draft.id, transcriptSource: 'https://example.com/t', translationSource: 'https://example.com/v',
      permissionSource: rights };
    assert.equal((await send(path + '/transcript-rights', learner.id, 'PUT', body)).status, 403);
    assert.equal((await send(path + '/transcript-rights', editor.id, 'PUT', { ...body, draftId: randomUUID() })).status, 409);
    const saved = await send(path + '/transcript-rights', editor.id, 'PUT', body);
    assert.equal(saved.status, 200);
    assert.equal((await saved.json()).rights, 'approved');
    const recordedView = (await (await send(path, editor.id)).json()).rights;
    assert.deepEqual([recordedView.required, recordedView.current, recordedView.record.reviewer], [true, true, editor.id]);
    assert.equal((await db.episode.findUniqueOrThrow({ where: { id: episode.id } })).animeTranscriptRights.reviewer, editor.id);
    const edited = await send('/editorial/episodes/' + episode.id + '/draft', editor.id, 'PUT', {
      expectedDraftId: draft.id, format: 'json', content: { cues: draft.cues.map(cue => ({ ...cue, translation: 'Đã sửa' })) },
    });
    assert.ok(edited.ok);
    const newDraft = await edited.json();
    const afterEdit = (await (await send(path, editor.id)).json()).rights;
    assert.equal(afterEdit.current, false);
    assert.equal(afterEdit.record.draftId, draft.id);
    assert.equal((await send(path + '/transcript-rights', editor.id, 'PUT', body)).status, 409);
    assert.equal((await send(path + '/transcript-rights', editor.id, 'PUT', { ...body, draftId: newDraft.id })).status, 200);
    assert.equal((await (await send(path, editor.id)).json()).rights.current, true);
  } catch (error) {
    console.error(output.join(''));
    throw error;
  } finally {
    api.kill();
    await db.$disconnect();
  }
});
