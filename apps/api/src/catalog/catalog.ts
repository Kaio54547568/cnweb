import {
  Controller, Get, Header, Headers, Injectable, Module, NotFoundException, Param, ParseUUIDPipe,
  Query, UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AnimeNarrative, EpisodeVisibility, JlptLevel, Prisma } from '@prisma/client';
import { listedEpisodes, readableEpisodes, transcriptEpisodes } from './access';
import { Database, DatabaseModule } from '../database';
import { ApiProblem } from '../http';
import { Identity, IdentityModule } from '../identity/identity';
import { episodeCardSelect, episodeMeta, officialChannelUrl, videoStatus, youtubeThumbnail } from './views';
import { cueView, lineView } from '../subtitles/lines';
import { isUuid } from '../subtitles/input';

const pageSize = 20;
const seriesEpisodeLimit = 200;
const seriesOrder = [
  { seasonNumber: 'asc' },
  { episodeNumber: { sort: 'asc', nulls: 'last' } }, { title: 'asc' }, { id: 'asc' },
] satisfies Prisma.EpisodeOrderByWithRelationInput[];
const catalogSeriesEpisodes = listedEpisodes;
const availabilityPriority = ['VIDEO_PLAYABLE', 'VIDEO_EXTERNAL_ONLY', 'VIDEO_PENDING_VERIFICATION', 'VIDEO_UNAVAILABLE'] as const;
const seriesSelect = {
  id: true, slug: true, title: true, description: true, language: true, level: true, genre: true,
  titleRomaji: true, titleEn: true, animeNarrative: true, animeJlpt: true,
  channel: { select: { id: true, name: true } },
  _count: { select: { episodes: { where: readableEpisodes(true) } } },
} satisfies Prisma.SeriesSelect;

@Injectable()
class Catalog {
  constructor(private readonly db: Database, private readonly identity: Identity) {}

  async series() {
    const rows = await this.db.series.findMany({
      where: { episodes: { some: catalogSeriesEpisodes() } },
      orderBy: [{ title: 'asc' }, { slug: 'asc' }], take: 100,
      select: { ...seriesSelect,
        episodes: { where: catalogSeriesEpisodes(), take: seriesEpisodeLimit, orderBy: seriesOrder,
          select: { youtubeId: true, animeEvidence: true, animeStatus: true, animeVerifiedUntil: true, animeExpiresAt: true } } },
    });
    return rows.map(({ _count, episodes, ...series }) => {
      const episodesByStatus = episodes.map((episode) => ({ ...episode, status: videoStatus(episode) }));
      const availability = availabilityPriority.find((status) => episodesByStatus.some((ep) => ep.status === status));
      const featured = episodesByStatus.find((episode) => episode.status === availability);
      return {
        ...series, episodeCount: _count.episodes, availability,
        sourceUrl: officialChannelUrl(featured?.animeEvidence) ??
          episodes.map((episode) => officialChannelUrl(episode.animeEvidence)).find(Boolean) ?? null,
        thumbnailUrl: featured && availability !== 'VIDEO_UNAVAILABLE' ? youtubeThumbnail(featured.youtubeId) : null,
      };
    });
  }

  async seriesDetail(slug: string) {
    const found = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 120
      ? await this.db.series.findFirst({
        where: { slug, episodes: { some: catalogSeriesEpisodes() } },
        select: { ...seriesSelect,
          episodes: { where: listedEpisodes(), take: seriesEpisodeLimit, orderBy: seriesOrder,
            select: episodeCardSelect } },
      }) : null;
    if (!found) throw new NotFoundException();
    const { _count, episodes, ...series } = found;
    const cards = episodes.map(episodeMeta);
    return { ...series, episodeCount: _count.episodes,
      availability: availabilityPriority.find((status) => cards.some((card) => card.videoStatus === status)),
      sourceUrl: officialChannelUrl(episodes[0]?.animeEvidence),
      thumbnailUrl: episodes[0] ? youtubeThumbnail(episodes[0].youtubeId) : null,
      episodes: cards };
  }

