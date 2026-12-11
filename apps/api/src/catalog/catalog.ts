import {
  Controller, Get, Header, Headers, Injectable, Module, NotFoundException, Param, ParseUUIDPipe,
  Query, UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AnimeNarrative, EpisodeVisibility, JlptLevel, Prisma } from '@prisma/client';
import { animeVerifiedAt, listedEpisodes, readableEpisodes, transcriptEpisodes } from './access';
import { Database, DatabaseModule } from '../database';
import { ApiProblem } from '../http';
import { Identity, IdentityModule } from '../identity/identity';
import { episodeCardSelect, episodeMeta, nativeKinds, officialChannelUrl, videoStatus, youtubeThumbnail } from './views';
import { cueView, lineView } from '../subtitles/lines';
import type { Cue } from '../subtitles/input';
import { isUuid } from '../subtitles/input';

const pageSize = 20;
const seriesEpisodeLimit = 200;
const revisionCueCacheLimit = 250;
const seriesOrder = [
  { seasonNumber: 'asc' },
  { episodeNumber: { sort: 'asc', nulls: 'last' } }, { title: 'asc' }, { id: 'asc' },
] satisfies Prisma.EpisodeOrderByWithRelationInput[];
const demoMode = () => process.env.CNWEB_SUBTITLED_DEMO === '1';
const demoEpisodes = (): Prisma.EpisodeWhereInput => ({
  AND: [animeVerifiedAt(), { published: { is: { lines: { some: { text: { not: '' } } } } } }],
});
const playableSeriesEpisodes = () => demoMode() ? demoEpisodes() : readableEpisodes(true);
const catalogSeriesEpisodes = () => demoMode() ? demoEpisodes() : listedEpisodes();
const availabilityPriority = ['VIDEO_PLAYABLE', 'VIDEO_EXTERNAL_ONLY', 'VIDEO_PENDING_VERIFICATION', 'VIDEO_UNAVAILABLE'] as const;
const seriesSelect = {
  id: true, slug: true, title: true, description: true, language: true, level: true, genre: true,
  titleRomaji: true, titleEn: true, animeNarrative: true, animeJlpt: true, youtubePlaylistId: true,
  channel: { select: { id: true, name: true } },
  _count: { select: { episodes: { where: demoMode() ? demoEpisodes() : readableEpisodes(true) } } },
} satisfies Prisma.SeriesSelect;

@Injectable()
class Catalog {
  /** SubtitleRevision rows are immutable once published; cache mapped cues by revisionId. */
  private readonly revisionCues = new Map<string, Cue[]>();

  constructor(private readonly db: Database, private readonly identity: Identity) {}

  private async cuesForRevision(revisionId: string): Promise<Cue[]> {
    const cached = this.revisionCues.get(revisionId);
    if (cached) {
      this.revisionCues.delete(revisionId);
      this.revisionCues.set(revisionId, cached);
      return cached;
    }
    const lines = await this.db.subtitleLine.findMany({
      where: { revisionId },
      ...lineView,
    });
    const cues = lines.map(cueView);
    if (this.revisionCues.size >= revisionCueCacheLimit) {
      const oldest = this.revisionCues.keys().next().value;
      if (oldest) this.revisionCues.delete(oldest);
    }
    this.revisionCues.set(revisionId, cues);
    return cues;
  }

  async series() {
    const playable = playableSeriesEpisodes();
    const rows = await this.db.series.findMany({
      where: { OR: [{ episodes: { some: playable } }, { youtubePlaylistId: { not: null } }] },
      orderBy: [{ title: 'asc' }, { slug: 'asc' }], take: 100,
      select: { ...seriesSelect,
        episodes: { where: playable, take: 1, orderBy: seriesOrder,
          select: { youtubeId: true, animeEvidence: true, animeStatus: true, animeVerifiedUntil: true, animeExpiresAt: true } } },
    });
    return rows.map(({ _count, episodes, ...series }) => {
      const featured = episodes[0];
      const availability = featured ? videoStatus(featured) : undefined;
      return {
        ...series, episodeCount: _count.episodes, availability,
        sourceUrl: officialChannelUrl(featured?.animeEvidence) ?? null,
        thumbnailUrl: featured && availability !== 'VIDEO_UNAVAILABLE' ? youtubeThumbnail(featured.youtubeId) : null,
      };
    });
  }

