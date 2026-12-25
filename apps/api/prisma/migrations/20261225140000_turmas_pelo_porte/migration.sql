-- CreateEnum
CREATE TYPE "PetSize" AS ENUM ('filhote', 'pequeno', 'medio', 'grande');

-- AlterTable
ALTER TABLE "pets" ADD COLUMN     "size" "PetSize",
ADD COLUMN     "weight_kg" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "shop_rules" ADD COLUMN     "medium_max_kg" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "puppy_max_months" INTEGER NOT NULL DEFAULT 12,
ADD COLUMN     "small_max_kg" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "turma_slots_filhotes" INTEGER,
ADD COLUMN     "turma_slots_grandes" INTEGER,
ADD COLUMN     "turma_slots_medios" INTEGER,
ADD COLUMN     "turma_slots_pequenos" INTEGER;

-- Valor de partida recomendado: o número já salvo em Regras da creche (vagas por dia);
-- sem regra salva, 25 lugares. O dono ajusta depois.
UPDATE "shops" SET "daycare_capacity" = COALESCE((SELECT r."daycare_slots" FROM "shop_rules" r WHERE r."shop_id" = "shops"."id"), 25)
WHERE "daycare_capacity" IS NULL AND 'creche' = ANY ("business_types"::text[]);
