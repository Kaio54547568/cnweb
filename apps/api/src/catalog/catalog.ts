import {
  Controller, Get, Header, Headers, Injectable, Module, NotFoundException, Param, ParseUUIDPipe,
  Query, UnauthorizedException,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AnimeNarrative, EpisodeVisibility, JlptLevel, Prisma } from '@prisma/client';
import { approvedPublication, approvedRevision, demoEpisodes, demoMode, episodeReadAccess, listedEpisodes,
  readableEpisodes, transcriptEpisodes } from './access';
import { Database, DatabaseModule } from '../database';
import { ApiProblem } from '../http';
import { Identity, IdentityModule } from '../identity/identity';
import { episodeCardSelect, episodeMeta, nativeKinds, officialChannelUrl, videoStatus, youtubeThumbnail } from './views';
import { cueView, lineView } from '../subtitles/lines';
import { RevisionCueCache } from './revision-cue-cache';
import { isUuid } from '../subtitles/input';

const pageSize = 20;
const seriesEpisodeLimit = 200;
const seriesOrder = [
  { seasonNumber: 'asc' },
  { episodeNumber: { sort: 'asc', nulls: 'last' } }, { title: 'asc' }, { id: 'asc' },
] satisfies Prisma.EpisodeOrderByWithRelationInput[];
const playableSeriesEpisodes = (now = new Date()) => demoMode() ? demoEpisodes(now) : readableEpisodes(true, now);
const availabilityPriority = ['VIDEO_PLAYABLE', 'VIDEO_EXTERNAL_ONLY', 'VIDEO_PENDING_VERIFICATION', 'VIDEO_UNAVAILABLE'] as const;
const seriesSelect = (playable: Prisma.EpisodeWhereInput) => ({
  id: true, slug: true, title: true, description: true, language: true, level: true, genre: true,
  titleRomaji: true, titleEn: true, animeNarrative: true, animeJlpt: true, youtubePlaylistId: true,
  channel: { select: { id: true, name: true } },
  _count: { select: { episodes: { where: playable } } },
} satisfies Prisma.SeriesSelect);

@Injectable()
class Catalog {
  /** SubtitleRevision rows are immutable once published; cache mapped cues by revisionId. */
  private readonly revisionCues = new RevisionCueCache();

  constructor(private readonly db: Database, private readonly identity: Identity) {}

  private cuesForRevision(revisionId: string) {
    return this.revisionCues.get(revisionId, async () => {
      const lines = await this.db.subtitleLine.findMany({ where: { revisionId }, ...lineView });
      return lines.map(cueView);
    });
  }

  async series() {
    const now = new Date();
    const playable = playableSeriesEpisodes(now);
    const rows = await this.db.series.findMany({
      where: { OR: [{ episodes: { some: playable } }, { youtubePlaylistId: { not: null } }] },
      orderBy: [{ title: 'asc' }, { slug: 'asc' }], take: 100,
      select: { ...seriesSelect(playable),
        episodes: { where: playable, take: 1, orderBy: seriesOrder,
          select: { youtubeId: true, animeEvidence: true, animeStatus: true, animeVerifiedUntil: true, animeExpiresAt: true } } },
    });
    return rows.map(({ _count, episodes, ...series }) => {
      const featured = episodes[0];
      const availability = featured ? videoStatus(featured, now) : undefined;
      return {
        ...series, episodeCount: _count.episodes, availability,
        sourceUrl: officialChannelUrl(featured?.animeEvidence) ?? null,
        thumbnailUrl: featured && availability !== 'VIDEO_UNAVAILABLE' ? youtubeThumbnail(featured.youtubeId) : null,
      };
    });
  }

  async seriesDetail(slug: string) {
    const now = new Date();
    const playable = playableSeriesEpisodes(now);
    // The detail list also includes transcript-only episodes. Count only playable ones.
    const listed = demoMode() ? playable : listedEpisodes(now);
    const found = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) && slug.length <= 120
      ? await this.db.series.findFirst({
        where: { slug, OR: [{ episodes: { some: listed } }, { youtubePlaylistId: { not: null } }] },
        select: { ...seriesSelect(playable),
          episodes: { where: listed, take: seriesEpisodeLimit, orderBy: seriesOrder,
            select: episodeCardSelect } },
      }) : null;
    if (!found) throw new NotFoundException();
    const { _count, episodes, ...series } = found;
    const cards = episodes.map((episode) => episodeMeta(episode, now));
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
          ...(learning ? [{ published: { is: { ...approvedRevision, lines: { some: subtitleLines } } } }] : []),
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
      { AND: [first, approvedPublication] },
      { AND: [first, { OR: [{ publishedId: null }, { published: { is: { approvedAt: null } } }] }] },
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
    const episodes = rows.slice(0, pageSize).map((episode) => episodeMeta(episode));
    return { episodes, page: pageNumber, hasMore: rows.length > pageSize };
  }

  private async previewCueForRevision(revisionId: string) {
    const translated = await this.db.subtitleLine.findFirst({
      where: { revisionId, translationVi: { not: '' } },
      ...lineView,
    });
    const line = translated ?? await this.db.subtitleLine.findFirst({
      where: { revisionId },
      ...lineView,
    });
    return line ? [cueView(line)] : [];
  }

  async published(id: string, authorization: string | undefined, preview = false) {
    // Run actor verification and episode metadata lookup in parallel to avoid a serial DB waterfall.
    const [, episode] = await Promise.all([
      authorization !== undefined ? this.identity.requireActor(authorization) : Promise.resolve(undefined),
      this.db.episode.findFirst({
        where: { id, ...episodeReadAccess(authorization !== undefined) },
        select: episodeCardSelect,
      }),
    ]);
    if (!episode) {
      if (authorization === undefined && await this.db.episode.count({
        where: { id, ...episodeReadAccess(true), visibility: EpisodeVisibility.MEMBER },
      })) throw new UnauthorizedException();
      throw new NotFoundException();
    }
    const { published } = episode;
    const card = episodeMeta(episode);
    const cues = published
      ? (preview ? await this.previewCueForRevision(published.id) : await this.cuesForRevision(published.id))
      : [];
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
    @Query('preview') preview?: string,
    @Headers('authorization') authorization?: string) {
    return this.catalog.published(episodeId, authorization, preview === '1');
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
