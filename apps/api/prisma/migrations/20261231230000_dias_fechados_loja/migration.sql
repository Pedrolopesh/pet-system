-- Dias fechados da loja (PET-241): bit 0 = domingo; padrão 1 = só o domingo.
ALTER TABLE "shop_rules" ADD COLUMN "closed_weekdays" INTEGER NOT NULL DEFAULT 1;
