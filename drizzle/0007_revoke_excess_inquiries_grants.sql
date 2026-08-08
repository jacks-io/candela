-- Revoke privileges Supabase's DEFAULT PRIVILEGES handed `authenticated` at
-- CREATE TABLE time.
--
-- 0006 does the right thing on its own terms:
--     REVOKE ALL ON TABLE "inquiries" FROM PUBLIC;
--     GRANT SELECT, INSERT, UPDATE ON TABLE "inquiries" TO authenticated;
--
-- but `PUBLIC` and `authenticated` are different grantees. Supabase ships
-- ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ... TO authenticated,
-- so the table was born with the full set and revoking from PUBLIC left it.
-- Verification after applying 0006 showed authenticated holding DELETE,
-- TRUNCATE, REFERENCES and TRIGGER in addition to the intended three.
--
-- Why this matters, in order of severity:
--
--   TRUNCATE  bypasses row level security completely. RLS cannot stop it, so
--             the three staff policies are no defence — the whole intake queue
--             could be emptied in one statement.
--   DELETE    is currently blocked by RLS (there is no DELETE policy), but the
--             design is soft delete via deleted_at. A hard delete of an inquiry
--             destroys the record of someone having contacted the parish.
--   REFERENCES / TRIGGER  are schema-modification rights no application role
--             needs.
--
-- anon holds nothing, which 0006 got right and is the load-bearing part.

REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON TABLE "inquiries" FROM authenticated;
--> statement-breakpoint

-- Belt and braces: restate the intended grant so the end state is explicit in
-- one place rather than being the residue of a grant and two revokes.
GRANT SELECT, INSERT, UPDATE ON TABLE "inquiries" TO authenticated;
