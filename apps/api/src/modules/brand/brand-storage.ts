import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Inject, Injectable } from '@nestjs/common';

import { ENV, type Env } from '../../config/env.js';

/**
 * Onde ficam as imagens da marca. Na API real é o bucket do R2; nos testes, um falso em memória.
 * O banco guarda só a URL pública que `publicUrl` devolve.
 */
export abstract class BrandStorage {
  /** false quando o armazenamento não está configurado: o envio responde 503. */
  abstract readonly ready: boolean;
  abstract put(key: string, body: Buffer, contentType: string): Promise<void>;
  abstract remove(key: string): Promise<void>;
  abstract publicUrl(key: string): string;
  /** Chave do arquivo a partir da URL salva, ou null se a URL não é deste bucket. */
  abstract keyOf(url: string): string | null;
}

/** Cloudflare R2 pela API compatível com S3. A chave tem acesso só a este bucket. */
@Injectable()
export class R2BrandStorage extends BrandStorage {
  private readonly client: S3Client | null;
  private readonly bucket: string;
  private readonly base: string;

  constructor(@Inject(ENV) env: Env) {
    super();
    this.bucket = env.R2_BUCKET ?? '';
    this.base = env.R2_PUBLIC_URL ?? '';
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
            // O R2 não aceita todos os checksums novos do SDK; manda só quando a operação exige.
            requestChecksumCalculation: 'WHEN_REQUIRED',
            responseChecksumValidation: 'WHEN_REQUIRED',
          })
        : null;
  }

  get ready(): boolean {
    return this.client !== null;
  }

  private get s3(): S3Client {
    if (!this.client) throw new Error('R2 não configurado');
    return this.client;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        // O nome tem o hash do conteúdo: o arquivo nunca muda, então o cache pode ser longo.
        CacheControl: 'public, max-age=31536000, immutable',
      }),
      { abortSignal: AbortSignal.timeout(20_000) },
    );
  }

  async remove(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
  }

  publicUrl(key: string): string {
    return `${this.base}/${key}`;
  }

  keyOf(url: string): string | null {
    return this.base && url.startsWith(`${this.base}/`) ? url.slice(this.base.length + 1) : null;
  }
}
