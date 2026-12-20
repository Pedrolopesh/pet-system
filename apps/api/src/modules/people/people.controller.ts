import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  type Client,
  type ClientDetail,
  clientInputSchema,
  clientRemoveQuerySchema,
  type ClientSupportCount,
  type Employee,
  employeeInputSchema,
  searchSchema,
} from '@petsystem/contracts';
import { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { ClientsService } from './clients.service.js';
import { EmployeesService } from './employees.service.js';

@Controller('clients')
export class ClientsController {
  constructor(@Inject(ClientsService) private readonly clients: ClientsService) {}

  @Get()
  list(
    @CurrentPrincipal() p: Principal,
    @Query(new ZodValidationPipe(searchSchema)) query: z.infer<typeof searchSchema>,
  ): Promise<Client[]> {
    return this.clients.list(p.shopId, query.q);
  }

  @Get(':id')
  get(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ClientDetail> {
    return this.clients.get(p.shopId, id);
  }

  @Post()
  create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(clientInputSchema)) body: z.infer<typeof clientInputSchema>,
  ): Promise<Client> {
    return this.clients.create(p.shopId, body);
  }

  @Put(':id')
  update(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(clientInputSchema)) body: z.infer<typeof clientInputSchema>,
  ): Promise<Client> {
    return this.clients.update(p.shopId, id, body);
  }

  /** Quantas conversas de atendimento a conta tem: a confirmação de exclusão mostra a contagem. */
  @Get(':id/support-count')
  supportCount(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ClientSupportCount> {
    return this.clients.conversationCount(p.shopId, id).then((conversations) => ({ conversations }));
  }

  /** Apagar cliente com conversas no atendimento exige `confirm=true` (o painel mostra a contagem). */
  @Delete(':id')
  @HttpCode(204)
  remove(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(clientRemoveQuerySchema)) query: z.infer<
      typeof clientRemoveQuerySchema
    >,
  ): Promise<void> {
    return this.clients.remove(p.shopId, id, query.confirm === 'true');
  }
}

@Controller('employees')
export class EmployeesController {
  constructor(@Inject(EmployeesService) private readonly employees: EmployeesService) {}

  @Get()
  list(@CurrentPrincipal() p: Principal): Promise<Employee[]> {
    return this.employees.list(p.shopId);
  }

  @Post()
  @RequiresPermission('manageShop')
  create(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(employeeInputSchema)) body: z.infer<typeof employeeInputSchema>,
  ): Promise<Employee> {
    return this.employees.create(p.shopId, body);
  }

  @Put(':id')
  @RequiresPermission('manageShop')
  update(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(employeeInputSchema)) body: z.infer<typeof employeeInputSchema>,
  ): Promise<Employee> {
    return this.employees.update(p.shopId, id, body);
  }
}
