import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  ASSISTANT_ERROR_TEXT,
  ASSISTANT_LIMIT_TEXT,
  ASSISTANT_LIMITS,
  type AssistantMessage,
  type AssistantThread,
  ERROR_CODES,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { localDay, startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TutorService } from '../portal/tutor.service.js';
import type { TutorClaims } from '../portal/tutor-auth.service.js';
import { assistantSystemPrompt, buildAssistantContext } from './assistant-context.js';
import { AssistantProvider, type ProviderTurn } from './assistant-provider.js';

const tooMany = (message: string): AppError => new AppError(429, ERROR_CODES.RATE_LIMITED, message);

/** Quantas mensagens anteriores seguem para o provedor (a conversa continua de onde parou). */
const HISTORY_TURNS = 20;
/** Quantas mensagens o tutor lê ao abrir a conversa. */
const THREAD_LIMIT = 200;

/**
 * Atendimento com agente de IA do tutor (PET-36). Só lê dados do tutor logado e da loja do token;
 * o provedor não tem ferramenta alguma, então não há como agendar, cancelar ou editar. O histórico
 * é por loja e por tutor: a equipe não tem rota para ele.
 */
@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);
  private readonly inFlight = new Set<string>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AssistantProvider) private readonly provider: AssistantProvider,
    @Inject(TutorService) private readonly tutor: TutorService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  private clientId(t: TutorClaims): string {
    // Sem cadastro não há pet nem agendamento: o portal pede o cadastro antes.
    if (!t.clientId) {
      throw new AppError(409, ERROR_CODES.VALIDATION_ERROR, 'Complete o cadastro antes de continuar');
    }
    return t.clientId;
  }

  private async history(shopId: string, clientId: string, take: number) {
    const rows = await this.prisma.assistantMessage.findMany({
      where: { shopId, clientId },
      orderBy: { seq: 'desc' },
      take,
      select: { id: true, role: true, body: true, createdAt: true },
    });
    return rows.reverse();
  }

  async thread(t: TutorClaims): Promise<AssistantThread> {
    const rows = await this.history(t.shopId, this.clientId(t), THREAD_LIMIT);
    return {
      available: this.provider.ready(),
      messages: rows.map(
        (m): AssistantMessage => ({
          id: m.id,
          role: m.role,
          body: m.body,
          createdAt: m.createdAt.toISOString(),
        }),
      ),
    };
  }

  /**
   * Pergunta e resposta só entram no histórico juntas, depois do provedor responder: se ele falhar,
   * o tutor vê o aviso amigável (503) e a conversa fica como estava.
   */
  async ask(t: TutorClaims, body: string): Promise<AssistantThread> {
    const clientId = this.clientId(t);
    // Uma pergunta por vez por tutor: sem isso uma rajada paralela passaria pelos tetos abaixo.
    const slot = `${t.shopId}:${clientId}`;
    if (this.inFlight.has(slot)) throw tooMany(ASSISTANT_LIMIT_TEXT.busy);
    this.inFlight.add(slot);
    try {
      await this.checkLimits(t.shopId, clientId);
      return await this.answer(t, clientId, body);
    } finally {
      this.inFlight.delete(slot);
    }
  }

  /** Tetos por minuto e por dia, contados no banco pelas perguntas já respondidas do tutor. */
  private async checkLimits(shopId: string, clientId: string): Promise<void> {
    const now = this.clock.now();
    const count = (from: Date) =>
      this.prisma.assistantMessage.count({
        where: { shopId, clientId, role: 'tutor', createdAt: { gte: from } },
      });
    const [minute, day] = await Promise.all([
      count(new Date(now.getTime() - 60_000)),
      count(startOfLocalDay(now, this.env.SHOP_TIMEZONE)),
    ]);
    if (day >= ASSISTANT_LIMITS.perDay) throw tooMany(ASSISTANT_LIMIT_TEXT.day);
    if (minute >= ASSISTANT_LIMITS.perMinute) throw tooMany(ASSISTANT_LIMIT_TEXT.minute);
  }

  private async answer(t: TutorClaims, clientId: string, body: string): Promise<AssistantThread> {
    const previous = await this.history(t.shopId, clientId, HISTORY_TURNS);
    const me = await this.tutor.me(t);
    const context = buildAssistantContext(
      me,
      this.env.ASSISTANT_CONTEXT_FIELDS,
      this.env.SHOP_TIMEZONE,
      localDay(this.clock.now(), this.env.SHOP_TIMEZONE),
    );
    const messages: ProviderTurn[] = [
      ...previous.map(
        (m): ProviderTurn => ({ role: m.role === 'tutor' ? 'user' : 'assistant', content: m.body }),
      ),
      { role: 'user', content: body },
    ];
    let answer: string;
    try {
      answer = (await this.provider.reply({ system: assistantSystemPrompt(context), messages })).slice(0, 4000);
    } catch (error) {
      // Só a causa técnica vai ao log: nunca a pergunta, a resposta nem os dados do tutor.
      this.logger.warn(`agente do portal indisponível: ${error instanceof Error ? error.message : 'erro'}`);
      throw new AppError(503, ERROR_CODES.ASSISTANT_UNAVAILABLE, ASSISTANT_ERROR_TEXT);
    }
    const now = this.clock.now();
    await this.prisma.$transaction([
      this.prisma.assistantMessage.create({
        data: { shopId: t.shopId, clientId, role: 'tutor', body, createdAt: now },
      }),
      this.prisma.assistantMessage.create({
        data: { shopId: t.shopId, clientId, role: 'assistente', body: answer, createdAt: now },
      }),
    ]);
    return this.thread(t);
  }
}
