# Public OCIA Sign-Up — Data Model

> **Status:** design. Nothing in `src/` is modified by this document. No migration has been run.
> **Owner:** data-architect.
> **Prerequisite reading:** [`docs/architecture/DATABASE.md`](../../architecture/DATABASE.md) — in particular §3 (no enums), §8.2 (`db:push` drift), §11.1 (no indexes), §11.5 (no unique constraints), §11.7 (no soft deletes).

---

## 0. What this feature is, in data terms

A prospective inquirer fills in a **public, unauthenticated form**. That submission does **not** create a `participants` row. It creates an `inquiries` row, which sits in a moderated queue. A director reviews it, derives the canonical `type` from plain-language baptism answers, and **promotes** it — at which point a `participants` row is created and the inquiry row is permanently linked to it and retained.

Three decisions are already made and are treated here as fixed:

1. **Moderated review queue** — no auto-admission.
2. **A new `inquiries` table**, separate from `participants`.
3. **The public form does not collect canonical type.** It asks *"Have you been baptized?"*, not *"Are you a catechumen?"*. The director derives `catechumen` / `candidate` / `confirmation_candidate` at review. This matches `docs/domain/OCIA-DOMAIN.md:39` — *"half the time the answer to 'are you baptized?' is 'I think so, at my grandmother's church, in Ohio, maybe'"* — and closes DOM-3, which flags `"catechumen"` (meaning **unbaptized**) being the silent default in the kiosk walk-in path (`src/hooks/use-walk-in.ts:22`) and CSV import.

This is also the first table in the database that will be **written to by `anon`**. Every existing table is written by an authenticated-in-name-only client. That changes the threat model, and drives §1.4 (abuse metadata), §5 (constraints), and §7 (retention).

### Design rules this table obeys, which the existing ten do not

| Rule | Backlog | How it is honoured here |
|---|---|---|
| Real `pgEnum`, never `text` + `$type<>()` | DB-6 | 6 new enum types (§2, §1.2) |
| Real indexes on every filter/sort/join column | DB-5 | 11 indexes (§5.2) |
| Real `UNIQUE` and `CHECK` constraints | DB-6 | 9 `CHECK`s, 3 unique indexes (§5.1, §5.3) |
| Explicit `ON DELETE` intent on every FK | DB-7 | §1.1 FK table |
| Soft delete for anything historical | DB-8 | `deleted_at`; inquiry rows are never destroyed by promotion (§3.4) |
| No string joins to cohorts | DB-1 | `cohort_id uuid` FK, and this migration fixes `participants` too (§4) |
| `db:generate` + `db:migrate`, **never** `db:push` | DB-2 | §6 |

---

## 1. The `inquiries` table

### 1.1 Columns

Ordering below is the physical column order proposed for the migration.

| # | Column | Type | Null | Default | Notes |
|---|---|---|---|---|---|
| **Identity & tenancy** |
| 1 | `id` | `uuid` | NO | `gen_random_uuid()` | **PK** |
| 2 | `parish_id` | `uuid` | NO | — | **FK → `parishes(id)` `ON DELETE RESTRICT`.** Tenant discriminator. Set **server-side** from the public route's parish resolution — never from the request body (SEC-7) |
| 3 | `cohort_id` | `uuid` | NO | — | **FK → `cohorts(id)` `ON DELETE RESTRICT`.** The cohort the sign-up targets. Resolved server-side to the parish's single enrollment-open cohort (§4.3); the form never sends it |
| **Person — the minimum the parish needs to call someone back** |
| 4 | `first_name` | `text` | NO | — | **PII.** `CHECK (length(btrim(first_name)) BETWEEN 1 AND 80)` |
| 5 | `last_name` | `text` | NO | — | **PII.** Same length check |
| 6 | `preferred_name` | `text` | YES | — | "Goes by". Length ≤ 80 |
| 7 | `email` | `text` | YES | — | **PII.** Nullable — some inquirers give only a phone. `CHECK` on shape + length ≤ 254 |
| 8 | `phone` | `text` | YES | — | **PII.** Length ≤ 40. Stored as entered; normalisation is a display concern |
| 9 | `preferred_contact` | `contact_method` | NO | `'email'` | enum `email｜phone｜text_message` |
| 10 | `postal_code` | `text` | YES | — | **Deliberately the only address field.** See §1.3 |
| 11 | `is_adult` | `boolean` | NO | — | Self-declared "Are you 18 or older?". **Not** a date of birth — see §1.3. Directly addresses PRIV-2 |
| 12 | `guardian_name` | `text` | YES | — | Required when `is_adult = false` |
| 13 | `guardian_email` | `text` | YES | — | |
| 14 | `guardian_phone` | `text` | YES | — | |
| **Plain-language baptism questions — the director derives `type` from these** |
| 15 | `baptism_status` | `tri_state` | NO | — | enum `yes｜no｜unsure`. *"Have you been baptized?"* |
| 16 | `baptism_tradition` | `text` | YES | — | *"If yes, in what church or tradition?"* Free text: `"Lutheran"`, `"my grandmother's church in Ohio"`. **GDPR Art. 9 special-category data** |
| 17 | `raised_catholic` | `tri_state` | YES | — | *"Were you raised Catholic?"* |
| 18 | `received_communion` | `tri_state` | YES | — | *"Have you made your First Communion?"* |
| 19 | `been_confirmed` | `tri_state` | YES | — | *"Have you been confirmed?"* |
| 20 | `has_baptism_record` | `tri_state` | YES | — | *"Do you have (or can you get) a baptismal certificate?"* Feeds the paperwork chase (`OCIA-DOMAIN.md:42`) |
| **Free text & context** |
| 21 | `interest_note` | `text` | YES | — | *"Tell us a little about what brings you here."* **Pastoral confidence.** `CHECK (length(interest_note) <= 4000)` — bounded, unlike every existing `notes` column |
| 22 | `how_heard` | `text` | YES | — | Length ≤ 200 |
| 23 | `locale` | `text` | NO | `'en'` | `CHECK (locale IN ('en','es'))`. Anticipates the concurrent English/Spanish cohorts CAP-3 wants |
| **Consent** |
| 24 | `consent_contact` | `boolean` | NO | — | `CHECK (consent_contact)` — the row cannot exist without it |
| 25 | `privacy_notice_version` | `text` | NO | — | e.g. `'2026-08-01'`. Which notice they actually agreed to. Length ≤ 32 |
| **Lifecycle** |
| 26 | `status` | `inquiry_status` | NO | `'new'` | §2 |
| 27 | `status_changed_at` | `timestamptz` | NO | `now()` | Maintained by trigger. Drives the retention clock (§7) |
| 28 | `duplicate_of_id` | `uuid` | YES | — | **Self-FK → `inquiries(id)` `ON DELETE SET NULL`.** Required when `status = 'duplicate'` |
| **Review — director-only, never rendered publicly** |
| 29 | `reviewed_by` | `uuid` | YES | — | **FK → `profiles(id)` `ON DELETE SET NULL`** |
| 30 | `reviewed_at` | `timestamptz` | YES | — | |
| 31 | `derived_type` | `participant_type` | YES | — | enum `catechumen｜candidate｜confirmation_candidate`. **Set by the director at review, never by the form.** Required to reach `admitted` |
| 32 | `derived_type_rationale` | `text` | YES | — | One line: *"says baptized Lutheran 1994, no cert yet → candidate"*. Length ≤ 500. Makes the derivation auditable |
| 33 | `review_notes` | `text` | YES | — | Length ≤ 4000 |
| 34 | `decline_reason` | `text` | YES | — | Required when `status = 'declined'`. Length ≤ 500 |
| **Promotion link (§3)** |
| 35 | `promoted_participant_id` | `uuid` | YES | — | **FK → `participants(id)` `ON DELETE SET NULL`.** Unique when non-null |
| 36 | `promoted_by` | `uuid` | YES | — | **FK → `profiles(id)` `ON DELETE SET NULL`** |
| 37 | `promoted_at` | `timestamptz` | YES | — | |
| **Submission metadata — abuse control (§1.4)** |
| 38 | `source` | `inquiry_source` | NO | `'public_web'` | enum `public_web｜staff_entry｜import` |
| 39 | `submission_token` | `uuid` | NO | — | Issued with the form render. **`UNIQUE`.** Idempotency key: refresh/double-POST replays collide instead of duplicating |
| 40 | `submitter_fingerprint` | `bytea` | YES | — | **Salted HMAC of (IP ‖ user-agent). Not the IP.** See §1.4 |
| 41 | `fingerprint_salt_date` | `date` | YES | — | Which daily salt produced column 40. Salts older than 30 days are destroyed, rendering the fingerprint permanently uncorrelatable |
| 42 | `time_to_submit_ms` | `integer` | YES | — | Render-to-submit delay. `CHECK (time_to_submit_ms >= 0)`. Sub-2000 ms is a strong bot signal |
| 43 | `honeypot_tripped` | `boolean` | NO | `false` | Hidden field was filled |
| 44 | `captcha_verified` | `boolean` | NO | `false` | Server-side Turnstile/hCaptcha verdict — **not** the client's claim |
| 45 | `spam_score` | `smallint` | NO | `0` | `CHECK (spam_score BETWEEN 0 AND 100)`. Computed at insert from 42/43/44 + rate signals |
| 46 | `possible_duplicate` | `boolean` | NO | `false` | Soft fuzzy-match flag (§5.3). Advisory only — never blocks a submission |
| **Audit & soft delete** |
| 47 | `deleted_at` | `timestamptz` | YES | — | **Soft delete (DB-8).** Every read filters `deleted_at IS NULL` |
| 48 | `created_at` | `timestamptz` | NO | `now()` | |
| 49 | `updated_at` | `timestamptz` | NO | `now()` | Maintained by the `set_updated_at()` **trigger** (DATABASE.md §11.6) — never by the client. This is the first table in the schema to get it right |

