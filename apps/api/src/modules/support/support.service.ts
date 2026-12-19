import { Inject, Injectable } from '@nestjs/common';
import {
  AGENT_REPLY_LIMITS,
  brl,
  LABELS,
  SUPPORT_ACK_TEXT,
  type SupportConversation,
  type SupportMessage,
  supportReplySchema,
  type SupportThread,
  tutorSupportMessageSchema,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { TutorClaims } from '../portal/tutor-auth.service.js';
import { agentConfigured, SupportAgent } from './support-agent.js';

type TutorSendInput = z.infer<typeof tutorSupportMessageSchema>;
type ReplyInput = z.infer<typeof supportReplySchema>;

type MessageRow = {
  id: string;
  sender: SupportMessage['sender'];
  body: string;
  needsReply: boolean;
  createdAt: Date;
};

const toMessage = (m: MessageRow): SupportMessage => ({
  id: m.id,
  sender: m.sender,
  body: m.body,
  createdAt: m.createdAt.toISOString(),
  needsReply: m.needsReply,
});

/**
 * Atendimento "Fale com a creche" (PET-14): a conversa fica presa à loja (o gestor só vê e responde
 * as conversas dos tutores dela) e o agente só afirma dado cadastrado da própria creche. O que
 * passa do teto recebe acuse sem chamar o modelo; fora do cadastro o adaptador devolve null e o
 * tutor recebe o acuse fixo, com a mensagem na fila do gestor.
 */
@Injectable()
export class SupportService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SupportAgent) private readonly agent: SupportAgent,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  /** O dado cadastrado que o agente pode afirmar, lido na hora (nunca cacheado): serviços com preço. */
  private async facts(shopId: string): Promise<{ shopName: string; lines: string[] }> {
    const [shop, services] = await Promise.all([
      this.prisma.shop.findUniqueOrThrow({
        where: { id: shopId },
        select: { name: true, transportSeats: true },
      }),
      this.prisma.product.findMany({
        where: { shopId, category: 'servico' },
        orderBy: { name: 'asc' },
        select: { name: true, price: true, billingType: true, serviceLine: true, packageDays: true },
      }),
    ]);
    const lines = services.map(
      (s) =>
        `${s.name}: ${brl(s.price)} (${LABELS.billingType[s.billingType]},` +
        ` linha ${LABELS.serviceLine[s.serviceLine]}` +
        (s.packageDays ? `, pacote de ${s.packageDays} diárias` : '') +
        ')',
    );
    lines.push(
      shop.transportSeats === null
        ? 'Transporte: lugares por dia sem limite.'
        : `Transporte: ${shop.transportSeats} lugares por dia.`,
    );
    return { shopName: shop.name, lines };
  }

  /** Respostas do agente hoje (fuso da loja): as do tutor na conversa e as da creche no total. */
  private async repliesToday(
    shopId: string,
    conversationId: string,
  ): Promise<{ tutor: number; shop: number }> {
    const from = startOfLocalDay(this.clock.now(), this.env.SHOP_TIMEZONE);
    const [tutor, shop] = await Promise.all([
      this.prisma.supportMessage.count({
        where: { conversationId, sender: 'agente', kind: 'resposta', createdAt: { gte: from } },
      }),
      this.prisma.supportMessage.count({
        where: { shopId, sender: 'agente', kind: 'resposta', createdAt: { gte: from } },
      }),
    ]);
    return { tutor, shop };
  }

  /** A conversa do tutor com a creche no canal do portal: uma por e-mail, por loja. */
  private open(claims: TutorClaims, at: Date) {
    return this.prisma.supportConversation.upsert({
      where: {
        shopId_tutorEmail_canal: { shopId: claims.shopId, tutorEmail: claims.email, canal: 'portal' },
      },
      create: {
        shopId: claims.shopId,
        clientId: claims.clientId,
        tutorEmail: claims.email,
        canal: 'portal',
        lastMessageAt: at,
      },
      update: claims.clientId ? { clientId: claims.clientId } : {},
    });
  }

  private async messages(conversationId: string): Promise<SupportMessage[]> {
    // A ordem é a sequência de inserção (`seq`), não a data: `created_at` pode empatar e a
    // resposta do agente nunca pode vir antes da pergunta do tutor.
    const rows = await this.prisma.supportMessage.findMany({
      where: { conversationId },
      orderBy: { seq: 'asc' },
      take: 200,
      select: { id: true, sender: true, body: true, needsReply: true, createdAt: true },
    });
    return rows.map(toMessage);
  }

  /** O tutor lê a própria conversa no portal. */
  async tutorThread(claims: TutorClaims) {
    const conversation = await this.prisma.supportConversation.findFirst({
      where: { shopId: claims.shopId, tutorEmail: claims.email, canal: 'portal' },
      select: { id: true, canal: true },
    });
    if (!conversation) return { id: '', channel: 'portal' as const, messages: [] };
    return {
      id: conversation.id,
      channel: conversation.canal,
      messages: await this.messages(conversation.id),
    };
  }

  /**
   * O tutor manda uma mensagem. Ela entra na fila (needsReply); o agente responde se estiver dentro
   * do teto e souber responder com dado cadastrado. Teto batido: acuse sem chamar o modelo.
   */
  async tutorSend(claims: TutorClaims, input: TutorSendInput) {
    const now = this.clock.now();
    const conversation = await this.open(claims, now);
    const tutorMessage = await this.prisma.supportMessage.create({
      data: {
        conversationId: conversation.id,
        shopId: claims.shopId,
        sender: 'tutor',
        kind: 'mensagem',
        body: input.body,
        needsReply: true,
        createdAt: now,
      },
      select: { id: true },
    });
    await this.prisma.supportConversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: now },
    });

    // Sem chave de modelo o agente é pulado: nem o modelo é chamado, nem os dados são lidos.
    const today = await this.repliesToday(claims.shopId, conversation.id);
    if (
      agentConfigured(this.env) &&
      today.tutor < AGENT_REPLY_LIMITS.perTutorPerDay &&
      today.shop < AGENT_REPLY_LIMITS.perShopPerDay
    ) {
      const { shopName, lines } = await this.facts(claims.shopId);
      const answer = await this.agent.reply({ shopName, facts: lines, message: input.body });
      if (answer) {
        await this.create(conversation.id, claims.shopId, 'agente', 'resposta', answer, false, now);
        // O agente resolveu esta mensagem: ela sai da fila do gestor.
        await this.prisma.supportMessage.update({
          where: { id: tutorMessage.id },
          data: { needsReply: false },
        });
        return this.tutorThread(claims);
      }
    }
    await this.ack(conversation.id, claims.shopId, this.clock.now());
    return this.tutorThread(claims);
  }

  /** O acuse fixo do agente: a fila é a mensagem do tutor, que fica com needsReply. */
  private async ack(
    conversationId: string,
    shopId: string,
    at: Date,
  ): Promise<void> {
    await this.create(conversationId, shopId, 'agente', 'acuse', SUPPORT_ACK_TEXT, false, at);
    await this.prisma.supportConversation.update({
      where: { id: conversationId },
      data: { lastMessageAt: at },
    });
  }

  private async create(
    conversationId: string,
    shopId: string,
    sender: SupportMessage['sender'],
    kind: 'mensagem' | 'resposta' | 'acuse',
    body: string,
    needsReply: boolean,
    at: Date,
  ): Promise<void> {
    await this.prisma.supportMessage.create({
      data: { conversationId, shopId, sender, kind, body: body.slice(0, 2000), needsReply, createdAt: at },
    });
  }

  // ---- Painel da creche: dono e gerente (manageShop) ----

  /** A caixa de entrada: conversas da loja, mais recentes primeiro, com o que espera resposta. */
  async list(shopId: string): Promise<SupportConversation[]> {
    const rows = await this.prisma.supportConversation.findMany({
      where: { shopId },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
      select: {
        id: true,
        canal: true,
        tutorEmail: true,
        lastMessageAt: true,
        client: { select: { name: true } },
        _count: { select: { messages: { where: { sender: 'tutor', needsReply: true } } } },
      },
    });
    const lasts = await Promise.all(
      rows.map((r) =>
        this.prisma.supportMessage.findFirst({
          where: { conversationId: r.id },
          orderBy: { seq: 'desc' },
          select: { sender: true, body: true, createdAt: true },
        }),
      ),
    );
    return rows.map((r, i) => {
      const last = lasts[i];
      return {
        id: r.id,
        channel: r.canal,
        clientName: r.client?.name ?? null,
        tutorEmail: r.tutorEmail,
        lastMessageAt: r.lastMessageAt.toISOString(),
        pending: r._count.messages,
        lastMessage: last
          ? {
              sender: last.sender,
              body: last.body,
              createdAt: last.createdAt.toISOString(),
            }
          : null,
      };
    });
  }

  /** A conversa aberta no painel, com todas as mensagens. */
  async thread(shopId: string, id: string): Promise<SupportThread> {
    const row = await this.prisma.supportConversation.findFirst({
      where: { id, shopId },
      select: {
        id: true,
        canal: true,
        tutorEmail: true,
        lastMessageAt: true,
        client: { select: { name: true } },
        _count: { select: { messages: { where: { sender: 'tutor', needsReply: true } } } },
      },
    });
    if (!row) throw notFound('Conversa');
    return {
      id: row.id,
      channel: row.canal,
      clientName: row.client?.name ?? null,
      tutorEmail: row.tutorEmail,
      lastMessageAt: row.lastMessageAt.toISOString(),
      pending: row._count.messages,
      lastMessage: null,
      messages: await this.messages(row.id),
    };
  }

  /**
   * O dono ou o gerente responde. A resposta sai como "creche" e resolve a fila: as mensagens do
   * tutor que esperavam resposta deixam de estar pendentes (o pendente some ao ser aprovado).
   */
  async reply(shopId: string, id: string, input: ReplyInput): Promise<SupportThread> {
    const conversation = await this.prisma.supportConversation.findFirst({
      where: { id, shopId },
      select: { id: true },
    });
    if (!conversation) throw notFound('Conversa');
    const now = this.clock.now();
    await this.prisma.$transaction([
      this.prisma.supportMessage.create({
        data: {
          conversationId: conversation.id,
          shopId,
          sender: 'creche',
          kind: 'resposta',
          body: input.body,
          needsReply: false,
          createdAt: now,
        },
      }),
      this.prisma.supportMessage.updateMany({
        where: { conversationId: conversation.id, needsReply: true },
        data: { needsReply: false },
      }),
      this.prisma.supportConversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: now },
      }),
    ]);
    return this.thread(shopId, id);
  }

  /** Quantas conversas a conta do tutor tem (a confirmação de exclusão no painel usa a contagem). */
  async countForClient(clientId: string): Promise<number> {
    return this.prisma.supportConversation.count({ where: { clientId } });
  }
}