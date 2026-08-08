-- ============================================================================
-- 0011 — Row Level Security and grants for the ten original tables (SEC-4)
-- ============================================================================
-- WHAT WAS ACTUALLY TRUE BEFORE THIS FILE (verified against the live database,
-- not read from documentation):
--
--   * `pg_class.relrowsecurity` was FALSE on all ten tables. `src/db/setup-rls.ts`
--     was never run here, so there was not even the placeholder "Allow all for
--     dev" policy that DATABASE.md §6 described. Zero policies existed.
--   * `anon` held SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES and
--     TRIGGER on every one of them, from Supabase's ALTER DEFAULT PRIVILEGES.
--
-- The anon key ships in the browser bundle by design. So the real exposure was
-- not "permissive policies" — it was no RLS at all behind full anon grants:
-- anyone who viewed the site could `TRUNCATE participants` and destroy 161
-- parishioner records and 1250 attendance rows.
--
-- >>> TRUNCATE BYPASSES ROW LEVEL SECURITY ENTIRELY. <<<
-- Enabling RLS does not stop it. Revoking the grant is what stops it, which is
-- why the REVOKEs below are not housekeeping — they are half the fix.
--
-- REVOKE ... FROM PUBLIC does NOT remove a role-specific grant. Supabase grants
-- to the NAMED roles `anon` and `authenticated`, so those roles are revoked by
-- name. That is the lesson 0007 had to learn on `inquiries` after 0006 revoked
-- only from PUBLIC and left `authenticated` holding DELETE and TRUNCATE.
--
-- END STATE, per table:
--   anon           — nothing. No grant, no policy. Absence is the enforcement.
--   authenticated  — SELECT, INSERT, UPDATE only, filtered by the policies here.
--   service_role   — unchanged (bypasses RLS; server-only, SEC-5 owns its callers).
--
-- This depends on SEC-3, which has landed: `src/lib/auth.tsx` is real Supabase
-- Auth, so `auth.uid()` is populated and `auth_parish_id()` / `auth_role()`
-- (installed by 0006) resolve. Before SEC-3 every predicate below would have
-- been NULL and denied everyone — the correct failure mode, but a broken app.
--
-- KNOWN CONSEQUENCE, deliberate: revoking DELETE from `authenticated` disables
-- every hard-delete path in the browser (delete participant, delete sponsor,
-- delete stage, delete cohort, delete sacrament, Settings → Clear Data). Those
-- must come back as SECURITY DEFINER functions or as role-scoped DELETE
-- policies with the grant restored — a deliberate follow-up, not an accident.
-- Until then a `readonly` user cannot delete the roster (BACKLOG PERM-1), which
-- is the trade this file is making.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part 0 — Indexes the policies depend on.
--
-- DATABASE.md §5 names these two as prerequisites: every policy on the three
-- leaf tables runs a correlated lookup through `participants`, and the
-- `participants` policy itself filters on `parish_id`. Without these the
-- filters are sequential scans evaluated per row.
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS "idx_participants_parish_id"
    ON "participants" ("parish_id");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_attendance_participant_id"
    ON "attendance" ("participant_id");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_sacraments_received_participant_id"
    ON "sacraments_received" ("participant_id");--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "idx_stage_transitions_participant_id"
    ON "stage_transitions" ("participant_id");--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- Part 1 — Grants and RLS, mechanically identical across the ten tables.
--
-- Written as one loop so the end state is stated once and cannot drift between
-- tables. `inquiries` is NOT in this list: 0006/0007 already put it in exactly
-- this shape and its policies are different in kind.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    t text;
    tables text[] := ARRAY[
        'parishes', 'profiles', 'stages', 'cohorts', 'participants',
        'sponsors', 'sessions', 'attendance', 'sacraments_received',
        'stage_transitions'
    ];
BEGIN
    FOREACH t IN ARRAY tables LOOP
        -- Defensive: if anyone ever runs src/db/setup-rls.ts, it recreates a
        -- `FOR ALL USING (true) WITH CHECK (true)` policy with no TO clause.
        -- Permissive policies are OR-ed, so that single policy would silently
        -- re-open every table below. Drop it here; the script itself is
        -- neutered in the same change.
        EXECUTE format('DROP POLICY IF EXISTS %I ON %I', 'Allow all for dev', t);

        EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC', t);

        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
            -- The load-bearing statement in this migration.
            EXECUTE format('REVOKE ALL ON TABLE %I FROM anon', t);
        END IF;

        IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
            EXECUTE format(
                'REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE %I FROM authenticated', t);
            EXECUTE format(
                'GRANT SELECT, INSERT, UPDATE ON TABLE %I TO authenticated', t);
        END IF;

        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    END LOOP;
