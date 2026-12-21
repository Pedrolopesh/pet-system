import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
  PayloadTooLargeException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ERROR_CODES, PET_PHOTO_MAX_BYTES } from '@petsystem/contracts';
import type { Observable } from 'rxjs';

import { AppError } from '../../common/app-error.js';

export const invalidPhoto = (message: string): AppError =>
  new AppError(400, ERROR_CODES.INVALID_MEDIA, message);

/** Um arquivo só, no campo "file", em memória e com no máximo 5 MB. */
const MulterUpload = FileInterceptor('file', {
  limits: { fileSize: PET_PHOTO_MAX_BYTES, files: 1, fields: 0, parts: 1 },
});

/** Recebe a foto do pet. O multer responde 413 acima do limite; aqui vira 400 INVALID_MEDIA. */
@Injectable()
export class PetPhotoUploadInterceptor implements NestInterceptor {
  private readonly upload = new MulterUpload();

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    try {
      return await this.upload.intercept(context, next);
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof PayloadTooLargeException) {
        throw invalidPhoto('A foto pode ter no máximo 5 MB');
      }
      throw invalidPhoto('Envie uma foto só, no campo "file"');
    }
  }
}
