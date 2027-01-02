import { createHash, randomInt, timingSafeEqual } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  type DriverInvite,
  type DriverInviteInput,
  type DriverListItem,
  type DriverRouteToday,
  type DriverSession,
  ERROR_CODES,
  maskPhone,
} from '@petsystem/contracts';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { localDay } from '../../common/time.js';
import { localDayStart } from '../transport/transport.rules.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { TransportService } from '../transport/transport.service.js';

const CODE_TTL_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_WINDOW = 3;
const CODE_WINDOW_MS = 15 * 60_000;
export const DRIVER_AUDIENCE = 'petsystem-driver';
export const DRIVER_TTL_SECONDS = 7 * 86_400;

const hash = (driverId: string, code: string): string =>
  createHash('sha256').update(`${driverId}:${code}`).digest('hex');

const invalidCode = (): AppError =>
  new AppError(401, ERROR_CODES.INVALID_CODE, 'Código inválido ou vencido. Peça um novo.');

export type DriverClaims = { shopId: string; driverId: string; day: string };

/**
 * Convite e login do motorista (PET-208): o dono gera um código de 6 dígitos para o telefone e o
 * motorista entra só com telefone e código. A sessão tem audiência própria e só abre a rota do dia.
 * O motorista fica fora de `users`: não conta no limite do plano nem aparece em Pessoas com acesso.
 */