END $$;--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- Part 2 — profile_update_allowed()
--
-- `profiles` is the keystone. `auth_role()` and `auth_parish_id()` both read
-- it, so every other policy in this file is only as strong as the policies on
-- this one table. Before today `anon` could run
-- `UPDATE profiles SET role = 'director'` on any row.
--
-- The rule we need is "the role column may not change unless a director is
-- changing it". RLS cannot express that directly: a WITH CHECK expression sees
-- only the NEW row, and reading the OLD row with a subquery against `profiles`
-- would re-enter the policy we are inside.
--
-- SECURITY DEFINER is the way out, and is preferred here over the alternative
-- of widening the UPDATE policy to `auth_role() IN ('director','coordinator')`
-- and trusting the application not to send a role. The function reads one row,
-- returns one boolean, and cannot be made to leak anything else.
--
-- `auth.uid()` still resolves inside a SECURITY DEFINER body — it reads the
-- request's JWT claims, not the current user — so `auth_role()` is meaningful
-- here.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION profile_update_allowed(
    p_id         uuid,
    p_new_role   text,
    p_new_parish uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1
        FROM profiles p
        WHERE p.id = p_id
          -- A profile may never be moved between parishes from the browser.
          AND p.parish_id = p_new_parish
          -- The role is unchanged, or a director is changing it.
          AND (p.role = p_new_role OR auth_role() = 'director')
    )
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION profile_update_allowed(uuid, text, uuid) FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION profile_update_allowed(uuid, text, uuid) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT EXECUTE ON FUNCTION profile_update_allowed(uuid, text, uuid) TO authenticated;
    END IF;
END $$;--> statement-breakpoint

COMMENT ON FUNCTION profile_update_allowed(uuid, text, uuid) IS
    'BACKLOG SEC-4. WITH CHECK helper for profiles_update: compares the proposed role and parish against the stored row so a non-director cannot escalate. See drizzle/0011_rls_all_tables.sql.';--> statement-breakpoint


-- ============================================================================
-- Part 3 — Policies.
--
-- EVERY policy below carries an explicit `TO authenticated`. A policy with no
-- TO clause is granted to PUBLIC, which on Supabase includes `anon`; because
-- permissive policies are OR-ed, one such policy would defeat all the others.
-- There is deliberately no policy anywhere in this file naming `anon`.
--
-- Role model, from ROLE_PERMISSIONS in src/lib/auth.tsx:
--   director     — everything, and the only role that may change a role
--   coordinator  — everything except changing roles
--   catechist    — participants, sponsors, sessions, attendance, sacraments,
--                  stage transitions, notes. No settings, stages or cohorts.
--   readonly     — SELECT only. It appears in no USING or WITH CHECK below.
--
-- DELETE has no policy on any table, and the grant is revoked, so hard deletes
-- are denied twice over.
-- ============================================================================


-- ---- parishes --------------------------------------------------------------
-- `kiosk_pin` lives here, so UPDATE is settings-level (director/coordinator).
-- No INSERT: creating a parish is provisioning, and belongs to service_role.
DROP POLICY IF EXISTS parishes_select ON "parishes";--> statement-breakpoint
CREATE POLICY parishes_select ON "parishes"
    FOR SELECT TO authenticated
    USING (id = auth_parish_id());--> statement-breakpoint

