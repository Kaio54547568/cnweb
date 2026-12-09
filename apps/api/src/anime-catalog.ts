import { AnimeNarrative, AnimeStatus, JlptLevel, Prisma, PrismaClient } from '@prisma/client';
import { readFile } from 'node:fs/promises';
import { assessVideo, discoverUploads, EpisodeEvidence, fetchVideo, httpsSource, validateEvidence } from './catalog/anime-verification';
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
  priorEvidence?: Prisma.JsonValue) {
  validateEvidence(evidence);
  const expired = evidence.expiresAt && Date.parse(evidence.expiresAt) <= Date.now();
  const video = expired ? undefined : await fetchVideo(evidence.youtubeId, key);
  const checkedAt = new Date();
  const result = assessVideo(evidence, video, checkedAt);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
    const row = await tx.episode.findUniqueOrThrow({
      where: { id: episodeId },
      select: { youtubeId: true, animeStatus: true, animeEvidence: true, publishedId: true,
        series: { select: { animeNarrative: true } } },
    });
    if (row.youtubeId !== evidence.youtubeId || !row.series?.animeNarrative) {
      throw new Error('The CMS episode must match the anime series and YouTube ID under review');
    }
    if (priorEvidence !== undefined && JSON.stringify(priorEvidence) !== JSON.stringify(row.animeEvidence)) {
      throw new Error('Evidence changed during revalidation. Repeat the check.');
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
        animeEvidence: JSON.parse(JSON.stringify({ evidence, checkedAt: checkedAt.toISOString(), reason: result.reason })),
        ...(result.duration && {
          durationMs: result.duration * 1000,
          seasonNumber: evidence.seasonNumber,
          episodeNumber: evidence.episodeNumber,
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
    where: { id: episodeId, draftId: rights.draftId, series: { is: { animeNarrative: { not: null } } } },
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
  if (action === 'discover' && episodeId) {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) throw new Error('Set YOUTUBE_API_KEY in the process environment');
    console.log(JSON.stringify(await discoverUploads(episodeId, key), null, 2));
    return;
  }
  const db = new PrismaClient();
  try {
    if (action === 'import') {
      console.log(await importCandidates(db, JSON.parse(await readFile('prisma/anime-catalog.json', 'utf8'))));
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
    } else if (action === 'revalidate' || (action === 'verify' && isUuid(episodeId) && file)) {
      const key = process.env.YOUTUBE_API_KEY;
      if (!key) throw new Error('Set YOUTUBE_API_KEY in the process environment');
      if (action === 'verify') {
        console.log(await applyVerification(db, episodeId, JSON.parse(await readFile(file, 'utf8')), key));
        return;
      }
      const rows = await db.episode.findMany({
        where: { animeEvidence: { not: Prisma.DbNull } },
        select: { id: true, animeEvidence: true },
      });
      for (const row of rows) {
        try {
          const { evidence } = row.animeEvidence as unknown as { evidence: EpisodeEvidence };
          console.log(await applyVerification(db, row.id, evidence, key, row.animeEvidence ?? undefined));
        } catch {
          console.error(`Revalidation failed for episode ${row.id}`);
          process.exitCode = 1;
        }
      }
    } else {
      throw new Error('Use import, report, discover <@handle>, verify <episodeId> <evidence.json>, rights <episodeId> <rights.json>, or revalidate');
    }
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Anime catalog command failed');
  process.exitCode = 1;
});
