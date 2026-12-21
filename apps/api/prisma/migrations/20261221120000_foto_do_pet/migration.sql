-- AlterTable
ALTER TABLE "pets" ADD COLUMN "photo_key" VARCHAR(200);

-- CreateTable
CREATE TABLE "pending_r2_deletions" (
    "id" UUID NOT NULL,
    "key" VARCHAR(300) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" VARCHAR(200),

    CONSTRAINT "pending_r2_deletions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pending_r2_deletions_created_at_idx" ON "pending_r2_deletions"("created_at");

