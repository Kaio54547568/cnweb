import { readFile } from 'node:fs/promises';
import { Database } from './database';
import { Editorial } from './subtitles/editorial';
import { isUuid } from './subtitles/input';
import { TranscriptIngestService } from './subtitles/transcript-ingest';

export { alignAsrSource, alignTranscript } from './subtitles/transcript-ingest';

/** Command line front end. The import rules live in TranscriptIngestService, shared with the CMS API and the worker. */
async function main() {
  const [action, episodeId, file] = process.argv.slice(2);
  const url = process.env.DATABASE_URL && new URL(process.env.DATABASE_URL);
  if (!url || !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]', 'postgres'].includes(url.hostname)) {
    throw new Error('Set DATABASE_URL to the existing local PostgreSQL instance');
  }
  const db = new Database();
  const ingest = new TranscriptIngestService(db, new Editorial(db));
  try {
    if (action === 'queue' && isUuid(episodeId) && file) {
      const existing = await db.episode.findUniqueOrThrow({ where: { id: episodeId }, select: { draftId: true, publishedId: true } });
      if (existing.draftId || existing.publishedId) console.log({ status: 'SKIP_EXISTING_TRANSCRIPT' });
      else console.log(await ingest.queue(episodeId, JSON.parse(await readFile(file, 'utf8')), { local: true }));
    } else if (action === 'discover') await ingest.discoverBatch((entry) => console.log(JSON.stringify(entry)));
    else if (action === 'run') {
      for (const result of await ingest.runDue({ includeLocalMedia: true })) {
        console.log(JSON.stringify(result));
        if (result.status !== 'IMPORTED') process.exitCode = 1;
      }
    } else if (action === 'asr-check' && isUuid(episodeId)) {
      const existing = await db.episode.findUniqueOrThrow({ where: { id: episodeId },
        select: { draftId: true, publishedId: true, transcriptIngest: { select: { job: true } } } });
      if (existing.draftId || existing.publishedId || existing.transcriptIngest?.job) {
        throw new Error('Episode already has learning material or an authorized import queued');
      }
      console.log({ episodeId, readyForAuthorizedLocalAudio: true });
    } else if (action === 'retry' && isUuid(episodeId)) {
      console.log({ count: Number(await ingest.retry(episodeId)) });
    } else if (action === 'report') console.log(JSON.stringify(await db.episode.findMany({ where: { series: { animeNarrative: { not: null } } },
      orderBy: [{ youtubeId: 'asc' }, { id: 'asc' }], select: { id: true, youtubeId: true, title: true,
        series: { select: { slug: true } }, transcriptIngest: { select: { status: true, discovery: true, lastError: true } },
        draft: { select: { nlpStatus: true, _count: { select: { lines: true } } } },
        published: { select: { _count: { select: { lines: true } } } },
      } }), null, 2));
    else throw new Error('Use discover, queue <episodeId> <job.json>, run, retry <episodeId>, asr-check <episodeId>, or report');
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Transcript import failed');
  process.exitCode = 1;
});
