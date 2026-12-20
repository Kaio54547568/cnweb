import { auth } from '@/auth';
import { backendFetch } from '@/lib/backend';
import { clientKey } from '@/lib/login-rate';
import { fetchPublicCatalog, publicCatalogUrl } from '@/lib/local-catalog';

const uuid = '[a-f\\d]{8}-(?:[a-f\\d]{4}-){3}[a-f\\d]{12}';
const publicExtension = /^\/extension\/(?:status|videos\/[A-Za-z0-9_-]{11})$/;
const episode = new RegExp('^/episodes/' + uuid + '$', 'i');
const seriesMetadata = new RegExp('^/editorial/series/' + uuid + '$', 'i');
const transcriptImport = new RegExp('^/editorial/imports/' + uuid + '(?:/(discover|queue|retry|transcript-rights))?$', 'i');
const editorial = new RegExp('^/editorial/episodes/' + uuid + '/(draft|publish|approval|visibility|publication|grouping|speakers)$', 'i');
const seriesDetail = /^\/series\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
const checkpoint = new RegExp('^/learning/checkpoints/' + uuid + '$', 'i');
const bookmark = new RegExp('^/learning/bookmarks/(?:cue:' + uuid + ':' + uuid
  + '|word:(?:jmdict:\\d{1,12}|kanji:[a-f\\d]{4,6}))$', 'i');
const studyDeck = new RegExp('^/study/decks/' + uuid + '(/due|/cards|/bookmarks)?$', 'i');
const studyCard = new RegExp('^/study/cards/' + uuid + '(/review)?$', 'i');
const studyAttempt = new RegExp('^/study/attempts/' + uuid + '$', 'i');
const studyStarter = /^\/study\/starter-decks\/[a-z0-9-]{1,40}\/import$/;
const studyExam = /^\/study\/exams\/[a-z0-9-]{1,40}(\/attempts)?$/;
const bodyLimit = 1024 * 1024;

/** Flashcards, practice exams and the study dashboard (apps/api/src/study). All need a session. */
function allowedStudy(path: string, method: string): boolean | undefined {
  if (!path.startsWith('/study/')) return undefined;
  if (['/study/dashboard', '/study/starter-decks', '/study/due', '/study/exams'].includes(path)) return method === 'GET';
  if (path === '/study/decks') return method === 'GET' || method === 'POST';
  if (studyStarter.test(path)) return method === 'POST';
  if (studyAttempt.test(path)) return method === 'GET';
  const exam = studyExam.exec(path);
  if (exam) return method === (exam[1] ? 'POST' : 'GET');
  const deck = studyDeck.exec(path);
  if (deck) {
    if (!deck[1]) return ['GET', 'PATCH', 'DELETE'].includes(method);
    return method === (deck[1] === '/due' ? 'GET' : 'POST');
  }
  const card = studyCard.exec(path);
  if (card) return card[1] ? method === 'POST' : method === 'PATCH' || method === 'DELETE';
  return false;
}

function allowed(path: string, method: string): boolean {
  if (path.startsWith('/jlpt/')) {
    return method === 'GET' && /^\/jlpt\/(?:[\w.-]+\/)*[\w.-]+$/.test(path) && !path.includes('..');
  }
  if (publicExtension.test(path)) return method === 'GET';
  if (path === '/puku') return method === 'POST';
  const study = allowedStudy(path, method);
  if (study !== undefined) return study;
  if (seriesMetadata.test(path)) return method === 'PATCH';
  if (path === '/identity/me') return method === 'GET' || method === 'PATCH' || method === 'DELETE';
  if (path === '/learning/bookmarks') return method === 'GET' || method === 'POST';
  if (path === '/learning/bookmarks/status' || path === '/learning/bookmarks/summary') return method === 'GET';
  if (path === '/learning/checkpoints') return method === 'GET';
  if (checkpoint.test(path)) return method === 'GET' || method === 'PUT';
  if (bookmark.test(path)) return method === 'DELETE';
  if (['/editorial/episodes', '/editorial/channels', '/editorial/series'].includes(path)) {
    return method === 'GET' || method === 'POST';
  }
  if (path === '/editorial/imports') return method === 'POST';
  const importMatch = transcriptImport.exec(path);
  if (importMatch) {
    const step = importMatch[1];
    if (!step) return method === 'GET';
    return step === 'transcript-rights' ? method === 'PUT' : method === 'POST';
  }
  const action = editorial.exec(path)?.[1];
  if (action === 'draft') return method === 'GET' || method === 'PUT';
  if (action === 'publish') return method === 'POST';
  if (action === 'approval') return method === 'POST' || method === 'DELETE';
  if (action === 'visibility') return method === 'PUT';
  if (action === 'publication') return method === 'DELETE';
  if (action === 'grouping') return method === 'PUT';
  if (action === 'speakers') return method === 'GET' || method === 'POST';
  return method === 'GET' && (
    ['/episodes', '/episodes/filters', '/series', '/dictionary', '/preview', '/preview/player.js'].includes(path) ||
    episode.test(path) || seriesDetail.test(path)
  );
}

function problem(status: number, code: string, message: string) {
  return Response.json({ error: { code, message } }, {
    status, headers: { 'Cache-Control': 'private, no-store' },
  });
}

async function readBody(request: Request): Promise<Uint8Array<ArrayBuffer> | undefined> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    size += result.value.byteLength;
    if (size > bodyLimit) {
      await reader.cancel();
      return;
    }
    parts.push(result.value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    body.set(part, offset);
    offset += part.byteLength;
  }
  return body;
}

