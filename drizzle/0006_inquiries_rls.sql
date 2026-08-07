-- ============================================================================
-- 0006 — Row Level Security and grants for `inquiries`
-- ============================================================================
-- `inquiries` MUST NOT exist without this file. Drizzle does not enable RLS on
-- pgTable ("isRLSEnabled": false on all ten existing tables) and
-- src/db/setup-rls.ts is a hand-maintained array — a new table omitted from it
-- is RLS-DISABLED and fully exposed through PostgREST (DATABASE.md §6.3). So
-- the policies ship in the migration, not in a script someone may forget.
--
-- POSTURE: `inquiries` is CLOSED TO `anon` ENTIRELY. No grant, no policy.
-- Every write arrives through a server function that owns the honeypot, the
-- dwell nonce and the Turnstile check. An anon INSERT policy or an anon
-- EXECUTE grant would let the browser talk straight to *.supabase.co, taking
-- the edge out of the request path — a bot that finds the REST/RPC URL would
-- bypass every mitigation and be bounded only by a Postgres counter.
--
-- >>> DO NOT add "inquiries" to the table array in src/db/setup-rls.ts. <<<
-- Permissive policies are OR-ed. That script's blanket
-- `FOR ALL USING (true) WITH CHECK (true)` would OR with every policy below
-- and make the queue world-readable — no error, no failing test. A CI
-- assertion on pg_policies is the durable fix.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Helpers (DATABASE.md §5). STABLE + SECURITY DEFINER so the policies below
-- are one inlinable subquery rather than a per-row correlated scan.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION auth_parish_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT parish_id FROM profiles WHERE id = auth.uid()
$$;--> statement-breakpoint

CREATE OR REPLACE FUNCTION auth_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT role FROM profiles WHERE id = auth.uid()
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION auth_parish_id() FROM PUBLIC;--> statement-breakpoint
REVOKE ALL ON FUNCTION auth_role() FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION auth_parish_id() FROM anon;
        REVOKE ALL ON FUNCTION auth_role() FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT EXECUTE ON FUNCTION auth_parish_id() TO authenticated;
        GRANT EXECUTE ON FUNCTION auth_role() TO authenticated;
    END IF;
END $$;--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- Table grants. PostgREST exposes exactly what is granted, so this is the
-- outer boundary: `anon` holds no privilege on this table at all.
-- ----------------------------------------------------------------------------
ALTER TABLE "inquiries" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint

REVOKE ALL ON TABLE "inquiries" FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE "inquiries" FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        -- No DELETE. Retention is service-role only, via purge_inquiries().
        GRANT SELECT, INSERT, UPDATE ON TABLE "inquiries" TO authenticated;
    END IF;
END $$;--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- Staff policies.
--
-- These depend on SEC-3 (real Supabase Auth). Until auth.uid() is non-NULL,
-- auth_parish_id() returns NULL, every predicate below is NULL, and the table
-- denies everything to `authenticated`. That is the CORRECT failure mode: the
-- queue is served by an authenticated server function in src/lib/server/ until
-- real auth lands, and it fails closed rather than open in the meantime.
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS inquiries_staff_select ON "inquiries";--> statement-breakpoint
CREATE POLICY inquiries_staff_select ON "inquiries"
    FOR SELECT TO authenticated
    USING (parish_id = auth_parish_id() AND deleted_at IS NULL);--> statement-breakpoint

DROP POLICY IF EXISTS inquiries_staff_update ON "inquiries";--> statement-breakpoint
CREATE POLICY inquiries_staff_update ON "inquiries"
    FOR UPDATE TO authenticated
    USING (parish_id = auth_parish_id()
           AND auth_role() IN ('director','coordinator'))
    WITH CHECK (parish_id = auth_parish_id());--> statement-breakpoint

-- Staff-entered inquiries (walk-ins, phone calls). `source` is constrained so
-- a staff insert can never masquerade as a public web submission, and the
-- review/promotion columns must start empty.
DROP POLICY IF EXISTS inquiries_staff_insert ON "inquiries";--> statement-breakpoint
CREATE POLICY inquiries_staff_insert ON "inquiries"
    FOR INSERT TO authenticated
    WITH CHECK (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director','coordinator','catechist')
        AND source = 'staff_entry'
        AND status IN ('new','contacted')
        AND derived_type IS NULL
        AND promoted_participant_id IS NULL
        AND reviewed_by IS NULL
        AND deleted_at IS NULL
    );--> statement-breakpoint

-- Deliberately NO DELETE policy and deliberately NO policy for `anon`.
-- Absence is the enforcement.
