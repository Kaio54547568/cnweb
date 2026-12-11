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
  snippet?: { channelId?: string; title?: string; description?: string; publishedAt?: string;
    defaultAudioLanguage?: string; defaultLanguage?: string; liveBroadcastContent?: string };
  status?: { privacyStatus?: string; embeddable?: boolean };
  contentDetails?: { duration?: string; caption?: string; regionRestriction?: { allowed?: string[]; blocked?: string[] } };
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
  if (/^[\w-]{10,80}$/.test(handle) && !/^UC[\w-]{22}$/.test(handle)) return discoverPlaylist(handle, key, pageToken);
  const { channel, uploads } = await officialChannel(handle, key);
  const playlists = await channelPlaylists(channel.id, key, pageToken);
  return { channelId: channel.id, title: channel.snippet?.title, uploads, nextPageToken: playlists.nextPageToken,
    playlists: (playlists.items as { id: string; snippet?: { title?: string } }[])
      .map(({ id, snippet }) => ({ id, title: snippet?.title })) };
}

async function officialChannel(handle: string, key: string) {
  const id = /^UC[\w-]{22}$/.test(handle);
  if (!id && !/^@[\p{L}\p{N}_.-]{3,30}$/u.test(handle)) throw new Error('Supply a YouTube channel ID or @handle');
  const channels = await youtubeList('channels', { part: 'snippet,contentDetails', [id ? 'id' : 'forHandle']: handle }, key);
  const [channel] = channels.items as {
    id: string; snippet?: { title?: string }; contentDetails?: { relatedPlaylists?: { uploads?: string } };
  }[];
  const uploads = channel?.contentDetails?.relatedPlaylists?.uploads;
  if (!uploads) throw new Error('Channel or uploads playlist not found');
  return { channel, uploads };
}

function channelPlaylists(channelId: string, key: string, pageToken?: string) {
  return youtubeList('playlists', { part: 'snippet,status', channelId, maxResults: '50',
    ...(pageToken && { pageToken }) }, key);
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

export function episodeCandidate(video: Video, channelId: string, needle = '', native = false) {
  const snippet = video.snippet;
  if (!snippet?.title || snippet.channelId !== channelId || snippet.liveBroadcastContent !== 'none' ||
      video.status?.privacyStatus !== 'public' || !/^[\w-]{11}$/.test(video.id)) return null;
  const title = snippet.title.normalize('NFKC');
  if (/(?:予告|特報|PV\b|ノンクレジット|主題歌|#shorts|trailer|teaser|recap|behind.the.scenes|インタビュー)/i.test(title) ||
      !title.toLowerCase().includes(needle.normalize('NFKC').toLowerCase())) return null;
  const length = durationSeconds(video.contentDetails?.duration);
  if (!length || (native ? length < 60 || (snippet.defaultAudioLanguage && !/^ja(?:-|$)/i.test(snippet.defaultAudioLanguage))
    : !/(?:第\s*\d+\s*話|\d+\s*[〜～~–-]\s*\d+\s*話|\b(?:episode|ep\.?)\s*\d+|全\s*\d+\s*話|本編|一挙配信)/i.test(title))) return null;
  const region = video.contentDetails?.regionRestriction;
  const regionBlocked = region?.blocked?.includes('VN') || (region?.allowed && !region.allowed.includes('VN'));
  return { title: snippet.title, sourceUrl: `https://www.youtube.com/watch?v=${video.id}`, publishedAt: snippet.publishedAt,
    audioLanguage: snippet.defaultAudioLanguage ?? null, metadataLanguage: snippet.defaultLanguage ?? null,
    captionsAdvertised: video.contentDetails?.caption === 'true' ? true : video.contentDetails?.caption === 'false' ? false : null,
    durationSeconds: length, embedAllowed: video.status.embeddable ?? null, vietnamBlocked: Boolean(regionBlocked),
    releaseNotes: (snippet.description ?? '').split(/\r?\n/).filter((line) => /配信期間|公開期間|available until/i.test(line)).slice(0, 5),
    status: 'DISCOVERED' };
}

export async function scanChannel(handle: string, key: string, needle = '', native = false) {
  const { channel, uploads } = await officialChannel(handle, key);
  const playlists = [uploads];
  let pages = 0;
  let pageToken: string | undefined;
  const maxPages = 30;
  do {
    const page = await channelPlaylists(channel.id, key, pageToken);
    pages++;
    for (const row of page.items as { id: string; status?: { privacyStatus?: string } }[]) {
      if (row.status?.privacyStatus === 'public' && !playlists.includes(row.id)) playlists.push(row.id);
    }
    pageToken = page.nextPageToken;
  } while (pageToken && pages < maxPages);
  let truncated = Boolean(pageToken);

  const videos = new Set<string>();
  const candidates: NonNullable<ReturnType<typeof episodeCandidate>>[] = [];
  const checkedPlaylists: string[] = [];
  for (const playlistId of playlists) {
    if (pages >= maxPages) { truncated = true; break; }
    checkedPlaylists.push(playlistId);
    pageToken = undefined;
    do {
      const page = await discoverPlaylist(playlistId, key, pageToken);
      pages++;
      const newIds = page.candidates.map(({ sourceUrl }) => new URL(sourceUrl).searchParams.get('v')!)
        .filter((id) => !videos.has(id));
      for (const id of newIds) videos.add(id);
      if (newIds.length) {
        const { items } = await youtubeList('videos', { part: 'snippet,status,contentDetails', id: newIds.join(',') }, key);
        for (const video of items as Video[]) {
          const result = episodeCandidate(video, channel.id, needle, native);
          if (result) candidates.push(result);
        }
      }
      pageToken = page.nextPageToken;
    } while (pageToken && pages < maxPages);
    if (pageToken) truncated = true;
  }
  return { channelId: channel.id, channel: channel.snippet?.title, checkedPlaylists, videosChecked: videos.size,
    truncated, candidates: candidates.sort((a, b) => Number(a.vietnamBlocked) - Number(b.vietnamBlocked) ||
      Number(Boolean(b.embedAllowed)) - Number(Boolean(a.embedAllowed)) ||
      Number(Boolean(b.captionsAdvertised)) - Number(Boolean(a.captionsAdvertised)) ||
      (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')) };
}
