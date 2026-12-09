CREATE TYPE "TranscriptImportStatus" AS ENUM ('NOT_CHECKED','CAPTIONS_DETECTED','IMPORT_AUTHORIZED','IMPORTED','NEEDS_PERMISSION','NO_CAPTIONS','IMPORT_FAILED','REVIEW_REQUIRED','PUBLISHED');

ALTER TABLE "subtitle_revisions" ADD COLUMN "provenance" JSONB,
  ADD COLUMN "independent_read" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "transcript_ingest" (
  "episode_id" UUID NOT NULL,
  "status" "TranscriptImportStatus" NOT NULL DEFAULT 'NOT_CHECKED',
  "discovery" JSONB,
  "job" JSONB,
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "next_attempt_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_error" TEXT,
  "updated_at" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "transcript_ingest_pkey" PRIMARY KEY ("episode_id"),
  CONSTRAINT "transcript_ingest_episode_id_fkey" FOREIGN KEY ("episode_id") REFERENCES "episodes"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "transcript_ingest_status_next_attempt_at_idx" ON "transcript_ingest"("status","next_attempt_at");
