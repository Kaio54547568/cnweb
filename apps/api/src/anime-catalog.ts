import { AnimeNarrative, AnimeStatus, JlptLevel, Prisma, PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { assessVideo, discoverUploads, EpisodeEvidence, fetchVideo, httpsSource, scanChannel, validateEvidence } from './catalog/anime-verification';
import { isUuid } from './subtitles/input';

interface Candidate {
  slug: string;
  titleJa: string;
  titleRomaji: string;
  titleEn: string;
  genre: string;
  synopsisVi: string;
  estimatedJlpt: JlptLevel[];
  narrativeType: AnimeNarrative;
}

interface VideoSource {
  slug: string;
  sourceUrl: string;
  titleJa: string;
  seasonNumber: number;
  episodeNumber: number | null;
  startSeconds?: number;
  endSeconds?: number;
  expiresAt?: string;
  publisherSource?: string;
  publishedAt?: string;
  channelId?: string;
  contentType: EpisodeEvidence['contentType'];
  review?: {
    result: 'played' | 'region_blocked' | 'private';
    checkedAt: string;
    channelId?: string;
    durationSeconds?: number;
  };
}

async function importVideoSources(db: PrismaClient, sources: VideoSource[]) {
  const series = await db.series.findMany({
    where: { slug: { in: sources.map(({ slug }) => slug) }, animeNarrative: { not: null } },
    select: { id: true, slug: true },
  });
  const bySlug = new Map(series.map(({ slug, id }) => [slug, id]));
  const data = sources.flatMap((source) => {
    const url = new URL(source.sourceUrl);
    const youtubeId = url.searchParams.get('v');
    if (url.origin !== 'https://www.youtube.com' || url.pathname !== '/watch' || !youtubeId || !/^[\w-]{11}$/.test(youtubeId)) {
      throw new Error('Expected a canonical YouTube watch link');
    }
    const seriesId = bySlug.get(source.slug);
    if (!seriesId) return [];
    const hash = createHash('sha256').update(JSON.stringify([source.slug, youtubeId, source.episodeNumber, source.seasonNumber]))
      .digest('hex');
    const id = `${hash.slice(0, 8)}-${hash.slice(8, 12)}-8${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
    return [{
      id, seriesId, youtubeId, title: source.titleJa, seasonNumber: source.seasonNumber, episodeNumber: source.episodeNumber,
      startSeconds: source.startSeconds ?? 0, endSeconds: source.endSeconds,
      ...(source.expiresAt && { animeExpiresAt: new Date(source.expiresAt) }),
      animeStatus: AnimeStatus.PENDING_VERIFICATION, visibility: 'SAMPLE' as const,
      animeEvidence: { candidate: { ...source }, reason: 'region_unverified' },
    }];
  });
  const { count } = await db.episode.createMany({ data, skipDuplicates: true });
  let reviewsApplied = 0;
  for (const { id, youtubeId, animeEvidence } of data) {
    const source = animeEvidence.candidate;
    const review = source.review;
    if (!review) continue;
    const checkedAt = Date.parse(review.checkedAt);
    const expires = source.expiresAt ? Date.parse(source.expiresAt) : Infinity;
    const validUntil = Math.min(checkedAt + 7 * 86400000, expires);
    if (!Number.isFinite(checkedAt) || checkedAt > Date.now() || (review.result === 'played' && !(validUntil > Date.now()))) continue;
    let evidence: EpisodeEvidence | undefined;
    if (review.result === 'played') {
      evidence = {
        youtubeId, channelId: review.channelId ?? '', publisherSource: source.publisherSource ?? '',
        episodeSource: source.sourceUrl, reviewer: 'cnweb IFrame review (VN)', originalAudio: 'ja',
        contentType: source.contentType, seasonNumber: source.seasonNumber, episodeNumber: source.episodeNumber,
        ...(source.startSeconds !== undefined && { startSeconds: source.startSeconds }),
        ...(source.endSeconds !== undefined && { endSeconds: source.endSeconds }),
        durationSeconds: review.durationSeconds ?? 0, vietnamPlaybackCheckedAt: review.checkedAt,
        ...(source.expiresAt && { expiresAt: source.expiresAt }),
      };
      validateEvidence(evidence);
    }
    const updated = await db.episode.updateMany({
      where: { id, youtubeId, animeStatus: AnimeStatus.PENDING_VERIFICATION,
        animeEvidence: { path: ['reason'], equals: 'region_unverified' } },
      data: {
        animeStatus: evidence ? AnimeStatus.VERIFIED : expires <= Date.now() ? AnimeStatus.EXPIRED : AnimeStatus.UNAVAILABLE,
        ...(source.expiresAt && { animeExpiresAt: new Date(source.expiresAt) }),
        animeVerifiedUntil: evidence ? new Date(validUntil) : null,
        durationMs: evidence ? (evidence.contentType === 'segment'
          ? evidence.endSeconds! - evidence.startSeconds! : evidence.durationSeconds) * 1000 : undefined,
        animeEvidence: JSON.parse(JSON.stringify({ candidate: source, evidence, checkedAt: review.checkedAt,
          method: 'youtube_iframe_vn', reason: review.result })),
      },
    });
    reviewsApplied += updated.count;
  }
  return { imported: count, skipped: sources.length - count, reviewsApplied };
}

export async function expireAnime(db: PrismaClient, now = new Date()) {
  const expired = await db.episode.updateMany({
    where: { animeExpiresAt: { lte: now }, animeStatus: { not: AnimeStatus.EXPIRED } },
    data: { animeStatus: AnimeStatus.EXPIRED, animeVerifiedUntil: null },
  });
  return { expired: expired.count };
}

export async function importCandidates(db: PrismaClient, entries: Candidate[]) {
  const { count } = await db.series.createMany({
    skipDuplicates: true,
    data: entries.map((entry) => ({
      slug: entry.slug,
      title: entry.titleJa,
      titleRomaji: entry.titleRomaji,
      titleEn: entry.titleEn,
      description: entry.synopsisVi,
      genre: entry.genre,
      level: entry.estimatedJlpt[0] ?? null,
      animeJlpt: entry.estimatedJlpt,
      animeNarrative: entry.narrativeType,
    })),
  });
  return { imported: count, skipped: entries.length - count, needsReview: entries.length };
}

async function applyVerification(db: PrismaClient, episodeId: string, evidence: EpisodeEvidence, key: string,
  options: { priorEvidence?: Prisma.JsonValue; replacement?: boolean } = {}) {
  validateEvidence(evidence);
  const expired = evidence.expiresAt && Date.parse(evidence.expiresAt) <= Date.now();
  const video = expired ? undefined : await fetchVideo(evidence.youtubeId, key);
  const checkedAt = new Date();
  const result = assessVideo(evidence, video, checkedAt);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
    const row = await tx.episode.findUniqueOrThrow({
      where: { id: episodeId },
      select: { youtubeId: true, animeStatus: true, animeEvidence: true, publishedId: true, draftId: true,
        episodeNumber: true, seasonNumber: true, animeExpiresAt: true,
        startSeconds: true, endSeconds: true,
        series: { select: { animeNarrative: true } } },
    });
    if (!row.series?.animeNarrative || (!options.replacement && row.youtubeId !== evidence.youtubeId)) {
      throw new Error('The CMS episode must match the anime series and YouTube ID under review');
    }
    if (options.priorEvidence !== undefined && JSON.stringify(options.priorEvidence) !== JSON.stringify(row.animeEvidence)) {
      throw new Error('Evidence changed during revalidation. Repeat the check.');
    }
    if (options.replacement) {
      const blocked = row.animeStatus === AnimeStatus.UNAVAILABLE || row.animeStatus === AnimeStatus.EXPIRED ||
        Boolean(row.animeExpiresAt && row.animeExpiresAt <= checkedAt);
      if (!blocked || result.status !== AnimeStatus.VERIFIED || row.youtubeId === evidence.youtubeId ||
          row.seasonNumber !== evidence.seasonNumber || row.episodeNumber !== evidence.episodeNumber ||
          row.draftId || row.publishedId) {
        throw new Error('Replacement requires an unavailable episode without a transcript and a verified video for the same episode');
      }
    }
    if (row.publishedId && (row.startSeconds !== (evidence.startSeconds ?? 0) ||
        row.endSeconds !== (evidence.endSeconds ?? null))) {
      throw new Error('Review existing transcript timing before editing published segment bounds');
    }
    const status = result.status === AnimeStatus.VERIFIED
      ? (row.publishedId && row.animeStatus === AnimeStatus.PUBLISHED ? AnimeStatus.PUBLISHED : AnimeStatus.PENDING_EDITORIAL)
      : result.status;
    await tx.episode.update({
      where: { id: episodeId },
      data: {
        animeStatus: status,
        animeVerifiedUntil: result.validUntil ?? null,
        animeExpiresAt: evidence.expiresAt ? new Date(evidence.expiresAt) : null,
        animeEvidence: JSON.parse(JSON.stringify({ evidence, checkedAt: checkedAt.toISOString(), reason: result.reason,
          publishedAt: result.publishedAt ?? null,
          ...(options.replacement && { previousVideo: { youtubeId: row.youtubeId, evidence: row.animeEvidence } }) })),
        ...(options.replacement && { youtubeId: evidence.youtubeId }),
        ...(result.duration && {
          durationMs: result.duration * 1000,
          seasonNumber: evidence.seasonNumber,
          episodeNumber: evidence.episodeNumber,
          startSeconds: evidence.startSeconds ?? 0,
          endSeconds: evidence.endSeconds ?? null,
        }),
      },
    });
  });
  return { episodeId, status: result.status, reason: result.reason, checkedAt };
}

async function recordRights(db: PrismaClient, episodeId: string, file: string) {
  const rights = JSON.parse(await readFile(file, 'utf8')) as {
    draftId: string; transcriptSource: string; translationSource: string; permissionSource: string; reviewer: string;
  };
  if (!rights || !isUuid(rights.draftId) || !httpsSource(rights.transcriptSource) ||
      !httpsSource(rights.translationSource) || !httpsSource(rights.permissionSource) ||
      typeof rights.reviewer !== 'string' || !rights.reviewer.trim()) {
    throw new Error('Expected draftId, transcriptSource, translationSource, permissionSource and reviewer');
  }
  const result = await db.episode.updateMany({
    where: { id: episodeId, draftId: rights.draftId },
    data: { animeTranscriptRights: {
      draftId: rights.draftId, transcriptSource: rights.transcriptSource, translationSource: rights.translationSource,
      permissionSource: rights.permissionSource, reviewer: rights.reviewer, approvedAt: new Date().toISOString(),
    } },
  });
  if (result.count !== 1) throw new Error('Anime draft changed or does not exist');
  return { episodeId, draftId: rights.draftId, rights: 'approved' };
}

async function main() {
  const [action, episodeId, file] = process.argv.slice(2);
  if ((action === 'discover' || action === 'scan' || action === 'scan-native') && episodeId) {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) throw new Error('Set YOUTUBE_API_KEY in the process environment');
    const result = action === 'discover' ? await discoverUploads(episodeId, key, file)
      : await scanChannel(episodeId, key, file, action === 'scan-native');
    console.log(JSON.stringify(result, null, 2));
    return;
  }
  const db = new PrismaClient();
  try {
    if (action === 'expire' || action === 'revalidate') {
      console.log(await expireAnime(db));
      if (action === 'expire') return;
    }
    if (action === 'import') {
      console.log(await importCandidates(db, JSON.parse(await readFile('prisma/anime-catalog.json', 'utf8'))));
      console.log({ episodes: await importVideoSources(db, JSON.parse(await readFile('prisma/anime-video-sources.json', 'utf8'))) });
      console.log(await expireAnime(db));
    } else if (action === 'report') {
      console.log(JSON.stringify(await db.series.findMany({
        where: { animeNarrative: { not: null } },
        orderBy: { slug: 'asc' },
        select: { slug: true, title: true, episodes: { select: {
          id: true, seasonNumber: true, episodeNumber: true, draftId: true, publishedId: true,
          animeStatus: true, animeVerifiedUntil: true, animeExpiresAt: true, animeEvidence: true,
        } } },
      }), null, 2));
    } else if (action === 'rights' && isUuid(episodeId) && file) {
      console.log(await recordRights(db, episodeId, file));
    } else if (action === 'revalidate' || (['verify', 'replace'].includes(action) && isUuid(episodeId) && file)) {
      const key = process.env.YOUTUBE_API_KEY;
      if (!key) throw new Error('Set YOUTUBE_API_KEY in the process environment');
      if (action !== 'revalidate') {
        console.log(await applyVerification(db, episodeId, JSON.parse(await readFile(file, 'utf8')), key,
          { replacement: action === 'replace' }));
        return;
      }
      const rows = await db.episode.findMany({
        where: { animeEvidence: { path: ['evidence', 'youtubeId'], not: Prisma.AnyNull } },
        select: { id: true, animeEvidence: true },
      });
      for (const row of rows) {
        try {
          const { evidence } = row.animeEvidence as unknown as { evidence: EpisodeEvidence };
          console.log(await applyVerification(db, row.id, evidence, key, { priorEvidence: row.animeEvidence ?? undefined }));
        } catch {
          console.error(`Revalidation failed for episode ${row.id}`);
          process.exitCode = 1;
        }
      }
    } else {
      throw new Error('Use import, report, scan <@handle> [episode title], scan-native <@handle|channel-id>, discover <@handle>, verify, replace, rights, expire, or revalidate');
    }
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Anime catalog command failed');
  process.exitCode = 1;
});
