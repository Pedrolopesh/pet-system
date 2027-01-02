import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Inject, Injectable } from '@nestjs/common';
import { PET_PHOTO_URL_TTL_SECONDS } from '@petsystem/contracts';

import { ENV, type Env } from '../../config/env.js';

/**
 * Bucket PRIVADO de pets e diário (PET-21). Nada é público: quem lê recebe um link assinado que
 * expira. Na API real é o R2; nos testes, um falso em memória.
 */
export abstract class PrivateStorage {
  /** false quando o bucket não está configurado: o envio responde 503. */
  abstract readonly ready: boolean;
  /** false no armazenamento de teste: o arquivo some quando a API reinicia. */
  readonly persistent: boolean = true;
  abstract put(key: string, body: Buffer, contentType: string): Promise<void>;
  abstract remove(key: string): Promise<void>;
  /** Link de leitura assinado, válido por até 1 hora (ou pelo `ttlSeconds` pedido). */
  abstract signedUrl(key: string, ttlSeconds?: number): Promise<string>;
}

/** Cloudflare R2 pela API compatível com S3: mesma conta e credencial, bucket privado próprio. */
@Injectable()
export class R2PrivateStorage extends PrivateStorage {
  private readonly client: S3Client | null;
  private readonly bucket: string;

  constructor(@Inject(ENV) env: Env) {
    super();
    this.bucket = env.R2_PRIVATE_BUCKET ?? '';
    this.client =
      env.R2_ENDPOINT && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && this.bucket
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
    if (!this.client) throw new Error('R2 privado não configurado');
    return this.client;
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentLength: body.length,
        ContentType: contentType,
        CacheControl: 'private, max-age=3600',
      }),
      { abortSignal: AbortSignal.timeout(15_000) },
    );
  }

  async remove(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }), {
      abortSignal: AbortSignal.timeout(10_000),
    });
  }

  signedUrl(key: string, ttlSeconds: number = PET_PHOTO_URL_TTL_SECONDS): Promise<string> {
    // O cast contorna cópias duplicadas dos tipos do smithy entre o client-s3 e o presigner.
    const client = this.s3 as unknown as Parameters<typeof getSignedUrl>[0];
    return getSignedUrl(client, new GetObjectCommand({ Bucket: this.bucket, Key: key }), {
      expiresIn: ttlSeconds,
    });
  }
}

/**
 * Armazenamento de teste (PET-235): sem a configuração do R2 os arquivos ficam em memória e somem
 * quando a API reinicia. Serve para subir a API sem o bucket; produção usa o R2.
 */
@Injectable()
export class MemoryPrivateStorage extends PrivateStorage {
  readonly ready = true;
  override readonly persistent = false;
  readonly files = new Map<string, { body: Buffer; contentType: string }>();

  put(key: string, body: Buffer, contentType: string): Promise<void> {
    this.files.set(key, { body, contentType });
    return Promise.resolve();
  }

  /** Chave que não está aqui (arquivo real do R2 ou de antes do reinício) falha: a exclusão fica na fila. */
  remove(key: string): Promise<void> {
    if (!this.files.delete(key)) return Promise.reject(new Error('arquivo fora do armazenamento de teste'));
    return Promise.resolve();
  }

  signedUrl(key: string, ttlSeconds: number = PET_PHOTO_URL_TTL_SECONDS): Promise<string> {
    return Promise.resolve(`memory://privado/${key}?expires=${ttlSeconds}`);
  }
}

/** R2 quando o bucket privado está configurado; senão o armazenamento de teste. */
export const privateStorageFor = (env: Env): PrivateStorage => {
  const r2 = new R2PrivateStorage(env);
  return r2.ready ? r2 : new MemoryPrivateStorage();
};
