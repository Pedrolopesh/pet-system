import { unlink } from 'node:fs/promises';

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
  Put,
  Query,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import {
  type DiaryMedia,
  diaryPetQuerySchema,
  type DiaryPost,
  diaryPostInputSchema,
  type DiarySettings,
  type DiaryUntagResult,
  type TranscriptEditInput,
  transcriptEditInputSchema,
  type TranscriptionSettingInput,
  transcriptionSettingInputSchema,
  type TranscriptionSettings,
} from '@petsystem/contracts';
import { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { DiaryService, type UploadedMedia } from './diary.service.js';
import { DiaryUploadInterceptor, invalidMedia } from './diary-upload.interceptor.js';

/** petIds chega como lista JSON ou como o campo repetido do formulário. */
export function parsePetIds(raw: unknown): unknown {
  if (Array.isArray(raw)) return raw;
  if (typeof raw !== 'string') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [parsed];
  } catch {
    return raw.split(',').map((s) => s.trim());
  }
}

/**
 * Diário de fotos e vídeos. Qualquer funcionário da creche sobe e apaga: não há permissão extra,
 * só o login da loja. O que o tutor vê está em /tutor/diary.
 */
@Controller('diary')
export class DiaryController {
  constructor(@Inject(DiaryService) private readonly diary: DiaryService) {}

  @Get('settings')
  settings(@CurrentPrincipal() p: Principal): Promise<DiarySettings> {
    return this.diary.settings(p.shopId);
  }

  @Get()
  list(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(diaryPetQuerySchema)) q: z.infer<typeof diaryPetQuerySchema>,
  ): Promise<DiaryPost[]> {
    return this.diary.list(p.shopId, q.petId);
  }

  /** Sobe o post: arquivos no campo "files", pets em "petIds" e legenda opcional em "caption". */
  @Post()
  @UseInterceptors(DiaryUploadInterceptor)
  async create(
    @CurrentPrincipal() p: Principal,
    @UploadedFiles() files: { files?: UploadedMedia[]; audio?: UploadedMedia[] } | undefined,
    @Body() body: Record<string, unknown>,
  ): Promise<DiaryPost> {
    const audio = files?.audio?.[0] ?? null;
    const uploaded = [...(files?.files ?? []), ...(audio ? [audio] : [])];
    const parsed = diaryPostInputSchema.safeParse({
      petIds: parsePetIds(body.petIds),
      caption: typeof body.caption === 'string' ? body.caption : '',
      moment: typeof body.moment === 'string' && body.moment !== '' ? body.moment : null,
    });
    if (!parsed.success) {
      await Promise.all(uploaded.map((f) => unlink(f.path).catch(() => undefined)));
      throw invalidMedia(parsed.error.issues[0]?.message ?? 'Dados inválidos');
    }
    return this.diary.create(
      p,
      files?.files ?? [],
      parsed.data.petIds,
      parsed.data.caption,
      parsed.data.moment,
      audio,
    );
  }

  /** Liga ou desliga a transcrição dos áudios desta creche (PET-234). Só o dono. */
  @Put('transcription')
  @RequiresPermission('manageTranscription')
  setTranscription(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(transcriptionSettingInputSchema)) body: TranscriptionSettingInput,
  ): Promise<TranscriptionSettings> {
    return this.diary.setTranscription(p, body.enabled);
  }

  /** A equipe corrige o texto transcrito de um áudio. */
  @Patch('media/:mediaId/transcript')
  editTranscript(
    @CurrentPrincipal() p: Principal,
    @Param('mediaId', ParseUUIDPipe) mediaId: string,
    @Body(new ZodValidationPipe(transcriptEditInputSchema)) body: TranscriptEditInput,
  ): Promise<DiaryMedia> {
    return this.diary.editTranscript(p, mediaId, body.transcript);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.diary.deletePost(p, id);
  }

  /** Tira um pet do post. Com o último pet, o post e os arquivos saem. */
  @Delete(':id/pets/:petId')
  removePet(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('petId', ParseUUIDPipe) petId: string,
  ): Promise<DiaryUntagResult> {
    return this.diary.removePet(p, id, petId);
  }
}
