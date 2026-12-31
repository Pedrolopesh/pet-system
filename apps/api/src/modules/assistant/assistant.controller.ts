import { Body, Controller, Get, HttpCode, Inject, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { assistantMessageSchema,type AssistantThread } from '@petsystem/contracts';
import type { z } from 'zod';

import { Public } from '../../common/public.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentTutor, TutorGuard } from '../portal/tutor.guard.js';
import { type TutorClaims } from '../portal/tutor-auth.service.js';
import { AssistantService } from './assistant.service.js';

/** Atendimento com agente de IA no portal (PET-36): só tutor logado, sempre preso à loja do token. */
@Public()
@UseGuards(TutorGuard)
@Controller('tutor/assistant')
export class AssistantController {
  constructor(@Inject(AssistantService) private readonly assistant: AssistantService) {}

  @Get()
  thread(@CurrentTutor() t: TutorClaims): Promise<AssistantThread> {
    return this.assistant.thread(t);
  }

  /** Cada pergunta chama a API paga do provedor: teto por IP aqui e por tutor no serviço. */
  @Throttle({ default: { limit: () => Number(process.env.ASSISTANT_THROTTLE_LIMIT ?? 10), ttl: 60_000 } })
  @Post('messages')
  @HttpCode(200)
  ask(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(assistantMessageSchema)) body: z.infer<typeof assistantMessageSchema>,
  ): Promise<AssistantThread> {
    return this.assistant.ask(t, body.body);
  }
}
