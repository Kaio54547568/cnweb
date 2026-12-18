import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { percentile } from './measure.mjs';

export function summaries(raw) {
  const groups = new Map();
  for (const row of raw.tests) {
    const key = row.scenario + ':' + row.concurrency;
    let v = groups.get(key);
    if (!v) {
      v = {
        scenario: row.scenario,
        concurrency: row.concurrency,
        observations: [],
        rates: [],
        reps: 0,
        elapsedMs: 0,
      };
      groups.set(key, v);
    }
    v.rates.push(row.goodRps);
    v.observations.push(...row.observations);
    v.elapsedMs += row.elapsedMs;
    v.reps++;
  }
  return Array.from(groups.values(), (v) => {
    const lat = v.observations
      .filter((o) => o[2])
      .map((o) => o[0])
      .sort((a, b) => a - b);
    return {
      scenario: v.scenario,
      concurrency: v.concurrency,
      repeats: v.reps,
      ok: lat.length,
      errors: v.observations.length - lat.length,
      goodRps: (lat.length * 1000) / v.elapsedMs,
      minRps: Math.min(...v.rates),
      maxRps: Math.max(...v.rates),
      p50: percentile(lat, 0.5),
      p95: percentile(lat, 0.95),
      p99: percentile(lat, 0.99),
    };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rows = summaries(JSON.parse(readFileSync(process.argv[2], 'utf8')));
  console.log(Object.keys(rows[0]).join(','));
  for (const row of rows)
    console.log(
      Object.values(row)
        .map((x) => (typeof x === 'number' && !Number.isInteger(x) ? x.toFixed(2) : x))
        .join(','),
    );
}
