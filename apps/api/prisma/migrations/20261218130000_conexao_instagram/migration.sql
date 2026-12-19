-- CreateEnum
CREATE TYPE "DiaryOrigin" AS ENUM ('manual', 'instagram');

-- CreateEnum
CREATE TYPE "InstagramState" AS ENUM ('desconectada', 'aguardando_aprovacao', 'ativa', 'erro');

-- CreateEnum
CREATE TYPE "InstagramItemKind" AS ENUM ('post', 'story');

-- AlterTable
ALTER TABLE "diary_posts" ADD COLUMN     "origin" "DiaryOrigin" NOT NULL DEFAULT 'manual';

-- CreateTable
CREATE TABLE "instagram_connections" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "ig_user_id" VARCHAR(64) NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "access_token" TEXT NOT NULL,
    "state" "InstagramState" NOT NULL DEFAULT 'aguardando_aprovacao',
    "interval_minutes" INTEGER NOT NULL DEFAULT 120,
    "last_sync_at" TIMESTAMPTZ,
    "last_sync_error" VARCHAR(300),
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "instagram_connections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instagram_imports" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "connection_id" UUID NOT NULL,
    "kind" "InstagramItemKind" NOT NULL,
    "external_id" VARCHAR(64) NOT NULL,
    "permalink" VARCHAR(500),
    "caption" VARCHAR(2200) NOT NULL DEFAULT '',
    "published_at" TIMESTAMPTZ,
    "imported_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "post_id" UUID,
    "marked_by_id" UUID,
    "marked_at" TIMESTAMPTZ,
    "dismissed_at" TIMESTAMPTZ,
    "dismissed_by_id" UUID,

    CONSTRAINT "instagram_imports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instagram_import_media" (
    "id" UUID NOT NULL,
    "import_id" UUID NOT NULL,
    "kind" VARCHAR(5) NOT NULL,
    "object_key" VARCHAR(300) NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "instagram_import_media_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "instagram_connections_shop_id_key" ON "instagram_connections"("shop_id");

-- CreateIndex
CREATE INDEX "instagram_imports_shop_id_imported_at_idx" ON "instagram_imports"("shop_id", "imported_at");

-- CreateIndex
CREATE UNIQUE INDEX "instagram_imports_shop_id_external_id_key" ON "instagram_imports"("shop_id", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "instagram_import_media_import_id_key" ON "instagram_import_media"("import_id");

-- AddForeignKey
ALTER TABLE "instagram_connections" ADD CONSTRAINT "instagram_connections_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instagram_imports" ADD CONSTRAINT "instagram_imports_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instagram_imports" ADD CONSTRAINT "instagram_imports_connection_id_fkey" FOREIGN KEY ("connection_id") REFERENCES "instagram_connections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instagram_imports" ADD CONSTRAINT "instagram_imports_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "diary_posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instagram_imports" ADD CONSTRAINT "instagram_imports_marked_by_id_fkey" FOREIGN KEY ("marked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instagram_imports" ADD CONSTRAINT "instagram_imports_dismissed_by_id_fkey" FOREIGN KEY ("dismissed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instagram_import_media" ADD CONSTRAINT "instagram_import_media_import_id_fkey" FOREIGN KEY ("import_id") REFERENCES "instagram_imports"("id") ON DELETE CASCADE ON UPDATE CASCADE;
