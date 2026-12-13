import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { BRAND_MAX_UPLOAD_BYTES } from '@petsystem/contracts';
import type { Observable } from 'rxjs';

import { AppError } from '../../common/app-error.js';
import { invalidImage } from './brand.service.js';

/** Um arquivo só, no campo "file", em memória e com no máximo 30 MB. */
const MulterUpload = FileInterceptor('file', {
  limits: { fileSize: BRAND_MAX_UPLOAD_BYTES, files: 1, fields: 0, parts: 1 },
});

/**
 * Recebe o envio da imagem da marca. O multer responde 413 quando passa do limite; aqui vira 400,
 * como pede a regra (arquivo grande demais é entrada inválida, nada é gravado).
 */
@Injectable()
export class BrandUploadInterceptor implements NestInterceptor {
  private readonly upload = new MulterUpload();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      if (error instanceof PayloadTooLargeException) {
        throw invalidImage('A imagem pode ter no máximo 30 MB');
      }
      if (error instanceof AppError) throw error;
      throw invalidImage('Envie uma imagem só, no campo "file"');
    }
  }
}
