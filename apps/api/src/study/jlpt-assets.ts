import { GetObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Controller, Get, NotFoundException, Param, Res, ServiceUnavailableException, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'node:stream';

const assetKey = /^(?:index\.json|n[1-5]\/(?:exams\/(?:index|\d{4}-\d{2})\.json|audio\/[\w.-]+\.mp3|(?:img|listen)\/[\w.-]+\.jpg))$/;
const JSON_CACHE_TTL_MS = 30 * 60 * 1000;
const JSON_CACHE_MAX = 80;
const JSON_MAX_BYTES = 4 * 1024 * 1024;

async function readStreamBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
    total += buf.byteLength;
    if (total > JSON_MAX_BYTES) throw new ServiceUnavailableException();
    chunks.push(buf);
  }
  return Buffer.concat(chunks, total);
}

@Controller('jlpt')
export class JlptAssetsController {
  private client?: S3Client;
  private readonly jsonCache = new Map<string, { body: Buffer; expiresAt: number }>();
  private readonly inflight = new Map<string, Promise<Buffer>>();

  @Get('*asset')
  async getAsset(@Param('asset') asset: string | string[], @Res({ passthrough: true }) response: Response) {
    const path = Array.isArray(asset) ? asset.join('/') : asset;
    if (!assetKey.test(path) || path.includes('..')) throw new NotFoundException();

    const { JLPT_R2_ACCOUNT_ID, JLPT_R2_BUCKET, JLPT_R2_ACCESS_KEY_ID, JLPT_R2_SECRET_ACCESS_KEY } = process.env;
    if (!JLPT_R2_BUCKET || !JLPT_R2_ACCOUNT_ID || !/^[a-f0-9]{32}$/i.test(JLPT_R2_ACCOUNT_ID) ||
        !JLPT_R2_ACCESS_KEY_ID || !JLPT_R2_SECRET_ACCESS_KEY) throw new ServiceUnavailableException();

    this.client ??= new S3Client({
      region: 'auto',
      endpoint: `https://${JLPT_R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      forcePathStyle: true,
      credentials: { accessKeyId: JLPT_R2_ACCESS_KEY_ID, secretAccessKey: JLPT_R2_SECRET_ACCESS_KEY },
    });
    const command = new GetObjectCommand({ Bucket: JLPT_R2_BUCKET, Key: `jlpt/${path}` });
    if (!path.endsWith('.json')) {
      response.setHeader?.('Cache-Control', 'private, no-store');
      const location = await getSignedUrl(this.client, command, { expiresIn: 3600 });
      response.status(307).location(location);
      return;
    }

    response.setHeader?.('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    const now = Date.now();
    const cached = this.jsonCache.get(path);
    if (cached && cached.expiresAt > now) {
      return new StreamableFile(cached.body, { type: 'application/json', length: cached.body.byteLength });
    }

    let pending = this.inflight.get(path);
    if (!pending) {
      pending = (async () => {
        try {
          const object = await this.client!.send(command, { abortSignal: AbortSignal.timeout(8000) });
          if (!(object.Body instanceof Readable)) throw new ServiceUnavailableException();
          const body = await readStreamBuffer(object.Body);
          if (this.jsonCache.size >= JSON_CACHE_MAX) {
            const oldest = this.jsonCache.keys().next().value;
            if (oldest) this.jsonCache.delete(oldest);
          }
          this.jsonCache.set(path, { body, expiresAt: Date.now() + JSON_CACHE_TTL_MS });
          return body;
        } catch (error) {
          if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) throw new NotFoundException();
          if (error instanceof ServiceUnavailableException) throw error;
          throw new ServiceUnavailableException();
        } finally {
          this.inflight.delete(path);
        }
      })();
      this.inflight.set(path, pending);
    }

    const body = await pending;
    return new StreamableFile(body, { type: 'application/json', length: body.byteLength });
  }
}
