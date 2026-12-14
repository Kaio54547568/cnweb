// Only the Windows preview opts in. Signed-in users must see the same IDs
// as the local progress, bookmark and editorial services.
const catalogPath = /^\/(?:series(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?|episodes(?:\/(?:filters|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}))?)$/;
const filters = ['q', 'page', 'series', 'level', 'genre', 'channelId', 'narrative', 'maxMinutes',
  'visibility', 'includeStatus', 'learning', 'contentKind'];

export function publicCatalogUrl(method: string, path: string, query: string) {
  if (process.env.NODE_ENV !== 'development' || process.env.VERCEL ||
      process.env.CNWEB_PUBLIC_CATALOG !== '1' || process.env.AUTH_URL !== 'http://localhost:3000' ||
      method !== 'GET' || !catalogPath.test(path)) return null;
  const url = new URL('https://kotoba-lilac.vercel.app/api/v1' + path);
  if (path === '/episodes') {
    const params = new URLSearchParams(query);
    for (const key of filters) {
      const value = params.get(key);
      if (value !== null) url.searchParams.set(key, value);
    }
  }
  return url;
}

export async function fetchPublicCatalog(url: URL) {
  // Start a fresh anonymous GET. Never pass cookies, auth assertions or client headers.
  const get = () => fetch(url, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000) });
  const response = await get();
  if (![502, 503, 504].includes(response.status)) return response;
  await response.body?.cancel();
  return get();
}
