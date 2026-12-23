-- AlterEnum


ALTER TYPE "UserRole" ADD VALUE 'MANAGER';
ALTER TYPE "UserRole" ADD VALUE 'RECEPTION';

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "customer_id" TEXT;

-- AlterTable
ALTER TABLE "subscriptions" ADD COLUMN     "customer_id" TEXT;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "active" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL,
    "quadra_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "anonymized_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" TEXT NOT NULL,
    "quadra_id" TEXT NOT NULL,
    "user_id" TEXT,
    "user_name" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entity_id" TEXT,
    "summary" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "customers_quadra_id_name_idx" ON "customers"("quadra_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "customers_quadra_id_phone_key" ON "customers"("quadra_id", "phone");

-- CreateIndex
CREATE INDEX "audit_events_quadra_id_created_at_idx" ON "audit_events"("quadra_id", "created_at");

-- CreateIndex
CREATE INDEX "bookings_customer_id_idx" ON "bookings"("customer_id");

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_quadra_id_fkey" FOREIGN KEY ("quadra_id") REFERENCES "quadras"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_quadra_id_fkey" FOREIGN KEY ("quadra_id") REFERENCES "quadras"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Backfill: one customer per arena and phone, taken from the existing
-- bookings and mensalista subscriptions. Nothing is deleted: the name and
-- phone copied on each booking stay as they are.
CREATE OR REPLACE FUNCTION pg_temp.norm_phone(raw TEXT) RETURNS TEXT AS $$
  SELECT CASE
    WHEN d ~ '^55[0-9]{10,11}$' THEN substr(d, 3)
    ELSE d
  END
  FROM (SELECT regexp_replace(coalesce(raw, ''), '\D', '', 'g') AS d) s;
$$ LANGUAGE sql IMMUTABLE;

WITH people AS (
  SELECT c.quadra_id, pg_temp.norm_phone(b.customer_phone) AS phone, b.customer_name AS name, b."createdAt" AS created_at
  FROM "bookings" b JOIN "courts" c ON c.id = b.court_id
  UNION ALL
  SELECT c.quadra_id, pg_temp.norm_phone(s.customer_phone), s.customer_name, s."createdAt"
  FROM "subscriptions" s JOIN "courts" c ON c.id = s.court_id
),
grouped AS (
  SELECT quadra_id, phone,
         (array_agg(name ORDER BY created_at DESC))[1] AS name,
         min(created_at) AS first_seen
  FROM people
  WHERE phone <> ''
  GROUP BY quadra_id, phone
)
INSERT INTO "customers" ("id", "quadra_id", "name", "phone", "created_at", "updated_at")
SELECT gen_random_uuid()::text, quadra_id, name, phone, first_seen, now()
FROM grouped;

UPDATE "bookings" b
SET "customer_id" = cu.id
FROM "courts" c, "customers" cu
WHERE c.id = b.court_id
  AND cu.quadra_id = c.quadra_id
  AND cu.phone = pg_temp.norm_phone(b.customer_phone);

UPDATE "subscriptions" s
SET "customer_id" = cu.id
FROM "courts" c, "customers" cu
WHERE c.id = s.court_id
  AND cu.quadra_id = c.quadra_id
  AND cu.phone = pg_temp.norm_phone(s.customer_phone);
