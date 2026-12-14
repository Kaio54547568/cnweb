import {
  Body, Controller, Delete, Get, Header, Headers, HttpCode, Injectable, Module,
  NotFoundException, Param, ParseUUIDPipe, Post, Put, Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { approvedRevision, readableEpisodes, transcriptEpisodes } from '../catalog/access';
import { episodeCardSelect, episodeMeta } from '../catalog/views';
import { Database, DatabaseModule } from '../database';
import { dictionaryEntry, dictionaryFields, entryIdPattern } from '../dictionary/dictionary';
import { ApiProblem } from '../http';
import { Identity, IdentityModule } from '../identity/identity';
import { recordActivity } from '../study/activity';
import { isUuid } from '../subtitles/input';
import { tokensView } from '../subtitles/lines';

const cueKey = (episodeId: string, cueId: string) => 'cue:' + episodeId + ':' + cueId;
const wordKey = (entryId: string) => 'word:' + entryId;
const pageSize = 25;

function bookmarkStatusFilter(query: Record<string, unknown>): Prisma.BookmarkWhereInput {
  const { episodeId, entryId } = query;
  if (Object.keys(query).length === 1) {
    if (isUuid(episodeId)) return { episodeId: episodeId.toLowerCase(), cueId: { not: null } };
    const ids: unknown[] = Array.isArray(entryId) ? entryId : [entryId];
    if (ids.length > 0 && ids.length <= 32 && ids.every((id): id is string =>
      typeof id === 'string' && entryIdPattern.test(id))) {
      return { entryId: { in: [...new Set(ids)] } };
    }
  }
  throw new ApiProblem(400, 'INVALID_BOOKMARK_STATUS', 'Supply one episode ID or up to 32 entry IDs');
}

function checkpointFilter(query: Record<string, unknown>): string[] | undefined {
  if (Object.keys(query).length === 0) return undefined;
  const { episodeId } = query;
  const ids: unknown[] = Array.isArray(episodeId) ? episodeId : [episodeId];
  if (Object.keys(query).length === 1 && ids.length > 0 && ids.length <= 32 && ids.every(isUuid)) {
    return [...new Set(ids.map((id) => (id as string).toLowerCase()))];
  }
  throw new ApiProblem(400, 'INVALID_CHECKPOINT_QUERY', 'Supply up to 32 episode IDs');
}

function parseKey(key: string): string {
  if (key.startsWith('word:') && entryIdPattern.test(key.slice(5))) return key;
  const [kind, episodeId, cueId, extra] = key.split(':');
  if (kind === 'cue' && isUuid(episodeId) && isUuid(cueId) && extra === undefined) {
    return cueKey(episodeId.toLowerCase(), cueId.toLowerCase());
  }
  throw new ApiProblem(400, 'INVALID_BOOKMARK', 'Invalid bookmark key');
}

function parseBookmark(value: unknown) {
  const body = value as { episodeId?: unknown; cueId?: unknown; entryId?: unknown;
    sourceEpisodeId?: unknown; sourceCueId?: unknown } | null;
  const hasSource = body?.sourceEpisodeId !== undefined || body?.sourceCueId !== undefined;
  if (typeof body?.entryId === 'string' && entryIdPattern.test(body.entryId) &&
      body.episodeId === undefined && body.cueId === undefined) {
    if (!hasSource) return { key: wordKey(body.entryId), entryId: body.entryId };
    if (isUuid(body.sourceEpisodeId) && isUuid(body.sourceCueId)) {
      return { key: wordKey(body.entryId), entryId: body.entryId,
        sourceEpisodeId: body.sourceEpisodeId.toLowerCase(), sourceCueId: body.sourceCueId.toLowerCase() };
    }
    throw new ApiProblem(400, 'INVALID_BOOKMARK', 'Supply both a source episode and a source cue');
  }
  if (isUuid(body?.episodeId) && isUuid(body.cueId) && body.entryId === undefined && !hasSource) {
    const episodeId = body.episodeId.toLowerCase();
    const cueId = body.cueId.toLowerCase();
    return { key: cueKey(episodeId, cueId), episodeId, cueId };
  }
  throw new ApiProblem(400, 'INVALID_BOOKMARK', 'Supply an entry ID or an episode and cue ID');
}

@Injectable()
export class Learning {
  constructor(private readonly db: Database, private readonly identity: Identity) {}

  async bookmarkStatus(accountId: string, query: Record<string, unknown>) {
    const rows = await this.db.bookmark.findMany({
      where: { accountId, ...bookmarkStatusFilter(query) },
      select: { key: true },
    });
    return { keys: rows.map(({ key }) => key) };
  }

  async summary(accountId: string) {
    const [row] = await this.db.$queryRaw<{ words: number; cues: number }[]>`
      SELECT
        (count(*) FILTER (WHERE entry_id IS NOT NULL))::int AS words,
        (count(*) FILTER (WHERE cue_id IS NOT NULL))::int AS cues
      FROM bookmarks WHERE account_id = ${accountId}::uuid
    `;
    return row ?? { words: 0, cues: 0 };
  }

  async bookmarks(accountId: string, requestedPage: unknown, requestedKind?: unknown, requestedLimit?: unknown) {
    if (requestedPage !== undefined &&
        (typeof requestedPage !== 'string' || !/^[1-9]\d{0,3}$/.test(requestedPage))) {
      throw new ApiProblem(400, 'INVALID_PAGE', 'Use page 1 to 9999');
    }
    if (requestedKind !== undefined && requestedKind !== 'word' && requestedKind !== 'cue') {
      throw new ApiProblem(400, 'INVALID_BOOKMARK_KIND', 'Use kind word or cue');
    }
    if (requestedLimit !== undefined &&
        (typeof requestedLimit !== 'string' || !/^[1-9]\d?$/.test(requestedLimit) || Number(requestedLimit) > pageSize)) {
      throw new ApiProblem(400, 'INVALID_LIMIT', `Use limit 1 to ${pageSize}`);
    }
    const page = requestedPage === undefined ? 1 : Number(requestedPage);
    const take = requestedLimit === undefined ? pageSize : Number(requestedLimit);
    const kindFilter: Prisma.BookmarkWhereInput = requestedKind === 'word'
      ? { entryId: { not: null } }
      : requestedKind === 'cue'
        ? { cueId: { not: null } }
        : {};
    const rows = await this.db.bookmark.findMany({
      where: { accountId, ...kindFilter },
      orderBy: [{ createdAt: 'desc' }, { key: 'asc' }],
      skip: (page - 1) * take,
      take: take + 1,
      select: { key: true, episodeId: true, cueId: true, sourceEpisodeId: true, sourceCueId: true,
        entry: { select: dictionaryFields } },
    });
    // The lookahead row is for pagination only; it must not force a subtitle lookup.
    const visible = rows.slice(0, take);
    const episodeIds = [...new Set(visible.flatMap((row) => [row.episodeId, row.sourceEpisodeId]
      .filter((id): id is string => id !== null)))];
    const cueIds = [...new Set(visible.flatMap((row) => [row.cueId, row.sourceCueId]
      .filter((id): id is string => id !== null)))];
    const episodes = !episodeIds.length ? [] : await this.db.episode.findMany({
      where: { id: { in: episodeIds }, OR: [readableEpisodes(true), transcriptEpisodes(true)] },
      select: { id: true, title: true, published: { where: approvedRevision, select: { lines: {
        where: { cueId: { in: cueIds } },
        select: { cueId: true, startMs: true, text: true, translationVi: true, tokens: true,
          grammarNote: true, level: true },
      } } } },
    });
    const current = new Map(episodes.map((episode) => [episode.id, episode]));
    const items = visible.map((row) => {
      if (row.entry) {
        const origin = row.sourceEpisodeId ? current.get(row.sourceEpisodeId) : undefined;
        const line = origin?.published?.lines.find((item) => item.cueId === row.sourceCueId);
        return { key: row.key, kind: 'word', available: true, entry: dictionaryEntry(row.entry),
          source: origin && line ? { episodeId: origin.id, episodeTitle: origin.title,
            cueId: line.cueId, startMs: line.startMs } : null };
      }
      const episode = row.episodeId ? current.get(row.episodeId) : undefined;
      const cue = episode?.published?.lines.find((item) => item.cueId === row.cueId);
      if (!episode || !cue) return { key: row.key, kind: 'cue', available: false };
      return { key: row.key, kind: 'cue', available: true, episodeId: episode.id,
        episodeTitle: episode.title,
        cue: { id: cue.cueId, text: cue.text, translation: cue.translationVi, startMs: cue.startMs,
          ...(cue.grammarNote && { grammarNote: cue.grammarNote }), ...(cue.level && { level: cue.level }),
          ...tokensView(cue.tokens) } };
    });
    return { items, page, hasMore: rows.length > take };
  }

  async save(accountId: string, body: unknown) {
    const bookmark = parseBookmark(body);
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      if (bookmark.episodeId) {
        if (!await tx.episode.count({ where: {
          id: bookmark.episodeId, OR: [readableEpisodes(true), transcriptEpisodes(true)],
          published: { is: { ...approvedRevision, lines: { some: { cueId: bookmark.cueId } } } },
        } })) throw new NotFoundException();
      } else {
        if (!await tx.dictionaryEntry.count({ where: { id: bookmark.entryId } })) throw new NotFoundException();
        if (bookmark.sourceEpisodeId && !await tx.episode.count({ where: {
          id: bookmark.sourceEpisodeId, OR: [readableEpisodes(true), transcriptEpisodes(true)],
          published: { is: { ...approvedRevision, lines: { some: { cueId: bookmark.sourceCueId } } } },
        } })) throw new NotFoundException();
      }
      await tx.bookmark.createMany({ data: { ...bookmark, accountId }, skipDuplicates: true });
      return { key: bookmark.key };
    });
  }

  async remove(accountId: string, input: string) {
    const key = parseKey(input);
    await this.db.bookmark.deleteMany({ where: { accountId, key } });
  }

  async checkpoint(accountId: string, episodeId: string) {
    const result = await this.db.checkpoint.findFirst({
      where: { accountId, episodeId, episode: { is: readableEpisodes(true) } },
      select: { positionMs: true, updatedAt: true },
    });
    return { checkpoint: result };
  }

  async latest(accountId: string, query: Record<string, unknown> = {}) {
    const episodeIds = checkpointFilter(query);
    const items = await this.db.checkpoint.findMany({
      where: { accountId, episode: { is: readableEpisodes(true) },
        ...(episodeIds && { episodeId: { in: episodeIds } }) },
      orderBy: [{ updatedAt: 'desc' }, { episodeId: 'asc' }], ...(!episodeIds && { take: 5 }),
      select: { episodeId: true, positionMs: true, updatedAt: true,
        episode: { select: episodeCardSelect } },
    });
    return { items: items.map(({ episode, ...checkpoint }) => {
      const { id: _id, visibility: _visibility, ...card } = episodeMeta(episode);
      return { ...checkpoint, ...card };
    }) };
  }

  async writeCheckpoint(accountId: string, episodeId: string, body: unknown) {
    const positionMs = (body as { positionMs?: unknown } | null)?.positionMs;
    if (typeof positionMs !== 'number' || !Number.isSafeInteger(positionMs) ||
        positionMs < 0 || positionMs > 24 * 3600 * 1000) {
      throw new ApiProblem(400, 'INVALID_CHECKPOINT', 'Use an integer position in milliseconds');
    }
    return this.db.$transaction(async (tx) => {
      await this.identity.lockActive(tx, accountId);
      if (!await tx.episode.count({ where: { id: episodeId, ...readableEpisodes(true) } })) {
        throw new NotFoundException();
      }
      const saved = await tx.checkpoint.upsert({
        where: { accountId_episodeId: { accountId, episodeId } },
        create: { accountId, episodeId, positionMs },
        update: { positionMs },
        select: { positionMs: true, updatedAt: true },
      });
      // The player saves about every 15 seconds while playing; each save counts toward today's study activity.
      await recordActivity(tx, accountId, 'watch');
      return saved;
    });
  }

  async erase(tx: Prisma.TransactionClient, accountId: string) {
    await tx.bookmark.deleteMany({ where: { accountId } });
    await tx.checkpoint.deleteMany({ where: { accountId } });
  }
}

