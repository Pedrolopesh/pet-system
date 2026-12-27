import { Inject, Injectable } from '@nestjs/common';
import type {
  Product,
  productInputSchema,
  productQuerySchema,
  ProductUpdate,
  StockAdjust,
} from '@petsystem/contracts';
import { ERROR_CODES, PRICE_ZERO_MESSAGE, serviceBillingIssues, validityDaysOf } from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { defined } from '../../common/defined.js';
import { fold } from '../../common/fold.js';
import { notFound } from '../../common/not-found.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';

const SELECT = {
  id: true,
  name: true,
  category: true,
  price: true,
  cost: true,
  stock: true,
  minStock: true,
  durationMinutes: true,
  onlineBooking: true,
  performerRole: true,
  billingType: true,
  serviceLine: true,
  packageDays: true,
  validityDays: true,
  daysPerWeek: true,
  occupiesSlot: true,
  active: true,
} satisfies Prisma.ProductSelect;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof SELECT }>;

/** Forma de cobrança, linha e "ocupa vaga" só existem nos serviços: nos outros produtos saem no padrão. */
const toProduct = (row: ProductRow): Product =>
  row.category === 'servico'
    ? { ...row, validityDays: validityDaysOf(row.billingType, row.validityDays) }
    : { ...row, billingType: null, serviceLine: null, occupiesSlot: false };

/** Campos de cobrança de quem deixa de ser serviço: voltam ao padrão do banco. */
const BILLING_RESET = {
  billingType: 'diaria',
  serviceLine: 'creche',
  packageDays: null,
  validityDays: null,
  daysPerWeek: null,
  occupiesSlot: false,
} as const;

const billingError = (issues: { path: string; message: string }[]) =>
  new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Dados inválidos', { issues });

@Injectable()
export class ProductsService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async list(shopId: string, query: z.infer<typeof productQuerySchema>): Promise<Product[]> {
    const products = await this.prisma.product.findMany({
      where: {
        shopId,
        ...(query.includeInactive ? {} : { active: true }),
        ...(query.category ? { category: query.category } : {}),
        // A linha só existe nos serviços (os outros produtos guardam o padrão do banco).
        ...(query.serviceLine
          ? { serviceLine: query.serviceLine, AND: [{ category: 'servico' as const }] }
          : {}),
      },
      select: SELECT,
      orderBy: { name: 'asc' },
    });
    // "Estoque baixo" compara duas colunas e a busca ignora acento: filtra aqui (a lista por loja é pequena).
    const wanted = fold(query.q);
    const byName = wanted ? products.filter((p) => fold(p.name).includes(wanted)) : products;
    return (
      query.lowStock ? byName.filter((p) => p.stock !== null && p.stock <= p.minStock) : byName
    ).map(toProduct);
  }

  async create(shopId: string, input: z.infer<typeof productInputSchema>): Promise<Product> {
    return this.prisma.$transaction(async (tx) => {
      const service = input.category === 'servico';
      const product = await tx.product.create({
        data: {
          ...input,
          onlineBooking: service && input.onlineBooking,
          performerRole: service ? input.performerRole : null,
          // O schema já recusa cobrança em produto de prateleira; serviço sem ela é diária na creche.
          billingType: input.billingType ?? 'diaria',
          serviceLine: input.serviceLine ?? 'creche',
          occupiesSlot: service && input.occupiesSlot === true,
          shopId,
        },
        select: SELECT,
      });
      if (input.stock) {
        await tx.stockMovement.create({
          data: { shopId, productId: product.id, delta: input.stock, reason: 'entrada' },
        });
      }
      return toProduct(product);
    });
  }

  async update(shopId: string, id: string, input: ProductUpdate): Promise<Product> {
    const current = await this.prisma.product.findFirst({
      where: { id, shopId },
      select: {
        category: true,
        price: true,
        active: true,
        stock: true,
        billingType: true,
        serviceLine: true,
        packageDays: true,
        validityDays: true,
        daysPerWeek: true,
        occupiesSlot: true,
      },
    });
    if (!current) throw notFound('Produto');
    // As regras da cobrança valem para o produto como fica depois da mudança.
    const category = input.category ?? current.category;
    const pick = <K extends keyof typeof BILLING_RESET>(k: K) =>
      input[k] !== undefined ? input[k] : category === 'servico' ? current[k] : undefined;
    const issues = serviceBillingIssues({
      category,
      billingType: pick('billingType'),
      serviceLine: pick('serviceLine'),
      packageDays: pick('packageDays'),
      validityDays: pick('validityDays'),
      daysPerWeek: pick('daysPerWeek'),
      occupiesSlot: pick('occupiesSlot'),
    });
    if (issues.length) throw billingError(issues);
    // Serviço e pacote ativos não ficam em R$ 0,00 (o que já está gravado só é conferido se mexerem).
    const touched = [input.price, input.active, input.category].some((v) => v !== undefined);
    if (
      touched &&
      category === 'servico' &&
      (input.active ?? current.active) &&
      (input.price ?? current.price) === 0
    )
      throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, PRICE_ZERO_MESSAGE, {
        issues: [{ path: 'price', message: PRICE_ZERO_MESSAGE }],
      });
    // Produto vira serviço só se não tiver estoque, e vice-versa: a categoria muda o controle de estoque.
    const toService = input.category === 'servico' && current.category !== 'servico';
    const fromService =
      input.category && input.category !== 'servico' && current.category === 'servico';
    if (toService && current.stock) {
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Zere o estoque antes de transformar em serviço',
      );
    }
    const product = await this.prisma.product.update({
      where: { id },
      data: {
        ...defined(input),
        ...(toService ? { stock: null } : {}),
        ...(fromService ? { stock: 0, ...BILLING_RESET } : {}),
      },
      select: SELECT,
    });
    return toProduct(product);
  }

  /** Entrada, perda ou correção. Nunca deixa o estoque negativo (UPDATE condicional). */
  async adjustStock(shopId: string, id: string, input: StockAdjust): Promise<Product> {
    return this.prisma.$transaction(async (tx) => {
      const changed = await tx.product.updateMany({
        where: { id, shopId, stock: { not: null, gte: Math.max(0, -input.delta) } },
        data: { stock: { increment: input.delta } },
      });
      if (changed.count !== 1) {
        const exists = await tx.product.findFirst({
          where: { id, shopId },
          select: { stock: true },
        });
        if (!exists) throw notFound('Produto');
        if (exists.stock === null) {
          throw new AppError(400, ERROR_CODES.VALIDATION_ERROR, 'Serviços não têm estoque');
        }
        throw new AppError(409, ERROR_CODES.OUT_OF_STOCK, 'O ajuste deixaria o estoque negativo');
      }
      await tx.stockMovement.create({
        data: { shopId, productId: id, delta: input.delta, reason: input.reason },
      });
      return toProduct(await tx.product.findUniqueOrThrow({ where: { id }, select: SELECT }));
    });
  }
}
