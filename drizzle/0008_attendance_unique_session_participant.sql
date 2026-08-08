-- BACKLOG DATA-2 — the constraint that makes attendance writes safe.
--
-- `attendance` had exactly one index: its primary key. Nothing stopped two rows
-- existing for the same (session, participant), which is why the write path was
-- delete-then-insert rather than an upsert — there was no conflict target to
-- upsert onto.
--
-- Verified zero violating pairs across all 1250 live rows before adding this.
--
-- With this in place `useUpdateAttendance` and `useMarkAttendance` can become
-- true atomic upserts (`ON CONFLICT (session_id, participant_id) DO UPDATE`),
-- removing the last non-atomic step from the attendance path.
ALTER TABLE "attendance"
    ADD CONSTRAINT "attendance_session_participant_uniq"
    UNIQUE ("session_id", "participant_id");
