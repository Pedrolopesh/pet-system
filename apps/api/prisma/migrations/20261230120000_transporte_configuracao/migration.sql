-- AlterTable
ALTER TABLE "shops" ADD COLUMN     "transport_email_without_push" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "transport_order_roles" TEXT[] DEFAULT ARRAY['dono', 'gerente', 'motorista']::TEXT[],
ALTER COLUMN "transport_minutes_per_stop" SET DEFAULT 8;
