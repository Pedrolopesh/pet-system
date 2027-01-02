import { Module } from '@nestjs/common';

import { ENV, type Env } from '../../config/env.js';
import { PetPhotoController } from './pet-photo.controller.js';
import { PetPhotoService } from './pet-photo.service.js';
import { PetPhotoUploadInterceptor } from './pet-photo-upload.interceptor.js';
import { PrivateStorage, privateStorageFor } from './private-storage.js';

@Module({
  controllers: [PetPhotoController],
  providers: [
    PetPhotoService,
    PetPhotoUploadInterceptor,
    { provide: PrivateStorage, inject: [ENV], useFactory: (env: Env) => privateStorageFor(env) },
  ],
  // O portal, a lista de clientes e a manutenção usam o mesmo serviço.
  exports: [PetPhotoService, PrivateStorage],
})
export class PetPhotoModule {}
