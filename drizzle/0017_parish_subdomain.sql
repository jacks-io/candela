-- The hostname identifies the parish.
--
-- `stmichaelparish.candela.church` -> the subdomain label is the tenant key.
-- Nullable because a parish can exist before it has a public URL, and UNIQUE
-- because two parishes answering to one hostname is a data leak rather than a
-- conflict to resolve later.
--
-- Lowercase-and-hyphens only, enforced in the database rather than the form:
-- this value becomes a DNS label, and a space or an uppercase letter produces a
-- hostname that silently never resolves.
ALTER TABLE "parishes" ADD COLUMN IF NOT EXISTS "subdomain" text;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "parishes_subdomain_uniq"
    ON "parishes" (lower("subdomain")) WHERE "subdomain" IS NOT NULL;
--> statement-breakpoint
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'parishes_subdomain_shape_chk'
    ) THEN
        ALTER TABLE "parishes" ADD CONSTRAINT "parishes_subdomain_shape_chk"
            CHECK ("subdomain" IS NULL OR "subdomain" ~ '^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$');
    END IF;
END $$;
--> statement-breakpoint
UPDATE "parishes" SET "subdomain" = 'stmichaelparish'
WHERE "name" = 'Saint Michael Parish' AND "subdomain" IS NULL;
