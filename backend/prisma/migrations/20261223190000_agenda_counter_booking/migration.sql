-- Agenda and counter bookings: additive only, existing rows keep working.
CREATE TYPE "BookingSource" AS ENUM ('ONLINE', 'BALCAO');

ALTER TABLE "courts" ADD COLUMN "sport" TEXT;

ALTER TABLE "bookings"
  ADD COLUMN "source" "BookingSource" NOT NULL DEFAULT 'ONLINE',
  ADD COLUMN "notes" TEXT,
  ADD COLUMN "created_by_id" TEXT;
