import { Prisma, TranscriptImportStatus } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { httpsSource } from './catalog/anime-verification';
import { Database } from './database';
import { Editorial } from './subtitles/editorial';
import { importInput, isUuid } from './subtitles/input';
import { CaptionRequestError, downloadJapaneseCaption, japaneseCaptions, videoCaptionFlag } from './subtitles/youtube-captions';

type Source = 'YOUTUBE' | 'FILE' | 'LICENSED_JSON' | 'MANUAL' | 'AUTHORIZED_ASR';
interface Job {
  youtubeId: string;
  sourceType: Source;
  sourceUrl: string;
  rightsUrl: string;
  reviewer: string;
  format: 'srt' | 'vtt' | 'json';
  language: 'ja';
  timeline: 'episode' | 'video';
  content?: Prisma.InputJsonValue;
  trackId?: string;
  asrReason?: 'NO_CAPTIONS' | 'NO_AUTHORIZED_CAPTIONS';
  sourceStartSeconds?: number;
  offsetMs?: number;
  mediaPath?: string;
}

async function localMediaJob(job: Job, episodeId: string) {
  const directory = await mkdtemp(join(tmpdir(), 'cnweb-asr-'));
  const output = join(directory, 'result.json');
  try {
    const script = resolve(__dirname, '../../transcript/scripts/authorized-asr.py');
    await new Promise<void>((complete, reject) => {
      const child = spawn(process.env.PYTHON_BIN || 'python', [script, job.mediaPath!, output,
        '--source', job.sourceUrl, '--permission', job.rightsUrl, '--reviewer', job.reviewer,
        '--reason', job.asrReason!, '--timeline', job.timeline,
        '--source-start-seconds', String(job.sourceStartSeconds), '--offset-ms', String(job.offsetMs ?? 0)],
      { stdio: ['ignore', 'pipe', 'inherit'], signal: AbortSignal.timeout(3_600_000) });
      child.stdout.on('data', (data: Buffer) => process.stdout.write(`[${episodeId}] ${data.toString()}`));
      child.once('error', reject);
      child.once('close', (code) => code === 0 ? complete() : reject(new Error('Local ASR process failed')));
    });
    return (JSON.parse(await readFile(output, 'utf8')) as Job).content;
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export function alignTranscript(input: ReturnType<typeof importInput>['cues'], startMs: number, endMs: number) {
  return input.flatMap(({ startMs: start, endMs: end, ...cue }) => {
    const from = Math.max(startMs, start);
    const to = Math.min(endMs, end);
    return from < to ? [{ ...cue, startMs: from - startMs, endMs: to - startMs }] : [];
  });
}

export function alignAsrSource(input: ReturnType<typeof importInput>['cues'], sourceStartSeconds = 0, offsetMs = 0) {
  const shift = Math.round(sourceStartSeconds * 1000) + offsetMs;
  return input.map((cue) => ({ ...cue, startMs: cue.startMs + shift, endMs: cue.endMs + shift }));
}

async function queue(db: Database, episodeId: string, file: string) {
  const specification = JSON.parse(await readFile(file, 'utf8')) as Job & { inputFile?: string };
  const episode = await db.episode.findUniqueOrThrow({ where: { id: episodeId }, select: { youtubeId: true, draftId: true, publishedId: true } });
  if (episode.draftId || episode.publishedId) return { status: 'SKIP_EXISTING_TRANSCRIPT' };
  if (!httpsSource(specification.sourceUrl) || !httpsSource(specification.rightsUrl) ||
      typeof specification.reviewer !== 'string' || !specification.reviewer.trim() || specification.language !== 'ja' ||
      !['FILE', 'YOUTUBE', 'LICENSED_JSON', 'MANUAL', 'AUTHORIZED_ASR'].includes(specification.sourceType) ||
      !['video', 'episode'].includes(specification.timeline) ||
      (specification.sourceType === 'AUTHORIZED_ASR' && !['NO_CAPTIONS', 'NO_AUTHORIZED_CAPTIONS'].includes(specification.asrReason ?? '')) ||
      !['srt', 'vtt', 'json'].includes(specification.format)) throw new Error('Supply Japanese source, permission, reviewer, format and timeline');
  const { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, format, trackId, asrReason,
    sourceStartSeconds, offsetMs } = specification;
  if ((sourceStartSeconds !== undefined || offsetMs !== undefined) &&
      (sourceType !== 'AUTHORIZED_ASR' || (sourceStartSeconds !== undefined &&
        !(typeof sourceStartSeconds === 'number' && sourceStartSeconds >= 0 && sourceStartSeconds <= 86400)) ||
        (offsetMs !== undefined && (!Number.isSafeInteger(offsetMs) || Math.abs(offsetMs) > 86_400_000)))) {
    throw new Error('Invalid verified ASR source start or administrative offset');
  }
  const data = { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, format,
    youtubeId: episode.youtubeId, ...(trackId && { trackId }), ...(asrReason && { asrReason }),
    ...(sourceStartSeconds !== undefined && { sourceStartSeconds }), ...(offsetMs !== undefined && { offsetMs }) };
  let mediaPath: string | undefined;
  if (specification.mediaPath !== undefined) {
    if (sourceType !== 'AUTHORIZED_ASR' || format !== 'json' || sourceStartSeconds === undefined ||
        specification.inputFile || specification.content || typeof specification.mediaPath !== 'string') {
      throw new Error('Local audio requires verified ASR timing and a media file instead of subtitle input');
    }
    mediaPath = await realpath(specification.mediaPath);
    const file = await stat(mediaPath);
    if (!['.mp4', '.mp3', '.wav', '.webm'].includes(extname(mediaPath).toLowerCase()) ||
        !file.isFile() || file.size > 1024 ** 3) throw new Error('Expected a local MP4, MP3, WAV or WebM under 1 GB');
  }
  const content = specification.inputFile ? await readFile(specification.inputFile, 'utf8') : specification.content;
  if (sourceType !== 'YOUTUBE' && !mediaPath) {
    if (content === undefined || JSON.stringify(content).length > 2_000_000) throw new Error('Expected subtitle input under 2 MB');
    importInput({ expectedDraftId: null, format, content: format === 'json' && typeof content === 'string' ? JSON.parse(content) : content });
  }
  const job = { ...data, ...(mediaPath ? { mediaPath } : content !== undefined && { content }) };
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
    const fresh = await tx.episode.findUniqueOrThrow({ where: { id: episodeId }, select: { draftId: true, youtubeId: true, publishedId: true } });
    const existing = await tx.transcriptIngest.findUnique({ where: { episodeId } });
    if (fresh.draftId || fresh.publishedId || fresh.youtubeId !== episode.youtubeId || existing?.job) throw new Error('Episode already has learning material or a queued job');
    const update = { status: TranscriptImportStatus.IMPORT_AUTHORIZED, job: job as Prisma.InputJsonValue,
      attempts: 0, nextAttemptAt: new Date(), lastError: null };
    await tx.transcriptIngest.upsert({ where: { episodeId }, create: { episodeId, ...update }, update });
  });
  return { episodeId, status: 'IMPORT_AUTHORIZED' };
}

