import { createHash, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import {
  type Account,
  type BookingSettings,
  ERROR_CODES,
  type InviteLink,
  isGrantable,
  type PermissionGrant,
  type PermissionGrantCreate,
  type Shop,
  type ShopSettings,
  type TransportSettingsInput,
  type UserRole,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { defined } from '../../common/defined.js';
import type { Principal } from '../../common/jwt-auth.guard.js';
import { notFound } from '../../common/not-found.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PlansService } from './plans.service.js';
import { SHOP_SELECT, toShop } from './shop-view.js';

export const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');
const INVITE_DAYS = 7;

const demoReadOnly = (): AppError =>
  new AppError(403, ERROR_CODES.DEMO_READ_ONLY, 'Na loja de demonstração isso fica desligado');

const toGrant = (r: {
  id: string;
  userId: string;
  permission: string;
  createdAt: Date;
  user: { name: string };
}): PermissionGrant => ({
  id: r.id,
  userId: r.userId,
  userName: r.user.name,
  permission: r.permission as PermissionGrant['permission'],
  createdAt: r.createdAt.toISOString(),
});

@Injectable()
export class AccountService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PlansService) private readonly plans: PlansService,
    @Inject(Clock) private readonly clock: Clock,
  ) {}

  async get(shopId: string): Promise<Account> {
    const now = this.clock.now();
    const [shop, members, invites, professionals] = await Promise.all([
      this.prisma.shop.findUniqueOrThrow({ where: { id: shopId }, select: SHOP_SELECT }),
      this.prisma.user.findMany({
        where: { shopId },
        select: { id: true, name: true, email: true, role: true, lastLoginAt: true },
        orderBy: [{ role: 'asc' }, { name: 'asc' }],
      }),
      this.prisma.invite.findMany({
        where: { shopId, usedAt: null, expiresAt: { gt: now } },
        select: { id: true, role: true, expiresAt: true },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.employee.count({ where: { shopId, active: true } }),
    ]);
    return {
      shop: toShop(shop),
      members: members.map((m) => ({ ...m, lastLoginAt: m.lastLoginAt?.toISOString() ?? null })),
      invites: invites.map((i) => ({ ...i, expiresAt: i.expiresAt.toISOString() })),
      usage: { users: members.length, professionals },
    };
  }

  async updateShop(p: Principal, input: ShopSettings): Promise<Shop> {
    const { menuOverrides, ...rest } = input;
    if (menuOverrides && p.isDemo) throw demoReadOnly();
    const shop = await this.prisma.$transaction(async (tx) => {
      // PET-143: o menu chega como remendo (só as áreas que mudaram) e é juntado no banco, de uma vez,
      // para duas trocas seguidas ou dois aparelhos abertos não se sobrescreverem.
      if (menuOverrides && Object.keys(menuOverrides).length > 0) {
        await tx.$executeRaw`UPDATE shops SET menu_overrides = menu_overrides || ${JSON.stringify(menuOverrides)}::jsonb WHERE id = ${p.shopId}::uuid`;
      }
      return tx.shop.update({ where: { id: p.shopId }, data: defined(rest), select: SHOP_SELECT });
    });
    return toShop(shop);
  }

  /** Agendamento online: endereço público, liga/desliga e prazos. */
  async updateBooking(p: Principal, input: BookingSettings): Promise<Shop> {
    // Na demo o link é público e compartilhado: ninguém troca o endereço nem desliga.
    if (p.isDemo) throw demoReadOnly();
    try {
      const shop = await this.prisma.shop.update({
        where: { id: p.shopId },
        data: defined(input),
        select: SHOP_SELECT,
      });
      return toShop(shop);
    } catch (error) {
      if ((error as { code?: unknown }).code === 'P2002') {
        throw new AppError(
          409,
          ERROR_CODES.SLUG_TAKEN,
          'Esse endereço já está em uso por outra loja',
        );
      }
      throw error;
    }
  }

  /** Transporte por loja (PET-192): janelas, ritmo, aviso e quem muda a ordem. Na demo fica travado. */
  async updateTransport(p: Principal, input: TransportSettingsInput): Promise<Shop> {
    if (p.isDemo) throw demoReadOnly();
    const current = await this.prisma.shop.findUniqueOrThrow({
      where: { id: p.shopId },
      select: {
        transportPickupStart: true,
        transportPickupEnd: true,
        transportReturnStart: true,
        transportReturnEnd: true,
      },
    });
    const pickupStart = input.pickupStart ?? current.transportPickupStart;
    const pickupEnd = input.pickupEnd ?? current.transportPickupEnd;
    const returnStart = input.returnStart ?? current.transportReturnStart;
    const returnEnd = input.returnEnd ?? current.transportReturnEnd;
    if (pickupStart >= pickupEnd)
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'O fim da busca precisa ser depois do início');
    if (returnStart >= returnEnd)
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'O fim da entrega precisa ser depois do início');
    const shop = await this.prisma.shop.update({
      where: { id: p.shopId },
      data: {
        ...(input.pickupStart !== undefined ? { transportPickupStart: input.pickupStart } : {}),
        ...(input.pickupEnd !== undefined ? { transportPickupEnd: input.pickupEnd } : {}),
        ...(input.returnStart !== undefined ? { transportReturnStart: input.returnStart } : {}),
        ...(input.returnEnd !== undefined ? { transportReturnEnd: input.returnEnd } : {}),
        ...(input.minutesPerStop !== undefined ? { transportMinutesPerStop: input.minutesPerStop } : {}),
        ...(input.warnStops !== undefined ? { transportWarnStops: input.warnStops } : {}),
        ...(input.lateMinutes !== undefined ? { transportLateMinutes: input.lateMinutes } : {}),
        ...(input.orderRoles !== undefined ? { transportOrderRoles: input.orderRoles } : {}),
        ...(input.goEarly !== undefined ? { transportGoEarly: input.goEarly } : {}),
        ...(input.emailWithoutPush !== undefined
          ? { transportEmailWithoutPush: input.emailWithoutPush }
          : {}),
      },
      select: SHOP_SELECT,
    });
    return toShop(shop);
  }

  /** Troca de plano. A cobrança ainda não está ligada: aqui só muda o plano e os limites. */
  async changePlan(p: Principal, plan: 'basico' | 'pro'): Promise<Shop> {
    if (p.isDemo) throw demoReadOnly();
    if (plan === 'basico') {
      const [users, professionals] = await Promise.all([
        this.prisma.user.count({ where: { shopId: p.shopId } }),
        this.prisma.employee.count({ where: { shopId: p.shopId, active: true } }),
      ]);
      if (users > 2 || professionals > 3) {
        throw new AppError(
          409,
          ERROR_CODES.PLAN_LIMIT,
          'Para ir ao Básico, deixe no máximo 2 usuários e 3 profissionais ativos',
        );
      }
    }
    const shop = await this.prisma.shop.update({
      where: { id: p.shopId },
      data: { plan, trialEndsAt: null },
      select: SHOP_SELECT,
    });
    return toShop(shop);
  }

  /** Gera um link de convite. O token só aparece agora; no banco fica o hash. */
  async createInvite(p: Principal, role: Exclude<UserRole, 'dono'>): Promise<InviteLink> {
    if (p.isDemo) throw demoReadOnly();
    await this.plans.assertRoom(p.shopId, 'users');
    const token = randomBytes(24).toString('base64url');
    const invite = await this.prisma.invite.create({
      data: {
        shopId: p.shopId,
        role,
        tokenHash: sha256(token),
        expiresAt: new Date(this.clock.now().getTime() + INVITE_DAYS * 86_400_000),
      },
    });
    return { id: invite.id, role, token, expiresAt: invite.expiresAt.toISOString() };
  }

  async revokeInvite(p: Principal, id: string): Promise<void> {
    const { count } = await this.prisma.invite.deleteMany({
      where: { id, shopId: p.shopId, usedAt: null },
    });
    if (count !== 1) throw notFound('Convite');
  }

  async changeRole(p: Principal, userId: string, role: Exclude<UserRole, 'dono'>): Promise<void> {
    const member = await this.prisma.user.findFirst({ where: { id: userId, shopId: p.shopId } });
    if (!member) throw notFound('Pessoa');
    if (member.role === 'dono') {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'O papel do dono não pode ser trocado');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { role } });
  }

  /** Remove a pessoa da loja e encerra as sessões dela. O dono não pode ser removido. */
  async listPermissions(shopId: string): Promise<PermissionGrant[]> {
    const rows = await this.prisma.userPermission.findMany({
      where: { shopId },
      select: { id: true, userId: true, permission: true, createdAt: true, user: { select: { name: true } } },
      orderBy: { createdAt: 'asc' },
    });
    return rows.flatMap((r) => (isGrantable(r.permission) ? [toGrant(r)] : []));
  }

  /** Libera um item para um membro da loja. Repetir não duplica; liberar para o dono é recusado. */
  async grantPermission(p: Principal, input: PermissionGrantCreate): Promise<PermissionGrant> {
    if (p.isDemo) throw demoReadOnly();
    const member = await this.prisma.user.findFirst({
      where: { id: input.userId, shopId: p.shopId },
      select: { id: true, role: true },
    });
    if (!member) throw notFound('Pessoa');
    if (member.role === 'dono') {
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'O dono já pode tudo; não precisa de liberação',
      );
    }
    const row = await this.prisma.userPermission.upsert({
      where: { userId_permission: { userId: member.id, permission: input.permission } },
      create: { shopId: p.shopId, userId: member.id, permission: input.permission },
      update: {},
      select: { id: true, userId: true, permission: true, createdAt: true, user: { select: { name: true } } },
    });
    return toGrant(row);
  }

  async revokePermission(p: Principal, id: string): Promise<void> {
    if (p.isDemo) throw demoReadOnly();
    const { count } = await this.prisma.userPermission.deleteMany({
      where: { id, shopId: p.shopId },
    });
    if (count === 0) throw notFound('Liberação');
  }

  async removeMember(p: Principal, userId: string): Promise<void> {
    const member = await this.prisma.user.findFirst({ where: { id: userId, shopId: p.shopId } });
    if (!member) throw notFound('Pessoa');
    if (member.role === 'dono') {
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'O dono da loja não pode ser removido');
    }
    await this.prisma.user.delete({ where: { id: userId } });
  }
}