#### Foreign keys, with explicit intent (DB-7)

| Column | References | `ON DELETE` | Why |
|---|---|---|---|
| `parish_id` | `parishes(id)` | `RESTRICT` | A parish with inquiries is not deletable. Matches existing behaviour, but declared rather than accidental |
| `cohort_id` | `cohorts(id)` | `RESTRICT` | **Deliberate.** Deleting a cohort must not silently orphan the sign-ups that targeted it. `useDeleteCohort` (`src/hooks/use-cohorts.ts:89`) will now surface a friendly "this cohort has 14 inquiries" instead of a raw FK error — a UI change, not a schema compromise |
| `duplicate_of_id` | `inquiries(id)` | `SET NULL` | Pointer, not ownership |
| `reviewed_by`, `promoted_by` | `profiles(id)` | `SET NULL` | Staff turnover must not destroy the queue |
| `promoted_participant_id` | `participants(id)` | `SET NULL` | If a participant is ever hard-purged, the inquiry survives as the record of what was submitted |
| `(cohort_id, parish_id)` | `cohorts(id, parish_id)` | `RESTRICT` | **Composite FK.** Structurally forbids an inquiry in parish A targeting parish B's cohort — the class of bug DATABASE.md §2.6 calls out as unguarded today |

### 1.2 Drizzle schema

```ts
import { relations, sql } from "drizzle-orm"
import {
    boolean,
    bytea,
    check,
    date,
    foreignKey,
    index,
    integer,
    pgEnum,
    pgTable,
    smallint,
    text,
    timestamp,
    uniqueIndex,
    uuid,
} from "drizzle-orm/pg-core"

// ---------------------------------------------------------------------------
// Enums — real pgEnums, not text + $type<>() (BACKLOG DB-6)
// ---------------------------------------------------------------------------

export const inquiryStatus = pgEnum("inquiry_status", [
    "new",
    "contacted",
    "admitted",
    "declined",
    "withdrawn",
    "duplicate",
    "spam",
])

export const inquirySource = pgEnum("inquiry_source", [
    "public_web",
    "staff_entry",
    "import",
])

export const triState = pgEnum("tri_state", ["yes", "no", "unsure"])

export const contactMethod = pgEnum("contact_method", [
    "email",
    "phone",
    "text_message",
])

// Created here, used here on inquiries.derived_type. Converting the existing
// participants.type (text, src/db/schema.ts:147-149) to this type is a separate
// DB-6 item and is explicitly OUT OF SCOPE for this migration.
export const participantType = pgEnum("participant_type", [
    "catechumen",
    "candidate",
    "confirmation_candidate",
])

export const cohortEnrollmentState = pgEnum("cohort_enrollment_state", [
    "draft",
    "open",
    "closed",
])

// ---------------------------------------------------------------------------
// Inquiries
// ---------------------------------------------------------------------------

export const inquiries = pgTable(
    "inquiries",
    {
        id: uuid().primaryKey().defaultRandom(),
        parishId: uuid("parish_id")
            .notNull()
            .references(() => parishes.id, { onDelete: "restrict" }),
        cohortId: uuid("cohort_id")
            .notNull()
            .references(() => cohorts.id, { onDelete: "restrict" }),

        firstName: text("first_name").notNull(),
        lastName: text("last_name").notNull(),
        preferredName: text("preferred_name"),
        email: text(),
        phone: text(),
        preferredContact: contactMethod("preferred_contact")
            .notNull()
            .default("email"),
        postalCode: text("postal_code"),
        isAdult: boolean("is_adult").notNull(),
        guardianName: text("guardian_name"),
        guardianEmail: text("guardian_email"),
        guardianPhone: text("guardian_phone"),

        baptismStatus: triState("baptism_status").notNull(),
        baptismTradition: text("baptism_tradition"),
        raisedCatholic: triState("raised_catholic"),
        receivedCommunion: triState("received_communion"),
        beenConfirmed: triState("been_confirmed"),
        hasBaptismRecord: triState("has_baptism_record"),

        interestNote: text("interest_note"),
        howHeard: text("how_heard"),
        locale: text().notNull().default("en"),

        consentContact: boolean("consent_contact").notNull(),
        privacyNoticeVersion: text("privacy_notice_version").notNull(),

        status: inquiryStatus().notNull().default("new"),
        statusChangedAt: timestamp("status_changed_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
        duplicateOfId: uuid("duplicate_of_id"),

        reviewedBy: uuid("reviewed_by").references(() => profiles.id, {
            onDelete: "set null",
        }),
        reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
        derivedType: participantType("derived_type"),
        derivedTypeRationale: text("derived_type_rationale"),
        reviewNotes: text("review_notes"),
        declineReason: text("decline_reason"),

        promotedParticipantId: uuid("promoted_participant_id").references(
            () => participants.id,
            { onDelete: "set null" },
        ),
        promotedBy: uuid("promoted_by").references(() => profiles.id, {
            onDelete: "set null",
        }),
        promotedAt: timestamp("promoted_at", { withTimezone: true }),

        source: inquirySource().notNull().default("public_web"),
        submissionToken: uuid("submission_token").notNull(),
        submitterFingerprint: bytea("submitter_fingerprint"),
        fingerprintSaltDate: date("fingerprint_salt_date"),
        timeToSubmitMs: integer("time_to_submit_ms"),
        honeypotTripped: boolean("honeypot_tripped").notNull().default(false),
        captchaVerified: boolean("captcha_verified").notNull().default(false),
        spamScore: smallint("spam_score").notNull().default(0),
        possibleDuplicate: boolean("possible_duplicate")
            .notNull()
            .default(false),

        deletedAt: timestamp("deleted_at", { withTimezone: true }),
        createdAt: timestamp("created_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
        updatedAt: timestamp("updated_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
    },
    (t) => [
        // Cross-tenant guard: an inquiry cannot target another parish's cohort.
        foreignKey({
            columns: [t.cohortId, t.parishId],
            foreignColumns: [cohorts.id, cohorts.parishId],
            name: "inquiries_cohort_parish_fk",
        }).onDelete("restrict"),
        foreignKey({
            columns: [t.duplicateOfId],
            foreignColumns: [t.id],
            name: "inquiries_duplicate_of_fk",
        }).onDelete("set null"),

        // --- unique ---
        uniqueIndex("inquiries_submission_token_uniq").on(t.submissionToken),
        uniqueIndex("inquiries_promoted_participant_uniq")
            .on(t.promotedParticipantId)
            .where(sql`promoted_participant_id is not null`),
        uniqueIndex("inquiries_open_identity_uniq")
            .on(
                t.cohortId,
                sql`lower(btrim(${t.email}))`,
                sql`lower(btrim(${t.firstName}))`,
                sql`lower(btrim(${t.lastName}))`,
            )
            .where(
                sql`status = 'new' and deleted_at is null and email is not null`,
            ),

        // --- read paths ---
        index("inquiries_queue_idx")
            .on(t.parishId, t.cohortId, t.status, t.createdAt.desc())
            .where(sql`deleted_at is null`),
        index("inquiries_cohort_idx").on(t.cohortId),
        index("inquiries_email_lookup_idx")
            .on(t.parishId, sql`lower(btrim(${t.email}))`)
            .where(sql`deleted_at is null and email is not null`),
        index("inquiries_name_lookup_idx").on(
            t.parishId,
            sql`lower(btrim(${t.lastName}))`,
            sql`lower(btrim(${t.firstName}))`,
        ),
        index("inquiries_promoted_participant_idx")
            .on(t.promotedParticipantId)
            .where(sql`promoted_participant_id is not null`),
        index("inquiries_reviewed_by_idx").on(t.reviewedBy),
        index("inquiries_duplicate_of_idx").on(t.duplicateOfId),

        // --- abuse / retention ---
        index("inquiries_fingerprint_idx")
            .on(t.submitterFingerprint, t.createdAt.desc())
            .where(sql`submitter_fingerprint is not null`),
        index("inquiries_retention_idx").on(t.status, t.statusChangedAt),

        // --- checks (BACKLOG DB-6) ---
        check(
            "inquiries_name_len_chk",
            sql`length(btrim(${t.firstName})) between 1 and 80
                and length(btrim(${t.lastName})) between 1 and 80`,
        ),
        check(
            "inquiries_contactable_chk",
            sql`${t.email} is not null or ${t.phone} is not null`,
        ),
        check(
            "inquiries_email_shape_chk",
            sql`${t.email} is null
                or (length(${t.email}) <= 254 and ${t.email} like '%_@_%.__%')`,
        ),
        check("inquiries_consent_chk", sql`${t.consentContact}`),
        check(
            "inquiries_minor_guardian_chk",
            sql`${t.isAdult}
                or (${t.guardianName} is not null
                    and (${t.guardianEmail} is not null
                         or ${t.guardianPhone} is not null))`,
        ),
        check(
            "inquiries_baptism_detail_chk",
            sql`${t.baptismStatus} <> 'yes' or ${t.baptismTradition} is not null`,
        ),
        check(
            "inquiries_locale_chk",
            sql`${t.locale} in ('en', 'es')`,
        ),
        check(
            "inquiries_spam_score_chk",
            sql`${t.spamScore} between 0 and 100`,
        ),
        check(
            "inquiries_free_text_len_chk",
            sql`coalesce(length(${t.interestNote}), 0) <= 4000
                and coalesce(length(${t.reviewNotes}), 0) <= 4000
                and coalesce(length(${t.declineReason}), 0) <= 500
                and coalesce(length(${t.derivedTypeRationale}), 0) <= 500
                and coalesce(length(${t.howHeard}), 0) <= 200`,
        ),
        check(
            "inquiries_no_self_duplicate_chk",
            sql`${t.duplicateOfId} is null or ${t.duplicateOfId} <> ${t.id}`,
        ),
    ],
)

export const inquiriesRelations = relations(inquiries, ({ one }) => ({
    parish: one(parishes, {
        fields: [inquiries.parishId],
        references: [parishes.id],
    }),
    cohort: one(cohorts, {
        fields: [inquiries.cohortId],
        references: [cohorts.id],
    }),
    reviewer: one(profiles, {
        fields: [inquiries.reviewedBy],
        references: [profiles.id],
        relationName: "reviewedBy",
    }),
    promoter: one(profiles, {
        fields: [inquiries.promotedBy],
        references: [profiles.id],
        relationName: "promotedBy",
    }),
    participant: one(participants, {
        fields: [inquiries.promotedParticipantId],
        references: [participants.id],
    }),
}))
```

