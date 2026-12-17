
-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "boarding_capacity" INTEGER,
ADD COLUMN     "daycare_capacity" INTEGER,
ADD COLUMN     "transport_seats" INTEGER;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "occupies_slot" BOOLEAN NOT NULL DEFAULT false;

-- Backfill: diárias e serviços de pacote, mensal e pernoite já cadastrados passam a ocupar vaga.
UPDATE "products" SET "occupies_slot" = true
WHERE "category" = 'servico'
  AND "billing_type" IN ('diaria', 'pacote', 'mensal', 'pernoite');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "over_capacity" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "over_capacity_at" TIMESTAMPTZ,
ADD COLUMN     "over_capacity_by" UUID,
ADD COLUMN     "transport_price" INTEGER,
ADD COLUMN     "with_transport" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "capacity_exceptions" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "daycare_capacity" INTEGER,
    "boarding_capacity" INTEGER,
    "transport_seats" INTEGER,
    "note" VARCHAR(200) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "capacity_exceptions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "capacity_exceptions_shop_id_day_key" ON "capacity_exceptions"("shop_id", "day");

-- AddForeignKey
ALTER TABLE "capacity_exceptions" ADD CONSTRAINT "capacity_exceptions_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

