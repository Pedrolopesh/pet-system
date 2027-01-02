import { describe, expect, it, vi } from 'vitest';

import type { Env } from '../../config/env.js';
import type { PrismaService } from '../../prisma/prisma.service.js';
import { PetPhotoService } from './pet-photo.service.js';
import { MemoryPrivateStorage, privateStorageFor, R2PrivateStorage } from './private-storage.js';

// Armazenamento de teste (PET-235): só o atendimento usa; foto do pet e fila de exclusão seguem no R2.

const R2_ENV = {
  R2_ENDPOINT: 'https://conta.r2.exemplo.test',
  R2_ACCESS_KEY_ID: 'id-de-teste',
  R2_SECRET_ACCESS_KEY: 'segredo-de-teste',
  R2_PRIVATE_BUCKET: 'privado',
} as unknown as Env;

describe('privateStorageFor', () => {
  it('sem a configuração do R2 usa o armazenamento de teste, que não é persistente', () => {
    const storage = privateStorageFor({} as Env);
    expect(storage).toBeInstanceOf(MemoryPrivateStorage);
    expect(storage.ready).toBe(true);
    expect(storage.persistent).toBe(false);
  });

  it('com o R2 configurado usa o R2, persistente', () => {
    const storage = privateStorageFor(R2_ENV);
    expect(storage).toBeInstanceOf(R2PrivateStorage);
    expect(storage.persistent).toBe(true);
  });
});

describe('PetPhotoService com o armazenamento de teste', () => {
  const setup = () => {
    const prisma = {
      pet: {
        findFirst: vi.fn().mockResolvedValue({ id: 'p1', name: 'Bidu', species: 'cao', breed: '', photoKey: null, pickupAddress: null }),
        update: vi.fn(),
      },
      pendingR2Deletion: {
        create: vi.fn().mockResolvedValue({}),
        findMany: vi.fn().mockResolvedValue([{ id: 'x', key: 'shops/s/pets/p.jpg' }]),
        delete: vi.fn(),
        update: vi.fn(),
      },
    };
    const storage = new MemoryPrivateStorage();
    const service = new PetPhotoService(prisma as unknown as PrismaService, storage);
    return { prisma, storage, service };
  };

  it('a foto do pet continua respondendo 503 e não grava nada', async () => {
    const { prisma, storage, service } = setup();
    await expect(service.upload({ shopId: 's' }, 'p1', Buffer.from('x'))).rejects.toMatchObject({
      status: 503,
    });
    expect(storage.files.size).toBe(0);
    expect(prisma.pet.update).not.toHaveBeenCalled();
  });

  it('a fila de exclusões pendentes não é tocada: os arquivos reais do R2 continuam na fila', async () => {
    const { prisma, service } = setup();
    expect(await service.retryPending()).toBe(0);
    expect(prisma.pendingR2Deletion.findMany).not.toHaveBeenCalled();
    expect(prisma.pendingR2Deletion.delete).not.toHaveBeenCalled();
  });

  it('apagar um arquivo que está no armazenamento de teste o remove; um que não está vai para a fila', async () => {
    const { prisma, storage, service } = setup();
    await storage.put('loja/2027/01/a.jpg', Buffer.from('x'), 'image/jpeg');
    await service.discard(['loja/2027/01/a.jpg']);
    expect(storage.files.size).toBe(0);
    expect(prisma.pendingR2Deletion.create).not.toHaveBeenCalled();

    await service.discard(['shops/s/pets/real-no-r2.jpg']);
    expect(prisma.pendingR2Deletion.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ key: 'shops/s/pets/real-no-r2.jpg' }),
    });
  });
});
