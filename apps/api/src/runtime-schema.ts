import 'dotenv/config';
import { PrismaClient } from '@prisma/client';

/**
 * Check physical columns rather than relying on a migration history table.
 * One read-only catalog query, no application rows or schema mutations.
 * These sentinels cover the recent catalog, editorial, ingest and SRS changes;
 * they are not a replacement for migrate status / diff in the release process.
 */
export async function missingRuntimeColumns(db: PrismaClient): Promise<string[]> {
  const rows = await db.$queryRaw<{ missing: string }[]>`
    WITH required(relation, field) AS (VALUES
      ('series', 'youtube_playlist_id'),
      ('subtitle_revisions', 'approved_at'), ('subtitle_revisions', 'approved_by'),
      ('transcript_ingest', 'requested_by'), ('transcript_ingest', 'request_id'),
      ('review_cards', 'version'), ('review_logs', 'review_id'), ('review_logs', 'card_version')
    )
    SELECT relation || '.' || field AS missing
    FROM required
    WHERE NOT EXISTS (
      SELECT 1 FROM pg_catalog.pg_attribute a
      JOIN pg_catalog.pg_class c ON c.oid = a.attrelid
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema() AND c.relname = relation
        AND a.attname = field AND a.attnum > 0 AND NOT a.attisdropped
    )
    ORDER BY missing`;
  return rows.map(row => row.missing);
}

async function preflight() {
  const db = new PrismaClient();
  try {
    const missing = await missingRuntimeColumns(db);
    if (missing.length) {
      console.error('Missing runtime columns:', missing.join(', '));
      console.error('Check the target database and run db:migrate:status before deployment.');
      process.exitCode = 1;
      return;
    }
    console.log('Required runtime columns present.');
  } finally {
    await db.$disconnect();
  }
}

if (require.main === module) {
  void preflight().catch(() => {
    console.error('Unable to verify database schema. Check the database connection and permissions.');
    process.exitCode = 1;
  });
}
