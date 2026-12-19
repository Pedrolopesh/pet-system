import { Module } from '@nestjs/common';

import { BrandController } from './brand.controller.js';
import { BrandService } from './brand.service.js';
import { BrandStorage, R2BrandStorage } from './brand-storage.js';
import { BrandUploadInterceptor } from './brand-upload.interceptor.js';

@Module({
  controllers: [BrandController],
  providers: [
    BrandService,
    BrandUploadInterceptor,
    { provide: BrandStorage, useClass: R2BrandStorage },
  ],
  // O bucket de mídia é o mesmo de PET-12 e PET-16: o marketing usa para a foto e a arte do post.
  exports: [BrandStorage],
})
export class BrandModule {}
