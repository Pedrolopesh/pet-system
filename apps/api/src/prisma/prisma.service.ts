import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import { ENV, type Env } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  constructor(@Inject(ENV) env: Env) {
    // PET-224: o reset da demo apaga e regera 60 dias de dados numa transação só e passava de 5 s
    // (limite padrão) com o servidor ocupado; agora também roda na subida da API.
    super({
      adapter: new PrismaPg({ connectionString: env.DATABASE_URL }),
      transactionOptions: { timeout: 60_000, maxWait: 10_000 },
    });
  }

  async onModuleInit(): Promise<void> {
    await this.$connect();
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
