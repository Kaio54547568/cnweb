import type { Prisma } from '@prisma/client';
import { approvedRevision } from './access';

export const youtubeThumbnail = (youtubeId: string) => /^[\w-]{11}$/.test(youtubeId)
  ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : null;

export function officialChannelUrl(value: Prisma.JsonValue | undefined) {
  const review = value as { evidence?: { channelId?: unknown }; candidate?: { channelId?: unknown } } | null;
  const channelId = review?.evidence?.channelId ?? review?.candidate?.channelId;
  return typeof channelId === 'string' && /^UC[\w-]{22}$/.test(channelId)
    ? `https://www.youtube.com/channel/${channelId}`
    : null;
}

function licensedSource(value: Prisma.JsonValue | undefined) {
  const external = (value as { licensedMedia?: { url?: unknown; attribution?: unknown; licenseUrl?: unknown } } | null)?.licensedMedia;
  if (typeof external?.url !== 'string' || typeof external.attribution !== 'string' ||
      (external.licenseUrl !== 'https://creativecommons.org/licenses/by-sa/4.0/' &&
       external.licenseUrl !== 'https://creativecommons.org/licenses/by/4.0/')) return null;
  const url = URL.parse(external.url);
  return url?.origin === 'https://upload.wikimedia.org' && url.pathname.startsWith('/wikipedia/commons/')
    ? { url: url.href, attribution: external.attribution, licenseUrl: external.licenseUrl } : null;
}

export const nativeKinds = ['PODCAST', 'VLOG', 'DOCUMENTARY', 'EDUCATION'] as const;

export const episodeCardSelect = {
  id: true, title: true, youtubeId: true, visibility: true, episodeNumber: true, durationMs: true,
  level: true, genre: true, seasonNumber: true, animeEvidence: true, animeStatus: true,
  animeVerifiedUntil: true, animeExpiresAt: true, startSeconds: true, endSeconds: true, draftId: true,
  published: { where: approvedRevision, select: { id: true, independentRead: true } },
  series: { select: { slug: true, title: true, level: true, genre: true, animeNarrative: true, channel: { select: { name: true } } } },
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
  animeVerifiedUntil, animeExpiresAt, draftId, published, ...episode }: EpisodeRow, now = new Date()) {
  const publishedId = published?.id;
  const status = videoStatus({ animeStatus, animeVerifiedUntil, animeExpiresAt }, now);
  const kind = (series?.genre ?? genre)?.toUpperCase();
  const contentKind = nativeKinds.find((item) => item === kind) ?? (series?.animeNarrative ? 'ANIME' : null);
  const externalMedia = status === 'VIDEO_PLAYABLE' || published?.independentRead ? licensedSource(animeEvidence) : null;
  const learningPriority = status === 'VIDEO_PLAYABLE' && publishedId ? 'HIGH' :
    status === 'VIDEO_PLAYABLE' || status === 'VIDEO_EXTERNAL_ONLY' && publishedId || externalMedia ? 'MEDIUM' : 'LOW';
  return {
    ...episode,
    youtubeId: status === 'VIDEO_PLAYABLE' && /^[\w-]{11}$/.test(youtubeId) ? youtubeId : null,
    thumbnailUrl: youtubeThumbnail(youtubeId),
    sourceUrl: officialChannelUrl(animeEvidence),
    youtubeUrl: /^[\w-]{11}$/.test(youtubeId) && animeStatus && (status === 'VIDEO_PLAYABLE' || status === 'VIDEO_EXTERNAL_ONLY')
      ? `https://www.youtube.com/watch?v=${youtubeId}&t=${episode.startSeconds}s` : null,
    videoStatus: status,
    releaseStatus: animeExpiresAt && animeExpiresAt <= now ? 'EXPIRED' : animeStatus,
    subtitleStatus: publishedId ? 'SUBTITLE_READY' : draftId ? 'SUBTITLE_PENDING' : 'SUBTITLE_NOT_AVAILABLE',
    canReadTranscript: published?.independentRead ?? false,
    externalMedia, contentKind, learningPriority,
    seriesTitle: series?.title ?? null,
    seriesSlug: series?.slug ?? null,
    channelName: series?.channel?.name ?? channel?.name ?? null,
    // Standalone episodes carry their own labels; episodes in a series inherit the series.
    level: series?.level ?? level,
    genre: series?.genre ?? genre,
  };
}
