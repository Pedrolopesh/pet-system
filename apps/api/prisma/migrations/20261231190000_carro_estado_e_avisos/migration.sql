-- CreateEnum
CREATE TYPE "CarState" AS ENUM ('aguardando', 'saiu', 'pegou', 'entregou');

-- CreateEnum
CREATE TYPE "TransportNoticeKind" AS ENUM ('carro_saiu', 'faltam_paradas', 'atraso');

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "car_dropped_at" TIMESTAMPTZ,
ADD COLUMN     "car_left_at" TIMESTAMPTZ,
ADD COLUMN     "car_picked_at" TIMESTAMPTZ,
ADD COLUMN     "car_state" "CarState" NOT NULL DEFAULT 'aguardando',
ADD COLUMN     "dropoff_forecast_at" TIMESTAMPTZ,
ADD COLUMN     "pickup_forecast_at" TIMESTAMPTZ;

-- CreateTable
CREATE TABLE "transport_notices" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "kind" "TransportNoticeKind" NOT NULL,
    "channel" VARCHAR(10) NOT NULL DEFAULT 'pendente',
    "devices" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transport_notices_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "transport_notices_shop_id_client_id_created_at_idx" ON "transport_notices"("shop_id", "client_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "transport_notices_appointment_id_kind_key" ON "transport_notices"("appointment_id", "kind");

-- AddForeignKey
ALTER TABLE "transport_notices" ADD CONSTRAINT "transport_notices_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transport_notices" ADD CONSTRAINT "transport_notices_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
