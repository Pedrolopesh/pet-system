import 'reflect-metadata';

import { PrismaPg } from '@prisma/adapter-pg';

import { loadEnv } from './config/env.js';
import { PrismaClient } from './generated/prisma/client.js';
import { seedQaShops } from './modules/qa/qa-seed.js';

/** Comando do QA: `node dist/qa-seed.js` dentro do contêiner da API (homologação). */
const env = loadEnv();
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: env.DATABASE_URL }) });
try {
  const emails = await seedQaShops(prisma);
  process.stdout.write(`Lojas de teste refeitas. Contas: ${emails.join(', ')}\n`);
} finally {
  await prisma.$disconnect();
}
