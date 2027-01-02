import { Inject, Injectable } from '@nestjs/common';
import type { Client, ClientDetail, clientInputSchema } from '@petsystem/contracts';
import { ERROR_CODES } from '@petsystem/contracts';
import type { z } from 'zod';

import { AppError } from '../../common/app-error.js';
import { fold } from '../../common/fold.js';
import { notFound } from '../../common/not-found.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { PackageBalanceService } from '../packages/package-balance.service.js';
import { PetPhotoService } from '../pet-photo/pet-photo.service.js';

const SELECT = {
  id: true,
  name: true,
  phone: true,
  email: true,
  notes: true,
  pickupAddress: true,
  createdAt: true,
  pets: {
    select: { id: true, name: true, species: true, breed: true, photoKey: true, pickupAddress: true },
    orderBy: { name: 'asc' },
  },
} satisfies Prisma.ClientSelect;

type Row = Prisma.ClientGetPayload<{ select: typeof SELECT }>;

@Injectable()
export class ClientsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(PetPhotoService) private readonly photos: PetPhotoService,
    @Inject(PackageBalanceService) private readonly packages: PackageBalanceService,
  ) {}

  /** Monta o cliente da resposta: a chave da foto sai e entra o link assinado (PET-35); o saldo vem dos pacotes (PET-44). */
  private async toClient(row: Row, balance: number): Promise<Client> {
    const pets = await Promise.all(
      row.pets.map(async ({ photoKey, ...pet }) => ({
        ...pet,
        photoUrl: await this.photos.urlFor(photoKey),
      })),
    );
    return { ...row, pets, createdAt: row.createdAt.toISOString(), balance };
  }

  async list(shopId: string, q?: string): Promise<Client[]> {
    const term = q?.trim();
    // A busca ignora acento ("pacoca" acha "Paçoca"): descobre os ids aqui, não no banco.
    let ids: string[] | null = null;
    if (term) {
      const wanted = fold(term);
      const digits = term.replace(/\D/g, '') || term;
      const all = await this.prisma.client.findMany({
        where: { shopId },
        select: { id: true, name: true, phone: true, pets: { select: { name: true } } },
      });
      ids = all
        .filter(
          (c) =>
            fold(c.name).includes(wanted) ||
            c.phone.includes(digits) ||
            c.pets.some((p) => fold(p.name).includes(wanted)),
        )
        .map((c) => c.id);
    }
    const rows = await this.prisma.client.findMany({
      where: { shopId, ...(ids ? { id: { in: ids } } : {}) },
      select: SELECT,
      orderBy: { name: 'asc' },
      take: 200,
    });
    // Saldo de pacote ou mensal dos pets de cada tutor (soma, PET-44).
    const balances = await Promise.all(rows.map((r) => this.packages.clientBalance(shopId, r.id)));
    return Promise.all(rows.map((r, i) => this.toClient(r, balances[i]?.available ?? 0)));
  }

  async get(shopId: string, id: string): Promise<ClientDetail> {
    const row = await this.prisma.client.findFirst({ where: { id, shopId }, select: SELECT });
    if (!row) throw notFound('Cliente');
    const agg = await this.prisma.sale.aggregate({
      where: { shopId, clientId: id },
      _count: true,
      _sum: { total: true },
      _max: { at: true },
    });
    return {
      ...(await this.toClient(row, (await this.packages.clientBalance(shopId, row.id)).available)),
      stats: {
        purchases: agg._count,
        spent: agg._sum.total ?? 0,
        lastPurchaseAt: agg._max.at?.toISOString() ?? null,
      },
    };
  }

  async create(shopId: string, input: z.infer<typeof clientInputSchema>): Promise<Client> {
    const { pets, ...data } = input;
    const row = await this.prisma.client.create({
      data: {
        ...data,
        shopId,
        pets: { create: pets.map(({ name, species, breed, pickupAddress }) => ({ name, species, breed, pickupAddress })) },
      },
      select: SELECT,
    });
    // Cliente novo ainda não tem compras: saldo zero.
    return this.toClient(row, 0);
  }

  /** Atualiza o cliente e sincroniza os pets: mantém os com id, cria os novos e remove os que saíram. */
  async update(
    shopId: string,
    id: string,
    input: z.infer<typeof clientInputSchema>,
  ): Promise<Client> {
    const { pets, ...data } = input;
    const removedKeys: (string | null)[] = [];
    const row = await this.prisma.$transaction(async (tx) => {
      const exists = await tx.client.findFirst({ where: { id, shopId }, select: { id: true } });
      if (!exists) throw notFound('Cliente');
      const keep = pets.filter((p) => p.id).map((p) => p.id!);
      const gone = await tx.pet.findMany({
        where: { clientId: id, id: { notIn: keep } },
        select: { photoKey: true },
      });
      removedKeys.push(...gone.map((p) => p.photoKey));
      // PET-235: as fotos dos atendimentos do pet saem junto (o banco apaga os atendimentos em cascata).
      const goneAppointments = await tx.appointment.findMany({
        where: { clientId: id, pet: { id: { notIn: keep } }, photoKey: { not: null } },
        select: { photoKey: true },
      });
      removedKeys.push(...goneAppointments.map((a) => a.photoKey));
      await tx.pet.deleteMany({ where: { clientId: id, id: { notIn: keep } } });
      for (const pet of pets) {
        if (pet.id) {
          // updateMany com clientId: um id de pet de outro cliente não é alterado.
          await tx.pet.updateMany({
            where: { id: pet.id, clientId: id },
            data: { name: pet.name, species: pet.species, breed: pet.breed, pickupAddress: pet.pickupAddress },
          });
        } else {
          await tx.pet.create({
            data: { clientId: id, name: pet.name, species: pet.species, breed: pet.breed, pickupAddress: pet.pickupAddress },
          });
        }
      }
      return tx.client.update({ where: { id }, data, select: SELECT });
    });
    // Só depois de gravar: a foto do pet que saiu é apagada do R2 (ou fica na fila de nova tentativa).
    await this.photos.discard(removedKeys);
    return this.toClient(row, (await this.packages.clientBalance(shopId, row.id)).available);
  }

  /** Quantas conversas de atendimento a conta tem (a confirmação de exclusão mostra a contagem). */
  async conversationCount(shopId: string, id: string): Promise<number> {
    return this.prisma.supportConversation.count({ where: { shopId, clientId: id } });
  }

  /**
   * Apaga o cliente (e junto as conversas de atendimento). Com conversas no atendimento a conta
   * some junto: o painel mostra a contagem e só apaga com a confirmação explícita.
   * As fotos dos pets saem do R2 junto (PET-35).
   */
  async remove(shopId: string, id: string, confirmed = false): Promise<void> {
    const conversations = await this.conversationCount(shopId, id);
    if (conversations > 0 && !confirmed) {
      throw new AppError(
        409,
        ERROR_CODES.CONFIRM_REQUIRED,
        `Este cliente tem ${conversations} ${
          conversations === 1 ? 'conversa' : 'conversas'
        } no atendimento: apagar a conta apaga as conversas.`,
        { conversations },
      );
    }
    const pets = await this.prisma.pet.findMany({
      where: { clientId: id, client: { shopId } },
      select: { photoKey: true },
    });
    // PET-235: o banco apaga os atendimentos em cascata, então as chaves das fotos são lidas antes.
    const appointments = await this.prisma.appointment.findMany({
      where: { clientId: id, shopId, photoKey: { not: null } },
      select: { photoKey: true },
    });
    const { count } = await this.prisma.client.deleteMany({ where: { id, shopId } });
    if (count !== 1) throw notFound('Cliente');
    await this.photos.discard([...pets.map((p) => p.photoKey), ...appointments.map((a) => a.photoKey)]);
  }
}