  async filters() {
    const [series, standalone, standaloneEpisodes] = await Promise.all([
      this.db.series.findMany({
        where: { episodes: { some: catalogSeriesEpisodes() } },
        orderBy: { id: 'asc' },
        select: { level: true, animeJlpt: true, genre: true, channel: { select: { id: true, name: true } } },
      }),
      this.db.channel.findMany({
        where: { episodes: { some: { seriesId: null, ...readableEpisodes(true) } } },
        select: { id: true, name: true },
      }),
      this.db.episode.findMany({
        where: { seriesId: null, ...readableEpisodes(true), OR: [{ level: { not: null } }, { genre: { not: null } }] },
        distinct: ['level', 'genre'], select: { level: true, genre: true },
      }),
    ]);
    const genres = new Map<string, string>();
    const channels = new Map(standalone.map((channel) => [channel.id, channel]));
    for (const item of [...series, ...standaloneEpisodes]) {
      const genre = item.genre?.trim();
      if (genre && !genres.has(genre.toLowerCase())) genres.set(genre.toLowerCase(), genre);
    }
    for (const item of series) if (item.channel) channels.set(item.channel.id, item.channel);
    return {
      levels: Object.values(JlptLevel).filter((level) =>
        series.some((item) => item.level === level || item.animeJlpt.includes(level)) ||
        standaloneEpisodes.some((item) => item.level === level)),
      genres: [...genres.values()].sort((left, right) => left.localeCompare(right, 'vi')),
      channels: [...channels.values()].sort((left, right) => left.name.localeCompare(right.name, 'vi')),
    };
  }

  async search(query: unknown, page: unknown, series: unknown, level: unknown, genre: unknown, channelId: unknown,
    narrative: unknown, maxMinutes: unknown, visibility: unknown, includeStatus: unknown) {
    if ((query !== undefined && (typeof query !== 'string' || query.length > 100)) ||
        (page !== undefined && (typeof page !== 'string' || !/^[1-9]\d{0,2}$/.test(page))) ||
        (series !== undefined && (typeof series !== 'string' || series.length > 120 ||
          !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(series)))) {
      throw new ApiProblem(400, 'INVALID_SEARCH', 'Use a query up to 100 characters and page 1 to 999');
    }
    if ((level !== undefined && (typeof level !== 'string' || !Object.hasOwn(JlptLevel, level))) ||
        (genre !== undefined && (typeof genre !== 'string' || !genre.trim() || genre.trim().length > 80 || /\0/.test(genre))) ||
        (channelId !== undefined && !isUuid(channelId)) ||
        (narrative !== undefined && (typeof narrative !== 'string' || !Object.hasOwn(AnimeNarrative, narrative))) ||
        (maxMinutes !== undefined && (typeof maxMinutes !== 'string' || !/^[1-9]\d{0,2}$/.test(maxMinutes))) ||
        (visibility !== undefined && (typeof visibility !== 'string' || !Object.hasOwn(EpisodeVisibility, visibility)))) {
      throw new ApiProblem(400, 'INVALID_FILTER', 'Invalid catalog filter');
    }
    const pageNumber = page === undefined ? 1 : Number(page);
    const term = typeof query === 'string' ? query.trim().replace(/[\\%_]/g, '\\$&') : '';
    const match = { contains: term, mode: Prisma.QueryMode.insensitive };
    const filters: Prisma.EpisodeWhereInput[] = [
          ...(typeof narrative === 'string' ? [{ series: { is: { animeNarrative: narrative as AnimeNarrative } } }] : []),
          ...(typeof maxMinutes === 'string' ? [{ durationMs: { lte: Number(maxMinutes) * 60000 } }] : []),
          ...(typeof visibility === 'string' ? [{ visibility: visibility as EpisodeVisibility }] : []),
          ...(typeof series === 'string' ? [{ series: { is: { slug: series } } }] : []),
          // Level and genre come from the series, or from the episode itself when it has no series.
          ...(typeof level === 'string' ? [{ OR: [
            { series: { is: { OR: [{ level }, { animeJlpt: { has: level as JlptLevel } }] } } },
            { seriesId: null, level },
          ] }] : []),
          ...(typeof genre === 'string' ? [{ OR: [
            { series: { is: { genre: { equals: genre.trim(), mode: Prisma.QueryMode.insensitive } } } },
            { seriesId: null, genre: { equals: genre.trim(), mode: Prisma.QueryMode.insensitive } },
          ] }] : []),
          ...(typeof channelId === 'string' ? [{ OR: [
            { seriesId: null, channelId },
            { series: { is: { channelId } } },
          ] }] : []),
          ...(term ? [{ OR: [
            { title: match }, { series: { is: { title: match } } },
            { series: { is: { titleRomaji: match } } }, { series: { is: { titleEn: match } } },
            { channel: { is: { name: match } } },
            { series: { is: { channel: { is: { name: match } } } } },
            { series: { is: { genre: match } } }, { genre: match },
          ] }] : []),
    ];
    const first = readableEpisodes(true);
    const skip = (pageNumber - 1) * pageSize;
    const orderBy = typeof series === 'string' ? seriesOrder :
      [{ title: 'asc' }, { id: 'asc' }] satisfies Prisma.EpisodeOrderByWithRelationInput[];
    const rows = await this.db.$transaction(async (tx) => {
      const read = (availability: Prisma.EpisodeWhereInput, offset: number, size: number) =>
        tx.episode.findMany({ where: { AND: [...filters, availability] }, orderBy, skip: offset,
          take: size, select: episodeCardSelect });
      const playable = await read(first, skip, pageSize + 1);
      if (includeStatus !== '1' || playable.length > pageSize) return playable;
      const count = playable.length ? skip + playable.length
        : await tx.episode.count({ where: { AND: [...filters, first] } });
      const other = await read({ AND: [listedEpisodes(), { NOT: first }] }, Math.max(0, skip - count),
        pageSize + 1 - playable.length);
      return [...playable, ...other];
    }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    const episodes = rows.slice(0, pageSize).map(episodeMeta);
    return { episodes, page: pageNumber, hasMore: rows.length > pageSize };
  }

  async published(id: string, authorization: string | undefined) {
    // Filter access before selecting content. Catalog metadata is a separate, public read.
    if (authorization !== undefined) await this.identity.requireActor(authorization);
    const episode = await this.db.episode.findFirst({
      where: { id, OR: [readableEpisodes(authorization !== undefined), transcriptEpisodes(authorization !== undefined)] },
      select: { ...episodeCardSelect, published: { select: { id: true, independentRead: true, lines: lineView } } },
    });
    if (!episode) {
      if (authorization === undefined && await this.db.episode.count({
        where: { id, OR: [readableEpisodes(true), transcriptEpisodes(true)], visibility: EpisodeVisibility.MEMBER },
      })) throw new UnauthorizedException();
      throw new NotFoundException();
    }
    const { published } = episode;
    const card = episodeMeta(episode);
    return { ...card, youtubeId: card.videoStatus === 'VIDEO_PLAYABLE' ? episode.youtubeId : null,
      revisionId: published?.id ?? null, cues: published?.lines.map(cueView) ?? [] };
  }
}

@ApiTags('Catalog')
@Controller('episodes')
class CatalogController {
  constructor(private readonly catalog: Catalog) {}

