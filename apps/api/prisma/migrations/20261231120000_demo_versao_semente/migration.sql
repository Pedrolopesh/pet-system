-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "demo_seed_version" INTEGER,
ADD COLUMN     "demo_seeded_at" TIMESTAMPTZ;
