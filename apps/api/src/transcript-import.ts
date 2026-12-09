import { Prisma, TranscriptImportStatus } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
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
}

export function alignTranscript(input: ReturnType<typeof importInput>['cues'], startMs: number, endMs: number) {
  return input.flatMap(({ startMs: start, endMs: end, ...cue }) => {
    const from = Math.max(startMs, start);
    const to = Math.min(endMs, end);
    return from < to ? [{ ...cue, startMs: from - startMs, endMs: to - startMs }] : [];
  });
}

async function queue(db: Database, episodeId: string, file: string) {
  const specification = JSON.parse(await readFile(file, 'utf8')) as Job & { inputFile?: string };
  const episode = await db.episode.findUniqueOrThrow({ where: { id: episodeId }, select: { youtubeId: true, draftId: true } });
  if (episode.draftId) return { status: 'SKIP_EXISTING_DRAFT' };
  if (!httpsSource(specification.sourceUrl) || !httpsSource(specification.rightsUrl) ||
      typeof specification.reviewer !== 'string' || !specification.reviewer.trim() || specification.language !== 'ja' ||
      !['FILE', 'YOUTUBE', 'LICENSED_JSON', 'MANUAL', 'AUTHORIZED_ASR'].includes(specification.sourceType) ||
      !['video', 'episode'].includes(specification.timeline) ||
      (specification.sourceType === 'AUTHORIZED_ASR' && !['NO_CAPTIONS', 'NO_AUTHORIZED_CAPTIONS'].includes(specification.asrReason ?? '')) ||
      !['srt', 'vtt', 'json'].includes(specification.format)) throw new Error('Supply Japanese source, permission, reviewer, format and timeline');
  const { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, format, trackId, asrReason } = specification;
  const data = { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, format,
    youtubeId: episode.youtubeId, ...(trackId && { trackId }), ...(asrReason && { asrReason }) };
  const content = specification.inputFile ? await readFile(specification.inputFile, 'utf8') : specification.content;
  if (sourceType !== 'YOUTUBE') {
    if (content === undefined || JSON.stringify(content).length > 2_000_000) throw new Error('Expected subtitle input under 2 MB');
    importInput({ expectedDraftId: null, format, content: format === 'json' && typeof content === 'string' ? JSON.parse(content) : content });
  }
  const job = { ...data, ...(sourceType !== 'YOUTUBE' && { content }) };
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
    const fresh = await tx.episode.findUniqueOrThrow({ where: { id: episodeId }, select: { draftId: true, youtubeId: true } });
    const existing = await tx.transcriptIngest.findUnique({ where: { episodeId } });
    if (fresh.draftId || fresh.youtubeId !== episode.youtubeId || existing?.job) throw new Error('Episode already has a draft or queued job');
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
      status: row.status, nextAttemptAt: { lte: new Date() } }, data: { attempts, nextAttemptAt: new Date(Date.now() + 300000) } });
    if (!claim.count) continue;
    try {
      if (row.episode.draftId || row.episode.youtubeId !== job.youtubeId) throw new Error('Episode or draft changed');
      const format = job.sourceType === 'YOUTUBE' ? 'vtt' : job.format;
      const result = job.sourceType === 'YOUTUBE'
        ? await downloadJapaneseCaption(job.youtubeId, process.env.YOUTUBE_CAPTIONS_TOKEN ?? '', job.trackId)
        : { content: job.content, track: null };
      const content = format === 'json' && typeof result.content === 'string' ? JSON.parse(result.content) : result.content;
      if (JSON.stringify(content ?? '').length > 2_000_000) throw new Error('Subtitle input too large');
      const parsed = importInput({ format, content, expectedDraftId: null });
      const { startSeconds, endSeconds } = row.episode;
      const cues = job.timeline === 'video' ? alignTranscript(parsed.cues, startSeconds * 1000,
        endSeconds === null ? Infinity : endSeconds * 1000) : parsed.cues;
      const normalized = cues.map((cue) => ({ ...cue, text: cue.text.normalize('NFC') }));
      const distinct = [...new Map(normalized.map((cue) => [JSON.stringify([cue.startMs, cue.endMs, cue.text]), cue])).values()];
      const { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, youtubeId } = job;
      const checksum = createHash('sha256').update(JSON.stringify(content)).digest('hex');
      const draft = await editorial.replaceDraft(row.episodeId, { expectedDraftId: null, format: 'json', content: { cues: distinct } },
        randomUUID(), null, { youtubeId, provenance: {
          sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, youtubeId, format, checksum,
          original: content as Prisma.InputJsonValue, track: result.track ?? null, asrReason: job.asrReason ?? null,
        } });
      console.log(JSON.stringify({ episodeId: row.episodeId, draftId: draft.id, status: 'IMPORTED', segments: distinct.length }));
    } catch (error) {
      const status = error instanceof CaptionRequestError && [401, 403].includes(error.status) ? 'NEEDS_PERMISSION' : 'IMPORT_FAILED';
      const message = error instanceof CaptionRequestError ? error.message : 'Import failed validation or existing-draft protection';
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
