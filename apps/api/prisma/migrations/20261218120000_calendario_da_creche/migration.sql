-- CreateEnum
CREATE TYPE "CalendarKind" AS ENUM ('sem_creche', 'sem_transporte', 'evento');

-- CreateTable
CREATE TABLE "calendar_items" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "kind" "CalendarKind" NOT NULL,
    "start_day" VARCHAR(10) NOT NULL,
    "end_day" VARCHAR(10),
    "title" VARCHAR(80),
    "description" VARCHAR(500),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "removed_at" TIMESTAMPTZ,

    CONSTRAINT "calendar_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "calendar_items_shop_id_start_day_idx" ON "calendar_items"("shop_id", "start_day");

-- AddForeignKey
ALTER TABLE "calendar_items" ADD CONSTRAINT "calendar_items_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
