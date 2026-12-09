import { AnimeStatus, EpisodeVisibility, Prisma } from '@prisma/client';

export function animeVerifiedAt(now = new Date()): Prisma.EpisodeWhereInput {
  return {
    animeStatus: { in: [AnimeStatus.VERIFIED, AnimeStatus.PENDING_EDITORIAL, AnimeStatus.PUBLISHED] },
    animeVerifiedUntil: { gt: now },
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
    publishedId: { not: null },
    AND: [{ OR: [legacyEpisode(), { ...animeVerifiedAt(), animeStatus: AnimeStatus.PUBLISHED }] }],
    ...(member ? {} : { visibility: EpisodeVisibility.SAMPLE }),
  };
}
