import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

describe('migration do transporte (PET-192)', () => {
  it('passa o padrão de 8 min/parada também para as lojas já criadas', () => {
    const sql = readFileSync(
      join(process.cwd(), 'prisma/migrations/20261230120000_transporte_configuracao/migration.sql'),
      'utf8',
    );
    expect(sql).toMatch(/SET DEFAULT 8/);
    expect(sql).toMatch(/UPDATE "shops" SET "transport_minutes_per_stop" = 8/);
  });
});
