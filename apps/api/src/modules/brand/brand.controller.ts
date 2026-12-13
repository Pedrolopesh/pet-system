import {
  Body,
  Controller,
  Delete,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  brandColorInputSchema,
  type BrandImageKind,
  brandImageKindSchema,
  type Shop,
} from '@petsystem/contracts';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { BrandService, type UploadedImage } from './brand.service.js';
import { BrandUploadInterceptor } from './brand-upload.interceptor.js';

/**
 * Marca da loja. Todas as rotas exigem editBrand (no começo, só o dono). A permissão é conferida
 * pelo guard antes do envio ser lido.
 */
@Controller('account/brand')
@RequiresPermission('editBrand')
export class BrandController {
  constructor(@Inject(BrandService) private readonly brand: BrandService) {}

  @Patch('color')
  color(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(brandColorInputSchema)) body: z.infer<typeof brandColorInputSchema>,
  ): Promise<Shop> {
    return this.brand.updateColor(p, body.brandColor);
  }

  /** Envio do logo ou da capa (multipart, campo "file"). */
  @Post(':kind')
  @HttpCode(200)
  @UseInterceptors(BrandUploadInterceptor)
  upload(
    @CurrentPrincipal() p: Principal,
    @Param('kind', new ZodValidationPipe(brandImageKindSchema)) kind: BrandImageKind,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<Shop> {
    return this.brand.uploadImage(p, kind, file);
  }

  @Delete(':kind')
  remove(
    @CurrentPrincipal() p: Principal,
    @Param('kind', new ZodValidationPipe(brandImageKindSchema)) kind: BrandImageKind,
  ): Promise<Shop> {
    return this.brand.removeImage(p, kind);
  }
}