async function proxy(request: Request, context: { params: Promise<{ path: string[] }> }) {
  const { path } = await context.params;
  const pathname = '/' + path.join('/');
  const jlpt = pathname.startsWith('/jlpt/');
  const method = request.method;
  if (!allowed(pathname, method)) return problem(404, 'NOT_FOUND', 'Resource not found');
  const write = method !== 'GET';
  let body: Uint8Array<ArrayBuffer> | undefined;
  if (write) {
    if (!process.env.AUTH_URL || request.headers.get('origin') !== new URL(process.env.AUTH_URL).origin) {
      return problem(403, 'FORBIDDEN_ORIGIN', 'Request must come from the application origin');
    }
    if (method !== 'DELETE' || editorial.exec(pathname)?.[1] === 'approval') {
      if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
        return problem(415, 'JSON_REQUIRED', 'Use application/json');
      }
      body = await readBody(request);
      if (!body) return problem(413, 'PAYLOAD_TOO_LARGE', 'Payload too large');
    }
  }
  const publicRoute = publicExtension.test(pathname) || jlpt || ['/episodes', '/episodes/filters', '/series', '/preview', '/preview/player.js'].includes(pathname) ||
    seriesDetail.test(pathname);
  const preview = publicCatalogUrl(method, pathname, new URL(request.url).search);
  const accountId = publicRoute && !preview ? undefined : (await auth())?.accountId;
  // Only the signed session identifies the actor. A stale tab may veto, never select, the account.
  const expectedAccount = request.headers.get('x-expected-account');
  if (write && expectedAccount !== null && expectedAccount !== accountId) {
    return problem(409, 'ACCOUNT_CHANGED', 'The signed-in account has changed');
  }
  if (!accountId && (pathname.startsWith('/editorial/') || pathname.startsWith('/learning/') ||
      pathname.startsWith('/study/') || pathname === '/identity/me')) {
    return problem(401, 'UNAUTHENTICATED', 'Authentication required');
  }

  // A queued checkpoint can outlive the session that created it. The cookie
  // remains authoritative; older clients without the precondition still work.
  const expected = request.headers.get('x-checkpoint-account');
  if (method === 'PUT' && checkpoint.test(pathname) && expected !== null && expected !== accountId) {
    return problem(409, 'SESSION_CHANGED', 'Checkpoint belongs to another session');
  }

  // Cache public catalog endpoints (and guest-accessible SAMPLE episode details).
  const search = new URL(request.url).search;
  const cachePublicCatalog = method === 'GET' && (
    pathname === '/series' ||
    pathname === '/episodes/filters' ||
    pathname === '/episodes' ||
    seriesDetail.test(pathname) ||
    (!accountId && episode.test(pathname))
  );
  // Forward query strings only on routes that accept them.
  const episodePreviewQuery = method === 'GET' && episode.test(pathname) && new URLSearchParams(search).get('preview') === '1'
    ? '?preview=1' : '';
  const query = method === 'GET' &&
    ['/episodes', '/dictionary', '/learning/bookmarks', '/learning/bookmarks/status', '/learning/checkpoints', '/editorial/episodes'].includes(pathname)
    ? search : episodePreviewQuery;
  try {
    const guestKey = pathname === '/dictionary' && !accountId ? clientKey(request.headers) : undefined;
    const previewGuest = preview && !accountId;
    let upstream = previewGuest ? await fetchPublicCatalog(preview) : await backendFetch(pathname + query, {
      method, body, accountId, guestKey, timeoutMs: pathname === '/puku' ? 25_000 : undefined,
      redirect: jlpt ? 'manual' : undefined,
    });
    // Local previews may lack R2 credentials. Only request public JLPT assets,
    // never forwarding browser cookies, query strings or backend assertions.
    if (jlpt && upstream.status === 503 && !process.env.VERCEL &&
        process.env.AUTH_URL?.replace(/\/$/, '') === 'http://localhost:3000' &&
        /^\/jlpt\/(?:index\.json|n[1-5]\/(?:exams\/(?:index|\d{4}-\d{2})\.json|audio\/[\w.-]+\.mp3|(?:img|listen)\/[\w.-]+\.jpg))$/.test(pathname)) {
      await upstream.body?.cancel();
      upstream = await fetch('https://kotoba-lilac.vercel.app/api/v1' + pathname, {
        redirect: 'manual', cache: 'no-store', signal: AbortSignal.timeout(15_000),
      });
    }
    const headers = new Headers({ 'Cache-Control': 'private, no-store' });
    if (jlpt && upstream.status === 307) {
      const location = new URL(upstream.headers.get('location') ?? '');
      if (location.protocol !== 'https:' || !/^[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/i.test(location.hostname)) {
        return problem(502, 'BACKEND_UNAVAILABLE', 'Backend unavailable');
      }
      headers.set('Location', location.href);
      return new Response(null, { status: 307, headers });
    }
    if (jlpt && pathname.endsWith('.json') && upstream.status === 200) {
      headers.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
      headers.set('Vercel-CDN-Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    } else if (method === 'GET' && pathname === '/dictionary' && upstream.status === 200) {
      if (!accountId) {
        headers.set('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
        headers.set('Vercel-CDN-Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
      } else {
        headers.set('Cache-Control', 'private, max-age=600');
      }
    } else if (method === 'GET' && pathname === '/study/starter-decks' && upstream.status === 200) {
      headers.set('Cache-Control', 'private, max-age=3600');
    } else if (!preview && cachePublicCatalog && upstream.status === 200) {
      headers.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=120');
      headers.set('Vercel-CDN-Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    }
    for (const name of ['content-type', 'content-security-policy', 'x-request-id', 'retry-after']) {
      const value = upstream.headers.get(name);
      if (value) headers.set(name, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return problem(502, 'BACKEND_UNAVAILABLE', 'Backend unavailable');
  }
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;
