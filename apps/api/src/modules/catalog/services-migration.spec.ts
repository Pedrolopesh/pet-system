import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

// PET-3: a migration dos serviços só acrescenta enums e colunas, sem perder dado.
const sql = readFileSync(
  new URL('../../../prisma/migrations/20261213200000_servicos_e_precos/migration.sql', import.meta.url),
  'utf8',
);
const statements = sql
  .split(';')
  .map((s) =>
    s
      .split('\n')
      .filter((line) => !line.trim().startsWith('--'))
      .join(' ')
      .trim(),
  )
  .filter(Boolean);

describe('migration dos serviços e preços', () => {
  it('não tem DROP, RENAME, mudança de tipo nem UPDATE/DELETE', () => {
    expect(sql).not.toMatch(/\bDROP\b/i);
    expect(sql).not.toMatch(/\bRENAME\b/i);
    expect(sql).not.toMatch(/\bALTER\s+COLUMN\b/i);
    expect(sql).not.toMatch(/\b(UPDATE|DELETE|TRUNCATE)\b/i);
  });

  it('só cria os dois enums e adiciona colunas em products', () => {
    expect(statements).toHaveLength(3);
    expect(statements[0]).toMatch(
      /^CREATE TYPE "BillingType" AS ENUM \('diaria', 'pacote', 'mensal', 'pernoite', 'transporte'\)$/,
    );
    expect(statements[1]).toMatch(
      /^CREATE TYPE "ServiceLine" AS ENUM \('creche', 'hospedagem', 'transporte'\)$/,
    );
    expect(statements[2]).toMatch(/^ALTER TABLE "products" ADD COLUMN/);
    const columns = statements[2]!.split(/ADD COLUMN/).slice(1);
    expect(columns).toHaveLength(5);
  });

  it('os serviços antigos ficam diária na linha creche pelo valor padrão', () => {
    expect(sql).toMatch(/"billing_type" "BillingType" NOT NULL DEFAULT 'diaria'/);
    expect(sql).toMatch(/"service_line" "ServiceLine" NOT NULL DEFAULT 'creche'/);
    for (const col of ['package_days', 'validity_days', 'days_per_week']) {
      expect(sql).toMatch(new RegExp(`"${col}" INTEGER[,;\\n]`));
    }
  });
});
