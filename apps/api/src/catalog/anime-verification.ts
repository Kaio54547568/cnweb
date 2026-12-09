import { AnimeStatus } from '@prisma/client';

export interface EpisodeEvidence {
  youtubeId: string;
  channelId: string;
  publisherSource: string;
  episodeSource: string;
  reviewer: string;
  contentType: 'full_episode';
  originalAudio: 'ja';
  seasonNumber: number;
  episodeNumber: number;
  durationSeconds: number;
  vietnamPlaybackCheckedAt?: string;
  expiresAt?: string;
}

interface Video {
  id: string;
  snippet?: { channelId?: string; defaultAudioLanguage?: string; liveBroadcastContent?: string };
  status?: { privacyStatus?: string; embeddable?: boolean };
  contentDetails?: { duration?: string; regionRestriction?: { allowed?: string[]; blocked?: string[] } };
}

export function httpsSource(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const url = URL.parse(value);
  return url?.protocol === 'https:' && !url.username && !url.password;
}

function positive(value: number) {
  return Number.isInteger(value) && value > 0 && value <= 2147483647;
}

export function validateEvidence(evidence: EpisodeEvidence) {
  if (!evidence || typeof evidence.youtubeId !== 'string' || !/^[\w-]{11}$/.test(evidence.youtubeId) ||
      typeof evidence.channelId !== 'string' || !/^UC[\w-]{22}$/.test(evidence.channelId) ||
      !httpsSource(evidence.publisherSource) || !httpsSource(evidence.episodeSource) ||
      typeof evidence.reviewer !== 'string' || !evidence.reviewer.trim() ||
      evidence.contentType !== 'full_episode' || evidence.originalAudio !== 'ja' ||
      !positive(evidence.seasonNumber) || !positive(evidence.episodeNumber) ||
      !positive(evidence.durationSeconds) || evidence.durationSeconds > 86400 ||
      (evidence.expiresAt !== undefined && !Number.isFinite(Date.parse(evidence.expiresAt)))) {
    throw new Error('Expected a full Japanese episode with publisher, episode, runtime and reviewer evidence');
  }
}

function durationSeconds(duration?: string) {
  const parts = duration?.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2] ?? 0) * 60 + Number(parts[3] ?? 0) : 0;
}

export function assessVideo(evidence: EpisodeEvidence, video: Video | undefined, checkedAt: Date) {
  const now = checkedAt.getTime();
  const expires = evidence.expiresAt ? Date.parse(evidence.expiresAt) : Infinity;
  const manualRegion = Date.parse(evidence.vietnamPlaybackCheckedAt ?? '');
  const manualRegionUntil = manualRegion + 7 * 86400000;
  const region = video?.contentDetails?.regionRestriction;
  const regionBlocked = region?.blocked?.includes('VN') || (region?.allowed && !region.allowed.includes('VN'));
  const regionKnown = Array.isArray(region?.allowed) || Array.isArray(region?.blocked);
  const duration = durationSeconds(video?.contentDetails?.duration);
  const audio = video?.snippet?.defaultAudioLanguage;
  if (expires <= now) return { status: AnimeStatus.EXPIRED, reason: 'expired' };
  if (!video || video.status?.privacyStatus !== 'public') {
    return { status: AnimeStatus.UNAVAILABLE, reason: 'not_public' };
  }
  if (video.status.embeddable !== true) return { status: AnimeStatus.UNAVAILABLE, reason: 'embed_disabled' };
  if (regionBlocked) return { status: AnimeStatus.UNAVAILABLE, reason: 'region_blocked' };
  if (video.id !== evidence.youtubeId || video.snippet?.channelId !== evidence.channelId ||
      video.snippet.liveBroadcastContent !== 'none' || (audio && !/^ja(?:-|$)/i.test(audio)) ||
      !duration || Math.abs(duration - evidence.durationSeconds) > 2) {
    return { status: AnimeStatus.REJECTED, reason: 'metadata_mismatch' };
  }
  if (!regionKnown && !(manualRegion <= now && manualRegionUntil > now)) {
    return { status: AnimeStatus.PENDING_VERIFICATION, reason: 'region_unverified' };
  }
  return {
    status: AnimeStatus.VERIFIED, reason: 'verified', duration,
    validUntil: new Date(Math.min(now + 7 * 86400000, expires, regionKnown ? Infinity : manualRegionUntil)),
  };
}

async function youtubeList(path: 'channels' | 'playlistItems' | 'videos', params: Record<string, string>,
  key: string): Promise<unknown[]> {
  const url = new URL(path, 'https://www.googleapis.com/youtube/v3/');
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`YouTube Data API returned HTTP ${response.status}`);
  const { items } = await response.json() as { items?: unknown[] };
  if (!Array.isArray(items)) throw new Error('Unexpected YouTube API response');
  return items;
}

export async function fetchVideo(youtubeId: string, key: string): Promise<Video | undefined> {
  const items = await youtubeList('videos', { part: 'snippet,status,contentDetails', id: youtubeId }, key) as Video[];
  return items.find((item) => item.id === youtubeId);
}

export async function discoverUploads(handle: string, key: string) {
  if (!/^@[\p{L}\p{N}_.-]{3,30}$/u.test(handle)) throw new Error('Supply a YouTube @handle');
  const [channel] = await youtubeList('channels', { part: 'snippet,contentDetails', forHandle: handle }, key) as {
    id: string; snippet?: { title?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }[];
  const uploads = channel?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error('Channel or uploads playlist not found');
  const items = await youtubeList('playlistItems', { part: 'snippet', playlistId: uploads, maxResults: '25' }, key) as {
    snippet?: { title?: string; resourceId?: { videoId?: string } };
  }[];
  return { channelId: channel.id, title: channel.snippet?.title, status: 'DISCOVERED', candidates: items.flatMap(({ snippet }) => {
    const id = snippet?.resourceId?.videoId;
    return id && /^[\w-]{11}$/.test(id) ? [{ sourceUrl: `https://www.youtube.com/watch?v=${id}`, title: snippet?.title }] : [];
  }) };
}
