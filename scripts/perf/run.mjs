import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import {
  apiRequire,
  webRequire,
  root,
  api,
  web,
  redisUrl,
  seriesCount,
  delayMs,
} from './config.mjs';
import { seed } from './fixture.mjs';
import { startStub } from './stub.mjs';
import { startChild, waitHttp } from './services.mjs';
import { workloads, specifications } from './scenarios.mjs';
import { trial } from './measure.mjs';
const [dir = 'perf-out', option, ...extra] = process.argv.slice(2);
assert(
  !extra.length && (!option || option === '--extension'),
  'Usage: node scripts/perf/run.mjs OUT [--extension]',
);
const profiles = option
  ? { ...specifications, extensionTranscript: { n: 120, warm: 6 } }
  : specifications;
const out = resolve(dir);
mkdirSync(out); // never overwrite another run
for (const app of ['web', 'api'])
  for (const name of ['.env', '.env.local', '.env.production', '.env.production.local']) {
    assert(
      !existsSync(resolve(root, 'apps', app, name)),
      'Use a clean checkout without dotenv files.',
    );
  }
const keys = { auth: randomBytes(32).toString('hex'), assertion: randomBytes(32).toString('hex') };
const plan = [1, 4, 8],
  rounds = [plan, [4, 8, 1], [8, 1, 4]];
const raw = {
  at: new Date().toISOString(),
  revision: {},
  machine: {
    node: process.version,
    platform: os.platform(),
    arch: os.arch(),
    kernel: os.release(),
    visibleCPUs: os.availableParallelism(),
    cpu: os.cpus()[0]?.model,
    totalRamBytes: os.totalmem(),
  },
  software: {
    next: webRequire('next/package.json').version,
    nest: apiRequire('@nestjs/core/package.json').version,
    prisma: apiRequire('@prisma/client/package.json').version,
  },
  stubDelayMs: delayMs,
  rounds,
  specifications: profiles,
  tests: [],
};
const redis = new (apiRequire('ioredis'))(redisUrl, {
  connectTimeout: 2000,
  maxRetriesPerRequest: 0,
  lazyConnect: true,
});
let apiProc, webProc, stub;
try {
  for (const k of ['HEAD', 'HEAD:apps/api', 'HEAD:apps/web'])
    raw.revision[k] = execFileSync('git', ['rev-parse', k], { cwd: root, encoding: 'utf8' }).trim();
  await redis.connect();
  assert.equal(await redis.dbsize(), 0, 'The dedicated Redis DB must be empty.');
  raw.software.redis = (await redis.info('server')).match(/redis_version:([^\r\n]+)/)?.[1];
  redis.disconnect();
  raw.fixture = await seed();
  stub = await startStub();
  apiProc = startChild('api', keys, out);
  await waitHttp(api + '/api/v1/health/ready', apiProc, (j) => j.ok === true);
  webProc = startChild('web', keys, out);
  await waitHttp(web + '/api/v1/series', webProc, (j) => j.length === seriesCount);
  const calls = await workloads(keys.auth);
  console.log('Local PostgreSQL + Redis + Nest + Next BFF + fake provider ready.');
  for (let ri = 0; ri < rounds.length; ri++) {
    for (const concurrency of rounds[ri]) {
      for (const [scenario, { n, warm }] of Object.entries(profiles)) {
        const settings = { request: calls[scenario], concurrency };
        const w = await trial({ ...settings, count: warm });
        assert.equal(
          w.good,
          warm,
          'Warm-up failed: ' + scenario + ' ' + JSON.stringify(w.observations.find((v) => !v[2])),
        );
        const measure = await trial({ ...settings, count: n });
        raw.tests.push({ round: ri + 1, concurrency, scenario, ...measure });
        console.log(ri + 1, concurrency, scenario, n, measure.good, measure.goodRps, measure.p95);
      }
    }
  }
  raw.quotaStatuses = [];
  for (let i = 0; i < 7; i++) {
    const r = await calls.quotaSample();
    raw.quotaStatuses.push([r.status, r.problem ?? null]);
  }
  assert.deepEqual(
    raw.quotaStatuses.map((x) => x[0]),
    [200, 200, 200, 200, 200, 200, 429],
  );
  assert.equal(raw.quotaStatuses.at(-1)[1], 'RATE_LIMITED');
  raw.stubCalls = { ...stub.counters };
  assert.equal(
    raw.stubCalls.answered,
    rounds.flat().length *
      (specifications.pukuProviderStub.n + specifications.pukuProviderStub.warm) +
      6,
  );
  assert(
    raw.tests.every((t) => t.good === t.n),
    'Measured failures: inspect report',
  );
  raw.passed = true;
} finally {
  redis.disconnect();
  apiProc?.kill('SIGTERM');
  webProc?.kill('SIGTERM');
  if (stub) await stub.close();
  writeFileSync(resolve(out, 'raw.json'), JSON.stringify(raw) + '\n');
}
