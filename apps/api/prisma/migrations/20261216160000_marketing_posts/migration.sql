-- CreateEnum
CREATE TYPE "MarketingPostType" AS ENUM ('aviso', 'criativo', 'momento');

-- CreateEnum
CREATE TYPE "MarketingPostStatus" AS ENUM ('rascunho', 'agendado', 'pronto', 'publicado');

-- CreateTable
CREATE TABLE "marketing_posts" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "type" "MarketingPostType" NOT NULL,
    "status" "MarketingPostStatus" NOT NULL DEFAULT 'rascunho',
    "headline" VARCHAR(60) NOT NULL,
    "text" VARCHAR(300) NOT NULL DEFAULT '',
    "caption" VARCHAR(2200) NOT NULL DEFAULT '',
    "consentNote" VARCHAR(300) NOT NULL,
    "photo_url" VARCHAR(500),
    "art_url" VARCHAR(500),
    "scheduled_at" TIMESTAMPTZ,
    "published_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "marketing_posts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "marketing_posts_shop_id_status_idx" ON "marketing_posts"("shop_id", "status");

-- CreateIndex
CREATE INDEX "marketing_posts_status_scheduled_at_idx" ON "marketing_posts"("status", "scheduled_at");

-- AddForeignKey
ALTER TABLE "marketing_posts" ADD CONSTRAINT "marketing_posts_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;