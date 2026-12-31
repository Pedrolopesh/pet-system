import { Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  type PackageBalanceRow,
  type PackageType,
  type Pacotes,
  type SellPackageResult,
  type sellPackageSchema,
  validityDaysOf,
} from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { Clock } from '../../common/clock.js';
import { notFound } from '../../common/not-found.js';
import { localDay } from '../../common/time.js';
import { ENV, type Env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PackageBalanceService } from '../packages/package-balance.service.js';
import { byExpiry, isActive, remainingOf } from '../packages/package-rules.js';
import { SalesService } from '../sales/sales.service.js';

type SellBody = z.output<typeof sellPackageSchema>;
const LOW_BALANCE = 2;

@Injectable()
export class CrechePacotesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(SalesService) private readonly sales: SalesService,
    @Inject(PackageBalanceService) private readonly balances: PackageBalanceService,
    @Inject(Clock) private readonly clock: Clock,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async view(shopId: string): Promise<Pacotes> {
    const now = this.clock.now();
    const [products, purchases] = await Promise.all([
      this.prisma.product.findMany({
        where: {
          shopId,
          category: 'servico',
          active: true,
          serviceLine: 'creche',
          // Extras avulsos (banho, piscina) não ocupam vaga e não entram na venda de pacotes.
          OR: [
            { billingType: { in: ['pacote', 'mensal'] } },
            { billingType: 'diaria', occupiesSlot: true },
          ],
        },
        orderBy: [{ price: 'asc' }],
      }),
      this.prisma.packagePurchase.findMany({
        where: { shopId },
        include: {
          pet: { select: { id: true, name: true, species: true, breed: true, client: { select: { name: true } } } },
          service: { select: { name: true } },
        },
      }),
    ]);
    const active = purchases.filter((p) => isActive(p, now));
    const usedBy = new Map<string, Set<string>>();
    for (const p of purchases) {
      const set = usedBy.get(p.serviceId) ?? new Set<string>();
      set.add(p.petId);
      usedBy.set(p.serviceId, set);
    }
    const types: PackageType[] = products.map((p) => ({
      productId: p.id,
      name: p.name,
      price: p.price,
      days: p.billingType === 'diaria' ? 1 : p.billingType === 'mensal' ? null : p.packageDays,
      validityDays: validityDaysOf(p.billingType, p.validityDays),
      kind:
        p.billingType === 'mensal' ? 'mensal' : p.billingType === 'pacote' ? 'pacote' : 'diaria',
      pets: usedBy.get(p.id)?.size ?? 0,
    }));

    const byPet = new Map<string, typeof active>();
    for (const p of active) byPet.set(p.petId, [...(byPet.get(p.petId) ?? []), p]);
    // Pets com compra vencida ou zerada (sem nenhuma em vigor) também aparecem, com saldo zerado.
    const lastByPet = new Map<string, (typeof purchases)[number]>();
    for (const p of purchases)
      if (p.kind === 'pacote' && !lastByPet.has(p.petId)) lastByPet.set(p.petId, p);
      else if (p.kind === 'pacote' && lastByPet.get(p.petId)!.purchasedAt < p.purchasedAt)
        lastByPet.set(p.petId, p);

    const balances: PackageBalanceRow[] = [];
    for (const [petId, list] of byPet) {
      const mine = byExpiry(list);
      const first = mine[0]!;
      // O mensal também aparece na lista: sem ele, "1 pacote ativo" convivia com a lista vazia.
      if (first.kind === 'mensal') {
        balances.push({
          petId,
          petName: first.pet.name,
          tutorName: first.pet.client.name,
          species: first.pet.species,
          breed: first.pet.breed,
          packageName: first.service.name,
          left: null,
          total: null,
          expiresAt: first.expiresAt ? localDay(first.expiresAt, this.env.SHOP_TIMEZONE) : null,
          state: 'ok',
        });
        continue;
      }
      const left = mine.reduce((s, x) => s + remainingOf(x), 0);
      balances.push({
        petId,
        petName: first.pet.name,
        tutorName: first.pet.client.name,
        species: first.pet.species,
        breed: first.pet.breed,
        packageName: first.service.name,
        left,
        total: first.daysBought,
        expiresAt: first.expiresAt ? localDay(first.expiresAt, this.env.SHOP_TIMEZONE) : null,
        state: left <= 0 ? 'zerado' : left <= LOW_BALANCE ? 'acabando' : 'ok',
      });
    }
    for (const [petId, last] of lastByPet) {
      if (byPet.has(petId)) continue;
      balances.push({
        petId,
        petName: last.pet.name,
        tutorName: last.pet.client.name,
        species: last.pet.species,
        breed: last.pet.breed,
        packageName: last.service.name,
        left: 0,
        total: last.daysBought,
        expiresAt: last.expiresAt ? localDay(last.expiresAt, this.env.SHOP_TIMEZONE) : null,
        state: 'zerado',
      });
    }
    const order = { zerado: 0, acabando: 1, ok: 2 } as const;
    balances.sort((a, b) => order[a.state] - order[b.state] || a.petName.localeCompare(b.petName));
    return {
      today: localDay(now, this.env.SHOP_TIMEZONE),
      now: now.toISOString(),
      activeCount: active.length,
      types,
      balances,
    };
  }

  /** Vende (ou renova) um pacote para o pet: é uma venda comum, que grava a compra com saldo. */
  async sell(shopId: string, body: SellBody): Promise<SellPackageResult> {
    const pet = await this.prisma.pet.findFirst({
      where: { id: body.petId, client: { shopId } },
      select: { id: true, name: true, clientId: true },
    });
    if (!pet) throw notFound('Pet');
    const product = await this.prisma.product.findFirst({
      where: { id: body.productId, shopId, category: 'servico', active: true },
    });
    if (!product) throw notFound('Pacote');
    const employee = await this.prisma.employee.findFirst({
      where: { shopId, active: true, role: { in: ['gerente', 'atendente'] } },
      orderBy: { name: 'asc' },
      select: { id: true },
    });
    const seller =
      employee ??
      (await this.prisma.employee.findFirst({
        where: { shopId, active: true },
        select: { id: true },
      })) ??
      (await this.prisma.employee.create({
        data: { shopId, name: 'Recepção', role: 'atendente' },
        select: { id: true },
      }));
    if (body.price === 0 && !body.courtesy)
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'O valor cobrado está zerado. Informe o valor, ou marque "Cortesia" para vender sem cobrar.',
      );
    if (body.courtesy && body.price !== null && body.price !== 0)
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Cortesia não tem valor. Apague o valor cobrado ou desmarque "Cortesia".',
      );
    if (body.price !== null && body.price > product.price)
      throw new AppError(
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'O valor cobrado não pode passar do preço do pacote.',
      );
    const discount = body.courtesy ? product.price : body.price === null ? 0 : product.price - body.price;
    const before = await this.balances.petBalance(shopId, pet.id);
    const sale = await this.sales.create(shopId, {
      clientId: pet.clientId,
      petId: pet.id,
      employeeId: seller.id,
      payment: body.payment,
      discount,
      appointmentIds: [],
      items: [{ productId: product.id, qty: 1 }],
    });
    // 07b: a anotação "Já pagou" ou "A receber" fica na compra; nada é cobrado por ela.
    await this.prisma.packagePurchase.updateMany({
      where: { shopId, saleId: sale.id },
      data: { paymentStatus: body.paymentStatus },
    });
    const bought = await this.prisma.packagePurchase.findFirst({
      where: { shopId, saleId: sale.id },
      select: { expiresAt: true },
    });
    const balance = await this.balances.petBalance(shopId, pet.id);
    const num = (n: number | undefined) => (n !== undefined && Number.isFinite(n) ? n : null);
    // Com mensal em vigor não há total de diárias (Infinity viraria "null" na tela).
    return {
      saleId: sale.id,
      petName: pet.name,
      available: num(balance?.available ?? 0),
      previous: num(before?.available ?? 0),
      expiresAt: bought?.expiresAt ? localDay(bought.expiresAt, this.env.SHOP_TIMEZONE) : null,
    };
  }
}
