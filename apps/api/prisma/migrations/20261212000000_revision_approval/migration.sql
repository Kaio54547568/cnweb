-- A draft revision is approved by an editor before it can be published. Saving a new draft creates a new
-- revision, so it starts unapproved; the published copy keeps the approval of the draft it came from.
ALTER TABLE "subtitle_revisions" ADD COLUMN "approved_at" TIMESTAMP(3);
ALTER TABLE "subtitle_revisions" ADD COLUMN "approved_by" UUID;

-- Episodes that are already public stay public: treat their published revision as approved when it was created.
UPDATE "subtitle_revisions" AS r
SET "approved_at" = r."created_at"
FROM "episodes" AS e
WHERE e."published_id" = r."id" AND r."approved_at" IS NULL;
