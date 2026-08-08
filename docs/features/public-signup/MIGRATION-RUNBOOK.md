# Migration Runbook — `inquiries` + cohort enrollment

**Owner:** data-architect. **Audience:** the human who applies this to the live database.

> ## ✅ APPLIED to the live database on 2026-08-08
>
> Ledger is at **8 migrations** (`0000`–`0007`), `pnpm db:generate` reports no drift, and the
> data is intact (161 participants, 1250 attendance rows). Backup taken first to
> `~/candela-backups/pre-migration-2026-08-08T13-49-04-146Z.json` — outside the repo, because it
> contains real parishioner PII.
>
> **Two things below were wrong when written and have been corrected in place.** They are kept
> visible rather than quietly edited, because both would bite anyone applying this to a fresh
> environment: see [§1.4](#14-confirm-the-migration-ledger) and [§4.2](#4-verify).
>
> The sections below now describe how to apply this to a **new** environment. For the live
> database it is history.

> ### The database is LIVE and holds real parishioner records.
> Everything below is applied deliberately, in order, with a restore point taken first.
> **`pnpm db:push` remains forbidden** — it is what caused DB-2.

---

## 0. What is being applied

| File | What it does | Reversible |
|---|---|---|
| `drizzle/0003_reconcile_created_by_updated_at.sql` | **Prerequisite.** Closes the BACKLOG DB-2 drift | yes |
| `drizzle/0004_cohort_enrollment_and_inquiries.sql` | `cohorts.enrollment_state` + signup window + 4 indexes; the `inquiries` table, 6 enums, 12 indexes, 13 CHECKs | yes |
| `drizzle/0005_inquiries_functions.sql` | `set_updated_at()`, the lifecycle guard trigger, `promote_inquiry()`, `purge_inquiries()`, the pg_cron schedule | yes |
| `drizzle/0006_inquiries_rls.sql` | `auth_parish_id()` / `auth_role()`, RLS enable, grants, three staff policies | yes |
| `drizzle/0007_revoke_excess_inquiries_grants.sql` | Revokes `DELETE`/`TRUNCATE`/`REFERENCES`/`TRIGGER` that Supabase's default privileges gave `authenticated`. **Added after verification caught it** — see [§4.4](#4-verify) | yes |

**All five are reversible.** There is no destructive step in this set. The destructive step
(`DROP COLUMN participants.cohort_year`) belongs to DB-1, which is **not** in this runbook — see §6.

---

## 1. Prerequisites, in order

### 1.1 REL-1 — commit the repository first

There are zero git commits. A migration you cannot diff, and cannot revert, is not reviewable.
Commit before applying anything.

### 1.2 DB-2 — the migration drift, and why `0003` exists

Someone ran `drizzle-kit push` at some point. Six columns exist in `src/db/schema.ts` and in **no
migration file**:

```
participants.created_by          src/db/schema.ts:258
sponsors.created_by              src/db/schema.ts:192
sponsors.updated_at              src/db/schema.ts:196
sacraments_received.created_by   src/db/schema.ts:309
sessions.created_by              src/db/schema.ts:343
sessions.updated_at              src/db/schema.ts:347
```

Confirm for yourself — `created_by` appears **0 times** across `drizzle/0000`–`0002`:

```bash
grep -c created_by drizzle/0000_glamorous_naoko.sql drizzle/0001_short_leopardon.sql drizzle/0002_nosy_layla_miller.sql
```

**Consequence if not reconciled first:** `db:generate` diffs `schema.ts` against
`drizzle/meta/0002_snapshot.json`, which is six columns behind reality, so every future migration
would carry spurious `ADD COLUMN` DDL that fails against the live database.

`0003` is that reconciliation. It was generated from a byte-for-byte copy of the pre-feature
`schema.ts`, then **hand-edited to be idempotent** (`ADD COLUMN IF NOT EXISTS`, FKs guarded by
`pg_constraint` lookups). Against the live, already-drifted database it is a complete no-op. Against
a fresh database it creates the six columns. Apply it either way — it is what makes
`drizzle/meta/0003_snapshot.json` an honest baseline for `0004`.

### 1.3 Point-in-Time Recovery

Enable PITR in the Supabase dashboard and **actually test a restore** before proceeding. Take a
manual snapshot immediately before step 3.

### 1.4 Confirm the migration ledger

> **⚠️ CORRECTED 2026-08-08.** This section originally said to expect three rows. On the live
> database **the `drizzle` schema did not exist at all** — `db:migrate` had never been run, and
> the entire schema was created with `db:push`. Running `pnpm db:migrate` as this runbook
> originally instructed would have started at `0000` and failed immediately on
> `CREATE TABLE parishes` (already exists). Check for the schema before assuming rows.

```sql
SELECT to_regclass('drizzle.__drizzle_migrations') AS ledger;
SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at;
```

**If `ledger` is NULL** — the ledger must be baselined before `db:migrate` will work. Insert one
row per migration already applied out-of-band, using the sha256 of each `.sql` file and the
matching `when` from `drizzle/meta/_journal.json`:

```bash
shasum -a 256 drizzle/0000_*.sql drizzle/0001_*.sql drizzle/0002_*.sql
```

```sql
CREATE SCHEMA IF NOT EXISTS "drizzle";
CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
    id SERIAL PRIMARY KEY, hash text NOT NULL, created_at bigint);
-- one INSERT (hash, created_at) per already-applied migration
```

Drizzle decides what to skip by comparing `created_at` against the journal's `when`
(`folderMillis`), **not** by hash — see `node_modules/drizzle-orm/pg-core/dialect.cjs`, the
`Number(lastDbMigration.created_at) < migration.folderMillis` guard. So only the highest
`created_at` is load-bearing; the hashes are recorded for honesty.

**Do not baseline `0003`.** It is written to be idempotent precisely so it can actually execute
against an already-drifted schema. Letting it run is more truthful than asserting it ran.

**If the ledger exists but has fewer rows than expected** — `db:push` did more than DB-2 accounts
for. **Stop** and reconcile by hand.

### 1.5 Data pre-flight — run these BEFORE step 3

`0004` adds two unique indexes encoding invariants the app has only ever enforced with non-atomic
`UPDATE` pairs (`use-cohorts.ts:39-45`, `69-81`). Live data may already violate them.

```sql
-- Must return zero rows. Otherwise merge/rename the cohorts first.
SELECT parish_id, name, count(*) FROM cohorts GROUP BY 1,2 HAVING count(*) > 1;

-- Must return zero rows. Otherwise deactivate the extras first.
SELECT parish_id, count(*) FROM cohorts WHERE is_active GROUP BY 1 HAVING count(*) > 1;
```

`0004` re-runs both as a `DO` block and aborts with a readable message rather than a bare `23505`
halfway through. **Fix the data; do not weaken the constraint.**

### 1.6 Not blocking, but know where you stand

`SEC-3` (real Supabase Auth) is not required to apply this. Until it lands `auth.uid()` is `NULL`,
so the three staff policies in `0006` deny everything to `authenticated` and the queue must be
served by an authenticated server function in `src/lib/server/`. That is the correct fail-closed
behaviour, and it is why `promote_inquiry()` accepts an explicit `p_actor_id` that is honoured only
when `auth.uid()` is `NULL`.

---

## 2. Environment check

```bash
# 1. Confirm which database DATABASE_URL points at. Read it; do not assume.
grep DATABASE_URL .env.local

# 2. Confirm the files are the ones you reviewed.
git diff --stat
```

`db:generate` **does not connect to the database** — it diffs `src/db/schema.ts` against
`drizzle/meta/*_snapshot.json` on disk. `db:migrate` **does** connect and write. That is the only
command in this runbook that touches the live database.

**`pnpm db:push` is forbidden.** It applies DDL with no migration file, no snapshot update and no
journal entry. It is what caused DB-2.

---

## 3. Apply

Run from the repository root, one step at a time, reading output between steps.

```bash
# Step 0 — regenerate nothing; confirm the tree is already consistent.
pnpm db:generate
#   Expect: "No schema changes, nothing to migrate 😴"
#   If it emits a NEW migration file, STOP: your working tree does not match
#   what was reviewed. Delete the new file and its snapshot, and investigate.
```

```bash
# Step 1 — apply all four migrations.
pnpm db:migrate
```

`drizzle-kit migrate` applies `0003` → `0004` → `0005` → `0006` in journal order, **each inside its
own transaction**. If any one fails, that migration rolls back whole and the ones before it stay
applied. There is no `CREATE INDEX CONCURRENTLY` anywhere in this set, so nothing needs to run
outside a transaction.

```bash
# Step 2 — confirm the ledger advanced.
#   Expect seven rows.
```
```sql
SELECT count(*) FROM drizzle.__drizzle_migrations;
```

### 3.1 pg_cron

`0005` schedules the nightly retention job **only if `pg_cron` is installed**; otherwise it raises a
`WARNING` and creates the function unscheduled. If you saw that warning:

1. Supabase dashboard → Database → Extensions → enable `pg_cron`.
2. Then run, once:

```sql
SELECT cron.schedule('purge-inquiries', '30 3 * * *', 'SELECT purge_inquiries()');
```

Retention that only runs when a director opens a browser tab is not retention.

---

## 4. Verify

Each of these has an expected result. Do not skip the RLS ones.

```sql
-- 4.1 Six real enum types exist. This database previously had zero.
SELECT t.typname, count(e.enumlabel) AS labels
FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
WHERE t.typname IN ('inquiry_status','inquiry_source','tri_state',
                    'contact_method','participant_type','cohort_enrollment_state')
GROUP BY 1 ORDER BY 1;
-- Expect 6 rows: cohort_enrollment_state 3, contact_method 3, inquiry_source 3,
--                inquiry_status 9, participant_type 3, tri_state 3
```

```sql
-- 4.2 Constraints landed. This database previously had zero CHECKs.
SELECT contype, count(*) FROM pg_constraint
WHERE conrelid = 'inquiries'::regclass GROUP BY 1 ORDER BY 1;
-- Expect: c (check) 12, f (foreign key) 7, p (primary key) 1
```

> **⚠️ CORRECTED 2026-08-08.** This originally said 13 CHECKs. `inquiries` has **12**; the 13th
> in the count was `cohorts_signup_window_chk`, which is on `cohorts`, not `inquiries`.

```sql
-- 4.3 Indexes landed.
SELECT indexname FROM pg_indexes WHERE tablename = 'inquiries' ORDER BY 1;
-- Expect 13 (12 declared + the PK).
SELECT indexname FROM pg_indexes WHERE tablename = 'cohorts' ORDER BY 1;
-- Expect 5 (4 declared + the PK).
```

```sql
-- 4.4 anon holds NO privilege on inquiries. This is the whole access story.
SELECT grantee, privilege_type FROM information_schema.role_table_grants
WHERE table_name = 'inquiries' ORDER BY 1,2;
-- Expect: NO row with grantee = 'anon'.
--         authenticated has exactly SELECT, INSERT, UPDATE — never DELETE.
```

> **This check failed on first run, and `0007` exists because of it. Expect it to fail again on
> any fresh Supabase project.**
>
> `0006` is correct on its own terms — `REVOKE ALL ON TABLE "inquiries" FROM PUBLIC` followed by
> `GRANT SELECT, INSERT, UPDATE TO authenticated`. But **`PUBLIC` and `authenticated` are
> different grantees.** Supabase ships
> `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ... TO authenticated`, so the table is born
> holding the full privilege set and the revoke never touches it. After `0006` alone,
> `authenticated` still held `DELETE`, `TRUNCATE`, `REFERENCES` and `TRIGGER`.
>
> **`TRUNCATE` is the serious one: it bypasses row level security entirely.** The three staff
> policies are no defence — the whole intake queue could be emptied in a single statement.
>
> `0007_revoke_excess_inquiries_grants.sql` revokes all four. Verify it applied:
>
> ```sql
> SELECT grantee, string_agg(privilege_type, ', ' ORDER BY privilege_type)
> FROM information_schema.role_table_grants
> WHERE table_name = 'inquiries' AND grantee IN ('anon','authenticated')
> GROUP BY 1;
> -- Expect exactly one row: authenticated | INSERT, SELECT, UPDATE
> ```
>
> The same trap applies to **every future table**. A `REVOKE ... FROM PUBLIC` is not sufficient on
> Supabase; revoke from the named roles.

```sql
-- 4.5 RLS is on and every policy is role-targeted, never TO PUBLIC.
SELECT relrowsecurity FROM pg_class WHERE relname = 'inquiries';   -- expect t
SELECT policyname, cmd, roles FROM pg_policies WHERE tablename = 'inquiries' ORDER BY 1;
-- Expect exactly 3 rows, all roles = {authenticated}:
--   inquiries_staff_insert / INSERT
--   inquiries_staff_select / SELECT
--   inquiries_staff_update / UPDATE
-- If you see {public} or a policy with USING (true), someone added `inquiries`
-- to the array in src/db/setup-rls.ts. Permissive policies are OR-ed: that
-- blanket policy makes the queue world-readable with no error and no failing
-- test. Remove it.
```

```sql
-- 4.6 Triggers attached, in the right order (BEFORE triggers fire by name).
SELECT tgname FROM pg_trigger
WHERE tgrelid = 'inquiries'::regclass AND NOT tgisinternal ORDER BY tgname;
-- Expect: inquiries_set_updated_at, inquiries_transition_guard
```

```sql
-- 4.7 Functions are hardened: search_path pinned, EXECUTE revoked from PUBLIC.
SELECT proname, proconfig, proacl FROM pg_proc
WHERE proname IN ('promote_inquiry','purge_inquiries','set_updated_at',
                  'inquiries_guard_transition','auth_parish_id','auth_role');
-- Every row must show proconfig = {search_path=public}.
-- No proacl entry may grant EXECUTE to anon or to = (PUBLIC).
```

```sql
-- 4.8 The cohort invariants now hold structurally.
SELECT parish_id, count(*) FROM cohorts WHERE enrollment_state = 'open'
GROUP BY 1 HAVING count(*) > 1;      -- expect zero rows, structurally impossible
```

```bash
# 4.9 No residual drift. This should be a CI check.
pnpm db:generate     # expect "No schema changes, nothing to migrate 😴"
pnpm typecheck && npx biome check src && pnpm build
```

### 4.10 Smoke test — on a branch database, never on live

Do this on a Supabase branch or a local restore, not production.

```sql
-- Open a cohort for sign-ups (single atomic statement; fails loudly on a race).
UPDATE cohorts SET enrollment_state = 'open' WHERE id = '<cohort-uuid>';

-- These must all be REJECTED:
INSERT INTO inquiries (parish_id, cohort_id, first_name, last_name, email,
                       is_adult, baptism_status, consent_contact,
                       privacy_notice_version, submission_token)
VALUES ('<p>','<c>','Ann','Lee','ann@example.com', true, 'no',
        false,                              -- consent_contact = false
        '2026-08-01', gen_random_uuid());
-- Expect: inquiries_consent_chk violation.

-- Minor with no guardian -> inquiries_minor_guardian_chk violation (PRIV-2).
-- Neither email nor phone -> inquiries_contactable_chk violation.
-- Same token twice       -> inquiries_submission_token_uniq violation.
-- status 'new' -> 'admitted' by hand, with derived_type NULL
--                        -> "admitted requires derived_type, ..." from the guard.
-- Any UPDATE moving a row OUT of 'admitted'
--                        -> "illegal inquiry transition".

-- And this must SUCCEED: two family members sharing one email address.
-- If it fails, someone added UNIQUE(email) — that is a membership oracle for
-- religious affiliation and it rejects the second family member on a public form.
```

---

## 5. Rollback

Reverse order. All four are reversible; nothing below loses parishioner data.

```sql
-- Undo 0006
DROP POLICY IF EXISTS inquiries_staff_insert ON inquiries;
DROP POLICY IF EXISTS inquiries_staff_select ON inquiries;
DROP POLICY IF EXISTS inquiries_staff_update ON inquiries;
ALTER TABLE inquiries DISABLE ROW LEVEL SECURITY;
DROP FUNCTION IF EXISTS auth_parish_id();
DROP FUNCTION IF EXISTS auth_role();
```

```sql
-- Undo 0005
SELECT cron.unschedule('purge-inquiries');     -- only if pg_cron is installed
DROP TRIGGER IF EXISTS inquiries_transition_guard ON inquiries;
DROP TRIGGER IF EXISTS inquiries_set_updated_at ON inquiries;
DROP FUNCTION IF EXISTS purge_inquiries();
DROP FUNCTION IF EXISTS promote_inquiry(uuid, participant_type, uuid, text, text, uuid);
DROP FUNCTION IF EXISTS inquiries_guard_transition();
DROP FUNCTION IF EXISTS set_updated_at();
```

```sql
-- Undo 0004
-- WARNING: this destroys any inquiries submitted since the migration. If the
-- public form has been live, export first:
--   COPY (SELECT * FROM inquiries) TO STDOUT WITH CSV HEADER;
DROP TABLE IF EXISTS inquiries;
DROP TYPE IF EXISTS inquiry_status;
DROP TYPE IF EXISTS inquiry_source;
DROP TYPE IF EXISTS tri_state;
DROP TYPE IF EXISTS contact_method;
DROP TYPE IF EXISTS participant_type;

DROP INDEX IF EXISTS cohorts_one_open_per_parish;
DROP INDEX IF EXISTS cohorts_one_active_per_parish;
DROP INDEX IF EXISTS cohorts_parish_name_uniq;
DROP INDEX IF EXISTS cohorts_id_parish_uniq;
ALTER TABLE cohorts DROP CONSTRAINT IF EXISTS cohorts_signup_window_chk;
ALTER TABLE cohorts
    DROP COLUMN IF EXISTS signup_closes_at,
    DROP COLUMN IF EXISTS signup_opens_at,
    DROP COLUMN IF EXISTS enrollment_state;
DROP TYPE IF EXISTS cohort_enrollment_state;
```

```sql
-- Undo 0003 — only on a fresh database. On the LIVE database these six
-- columns predate the migration (that is the drift), so dropping them
-- destroys real created_by attribution. Leave 0003 applied.
```

Then remove the corresponding rows from the ledger so the journal and the database agree:

```sql
DELETE FROM drizzle.__drizzle_migrations
WHERE created_at > (SELECT created_at FROM drizzle.__drizzle_migrations
                    ORDER BY created_at LIMIT 1 OFFSET 2);
```

...and revert `src/db/schema.ts`, `src/lib/types.ts`, and `drizzle/0003`–`0006` (SQL + snapshots +
`_journal.json`) in git as one commit. **Never leave the journal ahead of the database.**

---

## 6. Explicitly NOT in this runbook

### 6.1 DB-1 — `participants.cohort_year` → `cohort_id`

`participants.cohort_year` is still `text NOT NULL` with no FK (`src/db/schema.ts:239`), while
`sponsors.cohort_id` and `sessions.cohort_id` are proper uuid FKs. This feature does **not** join to
cohorts by string — `inquiries.cohort_id` is a uuid FK with a composite `(cohort_id, parish_id)`
cross-tenant guard — but it does not fix `participants` either.

It is deliberately deferred: it is a four-migration expand → backfill → tighten → **contract**, with
app releases interleaved, and the final `DROP COLUMN cohort_year` is irreversible. It needs its own
supervised run with its own snapshot. The design is in
[`data-model.md` §4.4](data-model.md#44-migration-to-cohort_id-with-no-downtime).

**Until it lands:** `promote_inquiry()` copies `cohorts.name` into `participants.cohort_year`
(`drizzle/0005_inquiries_functions.sql`, the `v_cohort_name` lookup). When DB-1 completes, replace
that lookup with `v_inq.cohort_id` — it is a two-line change and the only place in this feature that
touches the string join.

Related: DB-1 is also the root cause of **PRIV-1** — `useParticipants(cohortYear?: string)` applies
its filter only when the argument is truthy (`use-participants.ts:21-23`), and the kiosk passes
`undefined` for any session with a null cohort, rendering every participant in the database on an
unattended lobby tablet. The schema change makes that fixable; it does not fix it.

### 6.2 Converting the ten existing text "enums"

`participants.type`, `participants.status`, `attendance.status`, `profiles.role`, `stages.track`,
`sacraments_received.sacrament_type` and `participants.marriage_status` are all `text` with a
TypeScript `$type<>()` that supabase-js ignores at runtime. `participant_type` now exists as a real
enum and is used by `inquiries.derived_type`; converting `participants.type` to it is a separate
DB-6 item requiring a data audit first.

### 6.3 `set_updated_at()` on the other tables

`0005` creates the shared trigger function but attaches it only to `inquiries`. Attaching it to
`participants`, `sponsors` and `sessions` would stop those columns going stale on kiosk and
console writes — a small, separate, low-risk migration.

### 6.4 `unlink_inquiry()` and `redact_inquiry()`

`admitted` is terminal and `promoted_participant_id` is write-once, so reversing a mistaken
promotion currently requires a supervised service-role operation. `redact_inquiry()` (GDPR/CCPA
erasure and the 7-year redaction of admitted rows, [`data-model.md` §7.2](data-model.md#72-redaction-for-admitted-rows))
is likewise not yet written. Both are follow-ups, not blockers.

### 6.5 Retention periods are proposals

180 days to auto-withdraw, 12/24 months for declined and withdrawn, 90 days for duplicates, 30 days
for spam and for fingerprint salts. Each is one `interval` literal in `purge_inquiries()`. The
parish or diocese must confirm its actual records policy before the form goes live.

---

## 7. Provenance

`drizzle/0003` and `0004` were produced by `pnpm db:generate`, which reads `src/db/schema.ts` and
the on-disk snapshots and **does not open a database connection**. `0003` was then hand-edited for
idempotency; `0004` was hand-**reordered** only — Drizzle emitted the composite FK
`inquiries_cohort_parish_fk` before the `cohorts_id_parish_uniq` index it depends on, which fails
with *"there is no unique constraint matching given keys for referenced table"*. The statement set
is unchanged, so `drizzle/meta/0004_snapshot.json` remains accurate.

`0005` and `0006` were created with `pnpm db:generate --custom`, which registers an empty,
journalled migration to hand-write into. Both are therefore in `drizzle/meta/_journal.json` and will
be applied by `db:migrate` like any other. **Never hand-drop a `.sql` file into `drizzle/` without a
journal entry — `db:migrate` will silently skip it.**
