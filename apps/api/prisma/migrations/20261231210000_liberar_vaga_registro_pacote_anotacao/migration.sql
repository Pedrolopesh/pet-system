-- AlterTable
ALTER TABLE "package_purchases" ADD COLUMN     "payment_status" VARCHAR(10) NOT NULL DEFAULT 'pago';

-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "release_notify" BOOLEAN,
ADD COLUMN     "released_at" TIMESTAMPTZ,
ADD COLUMN     "released_by" UUID;
