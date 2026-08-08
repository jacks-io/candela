-- Restore DELETE to staff, scoped by RLS. TRUNCATE stays revoked.
--
-- 0011 revoked DELETE, TRUNCATE, REFERENCES and TRIGGER from `authenticated`.
-- That was right for three of them and an over-correction for DELETE:
--
--   TRUNCATE  BYPASSES row level security. No policy can constrain it, so the
--             only defence is the grant. It stays revoked, permanently.
--   DELETE    is fully subject to RLS. Revoking it removed a legitimate
--             director action — deleting a participant, sponsor, cohort or
--             stage, and the Settings "Clear Data" flow — and pushed the fix
--             toward SECURITY DEFINER functions, which would move the
--             authorisation decision OUT of the policy layer we just built.
--
-- So: grant DELETE back, and let a policy decide who may delete what. Same
-- parish scoping as the SELECT/UPDATE policies, restricted to the two roles
-- that hold `participants:write` in src/lib/auth.tsx.
--
-- Two tables deliberately get NO delete policy:
--   parishes            deleting the tenant row is not an application action.
--   stage_transitions   the rite/progression audit trail is append-only. It is
--                       the record of what happened to a person; it does not
--                       get tidied up.
-- profiles is also excluded: removing a team member goes through the
-- service-role path in src/lib/server/manage-team-member.ts, which can also
-- delete the auth user. A raw row delete would orphan that.

GRANT DELETE ON TABLE "participants", "sponsors", "sessions", "attendance",
    "sacraments_received", "cohorts", "stages", "inquiries" TO authenticated;
--> statement-breakpoint

-- Parish-owning tables: scope directly.
CREATE POLICY "participants_staff_delete" ON "participants" FOR DELETE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director','coordinator'));
--> statement-breakpoint
CREATE POLICY "sponsors_staff_delete" ON "sponsors" FOR DELETE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director','coordinator'));
--> statement-breakpoint
CREATE POLICY "sessions_staff_delete" ON "sessions" FOR DELETE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director','coordinator'));
--> statement-breakpoint
CREATE POLICY "cohorts_staff_delete" ON "cohorts" FOR DELETE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director','coordinator'));
--> statement-breakpoint
CREATE POLICY "stages_staff_delete" ON "stages" FOR DELETE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director','coordinator'));
--> statement-breakpoint
CREATE POLICY "inquiries_staff_delete" ON "inquiries" FOR DELETE TO authenticated
    USING (parish_id = auth_parish_id() AND auth_role() IN ('director','coordinator'));
--> statement-breakpoint

-- Leaf tables carry no parish_id: scope through their participant, matching the
-- SELECT/UPDATE policies and the DATA-3 fix in settings/index.tsx.
CREATE POLICY "attendance_staff_delete" ON "attendance" FOR DELETE TO authenticated
    USING (
        auth_role() IN ('director','coordinator')
        AND EXISTS (SELECT 1 FROM participants p
                    WHERE p.id = attendance.participant_id
                      AND p.parish_id = auth_parish_id())
    );
--> statement-breakpoint
CREATE POLICY "sacraments_staff_delete" ON "sacraments_received" FOR DELETE TO authenticated
    USING (
        auth_role() IN ('director','coordinator')
        AND EXISTS (SELECT 1 FROM participants p
                    WHERE p.id = sacraments_received.participant_id
                      AND p.parish_id = auth_parish_id())
    );