> `bytea` is not exported by `drizzle-orm/pg-core` in v0.45. Declare it once as a
> `customType` in `src/db/types.ts`, or use `text` holding base64. `bytea` is the
> better storage choice and is what the hand-written SQL emits.

Status-transition legality, the `admitted` prerequisites, `status_changed_at`, and `updated_at` are **trigger-enforced** (§2.3, §6.5) — a `CHECK` cannot see `OLD`.

### 1.3 What the form deliberately does *not* collect

Data minimisation is not decoration here. DATABASE.md risk #1/#2 establishes that the anon key currently grants full CRUD on every row of PII, and this is the first table an unauthenticated stranger can write to. Anything collected before the parish has even spoken to the person is pure liability.

| Not collected | Why | Where it *is* collected |
|---|---|---|
| **Date of birth** | A precise DOB on a public form is a strong identifier and, for a 14-year-old confirmation candidate, an aggravating factor. `is_adult` answers the only question the intake conversation actually needs: *do we need a parent in this conversation?* | `participants.date_of_birth` (`src/db/schema.ts:146`), at promotion, from the intake conversation |
| **Street address, city, state** | The parish needs a mailing address for a *participant*, not an *inquirer*. `postal_code` alone answers "are they in our boundaries?" | `participants.address/city/state/zip` (`schema.ts:142-145`) |
| **Marriage status** | The most sensitive field in the schema (`schema.ts:164-172`). Asking a stranger on a web form whether they are divorced or need a convalidation is both a privacy problem and a pastoral one. It belongs in the intake conversation | `participants.marriage_status`, at or after promotion |
| **Canonical `type`** | The decision that was made. A self-selected `catechumen` is an assertion that someone was never baptized (DOM-3) | `inquiries.derived_type`, by the director |
| **Raw IP address** | §1.4 |

### 1.4 Submission metadata and the IP question

**Position: do not store a raw IP address. Store a salted, rotating HMAC fingerprint instead — and do the actual rate limiting at the edge, before the row is written.**

The argument, stated against the constraints rather than as a preference:

1. **An IP address is personal data.** GDPR Recital 30 and *Breyer* (C-582/14) settle this. The parish would be storing it next to `baptism_tradition` — religious affiliation, Art. 9 special-category — for a person who has not yet joined anything and may never. That is the highest-sensitivity join in the entire schema, created at the lowest point of relationship.
2. **This database's access-control posture cannot hold it.** Per DATABASE.md §6.3, all ten existing tables carry `FOR ALL USING (true) WITH CHECK (true)` granted to `PUBLIC`, and the anon key ships in the client bundle. `inquiries` will land with real RLS (§6.6) — but adding a raw IP column to *this* database, today, is adding a re-identifier to a system whose current honest description is "treat as public."
3. **A raw IP buys almost nothing over a hash.** The three things the column is actually for — burst detection, per-source rate limiting, retrospective spam clustering — all work on equality of an opaque token. None of them require the address itself. The only capability lost is handing an address to law enforcement, which is not a use case a parish OCIA sign-up form has.
4. **Rate limiting belongs upstream anyway.** By the time a row exists, the abusive request has already been served. Enforcement goes in the edge/WAF layer or a short-TTL in-memory counter; the database column is *forensic*, for the director asking "did these 40 sign-ups all come from one place?"

**The design:**

```
submitter_fingerprint = hmac_sha256(
    key   = INQUIRY_FINGERPRINT_PEPPER || current_date,   -- server-only env var
    data  = client_ip || '\x1f' || user_agent
) truncated to 16 bytes
```

