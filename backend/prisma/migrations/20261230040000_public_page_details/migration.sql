-- AlterTable
ALTER TABLE "courts" ADD COLUMN     "description" TEXT,
ADD COLUMN     "photo_url" TEXT;

-- AlterTable
ALTER TABLE "quadras" ADD COLUMN     "amenities" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "show_events_publicly" BOOLEAN NOT NULL DEFAULT true;
