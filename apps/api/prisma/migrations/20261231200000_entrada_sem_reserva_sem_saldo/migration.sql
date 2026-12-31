-- AlterTable
ALTER TABLE "appointments" ADD COLUMN     "arrived_no_balance" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "arrived_no_reservation" BOOLEAN NOT NULL DEFAULT false;
