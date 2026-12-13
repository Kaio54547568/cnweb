import { GetObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Controller, Get, Header, NotFoundException, Param, Res, ServiceUnavailableException, StreamableFile } from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'node:stream';

const assetKey = /^(?:index\.json|n[1-5]\/(?:exams\/(?:index|\d{4}-\d{2})\.json|audio\/[\w.-]+\.mp3|(?:img|listen)\/[\w.-]+\.jpg))$/;

@Controller('jlpt')
export class JlptAssetsController {
  private client?: S3Client;

  @Get('*asset')
  @Header('Cache-Control', 'private, no-store')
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
      const location = await getSignedUrl(this.client, command, { expiresIn: 3600 });
      response.status(307).location(location);
      return;
    }
    try {
      const object = await this.client.send(command, { abortSignal: AbortSignal.timeout(8000) });
      if (!(object.Body instanceof Readable)) throw new ServiceUnavailableException();
      return new StreamableFile(object.Body, { type: 'application/json', length: object.ContentLength });
    } catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) throw new NotFoundException();
      throw new ServiceUnavailableException();
    }
  }
}
