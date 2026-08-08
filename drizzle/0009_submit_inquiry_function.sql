-- ============================================================================
-- 0009 — submit_inquiry(): the ONE write path for the public sign-up form
-- ============================================================================
-- Custom migration (`drizzle-kit generate --custom`). Functions are outside
-- Drizzle's DDL surface, so this file is hand-written and its snapshot is a
-- copy of 0008's. `db:generate` will not re-emit any of it, and it introduces
-- no table, column, index or constraint — so it cannot drift `schema.ts`
-- (BACKLOG DB-2).
--
-- ── The single most important statement in this file ────────────────────────
--
--     REVOKE ALL ON FUNCTION submit_inquiry(...) FROM PUBLIC, anon;
--
-- `EXECUTE` on a new function defaults to PUBLIC, and Supabase additionally
-- ships `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ... TO anon,
-- authenticated`. Left alone, this function would be reachable as
-- `POST /rest/v1/rpc/submit_inquiry` with the anon key that ships in every
-- browser bundle — a second URL for the same write, on a hostname we do not
-- control, with our edge nowhere in the request path. Every bot mitigation in
-- `src/lib/server/submit-inquiry.ts` (honeypot, HMAC dwell token, fingerprint)
-- lives at that edge, so publishing that URL does not weaken the defence, it
-- removes it. See README.md §C1 and access-control.md §3.4.
--
-- `service_role` is the only grantee. It reaches this function from the
-- TanStack server function and nowhere else.
--
-- ── What the function guarantees ────────────────────────────────────────────
--
--   * `parish_id` and `cohort_id` are DERIVED here from the one
--     enrollment-open cohort. They are not parameters. A client cannot
--     retarget a submission at another parish or a closed cohort (SEC-7).
--   * `status`, `source` and `consent_contact` are literals, not parameters.
--   * NOTHING derives `derived_type`. `catechumen` means *unbaptized* — a
--     determination from evidence, not a self-declaration (BACKLOG DOM-3).
--     Only the raw baptism answers are stored; a director sets the canonical
--     type at review, with a rationale, through promote_inquiry().
--   * The rate limit and the INSERT are one statement pair inside one
--     transaction, serialised by an advisory lock on the fingerprint. Check
--     and write cannot interleave, unlike the delete-then-insert attendance
--     path this codebase is still recovering from (BACKLOG DATA-1/DATA-2).
--   * Both unique conflicts — `inquiries_submission_token_uniq` and the narrow
--     `inquiries_open_identity_uniq` — are absorbed with ON CONFLICT DO
--     NOTHING and reported as `duplicate`. The caller maps that to the same
--     response as `accepted`: a distinguishable "already exists" is a
--     membership oracle for religious affiliation (README.md §C5).
--   * Closed enrollment returns a distinguishable `closed` result rather than
--     an exception. An exception message names tables and constraints; a
--     result code names nothing.
-- ============================================================================

