import { performance } from 'node:perf_hooks';

const round = (x) => Math.round(x * 1000) / 1000;
export function percentile(sorted, p) {
  return sorted.length ? sorted[Math.ceil(sorted.length * p) - 1] : null;
}
export async function trial({ request, count, concurrency }) {
  const observations = new Array(count);
  let next = 0;
  const begin = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < count) {
        const id = next++,
          t = performance.now();
        let outcome;
        try {
          outcome = await request(id);
        } catch (e) {
          outcome = {
            status: 0,
            ok: false,
            problem: e.name === 'TimeoutError' ? 'timeout' : 'transport_or_json',
          };
        }
        observations[id] = [
          round(performance.now() - t),
          outcome.status,
          outcome.ok,
          ...(outcome.problem ? [outcome.problem] : []),
        ];
      }
    }),
  );
  const elapsedMs = performance.now() - begin;
  const success = observations
    .filter(([, , ok]) => ok)
    .map(([v]) => v)
    .sort((a, b) => a - b);
  const http = {};
  for (const [, status] of observations) http[status] = (http[status] ?? 0) + 1;
  return {
    n: observations.length,
    good: success.length,
    http,
    elapsedMs: round(elapsedMs),
    goodRps: round((success.length * 1000) / elapsedMs),
    p50: percentile(success, 0.5),
    p95: percentile(success, 0.95),
    p99: percentile(success, 0.99),
    observations,
  };
}
