-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "plan_coverage" BOOLEAN;

-- AlterTable
ALTER TABLE "shop_rules" ADD COLUMN     "attendant_can_confirm" BOOLEAN,
ADD COLUMN     "response_hours" INTEGER,
ADD COLUMN     "van_weekdays" INTEGER;
