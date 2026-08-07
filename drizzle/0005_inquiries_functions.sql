-- ============================================================================
-- 0005 — inquiries triggers, promote_inquiry(), retention job
-- ============================================================================
-- Custom migration (`drizzle-kit generate --custom`): triggers and functions
-- are outside Drizzle's DDL surface, so this file is hand-written and its
-- snapshot is a copy of 0004's. `db:generate` will not re-emit any of it.
--
-- Three rules every function here obeys, each a direct correction of
-- resolve_unmarked_attendance() (DATABASE.md §7, risk #6):
--   1. SET search_path = public          -- SECURITY DEFINER without it is the
--                                           textbook privilege-escalation path
--   2. REVOKE EXECUTE FROM PUBLIC        -- the existing function is callable
--                                           by anon over /rest/v1/rpc/
--   3. Scheduled by pg_cron, not a page-load useEffect
-- ============================================================================


-- ----------------------------------------------------------------------------
-- 1. Shared updated_at trigger (DATABASE.md §11.6).
--
-- `updated_at` is currently maintained by hand in the hooks
-- (use-sponsors.ts:93, use-sessions.ts:139, use-participants.ts:211), so any
-- write from the kiosk, a SQL console or another client leaves it stale.
-- `inquiries` is the first table in this schema to get it right. Attaching the
-- same trigger to participants/sponsors/sessions is a follow-up item.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;--> statement-breakpoint

DROP TRIGGER IF EXISTS inquiries_set_updated_at ON inquiries;--> statement-breakpoint

CREATE TRIGGER inquiries_set_updated_at
    BEFORE UPDATE ON inquiries
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- 2. Lifecycle guard.
--
-- An INTAKE queue, not an approval queue. The Church does not reject
-- inquirers: `referred` and `held` are ordinary outcomes, and `declined` is a
-- rare director-only exception that must carry a reason.
--
-- A CHECK constraint cannot see OLD, so transition legality is a trigger.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION inquiries_guard_transition()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_legal boolean;
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        v_legal := (OLD.status::text, NEW.status::text) IN (
            -- from new
            ('new','contacted'), ('new','held'), ('new','referred'),
            ('new','admitted'), ('new','withdrawn'), ('new','duplicate'),
            ('new','spam'), ('new','declined'),
            -- from contacted (the longest-lived state)
            ('contacted','held'), ('contacted','referred'),
            ('contacted','admitted'), ('contacted','withdrawn'),
            ('contacted','duplicate'), ('contacted','spam'),
            ('contacted','declined'),
            -- from held (waiting on the inquirer, a document, a next cohort)
            ('held','contacted'), ('held','referred'), ('held','admitted'),
            ('held','withdrawn'), ('held','duplicate'), ('held','declined'),
            -- from referred (sent to another parish/program; they may return)
            ('referred','contacted'), ('referred','admitted'),
            ('referred','withdrawn'), ('referred','duplicate'),
            -- correction paths. Without these, recovery from a mis-tap is a
            -- hand-written UPDATE against production, which is how audit
            -- trails get falsified (DATABASE.md §2.10).
            ('declined','contacted'),
            ('withdrawn','contacted'),
            ('duplicate','new'),
            ('spam','new')
            -- deliberately absent: anything FROM 'admitted'. Once a
            -- participants row exists, that row owns the lifecycle. Two
            -- competing answers to "did this person leave?" is the split-brain
            -- that cohort_year-vs-cohorts produced (BACKLOG DB-1).
        );

        IF NOT v_legal THEN
            RAISE EXCEPTION 'illegal inquiry transition % -> %',
                OLD.status, NEW.status
                USING ERRCODE = 'check_violation';
        END IF;

        NEW.status_changed_at := now();
    END IF;

    IF NEW.status = 'admitted' AND (
           NEW.derived_type IS NULL
        OR NEW.derived_type_rationale IS NULL
        OR NEW.promoted_participant_id IS NULL
        OR NEW.reviewed_by IS NULL
    ) THEN
        RAISE EXCEPTION 'admitted requires derived_type, derived_type_rationale, promoted_participant_id and reviewed_by'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.status = 'declined' AND NEW.decline_reason IS NULL THEN
        RAISE EXCEPTION 'declined requires decline_reason'
            USING ERRCODE = 'check_violation';
    END IF;

    IF NEW.status = 'duplicate' AND NEW.duplicate_of_id IS NULL THEN
        RAISE EXCEPTION 'duplicate requires duplicate_of_id'
            USING ERRCODE = 'check_violation';
    END IF;

    -- The promotion link is write-once.
    IF OLD.promoted_participant_id IS NOT NULL
       AND NEW.promoted_participant_id IS DISTINCT FROM OLD.promoted_participant_id THEN
        RAISE EXCEPTION 'promoted_participant_id is immutable once set'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END $$;--> statement-breakpoint

DROP TRIGGER IF EXISTS inquiries_transition_guard ON inquiries;--> statement-breakpoint

-- Fires after inquiries_set_updated_at (BEFORE triggers run in name order).
CREATE TRIGGER inquiries_transition_guard
    BEFORE UPDATE ON inquiries
    FOR EACH ROW EXECUTE FUNCTION inquiries_guard_transition();--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- 3. promote_inquiry() — inquiry -> participant, in ONE transaction.
--
-- The insert and the link must not be two statements. useRecordTransition
-- (DATABASE.md §11.2) splits an equivalent pair and can leave an audit entry
-- contradicting reality.
--
-- NOTHING here derives a canonical type. `p_type` and `p_rationale` come from
-- the director. `catechumen` means *unbaptized* — a determination from
-- evidence, not a self-declaration, and silently defaulting it is a live bug
-- (BACKLOG DOM-3, use-walk-in.ts:22).
--
-- NOTE (BACKLOG DB-1): participants.cohort_year is still `text` with no FK, so
-- this function copies cohorts.name. After the cohort_year -> cohort_id
-- expand/migrate/contract lands, replace that lookup with `v_inq.cohort_id`.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION promote_inquiry(
    p_inquiry_id       uuid,
    p_type             participant_type,
    p_current_stage_id uuid,
    p_rationale        text,
    p_status           text DEFAULT 'active',
    p_actor_id         uuid DEFAULT NULL
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER              -- respects RLS; the caller must be a director
SET search_path = public
AS $$
DECLARE
    v_inq          inquiries%rowtype;
    v_actor        uuid;
    v_stage_parish uuid;
    v_stage_track  text;
    v_want_track   text;
    v_cohort_name  text;
    v_participant  uuid;
BEGIN
    -- auth.uid() wins when present, so an authenticated caller can never
    -- impersonate. p_actor_id is honoured only in a server context where
    -- auth.uid() is NULL — which is every context until SEC-3 lands.
    v_actor := coalesce(auth.uid(), p_actor_id);
    IF v_actor IS NULL THEN
        RAISE EXCEPTION 'promote_inquiry requires an actor: no auth.uid() and no p_actor_id';
    END IF;

    IF p_rationale IS NULL OR length(btrim(p_rationale)) = 0 THEN
        RAISE EXCEPTION 'promote_inquiry requires a derivation rationale: why this type and not another?';
    END IF;

    IF p_status NOT IN ('active','inactive','withdrawn','completed','pending') THEN
        RAISE EXCEPTION 'invalid participant status %', p_status;
    END IF;

    SELECT * INTO v_inq
    FROM inquiries
    WHERE id = p_inquiry_id AND deleted_at IS NULL
    FOR UPDATE;                -- serialises concurrent promotions

    IF NOT FOUND THEN
        RAISE EXCEPTION 'inquiry % not found', p_inquiry_id;
    END IF;

    IF v_inq.status NOT IN ('new','contacted','held','referred') THEN
        RAISE EXCEPTION 'inquiry % is %, not promotable', p_inquiry_id, v_inq.status;
    END IF;

    -- The stage must belong to the same parish AND the right track. The
    -- kiosk's `sortOrder === 1` guess is a known bug: both tracks have a
    -- sortOrder 1 stage, so a confirmation candidate can land in "Inquiry
    -- Period". Promotion picks deliberately or refuses.
    SELECT parish_id, track INTO v_stage_parish, v_stage_track
    FROM stages WHERE id = p_current_stage_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'stage % not found', p_current_stage_id;
    END IF;
    IF v_stage_parish <> v_inq.parish_id THEN
        RAISE EXCEPTION 'stage % belongs to another parish', p_current_stage_id;
    END IF;

    v_want_track := CASE WHEN p_type = 'confirmation_candidate'
                         THEN 'confirmation' ELSE 'ocia' END;
    IF v_stage_track <> v_want_track THEN
        RAISE EXCEPTION 'stage % is on track %, but type % belongs on track %',
            p_current_stage_id, v_stage_track, p_type, v_want_track;
    END IF;

    SELECT name INTO v_cohort_name FROM cohorts WHERE id = v_inq.cohort_id;

    INSERT INTO participants (
        first_name, last_name, email, phone, zip,
        type, current_stage_id, status,
        denomination_of_origin,
        cohort_year, parish_id, created_by
    ) VALUES (
        v_inq.first_name, v_inq.last_name, v_inq.email, v_inq.phone,
        v_inq.postal_code,
        p_type::text, p_current_stage_id, p_status,
        -- Carried only when they said they were baptized somewhere other than
        -- the Catholic Church. NOT a sacraments_received row: "I think so, in
        -- Ohio" is not a canonical record (BACKLOG DOM-8).
        CASE WHEN v_inq.baptism_status = 'yes'
              AND coalesce(v_inq.raised_catholic, 'no') <> 'yes'
             THEN v_inq.baptism_tradition END,
        v_cohort_name, v_inq.parish_id, v_actor
    )
    RETURNING id INTO v_participant;

    UPDATE inquiries
    SET status                  = 'admitted',
        derived_type            = p_type,
        derived_type_rationale  = p_rationale,
        promoted_participant_id = v_participant,
        promoted_by             = v_actor,
        promoted_at             = now(),
        reviewed_by             = coalesce(reviewed_by, v_actor),
        reviewed_at             = coalesce(reviewed_at, now())
    WHERE id = p_inquiry_id;

    RETURN v_participant;
END $$;--> statement-breakpoint

REVOKE ALL ON FUNCTION promote_inquiry(uuid, participant_type, uuid, text, text, uuid) FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION promote_inquiry(uuid, participant_type, uuid, text, text, uuid) FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        GRANT EXECUTE ON FUNCTION promote_inquiry(uuid, participant_type, uuid, text, text, uuid) TO authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT EXECUTE ON FUNCTION promote_inquiry(uuid, participant_type, uuid, text, text, uuid) TO service_role;
    END IF;
END $$;--> statement-breakpoint


-- ----------------------------------------------------------------------------
-- 4. purge_inquiries() — the retention job.
--
-- Inquiries are the only PII in this system belonging to people who never
-- joined anything. The clock is status_changed_at, served by
-- inquiries_retention_idx.
--
-- The interval literals are PROPOSALS pending the parish's or diocese's actual
-- records policy. Each is one literal to change.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION purge_inquiries()
RETURNS TABLE (step text, rows_affected bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    n bigint;
BEGIN
    -- An abandoned queue must not become a permanent PII store. Goes through
    -- the guard trigger, so status_changed_at is reset correctly.
    UPDATE inquiries SET status = 'withdrawn'
    WHERE status IN ('new','contacted','held','referred')
      AND status_changed_at < now() - interval '180 days'
      AND deleted_at IS NULL;
    GET DIAGNOSTICS n = ROW_COUNT;
    step := 'aged_out_to_withdrawn'; rows_affected := n; RETURN NEXT;

    UPDATE inquiries SET deleted_at = now()
    WHERE deleted_at IS NULL
      AND (   (status IN ('declined','withdrawn','referred') AND status_changed_at < now() - interval '12 months')
           OR (status = 'duplicate' AND status_changed_at < now() - interval '90 days')
           OR (status = 'spam'));
    GET DIAGNOSTICS n = ROW_COUNT;
    step := 'soft_deleted'; rows_affected := n; RETURN NEXT;

    -- The one place in this design that destroys data, deliberately confined
    -- to rows that were never a participant and never will be. `admitted` is
    -- never hard-deleted: it is the consent record and the type-derivation
    -- audit (see redact_inquiry(), a follow-up item).
    DELETE FROM inquiries
    WHERE status <> 'admitted'
      AND (   (status = 'spam'      AND status_changed_at < now() - interval '30 days')
           OR (status = 'duplicate' AND status_changed_at < now() - interval '90 days')
           OR (status IN ('declined','withdrawn','referred')
               AND status_changed_at < now() - interval '24 months'));
    GET DIAGNOSTICS n = ROW_COUNT;
    step := 'hard_deleted'; rows_affected := n; RETURN NEXT;

    -- Once the daily salt is destroyed the fingerprint is noise, not
    -- pseudonymous data. This is what makes the retention above a genuine
    -- erasure rather than a promise.
    UPDATE inquiries
    SET submitter_fingerprint = NULL, fingerprint_salt_date = NULL
    WHERE submitter_fingerprint IS NOT NULL
      AND fingerprint_salt_date < current_date - 30;
    GET DIAGNOSTICS n = ROW_COUNT;
    step := 'fingerprints_neutralised'; rows_affected := n; RETURN NEXT;

    RETURN;
END $$;--> statement-breakpoint

REVOKE ALL ON FUNCTION purge_inquiries() FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION purge_inquiries() FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON FUNCTION purge_inquiries() FROM authenticated;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT EXECUTE ON FUNCTION purge_inquiries() TO service_role;
    END IF;
END $$;--> statement-breakpoint

-- Retention that only runs when a director opens a browser tab is not
-- retention. A parish with nobody logged in for three weeks must still have
-- its spam purged.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        PERFORM cron.unschedule('purge-inquiries')
        WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'purge-inquiries');
        PERFORM cron.schedule('purge-inquiries', '30 3 * * *', 'SELECT purge_inquiries()');
    ELSE
        RAISE WARNING 'pg_cron is not installed: purge_inquiries() was created but NOT scheduled. Enable pg_cron in the Supabase dashboard (Database > Extensions) and run: SELECT cron.schedule(''purge-inquiries'', ''30 3 * * *'', ''SELECT purge_inquiries()'');';
    END IF;
END $$;
