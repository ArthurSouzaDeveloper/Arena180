-- Courts are archived instead of deleted, so their booking and
-- mensalista history is never lost.
ALTER TABLE "courts" ADD COLUMN "archived_at" TIMESTAMP(3);

-- Deleting a court must never cascade into its bookings or subscriptions.
ALTER TABLE "bookings" DROP CONSTRAINT "bookings_court_id_fkey";
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_court_id_fkey" FOREIGN KEY ("court_id") REFERENCES "courts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "subscriptions" DROP CONSTRAINT "subscriptions_court_id_fkey";
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_court_id_fkey" FOREIGN KEY ("court_id") REFERENCES "courts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
