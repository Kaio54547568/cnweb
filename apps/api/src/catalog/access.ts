import { AnimeStatus, EpisodeVisibility, Prisma } from '@prisma/client';

export function animeVerifiedAt(now = new Date()): Prisma.EpisodeWhereInput {
  return {
    animeStatus: { in: [AnimeStatus.VERIFIED, AnimeStatus.PENDING_EDITORIAL, AnimeStatus.PUBLISHED] },
    animeVerifiedUntil: { not: null, gt: now },
    OR: [{ animeExpiresAt: null }, { animeExpiresAt: { gt: now } }],
  };
}

export function legacyEpisode(): Prisma.EpisodeWhereInput {
  return {
    animeStatus: null,
    OR: [{ seriesId: null }, { series: { is: { animeNarrative: null } } }],
  };
}

export function readableEpisodes(member: boolean): Prisma.EpisodeWhereInput {
  return {
    AND: [{ OR: [{ ...legacyEpisode(), publishedId: { not: null } }, animeVerifiedAt()] }],
    ...(member ? {} : { visibility: EpisodeVisibility.SAMPLE }),
  };
}

export function listedEpisodes(): Prisma.EpisodeWhereInput {
  const now = new Date();
  return { AND: [{ OR: [
    readableEpisodes(true),
    { published: { is: { independentRead: true } } },
    { animeStatus: AnimeStatus.EXTERNAL_ONLY, animeVerifiedUntil: { gt: now },
      OR: [{ animeExpiresAt: null }, { animeExpiresAt: { gt: now } }] },
    { animeStatus: { notIn: [AnimeStatus.DISCOVERED, AnimeStatus.REJECTED], not: null },
      animeEvidence: { not: Prisma.DbNull } },
  ] }] };
}

export function transcriptEpisodes(member: boolean): Prisma.EpisodeWhereInput {
  return {
    published: { is: { independentRead: true } },
    ...(member ? {} : { visibility: EpisodeVisibility.SAMPLE }),
  };
}