- The pepper is a server-only secret; it is **never** a `VITE_*` variable (DATABASE.md risk #5).
- The salt rotates **daily**, so correlation across days is impossible by construction. `fingerprint_salt_date` records which day's salt applies.
- Daily salts are destroyed after 30 days. At that point the fingerprint is not pseudonymous data any more — it is noise. This is what makes the 30-day retention in §7 a genuine erasure rather than a promise.
- The full user-agent string is **not** stored either; it is fingerprinting material, so it goes into the HMAC and nowhere else.

**Signals that *are* stored in the clear**, because they describe the submission rather than the submitter: `time_to_submit_ms`, `honeypot_tripped`, `captcha_verified`, `spam_score`, `source`, `submission_token`. That set is sufficient to auto-triage bots into `status = 'spam'` at insert without a human ever reading the row.

---

## 2. Inquiry lifecycle

### 2.1 States

`inquiry_status` is a real `pgEnum` (§1.2). Not `text`. Not `$type<>()`.

| State | Meaning | Terminal? |
|---|---|---|
| `new` | Submitted, untouched. The queue badge counts these | No |
| `contacted` | A human has reached out. The intake conversation is happening or scheduled. **The longest-lived state** — `OCIA-DOMAIN.md:39-40` describes weeks of trickle and follow-up | No |
| `admitted` | Reviewed, `derived_type` set, promoted to a `participants` row | **Yes** |
| `declined` | The parish is not enrolling this person in this cohort. Requires `decline_reason` | No — reversible (correction) |
| `withdrawn` | The **inquirer** stepped back, or went stale with no response (§7 auto-withdrawal) | No — people come back |
| `duplicate` | Same person as another inquiry. Requires `duplicate_of_id` | No — reversible (false positive) |
| `spam` | Bot or abuse. Set automatically at insert or manually by the director | No — reversible (false positive) |

`declined` and `withdrawn` are distinct on purpose: one is the parish's decision and one is the person's, and `OCIA-DOMAIN.md:52` shows the parish already thinks in exactly this distinction ("operationally this is not a withdrawal, it's a carry-over"). Collapsing them loses the only information a director wants a year later.

### 2.2 Legal transitions

```mermaid
stateDiagram-v2
    direction LR
    [*] --> new : public form submit
    [*] --> spam : honeypot / captcha fail at insert
    [*] --> contacted : source = staff_entry

    new --> contacted : director reaches out
    new --> admitted : promote (fast path)
    new --> declined : not enrolling
    new --> withdrawn : inquirer steps back
    new --> duplicate : merge into existing
    new --> spam : flag as abuse

    contacted --> admitted : promote
    contacted --> declined : not enrolling
    contacted --> withdrawn : steps back / 180d stale
    contacted --> duplicate : merge into existing
    contacted --> spam : flag as abuse

    declined --> contacted : reopen (correct a mis-tap)
    withdrawn --> contacted : inquirer returns
    duplicate --> new : not a duplicate after all
    spam --> new : false positive

    admitted --> [*] : terminal

    note right of admitted
        Requires, all at once:
          derived_type IS NOT NULL
          promoted_participant_id IS NOT NULL
          reviewed_by IS NOT NULL
        Terminal by design. Undoing a promotion
        is an explicit unlink_inquiry() call,
        not a status edit.
    end note
```

**Why `admitted` is terminal.** Once a `participants` row exists, that row owns the lifecycle — `participants.status` already carries `active｜inactive｜withdrawn｜completed｜pending` (`src/db/schema.ts:153-156`). Letting an inquiry drift to `withdrawn` after promotion creates two competing answers to "did this person leave?", which is exactly the split-brain that `cohort_year`-vs-`cohorts` produced (DB-1). If a promotion was a mistake, the fix is a deliberate `unlink_inquiry(inquiry_id, reason)` that soft-deletes the participant, nulls the link, and returns the inquiry to `contacted` — with both events visible in the timestamps.

**Why the reverse edges exist at all.** `declined → contacted`, `spam → new`, and `duplicate → new` are correction paths. A director will mis-tap; a legitimate inquirer with a fast autofill will trip the time-to-submit heuristic. Without an undo, the recovery is a hand-written `UPDATE` against production — which is how audit trails get falsified (see `useRestoreDefaultStages` silently rewriting `stage_transitions.to_stage_id`, DATABASE.md §2.10).

### 2.3 Enforcement

Illegal transitions are rejected by a `BEFORE UPDATE` trigger, not by application code. The full function is in §6.5. It enforces:

| Invariant | Rule |
|---|---|
| Legal edge | `(OLD.status, NEW.status)` must appear in the transition table |
| `admitted` prerequisites | `derived_type`, `promoted_participant_id`, `reviewed_by` all non-null |
| `admitted` immutability | No transition out of `admitted` via `UPDATE ... SET status` |
| `declined` requires a reason | `decline_reason IS NOT NULL` |
| `duplicate` requires a target | `duplicate_of_id IS NOT NULL` |
| Promotion link is write-once | `promoted_participant_id` may go `NULL → value`, never `value → other value` |
| Clock hygiene | `status_changed_at := now()` on status change; `updated_at := now()` always. Never client-supplied (DATABASE.md §11.6) |

---

## 3. Promotion: inquiry → participant

### 3.1 What carries over automatically

| `inquiries` | → | `participants` | Note |
|---|---|---|---|
| `first_name`, `last_name` | → | `first_name`, `last_name` (`schema.ts:138-139`) | Verbatim |
| `email`, `phone` | → | `email`, `phone` (`schema.ts:140-141`) | Verbatim |
| `postal_code` | → | `zip` (`schema.ts:145`) | The rest of the address is collected later |
| `parish_id` | → | `parish_id` (`schema.ts:160`) | |
| `cohort_id` | → | `cohort_id` | **The new FK from §4.** This is the payoff: promotion is a uuid copy, not a string copy |
| `derived_type` | → | `type` (`schema.ts:147-149`) | Director-supplied at review, not form-supplied |
| `baptism_tradition` | → | `denomination_of_origin` (`schema.ts:157`) | Only when `baptism_status = 'yes'` and `raised_catholic <> 'yes'` |

### 3.2 What the director must supply at promotion

Nothing here can be derived from a web form, and none of it should be guessed:

| Field | Source | Why not automatic |
|---|---|---|
| `derived_type` | The baptism answers + the intake conversation | The whole point of the moderated queue. `unsure` baptism status is the *common* case (`OCIA-DOMAIN.md:39`) and resolves only by talking to the person |
| `current_stage_id` (`schema.ts:150`, `NOT NULL`) | Explicit pick from the correct track | The kiosk's `sortOrder === 1` guess is already a known bug — both tracks have a `sortOrder: 1` stage, so a confirmation candidate can land in "Inquiry Period" (`OCIA-DOMAIN.md:592`). Promotion must pick deliberately, scoped to `getTrackForType(derived_type)` |
| `status` (`schema.ts:153`) | `'active'`, or `'pending'` if paperwork is outstanding | |
| `sponsor_id` | Usually null at promotion | Sponsors are paired later (`OCIA-DOMAIN.md:42`) |
| `date_of_birth`, full address, `marriage_status` | Intake conversation | §1.3 |
| `created_by` | The promoting director's `profiles.id` | Server-derived, never client-supplied (SEC-7) |

### 3.3 What promotion does *not* do

It does **not** create a `sacraments_received` row from `baptism_status = 'yes'`. A prior baptism is a canonical record requiring date, location, and minister (`schema.ts:223-225`, all `NOT NULL`) — an inquirer saying "I think so, in Ohio" is not that. The inquiry preserves the claim; the sacrament record waits for the certificate. DOM-8 (baptism validity: LDS / Jehovah's Witness / Oneness Pentecostal baptisms are invalid) is precisely why the free text must not be silently promoted into a sacramental assertion.

### 3.4 The link, and why the inquiry row is kept

**The inquiry row is retained. Always.** Promotion is an `UPDATE`, never a move-and-delete.

Four reasons, in descending order of force:

1. **It is the consent record.** `consent_contact` and `privacy_notice_version` document what this person agreed to and when. Destroying it destroys the parish's only evidence of lawful basis.
2. **It is the derivation audit.** `derived_type` + `derived_type_rationale` + `reviewed_by` + `reviewed_at` answer "why is this person a candidate and not a catechumen?" — a question with canonical consequences (DOM-1: candidates offered rites they cannot receive). The `participants` row records the *conclusion*; only the inquiry records the *evidence*.
3. **DB-8.** Nothing sacramental or historical is hard-deleted in the target design, and an inquiry is the first page of a formation history.
4. **It is the abuse ground truth.** Deleting admitted rows biases every spam heuristic toward its own false positives.

**Link direction: on `inquiries`, not on `participants`.**

```
inquiries.promoted_participant_id  →  participants.id     ON DELETE SET NULL
UNIQUE (promoted_participant_id) WHERE promoted_participant_id IS NOT NULL
```

Rejected alternative: `participants.source_inquiry_id`. Reverse lookup ("where did this participant come from?") is the *rarer* query, and the partial unique index above serves it in a single index probe. The forward direction is the hot path — every review-queue row needs to know whether it has been promoted. Putting the column on `inquiries` also keeps `participants` — the most-queried table in the app — from gaining a nullable column that is meaningless for the 100% of existing rows and for every kiosk walk-in.

The pair is 1:1 by construction: `UNIQUE` on the participant side of the link, and the write-once trigger rule on the inquiry side.

### 3.5 Promotion must be one transaction

```sql
create or replace function promote_inquiry(
    p_inquiry_id      uuid,
    p_type            participant_type,
    p_current_stage_id uuid,
    p_status          text default 'active'
) returns uuid
language plpgsql
security invoker                -- respects RLS; the caller must be a director
set search_path = public
as $$
declare
    v_inq         inquiries%rowtype;
    v_participant uuid;
begin
    select * into v_inq
    from inquiries
    where id = p_inquiry_id and deleted_at is null
    for update;                 -- serialises concurrent promotions

    if not found then
        raise exception 'inquiry % not found', p_inquiry_id;
    end if;
    if v_inq.status not in ('new', 'contacted') then
        raise exception 'inquiry % is %, not promotable', p_inquiry_id, v_inq.status;
    end if;

    insert into participants (
        first_name, last_name, email, phone, zip,
        type, current_stage_id, status,
        denomination_of_origin,
        cohort_id, parish_id, created_by
    ) values (
        v_inq.first_name, v_inq.last_name, v_inq.email, v_inq.phone, v_inq.postal_code,
        p_type, p_current_stage_id, p_status,
        case when v_inq.baptism_status = 'yes' and coalesce(v_inq.raised_catholic, 'no') <> 'yes'
             then v_inq.baptism_tradition end,
        v_inq.cohort_id, v_inq.parish_id, auth.uid()
    )
    returning id into v_participant;

    update inquiries
    set status                  = 'admitted',
        derived_type            = p_type,
        promoted_participant_id = v_participant,
        promoted_by             = auth.uid(),
        promoted_at             = now(),
        reviewed_by             = coalesce(reviewed_by, auth.uid()),
        reviewed_at             = coalesce(reviewed_at, now())
    where id = p_inquiry_id;

    return v_participant;
end;
$$;

revoke execute on function promote_inquiry(uuid, participant_type, uuid, text) from public;
grant  execute on function promote_inquiry(uuid, participant_type, uuid, text) to authenticated;
```

Two hard requirements, both learned from existing defects: the insert and the link **must** be one transaction (DATABASE.md §11.2 — `useRecordTransition` splits an equivalent pair and can leave an audit entry contradicting reality), and the function **must** carry `SET search_path` and a revoked `PUBLIC` grant (§7 — `resolve_unmarked_attendance()` has neither and is the model of what not to ship).

Note `security invoker`, not `definer`: promotion is a privileged action and must be checked by RLS against a real `auth.uid()`. **This gates on SEC-3.** Until Supabase Auth lands, `auth.uid()` is `NULL` and this function cannot be used — which is the correct failure mode. Interim staff-only promotion must go through an authenticated server function in `src/lib/server/`, not the browser.

---

## 4. Cohort targeting — and fixing DB-1

### 4.1 The problem, precisely

`participants.cohort_year` is `text NOT NULL` with no FK (`src/db/schema.ts:158`), while `sponsors.cohort_id` (`schema.ts:109`) and `sessions.cohort_id` (`schema.ts:260`) are proper `uuid` FKs to `cohorts`. Three consequences, all live:

1. **Renaming a cohort orphans every participant.** `cohorts.name` is editable; nothing propagates.
2. **Typos silently partition rosters.** `"2025-26"` and `"2025-2026"` are two different cohorts as far as every query is concerned.
3. **It is the root cause of PRIV-1.** `useParticipants(cohortYear?: string)` applies its filter *only when the argument is truthy* (`src/hooks/use-participants.ts:21-23`). The kiosk calls `useParticipants(sessionCohort?.name)` — and a session with `cohort_id IS NULL` (which is every session created before migration `0002`) passes `undefined`, so **the filter is skipped and every participant in the database renders on an unattended lobby tablet**. A `text` column that means "no filter" when absent is a fail-open default. A `NOT NULL uuid` cannot express "no filter" at all.

Adding the sign-up feature on top of `cohort_year` would mean a *third* system joining cohorts by string equality, and would mean the public form's cohort resolution producing a name to be matched later. **This is the moment to fix it.**

### 4.2 Target shape

```ts
// src/db/schema.ts — participants
cohortId: uuid("cohort_id")
    .notNull()
    .references(() => cohorts.id, { onDelete: "restrict" }),
// cohort_year: REMOVED (was schema.ts:158)
```

plus, on the table config:

```ts
foreignKey({
    columns: [t.cohortId, t.parishId],
    foreignColumns: [cohorts.id, cohorts.parishId],
    name: "participants_cohort_parish_fk",
}).onDelete("restrict"),
index("participants_cohort_idx").on(t.cohortId),
index("participants_cohort_status_idx").on(t.cohortId, t.status),
```

The composite FK requires `UNIQUE (id, parish_id)` on `cohorts` and structurally forbids a participant in parish A being assigned parish B's cohort — the guard DATABASE.md §2.6 identifies as missing.

### 4.3 "Active" vs. "open for enrollment"

`cohorts.is_active` (`src/db/schema.ts:326`) means *"the cohort the app's views default to"*, and exactly one is expected per parish — enforced today only by two non-atomic `UPDATE`s in `useCreateCohort` / `useActivateCohort` (`src/hooks/use-cohorts.ts:39-45`, `69-81`), which can leave zero or several active (risk #22).

A sign-up form is inherently for an **upcoming** cohort. In August 2026 the director is running 2025-2026 (active, mid-Mystagogy) while collecting names for 2026-2027 (not active, not yet started). **One boolean cannot express both**, and overloading `is_active` would make the public form either point at the wrong year or force the director to flip their whole app to next year in order to open sign-ups.

So: **two orthogonal concepts, two orthogonal columns.**

```ts
// src/db/schema.ts — cohorts (currently :323-333)
export const cohorts = pgTable(
    "cohorts",
    {
        id: uuid().primaryKey().defaultRandom(),
        name: text().notNull(),
        // "the cohort the app defaults its views to" — unchanged meaning
        isActive: boolean("is_active").notNull().default(true),
        // "is the public sign-up form live for this cohort?" — new, orthogonal
        enrollmentState: cohortEnrollmentState("enrollment_state")
            .notNull()
            .default("draft"),
        signupOpensAt: timestamp("signup_opens_at", { withTimezone: true }),
        signupClosesAt: timestamp("signup_closes_at", { withTimezone: true }),
        parishId: uuid("parish_id")
            .notNull()
            .references(() => parishes.id, { onDelete: "restrict" }),
        createdAt: timestamp("created_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
    },
    (t) => [
        uniqueIndex("cohorts_id_parish_uniq").on(t.id, t.parishId),
        uniqueIndex("cohorts_parish_name_uniq").on(t.parishId, t.name),
        // BACKLOG risk #22 — the invariant the app cannot hold in two statements
        uniqueIndex("cohorts_one_active_per_parish")
            .on(t.parishId)
            .where(sql`is_active`),
        // At most one cohort per parish may be taking public sign-ups
        uniqueIndex("cohorts_one_open_per_parish")
            .on(t.parishId)
            .where(sql`enrollment_state = 'open'`),
        check(
            "cohorts_signup_window_chk",
            sql`${t.signupOpensAt} is null
                or ${t.signupClosesAt} is null
                or ${t.signupClosesAt} > ${t.signupOpensAt}`,
        ),
    ],
)
```

The public route resolves its target cohort **server-side**, with no client input:

```sql
select id
from cohorts
where parish_id = $1
  and enrollment_state = 'open'
  and (signup_opens_at  is null or signup_opens_at  <= now())
  and (signup_closes_at is null or signup_closes_at >  now())
```

Zero rows → the page renders "sign-ups are not open right now" and the POST endpoint returns 404. **It never falls back to the active cohort**, and it never accepts a `cohort_id` from the body. Fail-closed, which is the exact inversion of the PRIV-1 pattern.

`cohorts_one_open_per_parish` is a partial unique index, so "open sign-ups for 2026-2027" is a single atomic `UPDATE` that fails loudly if another cohort is already open — no read-modify-write, no race.

> **Forward compatibility with CAP-3.** CAP-3 wants concurrent English/Spanish cohorts, which will eventually require relaxing *both* partial uniques to include a discriminator (e.g. `UNIQUE (parish_id, locale) WHERE is_active`). Keeping enrollment orthogonal to activity now means that change touches one index each rather than re-litigating what `is_active` means.

### 4.4 Migration to `cohort_id` with no downtime

Expand → migrate → contract. Four migrations, deployed with app releases in between. At no point does a running build see a column it does not expect.

```
┌ 0005 EXPAND ─────────────────────────────────────────────────────────┐
│ ADD participants.cohort_id uuid NULL + FK + composite FK + indexes   │
│ Lock: brief ACCESS EXCLUSIVE. Nullable ADD COLUMN with no default    │
│ is metadata-only in PG11+. Indexes built CONCURRENTLY.               │
│ Running app: unaffected — still reads/writes cohort_year.            │
└──────────────────────────────────────────────────────────────────────┘
                              ↓
┌ 0006 BACKFILL (custom SQL) ──────────────────────────────────────────┐
│ 1. Create cohorts for any (parish_id, cohort_year) with no match.    │
│ 2. Backfill cohort_id by (parish_id, trim(cohort_year)) = name.      │
│ 3. Install sync_participant_cohort() trigger — writes to EITHER      │
│    column populate the other. Old and new app builds coexist.        │
│ Lock: row-level only. Batch if the table is large (it is not: ~18).  │
└──────────────────────────────────────────────────────────────────────┘
                              ↓
        DEPLOY app release N+1 — reads and writes cohort_id.
        useParticipants(cohortId: string) becomes REQUIRED (fixes PRIV-1).
        Soak. Verify: select count(*) from participants where cohort_id is null;
                              ↓
┌ 0008 TIGHTEN (custom SQL) ───────────────────────────────────────────┐
│ ADD CHECK (cohort_id IS NOT NULL) NOT VALID;  -- instant             │
│ VALIDATE CONSTRAINT;                          -- SHARE UPDATE EXCL.  │
│ ALTER COLUMN cohort_id SET NOT NULL;          -- PG12+ skips the     │
│                                                  scan, sees the      │
│                                                  validated CHECK     │
│ DROP the now-redundant CHECK.                                        │
└──────────────────────────────────────────────────────────────────────┘
                              ↓
        DEPLOY app release N+2 — no reference to cohort_year anywhere.
                              ↓
┌ 0009 CONTRACT ───────────────────────────────────────────────────────┐
│ DROP TRIGGER sync_participant_cohort; DROP FUNCTION;                 │
│ ALTER TABLE participants DROP COLUMN cohort_year;                    │
│ Irreversible. Take a snapshot first.                                 │
└──────────────────────────────────────────────────────────────────────┘
```

**Backfill collision handling.** Step 1 of 0006 exists because `cohort_year` is free text: `"2025-26"`, `" 2025-2026"`, and `"2025-2026"` may all be present. The backfill matches on `btrim(cohort_year)`, then **creates** a cohort for any residual distinct value rather than dropping rows on the floor. The migration then **fails loudly** if any participant is still unmatched — never silently `NULL`. Merging near-duplicate cohorts afterwards is a director-facing task, not something a migration should guess at.

**Rollback.** 0005–0008 are all reversible (drop the column / drop the constraint). 0009 is not; it is the only irreversible step and is gated behind a verified soak. That is the whole point of the four-step split.

### 4.5 What this does for PRIV-1

The schema change alone does not close PRIV-1 — `useParticipants` still has to stop treating a missing filter as "all rows". But `NOT NULL uuid` makes the fix enforceable rather than aspirational:

- `useParticipants(cohortId: string)` — required parameter, so `useParticipants(undefined)` is a **compile error**, not a full-database dump.
- The kiosk cannot render a session whose `cohort_id` is `NULL`; it must resolve a cohort or refuse to open.
- Once RLS lands (SEC-4), the policy predicate is a uuid equality against an indexed column, not a string comparison — cheap enough to actually deploy.

---

## 5. Constraints and indexes

This database currently has **zero** non-PK indexes, **zero** unique constraints, and **zero** `CHECK` constraints (DATABASE.md §2, §11.5). `inquiries` does not inherit that.

### 5.1 `CHECK` constraints

| Name | Rule | Prevents |
|---|---|---|
| `inquiries_name_len_chk` | Trimmed names 1–80 chars | Empty-string names; 10 KB paste attacks |
| `inquiries_contactable_chk` | `email IS NOT NULL OR phone IS NOT NULL` | An inquiry nobody can respond to |
| `inquiries_email_shape_chk` | ≤ 254 chars, minimal shape | Header injection, absurd lengths. Deliberately loose — RFC-precise email validation in SQL is a mistake |
| `inquiries_consent_chk` | `consent_contact` is true | A row existing without consent |
| `inquiries_minor_guardian_chk` | `is_adult` OR guardian name + one guardian contact | **PRIV-2.** A minor's record with no adult attached |
| `inquiries_baptism_detail_chk` | `baptism_status <> 'yes'` OR `baptism_tradition IS NOT NULL` | "Yes I'm baptized" with no tradition — the answer that makes the type underivable |
| `inquiries_locale_chk` | `locale IN ('en','es')` | |
| `inquiries_spam_score_chk` | 0–100 | |
| `inquiries_free_text_len_chk` | Bounded free text | Unbounded `notes`, the existing schema's standing liability |
| `inquiries_no_self_duplicate_chk` | `duplicate_of_id <> id` | A row that is its own duplicate |

### 5.2 Indexes

Every one backs a query the feature actually issues.

| Index | Columns | Serves |
|---|---|---|
| `inquiries_queue_idx` | `(parish_id, cohort_id, status, created_at DESC) WHERE deleted_at IS NULL` | **The review queue.** The one screen this feature exists for. Covers the pending-count badge too |
| `inquiries_cohort_idx` | `(cohort_id)` | FK integrity; per-cohort counts. FK columns must be indexed or `RESTRICT` checks seq-scan |
| `inquiries_email_lookup_idx` | `(parish_id, lower(btrim(email))) WHERE deleted_at IS NULL AND email IS NOT NULL` | Duplicate detection; "have we heard from this person before?" |
| `inquiries_name_lookup_idx` | `(parish_id, lower(btrim(last_name)), lower(btrim(first_name)))` | Duplicate detection for phone-only inquirers; director search |
| `inquiries_promoted_participant_idx` | `(promoted_participant_id) WHERE NOT NULL` | Reverse lookup from a participant (§3.4) |
| `inquiries_reviewed_by_idx` | `(reviewed_by)` | FK; "what did I review?" |
| `inquiries_duplicate_of_idx` | `(duplicate_of_id)` | FK; merge-group expansion |
| `inquiries_fingerprint_idx` | `(submitter_fingerprint, created_at DESC) WHERE NOT NULL` | Burst detection (§1.4) |
| `inquiries_retention_idx` | `(status, status_changed_at)` | The nightly purge job (§7) |
| `inquiries_submission_token_uniq` | UNIQUE `(submission_token)` | §5.3 |
| `inquiries_open_identity_uniq` | UNIQUE, partial | §5.3 |
| `inquiries_promoted_participant_uniq` | UNIQUE, partial | 1:1 promotion link |

Note the partial predicates. Roughly 95% of rows will end their life as `admitted`, `declined`, or purged; the queue index only ever needs live rows, and staying partial keeps it small and hot.

### 5.3 Duplicate submissions — the decision

**Choice: a narrow partial unique index on the full identity tuple, plus a soft advisory flag for everything fuzzier. Not `UNIQUE (email, cohort_id)`.**

```sql
-- HARD: blocks only the impatient re-submitter.
CREATE UNIQUE INDEX inquiries_open_identity_uniq
    ON inquiries (
        cohort_id,
        lower(btrim(email)),
        lower(btrim(first_name)),
        lower(btrim(last_name))
    )
    WHERE status = 'new' AND deleted_at IS NULL AND email IS NOT NULL;

-- HARD: idempotency. One form render, one row, however many times POST fires.
CREATE UNIQUE INDEX inquiries_submission_token_uniq
    ON inquiries (submission_token);
```

**Why not `UNIQUE (email, cohort_id)`:**

1. **Families share an email address.** A husband and wife signing up together, or a parent submitting for themselves and a 15-year-old confirmation candidate, is not an edge case in a parish — it is a Tuesday. `UNIQUE (email, cohort_id)` rejects the *second family member*, on a **public form**, with a database error. That is the single worst failure this feature could ship.
2. **`email` is nullable.** Some inquirers give only a phone (`OCIA-DOMAIN.md:39` — "realistically, the phone"). In PostgreSQL, `NULL` values are distinct under a unique index, so the constraint silently does nothing for exactly the population most likely to be duplicated by a staff member typing them in twice. A constraint that is strongest where it is least needed and absent where it is most needed is not a constraint.
3. **The right dedup key is the person, not the address.** People change email between the 2025-2026 and 2026-2027 cohorts. Real duplicate detection is a fuzzy name + phone + email match — a judgement call, which is precisely what the `duplicate` status and `duplicate_of_id` exist for. This is a **moderated queue**: a human is going to look at every row anyway. Pushing a judgement call into a `NOT NULL` constraint converts "director clicks merge" into "inquirer sees an error page."
4. **Hard uniqueness on a public form leaks information.** A distinguishable "already exists" response tells an unauthenticated stranger whether a given person has signed up for their parish's OCIA program. That is a membership oracle for religious affiliation.

**What the chosen index does buy:** it catches the genuinely useless duplicate — the same person, same names, same email, same cohort, submitting twice in three minutes because the confirmation page was slow. Because the predicate includes the names, the family case passes cleanly. Because it is partial on `status = 'new'`, a person legitimately re-inquiring after being `declined` or `withdrawn` last year is not blocked.

**Both unique violations are handled, never surfaced.** The insert path uses `ON CONFLICT DO NOTHING` and, on zero rows returned, renders the same success page as a fresh submission — "Thank you, we have your request and someone will be in touch." Identical response, identical timing, no oracle. A raw `23505` must never reach a public page.

**Everything softer is advisory.** At insert, the server runs a fuzzy match against `inquiries_email_lookup_idx` and `inquiries_name_lookup_idx` (same email different name; same name no email; same phone) and sets `possible_duplicate = true`. The queue shows a "possible duplicate of…" chip. The director decides, and confirming sets `status = 'duplicate'` + `duplicate_of_id`. **Nothing is auto-merged**; both rows are retained, so the merge is reversible (`duplicate → new`, §2.2).

---

## 6. Migration plan

### 6.0 Ground rules

> ### `pnpm db:push` IS FORBIDDEN.
> `db:push` diffs `schema.ts` straight against the live database, applies DDL with no migration file, no snapshot update, and no journal entry. **It is what caused DB-2**: six columns (`participants.created_by`, `sponsors.created_by`, `sponsors.updated_at`, `sacraments_received.created_by`, `sessions.created_by`, `sessions.updated_at`) exist in `src/db/schema.ts:111,115,177,228,262,266` and in **no** migration file — so any environment provisioned by `db:migrate` is broken on first page load (DATABASE.md §8.2, risk #8).
>
> Every step below is `pnpm db:generate` → **read the emitted SQL** → commit → `pnpm db:migrate`. Custom SQL uses `pnpm db:generate --custom`, which creates a registered empty migration to hand-write into — so it lands in `drizzle/meta/_journal.json` like any other. **Never** hand-drop a `.sql` file into `drizzle/` without a journal entry; `db:migrate` will not run it.

**Prerequisites, in order:**

| # | Requirement | Backlog |
|---|---|---|
| 1 | `git init` + initial commit. There is no way to review a migration diff in a repo with no commits | REL-1 |
| 2 | **Migration `0003` reconciling the `db:push` drift must land first.** Any `db:generate` run today diffs against a snapshot six columns behind reality and will emit spurious DDL | DB-2 |
| 3 | Point-in-Time Recovery enabled and a restore actually tested | DATABASE.md §12 |
| 4 | A snapshot taken immediately before `0009` (the irreversible drop) | — |

### 6.1 Migration sequence

| # | File | Command | Reversible |
|---|---|---|---|
| 0003 | `0003_reconcile_created_by_updated_at.sql` | **prerequisite, DB-2** | yes |
| 0004 | `0004_cohort_enrollment.sql` | `db:generate --name cohort_enrollment` | yes |
| 0005 | `0005_participants_cohort_id_expand.sql` | `db:generate --name participants_cohort_id_expand` | yes |
| 0006 | `0006_participants_cohort_backfill.sql` | `db:generate --custom --name participants_cohort_backfill` | yes |
| 0007 | `0007_inquiries.sql` | `db:generate --name inquiries` (+ hand-edit) | yes |
| 0008 | `0008_inquiries_triggers.sql` | `db:generate --custom --name inquiries_triggers` | yes |
| 0009 | `0009_participants_cohort_id_not_null.sql` | `db:generate --custom --name participants_cohort_id_not_null` | yes |
| 0010 | `0010_drop_cohort_year.sql` | `db:generate --custom --name drop_cohort_year` | **NO** |

App releases interleave: N+1 (dual-read/write, `useParticipants` requires `cohortId`) after 0006; N+2 (no `cohort_year` reference anywhere) after 0009; only then 0010.

### 6.2 `0004` — cohort enrollment

```sql
CREATE TYPE "public"."cohort_enrollment_state" AS ENUM ('draft', 'open', 'closed');

ALTER TABLE "cohorts"
    ADD COLUMN "enrollment_state" "cohort_enrollment_state" DEFAULT 'draft' NOT NULL,
    ADD COLUMN "signup_opens_at"  timestamp with time zone,
    ADD COLUMN "signup_closes_at" timestamp with time zone;

-- Required by the composite (id, parish_id) FKs in 0005 and 0007.
CREATE UNIQUE INDEX "cohorts_id_parish_uniq"
    ON "cohorts" ("id", "parish_id");

-- Pre-existing duplicates will make these fail. That is correct: fix the data,
-- do not weaken the constraint.
CREATE UNIQUE INDEX "cohorts_parish_name_uniq"
    ON "cohorts" ("parish_id", "name");

-- BACKLOG risk #22: the invariant use-cohorts.ts:39-81 cannot hold atomically.
CREATE UNIQUE INDEX "cohorts_one_active_per_parish"
    ON "cohorts" ("parish_id") WHERE "is_active";

CREATE UNIQUE INDEX "cohorts_one_open_per_parish"
    ON "cohorts" ("parish_id") WHERE "enrollment_state" = 'open';

ALTER TABLE "cohorts"
    ADD CONSTRAINT "cohorts_signup_window_chk"
    CHECK ("signup_opens_at" IS NULL
        OR "signup_closes_at" IS NULL
        OR "signup_closes_at" > "signup_opens_at");
```

> Before applying: `SELECT parish_id, count(*) FROM cohorts WHERE is_active GROUP BY 1 HAVING count(*) > 1;` must return zero rows, and likewise for `(parish_id, name)`. Given `use-cohorts.ts`' two-statement activation, this is a real possibility.

### 6.3 `0005` — expand

```sql
ALTER TABLE "participants" ADD COLUMN "cohort_id" uuid;   -- nullable: metadata-only

ALTER TABLE "participants"
    ADD CONSTRAINT "participants_cohort_id_cohorts_id_fk"
    FOREIGN KEY ("cohort_id") REFERENCES "public"."cohorts"("id")
    ON DELETE RESTRICT ON UPDATE NO ACTION;

ALTER TABLE "participants"
    ADD CONSTRAINT "participants_cohort_parish_fk"
    FOREIGN KEY ("cohort_id", "parish_id")
    REFERENCES "public"."cohorts"("id", "parish_id")
    ON DELETE RESTRICT ON UPDATE NO ACTION;
```

Then, **outside the migration transaction** (`CONCURRENTLY` cannot run inside one) — run as a documented ops step:

```sql
CREATE INDEX CONCURRENTLY "participants_cohort_idx"        ON "participants" ("cohort_id");
CREATE INDEX CONCURRENTLY "participants_cohort_status_idx" ON "participants" ("cohort_id", "status");
```

### 6.4 `0006` — backfill (custom)

```sql
-- 1. Create a cohort for every cohort_year with no matching cohorts.name.
INSERT INTO cohorts (name, is_active, enrollment_state, parish_id)
SELECT DISTINCT btrim(p.cohort_year), false, 'closed', p.parish_id
FROM participants p
WHERE NOT EXISTS (
    SELECT 1 FROM cohorts c
    WHERE c.parish_id = p.parish_id
      AND btrim(c.name) = btrim(p.cohort_year)
)
ON CONFLICT ON CONSTRAINT cohorts_parish_name_uniq DO NOTHING;

-- 2. Backfill.
UPDATE participants p
SET cohort_id = c.id
FROM cohorts c
WHERE c.parish_id = p.parish_id
  AND btrim(c.name) = btrim(p.cohort_year)
  AND p.cohort_id IS NULL;

-- 3. Fail loudly rather than proceed with holes.
DO $$
DECLARE n integer;
BEGIN
    SELECT count(*) INTO n FROM participants WHERE cohort_id IS NULL;
    IF n > 0 THEN
        RAISE EXCEPTION
            'cohort_id backfill incomplete: % participants unmatched', n;
    END IF;
END $$;

-- 4. Bidirectional sync so app release N and N+1 can run concurrently.
CREATE OR REPLACE FUNCTION sync_participant_cohort()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    IF NEW.cohort_id IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.cohort_id IS DISTINCT FROM OLD.cohort_id) THEN
        SELECT name INTO NEW.cohort_year FROM cohorts WHERE id = NEW.cohort_id;
    ELSIF NEW.cohort_year IS NOT NULL
       AND (TG_OP = 'INSERT' OR NEW.cohort_year IS DISTINCT FROM OLD.cohort_year) THEN
        SELECT id INTO NEW.cohort_id
        FROM cohorts
        WHERE parish_id = NEW.parish_id AND btrim(name) = btrim(NEW.cohort_year);
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER participants_sync_cohort
    BEFORE INSERT OR UPDATE ON participants
    FOR EACH ROW EXECUTE FUNCTION sync_participant_cohort();
```

### 6.5 `0007` + `0008` — inquiries, then its triggers

`0007` is `db:generate`d from the schema in §1.2 (types, table, FKs, indexes, `CHECK`s). Read it before applying; it must contain no `DROP`.

`0008` is custom — triggers are outside Drizzle's DDL surface:

```sql
-- Shared updated_at trigger (DATABASE.md §11.6). Idempotent; the same function
-- should later be attached to participants, sponsors, and sessions.
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END $$;

CREATE TRIGGER inquiries_set_updated_at
    BEFORE UPDATE ON inquiries
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Lifecycle guard (§2.3).
CREATE OR REPLACE FUNCTION inquiries_guard_transition()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE legal boolean;
BEGIN
    IF NEW.status IS DISTINCT FROM OLD.status THEN
        legal := (OLD.status, NEW.status) IN (
            ('new','contacted'), ('new','admitted'), ('new','declined'),
            ('new','withdrawn'), ('new','duplicate'), ('new','spam'),
            ('contacted','admitted'), ('contacted','declined'),
            ('contacted','withdrawn'), ('contacted','duplicate'),
            ('contacted','spam'),
            ('declined','contacted'),
            ('withdrawn','contacted'),
            ('duplicate','new'),
            ('spam','new')
        );
        IF NOT legal THEN
            RAISE EXCEPTION
                'illegal inquiry transition % -> %', OLD.status, NEW.status
                USING ERRCODE = 'check_violation';
        END IF;
        NEW.status_changed_at := now();
    END IF;

    IF NEW.status = 'admitted' AND (
           NEW.derived_type IS NULL
        OR NEW.promoted_participant_id IS NULL
        OR NEW.reviewed_by IS NULL
    ) THEN
        RAISE EXCEPTION 'admitted requires derived_type, promoted_participant_id, reviewed_by'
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

    -- Promotion link is write-once. Clearing it is reserved for unlink_inquiry().
    IF OLD.promoted_participant_id IS NOT NULL
       AND NEW.promoted_participant_id IS DISTINCT FROM OLD.promoted_participant_id THEN
        RAISE EXCEPTION 'promoted_participant_id is immutable once set'
            USING ERRCODE = 'check_violation';
    END IF;

    RETURN NEW;
END $$;

CREATE TRIGGER inquiries_transition_guard
    BEFORE UPDATE ON inquiries
    FOR EACH ROW EXECUTE FUNCTION inquiries_guard_transition();
```

`0008` also creates `promote_inquiry()` (§3.5) and `purge_inquiries()` (§7.3).

### 6.6 RLS for `inquiries`

**`inquiries` must not be created without its own policies.** Drizzle does not enable RLS on `pgTable` (`"isRLSEnabled": false` on all ten existing tables), and `src/db/setup-rls.ts` is a hand-maintained array — a new table omitted from it is RLS-**disabled** and fully exposed through PostgREST (DATABASE.md §6.3). So the policies ship in the migration, not in a script someone may forget to run:

```sql
ALTER TABLE inquiries ENABLE ROW LEVEL SECURITY;

-- anon may INSERT only, only via the server route's constraints, and may
-- never SELECT. There is deliberately NO select policy for anon.
CREATE POLICY inquiries_public_insert ON inquiries
    FOR INSERT TO anon
    WITH CHECK (
        source = 'public_web'
        AND status IN ('new', 'spam')
        AND promoted_participant_id IS NULL
        AND reviewed_by IS NULL
        AND derived_type IS NULL
        AND deleted_at IS NULL
        AND EXISTS (
            SELECT 1 FROM cohorts c
            WHERE c.id = inquiries.cohort_id
              AND c.parish_id = inquiries.parish_id
              AND c.enrollment_state = 'open'
              AND (c.signup_opens_at  IS NULL OR c.signup_opens_at  <= now())
              AND (c.signup_closes_at IS NULL OR c.signup_closes_at >  now())
        )
    );

CREATE POLICY inquiries_staff_select ON inquiries
    FOR SELECT TO authenticated
    USING (parish_id = auth_parish_id() AND deleted_at IS NULL);

CREATE POLICY inquiries_staff_write ON inquiries
    FOR UPDATE TO authenticated
    USING (parish_id = auth_parish_id()
           AND auth_role() IN ('director', 'coordinator'))
    WITH CHECK (parish_id = auth_parish_id());

-- No DELETE policy. Hard deletion is service-role only (§7).
```

`WITH CHECK` on the insert policy means an anon client **cannot** self-admit, cannot set `derived_type`, and cannot write into a cohort that is not open — enforced by the database, not by hoping the endpoint validates. That is the whole moderation guarantee.

`auth_parish_id()` / `auth_role()` are from DATABASE.md §5 and **depend on SEC-3** (real Supabase Auth). Until `auth.uid()` is non-`NULL`, the two staff policies deny everything and the queue UI must be served by an authenticated server function. **The anon insert policy works regardless**, because it does not reference `auth.uid()` — so the public form can ship before SEC-3 while the review side waits. That asymmetry is intentional and is the only ordering that lets this feature land early without widening the existing exposure.

### 6.7 Verification

```sql
-- Enums exist and are real (DB-6).
SELECT t.typname, count(e.enumlabel)
FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
WHERE t.typname IN ('inquiry_status','inquiry_source','tri_state',
                    'contact_method','participant_type','cohort_enrollment_state')
GROUP BY 1;                          -- expect 6 rows

-- Constraints landed (this DB has had zero of these).
SELECT conname, contype FROM pg_constraint
WHERE conrelid = 'inquiries'::regclass ORDER BY contype, conname;

-- Indexes landed.
SELECT indexname FROM pg_indexes WHERE tablename = 'inquiries' ORDER BY 1;

-- Backfill complete.
SELECT count(*) FROM participants WHERE cohort_id IS NULL;    -- expect 0

-- Invariants hold.
SELECT parish_id, count(*) FROM cohorts WHERE is_active GROUP BY 1 HAVING count(*) <> 1;
SELECT parish_id, count(*) FROM cohorts WHERE enrollment_state = 'open'
    GROUP BY 1 HAVING count(*) > 1;                           -- expect 0 rows

-- RLS is on and policies are role-targeted (not TO PUBLIC).
SELECT policyname, cmd, roles FROM pg_policies WHERE tablename = 'inquiries';

-- And the drift check that should be CI, per DATABASE.md §8.2:
--   pnpm db:generate  →  must produce no new migration file.
```

---

## 7. Retention

Inquiries are the only PII in this system belonging to people who **never joined anything**. They must not accumulate indefinitely. The clock is `status_changed_at`, indexed by `inquiries_retention_idx`.

### 7.1 Schedule

| Status | Soft delete (`deleted_at`) | Hard purge | Rationale |
|---|---|---|---|
| `spam` | immediately at insert | **30 days** | Long enough to correct a false positive (`spam → new`) and to tune heuristics. Nothing beyond |
| `duplicate` | on merge | **90 days** after merge | The surviving row carries the person's data; the duplicate is a pointer |
| `declined` | 12 months after decline | **24 months** | A year covers "did we tell them no last year, and why?" for the next program year |
| `withdrawn` | 12 months after withdrawal | **24 months** | Same, and people do come back — `withdrawn → contacted` is a legal edge |
| `new` / `contacted` | — | — | Auto-transitioned to `withdrawn` after **180 days** with no status change, then follows the withdrawn schedule. Prevents an abandoned queue becoming a permanent PII store |
| `admitted` | never | **redacted, not deleted** — §7.2 | It is the consent record and the type-derivation audit (§3.4) |
| any | — | fingerprint neutralised at **30 days** | The daily salt is destroyed, so `submitter_fingerprint` becomes uncorrelatable noise regardless of row status (§1.4) |

### 7.2 Redaction for `admitted` rows

An admitted inquiry is retained for the life of the participant record, then **redacted rather than dropped** — the audit skeleton survives, the personal content does not:

| Kept | Cleared |
|---|---|
| `id`, `parish_id`, `cohort_id` | `first_name`, `last_name`, `preferred_name` |
| `status`, `status_changed_at`, `created_at` | `email`, `phone`, `postal_code` |
| `derived_type`, `derived_type_rationale`, `reviewed_by`, `reviewed_at` | `guardian_*` |
| `promoted_participant_id`, `promoted_by`, `promoted_at` | `baptism_tradition`, `interest_note`, `review_notes`, `how_heard` |
| `consent_contact`, `privacy_notice_version` | `submitter_fingerprint` |

Trigger: participant record retired **+ 7 years** (a conventional parish administrative retention period — the parish or diocese must confirm; sacramental *registers* in `sacraments_received` are permanent and are unaffected by any of this).

The same function serves GDPR/CCPA erasure requests on demand: `redact_inquiry(p_id uuid, p_reason text)`, director-only, which preserves referential integrity while destroying the content. Erasure of an inquiry does **not** touch the promoted `participants` row — that has an independent lawful basis and its own retention.

### 7.3 Implementation

```sql
CREATE OR REPLACE FUNCTION purge_inquiries()
RETURNS TABLE (action text, rows bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public          -- MANDATORY (risk #6)
AS $$
BEGIN
    -- Stale queue entries age out to withdrawn (goes through the guard trigger).
    UPDATE inquiries SET status = 'withdrawn'
    WHERE status IN ('new', 'contacted')
      AND status_changed_at < now() - interval '180 days'
      AND deleted_at IS NULL;

    UPDATE inquiries SET deleted_at = now()
    WHERE deleted_at IS NULL
      AND ((status IN ('declined','withdrawn') AND status_changed_at < now() - interval '12 months')
        OR (status = 'duplicate' AND status_changed_at < now() - interval '90 days')
        OR (status = 'spam'));

    DELETE FROM inquiries
    WHERE (status = 'spam'      AND status_changed_at < now() - interval '30 days')
       OR (status = 'duplicate' AND status_changed_at < now() - interval '90 days')
       OR (status IN ('declined','withdrawn')
           AND status_changed_at < now() - interval '24 months');

    UPDATE inquiries
    SET submitter_fingerprint = NULL, fingerprint_salt_date = NULL
    WHERE submitter_fingerprint IS NOT NULL
      AND fingerprint_salt_date < current_date - 30;

    RETURN QUERY SELECT 'purge_inquiries'::text, 0::bigint;
END $$;

REVOKE EXECUTE ON FUNCTION purge_inquiries() FROM PUBLIC;
GRANT  EXECUTE ON FUNCTION purge_inquiries() TO service_role;

SELECT cron.schedule('purge-inquiries', '30 3 * * *', 'SELECT purge_inquiries()');
```

Three rules, each a direct correction of `resolve_unmarked_attendance()` (DATABASE.md §7, risk #6):

1. **`SET search_path = public`.** A `SECURITY DEFINER` function without it is the textbook privilege-escalation vector.
2. **`EXECUTE` revoked from `PUBLIC`.** The existing function is callable by `anon` over `/rest/v1/rpc/`.
3. **`pg_cron`, not a page-load `useEffect`.** A parish with nobody logged in for three weeks must still have its spam purged. Retention that only runs when a director opens a browser tab is not retention.

The hard `DELETE` is the one place in this design that destroys data, and it is deliberately confined to rows that were never a participant and never will be.

---

## 8. Open questions for the director

1. **Retention periods are proposals.** 12/24 months for declined/withdrawn and 7 years for redaction need the parish's or the diocese's actual records policy. The schema does not care; the numbers in §7.3 are one `interval` literal each.
2. **Minor sign-ups: allowed at all?** `is_adult = false` is currently accepted with guardian details. Some parishes will want the form to refuse and redirect to a phone call. That is a `CHECK (is_adult)` away, and is a policy decision, not a data one (PRIV-2).
3. **Does an admitted inquirer get an email?** Nothing here models notification state. If confirmation or admission emails are wanted, that is a separate `inquiry_messages` table — not more columns on `inquiries`.
4. **CAP-3 timing.** Concurrent English/Spanish cohorts change the partial-unique predicates in §4.3. Worth confirming whether that lands before or after this feature.
