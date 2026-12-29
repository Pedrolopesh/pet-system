-- CreateEnum
CREATE TYPE "TransportLeg" AS ENUM ('ida', 'volta');

-- CreateEnum
CREATE TYPE "TransportStopStatus" AS ENUM ('pendente', 'peguei', 'entreguei', 'pulada');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'motorista';

-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "transport_late_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "transport_minutes_per_stop" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "transport_pickup_end" VARCHAR(5) NOT NULL DEFAULT '08:00',
ADD COLUMN     "transport_pickup_start" VARCHAR(5) NOT NULL DEFAULT '07:00',
ADD COLUMN     "transport_return_end" VARCHAR(5) NOT NULL DEFAULT '17:00',
ADD COLUMN     "transport_return_start" VARCHAR(5) NOT NULL DEFAULT '15:00',
ADD COLUMN     "transport_warn_stops" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "pickup_address" VARCHAR(300) NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "pets" ADD COLUMN     "pickup_address" VARCHAR(300);

-- CreateTable
CREATE TABLE "transport_stops" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "day" VARCHAR(10) NOT NULL,
    "leg" "TransportLeg" NOT NULL,
    "appointment_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "TransportStopStatus" NOT NULL DEFAULT 'pendente',
    "actual_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transport_stops_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transport_stops_shop_id_day_leg_position_idx" ON "transport_stops"("shop_id", "day", "leg", "position");

-- CreateIndex
CREATE UNIQUE INDEX "transport_stops_shop_id_day_leg_appointment_id_key" ON "transport_stops"("shop_id", "day", "leg", "appointment_id");

-- AddForeignKey
ALTER TABLE "transport_stops" ADD CONSTRAINT "transport_stops_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_stops" ADD CONSTRAINT "transport_stops_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

