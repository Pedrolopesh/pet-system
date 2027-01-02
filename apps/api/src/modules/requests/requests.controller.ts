import { Body, Controller, Delete, Get, HttpCode, Inject, Module, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import {
  can,
  confirmRequestSchema,
  ERROR_CODES,
  proposalSchema,
  type Queue,
  queueWithoutValues,
  type Quote,
  type QuoteOptions,
  quoteSchema,
  refuseSchema,
  registerPaymentSchema,
  type RequestView,
  requestWithoutValues,
  type TutorRequests,
} from '@petsystem/contracts';
import { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { Public } from '../../common/public.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AgendaModule } from '../agenda/agenda.controller.js';
import { CalendarModule } from '../calendar/calendar.module.js';
import { CapacityModule } from '../capacity/capacity.module.js';
import { NotificationsModule } from '../notifications/notifications.controller.js';
import { PackageBalanceModule } from '../packages/package-balance.module.js';
import { PortalModule } from '../portal/portal.module.js';
import { CurrentTutor, TutorGuard } from '../portal/tutor.guard.js';
import type { TutorClaims } from '../portal/tutor-auth.service.js';
import { RulesService } from '../rules/rules.service.js';
import { RequestEmails } from './request-emails.js';
import { RequestsService } from './requests.service.js';

const needClient = (t: TutorClaims): string => {
  if (!t.clientId)
    throw new AppError(409, 'VALIDATION_ERROR', 'Complete o cadastro antes de continuar');
  return t.clientId;
};

/** Portal do tutor: orçamento, pedido de reserva e "Minhas reservas". */
@Public()
@UseGuards(TutorGuard)
@Controller('tutor/reservas')
export class TutorRequestsController {
  constructor(@Inject(RequestsService) private readonly requests: RequestsService) {}

  @Get('opcoes')
  options(@CurrentTutor() t: TutorClaims): Promise<QuoteOptions> {
    return this.requests.options(t.shopId, needClient(t));
  }

  @Post('orcamento')
  @HttpCode(200)
  async quote(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(quoteSchema)) body: z.output<typeof quoteSchema>,
  ): Promise<Quote> {
    const q = await this.requests.quote(t.shopId, needClient(t), body);
    return {
      lines: q.lines,
      total: q.total,
      nights: q.nights,
      days: q.days,
      checks: q.checks,
      blocked: q.blocked,
      notes: q.notes,
      plan: q.plan ?? null,
    };
  }

  @Post('pedidos')
  send(
    @CurrentTutor() t: TutorClaims,
    @Body(new ZodValidationPipe(quoteSchema)) body: z.output<typeof quoteSchema>,
  ): Promise<RequestView> {
    return this.requests.send(t.shopId, needClient(t), body);
  }

  @Get('pedidos')
  list(@CurrentTutor() t: TutorClaims): Promise<TutorRequests> {
    return this.requests.tutorList(t.shopId, needClient(t));
  }

  @Post('pedidos/:id/aceitar')
  @HttpCode(200)
  accept(
    @CurrentTutor() t: TutorClaims,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestView> {
    return this.requests.tutorAccept(t.shopId, needClient(t), id);
  }

  @Post('pedidos/:id/recusar')
  @HttpCode(200)
  refuse(
    @CurrentTutor() t: TutorClaims,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestView> {
    return this.requests.tutorRefuse(t.shopId, needClient(t), id);
  }

  @Post('pedidos/:id/cancelar')
  @HttpCode(200)
  cancel(
    @CurrentTutor() t: TutorClaims,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestView> {
    return this.requests.tutorCancel(t.shopId, needClient(t), id);
  }
}

/** Painel da creche: fila de pedidos e respostas. */
@Controller('creche/pedidos')
export class CrechePedidosController {
  constructor(
    @Inject(RequestsService) private readonly requests: RequestsService,
    @Inject(RulesService) private readonly rules: RulesService,
  ) {}

  private hide(p: Principal, r: RequestView): RequestView {
    return can(p.role, 'manageShop') ? r : requestWithoutValues(r);
  }

  @Get()
  async queue(@CurrentPrincipal() p: Principal): Promise<Queue> {
    const q = await this.requests.queue(p.shopId);
    return can(p.role, 'manageShop') ? q : queueWithoutValues(q);
  }

  @Post(':id/confirmar')
  async confirm(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(confirmRequestSchema)) body: z.output<typeof confirmRequestSchema>,
  ): Promise<RequestView> {
    await this.rules.assertCanConfirm(p.shopId, p.role);
    return this.hide(
      p,
      await this.requests.confirm(
        p.shopId,
        id,
        { id: p.userId, allow: can(p.role, 'overbook') },
        body.overbook,
      ),
    );
  }

  @Post(':id/pagamento')
  async payment(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(registerPaymentSchema)) body: z.output<typeof registerPaymentSchema>,
  ): Promise<RequestView> {
    // Dinheiro: só dono e gerente, independentemente de quem pode confirmar pedido.
    if (!can(p.role, 'manageShop'))
      throw new AppError(403, ERROR_CODES.FORBIDDEN, 'Só o dono e o gerente registram pagamento.');
    return this.requests.registerPayment(p.shopId, id, p.userId, body);
  }

  /** Desfaz uma anotação de pagamento feita por engano; o comprovante volta a ficar livre. */
  @Delete(':id/pagamento')
  async undoPayment(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RequestView> {
    if (!can(p.role, 'manageShop'))
      throw new AppError(403, ERROR_CODES.FORBIDDEN, 'Só o dono e o gerente desfazem pagamento.');
    return this.requests.undoPayment(p.shopId, id);
  }

  @Post(':id/mudanca')
  async change(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(proposalSchema)) body: z.output<typeof proposalSchema>,
  ): Promise<RequestView> {
    await this.rules.assertCanConfirm(p.shopId, p.role);
    return this.hide(p, await this.requests.propose(p.shopId, id, body));
  }

  @Post(':id/recusar')
  async refuse(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(refuseSchema)) body: z.output<typeof refuseSchema>,
  ): Promise<RequestView> {
    await this.rules.assertCanConfirm(p.shopId, p.role);
    return this.hide(p, await this.requests.refuse(p.shopId, id, body.reason));
  }
}

@Module({
  imports: [
    AgendaModule,
    CalendarModule,
    CapacityModule,
    NotificationsModule,
    PackageBalanceModule,
    PortalModule,
  ],
  controllers: [TutorRequestsController, CrechePedidosController],
  providers: [RequestsService, RequestEmails, TutorGuard],
})
export class RequestsModule {}
