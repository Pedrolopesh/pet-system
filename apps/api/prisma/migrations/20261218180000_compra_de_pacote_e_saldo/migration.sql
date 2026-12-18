-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "pet_id" UUID;

-- CreateTable
CREATE TABLE "package_purchases" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "client_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "service_id" UUID NOT NULL,
    "sale_id" UUID NOT NULL,
    "kind" "BillingType" NOT NULL,
    "days_bought" INTEGER,
    "days_used" INTEGER NOT NULL DEFAULT 0,
    "days_per_week" INTEGER,
    "purchased_at" TIMESTAMPTZ NOT NULL,
    "expires_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "package_usages" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "purchase_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "used_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "package_usages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "package_purchases_shop_id_pet_id_idx" ON "package_purchases"("shop_id", "pet_id");

-- CreateIndex
CREATE INDEX "package_purchases_shop_id_client_id_idx" ON "package_purchases"("shop_id", "client_id");

-- CreateIndex
CREATE INDEX "package_purchases_sale_id_idx" ON "package_purchases"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "package_usages_appointment_id_key" ON "package_usages"("appointment_id");

-- CreateIndex
CREATE INDEX "package_usages_purchase_id_used_at_idx" ON "package_usages"("purchase_id", "used_at");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_purchases" ADD CONSTRAINT "package_purchases_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_purchases" ADD CONSTRAINT "package_purchases_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_purchases" ADD CONSTRAINT "package_purchases_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_purchases" ADD CONSTRAINT "package_purchases_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_purchases" ADD CONSTRAINT "package_purchases_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_usages" ADD CONSTRAINT "package_usages_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_usages" ADD CONSTRAINT "package_usages_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "package_purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "package_usages" ADD CONSTRAINT "package_usages_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
