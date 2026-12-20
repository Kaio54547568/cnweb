import { pathToFileURL } from 'node:url';
import {
  web,
  webRequire,
  accountId,
  episodeId,
  cueId,
  accountsCount,
  cuesPerEpisode,
  episodesPerSeries,
  seriesCount,
} from './config.mjs';
const totalEpisodes = episodesPerSeries * seriesCount;
export const specifications = {
  catalog: { n: 120, warm: 6 },
  pukuFaq: { n: 120, warm: 6 },
  pukuProviderStub: { n: 48, warm: 4 },
};
export async function workloads(secret) {
  const { encode } = await import(pathToFileURL(webRequire.resolve('next-auth/jwt')).href);
  const salt = 'authjs.session-token';
  const sessions = await Promise.all(
    Array.from(
      { length: accountsCount + 1 },
      async (_, i) =>
        salt +
        '=' +
        (await encode({
          secret,
          salt,
          maxAge: 3600,
          token: { sub: accountId(i), accountId: accountId(i), name: 'Fixture' },
        })),
    ),
  );
  // Same cohorts rotate throughout the run; each measured learner sends <= 4 prompts, within real quotas.
  let turn = 0;
  async function send(path, data, session, check) {
    const opts = { redirect: 'error', signal: AbortSignal.timeout(5000) };
    if (data)
      Object.assign(opts, {
        method: 'POST',
        body: JSON.stringify(data),
        headers: {
          origin: web,
          'content-type': 'application/json',
          ...(session ? { cookie: session } : {}),
        },
      });
    const res = await fetch(web + '/api/v1' + path, opts);
    const json = await res.json();
    return { status: res.status, ok: res.ok && check(json), problem: json.error?.code };
  }
  const ask = (session, i) => {
    const ep = i % totalEpisodes;
    return send(
      '/puku',
      {
        messages: [{ role: 'user', text: 'Giải thích 猫 trong câu này.' }],
        context: { episodeId: episodeId(ep), cueId: cueId(ep, 0), term: '猫' },
      },
      session,
      (j) => j.answer === 'KOTOBA_SYNTHETIC_ANSWER',
    );
  };
  return {
    // Two list requests, a filtered list and a detail: actual browse + opening published subtitles.
    catalog: (i) => {
      const ep = Math.floor(i / 4) % totalEpisodes;
      switch (i % 4) {
        case 0:
          return send('/series', null, null, (j) => Array.isArray(j) && j.length === seriesCount);
        case 1:
          return send('/episodes?page=1', null, null, (j) => j.episodes?.length === 20);
        case 2:
          return send(
            '/episodes?series=bench-series-' + (ep % seriesCount),
            null,
            null,
            (j) => j.episodes?.length === episodesPerSeries,
          );
        default:
          return send(
            '/episodes/' + episodeId(ep),
            null,
            null,
            (j) => j.id === episodeId(ep) && j.cues?.length === cuesPerEpisode,
          );
      }
    },
    extensionTranscript: (i) => {
      const ep = i % totalEpisodes;
      return send(
        '/extension/videos/KOT' + String(ep).padStart(8, '0'),
        null,
        null,
        (j) =>
          j.exists === true &&
          j.document?.source === 'kotoba' &&
          j.document.title === 'Bench episode ' + ep &&
          j.document.cues?.length === cuesPerEpisode &&
          j.document.cues[0].text === '猫がいます。' &&
          j.document.cues.at(-1).end === cuesPerEpisode * 2,
      );
    },
    pukuFaq: () =>
      send(
        '/puku',
        { messages: [{ role: 'user', text: 'Làm sao để nghe lại câu đang phát?' }] },
        null,
        (j) => j.answer?.includes('phím R'),
      ),
    pukuProviderStub: () => {
      const i = turn++;
      return ask(sessions[i % accountsCount], i);
    },
    quotaSample: () => ask(sessions.at(-1), 0),
  };
}
