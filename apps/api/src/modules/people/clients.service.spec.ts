import { describe, expect, it, vi } from 'vitest';

import { PrismaService } from '../../prisma/prisma.service.js';
import { PackageBalanceService } from '../packages/package-balance.service.js';
import { PetPhotoService } from '../pet-photo/pet-photo.service.js';
import { ClientsService } from './clients.service.js';

// PET-90: a busca da tela de clientes acha tutor pelo nome, pelo telefone (com ou sem
// máscara) e pelo nome do pet. O serviço é o dono da regra; aqui o Prisma é um dublê e
// a asserção é na condição que ele monta.

const findMany = vi.fn(() => Promise.resolve([]));
const prisma = { client: { findMany } };
const photos = { urlFor: () => Promise.resolve(null), discard: () => Promise.resolve() };
const packages = { clientBalance: () => Promise.resolve({ available: 0, pets: [] }) };
const service = new ClientsService(
  prisma as unknown as PrismaService,
  photos as unknown as PetPhotoService,
  packages as unknown as PackageBalanceService,
);

const whereOf = async (q?: string) => {
  await service.list('shop-1', q);
  const args = (findMany.mock.calls.at(-1) as unknown as [{ where: Record<string, unknown> }])[0];
  return args.where;
};

type Ramo = Record<string, Record<string, unknown>>;
const ramo = (where: Record<string, unknown>, chave: string) =>
  (where.OR as Ramo[]).find((o) => chave in o)!;

describe('ClientsService.list', () => {
  it('sem termo lista os clientes da loja', async () => {
    const where = await whereOf();
    expect(where).toEqual({ shopId: 'shop-1' });
  });

  it('acha por nome do tutor e por nome do pet', async () => {
    const where = await whereOf('thor');
    expect(ramo(where, 'name')).toEqual({ name: { contains: 'thor', mode: 'insensitive' } });
    expect(ramo(where, 'pets')).toEqual({ pets: { some: { name: { contains: 'thor', mode: 'insensitive' } } } });
  });

  it('telefone com máscara e só dígitos dão a mesma busca', async () => {
    const comMascara = await whereOf('(48) 99100-719');
    const soDigitos = await whereOf('4899100719');
    expect((ramo(soDigitos, 'phone') as { phone: { contains: string } } & object).phone.contains).toBe('4899100719');
    expect((ramo(comMascara, 'phone') as { phone: { contains: string } } & object).phone.contains).toBe('4899100719');
  });

  it('sem dígitos no termo a busca de telefone cai no próprio termo', async () => {
    const where = await whereOf('ana');
    expect((ramo(where, 'phone') as { phone: { contains: string } } & object).phone.contains).toBe('ana');
  });
});