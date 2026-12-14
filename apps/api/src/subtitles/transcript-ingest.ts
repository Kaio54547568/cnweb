import { BeforeApplicationShutdown, Injectable, Logger } from '@nestjs/common';
import { Prisma, PrismaClient, TranscriptImportStatus } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, extname, join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { legacyEpisode } from '../catalog/access';
import { httpsSource } from '../catalog/anime-verification';
import { Database } from '../database';
import { ApiProblem } from '../http';
import { Editorial } from './editorial';
import { importInput, isUuid } from './input';
import { validateSpeakers } from './lines';
import { CaptionRequestError, downloadJapaneseCaption, japaneseCaptions, videoCaptionFlag } from './youtube-captions';

export type Source = 'YOUTUBE' | 'FILE' | 'LICENSED_JSON' | 'MANUAL' | 'AUTHORIZED_ASR';
export interface Job {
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

/** Who asked for the import. Their account becomes the author of the draft the import creates. */
export interface ImportRequester { by: string; requestId: string }

export interface RunResult {
  episodeId: string;
  status: 'IMPORTED' | 'IMPORT_FAILED' | 'NEEDS_PERMISSION';
  draftId?: string;
  segments?: number;
  message?: string;
}

export interface Credential { token?: string; key?: string }

const maxAttempts = 5;
const sources: Source[] = ['FILE', 'YOUTUBE', 'LICENSED_JSON', 'MANUAL', 'AUTHORIZED_ASR'];
const youtubeHosts = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtube-nocookie.com', 'www.youtube-nocookie.com', 'youtu.be']);

function invalid(message: string): never {
  throw new ApiProblem(400, 'INVALID_IMPORT', message);
}

export function credentialFromEnvironment(): Credential {
  return { token: process.env.YOUTUBE_CAPTIONS_TOKEN || undefined, key: process.env.YOUTUBE_API_KEY || undefined };
}

/** Video ID of a watch, youtu.be, shorts, live or embed link. Returns null for anything else. */
export function youtubeIdFromUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 300) return null;
  const url = URL.parse(value.trim());
  if (!url || url.protocol !== 'https:' || url.username || url.password || !youtubeHosts.has(url.hostname)) return null;
  const parts = url.pathname.split('/').filter(Boolean);
  const candidate = url.hostname === 'youtu.be' ? parts[0]
    : parts[0] === 'watch' ? url.searchParams.get('v') ?? undefined
    : ['shorts', 'live', 'embed'].includes(parts[0]) ? parts[1] : undefined;
  return candidate && /^[\w-]{11}$/.test(candidate) ? candidate : null;
}

