-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "transport_go_early" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "transport_stops" ADD COLUMN     "skip_reason" VARCHAR(300);

-- CreateTable
CREATE TABLE "transport_departures" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "day" VARCHAR(10) NOT NULL,
    "leg" "TransportLeg" NOT NULL,
    "driver_id" UUID,
    "departed_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "transport_departures_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "transport_departures_shop_id_day_leg_key" ON "transport_departures"("shop_id", "day", "leg");

-- AddForeignKey
ALTER TABLE "transport_departures" ADD CONSTRAINT "transport_departures_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
