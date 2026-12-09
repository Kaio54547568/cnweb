interface Caption {
  id: string;
  snippet: { videoId?: string; language?: string; trackKind?: string; status?: string; isDraft?: boolean; name?: string };
}

export class CaptionRequestError extends Error {
  constructor(readonly status: number) { super(`YouTube captions HTTP ${status}`); }
}

async function captionRequest(url: URL, credential: { token?: string; key?: string }) {
  if (!credential.token && !credential.key) throw new Error('YouTube API credentials unavailable');
  const headers: Record<string, string> = credential.token ? { Authorization: `Bearer ${credential.token}` } : { 'x-goog-api-key': credential.key! };
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(20_000), redirect: 'error' });
  if (!response.ok) throw new CaptionRequestError(response.status);
  return response;
}

export async function japaneseCaptions(videoId: string, credential: { token?: string; key?: string }) {
  if (!/^[\w-]{11}$/.test(videoId)) throw new Error('Invalid YouTube video ID');
  const url = new URL('https://youtube.googleapis.com/youtube/v3/captions');
  url.search = new URLSearchParams({ part: 'snippet', videoId }).toString();
  const { items } = await (await captionRequest(url, credential)).json() as { items?: Caption[] };
  if (!Array.isArray(items)) throw new Error('Invalid captions response');
  return items.filter(({ snippet }) => snippet.videoId === videoId && !snippet.isDraft &&
    snippet.status === 'serving' && /^ja(?:-|$)/i.test(snippet.language ?? ''))
    .map(({ id, snippet }) => ({
      id, language: snippet.language!, name: snippet.name ?? '',
      kind: snippet.trackKind === 'ASR' ? 'ASR' : snippet.trackKind === 'standard' ? 'STANDARD' : 'OTHER',
    })).sort((a, b) => Number(b.kind === 'STANDARD') - Number(a.kind === 'STANDARD'));
}

export async function videoCaptionFlag(videoId: string, credential: { token?: string; key?: string }) {
  const url = new URL('https://youtube.googleapis.com/youtube/v3/videos');
  url.search = new URLSearchParams({ part: 'contentDetails', id: videoId }).toString();
  const { items } = await (await captionRequest(url, credential)).json() as {
    items?: { id: string; contentDetails?: { caption?: string } }[];
  };
  const flag = items?.find(({ id }) => id === videoId)?.contentDetails?.caption;
  return flag === 'true' ? true : flag === 'false' ? false : null;
}

export async function downloadJapaneseCaption(videoId: string, token: string, trackId?: string) {
  if (!token) throw new CaptionRequestError(401);
  const tracks = await japaneseCaptions(videoId, { token });
  const track = trackId ? tracks.find(({ id }) => id === trackId) : tracks.find(({ kind }) => kind !== 'OTHER');
  if (!track || track.kind === 'OTHER') throw new Error('No eligible authorized Japanese caption track');
  const url = new URL(`https://youtube.googleapis.com/youtube/v3/captions/${encodeURIComponent(track.id)}`);
  url.searchParams.set('tfmt', 'vtt');
  const content = await (await captionRequest(url, { token })).text();
  return { content, track };
}
