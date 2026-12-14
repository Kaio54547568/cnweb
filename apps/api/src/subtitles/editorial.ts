import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { AnimeStatus, EpisodeVisibility, NlpStatus, Prisma } from '@prisma/client';
import { legacyEpisode } from '../catalog/access';
import { catalogConflict, episodeData } from '../catalog/metadata';
import { Database } from '../database';
import { ApiProblem } from '../http';
import { assignCueIds, draftReferenceInput, importInput } from './input';
import { cueView, lineView, writeLines } from './lines';

function draftConflict(): never {
  throw new ApiProblem(409, 'REVISION_CONFLICT', 'Reload the current draft and try again');
}

/** The local read-only demo (CNWEB_SUBTITLED_DEMO=1) publishes Japanese-only drafts without translations or rights. */
function localJapaneseDraft(provenance: Prisma.JsonValue | null): boolean {
  const source = provenance as { language?: string; localOnly?: boolean } | null;
  return process.env.CNWEB_SUBTITLED_DEMO === '1' && source?.language === 'ja' && source.localOnly === true;
}

/** Two-person rule: with EDITORIAL_FOUR_EYES=true an editor cannot approve a draft they wrote last. */
function fourEyes(): boolean {
  return process.env.EDITORIAL_FOUR_EYES === 'true';
}

@Injectable()
export class Editorial {
  private readonly logger = new Logger(Editorial.name);

  constructor(private readonly db: Database) {}

  async createEpisode(body: unknown, authorId: string, requestId: string) {
    const episode = await this.db.$transaction(async (tx) => tx.episode.create({
      data: await episodeData(tx, body),
      select: { id: true, title: true, youtubeId: true, visibility: true, seriesId: true, episodeNumber: true, channelId: true,
        durationMs: true, level: true, genre: true, animeStatus: true, animeVerifiedUntil: true, seasonNumber: true },
    })).catch(catalogConflict);
    this.logger.log({ service: 'api', operation: 'episode_created', episodeId: episode.id, authorId, requestId });
    return episode;
  }

  async list(query: unknown, page: unknown) {
    if ((query !== undefined && (typeof query !== 'string' || query.length > 200 || query.includes('\0'))) ||
        (page !== undefined && (typeof page !== 'string' || !/^[1-9]\d{0,3}$/.test(page)))) {
      throw new ApiProblem(400, 'INVALID_SEARCH', 'Use a title query up to 200 characters and page 1 to 9999');
    }
    const paginated = query !== undefined || page !== undefined;
    const pageNumber = page === undefined ? 1 : Number(page);
    const pageSize = 25;
    const term = typeof query === 'string' ? query.trim().replace(/[\\%_]/g, '\\$&') : '';
    const rows = await this.db.episode.findMany({
      ...(term && { where: { title: { contains: term, mode: Prisma.QueryMode.insensitive } } }),
      orderBy: [{ title: 'asc' }, { id: 'asc' }],
      skip: paginated ? (pageNumber - 1) * pageSize : 0,
      take: paginated ? pageSize + 1 : 100,
      select: { id: true, title: true, youtubeId: true, visibility: true, publishedId: true, seriesId: true, episodeNumber: true, channelId: true,
        durationMs: true, level: true, genre: true, animeStatus: true, animeVerifiedUntil: true, seasonNumber: true,
        animeEvidence: true, transcriptIngest: { select: { status: true, attempts: true, lastError: true } } },
    });
    return paginated ? { episodes: rows.slice(0, pageSize), page: pageNumber, hasMore: rows.length > pageSize } : rows;
  }

  async setVisibility(episodeId: string, body: unknown, authorId: string, requestId: string) {
    const visibility = (body as { visibility?: unknown } | null)?.visibility;
    if (visibility !== EpisodeVisibility.SAMPLE && visibility !== EpisodeVisibility.MEMBER) {
      throw new ApiProblem(400, 'INVALID_VISIBILITY', 'Use visibility SAMPLE or MEMBER');
    }
    const update = await this.db.episode.updateMany({
      where: { id: episodeId }, data: { visibility },
    });
    if (!update.count) throw new NotFoundException();
    this.logger.log({ service: 'api', operation: 'episode_visibility_changed', episodeId, visibility,
      authorId, requestId });
    return { id: episodeId, visibility };
  }

