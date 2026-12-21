-- CreateTable
CREATE TABLE "shop_rules" (
    "shop_id" UUID NOT NULL,
    "daycare_slots" INTEGER NOT NULL,
    "boarding_slots" INTEGER NOT NULL,
    "van_seats" INTEGER NOT NULL,
    "overbook_percent" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_rules_pkey" PRIMARY KEY ("shop_id")
);

-- AddForeignKey
ALTER TABLE "shop_rules" ADD CONSTRAINT "shop_rules_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
