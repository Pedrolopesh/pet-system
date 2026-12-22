-- CreateEnum
CREATE TYPE "WaitStatus" AS ENUM ('esperando', 'avisada', 'reservada', 'removida');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "fixed_reservation_id" UUID,
ADD COLUMN     "released_reason" VARCHAR(200);

-- CreateTable
CREATE TABLE "waitlist_entries" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "day" VARCHAR(10) NOT NULL,
    "arrival_time" VARCHAR(5) NOT NULL DEFAULT '08:00',
    "status" "WaitStatus" NOT NULL DEFAULT 'esperando',
    "notified_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fixed_reservations" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "weekdays" INTEGER[],
    "arrival_time" VARCHAR(5) NOT NULL DEFAULT '08:00',
    "starts_on" VARCHAR(10) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fixed_reservations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "waitlist_entries_shop_id_day_status_idx" ON "waitlist_entries"("shop_id", "day", "status");

-- CreateIndex
CREATE INDEX "fixed_reservations_shop_id_active_idx" ON "fixed_reservations"("shop_id", "active");

-- CreateIndex
CREATE INDEX "appointments_fixed_reservation_id_idx" ON "appointments"("fixed_reservation_id");

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_fixed_reservation_id_fkey" FOREIGN KEY ("fixed_reservation_id") REFERENCES "fixed_reservations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_reservations" ADD CONSTRAINT "fixed_reservations_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_reservations" ADD CONSTRAINT "fixed_reservations_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_reservations" ADD CONSTRAINT "fixed_reservations_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fixed_reservations" ADD CONSTRAINT "fixed_reservations_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
