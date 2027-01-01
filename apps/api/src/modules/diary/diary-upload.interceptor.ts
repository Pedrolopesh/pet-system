import { randomUUID } from 'node:crypto';
import { createWriteStream, mkdirSync } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import {
  DIARY_HARD_MAX_FILE_BYTES,
  DIARY_HARD_MAX_FILES,
  ERROR_CODES,
} from '@petsystem/contracts';
import type { Observable } from 'rxjs';

import { AppError } from '../../common/app-error.js';

export const invalidMedia = (message: string): AppError =>
  new AppError(400, ERROR_CODES.INVALID_MEDIA, message);

/** Pasta temporária dos envios: o arquivo fica em disco até ir para o R2 e depois é apagado. */
export const UPLOAD_DIR = join(tmpdir(), 'petsystem-diary');

type StoredFile = { path: string; size: number };

/**
 * Motor de armazenamento do multer que grava cada arquivo numa pasta temporária (sem passar pela
 * memória, por causa dos vídeos). O nome é sorteado: o nome enviado pelo app nunca vira caminho.
 */
const tempDiskStorage = {
  _handleFile(
    _req: unknown,
    file: { stream: Readable },
    cb: (error: unknown, info?: StoredFile) => void,
  ): void {
    mkdirSync(UPLOAD_DIR, { recursive: true });
    const path = join(UPLOAD_DIR, randomUUID());
    const out = createWriteStream(path, { flags: 'wx', mode: 0o600 });
    pipeline(file.stream, out).then(
      () => cb(null, { path, size: out.bytesWritten }),
      (error: unknown) => {
        void unlink(path).catch(() => undefined);
        cb(error);
      },
    );
  },
  _removeFile(_req: unknown, file: { path?: string }, cb: (error: Error | null) => void): void {
    if (!file.path) return cb(null);
    unlink(file.path).then(
      () => cb(null),
      () => cb(null),
    );
  },
};

// Campo "files" com as fotos e vídeos e campo "audio" com no máximo um áudio (PET-234).
const MulterUpload = FileFieldsInterceptor(
  [
    { name: 'files', maxCount: DIARY_HARD_MAX_FILES },
    { name: 'audio', maxCount: 1 },
  ],
  {
  storage: tempDiskStorage,
  // O limite de cada creche é conferido no serviço, com mensagem própria; aqui só o teto técnico.
  limits: { fileSize: DIARY_HARD_MAX_FILE_BYTES, files: DIARY_HARD_MAX_FILES + 1, fields: 10 },
  },
);

/**
 * Recebe o envio (multipart, campo "files" e os campos de texto). O multer só barra o que passa
 * do teto técnico; os limites por creche (tamanho e quantidade) são conferidos no serviço.
 */
@Injectable()
export class DiaryUploadInterceptor implements NestInterceptor {
  private readonly upload = new MulterUpload();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof PayloadTooLargeException) {
        throw invalidMedia('O arquivo passa do tamanho máximo aceito');
      }
      throw invalidMedia('Envie as fotos e vídeos no campo "files"');
    }
  }
}