export function watchUrl(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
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

async function localMediaJob(job: Job, episodeId: string) {
  const directory = await mkdtemp(join(tmpdir(), 'cnweb-asr-'));
  const output = join(directory, 'result.json');
  try {
    const script = resolve(__dirname, '../../../transcript/scripts/authorized-asr.py');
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

/** Looks up Japanese caption tracks of one video and classifies the result. */
export async function discoverVideo(videoId: string, credential: Credential) {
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
  return { status, result };
}

/** Records who granted the right to use the transcript and its translation for exactly this draft. */
export async function recordTranscriptRights(db: PrismaClient, episodeId: string, input: unknown, reviewer: string) {
  const rights = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (!isUuid(rights.draftId) || !httpsSource(rights.transcriptSource) || !httpsSource(rights.translationSource) ||
      !httpsSource(rights.permissionSource) || typeof reviewer !== 'string' || !reviewer.trim()) {
    throw new ApiProblem(400, 'INVALID_RIGHTS',
      'Expected draftId, transcriptSource, translationSource, permissionSource (https URLs) and a reviewer');
  }
  const draftId = rights.draftId.toLowerCase();
  if (!await db.episode.count({ where: { id: episodeId } })) throw new ApiProblem(404, 'NOT_FOUND', 'Episode not found');
  const result = await db.episode.updateMany({
    where: { id: episodeId, draftId },
    data: { animeTranscriptRights: {
      draftId, transcriptSource: rights.transcriptSource, translationSource: rights.translationSource,
      permissionSource: rights.permissionSource, reviewer, approvedAt: new Date().toISOString(),
    } },
  });
  if (result.count !== 1) throw new ApiProblem(409, 'REVISION_CONFLICT', 'Reload the current draft and try again');
  return { episodeId, draftId, rights: 'approved' as const };
}

const retryable: TranscriptImportStatus[] = ['IMPORT_FAILED', 'NEEDS_PERMISSION'];
const discoverable: TranscriptImportStatus[] = ['NOT_CHECKED', 'CAPTIONS_DETECTED', 'NO_CAPTIONS', 'NEEDS_PERMISSION'];

@Injectable()
export class TranscriptIngestService {
  private readonly logger = new Logger(TranscriptIngestService.name);

  constructor(private readonly db: Database, private readonly editorial: Editorial) {}

  /** State of the import for the CMS. The queued job body (subtitle text, local paths) is never returned. */
  async summary(episodeId: string) {
    const row = await this.db.transcriptIngest.findUnique({ where: { episodeId } });
    if (!row) return null;
    const job = row.job as unknown as Job | null;
    return {
      episodeId, status: row.status, attempts: row.attempts, maxAttempts, nextAttemptAt: row.nextAttemptAt,
      lastError: row.lastError, discovery: row.discovery, requestedById: row.requestedById, updatedAt: row.updatedAt,
      job: job && { sourceType: job.sourceType, sourceUrl: job.sourceUrl, rightsUrl: job.rightsUrl, format: job.format,
        timeline: job.timeline, trackId: job.trackId ?? null },
    };
  }

  /** The transcript rights recorded for the episode, shown next to the import so the editor sees what is missing. */
  async rightsFor(episodeId: string) {
    const episode = await this.db.episode.findUnique({ where: { id: episodeId },
      select: { animeTranscriptRights: true, draftId: true, draft: { select: { provenance: true } } } });
    if (!episode) throw new ApiProblem(404, 'NOT_FOUND', 'Episode not found');
    // Same rule as publishing: anime episodes and drafts imported from a source need rights recorded for that draft.
    const anime = !await this.db.episode.count({ where: { id: episodeId, ...legacyEpisode() } });
    const rights = episode.animeTranscriptRights as Record<string, unknown> | null;
    return {
      required: anime || episode.draft?.provenance != null,
      current: !!rights && !!episode.draftId && rights.draftId === episode.draftId,
      record: rights && { draftId: rights.draftId, transcriptSource: rights.transcriptSource,
        translationSource: rights.translationSource, permissionSource: rights.permissionSource,
        reviewer: rights.reviewer, approvedAt: rights.approvedAt },
    };
  }

  /** Looks for Japanese caption tracks of every episode that has not been checked yet (command line). */
  async discoverBatch(log: (entry: unknown) => void) {
    const credential = credentialFromEnvironment();
    if (!credential.token && !credential.key) throw new Error('Set YOUTUBE_API_KEY or YOUTUBE_CAPTIONS_TOKEN for discovery');
    const episodes = await this.db.episode.findMany({ where: { draftId: null, OR: [
      { transcriptIngest: null }, { transcriptIngest: { is: { status: 'NOT_CHECKED' } } },
    ] }, select: { id: true, youtubeId: true }, orderBy: { id: 'asc' }, take: 500 });
    const byVideo = new Map<string, string[]>();
    for (const episode of episodes) if (/^[\w-]{11}$/.test(episode.youtubeId)) {
      byVideo.set(episode.youtubeId, [...byVideo.get(episode.youtubeId) ?? [], episode.id]);
    }
    for (const [videoId, ids] of byVideo) {
      const { status, result } = await discoverVideo(videoId, credential);
      await this.db.transcriptIngest.createMany({ data: ids.map((episodeId) => ({ episodeId })), skipDuplicates: true });
      await this.db.transcriptIngest.updateMany({ where: { episodeId: { in: ids }, status: 'NOT_CHECKED' },
        data: { status, discovery: result } });
      log({ videoId, episodeCount: ids.length, status, result });
      await delay(250);
    }
  }

  /**
   * Checks one episode's video for Japanese caption tracks. Without YouTube credentials on this process the
   * episode stays NOT_CHECKED so the editor can still queue a file.
   */
  async discoverEpisode(episodeId: string, requester?: ImportRequester) {
    const episode = await this.db.episode.findUnique({ where: { id: episodeId },
      select: { youtubeId: true, draftId: true, publishedId: true, transcriptIngest: { select: { job: true } } } });
    if (!episode) throw new ApiProblem(404, 'NOT_FOUND', 'Episode not found');
    if (episode.draftId || episode.publishedId || episode.transcriptIngest?.job) {
      throw new ApiProblem(409, 'TRANSCRIPT_EXISTS', 'Episode already has learning material or a queued import');
    }
    if (!/^[\w-]{11}$/.test(episode.youtubeId)) invalid('The episode video is not a YouTube video');
    const requested = requester && { requestedById: requester.by, requestId: requester.requestId };
    await this.db.transcriptIngest.upsert({ where: { episodeId },
      create: { episodeId, ...requested }, update: { ...requested } });
    const credential = credentialFromEnvironment();
    if (credential.token || credential.key) {
      const { status, result } = await discoverVideo(episode.youtubeId, credential);
      await this.db.transcriptIngest.updateMany({
        where: { episodeId, status: { in: discoverable }, job: { equals: Prisma.DbNull } },
        data: { status, discovery: result },
      });
    }
    return this.summary(episodeId);
  }

  /**
   * Validates an import specification and stores it as the episode's job. `local` is true only for the command
   * line, which may read subtitle files and local audio; the API accepts inline subtitle content only.
   */
  async queue(episodeId: string, input: unknown, options: { local: boolean; requester?: ImportRequester }) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) invalid('Supply a JSON object');
    const specification = input as Job & { inputFile?: string; replaceFailedAt?: string };
    const { replaceFailedAt } = specification;
    if (replaceFailedAt !== undefined && (typeof replaceFailedAt !== 'string' ||
        !Number.isFinite(Date.parse(replaceFailedAt)) || new Date(replaceFailedAt).toISOString() !== replaceFailedAt)) {
      invalid('Use the updatedAt timestamp of the failed import');
    }
    const reviewer = options.requester?.by ?? specification.reviewer;
    const episode = await this.db.episode.findUnique({ where: { id: episodeId },
      select: { youtubeId: true, draftId: true, publishedId: true } });
    if (!episode) throw new ApiProblem(404, 'NOT_FOUND', 'Episode not found');
    if (episode.draftId || episode.publishedId) {
      throw new ApiProblem(409, 'TRANSCRIPT_EXISTS', 'Episode already has learning material or a queued import');
    }
    if (!options.local && (specification.mediaPath !== undefined || specification.inputFile !== undefined ||
        specification.sourceType === 'AUTHORIZED_ASR')) {
      invalid('Local files and audio imports can only be queued from the command line');
    }
    if (!httpsSource(specification.sourceUrl) || !httpsSource(specification.rightsUrl) ||
        typeof reviewer !== 'string' || !reviewer.trim() || specification.language !== 'ja' ||
        !sources.includes(specification.sourceType) || !['video', 'episode'].includes(specification.timeline) ||
        (specification.sourceType === 'AUTHORIZED_ASR' &&
          !['NO_CAPTIONS', 'NO_AUTHORIZED_CAPTIONS'].includes(specification.asrReason ?? '')) ||
        !['srt', 'vtt', 'json'].includes(specification.format)) {
      invalid('Supply Japanese source, permission, reviewer, format and timeline');
    }
    const { sourceType, sourceUrl, rightsUrl, language, timeline, format, trackId, asrReason,
      sourceStartSeconds, offsetMs } = specification;
    if (trackId !== undefined && (typeof trackId !== 'string' || !trackId || trackId.length > 200)) invalid('Invalid track');
    if ((sourceStartSeconds !== undefined || offsetMs !== undefined) &&
        (sourceType !== 'AUTHORIZED_ASR' || (sourceStartSeconds !== undefined &&
          !(typeof sourceStartSeconds === 'number' && sourceStartSeconds >= 0 && sourceStartSeconds <= 86400)) ||
          (offsetMs !== undefined && (!Number.isSafeInteger(offsetMs) || Math.abs(offsetMs) > 86_400_000)))) {
      invalid('Invalid verified ASR source start or administrative offset');
    }
    const data = { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, format,
      youtubeId: episode.youtubeId, ...(trackId && { trackId }), ...(asrReason && { asrReason }),
      ...(sourceStartSeconds !== undefined && { sourceStartSeconds }), ...(offsetMs !== undefined && { offsetMs }) };
    let mediaPath: string | undefined;
    if (specification.mediaPath !== undefined) {
      if (sourceType !== 'AUTHORIZED_ASR' || format !== 'json' || sourceStartSeconds === undefined ||
          specification.inputFile || specification.content || typeof specification.mediaPath !== 'string') {
        invalid('Local audio requires verified ASR timing and a media file instead of subtitle input');
      }
      mediaPath = await realpath(specification.mediaPath);
      const file = await stat(mediaPath);
      if (!['.mp4', '.mp3', '.wav', '.webm'].includes(extname(mediaPath).toLowerCase()) ||
          !file.isFile() || file.size > 1024 ** 3) invalid('Expected a local MP4, MP3, WAV or WebM under 1 GB');
    }
    const content = specification.inputFile ? await readFile(specification.inputFile, 'utf8') : specification.content;
    if (sourceType !== 'YOUTUBE' && !mediaPath) {
      if (content === undefined || JSON.stringify(content).length > 2_000_000) invalid('Expected subtitle input under 2 MB');
      let parsed = content;
      if (format === 'json' && typeof content === 'string') {
        try { parsed = JSON.parse(content); } catch { invalid('Invalid subtitle JSON'); }
      }
      const { cues } = importInput({ expectedDraftId: null, format, content: parsed });
      await validateSpeakers(this.db, episodeId, cues);
    }
    const job = { ...data, ...(mediaPath ? { mediaPath } : content !== undefined && { content }) };
    const requested = { requestedById: options.requester?.by ?? null, requestId: options.requester?.requestId ?? null };
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
      const fresh = await tx.episode.findUniqueOrThrow({ where: { id: episodeId }, select: { draftId: true, youtubeId: true, publishedId: true } });
      if (fresh.draftId || fresh.publishedId || fresh.youtubeId !== episode.youtubeId) {
        throw new ApiProblem(409, 'TRANSCRIPT_EXISTS', 'Episode already has learning material or a queued import');
      }
      const update = { status: TranscriptImportStatus.IMPORT_AUTHORIZED, job: job as Prisma.InputJsonValue,
        attempts: 0, nextAttemptAt: new Date(), lastError: null, ...requested };
      if (replaceFailedAt !== undefined) {
        const replaced = await tx.transcriptIngest.updateMany({
          where: { episodeId, status: { in: retryable }, updatedAt: new Date(replaceFailedAt), job: { not: Prisma.DbNull } },
          data: update,
        });
        if (!replaced.count) throw new ApiProblem(409, 'IMPORT_CHANGED', 'Reload the failed import before replacing it');
        return;
      }
      const existing = await tx.transcriptIngest.findUnique({ where: { episodeId }, select: { job: true } });
      if (existing?.job) throw new ApiProblem(409, 'TRANSCRIPT_EXISTS', 'Episode already has a queued import');
      await tx.transcriptIngest.upsert({ where: { episodeId }, create: { episodeId, ...update }, update });
    });
    return { episodeId, status: 'IMPORT_AUTHORIZED' as const };
  }

  /** Puts a failed or permission-blocked job back in line. Returns false when there was nothing to retry. */
  async retry(episodeId: string): Promise<boolean> {
    const { count } = await this.db.transcriptIngest.updateMany({
      where: { episodeId, status: { in: retryable }, job: { not: Prisma.DbNull } },
      data: { status: 'IMPORT_AUTHORIZED', attempts: 0, nextAttemptAt: new Date(), lastError: null },
    });
    return count === 1;
  }

  async rights(episodeId: string, input: unknown, reviewer: string) {
    return recordTranscriptRights(this.db, episodeId, input, reviewer);
  }

  /**
   * Imports every job that is due, at most five tries each with a growing delay. Jobs that read local audio can take
   * an hour, so only the command line runs them unless `includeLocalMedia` is set.
   */
  async runDue(options: { includeLocalMedia: boolean; limit?: number }): Promise<RunResult[]> {
    // A worker can exit after claiming its last attempt. Expire the lease atomically
    // so a late completion cannot commit a draft after the editor has regained control.
    const expired = await this.db.transcriptIngest.updateMany({
      where: { status: 'IMPORT_AUTHORIZED', attempts: { gte: maxAttempts },
        job: { not: Prisma.DbNull }, nextAttemptAt: { lte: new Date() } },
      data: { status: 'IMPORT_FAILED', lastError: 'Lần nhập cuối đã hết thời gian xử lý. Hãy thử lại hoặc thay nội dung.' },
    });
    if (expired.count) this.logger.warn({ operation: 'transcript_final_lease_expired', count: expired.count });

    const rows = await this.db.transcriptIngest.findMany({
      where: { status: { in: ['IMPORT_AUTHORIZED', 'IMPORT_FAILED'] }, attempts: { lt: maxAttempts },
        job: { not: Prisma.DbNull },
        // Exclude CLI-only files before LIMIT so they cannot occupy every worker slot.
        ...(!options.includeLocalMedia && { AND: [{ job: { path: ['mediaPath'], equals: Prisma.DbNull } }] }),
        nextAttemptAt: { lte: new Date() } }, take: options.limit ?? 100, orderBy: { nextAttemptAt: 'asc' },
      include: { episode: { select: { youtubeId: true, startSeconds: true, endSeconds: true, draftId: true } } },
    });
    const results: RunResult[] = [];
    for (const row of rows) {
      const job = row.job as unknown as Job | null;
      if (!job || (job.mediaPath && !options.includeLocalMedia)) continue;
      const attempts = row.attempts + 1;
      const leaseUntil = new Date(Date.now() + (job.mediaPath ? 3_660_000 : 300_000));
      const claim = await this.db.transcriptIngest.updateMany({ where: { episodeId: row.episodeId, attempts: row.attempts,
        status: row.status, updatedAt: row.updatedAt, nextAttemptAt: { lte: new Date() } },
      data: { attempts, status: 'IMPORT_AUTHORIZED', nextAttemptAt: leaseUntil } });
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
        // A first draft gets its own cue IDs. Keep the exported IDs only in provenance.original.
        const normalized = cues.map(({ id: _sourceId, ...cue }) => ({ ...cue, text: cue.text.normalize('NFC') }));
        const distinct = [...new Map(normalized.map((cue) => [JSON.stringify([cue.startMs, cue.endMs, cue.text]), cue])).values()];
        const { sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, youtubeId } = job;
        const checksum = createHash('sha256').update(JSON.stringify(content)).digest('hex');
        const draft = await this.editorial.replaceDraft(row.episodeId, { expectedDraftId: null, format: 'json', content: { cues: distinct } },
          row.requestId ?? randomUUID(), row.requestedById, { youtubeId, leaseUntil, provenance: {
            sourceType, sourceUrl, rightsUrl, reviewer, language, timeline, youtubeId, format, checksum,
            original: content as Prisma.InputJsonValue, track: result.track ?? null, asrReason: job.asrReason ?? null,
            sourceStartSeconds: job.sourceStartSeconds ?? null, offsetMs: job.offsetMs ?? null,
            audioFileName: job.mediaPath ? basename(job.mediaPath) : null,
          } });
        results.push({ episodeId: row.episodeId, draftId: draft.id, status: 'IMPORTED', segments: distinct.length });
      } catch (error) {
        const status = error instanceof CaptionRequestError && [401, 403].includes(error.status) ? 'NEEDS_PERMISSION' : 'IMPORT_FAILED';
        const message = error instanceof CaptionRequestError ? error.message : job.mediaPath
          ? 'Local ASR or transcript import failed. See worker output.' : 'Import failed validation or existing-draft protection';
        await this.db.transcriptIngest.updateMany({ where: { episodeId: row.episodeId, attempts,
          status: 'IMPORT_AUTHORIZED', nextAttemptAt: leaseUntil },
          data: { status, lastError: message, nextAttemptAt: new Date(Date.now() + 30000 * 2 ** attempts) } });
        results.push({ episodeId: row.episodeId, status, message });
      }
    }
    return results;
  }
}

/** Runs due imports in the worker process every half minute. Local audio jobs stay with the command line. */
@Injectable()
export class TranscriptImportWorker implements BeforeApplicationShutdown {
  private readonly logger = new Logger(TranscriptImportWorker.name);
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private closing = false;

  constructor(private readonly ingest: TranscriptIngestService) {}

  start(intervalMs = 30_000): void {
    const tick = () => {
      this.running = this.ingest.runDue({ includeLocalMedia: false, limit: 20 }).then((results) => {
        for (const result of results) this.logger.log({ service: 'worker', operation: 'transcript_import', ...result });
      }).catch((error: Error) => {
        this.logger.warn({ service: 'worker', operation: 'transcript_import_failed', errorType: error.name });
      }).finally(() => {
        if (!this.closing) this.timer = setTimeout(tick, intervalMs);
      });
    };
    tick();
  }

  async beforeApplicationShutdown(): Promise<void> {
    this.closing = true;
    clearTimeout(this.timer);
    await this.running;
  }
}
