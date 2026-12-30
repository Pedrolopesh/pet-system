-- DropIndex
DROP INDEX "driver_login_codes_driver_id_created_at_idx";

-- AlterTable (a coluna entra aceitando nulo, é preenchida a partir do motorista e só então vira obrigatória)
ALTER TABLE "driver_login_codes" ADD COLUMN     "shop_id" UUID;

UPDATE "driver_login_codes" c SET "shop_id" = d."shop_id" FROM "drivers" d WHERE d."id" = c."driver_id";

ALTER TABLE "driver_login_codes" ALTER COLUMN "shop_id" SET NOT NULL;

-- CreateIndex
CREATE INDEX "driver_login_codes_shop_id_driver_id_created_at_idx" ON "driver_login_codes"("shop_id", "driver_id", "created_at");

-- AddForeignKey
ALTER TABLE "driver_login_codes" ADD CONSTRAINT "driver_login_codes_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