  async seriesDetail(slug: string) {
    const found = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 120
      ? await this.db.series.findFirst({
        where: { slug, OR: [{ episodes: { some: catalogSeriesEpisodes() } }, { youtubePlaylistId: { not: null } }] },
        select: { ...seriesSelect,
          episodes: { where: catalogSeriesEpisodes(), take: seriesEpisodeLimit, orderBy: seriesOrder,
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
    const playable = playableSeriesEpisodes();
    const [series, standalone, standaloneEpisodes] = await Promise.all([
      this.db.series.findMany({
        where: { OR: [{ episodes: { some: playable } }, { youtubePlaylistId: { not: null } }] },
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
    narrative: unknown, maxMinutes: unknown, visibility: unknown, includeStatus: unknown, learning: unknown, contentKind: unknown) {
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
        (visibility !== undefined && (typeof visibility !== 'string' || !Object.hasOwn(EpisodeVisibility, visibility))) ||
        (learning !== undefined && !['JA', 'VI', 'FURIGANA', 'SYNC'].some((value) => value === learning)) ||
        (contentKind !== undefined && !['ANIME', ...nativeKinds].some((value) => value === contentKind))) {
      throw new ApiProblem(400, 'INVALID_FILTER', 'Invalid catalog filter');
    }
    const pageNumber = page === undefined ? 1 : Number(page);
    const term = typeof query === 'string' ? query.trim().replace(/[\\%_]/g, '\\$&') : '';
    const match = { contains: term, mode: Prisma.QueryMode.insensitive };
    const native = typeof contentKind === 'string' && contentKind !== 'ANIME'
      ? { equals: contentKind, mode: Prisma.QueryMode.insensitive } : undefined;
    const subtitleLines: Prisma.SubtitleLineWhereInput = learning === 'VI' ? { translationVi: { not: '' } }
      : learning === 'FURIGANA' ? { tokens: { not: Prisma.AnyNull } } : { text: { not: '' } };
    const filters: Prisma.EpisodeWhereInput[] = [
          ...(demoMode() ? [demoEpisodes()] : []),
          ...(learning ? [{ published: { is: { lines: { some: subtitleLines } } } }] : []),
          ...(learning === 'SYNC' ? [readableEpisodes(true)] : []),
          ...(contentKind === 'ANIME' ? [{ series: { is: { animeNarrative: { not: null },
            OR: [{ genre: null }, { genre: { notIn: [...nativeKinds], mode: Prisma.QueryMode.insensitive } }] } } }] : []),
          ...(native ? [{ OR: [{ series: { is: { genre: native } } }, { seriesId: null, genre: native }] }] : []),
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
    const groups: Prisma.EpisodeWhereInput[] = [
      { AND: [first, { publishedId: { not: null } }] },
      { AND: [first, { publishedId: null }] },
    ];
    if (includeStatus === '1') {
      const publishedExternal = transcriptEpisodes(true);
      groups.push({ AND: [publishedExternal, { NOT: first }] },
        { AND: [listedEpisodes(), { NOT: { OR: [first, publishedExternal] } }] });
    }
    type CardRow = Prisma.EpisodeGetPayload<{ select: typeof episodeCardSelect }>;
    const rows: CardRow[] = [];
    let offset = skip;
    for (const group of groups) {
      const where = { AND: [...filters, group] };
      const pageRows: CardRow[] = await this.db.episode.findMany({ where, orderBy, skip: offset,
        take: pageSize + 1 - rows.length, select: episodeCardSelect });
      rows.push(...pageRows);
      if (rows.length > pageSize) break;
      offset = pageRows.length || !offset ? 0 : Math.max(0, offset - await this.db.episode.count({ where }));
    }
    const episodes = rows.slice(0, pageSize).map(episodeMeta);
    return { episodes, page: pageNumber, hasMore: rows.length > pageSize };
  }

  async published(id: string, authorization: string | undefined) {
    // Run actor verification and episode metadata lookup in parallel to avoid a serial DB waterfall.
    const [, episode] = await Promise.all([
      authorization !== undefined ? this.identity.requireActor(authorization) : Promise.resolve(undefined),
      this.db.episode.findFirst({
        where: { id, AND: demoMode() ? [demoEpisodes()] : undefined,
          OR: [readableEpisodes(authorization !== undefined), transcriptEpisodes(authorization !== undefined)] },
        select: { ...episodeCardSelect, published: { select: { id: true, independentRead: true } } },
      }),
    ]);
    if (!episode) {
      if (authorization === undefined && await this.db.episode.count({
        where: { id, OR: [readableEpisodes(true), transcriptEpisodes(true)], visibility: EpisodeVisibility.MEMBER },
      })) throw new UnauthorizedException();
      throw new NotFoundException();
    }
    const { published } = episode;
    const card = episodeMeta(episode);
    const cues = published ? await this.cuesForRevision(published.id) : [];
    return { ...card, youtubeId: card.videoStatus === 'VIDEO_PLAYABLE' && /^[\w-]{11}$/.test(episode.youtubeId)
      ? episode.youtubeId : null,
      revisionId: published?.id ?? null, cues };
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
    @Query('includeStatus') includeStatus: unknown, @Query('learning') learning: unknown, @Query('contentKind') contentKind: unknown) {
    return this.catalog.search(query, page, series, level, genre, channelId, narrative, maxMinutes, visibility, includeStatus,
      learning, contentKind);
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
