import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { percentile, trial } from './measure.mjs';
import { summaries } from './summarize.mjs';

test('quantiles use nearest-rank and do not invent latency for zero successes', () => {
  assert.equal(percentile([], 0.99), null);
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2);
  assert.equal(percentile([1, 2, 3, 4], 0.99), 4);
});
test('bounded closed loop counts wrong answers and transport failures separately', async () => {
  let live = 0,
    peak = 0;
  const result = await trial({
    count: 11,
    concurrency: 3,
    request: async (id) => {
      live++;
      peak = Math.max(peak, live);
      try {
        await sleep(2);
        if (id === 0) throw Error('transport');
        return { status: 200, ok: id !== 1 };
      } finally {
        live--;
      }
    },
  });
  assert.equal(peak, 3);
  assert.equal(result.good, 9);
  assert.equal(result.http[0], 1);
  assert.equal(result.http[200], 10);
  assert.equal(result.observations.length, 11);
});
test('aggregate RPS uses total elapsed and pools individual successful observations, not percentile averages', () => {
  const base = { scenario: 'x', concurrency: 4 };
  const rows = summaries({
    tests: [
      {
        ...base,
        elapsedMs: 1000,
        goodRps: 2,
        observations: [
          [5, 200, true],
          [8, 200, true],
        ],
      },
      {
        ...base,
        elapsedMs: 3000,
        goodRps: 1 / 3,
        observations: [
          [25, 200, true],
          [9, 429, false],
        ],
      },
    ],
  });
  assert.equal(rows[0].goodRps, 0.75);
  assert.equal(rows[0].errors, 1);
  assert.equal(rows[0].p50, 8);
  assert.equal(rows[0].p99, 25);
});
