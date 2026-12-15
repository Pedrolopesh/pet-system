-- Avisos que a loja manda aos tutores (visíveis no portal do tutor)
CREATE TABLE "shop_notices" (
    "id" UUID NOT NULL,
    "shop_id" UUID NOT NULL,
    "text" VARCHAR(300) NOT NULL,
    "day" VARCHAR(10),
    "author_id" UUID NOT NULL,
    "sent_at" TIMESTAMPTZ NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_notices_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "shop_notices_shop_id_sent_at_idx" ON "shop_notices"("shop_id", "sent_at");

ALTER TABLE "shop_notices" ADD CONSTRAINT "shop_notices_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "shop_notices" ADD CONSTRAINT "shop_notices_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
