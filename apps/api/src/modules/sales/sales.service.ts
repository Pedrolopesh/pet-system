import { Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type Page,
  type Sale,
  type saleInputSchema,
  type saleQuerySchema,
  validityDaysOf,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { startOfLocalDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PackageBalanceService } from '../packages/package-balance.service.js';
import { expiresOn } from '../packages/package-rules.js';

/** A venda com o que o painel precisa; o saldo e a diária coberta vêm de `packagesPurchases` e `packages`. */
export const SALE_SELECT = {
  id: true,
  number: true,
  at: true,
  payment: true,
  discount: true,
  total: true,
  client: { select: { id: true, name: true } },
  employee: { select: { id: true, name: true } },
  pet: { select: { id: true, name: true } },
  items: { select: { productId: true, name: true, qty: true, unitPrice: true } },
} satisfies Prisma.SaleSelect;

/** Venda sem as compras: é o que o painel dos relatórios lista (o saldo aparece na tela de vendas). */
export const toSale = (s: SaleRow): Sale => ({
  ...s,
  at: s.at.toISOString(),
  purchases: [],
  finished: [],
  items: s.items.map((i) => ({ ...i, packageDays: null })),
});

type SaleRow = Prisma.SaleGetPayload<{ select: typeof SALE_SELECT }>;

/** Compras de pacote ou mensal de uma venda (o que o serviço era quando a compra foi feita). */
const PURCHASE_SELECT = {
  id: true,
  kind: true,
  serviceId: true,
  service: { select: { id: true, name: true, billingType: true } },
  daysBought: true,
  daysUsed: true,
  daysPerWeek: true,
  purchasedAt: true,
  expiresAt: true,
  saleId: true,
} satisfies Prisma.PackagePurchaseSelect;

export type PurchaseRow = Prisma.PackagePurchaseGetPayload<{ select: typeof PURCHASE_SELECT }>;

const invalid = (message: string): AppError =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, message);

/** Cobrança do serviço que gera compra com saldo (PET-44). */
const isPackage = (billingType: string | null | undefined): boolean =>
  billingType === 'pacote' || billingType === 'mensal';

