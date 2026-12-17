-- CreateEnum
CREATE TYPE "NotificationChannel" AS ENUM ('portal', 'email', 'instagram');

-- CreateEnum
CREATE TYPE "NotificationItemStatus" AS ENUM ('pendente', 'respondida');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('pendente', 'enviado', 'falhou');

-- CreateTable
CREATE TABLE "notification_items" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "channel" "NotificationChannel" NOT NULL,
    "status" "NotificationItemStatus" NOT NULL DEFAULT 'pendente',
    "client_id" UUID,
    "from_email" VARCHAR(254),
    "subject" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    "resolved_at" TIMESTAMPTZ,

    CONSTRAINT "notification_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_events" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "item_id" UUID,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notification_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_outbox" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "to" VARCHAR(254) NOT NULL,
    "subject" VARCHAR(150) NOT NULL,
    "text" VARCHAR(4000) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "status" "OutboxStatus" NOT NULL DEFAULT 'pendente',
    "sent_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "notification_outbox_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notification_items_shop_id_status_idx" ON "notification_items"("shop_id", "status");

-- CreateIndex
CREATE INDEX "notification_items_created_at_idx" ON "notification_items"("created_at");

-- CreateIndex
CREATE INDEX "notification_events_shop_id_created_at_idx" ON "notification_events"("shop_id", "created_at");

-- CreateIndex
CREATE INDEX "notification_outbox_status_attempts_idx" ON "notification_outbox"("status", "attempts");

-- AddForeignKey
ALTER TABLE "notification_items" ADD CONSTRAINT "notification_items_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_items" ADD CONSTRAINT "notification_items_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_events" ADD CONSTRAINT "notification_events_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_events" ADD CONSTRAINT "notification_events_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "notification_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_outbox" ADD CONSTRAINT "notification_outbox_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;