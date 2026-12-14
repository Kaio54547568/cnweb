import { AnimeStatus, EpisodeVisibility, Prisma } from '@prisma/client';

export const demoMode = () => process.env.CNWEB_SUBTITLED_DEMO === '1';
// A playable video may have no usable subtitles. Filter the revision itself before reading any cues.
export const approvedRevision = { approvedAt: { not: null } } satisfies Prisma.SubtitleRevisionWhereInput;
export const approvedPublication = { published: { is: approvedRevision } } satisfies Prisma.EpisodeWhereInput;
export const demoEpisodes = (now = new Date()): Prisma.EpisodeWhereInput => ({
  AND: [animeVerifiedAt(now), { published: { is: { ...approvedRevision, lines: { some: { text: { not: '' } } } } } }],
});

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

export function readableEpisodes(member: boolean, now = new Date()): Prisma.EpisodeWhereInput {
  return {
    AND: [{ OR: [{ ...legacyEpisode(), ...approvedPublication }, animeVerifiedAt(now)] }],
    ...(member ? {} : { visibility: EpisodeVisibility.SAMPLE }),
  };
}

export function listedEpisodes(now = new Date()): Prisma.EpisodeWhereInput {
  return { AND: [{ OR: [
    readableEpisodes(true, now),
    transcriptEpisodes(true),
    { animeStatus: AnimeStatus.EXTERNAL_ONLY, animeVerifiedUntil: { gt: now },
      OR: [{ animeExpiresAt: null }, { animeExpiresAt: { gt: now } }] },
    { animeStatus: { notIn: [AnimeStatus.DISCOVERED, AnimeStatus.REJECTED], not: null },
      animeEvidence: { not: Prisma.DbNull } },
  ] }] };
}

export function transcriptEpisodes(member: boolean): Prisma.EpisodeWhereInput {
  return {
    published: { is: { independentRead: true, ...approvedRevision } },
    ...(member ? {} : { visibility: EpisodeVisibility.SAMPLE }),
  };
}

/** Episode detail and Puku share read access, including independently published transcripts. */
export function episodeReadAccess(member: boolean): Prisma.EpisodeWhereInput {
  return {
    ...(demoMode() && { AND: [demoEpisodes()] }),
    OR: [readableEpisodes(member), transcriptEpisodes(member)],
  };
}
