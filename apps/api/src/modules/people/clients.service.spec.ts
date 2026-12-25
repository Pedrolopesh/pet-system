import { describe, expect, it, vi } from 'vitest';

import { PrismaService } from '../../prisma/prisma.service.js';
import { PackageBalanceService } from '../packages/package-balance.service.js';
import { PetPhotoService } from '../pet-photo/pet-photo.service.js';
import { ClientsService } from './clients.service.js';

// PET-90 e PET-139: a busca da tela de clientes acha tutor pelo nome, pelo telefone (com ou sem
// máscara) e pelo nome do pet, sem diferenciar acento. O serviço é o dono da regra; aqui o
// Prisma é um dublê e a asserção é nos ids que ele manda para a lista final.

const todos = [
  { id: 'c1', name: 'Ana Souza', phone: '4899100719', pets: [{ name: 'Paçoca' }] },
  { id: 'c2', name: 'Bruno Lima', phone: '4833334444', pets: [{ name: 'Thor' }] },
];
// 1ª chamada: candidatos da loja (nome, telefone e pets); 2ª: a lista final.
const findMany = vi.fn((args: { select?: Record<string, unknown> }) =>
  Promise.resolve(args.select && !('createdAt' in args.select) ? todos : []),
);
const prisma = { client: { findMany } };
const photos = { urlFor: () => Promise.resolve(null), discard: () => Promise.resolve() };
const packages = { clientBalance: () => Promise.resolve({ available: 0, pets: [] }) };
const service = new ClientsService(
  prisma as unknown as PrismaService,
  photos as unknown as PetPhotoService,
  packages as unknown as PackageBalanceService,
);

type Where = { where: { shopId: string; id?: { in: string[] } } };
const ultimoWhere = (): Where['where'] => (findMany.mock.calls.at(-1) as unknown as [Where])[0].where;
const idsDe = async (q: string) => {
  await service.list('shop-1', q);
  return ultimoWhere().id?.in;
};

describe('ClientsService.list', () => {
  it('sem termo lista os clientes da loja', async () => {
    await service.list('shop-1');
    expect(ultimoWhere()).toEqual({ shopId: 'shop-1' });
  });

  it('acha por nome do tutor e por nome do pet, sem acento', async () => {
    expect(await idsDe('bruno')).toEqual(['c2']);
    expect(await idsDe('thor')).toEqual(['c2']);
    expect(await idsDe('pacoca')).toEqual(['c1']);
    expect(await idsDe('PAÇOCA')).toEqual(['c1']);
  });

  it('telefone com máscara e só dígitos dão a mesma busca', async () => {
    expect(await idsDe('(48) 99100-719')).toEqual(['c1']);
    expect(await idsDe('4899100719')).toEqual(['c1']);
  });

  it('sem dígitos no termo a busca de telefone cai no próprio termo', async () => {
    expect(await idsDe('ana')).toEqual(['c1']);
  });
});
