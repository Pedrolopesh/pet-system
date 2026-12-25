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

-- Valor de partida recomendado: 25 lugares na creche, para quem ainda não definiu (o dono ajusta)
UPDATE "shops" SET "daycare_capacity" = 25 WHERE "daycare_capacity" IS NULL AND 'creche' = ANY ("business_types"::text[]);
