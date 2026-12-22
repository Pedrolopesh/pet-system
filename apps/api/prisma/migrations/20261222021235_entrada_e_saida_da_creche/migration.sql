-- CreateEnum
CREATE TYPE "PersonKind" AS ENUM ('tutor', 'autorizado', 'outro');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "arrival_note" VARCHAR(200) NOT NULL DEFAULT '',
ADD COLUMN     "arrived_at" TIMESTAMPTZ,
ADD COLUMN     "arrived_by_kind" "PersonKind",
ADD COLUMN     "arrived_by_name" VARCHAR(80),
ADD COLUMN     "departed_at" TIMESTAMPTZ,
ADD COLUMN     "departed_by_doc" VARCHAR(40),
ADD COLUMN     "departed_by_kind" "PersonKind",
ADD COLUMN     "departed_by_name" VARCHAR(80),
ADD COLUMN     "departure_logged_by" UUID,
ADD COLUMN     "departure_phone_ok" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "vaccine_override" VARCHAR(200);

-- CreateTable
CREATE TABLE "authorized_people" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "phone" VARCHAR(11) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "authorized_people_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "authorized_people_shop_id_client_id_idx" ON "authorized_people"("shop_id", "client_id");

-- AddForeignKey
ALTER TABLE "authorized_people" ADD CONSTRAINT "authorized_people_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "authorized_people" ADD CONSTRAINT "authorized_people_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;
