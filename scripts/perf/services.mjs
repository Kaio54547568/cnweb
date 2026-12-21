import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { openSync, closeSync } from 'node:fs';
import { api, web, dbUrl, redisUrl, root, webRequire } from './config.mjs';

export function startChild(kind, keys, logDir) {
  // Deliberately do not inherit a developer's .env/provider credentials.
  const env = Object.fromEntries(
    ['PATH', 'HOME', 'TMPDIR', 'SystemRoot', 'WINDIR', 'TEMP', 'TMP']
      .filter((k) => process.env[k])
      .map((k) => [k, process.env[k]]),
  );
  Object.assign(env, {
    NODE_ENV: 'production',
    NEXT_TELEMETRY_DISABLED: '1',
    BACKEND_ASSERTION_KEY: keys.assertion,
  });
  let args, cwd;
  if (kind === 'api') {
    Object.assign(env, {
      PORT: '53101',
      CNWEB_LOCAL_ONLY: '1',
      DATABASE_URL: dbUrl,
      REDIS_URL: redisUrl,
      DOTENV_CONFIG_PATH: resolve(logDir, 'intentionally-absent-env'),
      GEMINI_API_KEY: 'local-host-fixture-only',
    });
    cwd = resolve(root, 'apps/api');
    args = [
      '--require',
      resolve(root, 'scripts/perf/mock-gemini.cjs'),
      resolve(cwd, 'dist/api.js'),
    ];
  } else {
    Object.assign(env, {
      PORT: '53100',
      AUTH_TRUST_HOST: 'true',
      AUTH_URL: web,
      AUTH_SECRET: keys.auth,
      BACKEND_URL: api,
    });
    cwd = resolve(root, 'apps/web');
    args = [webRequire.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', '53100'];
  }
  const log = openSync(resolve(logDir, kind + '.log'), 'wx');
  try {
    return spawn(process.execPath, args, { env, cwd, stdio: ['ignore', log, log] });
  } finally {
    closeSync(log);
  }
}
export async function waitHttp(url, proc, valid) {
  for (let i = 0; i < 120; i++) {
    if (proc.exitCode !== null || proc.signalCode)
      throw Error('Local child stopped: ' + proc.exitCode);
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(3000), redirect: 'error' });
      if (r.ok && valid(await r.json())) return;
    } catch {}
    await sleep(250);
  }
  throw Error('Local service not ready: ' + url);
}