CREATE OR REPLACE FUNCTION submit_inquiry(
    p_submission_token       uuid,
    p_first_name             text,
    p_last_name              text,
    p_preferred_name         text,
    p_email                  text,
    p_phone                  text,
    p_preferred_contact      contact_method,
    p_is_adult               boolean,
    p_guardian_name          text,
    p_guardian_email         text,
    p_guardian_phone         text,
    p_baptism_status         tri_state,
    p_baptism_tradition      text,
    p_raised_catholic        tri_state,
    p_has_baptism_record     tri_state,
    p_interest_note          text,
    p_how_heard              text,
    p_privacy_notice_version text,
    p_fingerprint_hex        text,
    p_fingerprint_salt_date  date,
    p_time_to_submit_ms      integer
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER            -- `inquiries` has no anon grant and no anon policy;
                            -- this is the only path that writes it.
SET search_path = public    -- mandatory on any SECURITY DEFINER function: the
                            -- omission in resolve_unmarked_attendance() is the
                            -- textbook escalation vector (DATABASE.md §7 #6).
AS $$
DECLARE
    -- Per-fingerprint ceilings. This parish sees single-digit inquiries per
    -- WEEK, so these are not throughput limits, they are circuit breakers.
    -- Generous enough for a family sharing one phone at a parish event.
    c_hour_limit   constant integer := 5;
    c_day_limit    constant integer := 15;
    -- Parish-wide breaker. Two digits in an hour is an incident, not a busy
    -- day; 500/day exists so a flood that defeats everything else still stops.
    c_parish_limit constant integer := 500;

    v_open_count integer;
    v_parish_id  uuid;
    v_cohort_id  uuid;
    v_fingerprint bytea;
    v_hits_hour  integer := 0;
    v_hits_day   integer := 0;
    v_hits_parish integer := 0;
    v_inquiry_id uuid;
BEGIN
    -- ---------------------------------------------------------------------
    -- 1. Tenancy, derived. Never accepted from the caller.
    --
    -- `cohorts_one_open_per_parish` makes >1 open cohort per parish
    -- structurally impossible, so >1 row here means >1 parish — which this
    -- single-parish deployment has no way to disambiguate without a hostname
    -- or an explicit selector (backend.md §9 Q4). Fail closed and loudly in
    -- the server log, opaquely to the caller.
    -- ---------------------------------------------------------------------
    SELECT count(*) INTO v_open_count
    FROM cohorts c
    WHERE c.enrollment_state = 'open'
      AND (c.signup_opens_at  IS NULL OR now() >= c.signup_opens_at)
      AND (c.signup_closes_at IS NULL OR now() <  c.signup_closes_at);

    IF v_open_count = 0 THEN
        RETURN jsonb_build_object('result', 'closed');
    END IF;

    IF v_open_count > 1 THEN
        RAISE WARNING 'submit_inquiry: % enrollment-open cohorts across parishes; cannot derive tenancy', v_open_count;
        RETURN jsonb_build_object('result', 'unavailable');
    END IF;

    SELECT c.parish_id, c.id INTO v_parish_id, v_cohort_id
    FROM cohorts c
    WHERE c.enrollment_state = 'open'
      AND (c.signup_opens_at  IS NULL OR now() >= c.signup_opens_at)
      AND (c.signup_closes_at IS NULL OR now() <  c.signup_closes_at);

    -- ---------------------------------------------------------------------
    -- 2. Rate limit — atomic, in this transaction, keyed on the fingerprint.
    --
    -- The counter is `inquiries` itself, read through
    -- `inquiries_fingerprint_idx (submitter_fingerprint, created_at DESC)`,
    -- which exists for exactly this. A separate bucket table was rejected: it
    -- would be a table created by a migration and absent from `schema.ts`
    -- (the DB-2 wound, mirrored), and it would be born with Supabase's default
    -- grants to anon and authenticated — the defect 0007 had to clean up.
    --
    -- The advisory lock is what makes count-then-insert atomic. It is held for
    -- the remainder of this transaction and released on COMMIT or ROLLBACK.
    -- Without it two concurrent submissions sharing a fingerprint can both
    -- read "4 so far" and both insert.
    -- ---------------------------------------------------------------------
    IF p_fingerprint_hex IS NOT NULL THEN
        v_fingerprint := decode(p_fingerprint_hex, 'hex');

        PERFORM pg_advisory_xact_lock(hashtextextended(p_fingerprint_hex, 0));

        SELECT
            count(*) FILTER (WHERE i.created_at > now() - interval '1 hour'),
            count(*)
        INTO v_hits_hour, v_hits_day
        FROM inquiries i
        WHERE i.submitter_fingerprint = v_fingerprint
          AND i.created_at > now() - interval '24 hours';

        IF v_hits_hour >= c_hour_limit OR v_hits_day >= c_day_limit THEN
            RETURN jsonb_build_object('result', 'rate_limited');
        END IF;
    END IF;

    SELECT count(*) INTO v_hits_parish
    FROM inquiries i
    WHERE i.parish_id = v_parish_id
      AND i.created_at > now() - interval '24 hours';

    IF v_hits_parish >= c_parish_limit THEN
        RAISE WARNING 'submit_inquiry: parish % hit the daily circuit breaker (% rows/24h)', v_parish_id, v_hits_parish;
        RETURN jsonb_build_object('result', 'unavailable');
    END IF;

    -- ---------------------------------------------------------------------
    -- 3. The insert. One row, one table, server-derived tenancy.
    -- ---------------------------------------------------------------------
    INSERT INTO inquiries (
        parish_id, cohort_id,
        first_name, last_name, preferred_name,
        email, phone, preferred_contact,
        is_adult, guardian_name, guardian_email, guardian_phone,
        baptism_status, baptism_tradition, raised_catholic, has_baptism_record,
        interest_note, how_heard, locale,
        consent_contact, privacy_notice_version,
        status, source, submission_token,
        submitter_fingerprint, fingerprint_salt_date, time_to_submit_ms
    ) VALUES (
        v_parish_id, v_cohort_id,
        btrim(p_first_name),
        btrim(p_last_name),
        nullif(btrim(coalesce(p_preferred_name, '')), ''),
        nullif(lower(btrim(coalesce(p_email, ''))), ''),
        nullif(btrim(coalesce(p_phone, '')), ''),
        coalesce(p_preferred_contact, 'email'),
        p_is_adult,
        nullif(btrim(coalesce(p_guardian_name, '')), ''),
        nullif(lower(btrim(coalesce(p_guardian_email, ''))), ''),
        nullif(btrim(coalesce(p_guardian_phone, '')), ''),
        p_baptism_status,
        nullif(btrim(coalesce(p_baptism_tradition, '')), ''),
        p_raised_catholic,
        p_has_baptism_record,
        nullif(btrim(coalesce(p_interest_note, '')), ''),
        nullif(btrim(coalesce(p_how_heard, '')), ''),
        'en',       -- the public page is English-only; a preferred spoken
                    -- language arrives as free text, not as a locale.
        true,       -- consent: a literal. The row cannot exist without it, and
                    -- the caller refuses to reach here unless the box was
                    -- ticked. Never a parameter (SEC-7).
        p_privacy_notice_version,
        'new',          -- literal. An anonymous submitter cannot self-admit.
        'public_web',   -- literal.
        p_submission_token,
        v_fingerprint, p_fingerprint_salt_date, p_time_to_submit_ms
    )
    -- No conflict target: this absorbs BOTH the submission-token unique (the
    -- double POST) and the narrow open-identity unique (the impatient
    -- double-submitter), and would absorb any future one. It does NOT absorb
    -- CHECK or FK violations, which are bugs and must still raise.
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_inquiry_id;

    IF v_inquiry_id IS NULL THEN
        -- Idempotent. The first submission's row already exists; the caller
        -- returns exactly what it returns for a first submission.
        RETURN jsonb_build_object('result', 'duplicate');
    END IF;

    RETURN jsonb_build_object('result', 'accepted', 'inquiry_id', v_inquiry_id);
END $$;--> statement-breakpoint

-- ----------------------------------------------------------------------------
-- Grants. Read the header before changing anything here.
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION submit_inquiry(uuid, text, text, text, text, text, contact_method, boolean, text, text, text, tri_state, text, tri_state, tri_state, text, text, text, text, date, integer) FROM PUBLIC;--> statement-breakpoint

DO $$
BEGIN
    -- anon: the whole point. Its absence here is what keeps the public write
    -- path behind our edge instead of on *.supabase.co.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION submit_inquiry(uuid, text, text, text, text, text, contact_method, boolean, text, text, text, tri_state, text, tri_state, tri_state, text, text, text, text, date, integer) FROM anon;
    END IF;

    -- authenticated: staff logging a phone enquiry get `source = 'staff_entry'`
    -- through the table's INSERT policy, not through this function. This
    -- function hard-codes 'public_web' and derives the cohort from enrollment
    -- state, neither of which is right for a staff entry.
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON FUNCTION submit_inquiry(uuid, text, text, text, text, text, contact_method, boolean, text, text, text, tri_state, text, tri_state, tri_state, text, text, text, text, date, integer) FROM authenticated;
    END IF;

    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
        GRANT EXECUTE ON FUNCTION submit_inquiry(uuid, text, text, text, text, text, contact_method, boolean, text, text, text, tri_state, text, tri_state, tri_state, text, text, text, text, date, integer) TO service_role;
    END IF;
END $$;
