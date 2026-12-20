import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const root = fileURLToPath(new URL('../../', import.meta.url));
export const apiRequire = createRequire(new URL('../../apps/api/package.json', import.meta.url));
export const webRequire = createRequire(new URL('../../apps/web/package.json', import.meta.url));
// Dedicated loopback endpoints only. No arbitrary target/DSN or provider overrides.
export const dbUrl =
  'postgresql://bench:bench_local@127.0.0.1:55439/kotoba_bench?connection_limit=12';
export const redisUrl = 'redis://127.0.0.1:56379/0';
export const api = 'http://127.0.0.1:53101';
export const web = 'http://127.0.0.1:53100';
export const providerPort = 53102;
export const delayMs = 150;
export const seriesCount = 8,
  episodesPerSeries = 8,
  cuesPerEpisode = 64,
  accountsCount = 128;
export const uid = (kind, i) =>
  '00000000-0000-4000-' +
  kind.toString(16).padStart(4, '8') +
  '-' +
  i.toString(16).padStart(12, '0');
export const accountId = (i) => uid(1, i);
export const episodeId = (i) => uid(2, i);
export const cueId = (ep, line) => uid(3, ep * cuesPerEpisode + line);
