-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "privacy_accepted_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "quadras" ADD COLUMN     "about" TEXT,
ADD COLUMN     "address" TEXT,
ADD COLUMN     "brand_color" TEXT,
ADD COLUMN     "cover_url" TEXT,
ADD COLUMN     "instagram" TEXT,
ADD COLUMN     "logo_url" TEXT,
ADD COLUMN     "privacy_email" TEXT;