@ApiTags('Learning')
@ApiBearerAuth()
@Controller('learning')
class LearningController {
  constructor(private readonly learning: Learning, private readonly identity: Identity) {}

  @Get('bookmarks')
  @Header('Cache-Control', 'private, no-store')
  async bookmarks(@Headers('authorization') auth: string | undefined, @Query('page') page: unknown,
    @Query('kind') kind: unknown, @Query('limit') limit: unknown) {
    return this.identity.withReadActor(auth, (id) => this.learning.bookmarks(id, page, kind, limit));
  }

  @Get('bookmarks/summary')
  @Header('Cache-Control', 'private, no-store')
  async summary(@Headers('authorization') auth: string | undefined) {
    return this.identity.withReadActor(auth, (id) => this.learning.summary(id));
  }

  @Get('bookmarks/status')
  @Header('Cache-Control', 'private, no-store')
  async bookmarkStatus(@Headers('authorization') auth: string | undefined, @Query() query: Record<string, unknown>) {
    return this.identity.withReadActor(auth, (id) => this.learning.bookmarkStatus(id, query));
  }

  @Post('bookmarks')
  @HttpCode(200)
  async save(@Headers('authorization') auth: string | undefined, @Body() body: unknown) {
    return this.learning.save((await this.identity.requireActor(auth)).id, body);
  }

  @Delete('bookmarks/:key')
  @HttpCode(204)
  async remove(@Headers('authorization') auth: string | undefined, @Param('key') key: string) {
    await this.learning.remove((await this.identity.requireActor(auth)).id, key);
  }

  @Get('checkpoints')
  @Header('Cache-Control', 'private, no-store')
  async latest(@Headers('authorization') auth: string | undefined, @Query() query: Record<string, unknown>) {
    return this.identity.withReadActor(auth, (id) => this.learning.latest(id, query));
  }

  @Get('checkpoints/:episodeId')
  @Header('Cache-Control', 'private, no-store')
  async checkpoint(@Headers('authorization') auth: string | undefined,
    @Param('episodeId', ParseUUIDPipe) id: string) {
    return this.identity.withReadActor(auth, (actorId) => this.learning.checkpoint(actorId, id));
  }

  @Put('checkpoints/:episodeId')
  async writeCheckpoint(@Headers('authorization') auth: string | undefined,
    @Param('episodeId', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.learning.writeCheckpoint((await this.identity.requireActor(auth)).id, id, body);
  }
}

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [LearningController],
  providers: [Learning],
  exports: [Learning],
})
export class LearningModule {}
