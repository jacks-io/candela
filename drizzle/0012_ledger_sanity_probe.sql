-- Proves db:migrate actually applies rather than silently no-opping.
--
-- 0010 and 0011 were hand-authored with journal `when` values ~23h in the
-- FUTURE. drizzle-kit applies only entries newer than MAX(created_at), so with a
-- future max EVERY later migration is skipped while db:migrate still prints
-- "migrations applied successfully". Both journal and ledger were corrected;
-- this migration is the proof that the correction took.
CREATE TABLE IF NOT EXISTS "migration_probe" (id integer PRIMARY KEY);
--> statement-breakpoint
DROP TABLE IF EXISTS "migration_probe";
