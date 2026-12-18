import { Module } from '@nestjs/common';

import { DiaryController } from './diary.controller.js';
import { DiaryService } from './diary.service.js';
import { DiaryUploadInterceptor } from './diary-upload.interceptor.js';
import { MediaStorage, R2MediaStorage } from './media-storage.js';

@Module({
  controllers: [DiaryController],
  providers: [DiaryService, DiaryUploadInterceptor, { provide: MediaStorage, useClass: R2MediaStorage }],
  exports: [DiaryService],
})
export class DiaryModule {}