async function discover(db: Database) {
  const credential = { token: process.env.YOUTUBE_CAPTIONS_TOKEN, key: process.env.YOUTUBE_API_KEY };
  if (!credential.token && !credential.key) throw new Error('Set YOUTUBE_API_KEY or YOUTUBE_CAPTIONS_TOKEN for discovery');
  const episodes = await db.episode.findMany({ where: { draftId: null, OR: [
    { transcriptIngest: null }, { transcriptIngest: { is: { status: 'NOT_CHECKED' } } },
  ] }, select: { id: true, youtubeId: true }, orderBy: { id: 'asc' }, take: 500 });
  const byVideo = new Map<string, string[]>();
  for (const episode of episodes) if (/^[\w-]{11}$/.test(episode.youtubeId)) {
    byVideo.set(episode.youtubeId, [...byVideo.get(episode.youtubeId) ?? [], episode.id]);
  }
  for (const [videoId, ids] of byVideo) {
    let status: TranscriptImportStatus = 'NOT_CHECKED';
    let result: Prisma.InputJsonValue;
    const videoHasCaptions = await videoCaptionFlag(videoId, credential).catch(() => null);
    try {
      const tracks = await japaneseCaptions(videoId, credential);
      status = tracks.length ? 'CAPTIONS_DETECTED' : 'NO_CAPTIONS';
      result = { videoHasCaptions, tracks, checkedAt: new Date().toISOString() };
    } catch (error) {
      if (error instanceof CaptionRequestError && [401, 403, 404].includes(error.status)) status = 'NEEDS_PERMISSION';
      result = { videoHasCaptions, result: error instanceof CaptionRequestError ? `HTTP ${error.status}` : 'request_failed',
        checkedAt: new Date().toISOString() };
    }
    await db.transcriptIngest.createMany({ data: ids.map((episodeId) => ({ episodeId })), skipDuplicates: true });
    await db.transcriptIngest.updateMany({ where: { episodeId: { in: ids }, status: 'NOT_CHECKED' },
      data: { status, discovery: result } });
    console.log(JSON.stringify({ videoId, episodeCount: ids.length, status, result }));
    await delay(250);
  }
}

