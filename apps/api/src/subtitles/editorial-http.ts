import {
  Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, Res, UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { join } from 'node:path';
import { DatabaseModule } from '../database';
import { CatalogMetadata } from '../catalog/metadata';
import { EditorGuard, IdentityModule } from '../identity/identity';
import type { EditorRequest } from '../identity/identity';
import { Editorial } from './editorial';
import { RateLimit, RateLimitModule } from '../rate-limit';
import { ApiProblem } from '../http';
import { TranscriptIngestService, watchUrl, youtubeIdFromUrl } from './transcript-ingest';

@ApiTags('Editorial')
@ApiBearerAuth()
@UseGuards(EditorGuard)
@Controller('editorial/episodes')
class EditorialController {
  constructor(private readonly editorial: Editorial, private readonly limit: RateLimit) {}

  @Post()
  @ApiBody({ schema: { example: { title: 'Tập mẫu', youtubeId: 'M7lc1UVf-VE' } } })
  create(@Body() body: unknown, @Req() request: EditorRequest,
    @Res({ passthrough: true }) response: Response) {
    return this.editorial.createEpisode(body, request.actor.id, response.locals.requestId);
  }

  @Get()
  list(@Query('q') query: unknown, @Query('page') page: unknown) {
    return this.editorial.list(query, page);
  }

  @Put(':episodeId/visibility')
  setVisibility(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Body() body: unknown,
    @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    return this.editorial.setVisibility(episodeId, body, request.actor.id, response.locals.requestId);
  }

  @Get(':episodeId/draft')
  draft(@Param('episodeId', ParseUUIDPipe) episodeId: string) {
    return this.editorial.draft(episodeId);
  }

  @Put(':episodeId/draft')
  @HttpCode(202)
  @ApiBody({ schema: { example: { expectedDraftId: null, format: 'json', content: {
    cues: [{ startMs: 500, endMs: 2500, text: '日本語', translation: 'Tiếng Nhật' }],
  } } } })
  async replaceDraft(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Body() body: unknown,
    @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    await this.limit.check('subtitle_import', request.actor.id, 15, 60, true);
    return this.editorial.replaceDraft(episodeId, body, response.locals.requestId, request.actor.id);
  }

  @Delete(':episodeId/publication')
  @HttpCode(204)
  async unpublish(@Param('episodeId', ParseUUIDPipe) episodeId: string,
    @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    await this.editorial.unpublish(episodeId, request.actor.id, response.locals.requestId);
  }

  @Post(':episodeId/approval')
  @HttpCode(200)
  @ApiBody({ schema: { type: 'object', required: ['draftId'], properties: {
    draftId: { type: 'string', format: 'uuid' },
  } } })
  approve(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Body() body: unknown,
    @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    return this.editorial.approve(episodeId, body, response.locals.requestId, request.actor.id);
  }

  @Delete(':episodeId/approval')
  @HttpCode(204)
  @ApiBody({ schema: { type: 'object', required: ['draftId'], properties: {
    draftId: { type: 'string', format: 'uuid' },
  } } })
  async revokeApproval(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Body() body: unknown,
    @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    await this.editorial.revokeApproval(episodeId, body, response.locals.requestId, request.actor.id);
  }

  @Post(':episodeId/publish')
  @HttpCode(200)
  @ApiBody({ schema: { type: 'object', required: ['draftId'], properties: {
    draftId: { type: 'string', format: 'uuid' },
  } } })
  publish(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Body() body: unknown,
    @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    return this.editorial.publish(episodeId, body, response.locals.requestId, request.actor.id);
  }
}

const viewerFiles = join(__dirname, '../../viewer');

@ApiTags('Editorial')
@ApiBearerAuth()
@UseGuards(EditorGuard)
@Controller('editorial')
class MetadataController {
  constructor(private readonly metadata: CatalogMetadata) {}

  @Get('channels')
  channels() { return this.metadata.channels(); }

  @Post('channels')
  addChannel(@Body() body: unknown) { return this.metadata.addChannel(body); }

  @Get('series')
  series() { return this.metadata.series(); }

  @Post('series')
  addSeries(@Body() body: unknown) { return this.metadata.addSeries(body); }

  @Patch('series/:seriesId')
  updateSeries(@Param('seriesId', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.metadata.updateSeries(id, body);
  }

  @Put('episodes/:episodeId/grouping')
  assignSeries(@Param('episodeId', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.metadata.assignSeries(id, body);
  }

  @Get('episodes/:episodeId/speakers')
  speakers(@Param('episodeId', ParseUUIDPipe) id: string) { return this.metadata.speakers(id); }

  @Post('episodes/:episodeId/speakers')
  addSpeaker(@Param('episodeId', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.metadata.addSpeaker(id, body);
  }
}

@ApiTags('Editorial')
@ApiBearerAuth()
@UseGuards(EditorGuard)
@Controller('editorial/imports')
class ImportsController {
  constructor(private readonly editorial: Editorial, private readonly ingest: TranscriptIngestService,
    private readonly limit: RateLimit) {}

  /** Starts an import from a YouTube link: creates the episode when needed and checks which Japanese captions exist. */
  @Post()
  @ApiBody({ schema: { example: { youtubeUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE', title: 'Tập mẫu' } } })
  async start(@Body() body: unknown, @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    await this.limit.check('transcript_import', request.actor.id, 20, 60, true);
    const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const youtubeId = youtubeIdFromUrl(input.youtubeUrl);
    if (!youtubeId) throw new ApiProblem(400, 'INVALID_IMPORT', 'Supply a YouTube link to a single video');
    const requestId: string = response.locals.requestId;
    const episode = await this.editorial.createEpisode({ ...input, youtubeId }, request.actor.id, requestId);
    response.status(201);
    return { episode, import: await this.ingest.discoverEpisode(episode.id, { by: request.actor.id, requestId }),
      watchUrl: watchUrl(youtubeId) };
  }

  @Get(':episodeId')
  async status(@Param('episodeId', ParseUUIDPipe) episodeId: string) {
    const [summary, rights] = await Promise.all([this.ingest.summary(episodeId), this.ingest.rightsFor(episodeId)]);
    return { import: summary, rights };
  }

  /** Checks YouTube again for caption tracks, for example after the video owner added captions. */
  @Post(':episodeId/discover')
  @HttpCode(200)
  async discover(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Req() request: EditorRequest,
    @Res({ passthrough: true }) response: Response) {
    await this.limit.check('transcript_import', request.actor.id, 20, 60, true);
    return { import: await this.ingest.discoverEpisode(episodeId,
      { by: request.actor.id, requestId: response.locals.requestId }) };
  }

  /** Queues the import job. The worker turns it into a draft; the editor reviews it before approval. */
  @Post(':episodeId/queue')
  @HttpCode(202)
  @ApiBody({ schema: { example: { sourceType: 'YOUTUBE', sourceUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    rightsUrl: 'https://example.com/permission', language: 'ja', timeline: 'episode', format: 'vtt' } } })
  async queue(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Body() body: unknown,
    @Req() request: EditorRequest, @Res({ passthrough: true }) response: Response) {
    await this.limit.check('transcript_import', request.actor.id, 20, 60, true);
    await this.ingest.queue(episodeId, body, { local: false,
      requester: { by: request.actor.id, requestId: response.locals.requestId } });
    return { import: await this.ingest.summary(episodeId) };
  }

  @Post(':episodeId/retry')
  @HttpCode(202)
  async retry(@Param('episodeId', ParseUUIDPipe) episodeId: string) {
    if (!await this.ingest.retry(episodeId)) {
      throw new ApiProblem(409, 'NOTHING_TO_RETRY', 'Only a failed or permission-blocked import can be retried');
    }
    return { import: await this.ingest.summary(episodeId) };
  }

  /** Records who may use the transcript and its translation for exactly this draft (needed to publish anime). */
  @Put(':episodeId/transcript-rights')
  @ApiBody({ schema: { type: 'object', required: ['draftId', 'transcriptSource', 'translationSource', 'permissionSource'],
    properties: { draftId: { type: 'string', format: 'uuid' }, transcriptSource: { type: 'string', format: 'uri' },
      translationSource: { type: 'string', format: 'uri' }, permissionSource: { type: 'string', format: 'uri' } } } })
  rights(@Param('episodeId', ParseUUIDPipe) episodeId: string, @Body() body: unknown, @Req() request: EditorRequest) {
    return this.ingest.rights(episodeId, body, request.actor.id);
  }
}

@Controller('preview')
class PreviewController {
  @Get()
  html(@Res() response: Response): void {
    response.setHeader('Content-Security-Policy',
      "default-src 'self'; script-src 'self' https://www.youtube.com; frame-src https://www.youtube.com; " +
      "style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'");
    response.sendFile('index.html', { root: viewerFiles });
  }

  @Get('player.js')
  player(@Res() response: Response): void {
    response.sendFile('player.js', { root: viewerFiles });
  }
}

@Module({
  imports: [DatabaseModule, IdentityModule, RateLimitModule],
  controllers: [EditorialController, ImportsController, MetadataController, PreviewController],
  providers: [Editorial, CatalogMetadata, TranscriptIngestService],
})
export class EditorialModule {}
