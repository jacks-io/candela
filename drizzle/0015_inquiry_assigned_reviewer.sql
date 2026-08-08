-- Assignment is not review. They were the same column, and that was wrong.
--
-- `reviewed_by` records who ACTED on an inquiry — it is set when someone
-- triages or admits. Assignment is who OWNS it from the moment it arrives,
-- before anyone has done anything. Reusing `reviewed_by` for both would mean an
-- untouched inquiry claiming it had already been reviewed, and would leave the
-- queue unable to answer the only question that matters when something has been
-- sitting for nine days: WHO is supposed to pick this up?
--
-- The design docs call the assigned reviewer a launch requirement rather than
-- polish, for a blunt reason: an unanswered form is worse than no form. Someone
-- worked up the courage to write to a church and heard nothing, and "everyone's
-- job" is how that happens.

ALTER TABLE "inquiries"
    ADD COLUMN "assigned_reviewer_id" uuid REFERENCES "profiles"("id") ON DELETE SET NULL;
--> statement-breakpoint

-- Parish-level default. A hardcoded uuid in a trigger would be a second place
-- to remember when staff change; a column is one place, and a future settings
-- screen edits it without a migration.
ALTER TABLE "parishes"
    ADD COLUMN "default_reviewer_id" uuid REFERENCES "profiles"("id") ON DELETE SET NULL;
--> statement-breakpoint

CREATE INDEX IF NOT EXISTS "inquiries_assigned_reviewer_idx"
    ON "inquiries" ("assigned_reviewer_id") WHERE "deleted_at" IS NULL;
--> statement-breakpoint

-- Assign on arrival, via a trigger rather than by rewriting submit_inquiry().
-- The function is SECURITY DEFINER and carries the rate limiter and the tenancy
-- derivation; a trigger adds this without touching any of that, and also covers
-- rows created by staff entry or import, which never go through the function.
CREATE OR REPLACE FUNCTION inquiries_assign_default_reviewer()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NEW.assigned_reviewer_id IS NULL THEN
        SELECT p.default_reviewer_id INTO NEW.assigned_reviewer_id
        FROM parishes p WHERE p.id = NEW.parish_id;
    END IF;
    RETURN NEW;
END;
$$;
--> statement-breakpoint

REVOKE ALL ON FUNCTION inquiries_assign_default_reviewer() FROM PUBLIC;
--> statement-breakpoint

-- Fires before inquiries_set_updated_at: BEFORE triggers run in name order and
-- "assign" sorts before "set".
CREATE TRIGGER inquiries_assign_reviewer
    BEFORE INSERT ON "inquiries"
    FOR EACH ROW EXECUTE FUNCTION inquiries_assign_default_reviewer();
