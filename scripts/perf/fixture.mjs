import assert from 'node:assert/strict';
import {
  apiRequire,
  dbUrl,
  seriesCount,
  episodesPerSeries,
  cuesPerEpisode,
  accountsCount,
  accountId,
  episodeId,
  cueId,
  uid,
} from './config.mjs';
const { PrismaClient } = apiRequire('@prisma/client');

export async function seed() {
  const db = new PrismaClient({ datasourceUrl: dbUrl });
  try {
    const [info] =
      await db.$queryRaw`SELECT current_database() AS db, current_user AS usr, version() AS version`;
    assert.equal(info.db, 'kotoba_bench');
    assert.equal(info.usr, 'bench');
    for (const table of ['account', 'series', 'episode', 'subtitleRevision', 'dictionaryEntry']) {
      assert.equal(
        await db[table].count(),
        0,
        'Use a fresh, isolated benchmark DB; no existing records will be replaced.',
      );
    }
    await db.account.createMany({
      data: Array.from({ length: accountsCount + 1 }, (_, i) => ({
        id: accountId(i),
        displayName: 'Synthetic learner ' + i,
      })),
    });
    await db.dictionaryEntry.create({
      data: {
        id: 'jmdict:9000000',
        headword: '猫',
        readings: ['ねこ'],
        glosses: [{ lang: 'eng', text: 'cat' }],
      },
    });
    await db.dictionaryTerm.create({ data: { term: '猫', entryId: 'jmdict:9000000' } });
    for (let s = 0; s < seriesCount; s++) {
      const series = await db.series.create({
        data: {
          slug: 'bench-series-' + s,
          title: 'Bench series ' + s,
          level: 'N5',
          genre: 'Education',
        },
      });
      for (let e = 0; e < episodesPerSeries; e++) {
        const i = s * episodesPerSeries + e,
          id = episodeId(i),
          rev = uid(4, i);
        await db.episode.create({
          data: {
            id,
            seriesId: series.id,
            youtubeId: 'KOT' + String(i).padStart(8, '0'),
            title: 'Bench episode ' + i,
            episodeNumber: e + 1,
            visibility: 'SAMPLE',
            durationMs: cuesPerEpisode * 2000,
          },
        });
        await db.subtitleRevision.create({
          data: {
            id: rev,
            episodeId: id,
            requestId: uid(5, i),
            approvedAt: new Date(),
            nlpStatus: 'READY',
          },
        });
        const cues = Array.from({ length: cuesPerEpisode }, (_, j) => ({
          id: cueId(i, j),
          episodeId: id,
        }));
        await db.subtitleCue.createMany({ data: cues });
        await db.subtitleLine.createMany({
          data: cues.map((c, j) => ({
            episodeId: id,
            revisionId: rev,
            cueId: c.id,
            ordinal: j,
            startMs: 2000 * j,
            endMs: 2000 * (j + 1),
            text: '猫がいます。',
            translationVi: 'Có một con mèo.',
            tokens: [
              ['猫', 'ねこ'],
              ['が', null],
              ['います', null],
            ],
          })),
        });
        await db.episode.update({ where: { id }, data: { publishedId: rev, draftId: rev } });
      }
    }
    return {
      postgres: info.version,
      series: seriesCount,
      episodes: seriesCount * episodesPerSeries,
      cues: seriesCount * episodesPerSeries * cuesPerEpisode,
      syntheticLearners: accountsCount + 1,
      prismaPoolPerProcess: 12,
    };
  } finally {
    await db.$disconnect();
  }
}
