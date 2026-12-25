-- AlterTable
ALTER TABLE "pets" ADD COLUMN     "term_signed_on" DATE;

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "belongings" VARCHAR(200) NOT NULL DEFAULT '',
ADD COLUMN     "ready_at" TIMESTAMPTZ;

-- AlterTable
ALTER TABLE "shop_rules" ADD COLUMN     "block_expired_vaccine" BOOLEAN NOT NULL DEFAULT false;

