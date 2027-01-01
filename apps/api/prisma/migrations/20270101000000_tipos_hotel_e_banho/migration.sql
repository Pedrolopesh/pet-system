-- Novos tipos de negócio. Em migração separada: o Postgres não usa um valor novo de enum na mesma transação.
ALTER TYPE "BusinessType" ADD VALUE IF NOT EXISTS 'hotel';
ALTER TYPE "BusinessType" ADD VALUE IF NOT EXISTS 'banho';
