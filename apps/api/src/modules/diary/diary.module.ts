import { Module } from '@nestjs/common';

import { TranscriptionModule } from '../transcription/transcription.module.js';
import { DiaryController } from './diary.controller.js';
import { DiaryService } from './diary.service.js';
import { DiaryConfigService } from './diary-config.service.js';
import { DiaryUploadInterceptor } from './diary-upload.interceptor.js';
import { MediaStorage, R2MediaStorage } from './media-storage.js';

@Module({
  imports: [TranscriptionModule],
  controllers: [DiaryController],
  providers: [DiaryService, DiaryConfigService, DiaryUploadInterceptor, { provide: MediaStorage, useClass: R2MediaStorage }],
  // O Instagram (PET-13) guarda a mídia importada no mesmo bucket do diário.
  exports: [DiaryService, DiaryConfigService, MediaStorage],
})
export class DiaryModule {}