DROP POLICY IF EXISTS parishes_update ON "parishes";--> statement-breakpoint
CREATE POLICY parishes_update ON "parishes"
    FOR UPDATE TO authenticated
    USING (id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'))
    WITH CHECK (id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'));--> statement-breakpoint


-- ---- profiles --------------------------------------------------------------
-- Locked hardest, for the reason given in Part 2.
--
-- SELECT: your own row ALWAYS, plus your parish's team. The `id = auth.uid()`
-- disjunct is not redundant decoration — it is what makes `loadProfile()` in
-- src/lib/auth.tsx work at all, and it keeps working if parish scoping ever
-- resolves to NULL.
--
-- INSERT: no policy at all. Profiles are created by inviteTeamMember with the
-- service-role key (src/lib/server/invite-team-member.ts), which creates the
-- auth user first. A browser client can never mint a profile, so it can never
-- mint an identity for an arbitrary UUID.
--
-- DELETE: no policy, grant revoked. Team removal is service_role only
-- (src/lib/server/manage-team-member.ts).
DROP POLICY IF EXISTS profiles_select ON "profiles";--> statement-breakpoint
CREATE POLICY profiles_select ON "profiles"
    FOR SELECT TO authenticated
    USING (id = auth.uid() OR parish_id = auth_parish_id());--> statement-breakpoint

-- One UPDATE policy, not two. Two permissive UPDATE policies would be OR-ed,
-- and the looser one would win.
--
--   USING       — who may be edited: yourself, or anyone in your parish if you
--                 hold users:manage (director/coordinator).
--   WITH CHECK  — what the row may become: same parish, a role from the known
--                 set, and the role itself unchanged unless you are a director.
--
-- So a coordinator editing their own row cannot set role='director':
-- profile_update_allowed sees stored role 'coordinator' <> 'director' and
-- auth_role() <> 'director', and returns false. This is BACKLOG SEC-6 enforced
-- at the database instead of in updateTeamMember.
DROP POLICY IF EXISTS profiles_update ON "profiles";--> statement-breakpoint
CREATE POLICY profiles_update ON "profiles"
    FOR UPDATE TO authenticated
    USING (
        parish_id = auth_parish_id()
        AND (id = auth.uid() OR auth_role() IN ('director', 'coordinator'))
    )
    WITH CHECK (
        parish_id = auth_parish_id()
        AND role IN ('director', 'coordinator', 'catechist', 'readonly')
        AND profile_update_allowed(id, role, parish_id)
    );--> statement-breakpoint


-- ---- stages ----------------------------------------------------------------
-- The pipeline is configuration: settings:edit, so director/coordinator only.
DROP POLICY IF EXISTS stages_select ON "stages";--> statement-breakpoint
CREATE POLICY stages_select ON "stages"
    FOR SELECT TO authenticated
    USING (parish_id = auth_parish_id());--> statement-breakpoint

DROP POLICY IF EXISTS stages_insert ON "stages";--> statement-breakpoint
CREATE POLICY stages_insert ON "stages"
    FOR INSERT TO authenticated
    WITH CHECK (parish_id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'));--> statement-breakpoint

DROP POLICY IF EXISTS stages_update ON "stages";--> statement-breakpoint
CREATE POLICY stages_update ON "stages"
    FOR UPDATE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'))
    WITH CHECK (parish_id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'));--> statement-breakpoint


-- ---- cohorts ---------------------------------------------------------------
-- Also configuration. Activating a cohort changes what the public sign-up form
-- enrols into, so it is not a catechist-level act.
DROP POLICY IF EXISTS cohorts_select ON "cohorts";--> statement-breakpoint
CREATE POLICY cohorts_select ON "cohorts"
    FOR SELECT TO authenticated
    USING (parish_id = auth_parish_id());--> statement-breakpoint

DROP POLICY IF EXISTS cohorts_insert ON "cohorts";--> statement-breakpoint
CREATE POLICY cohorts_insert ON "cohorts"
    FOR INSERT TO authenticated
    WITH CHECK (parish_id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'));--> statement-breakpoint

DROP POLICY IF EXISTS cohorts_update ON "cohorts";--> statement-breakpoint
CREATE POLICY cohorts_update ON "cohorts"
    FOR UPDATE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'))
    WITH CHECK (parish_id = auth_parish_id() AND auth_role() IN ('director', 'coordinator'));--> statement-breakpoint


-- ---- participants ----------------------------------------------------------
-- The PII table: names, addresses, birthdates, denomination of origin
-- (GDPR Art. 9), marriage status, and free-text pastoral notes.
-- participants:write — director, coordinator, catechist.
--
-- The WITH CHECK on INSERT is what stops a client forging `parish_id`
-- (BACKLOG SEC-7): the value the browser sends must equal the caller's own
-- parish or the insert is rejected, whatever the application does.
DROP POLICY IF EXISTS participants_select ON "participants";--> statement-breakpoint
CREATE POLICY participants_select ON "participants"
    FOR SELECT TO authenticated
    USING (parish_id = auth_parish_id());--> statement-breakpoint

DROP POLICY IF EXISTS participants_insert ON "participants";--> statement-breakpoint
CREATE POLICY participants_insert ON "participants"
    FOR INSERT TO authenticated
    WITH CHECK (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    );--> statement-breakpoint

DROP POLICY IF EXISTS participants_update ON "participants";--> statement-breakpoint
CREATE POLICY participants_update ON "participants"
    FOR UPDATE TO authenticated
    USING (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    )
    WITH CHECK (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    );--> statement-breakpoint


-- ---- sponsors --------------------------------------------------------------
DROP POLICY IF EXISTS sponsors_select ON "sponsors";--> statement-breakpoint
CREATE POLICY sponsors_select ON "sponsors"
    FOR SELECT TO authenticated
    USING (parish_id = auth_parish_id());--> statement-breakpoint

DROP POLICY IF EXISTS sponsors_insert ON "sponsors";--> statement-breakpoint
CREATE POLICY sponsors_insert ON "sponsors"
    FOR INSERT TO authenticated
    WITH CHECK (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    );--> statement-breakpoint

DROP POLICY IF EXISTS sponsors_update ON "sponsors";--> statement-breakpoint
CREATE POLICY sponsors_update ON "sponsors"
    FOR UPDATE TO authenticated
    USING (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    )
    WITH CHECK (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    );--> statement-breakpoint


-- ---- sessions --------------------------------------------------------------
-- A catechist runs sessions, so a catechist may create and edit them.
DROP POLICY IF EXISTS sessions_select ON "sessions";--> statement-breakpoint
CREATE POLICY sessions_select ON "sessions"
    FOR SELECT TO authenticated
    USING (parish_id = auth_parish_id());--> statement-breakpoint

DROP POLICY IF EXISTS sessions_insert ON "sessions";--> statement-breakpoint
CREATE POLICY sessions_insert ON "sessions"
    FOR INSERT TO authenticated
    WITH CHECK (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    );--> statement-breakpoint

DROP POLICY IF EXISTS sessions_update ON "sessions";--> statement-breakpoint
CREATE POLICY sessions_update ON "sessions"
    FOR UPDATE TO authenticated
    USING (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    )
    WITH CHECK (
        parish_id = auth_parish_id()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
    );--> statement-breakpoint


-- ---- attendance ------------------------------------------------------------
-- No `parish_id` column. Scoped through `participants`, the same path the
-- DATA-3 fix in src/routes/settings/index.tsx takes.
--
-- DATABASE.md §4 notes that `attendance` has TWO tenancy paths — participant
-- and session — that nothing forces to agree, so a row could attach a
-- participant in parish A to a session in parish B. The write policies here
-- require BOTH ends to be in the caller's parish, which closes that.
--
-- The client writes attendance with a single `upsert` on
-- UNIQUE(session_id, participant_id) (BACKLOG DATA-2), which needs INSERT and
-- UPDATE to both pass. They are deliberately symmetric.
DROP POLICY IF EXISTS attendance_select ON "attendance";--> statement-breakpoint
CREATE POLICY attendance_select ON "attendance"
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "attendance".participant_id
              AND p.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint

DROP POLICY IF EXISTS attendance_insert ON "attendance";--> statement-breakpoint
CREATE POLICY attendance_insert ON "attendance"
    FOR INSERT TO authenticated
    WITH CHECK (
        auth_role() IN ('director', 'coordinator', 'catechist')
        AND EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "attendance".participant_id
              AND p.parish_id = auth_parish_id()
        )
        AND EXISTS (
            SELECT 1 FROM "sessions" s
            WHERE s.id = "attendance".session_id
              AND s.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint

DROP POLICY IF EXISTS attendance_update ON "attendance";--> statement-breakpoint
CREATE POLICY attendance_update ON "attendance"
    FOR UPDATE TO authenticated
    USING (
        auth_role() IN ('director', 'coordinator', 'catechist')
        AND EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "attendance".participant_id
              AND p.parish_id = auth_parish_id()
        )
    )
    WITH CHECK (
        auth_role() IN ('director', 'coordinator', 'catechist')
        AND EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "attendance".participant_id
              AND p.parish_id = auth_parish_id()
        )
        AND EXISTS (
            SELECT 1 FROM "sessions" s
            WHERE s.id = "attendance".session_id
              AND s.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint


-- ---- sacraments_received ---------------------------------------------------
-- Canonical parish records. Also no `parish_id`; scoped through `participants`.
--
-- Write is allowed to catechists because that matches the role model in
-- src/lib/auth.tsx (participants:write) and the existing UI, which a catechist
-- uses to record a rite. Whether correcting a sacramental record should instead
-- be a supervisory act restricted to director/coordinator is a decision for the
-- parish, not for this migration to make silently. There is no DELETE policy:
-- a canonical record is not something the browser may destroy.
DROP POLICY IF EXISTS sacraments_received_select ON "sacraments_received";--> statement-breakpoint
CREATE POLICY sacraments_received_select ON "sacraments_received"
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "sacraments_received".participant_id
              AND p.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint

DROP POLICY IF EXISTS sacraments_received_insert ON "sacraments_received";--> statement-breakpoint
CREATE POLICY sacraments_received_insert ON "sacraments_received"
    FOR INSERT TO authenticated
    WITH CHECK (
        auth_role() IN ('director', 'coordinator', 'catechist')
        AND EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "sacraments_received".participant_id
              AND p.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint

DROP POLICY IF EXISTS sacraments_received_update ON "sacraments_received";--> statement-breakpoint
CREATE POLICY sacraments_received_update ON "sacraments_received"
    FOR UPDATE TO authenticated
    USING (
        auth_role() IN ('director', 'coordinator', 'catechist')
        AND EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "sacraments_received".participant_id
              AND p.parish_id = auth_parish_id()
        )
    )
    WITH CHECK (
        auth_role() IN ('director', 'coordinator', 'catechist')
        AND EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "sacraments_received".participant_id
              AND p.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint


-- ---- stage_transitions -----------------------------------------------------
-- The audit log: who moved whom, when, and through which rite. Append-only.
--
-- There is deliberately NO UPDATE policy and NO DELETE policy, so a recorded
-- transition cannot be rewritten or erased from the browser. That is the whole
-- point of an audit trail, and DATABASE.md §6.2 row 9 flagged its absence as a
-- loss of tamper-evidence.
--
-- `recorded_by = auth.uid()` is BACKLOG SEC-7 for this table: the column is
-- sent by the client (use-participants.ts:349) and is now pinned to the
-- session, so it cannot be attributed to someone else.
DROP POLICY IF EXISTS stage_transitions_select ON "stage_transitions";--> statement-breakpoint
CREATE POLICY stage_transitions_select ON "stage_transitions"
    FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "stage_transitions".participant_id
              AND p.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint

DROP POLICY IF EXISTS stage_transitions_insert ON "stage_transitions";--> statement-breakpoint
CREATE POLICY stage_transitions_insert ON "stage_transitions"
    FOR INSERT TO authenticated
    WITH CHECK (
        recorded_by = auth.uid()
        AND auth_role() IN ('director', 'coordinator', 'catechist')
        AND EXISTS (
            SELECT 1 FROM "participants" p
            WHERE p.id = "stage_transitions".participant_id
              AND p.parish_id = auth_parish_id()
        )
    );--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- Part 4 — resolve_unmarked_attendance()
--
-- Not in SEC-4's table list, but leaving it as it was would have made the rest
-- of this file cosmetic. It is SECURITY DEFINER, so it bypasses every policy
-- above; it had EXECUTE granted to PUBLIC including `anon`; it had no
-- `SET search_path`, which is a privilege-escalation vector in any SECURITY
-- DEFINER function; and its UPDATE was global across all parishes
-- (DATABASE.md §6.4).
--
-- So after revoking every table grant from `anon`, an anonymous
-- POST /rest/v1/rpc/resolve_unmarked_attendance would still have rewritten
-- attendance rows in every parish. Fixed here in one place:
--   * search_path pinned;
--   * the UPDATE scoped to the caller's own parish;
--   * a NULL parish (no session, no profile) resolves nothing rather than
--     everything — it fails closed;
--   * EXECUTE revoked from PUBLIC and anon.
--
-- The call site (src/routes/__root.tsx:195) fires once per login, so a caller
-- always exists and auth_parish_id() is populated.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION resolve_unmarked_attendance()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
    UPDATE attendance
    SET status = 'absent'
    FROM sessions
    WHERE attendance.session_id = sessions.id
      AND attendance.status = 'unmarked'
      AND sessions.date < current_date
      AND auth_parish_id() IS NOT NULL
      AND sessions.parish_id = auth_parish_id();
$$;--> statement-breakpoint

REVOKE ALL ON FUNCTION resolve_unmarked_attendance() FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION resolve_unmarked_attendance() FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT EXECUTE ON FUNCTION resolve_unmarked_attendance() TO authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT EXECUTE ON FUNCTION resolve_unmarked_attendance() TO service_role;
    END IF;
END $$;