@Injectable()
export class SalesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
    @Inject(PackageBalanceService) private readonly packages: PackageBalanceService,
  ) {}

  /**
   * Fecha a venda numa transação: confere produtos, baixa o estoque com UPDATE condicional (nunca
   * fica negativo, mesmo com duas vendas simultâneas), numera e grava. Qualquer falha desfaz tudo.
   * Pacote ou mensal no carrinho exige o pet da venda e grava a compra com vencimento (PET-44).
   */
  async create(shopId: string, input: z.infer<typeof saleInputSchema>): Promise<Sale> {
    const at = this.clock.now();
    const { row, purchases, finished } = await this.prisma.$transaction(async (tx) => {
      // Consultas em sequência: dentro de uma transação a conexão é uma só.
      const employee = await tx.employee.findFirst({
        where: { id: input.employeeId, shopId, active: true },
        select: { id: true },
      });
      const client = input.clientId
        ? await tx.client.findFirst({ where: { id: input.clientId, shopId }, select: { id: true } })
        : null;
      if (!employee) throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Funcionário inválido');
      if (input.clientId && !client)
        throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Cliente inválido');

      const ids = input.items.map((i) => i.productId);
      const products = await tx.product.findMany({
        where: { id: { in: ids }, shopId, active: true },
      });
      const byId = new Map(products.map((p) => [p.id, p]));
      for (const item of input.items) {
        if (!byId.has(item.productId)) {
          throw new AppError(
            409,
            ERROR_CODES.PRODUCT_UNAVAILABLE,
            'Um produto do carrinho não está disponível',
          );
        }
      }

      // Pacote ou mensal no carrinho: a venda indica o pet que vai usar o saldo.
      const packageItems = input.items.filter((i) => {
        const p = byId.get(i.productId)!;
        return p.category === 'servico' && isPackage(p.billingType);
      });
      const petId = await this.petFor(tx, input, packageItems.length > 0);

      let subtotal = 0;
      let cost = 0;
      for (const item of input.items) {
        const p = byId.get(item.productId)!;
        subtotal += p.price * item.qty;
        cost += p.cost * item.qty;
        if (p.stock === null) continue;
        const changed = await tx.product.updateMany({
          where: { id: p.id, shopId, stock: { gte: item.qty } },
          data: { stock: { decrement: item.qty } },
        });
        if (changed.count !== 1) {
          throw new AppError(409, ERROR_CODES.OUT_OF_STOCK, `Estoque insuficiente de ${p.name}`, {
            productId: p.id,
          });
        }
      }
      if (input.discount > subtotal) {
        throw new AppError(400, ERROR_CODES.INVALID_DISCOUNT, 'O desconto é maior que o subtotal');
      }

      // Atendimentos cobrados nesta venda: precisam ser da loja, não cancelados e ainda não cobrados.
      const appointments = input.appointmentIds.length
        ? await tx.appointment.findMany({
            where: { id: { in: input.appointmentIds }, shopId, saleId: null },
            select: { id: true, clientId: true, petId: true, startsAt: true, status: true },
          })
        : [];
      if (appointments.length !== input.appointmentIds.length) {
        throw new AppError(
          409,
          ERROR_CODES.VALIDATION_ERROR,
          'Um dos atendimentos já foi cobrado ou cancelado',
        );
      }
      // Uma venda cobra um tutor só; com cliente escolhido, os atendimentos têm de ser dele.
      const donos = new Set(appointments.map((a) => a.clientId));
      if (input.clientId) donos.add(input.clientId);
      if (appointments.length && donos.size > 1) {
        throw invalid('Os atendimentos cobrados precisam ser do mesmo tutor da venda');
      }

      const { nextSaleNumber } = await tx.shop.update({
        where: { id: shopId },
        data: { nextSaleNumber: { increment: 1 } },
        select: { nextSaleNumber: true },
      });
      const { id } = await tx.sale.create({
        data: {
          shopId,
          number: nextSaleNumber - 1,
          at,
          clientId: input.clientId,
          employeeId: input.employeeId,
          petId,
          payment: input.payment,
          subtotal,
          discount: input.discount,
          total: subtotal - input.discount,
          cost,
          items: {
            create: input.items.map((item) => {
              const p = byId.get(item.productId)!;
              return {
                productId: p.id,
                name: p.name,
                category: p.category,
                qty: item.qty,
                unitPrice: p.price,
                unitCost: p.cost,
              };
            }),
          },
        },
        select: { id: true },
      });

      await this.packages.createForSale(
        tx,
        shopId,
        { id, at, clientId: input.clientId, petId },
        packageItems.map((item) => {
          const p = byId.get(item.productId)!;
          return {
            productId: p.id,
            kind: p.billingType === 'mensal' ? 'mensal' : 'pacote',
            daysBought: p.packageDays,
            daysPerWeek: p.daysPerWeek,
            // Gravado agora: mudar a validade do serviço depois não altera esta compra.
            expiresAt: expiresOn(at, validityDaysOf(p.billingType, p.validityDays)),
          };
        }),
      );

      const finished: { appointmentId: string; purchaseId: string | null }[] = [];
      for (const a of appointments) {
        const changed = await tx.appointment.updateMany({
          where: { id: a.id, shopId, saleId: null, status: { notIn: ['cancelado', 'faltou'] } },
          data: { saleId: id, status: 'concluido' },
        });
        if (changed.count !== 1) continue;
        // Concluído agora: baixa uma diária do pacote ou mensal do pet (se houver).
        const use = await this.packages.useForAppointment(tx, shopId, {
          id: a.id,
          petId: a.petId,
          startsAt: a.startsAt,
        });
        finished.push({ appointmentId: a.id, purchaseId: use.purchaseId });
      }
      await tx.stockMovement.createMany({
        data: input.items
          .filter((i) => byId.get(i.productId)!.stock !== null)
          .map((i) => ({
            shopId,
            productId: i.productId,
            delta: -i.qty,
            reason: 'venda' as const,
            saleId: id,
          })),
      });
      const row = await tx.sale.findFirst({ where: { id }, select: SALE_SELECT });
      if (!row) throw new AppError(500, ERROR_CODES.INTERNAL_ERROR, 'Venda não gravada');
      return { row, purchases: await this.purchasesIn(tx, shopId, id), finished };
    });
    return withPurchases(row, purchases, finished);
  }

  private purchasesIn(
    tx: Prisma.TransactionClient,
    shopId: string,
    saleId: string,
  ): Promise<PurchaseRow[]> {
    return tx.packagePurchase.findMany({ where: { shopId, saleId }, select: PURCHASE_SELECT });
  }

  /** O pet da venda: obrigatório se o carrinho tem pacote ou mensal; tem que ser do cliente da venda. */
  private async petFor(
    tx: Prisma.TransactionClient,
    input: z.infer<typeof saleInputSchema>,
    required: boolean,
  ): Promise<string | null> {
    if (!input.petId) {
      if (required) throw invalid('Informe o pet que vai usar o pacote ou o mensal');
      return null;
    }
    if (!input.clientId) throw invalid('O pet da venda precisa do cliente da venda');
    const pet = await tx.pet.findFirst({
      where: { id: input.petId, clientId: input.clientId },
      select: { id: true },
    });
    if (!pet) throw invalid('O pet não é deste cliente');
    return pet.id;
  }

  async list(shopId: string, query: z.infer<typeof saleQuerySchema>): Promise<Page<Sale>> {
    // "Hoje" (days = 1) começa à meia-noite do fuso da loja; 7 dias = hoje e os 6 anteriores.
    const since = startOfLocalDay(
      new Date(this.clock.now().getTime() - (query.days - 1) * 86_400_000),
      this.env.SHOP_TIMEZONE,
    );
    const where: Prisma.SaleWhereInput = {
      shopId,
      at: { gte: since },
      ...(query.clientId ? { clientId: query.clientId } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.sale.findMany({
        where,
        select: SALE_SELECT,
        orderBy: { at: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.sale.count({ where }),
    ]);
    const purchases = await this.prisma.packagePurchase.findMany({
      where: { shopId, saleId: { in: rows.map((r) => r.id) } },
      select: PURCHASE_SELECT,
    });
    return {
      items: rows.map((r) =>
        withPurchases(r, purchases.filter((p) => p.saleId === r.id), []),
      ),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  async get(shopId: string, id: string): Promise<Sale> {
    const row = await this.prisma.sale.findFirst({ where: { id, shopId }, select: SALE_SELECT });
    if (!row) throw notFound('Venda');
    const purchases = await this.prisma.packagePurchase.findMany({
      where: { shopId, saleId: id },
      select: PURCHASE_SELECT,
    });
    return withPurchases(row, purchases, []);
  }
}

/** BillingType do banco; a compra só é pacote ou mensal. */
const kindOf = (kind: string): 'pacote' | 'mensal' => (kind === 'mensal' ? 'mensal' : 'pacote');

/** A venda com as compras de pacote e mensal e a diária coberta em cada item. */
const withPurchases = (
  s: SaleRow,
  purchases: PurchaseRow[],
  finished: { appointmentId: string; purchaseId: string | null }[],
): Sale => ({
  id: s.id,
  number: s.number,
  at: s.at.toISOString(),
  client: s.client,
  employee: s.employee,
  pet: s.pet,
  payment: s.payment,
  discount: s.discount,
  total: s.total,
  purchases: purchases.map((p) => ({
    id: p.id,
    kind: kindOf(p.kind),
    service: p.service,
    daysBought: p.daysBought,
    daysUsed: p.daysUsed,
    daysPerWeek: p.daysPerWeek,
    purchasedAt: p.purchasedAt.toISOString(),
    expiresAt: p.expiresAt?.toISOString() ?? null,
  })),
  finished,
  items: s.items.map((i) => {
    const p = purchases.find((x) => x.serviceId === i.productId);
    // A venda mostra a diária coberta pelo pacote ou mensal neste item.
    return {
      ...i,
      packageDays: p && isPackage(p.service.billingType) ? p.daysBought : null,
    };
  }),
});