async function run(db: Database) {
  const editorial = new Editorial(db);
  const rows = await db.transcriptIngest.findMany({
    where: { status: { in: ['IMPORT_AUTHORIZED', 'IMPORT_FAILED'] }, attempts: { lt: 5 },
      nextAttemptAt: { lte: new Date() } }, take: 100, orderBy: { nextAttemptAt: 'asc' },
    include: { episode: { select: { youtubeId: true, startSeconds: true, endSeconds: true, draftId: true } } },
  });
  for (const row of rows) {
    const job = row.job as unknown as Job | null;
    if (!job) continue;
    const attempts = row.attempts + 1;
    const claim = await db.transcriptIngest.updateMany({ where: { episodeId: row.episodeId, attempts: row.attempts,
      status: row.status, nextAttemptAt: { lte: new Date() } },
    data: { attempts, nextAttemptAt: new Date(Date.now() + (job.mediaPath ? 3_660_000 : 300_000)) } });
    if (!claim.count) continue;
    try {
      if (row.episode.draftId || row.episode.youtubeId !== job.youtubeId) throw new Error('Episode or draft changed');
      const format = job.sourceType === 'YOUTUBE' ? 'vtt' : job.format;
      const result = job.sourceType === 'YOUTUBE'
        ? await downloadJapaneseCaption(job.youtubeId, process.env.YOUTUBE_CAPTIONS_TOKEN ?? '', job.trackId)
        : { content: job.mediaPath ? await localMediaJob(job, row.episodeId) : job.content, track: null };
      const content = format === 'json' && typeof result.content === 'string' ? JSON.parse(result.content) : result.content;
      if (JSON.stringify(content ?? '').length > 2_000_000) throw new Error('Subtitle input too large');
      const parsed = importInput({ format, content, expectedDraftId: null });
      const { startSeconds, endSeconds } = row.episode;
      const offset = job.timeline === 'video' ? startSeconds : 0;
      const limit = endSeconds === null ? Infinity : endSeconds - startSeconds + offset;
      const input = alignAsrSource(parsed.cues, job.sourceStartSeconds, job.offsetMs);
      const cues = job.timeline === 'video' || job.sourceType === 'AUTHORIZED_ASR'
        ? alignTranscript(input, offset * 1000, limit * 1000) : parsed.cues;
      const normalized = cues.map((cue) => ({ ...cue, text: cue.text.normalize('NFC') }));
      const distinct = [...new Map(normalized.map((cue) => [JSON.stringify([cue.startMs, cue.endMs, cue.text]), cue])).values()];
      const { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, youtubeId } = job;
      const checksum = createHash('sha256').update(JSON.stringify(content)).digest('hex');
      const draft = await editorial.replaceDraft(row.episodeId, { expectedDraftId: null, format: 'json', content: { cues: distinct } },
        randomUUID(), null, { youtubeId, provenance: {
          sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, youtubeId, format, checksum,
          original: content as Prisma.InputJsonValue, track: result.track ?? null, asrReason: job.asrReason ?? null,
          sourceStartSeconds: job.sourceStartSeconds ?? null, offsetMs: job.offsetMs ?? null,
          audioFileName: job.mediaPath ? basename(job.mediaPath) : null,
        } });
      console.log(JSON.stringify({ episodeId: row.episodeId, draftId: draft.id, status: 'IMPORTED', segments: distinct.length }));
    } catch (error) {
      const status = error instanceof CaptionRequestError && [401, 403].includes(error.status) ? 'NEEDS_PERMISSION' : 'IMPORT_FAILED';
      const message = error instanceof CaptionRequestError ? error.message : job.mediaPath
        ? 'Local ASR or transcript import failed. See worker output.' : 'Import failed validation or existing-draft protection';
      await db.transcriptIngest.updateMany({ where: { episodeId: row.episodeId, attempts, status: row.status },
        data: { status, lastError: message, nextAttemptAt: new Date(Date.now() + 30000 * 2 ** attempts) } });
      console.log(JSON.stringify({ episodeId: row.episodeId, status, message }));
      process.exitCode = 1;
    }
  }
}

