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
} from '@nestjs/common';
import {
  type Account,
  bookingSettingsSchema,
  inviteCreateSchema,
  type InviteLink,
  memberRoleSchema,
  type PermissionGrant,
  permissionGrantCreateSchema,
  planChangeSchema,
  type Shop,
  shopSettingsSchema,
  transportSettingsSchema,
} from '@petsystem/contracts';
import { z } from 'zod';

import type { Principal } from '../../common/jwt-auth.guard.js';
import { RequiresPermission } from '../../common/permission.decorator.js';
import { CurrentPrincipal } from '../../common/principal.decorator.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AccountService } from './account.service.js';

@Controller('account')
export class AccountController {
  constructor(@Inject(AccountService) private readonly account: AccountService) {}

  @Get()
  get(@CurrentPrincipal() p: Principal): Promise<Account> {
    return this.account.get(p.shopId);
  }

  @Patch('shop')
  @RequiresPermission('manageShop')
  updateShop(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(shopSettingsSchema)) body: z.infer<typeof shopSettingsSchema>,
  ): Promise<Shop> {
    return this.account.updateShop(p, body);
  }

  @Patch('booking')
  @RequiresPermission('manageShop')
  updateBooking(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(bookingSettingsSchema)) body: z.infer<typeof bookingSettingsSchema>,
  ): Promise<Shop> {
    return this.account.updateBooking(p, body);
  }

  @Patch('transport')
  @RequiresPermission('manageShop')
  updateTransport(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(transportSettingsSchema))
    body: z.infer<typeof transportSettingsSchema>,
  ): Promise<Shop> {
    return this.account.updateTransport(p, body);
  }

  @Post('plan')
  @HttpCode(200)
  @RequiresPermission('manageAccount')
  changePlan(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(planChangeSchema)) body: z.infer<typeof planChangeSchema>,
  ): Promise<Shop> {
    return this.account.changePlan(p, body.plan);
  }

  @Post('invites')
  @RequiresPermission('manageAccount')
  invite(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(inviteCreateSchema)) body: z.infer<typeof inviteCreateSchema>,
  ): Promise<InviteLink> {
    return this.account.createInvite(p, body.role);
  }

  @Delete('invites/:id')
  @HttpCode(204)
  @RequiresPermission('manageAccount')
  revokeInvite(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.account.revokeInvite(p, id);
  }

  @Patch('members/:id')
  @HttpCode(204)
  @RequiresPermission('manageAccount')
  changeRole(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(memberRoleSchema)) body: z.infer<typeof memberRoleSchema>,
  ): Promise<void> {
    return this.account.changeRole(p, id, body.role);
  }

  @Get('permissions')
  @RequiresPermission('manageAccount')
  listPermissions(@CurrentPrincipal() p: Principal): Promise<PermissionGrant[]> {
    return this.account.listPermissions(p.shopId);
  }

  @Post('permissions')
  @HttpCode(200)
  @RequiresPermission('manageAccount')
  grantPermission(
    @CurrentPrincipal() p: Principal,
    @Body(new ZodValidationPipe(permissionGrantCreateSchema))
    body: z.infer<typeof permissionGrantCreateSchema>,
  ): Promise<PermissionGrant> {
    return this.account.grantPermission(p, body);
  }

  @Delete('permissions/:id')
  @HttpCode(204)
  @RequiresPermission('manageAccount')
  revokePermission(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.account.revokePermission(p, id);
  }

  @Delete('members/:id')
  @HttpCode(204)
  @RequiresPermission('manageAccount')
  removeMember(
    @CurrentPrincipal() p: Principal,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.account.removeMember(p, id);
  }
}
