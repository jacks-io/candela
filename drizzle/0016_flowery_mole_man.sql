-- Snapshot reconciliation for 0015, made IDEMPOTENT.
--
-- 0015 was a hand-written custom migration, so drizzle-kit copied the previous
-- snapshot rather than deriving a new one — leaving `schema.ts` ahead of
-- `meta/`. `db:generate` then emitted this, re-adding columns that already
-- exist. Left as generated it would fail with "column already exists" against
-- the live database and against every environment where 0015 ran.
--
-- Guarded instead, exactly as 0003 was for the DB-2 drift: a no-op where 0015
-- has run, and correct on a database built from migrations alone. What it is
-- really for is making `drizzle/meta/0016_snapshot.json` an honest baseline, so
-- the NEXT migration diffs against reality.
--
-- The FK to profiles(id) is declared here; 0015 declared it inline. The
-- pg_constraint guard means whichever ran first wins and the second is silent.

ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "assigned_reviewer_id" uuid;
--> statement-breakpoint
ALTER TABLE "parishes" ADD COLUMN IF NOT EXISTS "default_reviewer_id" uuid;
--> statement-breakpoint
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'inquiries_assigned_reviewer_id_profiles_id_fk'
    ) THEN
        ALTER TABLE "inquiries"
            ADD CONSTRAINT "inquiries_assigned_reviewer_id_profiles_id_fk"
            FOREIGN KEY ("assigned_reviewer_id")
            REFERENCES "public"."profiles"("id") ON DELETE set null;
    END IF;
END $$;
