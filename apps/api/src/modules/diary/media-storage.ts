import { createReadStream } from 'node:fs';

import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Inject, Injectable } from '@nestjs/common';

import { ENV, type Env } from '../../config/env.js';

/**
 * Onde ficam as fotos e vídeos do diário. Na API real é o bucket de mídia do R2; nos testes, um
 * falso em memória. O banco guarda só a URL pública que `publicUrl` devolve.
 */
export abstract class MediaStorage {
  /** false quando o bucket não está configurado: o envio responde 503. */
  abstract readonly ready: boolean;
  /** Envia um arquivo que já está em disco (o vídeo não passa pela memória). */
  abstract put(key: string, filePath: string, size: number, contentType: string): Promise<void>;
  abstract remove(key: string): Promise<void>;
  abstract publicUrl(key: string): string;
}

/** Cloudflare R2 pela API compatível com S3: mesma conta do backup, bucket próprio. */
@Injectable()
export class R2MediaStorage extends MediaStorage {
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly base: string;

  constructor(@Inject(ENV) env: Env) {
    super();
    this.bucket = env.R2_MEDIA_BUCKET ?? '';
    this.base = env.R2_MEDIA_PUBLIC_URL ?? '';
    this.client =
      env.R2_ENDPOINT &&
      env.R2_ACCESS_KEY_ID &&
      env.R2_SECRET_ACCESS_KEY &&
      this.bucket &&
      this.base
        ? new S3Client({
            region: 'auto',
            endpoint: env.R2_ENDPOINT,
            credentials: {
              accessKeyId: env.R2_ACCESS_KEY_ID,
              secretAccessKey: env.R2_SECRET_ACCESS_KEY,
            },
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
          })
        : null;
  }

  get ready(): boolean {
    return this.client !== null;
  }

  private get s3(): S3Client {
    if (!this.client) throw new Error('R2 de mídia não configurado');
    return this.client;
  }

  async put(key: string, filePath: string, size: number, contentType: string): Promise<void> {
    const body = createReadStream(filePath);
    try {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: body,
          ContentLength: size,
          ContentType: contentType,
          // O nome tem um código sorteado e o arquivo nunca muda.
          CacheControl: 'public, max-age=31536000, immutable',
        }),
        { abortSignal: AbortSignal.timeout(10 * 60_000) },
      );
    } finally {
      body.destroy();
    }
  }

  async remove(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
  }

  publicUrl(key: string): string {
    return `${this.base}/${key}`;
  }
}