async function main() {
  const [action, episodeId, file] = process.argv.slice(2);
  const url = process.env.DATABASE_URL && new URL(process.env.DATABASE_URL);
  if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]', 'postgres'].includes(url.hostname)) {
    throw new Error('Set DATABASE_URL to the existing local PostgreSQL instance');
  }
  const db = new Database();
  try {
    if (action === 'queue' && isUuid(episodeId) && file) console.log(await queue(db, episodeId, file));
    else if (action === 'discover') await discover(db);
    else if (action === 'run') await run(db);
    else if (action === 'asr-check' && isUuid(episodeId)) {
      const existing = await db.episode.findUniqueOrThrow({ where: { id: episodeId },
        select: { draftId: true, publishedId: true, transcriptIngest: { select: { job: true } } } });
      if (existing.draftId || existing.publishedId || existing.transcriptIngest?.job) {
        throw new Error('Episode already has learning material or an authorized import queued');
      }
      console.log({ episodeId, readyForAuthorizedLocalAudio: true });
    }
    else if (action === 'retry' && isUuid(episodeId)) {
      console.log(await db.transcriptIngest.updateMany({ where: { episodeId,
        status: { in: ['IMPORT_FAILED', 'NEEDS_PERMISSION'] }, job: { not: Prisma.DbNull } },
        data: { status: 'IMPORT_AUTHORIZED', attempts: 0, nextAttemptAt: new Date(), lastError: null } }));
    } else if (action === 'report') console.log(JSON.stringify(await db.episode.findMany({ where: { series: { animeNarrative: { not: null } } },
      orderBy: [{ youtubeId: 'asc' }, { id: 'asc' }], select: { id: true, youtubeId: true, title: true,
        series: { select: { slug: true } }, transcriptIngest: { select: { status: true, discovery: true, lastError: true } },
        draft: { select: { nlpStatus: true, _count: { select: { lines: true } } } },
        published: { select: { _count: { select: { lines: true } } } },
      } }), null, 2));
    else throw new Error('Use discover, queue <episodeId> <job.json>, run, retry <episodeId>, asr-check <episodeId>, or report');
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Transcript import failed');
  process.exitCode = 1;
});
