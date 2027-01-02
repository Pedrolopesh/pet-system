
-- AlterTable
ALTER TABLE "diary_media" ADD COLUMN     "tutor_listens" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "shop_diary_config" (
    "shop_id" UUID NOT NULL,
    "moment_passeio" BOOLEAN NOT NULL DEFAULT true,
    "moment_esteira" BOOLEAN NOT NULL DEFAULT true,
    "moment_almoco" BOOLEAN NOT NULL DEFAULT true,
    "moment_descanso" BOOLEAN NOT NULL DEFAULT true,
    "moment_banho" BOOLEAN NOT NULL DEFAULT true,
    "audio_record" BOOLEAN NOT NULL DEFAULT true,
    "audio_transcribe" BOOLEAN NOT NULL DEFAULT true,
    "audio_tutor_listens" BOOLEAN NOT NULL DEFAULT true,
    "off_since" JSONB NOT NULL DEFAULT '{}',
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_diary_config_pkey" PRIMARY KEY ("shop_id")
);

-- AddForeignKey
ALTER TABLE "shop_diary_config" ADD CONSTRAINT "shop_diary_config_shop_id_fkey" FOREIGN KEY ("shop_id") REFERENCES "shops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
