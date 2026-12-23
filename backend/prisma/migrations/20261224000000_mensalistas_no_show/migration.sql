-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "no_show_at" TIMESTAMP(3),
ADD COLUMN     "no_show_by" TEXT;

-- AlterTable
ALTER TABLE "quadras" ADD COLUMN     "contact_phone" TEXT,
ADD COLUMN     "no_show_deposit_after" INTEGER,
ADD COLUMN     "no_show_deposit_percent" INTEGER NOT NULL DEFAULT 50;

