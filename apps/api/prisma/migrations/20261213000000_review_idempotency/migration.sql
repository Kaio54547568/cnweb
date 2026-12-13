BEGIN;
ALTER TABLE "review_cards" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 0;
-- Older logs have no client request ID or corresponding card version.
ALTER TABLE "review_logs" ADD COLUMN "review_id" UUID, ADD COLUMN "card_version" INTEGER;
CREATE UNIQUE INDEX "review_logs_account_id_review_id_key" ON "review_logs" ("account_id", "review_id");
COMMIT;
