import { Controller, Get, Module, NotFoundException, Param } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Database, DatabaseModule } from '../database';
import { ApiProblem } from '../http';
import { approvedPublication, approvedRevision, episodeReadAccess } from '../catalog/access';
import { cueView, lineView } from '../subtitles/lines';
import { extensionDocument } from './document';

const maxSegments = 64;
const maxCues = 2000;
const tooLarge = () => new ApiProblem(422, 'TRANSCRIPT_TOO_LARGE', 'Mở từng bài học trên Kotoba để đọc video dài này.');

// No remote URL fetching, function invocation or paid work. Only a public approved publication may leave Nest.
@ApiTags('Extension')
@Controller('extension')
class ExtensionController {
  constructor(private readonly db: Database) {}

  @Get('status')
  status() {
    return { service: 'kotoba-extension', version: 1, publishedTranscripts: true, dictionary: true, createJobs: false };
  }

  @Get('videos/:youtubeId')
  async video(@Param('youtubeId') youtubeId: string) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(youtubeId)) throw new NotFoundException();
    const publicEpisodes = { youtubeId, AND: [episodeReadAccess(false), approvedPublication] };
    const episodes = await this.db.episode.findMany({
      where: publicEpisodes, select: { id: true, title: true, startSeconds: true, endSeconds: true, publishedId: true, series: { select: { language: true } } },
      orderBy: [{ startSeconds: 'asc' }, { id: 'asc' }], take: maxSegments + 1,
    });
    if (episodes.length > maxSegments) throw tooLarge();
    const segments = new Map(episodes.flatMap(e => e.publishedId ? [[e.publishedId, e] as const] : []));
    if (!segments.size) return { exists: false };
    const lines = await this.db.subtitleLine.findMany({
      where: { revisionId: { in: [...segments.keys()] },
        revision: { is: { ...approvedRevision, publishedFor: { is: publicEpisodes } } } },
      orderBy: [{ revisionId: 'asc' }, { ordinal: 'asc' }], take: maxCues + 1,
      select: { ...lineView.select, revisionId: true },
    });
    if (lines.length > maxCues) throw tooLarge();
    const document = extensionDocument(segments, lines.map(l => ({ revisionId: l.revisionId, cue: cueView(l) })));
    return document ? { exists: true, document } : { exists: false };
  }
}

@Module({ imports: [DatabaseModule], controllers: [ExtensionController] })
export class ExtensionModule {}
