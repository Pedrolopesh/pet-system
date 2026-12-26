-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "menu_overrides" JSONB NOT NULL DEFAULT '{}';
