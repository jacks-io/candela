# Database Architecture — OCIA Manager

> **Status of this document:** authored from a full read of `src/db/**`, `drizzle/**`, `src/hooks/**`, and `src/lib/**` as they exist on `master`. It supersedes `docs/SCHEMA.md` and the database sections of `README.md`, both of which are stale (see [Documentation Drift](#15-documentation-drift)).

---

## 0. Executive summary — is the data layer real?

**Yes. The database is real, provisioned, migrated, and every TanStack Query hook talks to live PostgreSQL via Supabase.** The README's claim that "all data is Faker-generated mock data" is false.

| Claim | Truth | Evidence |
|---|---|---|
| Data is mock-only | **False.** All 12 query hooks issue real `supabase.from(...)` calls | `src/hooks/*.ts` — every file imports `@/lib/supabase` |
| `src/lib/mock-data.ts` powers the app | **False.** It is dead code — imported by zero files | `grep -rn "mock-data" src/` → no matches |
| DB "schema defined, not connected" | **False.** 11 migrations applied, RLS enforced by migration, DB functions installed | `drizzle/meta/_journal.json`, `drizzle/0011_rls_all_tables.sql`, `src/db/setup-functions.ts` |
| 9 tables | **False.** 10 tables — `cohorts` was added in migration `0001` | `src/db/schema.ts:323` |
| Auth is mock | **No longer true.** SEC-3 landed: `src/lib/auth.tsx` is real Supabase Auth, so `auth.uid()` is populated | `src/lib/auth.tsx` |

**Corrected 2026-08-08.** This paragraph used to say that the anon key alone granted full read/write/delete on every row of PII. That was true, and was in fact *worse* than described — RLS was not merely inert, it was **off**, with `anon` holding `TRUNCATE` on all ten tables. Both halves are now closed: SEC-3 gave the app real Supabase Auth so `auth.uid()` resolves, and SEC-4 (`drizzle/0011_rls_all_tables.sql`) enabled RLS, wrote parish- and role-scoped policies, and revoked every `anon` grant. `anon` can no longer read, write or truncate any table. See [§6 Row Level Security](#6-row-level-security) and [§14 Risks](#14-risks).

---

## 1. Entity-relationship model

Ten tables. `parishes` is the multi-tenant root; `participants` is the domain core.

```mermaid
erDiagram
    parishes ||--o{ profiles          : "employs"
    parishes ||--o{ stages            : "defines"
    parishes ||--o{ cohorts           : "runs"
    parishes ||--o{ participants      : "enrolls"
    parishes ||--o{ sponsors          : "registers"
    parishes ||--o{ sessions          : "schedules"

    cohorts  ||--o{ sessions          : "groups"
    cohorts  ||--o{ sponsors          : "groups"

    stages   ||--o{ participants      : "current_stage_id"
    stages   ||--o{ stage_transitions : "from_stage_id (nullable)"
    stages   ||--o{ stage_transitions : "to_stage_id"

    sponsors ||--o{ participants      : "sponsors (nullable)"

    participants ||--o{ sacraments_received : "has"
    participants ||--o{ attendance          : "marked in"
    participants ||--o{ stage_transitions   : "progresses via"

    sessions ||--o{ attendance        : "records"

    profiles ||--o{ sessions          : "catechist_id"
    profiles ||--o{ sessions          : "created_by *"
    profiles ||--o{ participants      : "created_by *"
    profiles ||--o{ sponsors          : "created_by *"
    profiles ||--o{ sacraments_received : "created_by *"
    profiles ||--o{ stage_transitions : "recorded_by"

    parishes {
        uuid   id PK
        text   name
        text   address
        text   city
        text   state
        text   zip
        text   phone
        text   kiosk_pin
        int    kiosk_timeout_ms
        tstz   created_at
    }
    profiles {
        uuid   id PK "= auth.users.id, NO FK"
        text   email
        text   full_name
        text   role
        uuid   parish_id FK
        tstz   created_at
    }
    stages {
        uuid   id PK
        text   name
        text   display_name
        int    sort_order
        bool   is_default
        text   track
        uuid   parish_id FK
        tstz   created_at
    }
    cohorts {
        uuid   id PK
        text   name
        bool   is_active
        uuid   parish_id FK
        tstz   created_at
    }
    sponsors {
        uuid   id PK
        text   first_name
        text   last_name
        text   email
        text   phone
        bool   is_parish_member
        uuid   parish_id FK
        uuid   cohort_id FK
        text   notes
        uuid   created_by FK "* drifted"
        tstz   created_at
        tstz   updated_at "* drifted"
    }
    participants {
        uuid   id PK
        text   first_name
        text   last_name
        text   email
        text   phone
        text   address
        text   city
        text   state
        text   zip
        date   date_of_birth
        text   type
        uuid   current_stage_id FK
        text   status
        text   denomination_of_origin
        text   cohort_year "TEXT, not FK to cohorts"
        uuid   sponsor_id FK
        uuid   parish_id FK
        text   notes
        text   marriage_status
        bool   interview_completed
        bool   birth_certificate_provided
        uuid   created_by FK "* drifted"
        tstz   created_at
        tstz   updated_at
    }
    sacraments_received {
        uuid   id PK
        uuid   participant_id FK
        text   sacrament_type
        date   date_received
        text   location
        text   minister
        text   notes
        bool   proof_provided
        uuid   created_by FK "* drifted"
        tstz   created_at
    }
    sessions {
        uuid   id PK
        date   date
        text   topic
        uuid   catechist_id FK
        uuid   parish_id FK
        uuid   cohort_id FK
        text   notes
        uuid   created_by FK "* drifted"
        tstz   created_at
        tstz   updated_at "* drifted"
    }
    attendance {
        uuid   id PK
        uuid   session_id FK
        uuid   participant_id FK
        text   status
        text   notes
        tstz   created_at
    }
    stage_transitions {
        uuid   id PK
        uuid   participant_id FK
        uuid   from_stage_id FK "nullable"
        uuid   to_stage_id FK
        date   date
        text   rite_name
        uuid   recorded_by FK
        text   notes
        tstz   created_at
    }
```

`*` marks columns that exist in `src/db/schema.ts` but in **no migration file** — see [§8 Migration history](#8-migration-history--workflow).

---

## 2. Table reference

Conventions used below:
- **Type** is the actual PostgreSQL type. `timestamptz` = `timestamp with time zone`; `date` = calendar date, no time, no zone.
- **Nullable** — `NO` means `NOT NULL` is enforced by the database.
- FK behaviour is uniformly `ON DELETE NO ACTION ON UPDATE NO ACTION` — Drizzle's default, and the migrations spell it out explicitly (`drizzle/0000_glamorous_naoko.sql:110-123`).
- **There is not a single index in the entire database other than the ten primary keys.** No `CREATE INDEX` statement appears in any migration, and every table in `drizzle/meta/0002_snapshot.json` reports `"indexes": {}`, `"uniqueConstraints": {}`, `"checkConstraints": {}`.

### 2.1 `parishes`

Multi-tenant root. One row per parish. Also stores kiosk configuration, which is an odd fit but harmless.

Defined at `src/db/schema.ts:16-29`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:17` |
| `name` | `text` | NO | — | Parish display name | `schema.ts:18` |
| `address` | `text` | YES | — | | `schema.ts:19` |
| `city` | `text` | YES | — | | `schema.ts:20` |
| `state` | `text` | YES | — | Free text, not validated to 2-letter code | `schema.ts:21` |
| `zip` | `text` | YES | — | | `schema.ts:22` |
| `phone` | `text` | YES | — | | `schema.ts:23` |
| `kiosk_pin` | `text` | NO | `'1234'` | **Plaintext PIN** guarding kiosk exit | `schema.ts:24` |
| `kiosk_timeout_ms` | `integer` | NO | `5000` | Kiosk success-screen auto-reset delay | `schema.ts:25` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:26-28` |

- **Indexes:** PK only.
- **Foreign keys:** none (root table).
- **Referenced by:** `profiles`, `stages`, `cohorts`, `participants`, `sponsors`, `sessions` — all `ON DELETE NO ACTION`, so a parish can never be deleted while any child row exists.
- **Missing:** no unique constraint on `name`. Nothing prevents two parishes with identical names.

### 2.2 `profiles`

Application users. Mirrors `auth.users` — but see the FK warning below.

Defined at `src/db/schema.ts:44-57`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | **none** | **PK.** Intended to equal `auth.users.id`. **No default, no FK.** | `schema.ts:45` |
| `email` | `text` | NO | — | Duplicated from `auth.users.email`; can drift | `schema.ts:46` |
| `full_name` | `text` | NO | — | | `schema.ts:47` |
| `role` | `text` | NO | — | `$type<"director"｜"coordinator"｜"catechist"｜"readonly">()` — **TS-only, no DB check constraint** | `schema.ts:48-50` |
| `parish_id` | `uuid` | NO | — | **FK → `parishes.id`** | `schema.ts:51-53` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:54-56` |

- **Indexes:** PK only. `parish_id` is unindexed despite `useTeam` filtering on it (`src/hooks/use-team.ts:24`).
- **Foreign keys:** `profiles_parish_id_parishes_id_fk` → `parishes(id)` `ON DELETE NO ACTION` (`drizzle/0000_glamorous_naoko.sql:115`).
- **Critical omission:** `profiles.id` has **no foreign key to `auth.users(id)`**. Drizzle cannot express a cross-schema reference into `auth`, and no hand-written migration adds one. Consequences:
  - Deleting a Supabase auth user leaves an orphan `profiles` row (mitigated only by `removeTeamMember` deleting both — `src/lib/server/manage-team-member.ts:55-70`).
  - Nothing stops inserting a `profiles` row for a UUID that has no auth user. `src/db/seed-profiles.ts:23-45` does exactly this with three hardcoded UUIDs.
  - No `ON DELETE CASCADE` from `auth.users`, so account deletion via the Supabase dashboard silently orphans data.
- **Missing:** no unique constraint on `email`.

### 2.3 `stages`

Per-parish, per-track pipeline stages. User-customisable via Settings.

Defined at `src/db/schema.ts:72-85`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:73` |
| `name` | `text` | NO | — | Slug, e.g. `catechumenate`. Generated from display name for custom stages (`use-stages.ts:131-134`) | `schema.ts:74` |
| `display_name` | `text` | NO | — | User-facing label | `schema.ts:75` |
| `sort_order` | `integer` | NO | — | Ordering **within a track**; recomputed on save (`use-stages.ts:127`) | `schema.ts:76` |
| `is_default` | `boolean` | NO | `false` | Marks the built-in stages seeded from `DEFAULT_STAGES` | `schema.ts:77` |
| `track` | `text` | NO | `'ocia'` | `$type<"ocia"｜"confirmation">()`. Added in migration `0002` | `schema.ts:78` |
| `parish_id` | `uuid` | NO | — | **FK → `parishes.id`** | `schema.ts:79-81` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:82-84` |

- **Indexes:** PK only. `parish_id` and `sort_order` are both unindexed, yet both are used for filtering/ordering (`use-stages.ts:13`, `use-stages.ts:65`).
- **Foreign keys:** `stages_parish_id_parishes_id_fk` → `parishes(id)` `ON DELETE NO ACTION` (`0000_glamorous_naoko.sql:124`).
- **Referenced by:** `participants.current_stage_id`, `stage_transitions.from_stage_id`, `stage_transitions.to_stage_id`.
- **Missing:** no unique constraint on `(parish_id, name)` or `(parish_id, track, sort_order)`. `useRestoreDefaultStages` matches default stages by `name` alone (`use-stages.ts:199`, `271`) — duplicate names within a parish would corrupt that logic.

### 2.4 `cohorts`

Program years (e.g. "2025-2026"). Added in migration `0001`.

Defined at `src/db/schema.ts:323-333`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:324` |
| `name` | `text` | NO | — | e.g. `"2025-2026"` | `schema.ts:325` |
| `is_active` | `boolean` | NO | `true` | Exactly one should be active per parish — **enforced in application code only** | `schema.ts:326` |
| `parish_id` | `uuid` | NO | — | **FK → `parishes.id`** | `schema.ts:327-329` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:330-332` |

- **Indexes:** PK only.
- **Foreign keys:** `cohorts_parish_id_parishes_id_fk` → `parishes(id)` `ON DELETE NO ACTION` (`drizzle/0001_short_leopardon.sql:13`).
- **Referenced by:** `sessions.cohort_id`, `sponsors.cohort_id` (both nullable, both added in `0002`).
- **The "single active cohort" invariant is unguarded.** `useCreateCohort` and `useActivateCohort` deactivate siblings with a separate `UPDATE` before activating the target (`use-cohorts.ts:39-45`, `69-81`). Two concurrent activations, or a failure between the two statements, leaves zero or several active cohorts. A partial unique index would fix this:
  ```sql
  CREATE UNIQUE INDEX cohorts_one_active_per_parish
      ON cohorts (parish_id) WHERE is_active;
  ```
- **Modelling smell:** `participants` does **not** reference `cohorts`. It carries a free-text `cohort_year` instead (§2.6). The two are joined by string equality throughout the app (`use-participants.ts:284`, `use-walk-in.ts:49`).

### 2.5 `sponsors`

Parish members (usually) who sponsor a participant.

Defined at `src/db/schema.ts:99-118`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:100` |
| `first_name` | `text` | NO | — | **PII** | `schema.ts:101` |
| `last_name` | `text` | NO | — | **PII** | `schema.ts:102` |
| `email` | `text` | YES | — | **PII** | `schema.ts:103` |
| `phone` | `text` | YES | — | **PII** | `schema.ts:104` |
| `is_parish_member` | `boolean` | NO | `true` | | `schema.ts:105` |
| `parish_id` | `uuid` | NO | — | **FK → `parishes.id`** | `schema.ts:106-108` |
| `cohort_id` | `uuid` | YES | — | **FK → `cohorts.id`**. Added in `0002` | `schema.ts:109` |
| `notes` | `text` | YES | — | Free text — likely to accumulate **sensitive commentary** | `schema.ts:110` |
| `created_by` | `uuid` | YES | — | **FK → `profiles.id`. ⚠ NOT IN ANY MIGRATION** | `schema.ts:111` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:112-114` |
| `updated_at` | `timestamptz` | **YES** | `now()` | `$onUpdateFn` is a **Drizzle-client** hook — irrelevant here, since writes go through supabase-js, not Drizzle. **⚠ NOT IN ANY MIGRATION** | `schema.ts:115-117` |

- **Indexes:** PK only. `last_name` (the sort key at `use-sponsors.ts:12`), `parish_id` and `cohort_id` are all unindexed.
- **Foreign keys:** `sponsors_parish_id_parishes_id_fk` → `parishes(id)`; `sponsors_cohort_id_cohorts_id_fk` → `cohorts(id)` (`drizzle/0002_nosy_layla_miller.sql:5`). Both `ON DELETE NO ACTION`. `created_by` → `profiles(id)` exists only in `schema.ts`.
- **`updated_at` is not maintained by the database.** `useUpdateSponsor` sets it by hand (`use-sponsors.ts:93`). Any write from elsewhere — kiosk, SQL console, another client — leaves it stale. There is no `BEFORE UPDATE` trigger anywhere in the project.

### 2.6 `participants`

The domain core, and the table holding the most sensitive data in the system.

Defined at `src/db/schema.ts:136-184`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:137` |
| `first_name` | `text` | NO | — | **PII** | `schema.ts:138` |
| `last_name` | `text` | NO | — | **PII** | `schema.ts:139` |
| `email` | `text` | YES | — | **PII** | `schema.ts:140` |
| `phone` | `text` | YES | — | **PII** | `schema.ts:141` |
| `address` | `text` | YES | — | **PII — home address** | `schema.ts:142` |
| `city` | `text` | YES | — | **PII** | `schema.ts:143` |
| `state` | `text` | YES | — | **PII** | `schema.ts:144` |
| `zip` | `text` | YES | — | **PII** | `schema.ts:145` |
| `date_of_birth` | `date` | YES | — | **Sensitive PII.** Nothing restricts this to adults — see §14 | `schema.ts:146` |
| `type` | `text` | NO | — | `catechumen｜candidate｜confirmation_candidate`. **No DB check constraint** | `schema.ts:147-149` |
| `current_stage_id` | `uuid` | NO | — | **FK → `stages.id`** | `schema.ts:150-152` |
| `status` | `text` | NO | `'active'` | `active｜inactive｜withdrawn｜completed｜pending`. **No DB check constraint** | `schema.ts:153-156` |
| `denomination_of_origin` | `text` | YES | — | **Religious affiliation — special-category data under GDPR Art. 9** | `schema.ts:157` |
| `cohort_year` | `text` | NO | — | Free text, e.g. `"2025-2026"`. **Not an FK to `cohorts`** | `schema.ts:158` |
| `sponsor_id` | `uuid` | YES | — | **FK → `sponsors.id`** | `schema.ts:159` |
| `parish_id` | `uuid` | NO | — | **FK → `parishes.id`** — the tenant discriminator | `schema.ts:160-162` |
| `notes` | `text` | YES | — | Free text, unbounded, likely to hold **pastoral confidences** | `schema.ts:163` |
| `marriage_status` | `text` | YES | — | `single｜married_catholic｜married_civil｜divorced｜widowed｜annulled｜convalidation_needed`. **Highly sensitive.** Added in `0001` | `schema.ts:164-172` |
| `interview_completed` | `boolean` | NO | `false` | Added in `0001` | `schema.ts:173` |
| `birth_certificate_provided` | `boolean` | NO | `false` | Added in `0001` | `schema.ts:174-176` |
| `created_by` | `uuid` | YES | — | **FK → `profiles.id`. ⚠ NOT IN ANY MIGRATION** | `schema.ts:177` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:178-180` |
| `updated_at` | `timestamptz` | NO | `now()` | **No `$onUpdateFn`, no trigger.** Set manually at `use-participants.ts:211` | `schema.ts:181-183` |

- **Indexes:** PK only. Every one of the app's filter/sort columns is unindexed: `parish_id`, `cohort_year`, `status`, `current_stage_id`, `sponsor_id`, `last_name`.
- **Foreign keys** (`drizzle/0000_glamorous_naoko.sql:112-114`), all `ON DELETE NO ACTION`:
  | Constraint | Column | → | Nullable |
  |---|---|---|---|
  | `participants_current_stage_id_stages_id_fk` | `current_stage_id` | `stages(id)` | NO |
  | `participants_sponsor_id_sponsors_id_fk` | `sponsor_id` | `sponsors(id)` | YES |
  | `participants_parish_id_parishes_id_fk` | `parish_id` | `parishes(id)` | NO |
  | *(schema-only)* | `created_by` | `profiles(id)` | YES |
- **Referenced by:** `sacraments_received`, `attendance`, `stage_transitions` — none of which cascade, hence the hand-rolled delete cascade at `use-participants.ts:248-262`.
- **No cross-tenant consistency guard.** Nothing prevents a participant in parish A from pointing at a stage or sponsor belonging to parish B. A composite FK on `(id, parish_id)` would.

### 2.7 `sacraments_received`

Sacramental history — the canonical parish record, and legally/pastorally significant.

Defined at `src/db/schema.ts:215-232`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:216` |
| `participant_id` | `uuid` | NO | — | **FK → `participants.id`** | `schema.ts:217-219` |
| `sacrament_type` | `text` | NO | — | `baptism｜confirmation｜eucharist｜confession`. **No DB check constraint** | `schema.ts:220-222` |
| `date_received` | `date` | NO | — | | `schema.ts:223` |
| `location` | `text` | NO | — | Parish/church where received | `schema.ts:224` |
| `minister` | `text` | NO | — | Name of presiding minister — third-party PII | `schema.ts:225` |
| `notes` | `text` | YES | — | | `schema.ts:226` |
| `proof_provided` | `boolean` | NO | `false` | Added in `0001` | `schema.ts:227` |
| `created_by` | `uuid` | YES | — | **FK → `profiles.id`. ⚠ NOT IN ANY MIGRATION** | `schema.ts:228` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:229-231` |

- **Indexes:** PK only. `participant_id` unindexed despite being the sole filter in `useParticipantSacraments` (`use-participants.ts:89`).
- **Foreign keys:** `sacraments_received_participant_id_participants_id_fk` → `participants(id)` `ON DELETE NO ACTION` (`0000_glamorous_naoko.sql:116`).
- **No `parish_id`.** Tenancy is inherited transitively through `participant_id` — which means any future RLS policy on this table needs a subquery join to `participants`. See §5.
- **Missing:** no unique constraint. The same baptism can be recorded any number of times for the same participant. `(participant_id, sacrament_type)` is a plausible unique key for baptism/confirmation (confession/eucharist legitimately repeat, so a partial unique index would be the correct shape).

### 2.8 `sessions`

A scheduled OCIA class meeting.

Defined at `src/db/schema.ts:252-269`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:253` |
| `date` | `date` | NO | — | Calendar date, no time component | `schema.ts:254` |
| `topic` | `text` | NO | — | | `schema.ts:255` |
| `catechist_id` | `uuid` | YES | — | **FK → `profiles.id`** — who taught | `schema.ts:256` |
| `parish_id` | `uuid` | NO | — | **FK → `parishes.id`** | `schema.ts:257-259` |
| `cohort_id` | `uuid` | YES | — | **FK → `cohorts.id`**. Added in `0002` | `schema.ts:260` |
| `notes` | `text` | YES | — | | `schema.ts:261` |
| `created_by` | `uuid` | YES | — | **FK → `profiles.id`. ⚠ NOT IN ANY MIGRATION** | `schema.ts:262` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:263-265` |
| `updated_at` | `timestamptz` | **YES** | `now()` | Client-set only (`use-sessions.ts:139`). **⚠ NOT IN ANY MIGRATION** | `schema.ts:266-268` |

- **Indexes:** PK only. `date` (the sort key at `use-sessions.ts:22`), `parish_id`, `cohort_id` all unindexed.
- **Foreign keys** (`0000_glamorous_naoko.sql:117-118`, `0002_nosy_layla_miller.sql:4`), all `ON DELETE NO ACTION`: `catechist_id` → `profiles(id)`, `parish_id` → `parishes(id)`, `cohort_id` → `cohorts(id)`. Plus schema-only `created_by` → `profiles(id)`.
- **No session can be deleted** while attendance rows reference it, and no hook implements a session-delete cascade (contrast `useDeleteParticipant`). There is no `useDeleteSession` at all.
- **Missing:** no unique constraint on `(parish_id, cohort_id, date)`. Duplicate sessions on the same date are possible and would double-count in dashboard attendance-rate maths (`src/routes/index.tsx:106-119`).

### 2.9 `attendance`

One row per (session, participant) pair. The highest-volume table.

Defined at `src/db/schema.ts:293-306`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:294` |
| `session_id` | `uuid` | NO | — | **FK → `sessions.id`** | `schema.ts:295-297` |
| `participant_id` | `uuid` | NO | — | **FK → `participants.id`** | `schema.ts:298-300` |
| `status` | `text` | NO | **none** | `present｜absent｜excused｜unmarked`. **Not null with no default** — every insert must supply it | `schema.ts:301` |
| `notes` | `text` | YES | — | | `schema.ts:302` |
| `created_at` | `timestamptz` | NO | `now()` | Doubles as the ordering key (`use-sessions.ts:56`) | `schema.ts:303-305` |

- **Indexes:** PK only. Both FK columns unindexed — this is the worst offender, since `attendance` grows as *sessions × participants* and is filtered by `session_id` (`use-sessions.ts:55`) and `participant_id` (`use-participants.ts:116`) on every roster and profile view.
- **Foreign keys:** `attendance_session_id_sessions_id_fk` → `sessions(id)`; `attendance_participant_id_participants_id_fk` → `participants(id)`. Both `ON DELETE NO ACTION` (`0000_glamorous_naoko.sql:110-111`).
- **`docs/SCHEMA.md:128` claims a unique constraint on `(sessionId, participantId)`. It does not exist.** No migration creates it and `drizzle/meta/0002_snapshot.json` shows `"uniqueConstraints": {}`. Three independent write paths can therefore create duplicates:
  1. `useUpdateAttendance` — deletes all rows for a session, then re-inserts (`use-sessions.ts:173-190`). **Non-transactional**: two concurrent catechists taking attendance on two tablets will interleave delete/insert and can leave doubled or missing rows.
  2. The kiosk inserts directly with no existence check (`src/routes/kiosk/$sessionId.tsx:264`).
  3. `seed-data.ts:229` bulk-inserts.

  The fix is a unique constraint plus an upsert:
  ```sql
  ALTER TABLE attendance
      ADD CONSTRAINT attendance_session_participant_uniq
      UNIQUE (session_id, participant_id);
  ```
  ```ts
  await supabase
      .from("attendance")
      .upsert(rows, { onConflict: "session_id,participant_id" })
  ```
- **`status` has no default** while the app's `resolve_unmarked_attendance()` function exists specifically to sweep `'unmarked'` rows (§7). The `'unmarked'` value is written only by the kiosk/attendance UI, never by the database.

### 2.10 `stage_transitions`

Append-only audit trail of pipeline movement. The closest thing the system has to an audit log.

Defined at `src/db/schema.ts:346-364`.

| Column | Type | Nullable | Default | Notes | Line |
|---|---|---|---|---|---|
| `id` | `uuid` | NO | `gen_random_uuid()` | **PK** | `schema.ts:347` |
| `participant_id` | `uuid` | NO | — | **FK → `participants.id`** | `schema.ts:348-350` |
| `from_stage_id` | `uuid` | YES | — | **FK → `stages.id`.** `NULL` = entry into the program | `schema.ts:351` |
| `to_stage_id` | `uuid` | NO | — | **FK → `stages.id`** | `schema.ts:352-354` |
| `date` | `date` | NO | — | Effective date of the rite, not the record date | `schema.ts:355` |
| `rite_name` | `text` | YES | — | e.g. "Rite of Acceptance", "Rite of Election" | `schema.ts:356` |
| `recorded_by` | `uuid` | NO | — | **FK → `profiles.id`** — the only mandatory actor column in the schema | `schema.ts:357-359` |
| `notes` | `text` | YES | — | | `schema.ts:360` |
| `created_at` | `timestamptz` | NO | `now()` | | `schema.ts:361-363` |

- **Indexes:** PK only. `participant_id` and `date` (the ordering key at `use-participants.ts:58` and `281`) are unindexed.
- **Foreign keys** (`0000_glamorous_naoko.sql:120-123`), all `ON DELETE NO ACTION`: `participant_id` → `participants(id)`, `from_stage_id` → `stages(id)`, `to_stage_id` → `stages(id)`, `recorded_by` → `profiles(id)`.
- **Append-only by convention, not by constraint.** `useDeleteParticipant` hard-deletes the audit trail (`use-participants.ts:249-252`), and `useRestoreDefaultStages` rewrites historical `to_stage_id` values to point at a different stage (`use-stages.ts:248-252`) — silently falsifying history. An audit table should be protected by an RLS policy denying `UPDATE`/`DELETE` to all non-service roles.

---

## 3. Enums & domain values

**There are no PostgreSQL enum types and no `CHECK` constraints anywhere in this database.** `drizzle/meta/0002_snapshot.json` reports `"enums": {}` at the top level and `"checkConstraints": {}` on every table. Every "enum" is a `text` column whose allowed values are enforced *only* by TypeScript's `$type<>()` annotation — which is a compile-time fiction that supabase-js, `psql`, the seed scripts, and any HTTP client can all ignore freely.

| Domain | Column(s) | Values | Meaning | Declared at |
|---|---|---|---|---|
| **User role** | `profiles.role` | `director` | Full access: participants, attendance, notes, user management, settings, export | `schema.ts:48-50`, `types.ts:80-85` |
| | | `coordinator` | Identical permission set to `director` in `ROLE_PERMISSIONS` (`auth.tsx:72-79`) — the two roles are indistinguishable today | |
| | | `catechist` | Write participants/attendance/notes + export; **no** user management or settings (`auth.tsx:80-85`) | |
| | | `readonly` | Export only (`auth.tsx:86`) | |
| **Participant type** | `participants.type` | `catechumen` | Unbaptized; follows the OCIA track | `schema.ts:147-149`, `types.ts:61-65` |
| | | `candidate` | Baptized non-Catholic; OCIA track; `denomination_of_origin` expected | |
| | | `confirmation_candidate` | Baptized Catholic seeking Confirmation; routed to the **confirmation** track (`types.ts:91-93`) | |
| **Participant status** | `participants.status` | `active` | Currently enrolled (default) | `schema.ts:153-156`, `types.ts:66-72` |
| | | `inactive` | Enrolled but not attending | |
| | | `withdrawn` | Left the program | |
| | | `completed` | Finished initiation | |
| | | `pending` | **Kiosk walk-in awaiting staff review** (`use-walk-in.ts:23`); drives the `pending-count` badge | |
| **Attendance status** | `attendance.status` | `present` | Attended | `schema.ts:301`, `types.ts:73` |
| | | `absent` | Did not attend | |
| | | `excused` | Absent with notice | |
| | | `unmarked` | Not yet recorded; swept to `absent` by `resolve_unmarked_attendance()` once the session date passes (§7) | |
| **Sacrament type** | `sacraments_received.sacrament_type` | `baptism`, `confirmation`, `eucharist`, `confession` | Sacrament recorded as already received | `schema.ts:220-222`, `types.ts:74-79` |
| **Stage track** | `stages.track` | `ocia` | Default. Inquiry → Catechumenate → Purification & Enlightenment → Mystagogy → Completed | `schema.ts:78`, `default-stages.ts:1-36`, `types.ts:88` |
| | | `confirmation` | Registration → Preparation → Ready for Confirmation → Confirmed | `default-stages.ts:37-64` |
| **Marriage status** | `participants.marriage_status` | `single`, `married_catholic`, `married_civil`, `divorced`, `widowed`, `annulled`, `convalidation_needed` | Canonical marital state; gates admission to sacraments. **The most sensitive field in the schema** | `schema.ts:164-172`, `types.ts:113-134` |

**Recommendation.** Either promote these to `pgEnum` (type-safe, but `ALTER TYPE` migrations are awkward) or add `CHECK` constraints (cheaper, easier to evolve). The latter is the pragmatic choice:

```sql
ALTER TABLE participants ADD CONSTRAINT participants_status_chk
    CHECK (status IN ('active','inactive','withdrawn','completed','pending'));
ALTER TABLE participants ADD CONSTRAINT participants_type_chk
    CHECK (type IN ('catechumen','candidate','confirmation_candidate'));
ALTER TABLE attendance ADD CONSTRAINT attendance_status_chk
    CHECK (status IN ('present','absent','excused','unmarked'));
ALTER TABLE profiles ADD CONSTRAINT profiles_role_chk
    CHECK (role IN ('director','coordinator','catechist','readonly'));
ALTER TABLE stages ADD CONSTRAINT stages_track_chk
    CHECK (track IN ('ocia','confirmation'));
```

Note the discrepancy worth resolving first: `docs/SCHEMA.md:29` documents only three roles (`director`/`catechist`/`readonly`), omitting `coordinator`, which the schema, `types.ts`, and the invite server function all support.

---

## 4. Multi-tenancy model

The tenant is a **parish**. `parishes.id` is the discriminator.

### Which tables carry `parish_id`

| Table | `parish_id`? | Nullable | How tenancy is determined |
|---|---|---|---|
| `parishes` | — | — | Is the tenant |
| `profiles` | **YES** | NO | Direct (`schema.ts:51`) |
| `stages` | **YES** | NO | Direct (`schema.ts:79`) |
| `cohorts` | **YES** | NO | Direct (`schema.ts:327`) |
| `sponsors` | **YES** | NO | Direct (`schema.ts:106`) |
| `participants` | **YES** | NO | Direct (`schema.ts:160`) |
| `sessions` | **YES** | NO | Direct (`schema.ts:257`) |
| `sacraments_received` | **NO** | — | Transitive via `participant_id → participants.parish_id` |
| `attendance` | **NO** | — | Transitive via `participant_id` *or* `session_id` — **two paths that can disagree** |
| `stage_transitions` | **NO** | — | Transitive via `participant_id` |

### Is the missing `parish_id` a leak?

**On its own, no — as a design choice it is defensible.** Denormalising the tenant key onto leaf tables is a trade-off: it costs a redundant column and an integrity risk (the copy can drift), and it buys single-table RLS predicates and single-table indexes. Both designs are used in practice.

**But in this codebase it is a liability**, for three reasons:

1. **RLS cost.** Every future policy on the three leaf tables must run a correlated subquery per row:
   ```sql
   USING (EXISTS (
       SELECT 1 FROM participants p
       WHERE p.id = attendance.participant_id
         AND p.parish_id = (SELECT parish_id FROM profiles WHERE id = auth.uid())
   ))
   ```
   With `participants.parish_id` unindexed (§2.6) and `attendance.participant_id` unindexed (§2.9), this is a sequential scan per row evaluated.
2. **`attendance` has two tenancy paths.** A row references both a session and a participant. Nothing constrains those to the same parish. A malicious or buggy insert can attach a participant from parish A to a session in parish B, and both parishes' RLS predicates would then arguably admit the row.
3. **It's academic today**, because the enforcement layer described below doesn't exist.

### How tenancy is enforced today

**As of `drizzle/0011_rls_all_tables.sql`, the database enforces it; the application still does not.**

**(a) Database — RLS. Enforced.** *This paragraph previously read "All ten policies are `USING (true) WITH CHECK (true)`… the database imposes zero tenant isolation", which was false in both directions — there were no policies and RLS was off entirely. Corrected 2026-08-08 with §6.* Every table is now scoped to `auth_parish_id()`, and the three leaf tables (`attendance`, `sacraments_received`, `stage_transitions`) are scoped through `participants`. A director of a second parish sees zero rows of the first parish's data, verified with a real JWT. See §6.

**(b) Application — query filters.** Only a minority of hooks scope by parish at all:

| Hook | Filters by parish? | Evidence |
|---|---|---|
| `useTeam` | **Yes** — `.eq("parish_id", parishId)` | `use-team.ts:24` |
| `useParish` | Yes — fetches by `id` | `use-parish.ts:13` |
| `useSaveStages` / `useRestoreDefaultStages` | Yes — `.eq("parish_id", parishId)` | `use-stages.ts:65`, `186` |
| `useCreateCohort` / `useActivateCohort` | Partially — the *deactivate* step is scoped | `use-cohorts.ts:42`, `72` |
| `useParticipants` | **No** | `use-participants.ts:17-24` |
| `useParticipant` | **No** | `use-participants.ts:35-41` |
| `useParticipantsBySponsor` | **No** | `use-participants.ts:502-506` |
| `useSessions` / `useSession` | **No** | `use-sessions.ts:19-26`, `38-42` |
| `useSessionAttendance` / `useAllAttendance` | **No** | `use-sessions.ts:53-57`, `77-83` |
| `useSponsors` / `useSponsor` | **No** | `use-sponsors.ts:9-16`, `29-34` |
| `useCohorts` | **No** | `use-cohorts.ts:19-23` |
| `useStages` | **No** | `use-stages.ts:10-14` |
| `useStageCounts` | **No** | `use-stages.ts:24-31` |
| `useRecentTransitions` / `useRecentSacraments` | **No** | `use-participants.ts:276-285`, `472-478` |
| `usePendingCount` | **No** | `use-walk-in.ts:44-50` |
| `profilesMap` (inline, dashboard) | **No** — selects every profile in the DB | `src/routes/index.tsx:82-85` |

Roughly three-quarters of read paths issue an unscoped `SELECT *`. The app is single-tenant *in practice* only because exactly one parish row exists. **The moment a second parish is created, every list view in the application shows both parishes' data**, with no code change and no error. Writes are safer only because `parish_id` is passed explicitly on insert (`use-participants.ts:153`, `use-sponsors.ts:58`, `use-sessions.ts:110`) — sourced from `useAuth().user.parishId`, which is client-controlled localStorage and therefore trivially forgeable (`auth.tsx:136`).

**Verdict: multi-tenancy is designed but not implemented.** The column is there; nothing enforces it at either layer.

---

## 5. What a correct RLS design would look like

Recorded here as the target state, for reference from §6 and §14.

```sql
-- Helper: the caller's parish, as a stable, inlinable function.
create or replace function auth_parish_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
    select parish_id from profiles where id = auth.uid()
$$;

-- Helper: the caller's role.
create or replace function auth_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select role from profiles where id = auth.uid()
$$;

-- Direct-tenancy tables: same shape for stages, cohorts, sponsors,
-- participants, sessions.
alter table participants enable row level security;

create policy participants_select on participants
    for select to authenticated
    using (parish_id = auth_parish_id());

create policy participants_write on participants
    for all to authenticated
    using (parish_id = auth_parish_id() and auth_role() <> 'readonly')
    with check (parish_id = auth_parish_id() and auth_role() <> 'readonly');

-- Leaf tables reached through participants.
create policy attendance_select on attendance
    for select to authenticated
    using (exists (
        select 1 from participants p
        where p.id = attendance.participant_id
          and p.parish_id = auth_parish_id()
    ));

-- Audit table: insert-only for humans.
create policy stage_transitions_insert on stage_transitions
    for insert to authenticated
    with check (recorded_by = auth.uid());
-- deliberately NO update/delete policy → those operations are denied.
```

Two prerequisites, in order:

1. **Replace the mock auth provider** (`src/lib/auth.tsx`) with Supabase Auth so that `auth.uid()` is populated. Until then, every policy above evaluates `auth.uid() → NULL → auth_parish_id() → NULL` and denies everything, breaking the app. *This is the gating task; RLS cannot be tightened before it lands.*
2. **Index `participants.parish_id` and `attendance.participant_id`**, or the subquery policies will dominate query time.

---

## 6. Row Level Security

> **CORRECTED 2026-08-08 (BACKLOG SEC-4).** Everything this section previously
> said was wrong, and wrong in the direction that understated the danger. It
> described ten tables with RLS *enabled* behind a placeholder
> `USING (true) WITH CHECK (true)` policy, and concluded the effect was
> "identical to RLS disabled". The live database was checked directly before
> writing this replacement: `pg_class.relrowsecurity` was **`false` on all ten
> tables** and `pg_policies` held **zero rows** for them. `src/db/setup-rls.ts`
> had never been run against this project. So there was no RLS and no policy —
> only Supabase's default grants, which gave `anon` **`SELECT, INSERT, UPDATE,
> DELETE, TRUNCATE, REFERENCES, TRIGGER`** on every one.
>
> The practical difference matters: a permissive policy still leaves RLS *on*,
> and RLS blocks nothing about `TRUNCATE` either way — but the earlier text led
> a reader to believe the only fix needed was better policies. It was not. Any
> visitor holding the browser-bundled anon key could have run
> `TRUNCATE participants` and destroyed 161 parishioner records and 1250
> attendance rows in one statement, with no policy able to stop it.
>
> The section below describes the state after `drizzle/0011_rls_all_tables.sql`.
> The lesson worth keeping: **this document was believed for months and was
> false.** Verify posture against `pg_class`, `pg_policies` and
> `information_schema.role_table_grants`, never against prose.

### 6.1 What is installed

RLS now lives in journalled migrations, where it appears in a diff and is
applied by `pnpm db:migrate`:

| Migration | Covers |
|---|---|
| `drizzle/0006_inquiries_rls.sql` | `inquiries`, plus the `auth_parish_id()` / `auth_role()` helpers |
| `drizzle/0007_revoke_excess_inquiries_grants.sql` | removes `DELETE, TRUNCATE, REFERENCES, TRIGGER` from `authenticated` on `inquiries` |
| `drizzle/0011_rls_all_tables.sql` | the other ten tables — grants, RLS, and all policies |

`src/db/setup-rls.ts` **is retired and now refuses to run.** Executing it would
have recreated a `FOR ALL USING (true) WITH CHECK (true)` policy with no `TO`
clause; because permissive policies are OR-ed, that single policy would have
re-opened all ten tables to `anon` alongside the correct ones, with no error and
no failing test.

### 6.2 Grants — the outer boundary

PostgREST exposes exactly what is granted, so the grant is checked before any
policy is consulted. On all eleven tables (`inquiries` included):

| Role | Privileges |
|---|---|
| `anon` | **none** — no grant and no policy. Absence is the enforcement. |
| `authenticated` | `SELECT, INSERT, UPDATE` only |
| `service_role` | full (bypasses RLS; server-only — every caller must be authenticated first, BACKLOG SEC-5) |

`DELETE` and `TRUNCATE` are revoked from `authenticated` everywhere.

**`TRUNCATE` bypasses row level security entirely.** Enabling RLS does not
restrain it; only revoking the privilege does. That is why the `REVOKE`
statements in `0011` are half the fix and not housekeeping.

Note that `REVOKE ... FROM PUBLIC` does **not** remove a role-specific grant.
Supabase's `ALTER DEFAULT PRIVILEGES` grants to the *named* roles `anon` and
`authenticated`, so both must be revoked by name — the lesson `0007` had to
learn after `0006` revoked only from `PUBLIC`.

### 6.3 Policy inventory

Thirty policies across the ten tables, every one scoped `TO authenticated`.
**No policy anywhere names `anon`, and none omits the `TO` clause** — a policy
without one is granted to `PUBLIC`, which on Supabase includes `anon`.

| Table | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `parishes` | own parish | — | director, coordinator | — |
| `profiles` | own row, or own parish | — (service_role only) | self, or director/coordinator — role changeable by **director only** | — |
| `stages` | own parish | director, coordinator | director, coordinator | — |
| `cohorts` | own parish | director, coordinator | director, coordinator | — |
| `participants` | own parish | director, coordinator, catechist | director, coordinator, catechist | — |
| `sponsors` | own parish | director, coordinator, catechist | director, coordinator, catechist | — |
| `sessions` | own parish | director, coordinator, catechist | director, coordinator, catechist | — |
| `attendance` | via `participants` | via `participants` **and** `sessions` | via `participants` and `sessions` | — |
| `sacraments_received` | via `participants` | director, coordinator, catechist | director, coordinator, catechist | — |
| `stage_transitions` | via `participants` | `recorded_by = auth.uid()`, non-readonly | **none — append-only** | — |

Points worth knowing:

* **`profiles` is the keystone.** `auth_role()` and `auth_parish_id()` both read
  it, so every other policy is only as strong as this one. Previously `anon`
  could run `UPDATE profiles SET role = 'director'`. RLS cannot compare the old
  and new value of a column on its own, so `profile_update_allowed()`
  (`SECURITY DEFINER`, one row, one boolean) is called from the `WITH CHECK`
  clause. A coordinator promoting themselves is rejected; so is moving a profile
  to another parish, and so is a role outside the four known values.
  There is deliberately **no INSERT policy**: profiles are created only by
  `inviteTeamMember` with the service-role key, which creates the auth user
  first, so a browser client can never mint an identity.
* **`readonly` appears in no `USING` or `WITH CHECK` clause anywhere.** It can
  read and nothing else.
* **`attendance` requires both ends in the caller's parish.** §4 notes the table
  has two tenancy paths that nothing forces to agree; the write policies close
  that by checking the participant *and* the session.
* **`stage_transitions` has no UPDATE and no DELETE policy**, so a recorded
  transition cannot be rewritten or erased from the browser. Its `recorded_by`
  is pinned to `auth.uid()`, which is BACKLOG SEC-7 enforced for that table.
* **A denying `USING` clause returns zero rows, not an error.** A `readonly`
  user's `UPDATE` reports success from PostgREST and changes nothing. Verify
  writes by re-reading the row, not by checking for an error.

### 6.4 Verification

Verified with real JWTs after applying `0011`, not by reading the SQL:

* `anon`, using the key that ships in the browser bundle, gets `42501` on
  `SELECT`, `INSERT`, `UPDATE` and `DELETE` for all ten tables;
  `has_table_privilege('anon', …)` is `false` for all seven privileges on all
  ten; and a live `SET ROLE anon; TRUNCATE participants` is denied.
* `relrowsecurity` is `true` on all ten; all 30 policies report
  `roles = {authenticated}` and none `{public}`.
* A director sees only their own parish; a director of a second parish sees
  0 of the 161 participants; cross-parish `INSERT` is rejected in both
  directions.
* A `readonly` user cannot insert, and their updates affect 0 rows.
* A coordinator cannot change any role, including their own.

Re-run these checks whenever a table is added. The `ensure_rls` event trigger
enables RLS on new tables automatically, but **it does not write policies and
does not revoke the default `anon` grants** — a new table is therefore
RLS-enabled, policy-free, and still granted to `anon`.

### 6.5 Function-level exposure

`resolve_unmarked_attendance()` was `SECURITY DEFINER` with `EXECUTE` defaulting
to `PUBLIC`, with no `SET search_path`, and its `UPDATE` was global across every
parish — so an anonymous `POST /rest/v1/rpc/resolve_unmarked_attendance` would
have rewritten attendance rows everywhere, bypassing all of §6.3 because
`SECURITY DEFINER` ignores RLS. `0011` pins its `search_path`, scopes the
`UPDATE` to `auth_parish_id()`, fails closed when that is NULL, and revokes
`EXECUTE` from `PUBLIC` and `anon`. Verified: anon gets `42501`. See §7.

Current function ACLs: `auth_parish_id`, `auth_role`,
`profile_update_allowed`, `resolve_unmarked_attendance` and `promote_inquiry`
are `authenticated` + `service_role`; `submit_inquiry`, `purge_inquiries` and
`link_profile_to_auth_user` are `service_role` only. No function in `public` is
executable by `anon`.

---

## 7. Database functions & triggers

**Triggers: none.** No `CREATE TRIGGER` appears anywhere in `src/db/**` or `drizzle/**`. In particular there is no `updated_at` trigger — that column is maintained entirely by application code (§10).

**Functions: one.** Defined in `src/db/setup-functions.ts:13-26`:

```sql
create or replace function resolve_unmarked_attendance()
returns void
language sql
security definer
as $$
    update attendance
    set status = 'absent'
    from sessions
    where attendance.session_id = sessions.id
      and attendance.status = 'unmarked'
      and sessions.date < current_date;
$$;
```

| Property | Value |
|---|---|
| **Purpose** | Convert attendance left as `'unmarked'` into `'absent'` once the session date has passed, so reports aren't skewed by unrecorded rows |
| **Language / volatility** | `sql`, implicitly `VOLATILE` (it writes) |
| **Security** | `SECURITY DEFINER` — runs as the function owner, bypassing RLS |
| **`search_path`** | **Not set.** A `SECURITY DEFINER` function without `SET search_path` is the textbook privilege-escalation vector: a caller who can create objects in an earlier-resolving schema can shadow `attendance` or `sessions` |
| **Grants** | Not restricted — `EXECUTE` is `PUBLIC` by default |
| **Called from** | `src/lib/resolve-attendance.ts:9`, invoked in a `useEffect` on login in `src/routes/__root.tsx:129-134` |
| **When it fires** | Once per authenticated mount of the root route — i.e. on every login *and every full page reload* while logged in. It is not scheduled; there is no `pg_cron` job |

**Issues:**

1. **No tenant scoping.** The `UPDATE` touches every parish's attendance rows. One user's page load mutates another parish's data. Correct form takes a parish argument:
   ```sql
   create or replace function resolve_unmarked_attendance(p_parish_id uuid)
   returns void
   language sql
   security definer
   set search_path = public
   as $$
       update attendance a
       set status = 'absent'
       from sessions s
       where a.session_id = s.id
         and a.status = 'unmarked'
         and s.date < current_date
         and s.parish_id = p_parish_id;
   $$;
   revoke execute on function resolve_unmarked_attendance(uuid) from public;
   grant execute on function resolve_unmarked_attendance(uuid) to authenticated;
   ```
2. **Missing `SET search_path`** — see above.
3. **Triggered by page load, not by time.** A parish with no logins for a month accumulates unresolved rows. This belongs in `pg_cron` (`select cron.schedule('resolve-attendance','0 3 * * *', ...)`) or a Supabase Edge Function on a schedule.
4. **`sessions.date < current_date` uses the database server's timezone.** Supabase runs UTC. A session on the US Pacific coast is treated as past up to 8 hours early. Since `sessions.date` is a bare `date`, the comparison should be made against the parish's local date.
5. **Result is discarded.** `resolveUnmarkedAttendance()` doesn't `await` an error check or surface failures (`resolve-attendance.ts:8-10`), and the caller doesn't await it at all (`__root.tsx:132`). Failures are silent.
6. **The function is invisible to the migration system.** It lives in an ad-hoc script, not in `drizzle/`. A fresh environment that runs `db:migrate` but forgets `setup-functions.ts` gets a database where `supabase.rpc(...)` 404s at runtime. It should be a hand-written migration file, e.g. `drizzle/0003_functions.sql`, added to `drizzle/meta/_journal.json`.

---

## 8. Migration history & workflow

### 8.1 The three migrations

`drizzle/meta/_journal.json` records three applied entries, all version 7, dialect `postgresql`.

| # | Tag | Timestamp (`when`) | Change |
|---|---|---|---|
| 0 | `0000_glamorous_naoko` | `1772140039861` | Initial schema — 9 tables, 14 foreign keys |
| 1 | `0001_short_leopardon` | `1772305330440` | `cohorts` table + requirements-tracking columns |
| 2 | `0002_nosy_layla_miller` | `1772554674478` | Cohort wiring + stage tracks |

**`0000_glamorous_naoko.sql` (123 lines).** Creates `attendance`, `parishes`, `participants`, `profiles`, `sacraments_received`, `sessions`, `sponsors`, `stage_transitions`, `stages` — then adds 14 FK constraints, all `ON DELETE no action ON UPDATE no action` (lines 110-123). No indexes, no unique constraints, no check constraints, no enums.

**`0001_short_leopardon.sql` (12 lines).**
- `CREATE TABLE cohorts` (lines 1-7)
- `participants.marriage_status text` — nullable (line 9)
- `participants.interview_completed boolean DEFAULT false NOT NULL` (line 10)
- `participants.birth_certificate_provided boolean DEFAULT false NOT NULL` (line 11)
- `sacraments_received.proof_provided boolean DEFAULT false NOT NULL` (line 12)
- FK `cohorts.parish_id → parishes.id` (line 13)

**`0002_nosy_layla_miller.sql` (4 lines).**
- `sessions.cohort_id uuid` — nullable (line 1)
- `sponsors.cohort_id uuid` — nullable (line 2)
- `stages.track text DEFAULT 'ocia' NOT NULL` (line 3)
- FKs for both new `cohort_id` columns (lines 4-5)

Note that both `cohort_id` columns were added *nullable with no backfill*, so every pre-existing session and sponsor has `cohort_id IS NULL`. `useSessions(cohortId)` and `useSponsors(cohortId)` filter with `.eq("cohort_id", cohortId)` (`use-sessions.ts:24`, `use-sponsors.ts:14`), which excludes `NULL` rows — so historical records silently vanish from cohort-filtered views. The dashboard passes `activeCohort?.id` into both (`src/routes/index.tsx:73`, `76`).

### 8.2 ⚠ Drift between `schema.ts` and the migrations

This is the most consequential structural finding in this document. **Six columns exist in `src/db/schema.ts` that appear in no migration file and in no snapshot.**

Diffing `src/db/schema.ts` against `drizzle/meta/0002_snapshot.json`:

| Table | Column | In `schema.ts` | In `0002_snapshot.json` | In any `.sql` |
|---|---|---|---|---|
| `participants` | `created_by uuid → profiles.id` | `schema.ts:177` | **NO** | **NO** |
| `sponsors` | `created_by uuid → profiles.id` | `schema.ts:111` | **NO** | **NO** |
| `sponsors` | `updated_at timestamptz` | `schema.ts:115-117` | **NO** | **NO** |
| `sacraments_received` | `created_by uuid → profiles.id` | `schema.ts:228` | **NO** | **NO** |
| `sessions` | `created_by uuid → profiles.id` | `schema.ts:262` | **NO** | **NO** |
| `sessions` | `updated_at timestamptz` | `schema.ts:266-268` | **NO** | **NO** |

Verified by enumerating the snapshot:

```
sessions  cols: id, date, topic, catechist_id, parish_id, cohort_id, notes, created_at
sponsors  cols: id, first_name, last_name, email, phone, is_parish_member,
                parish_id, cohort_id, notes, created_at
```

**The live database almost certainly has these columns anyway**, because the application queries them and would otherwise 400 on every request: `profiles!created_by(full_name)` appears at `use-participants.ts:38`, `475`, `use-sponsors.ts:31`, `use-sessions.ts:13`; `created_by` is written at `use-participants.ts:158`, `384`, `use-sponsors.ts:61`, `use-sessions.ts:113`; `updated_at` is written at `use-sponsors.ts:93` and `use-sessions.ts:139`.

**The inference: someone ran `pnpm db:push` instead of `db:generate && db:migrate`.** `db:push` diffs `schema.ts` straight against the live database and applies DDL without writing a migration file or updating the snapshot. The result is a database ahead of its own migration history.

**Why this matters.** Any new environment provisioned by `pnpm db:migrate` gets a database *missing six columns*, and the application breaks immediately on the participants list, sponsor detail, session list, and dashboard. Migration `0003` will also be generated against a stale snapshot and may attempt to re-add columns that already exist.

**Remediation:**

```bash
# 1. Regenerate against the current schema. Drizzle diffs schema.ts
#    against the snapshot (not the DB), so this emits the 6 missing columns.
pnpm db:generate --name reconcile_created_by_updated_at

# 2. Read drizzle/0003_*.sql. It should contain only the 6 ALTER TABLE ADD
#    COLUMN statements plus 4 FK constraints — nothing destructive.

# 3. Make it re-runnable against the already-pushed database:
#    edit the file to use ADD COLUMN IF NOT EXISTS.

# 4. Apply. On the pushed DB it is a no-op; on fresh DBs it does the work.
pnpm db:migrate
```

Then add a CI check that fails when `db:generate` produces a non-empty diff.

### 8.3 drizzle-kit workflow — which command is safe when

Configured by `drizzle.config.ts:6-13`: schema `./src/db/schema.ts`, out `./drizzle`, dialect `postgresql`, credentials from `DATABASE_URL` loaded from `.env.local` then `.env` (`drizzle.config.ts:4`).

| Script | Command | What it does | Safe in dev? | Safe in prod? |
|---|---|---|---|---|
| `pnpm db:generate` | `drizzle-kit generate` | Diffs `schema.ts` against the latest snapshot; writes a new `.sql` + snapshot + journal entry. **Touches no database.** | **Always** | **Always** (nothing is applied) |
| `pnpm db:migrate` | `drizzle-kit migrate` | Applies pending migrations in journal order, tracked in `drizzle.__drizzle_migrations` | **Yes** | **Yes — the only sanctioned production path.** Review the SQL and take a backup first |
| `pnpm db:push` | `drizzle-kit push` | Diffs `schema.ts` directly against the live DB and applies DDL. Writes **no** migration file. Will propose destructive changes (column drops, type narrowing) | **Prototyping only.** It is what caused the drift in §8.2 | **NEVER.** Silent data loss, no history, no rollback, no review |
| `pnpm db:pull` | `drizzle-kit pull` | Introspects the live DB and emits a schema file + snapshot. Useful for reconciling drift | Yes | Read-only, but overwrites local schema files — commit first |
| `pnpm db:studio` | `drizzle-kit studio` | Browser data browser/editor on `DATABASE_URL` | Yes | **No.** Full unaudited write access via a local web UI |

**Rule for this project going forward:** `db:generate` → review the `.sql` → commit → `db:migrate`. Treat `db:push` as forbidden outside a throwaway local database, and add it to the team's review checklist.

**Also note:** `package.json:14-25` defines scripts for the five drizzle-kit commands and `db:seed`, but **no scripts for `seed-data.ts`, `seed-profiles.ts`, `seed-requirements.ts`, or `setup-functions.ts`.** Those must be invoked as `pnpm tsx src/db/<file>.ts`, which is undocumented anywhere. See §11.

---

## 9. Seeding

Four seed scripts plus two setup scripts, none of which are wired into `package.json` beyond `db:seed`.

### 9.1 Script-by-script

| Script | Entry | Produces | Idempotent? |
|---|---|---|---|
| `src/db/seed.ts` | `pnpm db:seed` | 1 parish + 9 stages | **No** |
| `src/db/seed-profiles.ts` | `pnpm tsx src/db/seed-profiles.ts` | 3 profiles | **Yes** |
| `src/db/seed-data.ts` | `pnpm tsx src/db/seed-data.ts` | 2 cohorts, 12 sponsors, 18 participants, 10 sessions, ~140 attendance, transitions, sacraments | **Yes, but destructively** |
| `src/db/seed-requirements.ts` | `pnpm tsx src/db/seed-requirements.ts` | Backfills marriage/interview/birth-cert/proof flags | **Yes** |
| `src/db/setup-functions.ts` | `pnpm tsx src/db/setup-functions.ts` | `resolve_unmarked_attendance()` | **Yes** (`create or replace`) |
| `src/db/setup-rls.ts` | **retired — refuses to run** | nothing; RLS ships in `drizzle/0011_rls_all_tables.sql` | n/a |

All six open their own `pg.Pool` / `drizzle()` against `DATABASE_URL` after `config({ path: [".env.local", ".env"] })`, independent of `src/db/index.ts`.

**`seed.ts` (`src/db/seed.ts:10-37`)** — inserts one parish named "St. Michael's Catholic Church" with a **random** `id`, then inserts all nine `DEFAULT_STAGES` scoped to it. **Not idempotent:** a second run creates a *second* parish with a *second* set of nine stages. There is no `onConflict`, and `parishes.name` has no unique constraint to conflict on.

**`seed-profiles.ts` (`src/db/seed-profiles.ts:10-63`)** — takes the first parish (`.limit(1)`, line 14 — arbitrary if several exist) and upserts three profiles with hardcoded UUIDs (lines 25, 32, 39) matching the mock users in `src/lib/auth.tsx:16,25,34`. Uses `onConflictDoUpdate` on `profiles.id` (lines 51-58), so **idempotent**. Note these UUIDs have no corresponding `auth.users` rows (§2.2), and two are real personal email addresses.

**`seed-data.ts` (`src/db/seed-data.ts:52-332`)** — the bulk demo generator. `faker.seed(42)` (line 21) makes output deterministic *per run*, though `new Date()` arithmetic for session dates (lines 186-191) means dates shift with wall-clock time.

Two serious problems:

1. **The cleanup is unscoped and global** (lines 57-63):
   ```ts
   await db.delete(attendance)
   await db.delete(stageTransitions)
   await db.delete(sacramentsReceived)
   await db.delete(sessions)
   await db.delete(participants)
   await db.delete(sponsors)
   await db.delete(cohorts).where(eq(cohorts.parishId, PARISH_ID))
   ```
   The first six have **no `WHERE` clause**. Running this against any database with real data **deletes every participant, sponsor, session, attendance record, sacramental record, and stage transition across all parishes**. Only the `cohorts` delete is scoped. Given that `DATABASE_URL` in `.env.local` points at a real Supabase project, this is one mistaken command away from total data loss.

2. **`PARISH_ID` and `DIRECTOR_ID` are hardcoded** (lines 23-24):
   ```ts
   const PARISH_ID = "58baf6e3-5381-4cf4-a5f8-de4cd122dda9"
   const DIRECTOR_ID = "f96c807c-a7b2-4607-a4df-b047663ff920"
   ```
   `PARISH_ID` matches the constant in `src/lib/auth.tsx:12`, but **`seed.ts` generates a random parish id** (`schema.ts:17` `defaultRandom()`). So the documented sequence `db:seed` → `seed-data.ts` **fails on a fresh database** with a foreign-key violation on the cohorts insert (line 78), because parish `58baf6e3-…` does not exist. The scripts only compose on the one machine where that specific parish row happens to exist. `DIRECTOR_ID` has the same problem relative to `seed-profiles.ts` — it works only because that script also hardcodes the UUID.

   Fix: have `seed.ts` insert the parish with an explicit id, and have `seed-data.ts` look the parish up by name rather than assume.

**`seed-requirements.ts` (`src/db/seed-requirements.ts:20-85`)** — a backfill for the columns added in migration `0001`. Reads all participants (line 24, unscoped) and assigns `marriage_status` / `interview_completed` / `birth_certificate_provided` by array index modulo (lines 32-48), then sets `proof_provided` on all sacrament records (lines 65-77). One `UPDATE` per row — 18 participants and ~11 sacraments is fine, but the pattern doesn't scale. **Idempotent in the sense that re-running converges to the same state** (index-derived, deterministic), but it **overwrites any real values a user has entered**. Do not run against a database with real data.

### 9.2 Execution order

```
db:migrate                      # tables must exist
  → setup-functions.ts          # order-independent
  → seed.ts                     # parish + stages (nothing else works without stages)
  → seed-profiles.ts            # needs a parish
  → seed-data.ts                # needs stages + the DIRECTOR profile (FK on recorded_by)
  → seed-requirements.ts        # needs participants + sacraments to exist
```

Hard dependencies the scripts assert themselves: `seed-data.ts:71-73` throws `"No stages found. Run seed.ts first."`; `seed-profiles.ts:15-18` exits with `"No parish found. Run db:seed first."`.

### 9.3 Can you run it twice safely?

| Script | Twice? | Consequence |
|---|---|---|
| `setup-functions.ts` | **Yes** | `create or replace` |
| `setup-rls.ts` | n/a | retired; exits with an error. RLS is applied by `pnpm db:migrate` |
| `seed.ts` | **No** | Duplicate parish + duplicate 9 stages. `seed-profiles.ts` then picks an arbitrary one via `.limit(1)` |
| `seed-profiles.ts` | **Yes** | `onConflictDoUpdate` on `id` |
| `seed-data.ts` | **Yes, destructively** | Wipes all domain data (globally) and regenerates. Never on real data |
| `seed-requirements.ts` | **Yes** | Converges to the same values; overwrites human-entered values |

**Recommended fixes:** make `seed.ts` idempotent by pinning the parish UUID and using `onConflictDoNothing`; scope every `seed-data.ts` delete by `parish_id`; add a `NODE_ENV !== "production"` guard to the top of both destructive scripts; and add the missing `package.json` scripts so nobody has to reconstruct the invocation.

---

## 10. Query layer

### 10.1 Architecture

Three distinct access paths, with no single convention:

| Path | Client | Auth context | Used for | Files |
|---|---|---|---|---|
| **Browser → Supabase (anon key)** | `src/lib/supabase.ts` — `createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY)` | None (mock auth never signs in) | **~95% of all data access** | all 8 data hooks, `routes/index.tsx`, `routes/kiosk/$sessionId.tsx`, `routes/settings/index.tsx`, `routes/auth/callback.tsx` |
| **Server fn → Supabase (service role)** | `src/lib/supabase-admin.ts` — guarded by `@tanstack/react-start/server-only` | Bypasses RLS entirely | Team invite / update / remove only | `src/lib/server/invite-team-member.ts`, `src/lib/server/manage-team-member.ts` |
| **Drizzle (`node-postgres`)** | `src/db/index.ts` — `drizzle(process.env.DATABASE_URL!)` | Direct superuser-ish connection | **Seed scripts only — never at runtime.** `src/db/index.ts` is imported by nothing | `src/db/index.ts` |

Notably, **Drizzle is used only for type inference at runtime.** `src/lib/types.ts:16-25` derives every domain type via `InferSelectModel<typeof table>`, and the hooks then hand-map `snake_case` PostgREST rows to those `camelCase` types (e.g. `mapParticipant` at `use-participants.ts:541-570`, `mapSponsor` at `use-sponsors.ts:136-153`, `mapStage` at `use-stages.ts:282-293`). This means **the types are structurally guaranteed but the mapping is not** — every mapper is hand-written `as` casts over `Record<string, unknown>`, so a column rename in `schema.ts` compiles cleanly and fails at runtime. `mapStageRow` is duplicated verbatim in `use-participants.ts:517` and `use-stages.ts:282`; `mapParticipant`-shaped code appears in both `use-participants.ts:541` and `use-sessions.ts:272`.

### 10.2 Mock vs. real — verified per hook

**This was checked hook by hook.** `src/lib/mock-data.ts` (366 lines of Faker fixtures) is imported by **zero** files — `grep -rn "mock-data" src/` returns nothing. It is dead code and should be deleted.

| Hook | File:line | Data source | Mock? |
|---|---|---|---|
| `useParticipants` | `use-participants.ts:13` | `supabase.from("participants")` | **Real** |
| `useParticipant` | `use-participants.ts:31` | `supabase.from("participants")` | **Real** |
| `useParticipantTransitions` | `use-participants.ts:48` | `supabase.from("stage_transitions")` | **Real** |
| `useParticipantSacraments` | `use-participants.ts:82` | `supabase.from("sacraments_received")` | **Real** |
| `useParticipantAttendance` | `use-participants.ts:109` | `supabase.from("attendance")` | **Real** |
| `useCreateParticipant` | `use-participants.ts:131` | `supabase … .insert` | **Real** |
| `useUpdateParticipant` | `use-participants.ts:172` | `supabase … .update` | **Real** |
| `useDeleteParticipant` | `use-participants.ts:243` | `supabase … .delete` ×4 | **Real** |
| `useRecentTransitions` | `use-participants.ts:272` | `supabase.from("stage_transitions")` | **Real** |
| `useRecordTransition` | `use-participants.ts:310` | insert + update | **Real** |
| `useCreateSacrament` | `use-participants.ts:361` | `supabase … .insert` | **Real** |
| `useUpdateSacrament` | `use-participants.ts:400` | `supabase … .update` | **Real** |
| `useDeleteSacrament` | `use-participants.ts:446` | `supabase … .delete` | **Real** |
| `useRecentSacraments` | `use-participants.ts:468` | `supabase.from("sacraments_received")` | **Real** |
| `useParticipantsBySponsor` | `use-participants.ts:498` | `supabase.from("participants")` | **Real** |
| `useSessions` / `useSession` | `use-sessions.ts:15`, `33` | `supabase.from("sessions")` | **Real** |
| `useSessionAttendance` | `use-sessions.ts:48` | `supabase.from("attendance")` | **Real** |
| `useAllAttendance` | `use-sessions.ts:73` | `supabase.from("attendance")` | **Real** |
| `useCreateSession` / `useUpdateSession` | `use-sessions.ts:98`, `126` | `supabase.from("sessions")` | **Real** |
| `useUpdateAttendance` | `use-sessions.ts:159` | delete + insert | **Real** |
| `useUpdateSingleAttendance` | `use-sessions.ts:202` | `supabase … .update` | **Real** |
| `useSponsors` / `useSponsor` | `use-sponsors.ts:5`, `23` | `supabase.from("sponsors")` | **Real** |
| `useCreateSponsor` / `useUpdateSponsor` / `useDeleteSponsor` | `use-sponsors.ts:46`, `77`, `113` | `supabase.from("sponsors")` | **Real** |
| `useStages` | `use-stages.ts:6` | `supabase.from("stages")` | **Real** |
| `useStageCounts` | `use-stages.ts:20` | `supabase.from("participants")` | **Real** |
| `useSaveStages` / `useRestoreDefaultStages` | `use-stages.ts:53`, `177` | `supabase.from("stages")` | **Real** |
| `useCohorts` / `useCreateCohort` / `useActivateCohort` / `useDeleteCohort` | `use-cohorts.ts:15`, `29`, `64`, `89` | `supabase.from("cohorts")` | **Real** |
| `useParish` / `useUpdateParish` | `use-parish.ts:5`, `21` | `supabase.from("parishes")` | **Real** |
| `useTeam` | `use-team.ts:16` | `supabase.from("profiles")` | **Real** |
| `useRegisterWalkIn` / `usePendingCount` | `use-walk-in.ts:4`, `40` | `supabase.from("participants")` | **Real** |
| `useLiturgicalCalendar` | `use-liturgical-calendar.ts:5` | `generateLiturgicalMap()` — pure computation | N/A (not DB) |
| `useLiturgicalDay` | `use-liturgical-day.ts:68` | `romcal` — pure computation, `useMemo` not `useQuery` | N/A (not DB) |
| `usePersistedState` | `use-persisted-state.ts:8` | `sessionStorage` | N/A (not DB) |
| `useVirtualKeyboard` | `use-virtual-keyboard.ts` | Browser API | N/A (not DB) |

**Result: 0 of 33 data hooks return mock data.** The only mock left in the system is authentication (`src/lib/auth.tsx`). The README is wrong on this point in three separate places.

### 10.3 Query-key registry

Keys are constructed inline at each call site; there is no `queryKeys` factory module. Two conventions coexist — positional segments (`["participants", id]`) and a trailing filter object (`["participants", { cohortYear }]`) — which is workable because TanStack Query matches prefixes structurally, but is easy to get wrong.

| Query key | Hook | Params | Notes |
|---|---|---|---|
| `["participants", { cohortYear }]` | `useParticipants` | `cohortYear?: string` | `use-participants.ts:15` |
| `["participants", id]` | `useParticipant` | `id: string` | `use-participants.ts:33` |
| `["participants", participantId, "transitions"]` | `useParticipantTransitions` | | `use-participants.ts:50` |
| `["participants", participantId, "sacraments"]` | `useParticipantSacraments` | | `use-participants.ts:84` |
| `["participants", participantId, "attendance"]` | `useParticipantAttendance` | | `use-participants.ts:111` |
| `["participants", "sponsor", sponsorId]` | `useParticipantsBySponsor` | | `use-participants.ts:500` — **collides in shape with `["participants", id]`** |
| `["transitions", "recent", limit, { cohortName }]` | `useRecentTransitions` | `limit = 10` | `use-participants.ts:274` |
| `["sacraments", "recent", limit]` | `useRecentSacraments` | `limit = 10` | `use-participants.ts:470` |
| `["sessions", { cohortId }]` | `useSessions` | | `use-sessions.ts:17` |
| `["sessions", id]` | `useSession` | | `use-sessions.ts:35` |
| `["sessions", sessionId, "attendance"]` | `useSessionAttendance` | | `use-sessions.ts:50` |
| `["attendance", { cohortId }]` | `useAllAttendance` | | `use-sessions.ts:75` |
| `["sponsors", { cohortId }]` | `useSponsors` | | `use-sponsors.ts:7` |
| `["sponsors", id]` | `useSponsor` | | `use-sponsors.ts:25` |
| `["stages"]` | `useStages` | | `use-stages.ts:8` |
| `["stages", "counts", { cohortYear }]` | `useStageCounts` | | `use-stages.ts:22` |
| `["cohorts"]` | `useCohorts` | | `use-cohorts.ts:17` |
| `["parish", parishId]` | `useParish` | `enabled: !!parishId` | `use-parish.ts:7-8` |
| `["team", parishId]` | `useTeam` | `enabled: !!parishId` | `use-team.ts:18-19` |
| `["pending-count", { cohortName }]` | `usePendingCount` | `refetchInterval: 30_000` | `use-walk-in.ts:42`, `55` |
| `["profiles", "nameMap"]` | inline (dashboard) | `staleTime: 5 min` | `src/routes/index.tsx:80`, `90` |
| `["liturgical-calendar", year]` | `useLiturgicalCalendar` | `staleTime: ∞`, `gcTime: 1 h` | `use-liturgical-calendar.ts:8-10` |

**Key-collision hazard.** `["participants", "sponsor", sponsorId]` (`use-participants.ts:500`) sits in the same namespace as `["participants", id, "transitions"]` (`use-participants.ts:50`). If a participant's UUID were ever the literal string `"sponsor"` they'd collide — practically impossible with UUIDs, but the underlying issue is real: `useUpdateParticipant` invalidates `["participants", "sponsor"]` (`use-participants.ts:229-232`), which by prefix-matching also invalidates every `["participants", "sponsor", *]` query — intended — while `invalidateQueries({ queryKey: ["participants"] })` (line 226) invalidates *all* of the above including the per-participant sub-resources. That's over-invalidation, not incorrectness, but it means one participant edit refetches every participant list, detail, transition list, sacrament list, and attendance list currently mounted.

**Recommendation:** introduce a key factory so the hierarchy is explicit and greppable.

```ts
export const qk = {
    participants: {
        all: () => ["participants"] as const,
        list: (cohortYear?: string) => ["participants", "list", { cohortYear }] as const,
        detail: (id: string) => ["participants", "detail", id] as const,
        transitions: (id: string) => ["participants", "detail", id, "transitions"] as const,
        sacraments: (id: string) => ["participants", "detail", id, "sacraments"] as const,
        attendance: (id: string) => ["participants", "detail", id, "attendance"] as const,
        bySponsor: (sponsorId: string) => ["participants", "bySponsor", sponsorId] as const,
    },
}
```

### 10.4 Caching configuration

**The `QueryClient` is constructed with no options at all** (`src/integrations/tanstack-query/root-provider.tsx:15`):

```ts
const queryClient = new QueryClient()
```

So every query inherits TanStack Query v5 defaults: `staleTime: 0`, `gcTime: 5 min`, `refetchOnWindowFocus: true`, `refetchOnMount: true`, `refetchOnReconnect: true`, `retry: 3` with exponential backoff.

`staleTime: 0` means **every query refetches on every component mount and every window focus.** On the dashboard — which mounts eight queries simultaneously (`src/routes/index.tsx:69-91`) — tabbing away and back re-runs all eight, including the unbounded `useAllAttendance`. On a parish tablet left open all day this is a lot of redundant traffic and a lot of Supabase egress.

Only three places override anything:

| Location | Setting | Rationale |
|---|---|---|
| `use-liturgical-calendar.ts:9-10` | `staleTime: Infinity`, `gcTime: 1 h` | Pure computation, immutable for a given year — correct |
| `src/routes/index.tsx:90` | `staleTime: 5 * 60 * 1000` | Profile name map rarely changes — correct |
| `use-walk-in.ts:55` | `refetchInterval: 30_000` | Polls the kiosk pending count. Runs regardless of tab visibility (no `refetchIntervalInBackground: false`) and never stops |

**Recommendation** — set sensible global defaults and let hooks opt out:

```ts
const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            gcTime: 5 * 60_000,
            refetchOnWindowFocus: false,
            retry: 1,
        },
    },
})
```

Reference data (`useStages`, `useCohorts`, `useParish`) can go much higher — 5-10 minutes — since it changes only through Settings.

### 10.5 Mutation & invalidation patterns

Every mutation uses `onSuccess` + `invalidateQueries`. **No mutation anywhere uses optimistic updates** (`onMutate` / `setQueryData` rollback), so every write shows a full round-trip latency before the UI updates — noticeable in the tap-to-toggle attendance UI, which is explicitly built for tablets.

| Mutation | Invalidates | File:line |
|---|---|---|
| `useCreateParticipant` | `["participants"]`, `["stages","counts"]` | `use-participants.ts:165-169` |
| `useUpdateParticipant` | `["participants", id]`, `["participants"]`, conditionally `["participants","sponsor"]` and `["pending-count"]` | `use-participants.ts:222-239` |
| `useDeleteParticipant` | `["participants"]`, `["stages","counts"]`, `["attendance"]` | `use-participants.ts:264-269` |
| `useRecordTransition` | 5 keys incl. `["transitions"]`, `["stages","counts"]` | `use-participants.ts:343-357` |
| `useCreateSacrament` / `useUpdateSacrament` / `useDeleteSacrament` | `["participants", pid, "sacraments"]` | `use-participants.ts:388-396`, `434-442`, `456-464` |
| `useCreateSession` | `["sessions"]` | `use-sessions.ts:120-122` |
| `useUpdateSession` | `["sessions", id]`, `["sessions"]` | `use-sessions.ts:150-155` |
| `useUpdateAttendance` | `["sessions", sid, "attendance"]`, `["attendance"]` | `use-sessions.ts:193-198` |
| `useUpdateSingleAttendance` | + `["participants", pid, "attendance"]` | `use-sessions.ts:220-232` |
| `useCreateSponsor` | **`setQueryData(["sponsors"], append)`** — the only cache-write mutation | `use-sponsors.ts:68-73` |
| `useUpdateSponsor` / `useDeleteSponsor` | `["sponsors", id]`, `["sponsors"]` (+ `["participants"]` on delete) | `use-sponsors.ts:104-110`, `129-132` |
| `useSaveStages` / `useRestoreDefaultStages` | `["stages"]`, `["stages","counts"]`, `["participants"]` | `use-stages.ts:169-173`, `274-278` |
| `useCohorts` mutations | `["cohorts"]` | `use-cohorts.ts:58-61`, `83-86`, `99-101` |
| `useRegisterWalkIn` | `["participants"]`, `["pending-count"]` | `use-walk-in.ts:33-36` |

**Bugs and gaps in this table:**

1. **`useCreateSponsor` writes to the wrong key.** It calls `setQueryData<Sponsor[]>(["sponsors"], …)` (`use-sponsors.ts:69`), but `useSponsors` reads from `["sponsors", { cohortId }]` (`use-sponsors.ts:7`). Those are different keys — `["sponsors"]` is only a *prefix*, and `setQueryData` requires an exact match. **The new sponsor never appears in the list until something else invalidates it.** Fix: `queryClient.invalidateQueries({ queryKey: ["sponsors"] })`.
2. **`useRecordTransition` doesn't invalidate `["attendance"]`**, though changing a stage can change roster membership in downstream views.
3. **`useCreateSession` doesn't invalidate `["attendance"]`**, so `useAllAttendance` (which inner-joins sessions at `use-sessions.ts:79`) can hold a stale set.
4. **`useUpdateParish` doesn't invalidate `["parish"]` broadly** — only `["parish", id]` (`use-parish.ts:60-62`). Fine today, but the kiosk reads `kiosk_pin` from a separately-fetched parish record.
5. **`useDeleteSacrament` / `useUpdateSacrament` don't invalidate `["sacraments","recent"]`**, so the dashboard's recent-sacraments feed shows deleted records until remount.

### 10.6 Server functions vs. direct client calls

Only three operations go through the server (`createServerFn` from `@tanstack/react-start`), all in `src/lib/server/`, all using the **service-role** client:

| Server function | Purpose | Validation | Authorisation |
|---|---|---|---|
| `inviteTeamMember` | `auth.admin.inviteUserByEmail` + upsert `profiles` | Zod: `fullName`, `email`, `role ∈ {coordinator,catechist,readonly}`, `parishId` uuid | **None.** `// TODO: When real auth is added, validate the caller's session here` (`invite-team-member.ts:18-19`) |
| `updateTeamMember` | Update `profiles` role/name/email + `auth.admin.updateUserById` | Zod: `memberId` uuid, `role ∈ {director,coordinator,catechist,readonly}` | **None** — same TODO (`manage-team-member.ts:19-20`) |
| `removeTeamMember` | Delete `profiles` row + `auth.admin.deleteUser` | Zod: `memberId` uuid | **None** — same TODO (`manage-team-member.ts:52-53`) |

`inviteTeamMember` correctly excludes `director` from the assignable roles (`invite-team-member.ts:8`), but `updateTeamMember` **includes it** (`manage-team-member.ts:11`) — so the privilege ceiling can be escaped through the update path.

These endpoints are unauthenticated HTTP handlers wielding the service-role key. Anyone who can `POST` to them can invite themselves into any parish, promote any account to `director`, or delete any user. The `parishId` is taken from the request body with no verification that the caller belongs to it (`invite-team-member.ts:23`).

**Everything else — all reads, all participant/sponsor/session/attendance writes — bypasses the server entirely** and goes browser-to-Postgres over the anon key. That is the intended Supabase architecture, but it is *only* safe when RLS carries the authorisation. Here it does not (§6).

---

## 11. Data integrity & performance

### 11.1 Missing indexes

**Zero non-PK indexes exist.** Every column below is used as a filter, join, or sort key by application code and is backed by nothing but sequential scan.

| Priority | Suggested index | Why | Query site |
|---|---|---|---|
| **P0** | `attendance (session_id)` | Every attendance-taking and kiosk screen | `use-sessions.ts:55` |
| **P0** | `attendance (participant_id)` | Participant detail attendance tab | `use-participants.ts:116` |
| **P0** | `attendance (session_id, participant_id)` **UNIQUE** | Correctness, not just speed — see §2.9 | delete/insert at `use-sessions.ts:173-190` |
| **P0** | `participants (parish_id)` | Tenant scoping (once RLS exists) | future RLS predicate |
| **P1** | `participants (cohort_year)` | Roster filtering | `use-participants.ts:22` |
| **P1** | `participants (status)` | Stage counts, pending count | `use-stages.ts:27`, `use-walk-in.ts:47` |
| **P1** | `participants (current_stage_id)` | Stage counts, stage-delete safety check | `use-stages.ts:78` |
| **P1** | `participants (sponsor_id)` | Sponsor detail page | `use-participants.ts:505` |
| **P1** | `stage_transitions (participant_id)` | Participant timeline | `use-participants.ts:57` |
| **P1** | `stage_transitions (date DESC)` | Dashboard recent activity | `use-participants.ts:281` |
| **P1** | `sacraments_received (participant_id)` | Sacraments tab | `use-participants.ts:89` |
| **P1** | `sessions (parish_id, date DESC)` | Session list ordering | `use-sessions.ts:22` |
| **P2** | `sessions (cohort_id)`, `sponsors (cohort_id)` | Cohort filtering | `use-sessions.ts:24`, `use-sponsors.ts:14` |
| **P2** | `profiles (parish_id)` | Team list | `use-team.ts:24` |
| **P2** | `stages (parish_id, track, sort_order)` | Stage list ordering | `use-stages.ts:13` |
| **P2** | `sponsors (parish_id, last_name)` | Sponsor list ordering | `use-sponsors.ts:12` |
| **P2** | `participants (parish_id, last_name)` | Roster ordering | `use-participants.ts:20` |

At 18 participants and 10 sessions none of this is measurable. At 200 participants × 30 sessions/year × 5 years, `attendance` is ~30,000 rows and every unindexed `session_id` lookup is a full scan — on top of RLS predicates that would add a correlated subquery per row.

### 11.2 N+1 and sequential-await patterns

| Location | Pattern | Cost |
|---|---|---|
| `use-stages.ts:124-167` | Nested loop over tracks × stages, `await` per stage — one HTTP round-trip per stage on every Settings save | 9 sequential requests for the default set; no transaction, so a mid-loop failure leaves stages half-renumbered |
| `use-stages.ts:208-272` | `useRestoreDefaultStages` — up to 9 inserts, then per-custom-stage: 1 participant update + 2 transition updates + 1 delete, then 9 more updates | 30+ sequential round-trips, non-atomic |
| `use-participants.ts:248-262` | `useDeleteParticipant` — 4 sequential deletes emulating `ON DELETE CASCADE` | **Non-transactional.** A failure after deleting attendance but before deleting the participant leaves the participant with a silently truncated history |
| `use-sessions.ts:173-190` | `useUpdateAttendance` — delete-all-then-insert-all | **Non-transactional and racy.** Two tablets = lost or duplicated rows |
| `use-cohorts.ts:39-55`, `69-81` | Deactivate-then-activate in two statements | Non-atomic; can leave 0 or 2+ active cohorts |
| `use-participants.ts:323-341` | `useRecordTransition` — insert transition, then update participant stage | Non-atomic; a failure between them leaves an audit entry contradicting the participant's actual stage |
| `seed-requirements.ts:50-57`, `74-77` | One `UPDATE` per row in a loop | Acceptable for a seed script only |

**The systemic fix** is to move these multi-statement operations into Postgres functions so they're atomic:

```sql
create or replace function record_stage_transition(
    p_participant_id uuid,
    p_from_stage_id  uuid,
    p_to_stage_id    uuid,
    p_date           date,
    p_rite_name      text,
    p_notes          text
) returns void
language plpgsql
security invoker            -- respects RLS
set search_path = public
as $$
begin
    insert into stage_transitions
        (participant_id, from_stage_id, to_stage_id, date, rite_name, recorded_by, notes)
    values
        (p_participant_id, p_from_stage_id, p_to_stage_id, p_date, p_rite_name, auth.uid(), p_notes);

    update participants
    set current_stage_id = p_to_stage_id,
        updated_at       = now()
    where id = p_participant_id;
end;
$$;
```

Note this also removes `recordedBy` from client control — currently the client supplies it (`use-participants.ts:319`, `331`), so the audit log records whatever the browser claims.

### 11.3 Unbounded queries

No hook paginates. `.limit()` appears in only three places: `useRecentTransitions` (`use-participants.ts:282`), `useRecentSacraments` (`use-participants.ts:478`), and `seed-profiles.ts:14`.

| Hook | Query | Growth |
|---|---|---|
| `useAllAttendance` | `SELECT *, sessions!inner(cohort_id) FROM attendance` | **Worst case.** Sessions × participants. Loaded on the dashboard on every mount (`src/routes/index.tsx:74`) |
| `useParticipants` | `SELECT *, stages(*), sponsors(*) FROM participants` | All participants, all cohorts, all parishes, with two embedded joins |
| `useSessions` | `SELECT * FROM sessions` | All sessions ever |
| `useSponsors` | `SELECT * FROM sponsors` | All sponsors |
| `useStages` | `SELECT * FROM stages` | All parishes' stages |
| `useCohorts` | `SELECT * FROM cohorts` | All cohorts |
| `profilesMap` | `SELECT id, full_name FROM profiles` | Every user in the database (`src/routes/index.tsx:82-85`) |

Supabase caps PostgREST responses at 1,000 rows by default, so `useAllAttendance` will **silently truncate** — the dashboard's attendance-rate sparkline (`src/routes/index.tsx:106-119`) will simply start computing wrong percentages, with no error. This is the highest-probability *silent data corruption* in the system. Either aggregate server-side (a view or RPC returning per-session present/total counts) or add explicit `.range()` pagination.

### 11.4 Cascade-delete hazards

Every one of the 16 foreign keys is `ON DELETE NO ACTION`. Consequences:

| Entity | Deletable? | Behaviour |
|---|---|---|
| `parishes` | **No** | Blocked by any child row. No delete path in the app |
| `profiles` | Partly | `removeTeamMember` deletes the row (`manage-team-member.ts:55-58`) — this **fails with an FK violation** if the user ever recorded a stage transition (`stage_transitions.recorded_by` is `NOT NULL`) or is a session's `catechist_id`. The error surfaces as a raw Postgres message |
| `stages` | Guarded | `useSaveStages` pre-checks participants and transitions and throws a friendly error (`use-stages.ts:74-115`) — good, though it's a TOCTOU check with no lock |
| `sponsors` | Guarded | `useDeleteSponsor` nulls out `participants.sponsor_id` first (`use-sponsors.ts:118-121`) — but doesn't null `sessions`/`sponsors.cohort_id` relationships, and isn't transactional |
| `participants` | Hand-cascaded | `useDeleteParticipant` deletes attendance → transitions → sacraments → participant (`use-participants.ts:248-262`). Non-transactional |
| `sessions` | **No delete path exists** | Any attendance row blocks it. There is no `useDeleteSession` |
| `cohorts` | **Unguarded** | `useDeleteCohort` (`use-cohorts.ts:89-98`) deletes directly. Blocked by an FK violation if any session or sponsor references it — surfaced as a raw error, not a friendly message |

**Recommendation:** make the intent explicit in the schema rather than in hooks.
- `attendance`, `stage_transitions`, `sacraments_received` → `ON DELETE CASCADE` from `participants` (they are owned sub-records).
- `attendance` → `ON DELETE CASCADE` from `sessions`.
- `participants.sponsor_id`, `sessions.cohort_id`, `sponsors.cohort_id`, `sessions.catechist_id`, all `created_by` → `ON DELETE SET NULL`.
- `stage_transitions.recorded_by` → keep `RESTRICT` (audit integrity), and switch to soft-deleting profiles.

Drizzle spelling:
```ts
participantId: uuid("participant_id")
    .notNull()
    .references(() => participants.id, { onDelete: "cascade" }),
```

### 11.5 Missing unique constraints

| Table | Suggested constraint | Prevents |
|---|---|---|
| `attendance` | `UNIQUE (session_id, participant_id)` | Duplicate check-ins from kiosk + staff + concurrent tablets. **`docs/SCHEMA.md:128` already claims this exists** |
| `stages` | `UNIQUE (parish_id, name)` | Duplicate slugs breaking `useRestoreDefaultStages`' name matching |
| `cohorts` | `UNIQUE (parish_id, name)` + partial unique on `is_active` | Duplicate program years; multiple active cohorts |
| `profiles` | `UNIQUE (email)` | Two profiles per person |
| `sessions` | `UNIQUE (parish_id, cohort_id, date)` | Double-booked sessions skewing attendance rates |
| `sacraments_received` | `UNIQUE (participant_id, sacrament_type) WHERE sacrament_type IN ('baptism','confirmation')` | Duplicate baptism records |
| `parishes` | `UNIQUE (name)` | Would also make `seed.ts` idempotent |

### 11.6 Timestamp & timezone handling

| Concern | Status |
|---|---|
| Audit timestamps | `timestamptz` throughout (`created_at`, `updated_at`) — **correct**; stored as UTC instants |
| Calendar dates | `date` for `sessions.date`, `participants.date_of_birth`, `sacraments_received.date_received`, `stage_transitions.date` — **correct**; these are wall-calendar facts with no instant |
| `updated_at` maintenance | **Broken by design.** No trigger. `participants` has `NOT NULL DEFAULT now()` but no `$onUpdateFn` (`schema.ts:181-183`); `sponsors` and `sessions` have `$onUpdateFn` (`schema.ts:117`, `268`) which only fires through Drizzle — and Drizzle is never used at runtime. All three rely on hooks setting the column manually (`use-participants.ts:211`, `use-sponsors.ts:93`, `use-sessions.ts:139`). The kiosk, `useUpdateSingleAttendance`, `useRecordTransition`, and `useRestoreDefaultStages` all write without touching it |
| Nullability inconsistency | `participants.updated_at` is `NOT NULL`; `sponsors.updated_at` and `sessions.updated_at` are nullable. The mappers paper over it — `new Date((row.updated_at ?? row.created_at))` at `use-participants.ts:568` vs. `row.updated_at ? new Date(...) : null` at `use-sponsors.ts:149` |
| "Today" comparisons | `todayDateString()` (`src/lib/utils.ts`) computes the client's local date and is compared against `date` columns as strings (`src/routes/index.tsx:103-105`). Meanwhile `resolve_unmarked_attendance()` compares against the **server's** `current_date` in UTC (`setup-functions.ts:24`). **The two can disagree by a day**, so a session can look "upcoming" in the UI while the database has already marked its attendance absent |
| Client-supplied timestamps | `updates.updated_at = new Date().toISOString()` (`use-participants.ts:211`) trusts the browser clock. Should be `now()` server-side |

**The fix is one trigger:**

```sql
create or replace function set_updated_at()
returns trigger language plpgsql as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

create trigger participants_set_updated_at before update on participants
    for each row execute function set_updated_at();
create trigger sponsors_set_updated_at before update on sponsors
    for each row execute function set_updated_at();
create trigger sessions_set_updated_at before update on sessions
    for each row execute function set_updated_at();
```

Then delete the manual `updates.updated_at = …` lines from the three hooks.

### 11.7 Soft delete vs. hard delete

**Everything is a hard delete.** There is no `deleted_at`, no `is_archived`, no history table.

| Deleted by | Destroys |
|---|---|
| `useDeleteParticipant` (`use-participants.ts:243`) | The person **and their entire attendance history, stage-transition audit trail, and sacramental records** |
| `useDeleteSponsor` (`use-sponsors.ts:113`) | Sponsor record |
| `useDeleteSacrament` (`use-participants.ts:446`) | A sacramental record |
| `useDeleteCohort` (`use-cohorts.ts:89`) | A program year |
| `useSaveStages` (`use-stages.ts:161-167`) | Stages |
| `useUpdateAttendance` (`use-sessions.ts:173-177`) | **Every attendance row for a session, on every save** |
| `removeTeamMember` (`manage-team-member.ts:55`) | Profile + auth user |
| `seed-data.ts:57-63` | **All domain data in the database, unscoped** |

`sacraments_received` in particular is a *sacramental register* — in canon law these are permanent records, and parishes are expected to retain them indefinitely. A stray click in the UI destroys one irrecoverably, with no confirmation trail and no audit of who deleted it.

`participants.status` already carries `withdrawn` and `inactive`, so the domain has the vocabulary for soft deletion; the delete button just doesn't use it.

**Recommendation:** add `deleted_at timestamptz` to `participants`, `sponsors`, `sessions`, and `sacraments_received`; change all delete hooks to set it; filter it out in reads (`.is("deleted_at", null)`); and reserve hard deletion for a director-only, service-role purge path. Combine with Supabase PITR for a real recovery story.

---

## 12. Setup runbook

Provisioning a working database from scratch. Commands are run from the repository root; the package manager is **pnpm**.

### Step 1 — Create the Supabase project

1. Create a new project at <https://supabase.com/dashboard>. Choose a region close to the parish.
2. Save the database password shown at creation — it is not recoverable.
3. **Enable Point-in-Time Recovery** (Database → Backups). Non-negotiable given §11.7 and the total absence of soft deletes.

### Step 2 — Collect credentials

From Project Settings:

| Variable | Where | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | API → Project URL | Public |
| `VITE_SUPABASE_ANON_KEY` | API → Project API keys → `anon` `public` | **Ships in the client bundle.** Only as safe as your RLS (§6) |
| `SUPABASE_SERVICE_ROLE_KEY` | API → Project API keys → `service_role` | **Bypasses RLS. Server-only. Never prefix with `VITE_`** |
| `DATABASE_URL` | Database → Connection string → URI | Use the **session pooler** (port 5432) for migrations; drizzle-kit needs prepared statements |
| `VITE_GOOGLE_PLACES_API_KEY` | Google Cloud console | Address autocomplete only |

### Step 3 — Write `.env.local`

```bash
cat > .env.local <<'EOF'
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres
VITE_GOOGLE_PLACES_API_KEY=<places-key>
SITE_URL=http://localhost:3000
EOF
```

`.env.local` is git-ignored via the `*.local` pattern (`.gitignore:5`) — **verified**. `.env` is also ignored (`.gitignore:20`). Do not add `.env.example` entries containing real keys.

`SITE_URL` is read by the invite flow for the redirect target (`src/lib/server/invite-team-member.ts:24`); it defaults to `http://localhost:3000` and **must be set in production** or invite links will point at localhost.

### Step 4 — Install dependencies

```bash
pnpm install
```

### Step 5 — Reconcile the migration drift (do this first, once)

Per §8.2, `schema.ts` is six columns ahead of the migration files. Generate the catch-up migration **before** provisioning any new environment:

```bash
pnpm db:generate --name reconcile_created_by_updated_at
# Review drizzle/0003_*.sql — expect 6 ADD COLUMN + 4 FK statements, nothing else.
# Edit it to use ADD COLUMN IF NOT EXISTS so it is a no-op on already-pushed DBs.
git add drizzle/ && git commit -m "chore(db): reconcile schema drift from db:push"
```

### Step 6 — Apply migrations

```bash
pnpm db:migrate
```

Verify all ten tables plus the reconciled columns:

```sql
select table_name, count(*) as columns
from information_schema.columns
where table_schema = 'public'
group by table_name
order by table_name;
-- expect: attendance, cohorts, parishes, participants, profiles,
--         sacraments_received, sessions, sponsors, stage_transitions, stages
```

### Step 7 — Install database functions

```bash
pnpm tsx src/db/setup-functions.ts
```

Creates `resolve_unmarked_attendance()`. **Before production**, apply the hardened version from §7 (parish-scoped, `SET search_path`, `EXECUTE` revoked from `PUBLIC`).

### Step 8 — Apply RLS

**Nothing to do — RLS is applied by Step 6 (`pnpm db:migrate`).**

> This step previously read `pnpm tsx src/db/setup-rls.ts`. **Do not run that.**
> It is retired and now exits with an error. It installed
> `FOR ALL USING (true) WITH CHECK (true)` with no `TO` clause on all ten
> tables, granting full CRUD to `anon` — and because permissive policies are
> OR-ed, running it against a migrated database would silently re-open every
> table alongside the correct policies. RLS now ships in
> `drizzle/0006_inquiries_rls.sql`, `0007`, and `0011_rls_all_tables.sql`.
> See §6.

### Step 9 — Seed

```bash
pnpm db:seed                              # parish + 9 stages  (NOT idempotent — run once)
pnpm tsx src/db/seed-profiles.ts          # 3 demo profiles     (idempotent)
```

Then, **for a demo/development database only**:

```bash
# ⚠ seed-data.ts DELETES ALL participants, sponsors, sessions, attendance,
#    sacraments, and transitions across EVERY parish (seed-data.ts:57-63).
#    Never run against a database containing real data.
pnpm tsx src/db/seed-data.ts
pnpm tsx src/db/seed-requirements.ts
```

**Known blocker (§9.1):** `seed-data.ts` hardcodes `PARISH_ID = "58baf6e3-…"` (line 23) while `seed.ts` generates a random parish id. On a fresh database `seed-data.ts` **fails with a foreign-key violation**. Work around it by pinning the id when seeding:

```sql
-- run before seed-data.ts, or patch seed.ts to insert this id explicitly
update parishes
set id = '58baf6e3-5381-4cf4-a5f8-de4cd122dda9'
where name = 'St. Michael''s Catholic Church';
```

The same UUID is hardcoded in `src/lib/auth.tsx:12`, so the mock login only works against a parish with that id.

### Step 10 — Add the missing package scripts

Nothing documents steps 7-9's invocations. Add:

```json
"db:setup-functions": "tsx src/db/setup-functions.ts",
"db:seed-profiles":   "tsx src/db/seed-profiles.ts",
"db:seed-data":       "tsx src/db/seed-data.ts",
"db:seed-requirements": "tsx src/db/seed-requirements.ts"
```

### Step 11 — Run

```bash
pnpm dev     # http://localhost:3000
```

Log in with any account from `src/lib/auth.tsx:14-42` (password `password`). Optionally inspect data with `pnpm db:studio` — **local only**.

### Production delta

Before this touches real people's data, all of the following are prerequisites, not improvements:

1. Replace `src/lib/auth.tsx` with Supabase Auth so `auth.uid()` is populated.
2. Replace the dev RLS policies with the §5 design.
3. Add authorisation checks to the three server functions (`src/lib/server/*.ts`).
4. Harden `resolve_unmarked_attendance()` (§7) and move it to `pg_cron`.
5. Add the P0 indexes and the `attendance` unique constraint (§11.1, §11.5).
6. Verify `SUPABASE_SERVICE_ROLE_KEY` is set only in the server environment, never with a `VITE_` prefix.
7. Set `SITE_URL` to the deployed origin.
8. Enable PITR and confirm a restore actually works.

---

## 13. What a fresh reviewer should know in one minute

- 10 tables, `parishes` → everything, `participants` at the centre. All real, all migrated.
- Not one index beyond primary keys. Not one check constraint. Not one enum type. Not one unique constraint. Not one trigger. One function.
- Every "enum" is `text` policed only by TypeScript.
- RLS is on, and every policy says `true`.
- App auth is `localStorage` with hardcoded passwords; `auth.uid()` is always `NULL`.
- `schema.ts` is six columns ahead of the migration files because someone ran `db:push`.
- Nothing is soft-deleted, including sacramental registers.
- `mock-data.ts` is dead code; every hook is live.

---

## 14. Risks

Severity: **S1** = exploitable now with real consequences · **S2** = correctness or data-loss risk in normal operation · **S3** = scaling / maintainability.

| # | Sev | Issue | Evidence | Recommendation |
|---|---|---|---|---|
| 1 | **S1** | ~~**RLS is theatre. The anon key grants full CRUD on all PII to anyone.**~~ **CLOSED 2026-08-08 by SEC-3 + SEC-4.** The original entry understated it: RLS was not enabled at all, and `anon` held `TRUNCATE` on every table — one statement from destroying 161 participant records. `drizzle/0011_rls_all_tables.sql` enabled RLS on all ten, wrote 30 policies all scoped `TO authenticated`, and revoked every `anon` grant. Verified with a real JWT: `anon` gets `42501` on every table. **The anon key should still be rotated (SEC-1)** — it was public while the database was open | `drizzle/0011_rls_all_tables.sql`; §6.4 | — |
| 2 | **S1** | **PII of real people, possibly minors, sits behind that non-policy.** `participants` holds full name, home address, phone, email, `date_of_birth`, `denomination_of_origin` (GDPR Art. 9 special-category), `marriage_status` including `divorced`/`annulled`/`convalidation_needed`, and unbounded free-text `notes`. `sacraments_received` holds sacramental register data. **Confirmation candidates are commonly 13-17 years old**, and nothing in the schema or UI restricts `date_of_birth` to adults or flags minors for parental-consent handling | `src/db/schema.ts:136-184`, `215-232`; `types.ts:113-134` | Fix #1 first. Then: classify minors explicitly (a computed `is_minor` or an explicit guardian-consent flag); restrict `marriage_status`, `notes` and `date_of_birth` to `director`/`coordinator` via column-level grants or a restricted view; define a retention policy; document a subject-access/erasure procedure. Consider `pgcrypto` for `notes` |
| 3 | **S1** | **Authentication is a client-side fiction.** `src/lib/auth.tsx` compares against a hardcoded array of three users with the password `"password"` and stores the session as plain JSON in `localStorage`. The route guard is a `useEffect` + `navigate()`. `parishId` and `role` are read from that localStorage blob and sent to the server as insert values | `src/lib/auth.tsx:14-42`, `125-137`; `src/routes/__root.tsx:122-132`; `use-participants.ts:153` | Replace with `supabase.auth.signInWithPassword`. A real auth flow already exists for invites (`src/routes/auth/callback.tsx:32-105`) — finish it. Never trust client-supplied `parish_id`, `role`, `created_by`, or `recorded_by` |
| 4 | **S1** | **Three unauthenticated server endpoints hold the service-role key.** `inviteTeamMember`, `updateTeamMember`, `removeTeamMember` validate input shape with Zod but perform **no caller authorisation** — each carries a `// TODO: When real auth is added, validate the caller's session`. Anyone who can POST can invite themselves into any parish, promote any account to `director`, or delete any user. `updateTeamMember` even permits assigning `director`, which `inviteTeamMember` deliberately forbids | `src/lib/server/invite-team-member.ts:18-25`; `src/lib/server/manage-team-member.ts:11`, `19-24`, `52-58` | Add a session check at the top of each handler: read the caller's JWT, load their profile, assert `role ∈ {director, coordinator}` **and** `profile.parish_id === input.parishId`. Remove `director` from `updateMemberInput`'s enum |
| 5 | **S1** | **Service-role key exposure surface.** `src/lib/supabase-admin.ts` reads `process.env.VITE_SUPABASE_URL` — a `VITE_`-prefixed variable, i.e. one Vite inlines into the client bundle. The URL itself is harmless, but the pattern is one keystroke from `VITE_SUPABASE_SERVICE_ROLE_KEY`, which would ship the RLS-bypassing key to every browser. The only guard is the `@tanstack/react-start/server-only` import | `src/lib/supabase-admin.ts:1-8`; `.env.local` defines both `VITE_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` | Rename to a non-`VITE_` server variable (`SUPABASE_URL`). Add a CI grep asserting no `VITE_*` name contains `SERVICE_ROLE` or `SECRET`, and a build-output scan for the key prefix |
| 6 | **S1** | **`resolve_unmarked_attendance()` is `SECURITY DEFINER`, `EXECUTE`-able by `anon`, has no `SET search_path`, and mutates every parish's data.** It is invoked on every authenticated page load | `src/db/setup-functions.ts:14-26`; `src/lib/resolve-attendance.ts:9`; `src/routes/__root.tsx:129-134` | Apply the hardened definition in §7: take a `parish_id` argument, `SET search_path = public`, `REVOKE EXECUTE FROM PUBLIC`, `GRANT TO authenticated`. Move the trigger to `pg_cron` |
| 7 | **S1** | **Multi-tenancy is not enforced at either layer.** Roughly three-quarters of read hooks issue unscoped `SELECT *` with no `parish_id` filter, and RLS permits everything. The app is single-tenant only because one parish row exists — **the moment a second parish is created, every list view shows both parishes' participants, addresses, and notes** | §4 table; `use-participants.ts:17-24`; `use-sessions.ts:19-26`; `use-sponsors.ts:9-16`; `use-cohorts.ts:19-23`; `src/routes/index.tsx:82-85` | Fix at the RLS layer (§5) so it holds regardless of hook code, and add `.eq("parish_id", …)` as defence in depth |
| 8 | **S2** | **Schema drift: six columns exist in `schema.ts` but in no migration.** `participants.created_by`, `sponsors.created_by`, `sponsors.updated_at`, `sacraments_received.created_by`, `sessions.created_by`, `sessions.updated_at`. The live DB has them (the app queries them); the migration files do not. Evidence of `db:push` in a shared environment. **Any environment provisioned via `db:migrate` will be broken on first load** | `schema.ts:111,115,177,228,262,266` vs. `drizzle/meta/0002_snapshot.json`; consumed at `use-participants.ts:38`, `use-sponsors.ts:31`, `use-sessions.ts:13` | Run the §8.2 remediation now. Ban `db:push` outside throwaway local databases. Add a CI check that `db:generate` yields an empty diff |
| 9 | **S2** | **`attendance` has no unique constraint, and the write path is delete-then-insert.** Two catechists on two tablets, or a kiosk check-in racing a staff save, produce duplicated or lost rows. `docs/SCHEMA.md:128` documents the constraint as existing — it does not | `schema.ts:293-306`; `use-sessions.ts:173-190`; `src/routes/kiosk/$sessionId.tsx:264`; `drizzle/meta/0002_snapshot.json` `uniqueConstraints: {}` | Add `UNIQUE (session_id, participant_id)`; replace delete+insert with `.upsert(..., { onConflict: "session_id,participant_id" })` |
| 10 | **S2** | **`seed-data.ts` deletes all domain data across all parishes, unscoped.** Six `db.delete(table)` calls with no `WHERE`. `DATABASE_URL` points at a real Supabase project. One mistaken `pnpm tsx src/db/seed-data.ts` destroys everything | `src/db/seed-data.ts:57-63` | Scope every delete by `parish_id`; add a `NODE_ENV === "production"` abort guard and an interactive confirmation; enable PITR |
| 11 | **S2** | **Everything is a hard delete — including sacramental registers and the audit log.** `useDeleteParticipant` destroys the person plus their entire attendance, transition, and sacramental history. `useRestoreDefaultStages` silently rewrites historical `stage_transitions.to_stage_id`. No `deleted_at` anywhere | `use-participants.ts:243-270`; `use-stages.ts:241-252`; `use-participants.ts:446` | Add `deleted_at` to `participants`, `sponsors`, `sessions`, `sacraments_received`; convert delete hooks to soft delete; deny `UPDATE`/`DELETE` on `stage_transitions` via RLS; enable PITR |
| 12 | **S2** | **Zero non-PK indexes.** Every filter, join, and sort column in the app is unindexed — `attendance.session_id`, `attendance.participant_id`, `participants.parish_id/cohort_year/status/current_stage_id/sponsor_id`, `stage_transitions.participant_id`, and more. This compounds badly with RLS subquery predicates | `drizzle/meta/0002_snapshot.json` `"indexes": {}` on all 10 tables; §11.1 | Add the P0/P1 indexes from §11.1 in the same migration that adds RLS |
| 13 | **S2** | **No query paginates, and Supabase silently caps responses at 1,000 rows.** `useAllAttendance` fetches every attendance row on every dashboard mount; once past 1,000 the dashboard's attendance-rate sparkline computes wrong numbers **with no error** | `use-sessions.ts:73-95`; `src/routes/index.tsx:74`, `106-119` | Replace with a server-side aggregate (view or RPC returning per-session present/total). Add `.range()` pagination to roster and session lists |
| 14 | **S2** | **Multi-statement writes are non-atomic.** Stage transitions (insert + update), participant deletion (4 deletes), attendance save (delete + insert), cohort activation (2 updates), stage save (30+ round-trips). Any mid-sequence failure leaves inconsistent state — e.g. an audit entry contradicting the participant's actual stage | `use-participants.ts:323-341`, `248-262`; `use-sessions.ts:173-190`; `use-cohorts.ts:39-55`; `use-stages.ts:124-167` | Move each into a `plpgsql` function called via `supabase.rpc()` so Postgres provides the transaction (§11.2) |
| 15 | **S2** | **No domain-value enforcement.** No `pgEnum`, no `CHECK` constraints. `participants.status`, `type`, `marriage_status`, `attendance.status`, `profiles.role`, `stages.track` are plain `text`, policed only by TypeScript — which supabase-js does not enforce at runtime. Combined with risk #1, anyone can write `role = 'superuser'` or `status = ''` | `schema.ts:48,147,153,164,220,301`; snapshot `"checkConstraints": {}` | Add the `CHECK` constraints listed in §3 |
| 16 | **S2** | **`updated_at` is unreliable.** No trigger; `$onUpdateFn` only fires through Drizzle, which is never used at runtime. Three of the app's write paths (kiosk, `useUpdateSingleAttendance`, `useRecordTransition`) update rows without touching it. Values that are set come from the browser clock | `schema.ts:117,183,268`; `use-participants.ts:211`; `use-sponsors.ts:93`; `use-sessions.ts:139` | Add the `set_updated_at()` trigger from §11.6 and remove the manual assignments |
| 17 | **S2** | **`profiles.id` has no FK to `auth.users(id)`.** Auth users and profiles can diverge in both directions; deleting a user in the Supabase dashboard orphans the profile row | `schema.ts:45`; `0000_glamorous_naoko.sql:46-53`; `seed-profiles.ts:23-45` creates 3 profiles with no auth users | Hand-write a migration: `ALTER TABLE profiles ADD CONSTRAINT profiles_id_fk FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE;` (Drizzle can't express this — it must be a manual `.sql`) |
| 18 | **S2** | **`useCreateSponsor` writes to a query key nothing reads.** `setQueryData(["sponsors"], …)` while `useSponsors` reads `["sponsors", { cohortId }]`. `setQueryData` needs an exact key match, so **new sponsors don't appear in the list** | `use-sponsors.ts:69` vs. `use-sponsors.ts:7` | Replace with `invalidateQueries({ queryKey: ["sponsors"] })` |
| 19 | **S2** | **Kiosk PIN is stored and compared in plaintext and still defaults to `1234`.** No longer world-writable: SEC-4 restricts `parishes` UPDATE to director/coordinator of that parish and removes `anon` entirely, so the remaining risk is plaintext storage and the default value, not anonymous rewriting | `schema.ts:24`; §6.3 | Store a hash; compare in a `SECURITY DEFINER` RPC; force a change from the default on first setup |
| 20 | **S3** | **`participants.cohort_year` is free text, not an FK to `cohorts`.** Cohorts are joined by string equality across the app. A typo ("2025-26" vs "2025-2026") silently partitions a roster | `schema.ts:158`; `use-participants.ts:22`, `284`; `use-walk-in.ts:49` | Add `cohort_id uuid REFERENCES cohorts(id)`, backfill by name match, then drop `cohort_year` |
| 21 | **S3** | **No default `staleTime`; `QueryClient` is constructed bare.** Every query refetches on every mount and window focus — eight simultaneous refetches on the dashboard, including the unbounded attendance query | `src/integrations/tanstack-query/root-provider.tsx:15` | Set the global defaults in §10.4 |
| 22 | **S3** | **`cohorts.is_active` uniqueness is enforced only by two-statement application code.** Concurrent activation or a mid-sequence failure leaves zero or several active cohorts, and every cohort-scoped view then misbehaves | `use-cohorts.ts:39-45`, `69-81` | `CREATE UNIQUE INDEX cohorts_one_active_per_parish ON cohorts (parish_id) WHERE is_active;` |
| 23 | **S3** | **`seed.ts` is not idempotent and its hardcoded-UUID assumptions break the documented seed order.** A second run creates a duplicate parish and nine duplicate stages; `seed-data.ts` hardcodes a `PARISH_ID` that `seed.ts` never produces, so a fresh-database seed fails on an FK violation | `seed.ts:14-32`; `seed-data.ts:23-24`, `78` | Pin the parish UUID in `seed.ts` with `onConflictDoNothing`; have `seed-data.ts` look the parish up by name |
| 24 | **S3** | **Cascade behaviour lives in hooks, not in the schema.** All 16 FKs are `ON DELETE NO ACTION`, so deletion semantics are re-implemented (inconsistently) per hook — and `sessions` and `cohorts` have no cascade handling at all, surfacing raw Postgres FK errors to users | `0000_glamorous_naoko.sql:110-123`; `use-participants.ts:248-262`; `use-cohorts.ts:89-98` | Declare `ON DELETE CASCADE` / `SET NULL` per §11.4 and delete the manual cascade code |
| 25 | **S3** | **`mock-data.ts` is 366 lines of dead code** imported by nothing, which is the direct cause of the README's false "all data is mock" claim persisting | `src/lib/mock-data.ts`; `grep -rn "mock-data" src/` → no matches | Delete the file and correct the README |
| 26 | **S3** | **Duplicated hand-written row mappers with `as` casts.** `mapStageRow` appears verbatim in two files; participant mapping in two more. A column rename in `schema.ts` compiles cleanly and fails at runtime | `use-participants.ts:517-539`, `541-570`; `use-stages.ts:282-293`; `use-sessions.ts:272-296` | Extract to `src/lib/mappers.ts`; better, generate Supabase types (`supabase gen types typescript`) and drop the casts |
| 27 | **S3** | **Real personal email addresses are committed in seed and auth fixtures** — two appear to be actual parish staff addresses, alongside the password `"password"` | `seed-profiles.ts:27`, `34`; `src/lib/auth.tsx:18`, `27` | Replace with `@example.org` addresses |

### Top 5, in order

1. **#1 / #2 — RLS grants the public full CRUD over real people's addresses, birthdates, marriage status, and sacramental records.** Everything else is secondary.
2. **#3 — authentication is a localStorage shim**, which is both an S1 in its own right and the blocker preventing #1 from being fixed.
3. **#4 / #5 — three unauthenticated service-role endpoints** permit self-invitation and privilege escalation to `director`.
4. **#8 — six-column migration drift** means any newly provisioned environment is broken from the first page load.
5. **#9 / #10 / #11 — data-loss cluster**: no unique constraint on attendance with a racy delete-then-insert; a seed script that unscopedly wipes every table; and hard deletes of sacramental registers with no soft-delete and no PITR requirement.

---

## 15. Documentation drift

### `docs/SCHEMA.md`

| Location | Claim | Reality |
|---|---|---|
| `SCHEMA.md:128` | "**Unique constraint:** (sessionId, participantId)" on `attendance` | **Does not exist.** No migration creates it; snapshot shows `"uniqueConstraints": {}`. Actively dangerous — a reader would assume duplicates are impossible (§2.9, risk #9) |
| Whole document | Only 9 tables | **10.** `cohorts` (added in migration `0001`) is entirely absent (`schema.ts:323`) |
| `SCHEMA.md:29` | `role` is `director / catechist / readonly` | **Four roles.** `coordinator` is missing (`schema.ts:48-50`, `types.ts:80-85`) |
| `SCHEMA.md:63` | `type` is `catechumen / candidate` | **Three types.** `confirmation_candidate` is missing (`schema.ts:147-149`) |
| `SCHEMA.md:65` | `status` is `active / inactive / withdrawn / completed` | **Five values.** `pending` (kiosk walk-ins) is missing (`schema.ts:153-156`) |
| `SCHEMA.md:124` | Attendance `status` is `present / absent / excused` | **Four values.** `unmarked` is missing — the value the whole `resolve_unmarked_attendance()` function exists to sweep (`schema.ts:301`) |
| `SCHEMA.md:33-44` | `stages` table columns | Missing `track` (`schema.ts:78`, added in `0002`) |
| `SCHEMA.md:48-72` | `participants` columns | Missing `marriage_status`, `interview_completed`, `birth_certificate_provided` (`0001`), and `created_by` |
| `SCHEMA.md:74-87` | `sponsors` columns | Missing `cohort_id` (`0002`), `created_by`, `updated_at` |
| `SCHEMA.md:89-101` | `sacraments_received` columns | Missing `proof_provided` (`0001`) and `created_by` |
| `SCHEMA.md:103-114` | `sessions` columns | Missing `cohort_id` (`0002`), `created_by`, `updated_at` |
| `SCHEMA.md:7-19` | `parishes` columns | Missing `kiosk_pin` and `kiosk_timeout_ms` (`schema.ts:24-25`) |
| `SCHEMA.md:62,97,109,139` | `dateOfBirth`/`dateReceived`/`date` typed "TEXT — ISO date string" | They are PostgreSQL **`date`** columns (`schema.ts:146`, `223`, `254`, `355`). Only the *TypeScript* representation is a string |
| `SCHEMA.md:19` etc. | `createdAt` typed "TIMESTAMP" | **`timestamptz`** (`timestamp with time zone`) throughout — a meaningful distinction |
| `SCHEMA.md:46` | Default stages are the 5 OCIA ones | **9 stages across 2 tracks** — 5 OCIA + 4 confirmation (`default-stages.ts:1-64`) |
| `SCHEMA.md:145-166` | Relations diagram | Missing `cohorts` entirely, and all four `created_by → profiles` edges |
| Whole document | No mention of RLS, of `resolve_unmarked_attendance()`, of migrations, or of seeding | All exist |

### `README.md`

| Location | Claim | Reality |
|---|---|---|
| `README.md:60` | "Data — TanStack Query v5 (**currently mock data**)" | **False.** All 33 data hooks query live Supabase. Verified per hook in §10.2 |
| `README.md:63` | "Database — Drizzle ORM v0.45 + PostgreSQL (**schema defined, not connected**)" | **False.** Connected, migrated ×3, RLS applied, functions installed, seeded |
| `README.md:175` | "All data is Faker-generated mock data. Hooks have `// TODO` comments for real API integration." | **False on both counts.** `mock-data.ts` is imported by nothing; no hook contains such a TODO |
| `README.md:136` | Phase "1b. Database — **Pending** — Supabase setup, PowerSync config, migrations" | Supabase setup and migrations are **done**. PowerSync appears nowhere in the codebase or `package.json` |
| `README.md:142` | "9 tables defined in `src/db/schema.ts`" | **10** — `cohorts` missing from the list at lines 144-152 |
| `README.md:18-20` | Demo accounts `director@stmichaels.org`, `catechist@stmichaels.org` | **Wrong for two of three.** Actual: `<real-staff-email-redacted>` (director), `<real-personal-email-redacted>` (catechist), `viewer@stmichaels.org` (readonly) — `src/lib/auth.tsx:18,27,36` |
| `README.md:50` | "Role-based access: Director, Catechist, Read Only" | **Four roles** — `coordinator` omitted (`auth.tsx:63-87`) |
| `README.md:124` | Scripts list ends at `db:seed` | Omits `db:generate`, `db:migrate`, `db:push`, `db:pull`, `db:studio` (all in `package.json:20-25`), and all five `tsx`-invoked scripts, which have no npm entry at all |
| `README.md:146` | "stages — Customizable OCIA stages (**default 5**)" | **9** across two tracks (`default-stages.ts`) |
| `README.md:154-160` | "Default OCIA Stages: 1-5" | Omits the four confirmation-track stages |
| `README.md:76` | "`schema.ts` — Drizzle schema (**9 tables** + relations)" | 10 |
| `README.md:78-82` | Hook inventory lists 4 hook files | **12 exist** — missing `use-cohorts`, `use-parish`, `use-team`, `use-walk-in`, `use-liturgical-*`, `use-persisted-state`, `use-virtual-keyboard` |
| `README.md:86` | "`mock-data.ts` — Faker-generated development data" | Dead code (risk #25) |
| `README.md:174` | "Auth is mock-only (localStorage). Replace with Supabase Auth before production." | **The one database-adjacent statement that is still true** — and the most important one |
| `README.md:88-112` | Project structure | No mention of `src/lib/server/` (server functions), `src/routes/auth/callback.tsx` (the real invite flow), or `src/db/setup-*.ts` |

### Recommended documentation actions

1. **Delete `docs/SCHEMA.md`** and replace it with a pointer to this file. Keeping two hand-maintained schema documents guarantees they diverge again; this one at least cites line numbers so drift is detectable.
2. **Correct `README.md` lines 60, 63, 136, 142, 175** as a priority — the "mock data / not connected" framing is why a returning developer would not realise the database holds live parishioner PII. (RLS itself is fixed — see §6 — but the README still misdescribes the data layer.)
3. **Add a `⚠ SECURITY` banner to the README** stating that RLS is currently permissive and the database must not receive real participant data until risks #1-#4 are closed.
4. **Correct the demo-account table** (`README.md:16-20`) — two of three emails are wrong, and the real ones are personal addresses that should be replaced with `@example.org` (risk #27).
5. **Add the missing `package.json` scripts** (§12 step 10) so the setup runbook is executable rather than archaeological.
