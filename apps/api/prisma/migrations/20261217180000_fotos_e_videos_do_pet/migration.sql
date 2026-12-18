-- CreateTable
CREATE TABLE "shop_media_settings" (
    "shop_id" UUID NOT NULL,
    "max_photo_bytes" INTEGER NOT NULL DEFAULT 10485760,
    "max_video_bytes" INTEGER NOT NULL DEFAULT 104857600,
    "max_per_post" INTEGER NOT NULL DEFAULT 5,
    "updated_at" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "shop_media_settings_pkey" PRIMARY KEY ("shop_id")
);

-- CreateTable
CREATE TABLE "diary_posts" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "day" VARCHAR(10) NOT NULL,
    "caption" VARCHAR(300) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ,
    "deleted_by_id" UUID,
    "purged_at" TIMESTAMPTZ,

    CONSTRAINT "diary_posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diary_media" (
    "id" UUID NOT NULL,
    "post_id" UUID NOT NULL,
    "kind" VARCHAR(5) NOT NULL,
    "object_key" VARCHAR(300) NOT NULL,
    "url" VARCHAR(500) NOT NULL,
    "content_type" VARCHAR(40) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diary_media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diary_post_pets" (
    "post_id" UUID NOT NULL,
    "pet_id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,

    CONSTRAINT "diary_post_pets_pkey" PRIMARY KEY ("post_id","pet_id")
);

-- CreateIndex
CREATE INDEX "diary_posts_shop_id_created_at_idx" ON "diary_posts"("shop_id", "created_at");

-- CreateIndex
CREATE INDEX "diary_posts_deleted_at_purged_at_idx" ON "diary_posts"("deleted_at", "purged_at");

-- CreateIndex
CREATE INDEX "diary_media_post_id_position_idx" ON "diary_media"("post_id", "position");

-- CreateIndex
CREATE INDEX "diary_post_pets_pet_id_idx" ON "diary_post_pets"("pet_id");

-- CreateIndex
CREATE INDEX "diary_post_pets_shop_id_idx" ON "diary_post_pets"("shop_id");

-- AddForeignKey
ALTER TABLE "shop_media_settings" ADD CONSTRAINT "shop_media_settings_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diary_posts" ADD CONSTRAINT "diary_posts_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diary_posts" ADD CONSTRAINT "diary_posts_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diary_posts" ADD CONSTRAINT "diary_posts_deleted_by_id_fkey" FOREIGN KEY ("deleted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diary_media" ADD CONSTRAINT "diary_media_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "diary_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diary_post_pets" ADD CONSTRAINT "diary_post_pets_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "diary_posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diary_post_pets" ADD CONSTRAINT "diary_post_pets_pet_id_fkey" FOREIGN KEY ("pet_id") REFERENCES "pets"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diary_post_pets" ADD CONSTRAINT "diary_post_pets_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

