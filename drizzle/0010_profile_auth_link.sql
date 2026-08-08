-- ============================================================================
-- 0010 — Link `profiles` rows to `auth.users` rows (BACKLOG SEC-3)
-- ============================================================================
-- `profiles.id` is documented as "matches auth.users.id" (src/db/schema.ts:126)
-- and every RLS predicate in the system depends on it: `auth_parish_id()` and
-- `auth_role()` are both `SELECT ... FROM profiles WHERE id = auth.uid()`.
--
-- It was not true. The two staff profiles were seeded with invented UUIDs
-- before Supabase Auth was wired up at all, and `auth.users` was empty. Once
-- those people are given real auth accounts their `auth.uid()` will be a NEW,
-- Supabase-generated UUID that matches no profile — so `auth_role()` returns
-- NULL and they are locked out of their own parish's data.
--
-- Invited teammates do NOT have this problem: `inviteTeamMember`
-- (src/lib/server/invite-team-member.ts) creates the auth user first and
-- upserts the profile with `id = invited.user.id`. Only profiles that predate
-- auth need relinking, so this is a one-shot repair, not a routine path.
--
-- The repair is "repoint the profile's primary key at the auth user", NOT
-- "insert a second profile". Eight foreign keys reference `profiles(id)` and
-- they carry the whole history: who created each of the participants, who
-- recorded each stage transition, which catechist ran each session. Inserting
-- a fresh profile would orphan all of it and leave two rows for one person.
--
-- Part 1 makes the repoint safe (ON UPDATE CASCADE). Part 2 makes it a single
-- guarded, service-role-only call instead of eight hand-written UPDATEs.
--
-- >>> THIS MIGRATION LINKS NOTHING BY ITSELF. <<<
-- It installs the mechanism. Running it is a deliberate admin step, documented
-- at the bottom of this file, because creating an auth account for a named
-- member of parish staff is the parish's decision.
-- ============================================================================


-- ----------------------------------------------------------------------------
-- Part 1 — ON UPDATE CASCADE on every FK referencing profiles(id).
--
-- Without this, repointing a profile's PK raises a foreign-key violation on the
-- first child row. ON DELETE behaviour is preserved exactly as it was: the six
-- original constraints have no ON DELETE action (deleting a profile with
-- history is still refused, which is correct for an audit trail), and the two
-- `inquiries` constraints keep ON DELETE SET NULL.
-- ----------------------------------------------------------------------------
ALTER TABLE "sessions"
    DROP CONSTRAINT "sessions_catechist_id_profiles_id_fk",
    ADD CONSTRAINT "sessions_catechist_id_profiles_id_fk"
        FOREIGN KEY ("catechist_id") REFERENCES "profiles"("id")
        ON UPDATE CASCADE;--> statement-breakpoint

ALTER TABLE "sessions"
    DROP CONSTRAINT "sessions_created_by_profiles_id_fk",
    ADD CONSTRAINT "sessions_created_by_profiles_id_fk"
        FOREIGN KEY ("created_by") REFERENCES "profiles"("id")
        ON UPDATE CASCADE;--> statement-breakpoint

ALTER TABLE "stage_transitions"
    DROP CONSTRAINT "stage_transitions_recorded_by_profiles_id_fk",
    ADD CONSTRAINT "stage_transitions_recorded_by_profiles_id_fk"
        FOREIGN KEY ("recorded_by") REFERENCES "profiles"("id")
        ON UPDATE CASCADE;--> statement-breakpoint

ALTER TABLE "sacraments_received"
    DROP CONSTRAINT "sacraments_received_created_by_profiles_id_fk",
    ADD CONSTRAINT "sacraments_received_created_by_profiles_id_fk"
        FOREIGN KEY ("created_by") REFERENCES "profiles"("id")
        ON UPDATE CASCADE;--> statement-breakpoint

ALTER TABLE "sponsors"
    DROP CONSTRAINT "sponsors_created_by_profiles_id_fk",
    ADD CONSTRAINT "sponsors_created_by_profiles_id_fk"
        FOREIGN KEY ("created_by") REFERENCES "profiles"("id")
        ON UPDATE CASCADE;--> statement-breakpoint

ALTER TABLE "participants"
    DROP CONSTRAINT "participants_created_by_profiles_id_fk",
    ADD CONSTRAINT "participants_created_by_profiles_id_fk"
        FOREIGN KEY ("created_by") REFERENCES "profiles"("id")
        ON UPDATE CASCADE;--> statement-breakpoint

ALTER TABLE "inquiries"
    DROP CONSTRAINT "inquiries_reviewed_by_profiles_id_fk",
    ADD CONSTRAINT "inquiries_reviewed_by_profiles_id_fk"
        FOREIGN KEY ("reviewed_by") REFERENCES "profiles"("id")
        ON UPDATE CASCADE ON DELETE SET NULL;--> statement-breakpoint

ALTER TABLE "inquiries"
    DROP CONSTRAINT "inquiries_promoted_by_profiles_id_fk",
    ADD CONSTRAINT "inquiries_promoted_by_profiles_id_fk"
        FOREIGN KEY ("promoted_by") REFERENCES "profiles"("id")
        ON UPDATE CASCADE ON DELETE SET NULL;--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- Part 2 — link_profile_to_auth_user(email)
