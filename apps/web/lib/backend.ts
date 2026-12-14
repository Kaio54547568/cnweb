import { createHmac } from 'node:crypto';

function signedAuthorization(purpose: 'session' | 'google-login' | 'login-rate' | 'guest', sub: string): string {
  const key = process.env.BACKEND_ASSERTION_KEY;
  if (!key || !/^[a-f\d]{64}$/i.test(key)) throw new Error('Invalid backend assertion key');
  const iat = Math.floor(Date.now() / 1000);
  const claims = { iss: 'cnweb-web', aud: 'cnweb-api', purpose, sub, iat, exp: iat + 30 };
  const encoded = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', Buffer.from(key, 'hex')).update(encoded).digest('base64url');
  return 'Bearer ' + encoded + '.' + signature;
}

const TRANSIENT_STATUSES = new Set([502, 503, 504]);

export async function backendFetch(
  path: string,
  options: { method?: string; body?: Uint8Array<ArrayBuffer>; accountId?: string;
    googleSubject?: string; loginRateKey?: string; guestKey?: string; timeoutMs?: number; redirect?: 'manual' } = {},
): Promise<Response> {
  const method = options.method ?? 'GET';
  const url = new URL('/api/v1' + path, process.env.BACKEND_URL);
  const timeoutMs = options.timeoutMs ?? 15_000;
  const doFetch = () => {
    const headers = new Headers();
    if (options.body) headers.set('Content-Type', 'application/json');
    if (options.googleSubject) {
      headers.set('Authorization', signedAuthorization('google-login', options.googleSubject));
    } else if (options.loginRateKey) {
      headers.set('Authorization', signedAuthorization('login-rate', options.loginRateKey));
    } else if (options.accountId) {
      headers.set('Authorization', signedAuthorization('session', options.accountId));
    } else if (options.guestKey) {
      headers.set('X-Cnweb-Guest', signedAuthorization('guest', options.guestKey));
    }
    return fetch(url, {
      method, headers, body: options.body,
      cache: 'no-store', redirect: options.redirect ?? 'error', signal: AbortSignal.timeout(timeoutMs),
    });
  };

  if (method !== 'GET') return doFetch();

  // Retry safe GET requests once on transient cold-start connection errors or 502/503/504.
  try {
    const response = await doFetch();
    if (!TRANSIENT_STATUSES.has(response.status)) return response;
    await response.body?.cancel();
  } catch {
    // Fall through to single retry after brief backoff.
  }
  await new Promise((resolve) => setTimeout(resolve, 400));
  return doFetch();
}
