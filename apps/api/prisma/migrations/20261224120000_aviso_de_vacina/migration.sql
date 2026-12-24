-- CreateTable
CREATE TABLE "vaccine_reminder_settings" (
    "shop_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "days_before" INTEGER NOT NULL DEFAULT 30,
    "repeat_days" INTEGER NOT NULL DEFAULT 7,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vaccine_reminder_settings_pkey" PRIMARY KEY ("shop_id")
);

-- CreateTable
CREATE TABLE "vaccine_reminder_sends" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "day" VARCHAR(10) NOT NULL,
    "vaccination_ids" UUID[],
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "vaccine_reminder_sends_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "vaccine_reminder_sends_shop_id_day_idx" ON "vaccine_reminder_sends"("shop_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "vaccine_reminder_sends_shop_id_email_day_key" ON "vaccine_reminder_sends"("shop_id", "email", "day");

-- AddForeignKey
ALTER TABLE "vaccine_reminder_settings" ADD CONSTRAINT "vaccine_reminder_settings_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "vaccine_reminder_sends" ADD CONSTRAINT "vaccine_reminder_sends_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
