-- PET-6: pagamento da reserva anotado pela loja (só acrescenta colunas).
ALTER TABLE "booking_requests"
  ADD COLUMN "paid_amount" INTEGER,
  ADD COLUMN "paid_day" VARCHAR(10),
  ADD COLUMN "paid_method" "Payment",
  ADD COLUMN "receipt_id" VARCHAR(80),
  ADD COLUMN "paid_by" UUID;
CREATE UNIQUE INDEX "booking_requests_shop_id_receipt_id_key" ON "booking_requests"("shop_id", "receipt_id");