  async unpublish(episodeId: string, authorId: string, requestId: string) {
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
      const episode = await tx.episode.findUnique({ where: { id: episodeId }, select: { animeStatus: true } });
      if (!episode) throw new NotFoundException();
      await tx.episode.update({
        where: { id: episodeId },
        data: { publishedId: null, animeStatus: episode.animeStatus === AnimeStatus.PUBLISHED
          ? AnimeStatus.PENDING_EDITORIAL : undefined },
      });
      await tx.transcriptIngest.updateMany({ where: { episodeId, status: 'PUBLISHED' }, data: { status: 'REVIEW_REQUIRED' } });
    });
    this.logger.log({ service: 'api', operation: 'episode_unpublished', episodeId, authorId, requestId });
  }

  async draft(episodeId: string) {
    const episode = await this.db.episode.findUnique({
      where: { id: episodeId },
      select: { draft: { select: { id: true, nlpStatus: true, requestId: true, approvedAt: true, approvedById: true,
        lines: lineView } } },
    });
    if (!episode?.draft) throw new NotFoundException();
    const { id, nlpStatus, lines, requestId, approvedAt, approvedById } = episode.draft;
    return { id, nlpStatus, cues: lines.map(cueView), requestId, approvedAt, approvedById };
  }

  async replaceDraft(episodeId: string, body: unknown, requestId: string, authorId: string | null,
    source?: { youtubeId: string; leaseUntil?: Date; provenance: Prisma.InputJsonValue }) {
    const input = importInput(body);
    const revision = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
      const episode = await tx.episode.findUnique({
        where: { id: episodeId },
        select: { draftId: true, youtubeId: true,
          draft: { select: { provenance: true, lines: { select: { cueId: true } } } } },
      });
      if (!episode) throw new NotFoundException();
      if (episode.draftId !== input.expectedDraftId) draftConflict();
      if (source && (episode.draftId || episode.youtubeId !== source.youtubeId)) draftConflict();

      const cues = assignCueIds(input.cues, episode.draft?.lines.map(({ cueId }) => ({ id: cueId })) ?? []);
      const draft = await tx.subtitleRevision.create({
        data: { episodeId, requestId, authorId,
          provenance: source?.provenance ?? episode.draft?.provenance ?? undefined },
        select: { id: true, nlpStatus: true, requestId: true },
      });
      const update = await tx.episode.updateMany({
        where: { id: episodeId, draftId: input.expectedDraftId },
        data: { draftId: draft.id },
      });
      if (!update.count) draftConflict();
      await writeLines(tx, episodeId, draft.id, cues);
      if (source) {
        // Roll back the entire draft if another worker took over or a failed job was replaced.
        await tx.transcriptIngest.update({ where: { episodeId,
          ...(source.leaseUntil && { status: 'IMPORT_AUTHORIZED', nextAttemptAt: source.leaseUntil }),
        }, data: {
          status: 'IMPORTED', job: Prisma.DbNull, lastError: null,
        } });
      }
      if (episode.draftId) {
        await tx.subtitleRevision.updateMany({
          where: { id: episode.draftId, nlpStatus: NlpStatus.PENDING },
          data: { nlpStatus: NlpStatus.SUPERSEDED },
        });
      }
      return draft;
    });
    this.logger.log({ service: 'api', operation: 'draft_imported', episodeId,
      revisionId: revision.id, requestId, authorId });
    return revision;
  }

  /** Marks the current draft as reviewed. Saving a new draft creates a new revision, which starts unapproved. */
  async approve(episodeId: string, body: unknown, requestId: string, approverId: string) {
    const draftId = draftReferenceInput(body);
    const approval = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
      const episode = await tx.episode.findUnique({ where: { id: episodeId }, select: { draftId: true } });
      if (!episode) throw new NotFoundException();
      if (episode.draftId !== draftId) draftConflict();

      await tx.$queryRaw`SELECT id FROM subtitle_revisions WHERE id = ${draftId}::uuid FOR UPDATE`;
      const draft = await tx.subtitleRevision.findUniqueOrThrow({
        where: { id: draftId },
        select: { approvedAt: true, approvedById: true, authorId: true, provenance: true, lines: lineView },
      });
      if (draft.approvedAt) return { draftId, approvedAt: draft.approvedAt, approvedById: draft.approvedById };
      if (fourEyes() && draft.authorId === approverId) {
        throw new ApiProblem(403, 'SELF_APPROVAL_FORBIDDEN', 'Another editor must approve this draft');
      }
      const cues = draft.lines.map(cueView);
      if (!cues.length) throw new ApiProblem(422, 'EMPTY_TRANSCRIPT', 'Import a transcript before approving');
      if (!localJapaneseDraft(draft.provenance) && cues.some((cue) => !cue.translation)) {
        throw new ApiProblem(422, 'TRANSLATION_REQUIRED', 'Every cue needs a reviewed translation');
      }
      const approvedAt = new Date();
      await tx.subtitleRevision.update({ where: { id: draftId }, data: { approvedAt, approvedById: approverId } });
      return { draftId, approvedAt, approvedById: approverId };
    });
    this.logger.log({ service: 'api', operation: 'draft_approved', episodeId, revisionId: approval.draftId,
      approverId, requestId });
    return approval;
  }

  /** Withdraws the approval of the current draft. The published copy, if any, is unchanged; unpublish separately. */
  async revokeApproval(episodeId: string, body: unknown, requestId: string, editorId: string) {
    const draftId = draftReferenceInput(body);
    await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
      const episode = await tx.episode.findUnique({ where: { id: episodeId }, select: { draftId: true } });
      if (!episode) throw new NotFoundException();
      if (episode.draftId !== draftId) draftConflict();
      await tx.subtitleRevision.update({ where: { id: draftId }, data: { approvedAt: null, approvedById: null } });
    });
    this.logger.log({ service: 'api', operation: 'draft_approval_revoked', episodeId, revisionId: draftId,
      editorId, requestId });
  }

  async publish(episodeId: string, body: unknown, requestId: string, authorId: string) {
    const draftId = draftReferenceInput(body);
    const publication = await this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM episodes WHERE id = ${episodeId}::uuid FOR NO KEY UPDATE`;
      const episode = await tx.episode.findUnique({
        where: { id: episodeId },
        select: { draftId: true, publishedId: true, animeTranscriptRights: true, animeStatus: true,
          published: { select: { id: true, sourceDraftId: true, nlpStatus: true, independentRead: true } } },
      });
      if (!episode) throw new NotFoundException();
      if (episode.draftId !== draftId) draftConflict();
      const anime = !await tx.episode.count({ where: { id: episodeId, ...legacyEpisode() } });

      // Copy the rows and NLP status from the same version, even when the worker completes concurrently.
      await tx.$queryRaw`SELECT id FROM subtitle_revisions WHERE id = ${draftId}::uuid FOR UPDATE`;
      const draft = await tx.subtitleRevision.findUniqueOrThrow({
        where: { id: draftId },
        select: { nlpStatus: true, provenance: true, approvedAt: true, approvedById: true, lines: lineView },
      });
      const rights = episode.animeTranscriptRights as { draftId?: string } | null;
      const localJapanese = localJapaneseDraft(draft.provenance);
      if ((anime || draft.provenance) && rights?.draftId !== draftId && !localJapanese) {
        throw new ApiProblem(422, 'ANIME_TRANSCRIPT_RIGHTS_REQUIRED', 'Record transcript and translation rights for this draft');
      }
      if (!draft.approvedAt) throw new ApiProblem(422, 'APPROVAL_REQUIRED', 'Approve this draft before publishing');
      const cues = draft.lines.map(cueView);
      if (!cues.length) throw new ApiProblem(422, 'EMPTY_TRANSCRIPT', 'Import a transcript before publishing');
      if (!localJapanese && cues.some((cue) => !cue.translation)) {
        throw new ApiProblem(422, 'TRANSLATION_REQUIRED', 'Every cue needs a reviewed translation');
      }
      if (episode.published?.sourceDraftId === draftId &&
          episode.published.nlpStatus === draft.nlpStatus && (!anime || episode.published.independentRead)) {
        return episode.published;
      }
      const revision = await tx.subtitleRevision.create({
        data: { episodeId, sourceDraftId: draftId,
          requestId, authorId, nlpStatus: draft.nlpStatus, provenance: draft.provenance ?? undefined,
          independentRead: anime, approvedAt: draft.approvedAt, approvedById: draft.approvedById },
      });
      await writeLines(tx, episodeId, revision.id, cues);
      const update = await tx.episode.updateMany({
        where: { id: episodeId, draftId, publishedId: episode.publishedId },
        data: { publishedId: revision.id },
      });
      if (!update.count) draftConflict();
      await tx.transcriptIngest.updateMany({ where: { episodeId }, data: { status: 'PUBLISHED' } });
      return revision;
    });
    this.logger.log({ service: 'api', operation: 'revision_published', episodeId,
      revisionId: publication.id, requestId, authorId });
    return { id: publication.id, draftId, nlpStatus: publication.nlpStatus };
  }

}
