-- Who asked for a transcript import from the CMS, so the draft it creates is attributed to that editor.
ALTER TABLE "transcript_ingest" ADD COLUMN "requested_by" UUID;
ALTER TABLE "transcript_ingest" ADD COLUMN "request_id" TEXT;
