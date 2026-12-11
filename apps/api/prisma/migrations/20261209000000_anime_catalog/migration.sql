CREATE TYPE "AnimeNarrative" AS ENUM ('SERIALIZED', 'EPISODIC', 'MIXED');
CREATE TYPE "AnimeStatus" AS ENUM ('DISCOVERED', 'PENDING_VERIFICATION', 'VERIFIED', 'PENDING_EDITORIAL', 'PUBLISHED', 'EXPIRED', 'UNAVAILABLE', 'REJECTED');

ALTER TABLE "series"
  ADD COLUMN "title_romaji" TEXT,
  ADD COLUMN "title_en" TEXT,
  ADD COLUMN "anime_narrative" "AnimeNarrative",
  ADD COLUMN "anime_jlpt" "JlptLevel"[] NOT NULL DEFAULT ARRAY[]::"JlptLevel"[];

ALTER TABLE "episodes"
  ADD COLUMN "season_number" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "anime_status" "AnimeStatus",
  ADD COLUMN "anime_verified_until" TIMESTAMP(3),
  ADD COLUMN "anime_expires_at" TIMESTAMP(3),
  ADD COLUMN "anime_evidence" JSONB,
  ADD COLUMN "anime_transcript_rights" JSONB;

CREATE UNIQUE INDEX "episodes_series_id_season_number_episode_number_key"
  ON "episodes"("series_id", "season_number", "episode_number");
DROP INDEX "episodes_series_id_episode_number_key";
