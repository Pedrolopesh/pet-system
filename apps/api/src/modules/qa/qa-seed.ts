import { randomBytes } from 'node:crypto';

import { isTestAddress } from '../../common/mail-capture.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hashPassword } from '../auth/passwords.js';

/** Duas creches de teste, com regras diferentes para o QA provar que cada loja tem as suas. */
export const QA_SHOPS = [
  {
    key: 'a',
    slug: 'qa-creche-a',
    name: 'CTD - Centro de Treinamento Canino',
    rules: {
      daycareSlots: 10,
      boardingSlots: 4,
      vanSeats: 6,
      overbookPercent: 100,
      attendantCanConfirm: true,
      responseHours: 24,
      vanWeekdays: 0b0111110,
    },
  },
  {
    key: 'b',
    slug: 'qa-creche-b',
    name: 'CTD - Centro de Treinamento Felino',
    rules: {
      daycareSlots: 3,
      boardingSlots: 2,
      vanSeats: 2,
      overbookPercent: 110,
      attendantCanConfirm: false,
      responseHours: 4,
      vanWeekdays: 0b0101010,
    },
  },
] as const;

export const qaEmails = (key: string) => ({
  dono: `dono-${key}@qa.test`,
  atendente: `atendente-${key}@qa.test`,
  tutor: `tutor-${key}@qa.test`,
});

/**
 * Refaz as lojas de teste do QA (PET-124). Só mexe nas lojas com os slugs acima e se todos os
 * usuários delas forem .test; qualquer outra coisa interrompe sem apagar nada.
 */
export async function seedQaShops(prisma: PrismaClient): Promise<string[]> {
  const slugs: string[] = QA_SHOPS.map((shop) => shop.slug);
  const existing = await prisma.shop.findMany({
    where: { slug: { in: slugs } },
    select: { slug: true, isDemo: true, users: { select: { email: true } } },
  });
  for (const shop of existing) {
    if (shop.isDemo || shop.users.some((user) => !isTestAddress(user.email))) {
      throw new Error(`A loja ${shop.slug ?? ''} não é de teste: nada foi apagado`);
    }
  }
  const emails = QA_SHOPS.flatMap(({ key }) => Object.values(qaEmails(key)));
  const taken = await prisma.user.findMany({
    where: { email: { in: emails }, shop: { slug: { notIn: slugs } } },
    select: { email: true },
  });
  if (taken.length > 0) throw new Error('E-mail de teste em uso por outra loja: nada foi apagado');

  // Ninguém entra por senha: o acesso é pelo código enviado ao e-mail .test (capturado).
  const passwordHash = await hashPassword(randomBytes(32).toString('base64url'));
  await prisma.$transaction(async (tx) => {
    // O cascade da loja esbarra em chaves RESTRICT (serviço, profissional e autor): o QA cria
    // agendamentos, vendas, avisos e posts, então os filhos que seguram os outros saem antes.
    const where = { shop: { slug: { in: slugs } } };
    await tx.appointment.deleteMany({ where });
    await tx.fixedReservation.deleteMany({ where });
    await tx.packagePurchase.deleteMany({ where });
    await tx.sale.deleteMany({ where });
    await tx.shopNotice.deleteMany({ where });
    await tx.diaryPost.deleteMany({ where });
    await tx.shop.deleteMany({ where: { slug: { in: slugs } } });
    for (const def of QA_SHOPS) {
      const mail = qaEmails(def.key);
      const label = def.key.toUpperCase();
      const shop = await tx.shop.create({
        data: {
          name: def.name,
          slug: def.slug,
          businessTypes: ['creche', 'hotel'],
          plan: 'basico',
          bookingEnabled: true,
          daycareCapacity: def.rules.daycareSlots,
          boardingCapacity: def.rules.boardingSlots,
          transportSeats: def.rules.vanSeats,
          rules: { create: def.rules },
          users: {
            create: [
              { name: `Dono ${label}`, email: mail.dono, passwordHash, role: 'dono' },
              {
                name: `Atendente ${label}`,
                email: mail.atendente,
                passwordHash,
                role: 'atendente',
              },
            ],
          },
        },
      });
      // Sem serviço com agendamento online o QA não consegue testar o fluxo do tutor até o fim.
      await tx.product.createMany({
        data: [
          {
            shopId: shop.id,
            name: 'Creche (diária)',
            category: 'servico',
            price: 8000,
            cost: 0,
            durationMinutes: 540,
            onlineBooking: true,
            billingType: 'diaria',
            serviceLine: 'creche',
            occupiesSlot: true,
          },
          {
            shopId: shop.id,
            name: 'Hotel (pernoite)',
            category: 'servico',
            price: 12000,
            cost: 0,
            onlineBooking: true,
            billingType: 'pernoite',
            serviceLine: 'hospedagem',
            occupiesSlot: true,
          },
        ],
      });
      await tx.client.create({
        data: {
          shopId: shop.id,
          name: `Tutor ${label}`,
          email: mail.tutor,
          pets: { create: { name: `Pet ${label}`, species: 'cao', breed: 'Sem raça definida' } },
        },
      });
    }
  });
  return emails;
}
