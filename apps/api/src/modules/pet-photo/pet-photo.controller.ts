import {
  Controller,
  Inject,
  Param,
  ParseUUIDPipe,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import type { Pet } from '@petsystem/contracts';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { PetPhotoService } from './pet-photo.service.js';
import { PetPhotoUploadInterceptor } from './pet-photo-upload.interceptor.js';

/**
 * Foto do pet pelo painel. Qualquer funcionário da creche envia e troca (sem permissão extra,
 * só o login da loja, como no diário). A loja vem do token; o pet de outra loja dá 404.
 */
@Controller('pets')
export class PetPhotoController {
  constructor(@Inject(PetPhotoService) private readonly photos: PetPhotoService) {}

  @Put(':petId/photo')
  @UseInterceptors(PetPhotoUploadInterceptor)
  upload(
    @CurrentPrincipal() p: Principal,
    @Param('petId', ParseUUIDPipe) petId: string,
    @UploadedFile() file: { buffer: Buffer } | undefined,
  ): Promise<Pet> {
    return this.photos.upload({ shopId: p.shopId }, petId, file?.buffer);
  }
}
