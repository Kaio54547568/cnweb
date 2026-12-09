import type { Prisma } from '@prisma/client';

export const youtubeThumbnail = (youtubeId: string) => /^[\w-]{11}$/.test(youtubeId)
  ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : null;

export function officialChannelUrl(value: Prisma.JsonValue | undefined) {
  const review = value as { evidence?: { channelId?: unknown }; candidate?: { channelId?: unknown } } | null;
  const channelId = review?.evidence?.channelId ?? review?.candidate?.channelId;
  return typeof channelId === 'string' && /^UC[\w-]{22}$/.test(channelId)
    ? `https://www.youtube.com/channel/${channelId}`
    : null;
}

export const episodeCardSelect = {
  id: true, title: true, youtubeId: true, visibility: true, episodeNumber: true, durationMs: true,
  level: true, genre: true, seasonNumber: true, animeEvidence: true, animeStatus: true,
  animeVerifiedUntil: true, animeExpiresAt: true, startSeconds: true, endSeconds: true, publishedId: true, draftId: true,
  published: { select: { independentRead: true } },
  series: { select: { slug: true, title: true, level: true, genre: true, channel: { select: { name: true } } } },
  channel: { select: { name: true } },
} satisfies Prisma.EpisodeSelect;

type EpisodeRow = Prisma.EpisodeGetPayload<{ select: typeof episodeCardSelect }>;

export function videoStatus({ animeStatus, animeVerifiedUntil, animeExpiresAt }: Pick<EpisodeRow,
  'animeStatus' | 'animeVerifiedUntil' | 'animeExpiresAt'>, now = new Date()) {
  if (!animeStatus) return 'VIDEO_PLAYABLE';
  if (animeExpiresAt && animeExpiresAt <= now) return 'VIDEO_UNAVAILABLE';
  if (animeVerifiedUntil && animeVerifiedUntil > now) {
    if (animeStatus === 'EXTERNAL_ONLY') return 'VIDEO_EXTERNAL_ONLY';
    if (['VERIFIED', 'PENDING_EDITORIAL', 'PUBLISHED'].includes(animeStatus)) return 'VIDEO_PLAYABLE';
  }
  return ['PENDING_VERIFICATION', 'VERIFIED', 'PENDING_EDITORIAL', 'PUBLISHED', 'EXTERNAL_ONLY'].includes(animeStatus)
    ? 'VIDEO_PENDING_VERIFICATION' : 'VIDEO_UNAVAILABLE';
}

/** Flat episode metadata shared by the catalog, series and learning views. */
export function episodeMeta({ youtubeId, series, channel, level, genre, animeEvidence, animeStatus,
  animeVerifiedUntil, animeExpiresAt, publishedId, draftId, published, ...episode }: EpisodeRow) {
  const status = videoStatus({ animeStatus, animeVerifiedUntil, animeExpiresAt });
  return {
    ...episode,
    thumbnailUrl: youtubeThumbnail(youtubeId),
    sourceUrl: officialChannelUrl(animeEvidence),
    youtubeUrl: animeStatus && (status === 'VIDEO_PLAYABLE' || status === 'VIDEO_EXTERNAL_ONLY')
      ? `https://www.youtube.com/watch?v=${youtubeId}&t=${episode.startSeconds}s` : null,
    videoStatus: status,
    releaseStatus: animeExpiresAt && animeExpiresAt <= new Date() ? 'EXPIRED' : animeStatus,
    subtitleStatus: publishedId ? 'SUBTITLE_READY' : draftId ? 'SUBTITLE_PENDING' : 'SUBTITLE_NOT_AVAILABLE',
    canReadTranscript: published?.independentRead ?? false,
    seriesTitle: series?.title ?? null,
    seriesSlug: series?.slug ?? null,
    channelName: series?.channel?.name ?? channel?.name ?? null,
    // Standalone episodes carry their own labels; episodes in a series inherit the series.
    level: series?.level ?? level,
    genre: series?.genre ?? genre,
  };
}
