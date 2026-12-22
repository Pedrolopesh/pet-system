-- CreateEnum
CREATE TYPE "RequestKind" AS ENUM ('creche', 'hotel');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('pendente', 'aguardando_tutor', 'confirmada', 'recusada', 'cancelada');

-- CreateTable
CREATE TABLE "booking_requests" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "kind" "RequestKind" NOT NULL,
    "start_day" VARCHAR(10) NOT NULL,
    "end_day" VARCHAR(10) NOT NULL,
    "lines" JSONB NOT NULL,
    "total" INTEGER NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'pendente',
    "snapshot" JSONB NOT NULL,
    "proposal" JSONB,
    "refused_by" VARCHAR(10),
    "refuse_reason" VARCHAR(300) NOT NULL DEFAULT '',
    "over_capacity" BOOLEAN NOT NULL DEFAULT false,
    "appointment_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answered_at" TIMESTAMPTZ,

    CONSTRAINT "booking_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "booking_requests_shop_id_status_created_at_idx" ON "booking_requests"("shop_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "booking_requests_client_id_created_at_idx" ON "booking_requests"("client_id", "created_at");

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_requests" ADD CONSTRAINT "booking_requests_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pets"("id") ON DELETE CASCADE ON UPDATE CASCADE;
