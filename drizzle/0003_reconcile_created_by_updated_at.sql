-- ============================================================================
-- 0003 — Reconcile BACKLOG DB-2 migration drift
-- ============================================================================
-- Six columns exist in src/db/schema.ts and in NO migration file, because
-- someone ran `drizzle-kit push` instead of generate+migrate:
--
--   participants.created_by          src/db/schema.ts:258
--   sponsors.created_by              src/db/schema.ts:192
--   sponsors.updated_at              src/db/schema.ts:196
--   sacraments_received.created_by   src/db/schema.ts:309
--   sessions.created_by              src/db/schema.ts:343
--   sessions.updated_at              src/db/schema.ts:347
--
-- Consequence: any environment provisioned by `db:migrate` alone is missing
-- them and breaks on first page load, while the LIVE database already has
-- them. This migration closes the gap in both directions.
--
-- Every statement is written to be IDEMPOTENT. Against the live (drifted)
-- database this migration is a complete no-op; against a fresh database it
-- creates the six columns. It MUST be applied before 0004, or `db:generate`
-- will keep re-emitting this DDL into every future migration.
--
-- Reversible: yes (drop the columns).
-- ============================================================================

ALTER TABLE "participants" ADD COLUMN IF NOT EXISTS "created_by" uuid;--> statement-breakpoint
ALTER TABLE "sacraments_received" ADD COLUMN IF NOT EXISTS "created_by" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "created_by" uuid;--> statement-breakpoint
ALTER TABLE "sessions" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now();--> statement-breakpoint
ALTER TABLE "sponsors" ADD COLUMN IF NOT EXISTS "created_by" uuid;--> statement-breakpoint
ALTER TABLE "sponsors" ADD COLUMN IF NOT EXISTS "updated_at" timestamp with time zone DEFAULT now();--> statement-breakpoint

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'participants_created_by_profiles_id_fk'
    ) THEN
        ALTER TABLE "participants"
            ADD CONSTRAINT "participants_created_by_profiles_id_fk"
            FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id")
            ON DELETE no action ON UPDATE no action;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'sacraments_received_created_by_profiles_id_fk'
    ) THEN
        ALTER TABLE "sacraments_received"
            ADD CONSTRAINT "sacraments_received_created_by_profiles_id_fk"
            FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id")
            ON DELETE no action ON UPDATE no action;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'sessions_created_by_profiles_id_fk'
    ) THEN
        ALTER TABLE "sessions"
            ADD CONSTRAINT "sessions_created_by_profiles_id_fk"
            FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id")
            ON DELETE no action ON UPDATE no action;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'sponsors_created_by_profiles_id_fk'
    ) THEN
        ALTER TABLE "sponsors"
            ADD CONSTRAINT "sponsors_created_by_profiles_id_fk"
            FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id")
            ON DELETE no action ON UPDATE no action;
    END IF;
END $$;
