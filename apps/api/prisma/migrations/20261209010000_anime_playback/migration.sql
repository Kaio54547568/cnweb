ALTER TYPE "AnimeStatus" ADD VALUE 'EXTERNAL_ONLY';
ALTER TABLE "episodes"
  ADD COLUMN "start_seconds" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "end_seconds" INTEGER,
  ADD CONSTRAINT "episodes_segment_bounds" CHECK ("start_seconds" >= 0 AND ("end_seconds" IS NULL OR "end_seconds" > "start_seconds"));
