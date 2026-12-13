-- CreateEnum
CREATE TYPE "BillingType" AS ENUM ('diaria', 'pacote', 'mensal', 'pernoite', 'transporte');

-- CreateEnum
CREATE TYPE "ServiceLine" AS ENUM ('creche', 'hospedagem', 'transporte');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "billing_type" "BillingType" NOT NULL DEFAULT 'diaria',
ADD COLUMN     "days_per_week" INTEGER,
ADD COLUMN     "package_days" INTEGER,
ADD COLUMN     "service_line" "ServiceLine" NOT NULL DEFAULT 'creche',
ADD COLUMN     "validity_days" INTEGER;
