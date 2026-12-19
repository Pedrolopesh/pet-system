import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ERROR_CODES } from '@petsystem/contracts';
import type { Observable } from 'rxjs';

import { AppError } from '../../common/app-error.js';

/** Um arquivo só, no campo "file", em memória e com no máximo 30 MB (mesmo limite da marca). */
const MAX_BYTES = 30 * 1024 * 1024;
const MulterUpload = FileInterceptor('file', {
  limits: { fileSize: MAX_BYTES, files: 1, fields: 0, parts: 1 },
});

/**
 * Recebe o envio da foto do post. O multer responde 413 quando passa do limite; aqui vira 400,
 * como no envio da marca (arquivo grande demais é entrada inválida, nada é gravado).
 */
@Injectable()
export class MarketingUploadInterceptor implements NestInterceptor {
  private readonly upload = new MulterUpload();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) {
        throw new AppError(400, ERROR_CODES.INVALID_IMAGE, 'A foto pode ter no máximo 30 MB');
      }
      if (error instanceof AppError) throw error;
      throw new AppError(400, ERROR_CODES.INVALID_IMAGE, 'Envie uma foto só, no campo "file"');
    }
  }
}