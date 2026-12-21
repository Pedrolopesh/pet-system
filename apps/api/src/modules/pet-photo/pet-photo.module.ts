import { Module } from '@nestjs/common';

import { PetPhotoController } from './pet-photo.controller.js';
import { PetPhotoService } from './pet-photo.service.js';
import { PetPhotoUploadInterceptor } from './pet-photo-upload.interceptor.js';
import { PrivateStorage, R2PrivateStorage } from './private-storage.js';

@Module({
  controllers: [PetPhotoController],
  providers: [
    PetPhotoService,
    PetPhotoUploadInterceptor,
    { provide: PrivateStorage, useClass: R2PrivateStorage },
  ],
  // O portal, a lista de clientes e a manutenção usam o mesmo serviço.
  exports: [PetPhotoService, PrivateStorage],
})
export class PetPhotoModule {}
