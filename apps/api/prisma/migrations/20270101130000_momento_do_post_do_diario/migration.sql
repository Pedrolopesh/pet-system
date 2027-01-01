-- CreateEnum
CREATE TYPE "DiaryMoment" AS ENUM ('passeio', 'esteira', 'almoco', 'descanso');

-- AlterTable
ALTER TABLE "diary_posts" ADD COLUMN "moment" "DiaryMoment";