--
-- SECURITY DEFINER because `auth.users` is not readable by the app roles, and
-- because widening a policy or a grant to let a caller read `auth.users`
-- directly would be a far larger hole than one narrowly-scoped function.
--
-- Matching is by email, case-insensitively, and BOTH sides must resolve to
-- exactly one row. Email is the only thing the two records share — the whole
-- problem is that the UUIDs differ — so the function refuses every ambiguous
-- case rather than guessing which human it is looking at.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION link_profile_to_auth_user(p_email text)
RETURNS TABLE (old_profile_id uuid, new_profile_id uuid, rows_relinked bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
    v_email      text := lower(trim(p_email));
    v_auth_id    uuid;
    v_profile_id uuid;
    v_auth_count int;
    v_prof_count int;
BEGIN
    IF v_email IS NULL OR v_email = '' THEN
        RAISE EXCEPTION 'link_profile_to_auth_user: email is required';
    END IF;

    SELECT count(*), min(u.id) INTO v_auth_count, v_auth_id
    FROM auth.users u
    WHERE lower(u.email) = v_email;

    SELECT count(*), min(p.id) INTO v_prof_count, v_profile_id
    FROM profiles p
    WHERE lower(p.email) = v_email;

    IF v_auth_count = 0 THEN
        RAISE EXCEPTION
            'link_profile_to_auth_user: no auth.users row for %. Create the auth account first.', v_email;
    END IF;
    IF v_auth_count > 1 THEN
        RAISE EXCEPTION
            'link_profile_to_auth_user: % auth.users rows for %. Refusing to guess.', v_auth_count, v_email;
    END IF;
    IF v_prof_count = 0 THEN
        RAISE EXCEPTION
            'link_profile_to_auth_user: no profiles row for %. Nothing to link.', v_email;
    END IF;
    IF v_prof_count > 1 THEN
        RAISE EXCEPTION
            'link_profile_to_auth_user: % profiles rows for %. Refusing to guess.', v_prof_count, v_email;
    END IF;

    -- Already linked. Idempotent so the step is safe to re-run.
    IF v_profile_id = v_auth_id THEN
        RETURN QUERY SELECT v_profile_id, v_auth_id, 0::bigint;
        RETURN;
    END IF;

    -- A DIFFERENT profile already occupies the target id. That means someone
    -- was invited under a second address; relinking here would collide on the
    -- primary key and, worse, could merge two people's histories.
    IF EXISTS (SELECT 1 FROM profiles WHERE id = v_auth_id) THEN
        RAISE EXCEPTION
            'link_profile_to_auth_user: profile % already exists for auth user %. Resolve the duplicate by hand.', v_auth_id, v_email;
    END IF;

    UPDATE profiles SET id = v_auth_id WHERE id = v_profile_id;

    RETURN QUERY
    SELECT
        v_profile_id,
        v_auth_id,
        (SELECT count(*) FROM participants      WHERE created_by  = v_auth_id)
      + (SELECT count(*) FROM sponsors          WHERE created_by  = v_auth_id)
      + (SELECT count(*) FROM sacraments_received WHERE created_by = v_auth_id)
      + (SELECT count(*) FROM sessions          WHERE created_by  = v_auth_id)
      + (SELECT count(*) FROM sessions          WHERE catechist_id = v_auth_id)
      + (SELECT count(*) FROM stage_transitions WHERE recorded_by = v_auth_id)
      + (SELECT count(*) FROM inquiries         WHERE reviewed_by = v_auth_id)
      + (SELECT count(*) FROM inquiries         WHERE promoted_by = v_auth_id);
END;
$$;--> statement-breakpoint

-- Nobody reachable from the browser may call this. It rewrites primary keys
-- and reads auth.users; it belongs to an operator at a psql prompt or to a
-- service-role script that has already authenticated its caller (SEC-5).
REVOKE ALL ON FUNCTION link_profile_to_auth_user(text) FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION link_profile_to_auth_user(text) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON FUNCTION link_profile_to_auth_user(text) FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT EXECUTE ON FUNCTION link_profile_to_auth_user(text) TO service_role;
    END IF;
END $$;--> statement-breakpoint

COMMENT ON FUNCTION link_profile_to_auth_user(text) IS
    'BACKLOG SEC-3. Repoints a pre-auth profiles row at its real auth.users id, cascading to all FK children. Service-role only. Idempotent. See drizzle/0010_profile_auth_link.sql.';--> statement-breakpoint


-- ============================================================================
-- THE ADMIN STEP (run once per pre-auth profile, by a person, deliberately)
-- ============================================================================
--
--  1. The parish decides this person should have an account, and agrees a
--     delivery channel for the credential. Do not invent this decision.
--
--  2. Create the auth user with the SAME email as the profile row. Either:
--       * Supabase Dashboard → Authentication → Users → "Add user", or
--       * an invitation email via the existing team-invite flow.
--     Use the exact address in `profiles.email` — the link below matches on it.
--
--  3. Link:
--       select * from link_profile_to_auth_user('person@saintmichaelparish.org');
--     Returns the old id, the new id, and how many history rows followed.
--     Re-running it is a no-op.
--
--  4. Verify, as that user, that auth.uid() now resolves:
--       select auth.uid(), auth_role(), auth_parish_id();   -- all non-null
--
-- FOLLOW-UP, once every profile is linked (recommended, deliberately NOT done
-- here because it cannot be added while unlinked profiles exist):
--
--     alter table profiles
--         add constraint profiles_id_auth_users_id_fk
--         foreign key (id) references auth.users(id) on delete cascade;
--
-- That turns "profiles.id matches auth.users.id" from a comment into a
-- constraint. Note the ON DELETE CASCADE consequence: deleting an auth user
-- would then delete their profile, which the six ON DELETE-less FKs above
-- would in turn refuse if that profile has history. That is the right
-- outcome, but it is a behaviour change and should land with SEC-5/SEC-6,
-- which own the delete path in src/lib/server/manage-team-member.ts.
-- ============================================================================