@Injectable()
export class DriverAuthService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(TransportService) private readonly transport: TransportService,
  ) {}

  /** Cadastra (ou reaproveita) o motorista da loja e gera um código novo, invalidando o anterior. */
  async invite(shopId: string, input: DriverInviteInput): Promise<DriverInvite> {
    const now = this.clock.now();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = new Date(now.getTime() + CODE_TTL_MS);
    const routeDay = localDay(now, this.env.SHOP_TIMEZONE);
    const driver = await this.prisma.$transaction(async (tx) => {
      const found = await tx.driver.upsert({
        where: { shopId_phone: { shopId, phone: input.phone } },
        create: { shopId, name: input.name, phone: input.phone },
        update: { name: input.name },
      });
      const recent = await tx.driverLoginCode.count({
        where: { driverId: found.id, createdAt: { gt: new Date(now.getTime() - CODE_WINDOW_MS) } },
      });
      if (recent >= MAX_CODES_PER_WINDOW) {
        throw new AppError(
          429,
          ERROR_CODES.CODE_LIMIT,
          'Já foram gerados 3 códigos para este telefone nos últimos 15 minutos. Use o último ou espere um pouco para pedir outro.',
        );
      }
      await tx.driverLoginCode.updateMany({
        where: { driverId: found.id, usedAt: null, invalidatedAt: null },
        data: { invalidatedAt: now },
      });
      await tx.driverLoginCode.create({
        data: {
          shopId,
          driverId: found.id,
          codeHash: hash(found.id, code),
          expiresAt,
          routeDay,
          createdAt: now,
        },
      });
      return found;
    });
    return {
      driverId: driver.id,
      name: driver.name,
      phoneMasked: maskPhone(driver.phone),
      phone: driver.phone,
      code,
      expiresAt: expiresAt.toISOString(),
      expiresInSeconds: CODE_TTL_MS / 1000,
    };
  }

  /** "Mandar um código novo" para um motorista já cadastrado da loja: invalida o código anterior. */
  async reissue(shopId: string, driverId: string): Promise<DriverInvite> {
    const driver = await this.prisma.driver.findFirst({
      where: { id: driverId, shopId },
      select: { name: true, phone: true },
    });
    if (!driver) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Motorista não encontrado');
    return this.invite(shopId, driver);
  }

  /** Motoristas da loja para a tela Equipe; telefone sempre mascarado. */
  async list(shopId: string): Promise<DriverListItem[]> {
    const rows = await this.prisma.driver.findMany({
      where: { shopId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        phone: true,
        codes: { where: { usedAt: { not: null } }, select: { id: true }, take: 1 },
      },
    });
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      phoneMasked: maskPhone(r.phone),
      state: r.codes.length > 0 ? 'ativo' : 'convite_enviado',
    }));
  }

  /** Rota de hoje (PET-196): ida e volta, com a previsão refeita a cada leitura. */
  async routeToday(claims: DriverClaims): Promise<DriverRouteToday> {
    const driver = await this.prisma.driver.findFirstOrThrow({
      where: { id: claims.driverId, shopId: claims.shopId },
      select: { name: true },
    });
    const day = localDay(this.clock.now(), this.env.SHOP_TIMEZONE);
    const [ida, volta] = await Promise.all([
      this.transport.getRoute(claims.shopId, day, 'ida'),
      this.transport.getRoute(claims.shopId, day, 'volta'),
    ]);
    return { day, driverName: driver.name, goEarly: ida.settings.goEarly, ida, volta };
  }

  async verify(slug: string, phone: string, code: string): Promise<DriverSession> {
    const now = this.clock.now();
    const shop = await this.prisma.shop.findUnique({
      where: { slug: slug.toLowerCase() },
      select: { id: true },
    });
    if (!shop) throw new AppError(404, ERROR_CODES.NOT_FOUND, 'Loja não encontrada');
    const driver = await this.prisma.driver.findUnique({
      where: { shopId_phone: { shopId: shop.id, phone } },
    });
    if (!driver) throw invalidCode();
    const stored = await this.prisma.driverLoginCode.findFirst({
      where: {
        shopId: shop.id,
        driverId: driver.id,
        usedAt: null,
        invalidatedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!stored) throw invalidCode();
    if (stored.routeDay && stored.routeDay !== localDay(now, this.env.SHOP_TIMEZONE)) throw invalidCode();
    // Conta a tentativa antes de comparar, de forma condicional: o limite vale mesmo em paralelo.
    const counted = await this.prisma.driverLoginCode.updateMany({
      where: { id: stored.id, attempts: { lt: MAX_ATTEMPTS }, usedAt: null, invalidatedAt: null },
      data: { attempts: { increment: 1 } },
    });
    if (counted.count !== 1) throw invalidCode();
    const expected = Buffer.from(stored.codeHash, 'hex');
    const received = Buffer.from(hash(driver.id, code), 'hex');
    if (!timingSafeEqual(expected, received)) throw invalidCode();
    const used = await this.prisma.driverLoginCode.updateMany({
      where: { id: stored.id, usedAt: null, invalidatedAt: null },
      data: { usedAt: now },
    });
    if (used.count !== 1) throw invalidCode();

    // A sessão vale só até o fim do dia da rota (fuso da loja): o guard confere o `day` do token.
    const tz = this.env.SHOP_TIMEZONE;
    const routeDay = stored.routeDay ?? localDay(now, tz);
    const next = new Date(`${routeDay}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    const endOfDay = localDayStart(next.toISOString().slice(0, 10), tz);
    const token = await this.jwt.signAsync(
      { sub: driver.id, shop: driver.shopId, day: routeDay },
      { expiresIn: DRIVER_TTL_SECONDS, issuer: this.env.JWT_ISSUER, audience: DRIVER_AUDIENCE },
    );
    const expiresIn = Math.max(1, Math.floor((endOfDay.getTime() - now.getTime()) / 1000));
    return { token, expiresIn, name: driver.name };
  }

  async verifyToken(token: string): Promise<DriverClaims> {
    const payload = await this.jwt.verifyAsync<{ sub?: string; shop?: string; day?: string }>(token, {
      secret: this.env.JWT_ACCESS_SECRET,
      algorithms: ['HS256'],
      issuer: this.env.JWT_ISSUER,
      audience: DRIVER_AUDIENCE,
    });
    if (!payload.sub || !payload.shop || !payload.day) throw new Error('token incompleto');
    // Vale só no dia da rota, no fuso da loja.
    if (payload.day !== localDay(this.clock.now(), this.env.SHOP_TIMEZONE)) throw new Error('sessão de outro dia');
    return { shopId: payload.shop, driverId: payload.sub, day: payload.day };
  }
}
