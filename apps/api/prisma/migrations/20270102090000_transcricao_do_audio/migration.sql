-- CreateEnum
CREATE TYPE "TranscriptionState" AS ENUM ('nenhuma', 'pendente', 'pronta', 'falhou');

-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "transcription_accepted_at" TIMESTAMPTZ,
ADD COLUMN     "transcription_accepted_by_id" UUID,
ADD COLUMN     "transcription_enabled" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "diary_media" ADD COLUMN     "transcribed_at" TIMESTAMPTZ,
ADD COLUMN     "transcript" TEXT,
ADD COLUMN     "transcript_state" "TranscriptionState" NOT NULL DEFAULT 'nenhuma';
