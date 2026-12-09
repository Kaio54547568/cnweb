import { AnimeStatus } from '@prisma/client';

export interface EpisodeEvidence {
  youtubeId: string;
  channelId: string;
  publisherSource: string;
  episodeSource: string;
  reviewer: string;
  contentType: 'full_episode' | 'compilation' | 'segment';
  originalAudio: 'ja';
  seasonNumber: number;
  episodeNumber: number | null;
  startSeconds?: number;
  endSeconds?: number;
  durationSeconds: number;
  vietnamPlaybackCheckedAt?: string;
  expiresAt?: string;
}

interface Video {
  id: string;
  snippet?: { channelId?: string; publishedAt?: string; defaultAudioLanguage?: string; liveBroadcastContent?: string };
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
      !['full_episode', 'compilation', 'segment'].includes(evidence.contentType) || evidence.originalAudio !== 'ja' ||
      !positive(evidence.seasonNumber) ||
      (evidence.contentType === 'compilation' ? evidence.episodeNumber !== null :
        evidence.episodeNumber === null || !positive(evidence.episodeNumber)) ||
      !positive(evidence.durationSeconds) || evidence.durationSeconds > 86400 ||
      (evidence.contentType === 'segment'
        ? (!Number.isInteger(evidence.startSeconds) || (evidence.startSeconds ?? -1) < 0 ||
          !positive(evidence.endSeconds ?? 0) || evidence.endSeconds! <= evidence.startSeconds! ||
          evidence.endSeconds! > evidence.durationSeconds)
        : (evidence.startSeconds !== undefined || evidence.endSeconds !== undefined)) ||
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
  if (regionBlocked) return { status: AnimeStatus.UNAVAILABLE, reason: 'region_blocked' };
  if (video.id !== evidence.youtubeId || video.snippet?.channelId !== evidence.channelId ||
      video.snippet.liveBroadcastContent !== 'none' || (audio && !/^ja(?:-|$)/i.test(audio)) ||
      !duration || Math.abs(duration - evidence.durationSeconds) > 2) {
    return { status: AnimeStatus.REJECTED, reason: 'metadata_mismatch' };
  }
  if (!regionKnown && !(manualRegion <= now && manualRegionUntil > now)) {
    return { status: AnimeStatus.PENDING_VERIFICATION, reason: 'region_unverified' };
  }
  if (typeof video.status.embeddable !== 'boolean') {
    return { status: AnimeStatus.PENDING_VERIFICATION, reason: 'embed_unverified' };
  }
  const external = !video.status.embeddable;
  return {
    status: external ? AnimeStatus.EXTERNAL_ONLY : AnimeStatus.VERIFIED,
    reason: external ? 'embed_disabled' : 'verified',
    duration: evidence.contentType === 'segment' ? evidence.endSeconds! - evidence.startSeconds! : duration,
    publishedAt: video.snippet.publishedAt ?? null,
    validUntil: new Date(Math.min(now + 7 * 86400000, expires, regionKnown ? Infinity : manualRegionUntil)),
  };
}

async function youtubeList(path: 'channels' | 'playlists' | 'playlistItems' | 'videos', params: Record<string, string>,
  key: string): Promise<{ items: unknown[]; nextPageToken?: string }> {
  const url = new URL(path, 'https://www.googleapis.com/youtube/v3/');
  url.search = new URLSearchParams(params).toString();
  const response = await fetch(url, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`YouTube Data API returned HTTP ${response.status}`);
  const { items, nextPageToken } = await response.json() as { items?: unknown[]; nextPageToken?: string };
  if (!Array.isArray(items)) throw new Error('Unexpected YouTube API response');
  return { items, nextPageToken };
}

export async function fetchVideo(youtubeId: string, key: string): Promise<Video | undefined> {
  const { items } = await youtubeList('videos', { part: 'snippet,status,contentDetails', id: youtubeId }, key);
  return (items as Video[]).find((item) => item.id === youtubeId);
}

export async function discoverUploads(handle: string, key: string, pageToken?: string) {
  if (/^[\w-]{10,80}$/.test(handle)) return discoverPlaylist(handle, key, pageToken);
  if (!/^@[\p{L}\p{N}_.-]{3,30}$/u.test(handle)) throw new Error('Supply a YouTube @handle or playlist ID');
  const channels = await youtubeList('channels', { part: 'snippet,contentDetails', forHandle: handle }, key);
  const [channel] = channels.items as {
    id: string; snippet?: { title?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }[];
  const uploads = channel?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error('Channel or uploads playlist not found');
  const playlists = await youtubeList('playlists', { part: 'snippet', channelId: channel.id, maxResults: '50',
    ...(pageToken && { pageToken }) }, key);
  return { channelId: channel.id, title: channel.snippet?.title, uploads, nextPageToken: playlists.nextPageToken,
    playlists: (playlists.items as { id: string; snippet?: { title?: string } }[])
      .map(({ id, snippet }) => ({ id, title: snippet?.title })) };
}

async function discoverPlaylist(playlistId: string, key: string, pageToken?: string) {
  const page = await youtubeList('playlistItems', { part: 'snippet', playlistId, maxResults: '50',
    ...(pageToken && { pageToken }) }, key);
  const items = page.items as {
    snippet?: { title?: string; resourceId?: { videoId?: string } };
  }[];
  return { playlistId, nextPageToken: page.nextPageToken, status: 'DISCOVERED', candidates: items.flatMap(({ snippet }) => {
    const id = snippet?.resourceId?.videoId;
    return id && /^[\w-]{11}$/.test(id) ? [{ sourceUrl: `https://www.youtube.com/watch?v=${id}`, title: snippet?.title }] : [];
  }) };
}
