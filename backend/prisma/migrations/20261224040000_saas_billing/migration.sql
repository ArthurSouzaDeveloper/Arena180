-- AlterTable
ALTER TABLE "quadras" ADD COLUMN     "monthly_fee" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "paid_until" DATE,
ADD COLUMN     "trial_ends_at" DATE;

-- CreateTable
CREATE TABLE "saas_payments" (
    "id" TEXT NOT NULL,
    "quadra_id" TEXT NOT NULL,
    "amount" DECIMAL(10,2) NOT NULL,
    "months" INTEGER NOT NULL,
    "covers_from" DATE NOT NULL,
    "covers_until" DATE NOT NULL,
    "note" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saas_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "saas_payments_quadra_id_created_at_idx" ON "saas_payments"("quadra_id", "created_at");

-- AddForeignKey
ALTER TABLE "saas_payments" ADD CONSTRAINT "saas_payments_quadra_id_fkey" FOREIGN KEY ("quadra_id") REFERENCES "quadras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