  @Get()
  search(@Query('q') query: unknown, @Query('page') page: unknown, @Query('series') series: unknown,
    @Query('level') level: unknown, @Query('genre') genre: unknown, @Query('channelId') channelId: unknown,
    @Query('narrative') narrative: unknown, @Query('maxMinutes') maxMinutes: unknown, @Query('visibility') visibility: unknown,
    @Query('includeStatus') includeStatus: unknown) {
    return this.catalog.search(query, page, series, level, genre, channelId, narrative, maxMinutes, visibility, includeStatus);
  }

  @Get('filters')
  filters() {
    return this.catalog.filters();
  }

  @Get(':episodeId')
  @Header('Cache-Control', 'private, no-store')
  published(@Param('episodeId', ParseUUIDPipe) episodeId: string,
    @Headers('authorization') authorization?: string) {
    return this.catalog.published(episodeId, authorization);
  }
}

@ApiTags('Catalog')
@Controller('series')
class SeriesController {
  constructor(private readonly catalog: Catalog) {}

  @Get()
  series() {
    return this.catalog.series();
  }

  @Get(':slug')
  seriesDetail(@Param('slug') slug: string) {
    return this.catalog.seriesDetail(slug);
  }
}

@Module({
  imports: [DatabaseModule, IdentityModule],
  controllers: [CatalogController, SeriesController],
  providers: [Catalog],
})
export class CatalogModule {}
