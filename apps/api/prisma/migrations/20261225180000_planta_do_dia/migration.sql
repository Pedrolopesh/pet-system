-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "room_key" VARCHAR(30);


-- CreateTable
CREATE TABLE "creche_planta" (
    "shop_id" UUID NOT NULL,
    "rooms" JSONB NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creche_planta_pkey" PRIMARY KEY ("shop_id")
);

-- AddForeignKey
ALTER TABLE "creche_planta" ADD CONSTRAINT "creche_planta_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

