-- Fix link_profile_to_auth_user(): `min(uuid)` does not exist in Postgres.
--
-- 0010 used `SELECT count(*), min(u.id) INTO ...` to fetch the count and the
-- single id in one pass. There is no min() aggregate for uuid, so the function
-- threw `function min(uuid) does not exist` on EVERY call — it had never
-- successfully run. Found when linking a real director's profile.
--
-- Replaced with (array_agg(id))[1], which is well-defined for any type. The
-- guard clauses immediately below already refuse when the count is not exactly
-- one, so taking the first element is only ever reached for a single row.
--
-- Everything else is byte-identical to 0010.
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

    SELECT count(*), (array_agg(u.id))[1] INTO v_auth_count, v_auth_id
    FROM auth.users u
    WHERE lower(u.email) = v_email;

    SELECT count(*), (array_agg(p.id))[1] INTO v_prof_count, v_profile_id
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

    IF v_profile_id = v_auth_id THEN
        RETURN QUERY SELECT v_profile_id, v_auth_id, 0::bigint;
        RETURN;
    END IF;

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
$$;
