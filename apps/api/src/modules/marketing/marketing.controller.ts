import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import {
  type MarketingList,
  type MarketingPhotoPolicy,
  type MarketingPost,
  marketingPostCreateSchema,
  marketingPostUpdateSchema,
  type MarketingSchedule,
  marketingScheduleSchema,
} from '@petsystem/contracts';
import type { Response } from 'express';
import type { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { type UploadedImage } from '../brand/brand.service.js';
import { MarketingService } from './marketing.service.js';
import { MarketingUploadInterceptor } from './marketing-upload.interceptor.js';

/**
 * Marketing (PET-16): montar, editar, exportar, marcar como publicado e agendar posts.
 *
 * Permissões: montar, editar, ver e exportar valem para qualquer pessoa logada da loja (o
 * atendente monta e exporta); publicar, marcar como publicado e agendar exigem dono ou
 * gerente (`publishMarketing`, o mesmo grupo do `manageShop`). Sem login, o guard global
 * responde 401 em tudo.
 */
@Controller('marketing/posts')
export class MarketingController {
  constructor(@Inject(MarketingService) private readonly marketing: MarketingService) {}

  @Get()
  list(@CurrentPrincipal() p: Principal): Promise<MarketingList> {
    return this.marketing.list(p);
  }

  /** Se o upload de foto está ligado (bucket de mídia do PET-12) e qual a pasta permitida. */
  @Get('photo-policy')
  photoPolicy(@CurrentPrincipal() p: Principal): MarketingPhotoPolicy {
    return this.marketing.photoPolicy(p.shopId);
  }

  @Post()
  create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(marketingPostCreateSchema))
    body: z.infer<typeof marketingPostCreateSchema>,
  ): Promise<MarketingPost> {
    return this.marketing.create(p, body);
  }

  @Patch(':id')
  update(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(marketingPostUpdateSchema))
    body: z.infer<typeof marketingPostUpdateSchema>,
  ): Promise<MarketingPost> {
    return this.marketing.update(p, id, body);
  }

  /** Gera (ou refaz) a arte do post com a marca da creche. */
  @Post(':id/render')
  @HttpCode(200)
  render(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MarketingPost> {
    return this.marketing.render(p, id);
  }

  /** A foto opcional do post (multipart, campo "file"). Vai para o bucket; o banco guarda a URL. */
  @Post(':id/photo')
  @HttpCode(200)
  @UseInterceptors(MarketingUploadInterceptor)
  photo(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImage | undefined,
  ): Promise<MarketingPost> {
    return this.marketing.attachPhoto(p, id, file);
  }

  /** A foto sai do post (o arquivo fica no bucket até a limpeza; o post segue sem foto). */
  @Delete(':id/photo')
  removePhoto(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MarketingPost> {
    return this.marketing.removePhoto(p, id);
  }

  /**
   * Exportação: a creche baixa a imagem e copia a legenda para postar no Instagram. A imagem
   * sai em PNG (`Content-Disposition: attachment`), gerada na hora com a marca atual da creche.
   */
  @Get(':id/export')
  async exportPost(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ): Promise<void> {
    const exported = await this.marketing.exportPost(p, id);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Content-Disposition', `attachment; filename="post-${id}.png"`);
    res.setHeader('Content-Length', String(exported.art.length));
    // A legenda viaja em cabeçalho codificado (base64): cabeçalho HTTP só leva ASCII.
    res.setHeader('X-Marketing-Caption', Buffer.from(exported.caption, 'utf8').toString('base64'));
    res.setHeader('X-Marketing-Consent', Buffer.from(exported.consentNote, 'utf8').toString('base64'));
    res.end(exported.art);
  }

  /** Marcar como publicado: registra a data (dono ou gerente). */
  @Post(':id/published')
  @HttpCode(200)
  @RequiresPermission('publishMarketing')
  markPublished(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MarketingPost> {
    return this.marketing.markPublished(p, id);
  }

  /** Agendar: confirmar o preview com hora (dono ou gerente). */
  @Post(':id/schedule')
  @HttpCode(200)
  @RequiresPermission('publishMarketing')
  schedule(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(marketingScheduleSchema)) body: MarketingSchedule,
  ): Promise<MarketingPost> {
    return this.marketing.schedule(p, id, body);
  }
}