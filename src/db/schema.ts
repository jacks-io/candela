import { relations, sql } from "drizzle-orm"
import {
    boolean,
    check,
    customType,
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

// ============================================================================
// Enums
// ----------------------------------------------------------------------------
// Real PostgreSQL enum types, not `text` + `$type<>()`. The `$type<>()`
// annotations elsewhere in this file are a compile-time fiction that
// supabase-js, psql and every seed script ignore at runtime (BACKLOG DB-6).
// Converting the ten pre-existing text "enums" is a separate, supervised item.
// ============================================================================

/**
 * Intake-queue lifecycle. This is NOT an approval queue: the parish does not
 * reject inquirers. `referred` and `held` are ordinary outcomes; `declined` is
 * a rare director-only exception and requires a recorded reason.
 */
export const inquiryStatus = pgEnum("inquiry_status", [
    "new",
    "contacted",
    "admitted",
    "referred",
    "held",
    "withdrawn",
    "duplicate",
    "spam",
    "declined",
])

export const inquirySource = pgEnum("inquiry_source", [
    "public_web",
    "staff_entry",
    "import",
])

/** "Have you been baptized?" — "I'm not sure" is a peer answer, not an error. */
export const triState = pgEnum("tri_state", ["yes", "no", "unsure"])

export const contactMethod = pgEnum("contact_method", [
    "email",
    "phone",
    "text_message",
])

/**
 * Canonical OCIA type. Used here ONLY by `inquiries.derived_type`, which a
 * director sets by hand at review. Nothing derives it. Converting
 * `participants.type` (text, schema.ts:228) to this enum is out of scope.
 */
export const participantType = pgEnum("participant_type", [
    "catechumen",
    "candidate",
    "confirmation_candidate",
])

/**
 * "Is the public sign-up form live for this cohort?" — orthogonal to
 * `cohorts.is_active`, which means "the cohort the app defaults its views to".
 */
export const cohortEnrollmentState = pgEnum("cohort_enrollment_state", [
    "draft",
    "open",
    "closed",
])

/**
 * `bytea`, which drizzle-orm 0.45 does not ship. Typed as `string` rather than
 * `Buffer` because every read in this app goes through supabase-js/PostgREST,
 * which returns bytea as a `\x…` hex string, not a Node Buffer.
 */
const bytea = customType<{ data: string; driverData: string }>({
    dataType() {
        return "bytea"
    },
})

// ============================================================================
// Parishes
// ============================================================================

export const parishes = pgTable("parishes", {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    address: text(),
    city: text(),
    state: text(),
    zip: text(),
    phone: text(),
    kioskPin: text("kiosk_pin").notNull().default("1234"),
    kioskTimeoutMs: integer("kiosk_timeout_ms").notNull().default(5000),
    /**
     * Who new inquiries are assigned to on arrival. A column rather than a
     * constant so a settings screen can change it without a migration when
     * staff change.
     */
    defaultReviewerId: uuid("default_reviewer_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const parishesRelations = relations(parishes, ({ many }) => ({
    profiles: many(profiles),
    stages: many(stages),
    participants: many(participants),
    sponsors: many(sponsors),
    sessions: many(sessions),
    cohorts: many(cohorts),
    inquiries: many(inquiries),
}))

// ============================================================================
// Profiles (extends Supabase auth.users)
// ============================================================================

export const profiles = pgTable("profiles", {
    id: uuid().primaryKey(), // matches auth.users.id
    email: text().notNull(),
    fullName: text("full_name").notNull(),
    role: text()
        .notNull()
        .$type<"director" | "coordinator" | "catechist" | "readonly">(),
    parishId: uuid("parish_id")
        .notNull()
        .references(() => parishes.id),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const profilesRelations = relations(profiles, ({ one, many }) => ({
    parish: one(parishes, {
        fields: [profiles.parishId],
        references: [parishes.id],
    }),
    sessions: many(sessions),
    stageTransitions: many(stageTransitions),
}))

// ============================================================================
// Stages
// ============================================================================

export const stages = pgTable("stages", {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    displayName: text("display_name").notNull(),
    sortOrder: integer("sort_order").notNull(),
    isDefault: boolean("is_default").notNull().default(false),
    track: text().notNull().default("ocia").$type<"ocia" | "confirmation">(),
    parishId: uuid("parish_id")
        .notNull()
        .references(() => parishes.id),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const stagesRelations = relations(stages, ({ one, many }) => ({
    parish: one(parishes, {
        fields: [stages.parishId],
        references: [parishes.id],
    }),
    participants: many(participants),
}))

// ============================================================================
// Sponsors
// ============================================================================

export const sponsors = pgTable("sponsors", {
    id: uuid().primaryKey().defaultRandom(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text(),
    phone: text(),
    isParishMember: boolean("is_parish_member").notNull().default(true),
    parishId: uuid("parish_id")
        .notNull()
        .references(() => parishes.id),
    cohortId: uuid("cohort_id").references(() => cohorts.id),
    notes: text(),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
        .defaultNow()
        .$onUpdateFn(() => new Date()),
})

export const sponsorsRelations = relations(sponsors, ({ one, many }) => ({
    parish: one(parishes, {
        fields: [sponsors.parishId],
        references: [parishes.id],
    }),
    createdByProfile: one(profiles, {
        fields: [sponsors.createdBy],
        references: [profiles.id],
    }),
    participants: many(participants),
}))

// ============================================================================
// Participants
// ============================================================================

export const participants = pgTable("participants", {
    id: uuid().primaryKey().defaultRandom(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text(),
    phone: text(),
    address: text(),
    city: text(),
    state: text(),
    zip: text(),
    dateOfBirth: date("date_of_birth"),
    type: text()
        .notNull()
        .$type<"catechumen" | "candidate" | "confirmation_candidate">(),
    currentStageId: uuid("current_stage_id")
        .notNull()
        .references(() => stages.id),
    status: text()
        .notNull()
        .default("active")
        .$type<"active" | "inactive" | "withdrawn" | "completed" | "pending">(),
    denominationOfOrigin: text("denomination_of_origin"),
    cohortYear: text("cohort_year").notNull(),
    sponsorId: uuid("sponsor_id").references(() => sponsors.id),
    parishId: uuid("parish_id")
        .notNull()
        .references(() => parishes.id),
    notes: text(),
    marriageStatus: text("marriage_status").$type<
        | "single"
        | "married_catholic"
        | "married_civil"
        | "divorced"
        | "widowed"
        | "annulled"
        | "convalidation_needed"
    >(),
    interviewCompleted: boolean("interview_completed").notNull().default(false),
    birthCertificateProvided: boolean("birth_certificate_provided")
        .notNull()
        .default(false),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const participantsRelations = relations(
    participants,
    ({ one, many }) => ({
        currentStage: one(stages, {
            fields: [participants.currentStageId],
            references: [stages.id],
        }),
        sponsor: one(sponsors, {
            fields: [participants.sponsorId],
            references: [sponsors.id],
        }),
        parish: one(parishes, {
            fields: [participants.parishId],
            references: [parishes.id],
        }),
        createdByProfile: one(profiles, {
            fields: [participants.createdBy],
            references: [profiles.id],
        }),
        sacramentsReceived: many(sacramentsReceived),
        attendance: many(attendance),
        stageTransitions: many(stageTransitions),
    }),
)

// ============================================================================
// Sacraments Received
// ============================================================================

export const sacramentsReceived = pgTable("sacraments_received", {
    id: uuid().primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
        .notNull()
        .references(() => participants.id),
    sacramentType: text("sacrament_type")
        .notNull()
        .$type<"baptism" | "confirmation" | "eucharist" | "confession">(),
    dateReceived: date("date_received").notNull(),
    location: text().notNull(),
    minister: text().notNull(),
    notes: text(),
    proofProvided: boolean("proof_provided").notNull().default(false),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const sacramentsReceivedRelations = relations(
    sacramentsReceived,
    ({ one }) => ({
        participant: one(participants, {
            fields: [sacramentsReceived.participantId],
            references: [participants.id],
        }),
        createdByProfile: one(profiles, {
            fields: [sacramentsReceived.createdBy],
            references: [profiles.id],
        }),
    }),
)

// ============================================================================
// Sessions
// ============================================================================

export const sessions = pgTable("sessions", {
    id: uuid().primaryKey().defaultRandom(),
    date: date().notNull(),
    topic: text().notNull(),
    catechistId: uuid("catechist_id").references(() => profiles.id),
    parishId: uuid("parish_id")
        .notNull()
        .references(() => parishes.id),
    cohortId: uuid("cohort_id").references(() => cohorts.id),
    notes: text(),
    createdBy: uuid("created_by").references(() => profiles.id),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
        .defaultNow()
        .$onUpdateFn(() => new Date()),
})

export const sessionsRelations = relations(sessions, ({ one, many }) => ({
    catechist: one(profiles, {
        fields: [sessions.catechistId],
        references: [profiles.id],
        relationName: "catechist",
    }),
    createdByProfile: one(profiles, {
        fields: [sessions.createdBy],
        references: [profiles.id],
        relationName: "createdBy",
    }),
    parish: one(parishes, {
        fields: [sessions.parishId],
        references: [parishes.id],
    }),
    attendance: many(attendance),
}))

// ============================================================================
// Attendance
// ============================================================================

export const attendance = pgTable("attendance", {
    id: uuid().primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
        .notNull()
        .references(() => sessions.id),
    participantId: uuid("participant_id")
        .notNull()
        .references(() => participants.id),
    status: text()
        .notNull()
        .$type<"present" | "absent" | "excused" | "unmarked">(),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const attendanceRelations = relations(attendance, ({ one }) => ({
    session: one(sessions, {
        fields: [attendance.sessionId],
        references: [sessions.id],
    }),
    participant: one(participants, {
        fields: [attendance.participantId],
        references: [participants.id],
    }),
}))

// ============================================================================
// Cohorts
// ============================================================================

export const cohorts = pgTable(
    "cohorts",
    {
        id: uuid().primaryKey().defaultRandom(),
        name: text().notNull(),
        // "the cohort the app defaults its views to" — unchanged meaning
        isActive: boolean("is_active").notNull().default(true),
        // "is the public sign-up form live for this cohort?" — orthogonal.
        // In August a director runs 2025-2026 (active, mid-Mystagogy) while
        // collecting names for 2026-2027 (not active, open). One boolean
        // cannot express both.
        enrollmentState: cohortEnrollmentState("enrollment_state")
            .notNull()
            .default("draft"),
        signupOpensAt: timestamp("signup_opens_at", { withTimezone: true }),
        signupClosesAt: timestamp("signup_closes_at", { withTimezone: true }),
        parishId: uuid("parish_id")
            .notNull()
            .references(() => parishes.id),
        createdAt: timestamp("created_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
    },
    (t) => [
        // Required by the composite (cohort_id, parish_id) FK on `inquiries`.
        uniqueIndex("cohorts_id_parish_uniq").on(t.id, t.parishId),
        uniqueIndex("cohorts_parish_name_uniq").on(t.parishId, t.name),
        // BACKLOG risk #22 — the invariant use-cohorts.ts:39-81 tries and
        // fails to hold across two non-atomic UPDATEs.
        uniqueIndex("cohorts_one_active_per_parish")
            .on(t.parishId)
            .where(sql`"is_active"`),
        // At most one cohort per parish may be taking public sign-ups.
        uniqueIndex("cohorts_one_open_per_parish")
            .on(t.parishId)
            .where(sql`"enrollment_state" = 'open'`),
        check(
            "cohorts_signup_window_chk",
            sql`${t.signupOpensAt} is null or ${t.signupClosesAt} is null or ${t.signupClosesAt} > ${t.signupOpensAt}`,
        ),
    ],
)

export const cohortsRelations = relations(cohorts, ({ one, many }) => ({
    parish: one(parishes, {
        fields: [cohorts.parishId],
        references: [parishes.id],
    }),
    inquiries: many(inquiries),
}))

// ============================================================================
// Stage Transitions
// ============================================================================

export const stageTransitions = pgTable("stage_transitions", {
    id: uuid().primaryKey().defaultRandom(),
    participantId: uuid("participant_id")
        .notNull()
        .references(() => participants.id),
    fromStageId: uuid("from_stage_id").references(() => stages.id),
    toStageId: uuid("to_stage_id")
        .notNull()
        .references(() => stages.id),
    date: date().notNull(),
    riteName: text("rite_name"),
    recordedBy: uuid("recorded_by")
        .notNull()
        .references(() => profiles.id),
    notes: text(),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const stageTransitionsRelations = relations(
    stageTransitions,
    ({ one }) => ({
        participant: one(participants, {
            fields: [stageTransitions.participantId],
            references: [participants.id],
        }),
        fromStage: one(stages, {
            fields: [stageTransitions.fromStageId],
            references: [stages.id],
            relationName: "fromStage",
        }),
        toStage: one(stages, {
            fields: [stageTransitions.toStageId],
            references: [stages.id],
            relationName: "toStage",
        }),
        recordedByProfile: one(profiles, {
            fields: [stageTransitions.recordedBy],
            references: [profiles.id],
        }),
    }),
)

// ============================================================================
// Inquiries — public sign-up intake queue
// ----------------------------------------------------------------------------
// The first table in this schema that carries real DB-level constraints:
// pgEnums, CHECKs, unique indexes, declared ON DELETE intent, a soft-delete
// column and a trigger-maintained updated_at.
//
// Writes arrive ONLY through a server function. There is no anon grant and no
// anon RLS policy — see drizzle/0006_inquiries_rls.sql.
//
// Nothing in here auto-derives a canonical type. `derived_type` and
// `derived_type_rationale` are director-set at review; the form stores raw
// baptism answers and nothing else (BACKLOG DOM-3).
// ============================================================================

export const inquiries = pgTable(
    "inquiries",
    {
        id: uuid().primaryKey().defaultRandom(),
        // Server-derived tenancy. Never read from the request body.
        parishId: uuid("parish_id")
            .notNull()
            .references(() => parishes.id, { onDelete: "restrict" }),
        // Resolved server-side to the parish's single enrollment-open cohort.
        // The form never sends a cohort.
        cohortId: uuid("cohort_id")
            .notNull()
            .references(() => cohorts.id, { onDelete: "restrict" }),

        // --- person ---
        firstName: text("first_name").notNull(),
        lastName: text("last_name").notNull(),
        preferredName: text("preferred_name"),
        email: text(),
        phone: text(),
        preferredContact: contactMethod("preferred_contact")
            .notNull()
            .default("email"),
        // Deliberately the only address field: answers "are they in our
        // boundaries?" without collecting a stranger's street address.
        postalCode: text("postal_code"),
        // Self-declared. NOT a date of birth (BACKLOG PRIV-2, README C4).
        isAdult: boolean("is_adult").notNull(),
        guardianName: text("guardian_name"),
        guardianEmail: text("guardian_email"),
        guardianPhone: text("guardian_phone"),

        // --- raw baptism answers; the director reads these, code does not ---
        baptismStatus: triState("baptism_status").notNull(),
        // Free text. GDPR Art. 9 special-category data — never a dropdown.
        baptismTradition: text("baptism_tradition"),
        raisedCatholic: triState("raised_catholic"),
        receivedCommunion: triState("received_communion"),
        beenConfirmed: triState("been_confirmed"),
        hasBaptismRecord: triState("has_baptism_record"),

        // --- free text & context ---
        interestNote: text("interest_note"),
        howHeard: text("how_heard"),
        locale: text().notNull().default("en"),

        // --- consent ---
        consentContact: boolean("consent_contact").notNull(),
        privacyNoticeVersion: text("privacy_notice_version").notNull(),

        // --- lifecycle ---
        status: inquiryStatus().notNull().default("new"),
        statusChangedAt: timestamp("status_changed_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
        duplicateOfId: uuid("duplicate_of_id"),

        // --- review: director-only, never rendered publicly ---
        // WHO OWNS this inquiry, set on arrival from parishes.default_reviewer_id.
        // Distinct from reviewedBy, which records who ACTED on it — an
        // untouched inquiry has an assignee and no reviewer.
        assignedReviewerId: uuid("assigned_reviewer_id").references(
            () => profiles.id,
            { onDelete: "set null" },
        ),
        reviewedBy: uuid("reviewed_by").references(() => profiles.id, {
            onDelete: "set null",
        }),
        reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
        derivedType: participantType("derived_type"),
        derivedTypeRationale: text("derived_type_rationale"),
        reviewNotes: text("review_notes"),
        declineReason: text("decline_reason"),

        // --- promotion link ---
        promotedParticipantId: uuid("promoted_participant_id").references(
            () => participants.id,
            { onDelete: "set null" },
        ),
        promotedBy: uuid("promoted_by").references(() => profiles.id, {
            onDelete: "set null",
        }),
        promotedAt: timestamp("promoted_at", { withTimezone: true }),

        // --- submission metadata / abuse control ---
        source: inquirySource().notNull().default("public_web"),
        // Issued with the form render. UNIQUE — a double POST replays onto the
        // same row instead of creating a second inquiry.
        submissionToken: uuid("submission_token").notNull(),
        // Daily-salted HMAC of (ip || 0x1f || user-agent), truncated to 16
        // bytes. NOT an IP address: an IP is personal data (GDPR Rec. 30,
        // Breyer C-582/14) and would sit beside baptism_tradition, which is
        // Art. 9 special-category. Equality on an opaque token is all that
        // burst detection and spam clustering need.
        submitterFingerprint: bytea("submitter_fingerprint"),
        // Which day's salt produced the fingerprint. Salts are destroyed after
        // 30 days, which makes the fingerprint permanently uncorrelatable.
        fingerprintSaltDate: date("fingerprint_salt_date"),
        timeToSubmitMs: integer("time_to_submit_ms"),
        honeypotTripped: boolean("honeypot_tripped").notNull().default(false),
        // Server-side verdict, never the client's claim.
        captchaVerified: boolean("captcha_verified").notNull().default(false),
        spamScore: smallint("spam_score").notNull().default(0),
        // Advisory only. Never blocks a submission, never auto-merges.
        possibleDuplicate: boolean("possible_duplicate")
            .notNull()
            .default(false),

        // --- audit & soft delete (BACKLOG DB-8) ---
        deletedAt: timestamp("deleted_at", { withTimezone: true }),
        createdAt: timestamp("created_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
        // Maintained by the inquiries_set_updated_at trigger, never by the
        // client. First table in this schema to get that right.
        updatedAt: timestamp("updated_at", { withTimezone: true })
            .notNull()
            .defaultNow(),
    },
    (t) => [
        // Cross-tenant guard: an inquiry in parish A cannot target parish B's
        // cohort. Requires cohorts_id_parish_uniq.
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
        // Idempotency: one form render, one row, however many times POST fires.
        uniqueIndex("inquiries_submission_token_uniq").on(t.submissionToken),
        uniqueIndex("inquiries_promoted_participant_uniq")
            .on(t.promotedParticipantId)
            .where(sql`"promoted_participant_id" is not null`),
        // Deliberately NOT unique on email: families share an address, and a
        // distinguishable "already exists" is a membership oracle for
        // religious affiliation (README C5). This narrow form catches only the
        // impatient double-submitter and passes families cleanly.
        uniqueIndex("inquiries_open_identity_uniq")
            .on(
                t.cohortId,
                sql`lower(btrim("email"))`,
                sql`lower(btrim("first_name"))`,
                sql`lower(btrim("last_name"))`,
            )
            .where(
                sql`"status" = 'new' and "deleted_at" is null and "email" is not null`,
            ),

        // --- read paths (BACKLOG DB-5: this DB has zero non-PK indexes) ---
        index("inquiries_queue_idx")
            .on(t.parishId, t.cohortId, t.status, t.createdAt.desc())
            .where(sql`"deleted_at" is null`),
        index("inquiries_cohort_idx").on(t.cohortId),
        index("inquiries_email_lookup_idx")
            .on(t.parishId, sql`lower(btrim("email"))`)
            .where(sql`"deleted_at" is null and "email" is not null`),
        index("inquiries_name_lookup_idx").on(
            t.parishId,
            sql`lower(btrim("last_name"))`,
            sql`lower(btrim("first_name"))`,
        ),
        index("inquiries_promoted_participant_idx")
            .on(t.promotedParticipantId)
            .where(sql`"promoted_participant_id" is not null`),
        index("inquiries_reviewed_by_idx").on(t.reviewedBy),
        index("inquiries_duplicate_of_idx").on(t.duplicateOfId),
        index("inquiries_fingerprint_idx")
            .on(t.submitterFingerprint, t.createdAt.desc())
            .where(sql`"submitter_fingerprint" is not null`),
        index("inquiries_retention_idx").on(t.status, t.statusChangedAt),

        // --- checks (BACKLOG DB-6: this DB has zero CHECKs) ---
        check(
            "inquiries_name_len_chk",
            sql`length(btrim(${t.firstName})) between 1 and 80 and length(btrim(${t.lastName})) between 1 and 80`,
        ),
        check(
            "inquiries_contactable_chk",
            sql`${t.email} is not null or ${t.phone} is not null`,
        ),
        check(
            "inquiries_email_shape_chk",
            sql`${t.email} is null or (length(${t.email}) <= 254 and ${t.email} like '%_@_%.__%')`,
        ),
        check(
            "inquiries_field_len_chk",
            sql`coalesce(length(${t.preferredName}), 0) <= 80 and coalesce(length(${t.phone}), 0) <= 40 and coalesce(length(${t.postalCode}), 0) <= 20 and coalesce(length(${t.privacyNoticeVersion}), 0) <= 32`,
        ),
        // The row cannot exist without consent.
        check("inquiries_consent_chk", sql`${t.consentContact}`),
        // PRIV-2: a minor's record never exists without an adult attached.
        check(
            "inquiries_minor_guardian_chk",
            sql`${t.isAdult} or (${t.guardianName} is not null and (${t.guardianEmail} is not null or ${t.guardianPhone} is not null))`,
        ),
        check("inquiries_locale_chk", sql`${t.locale} in ('en', 'es')`),
        check(
            "inquiries_spam_score_chk",
            sql`${t.spamScore} between 0 and 100`,
        ),
        check(
            "inquiries_time_to_submit_chk",
            sql`${t.timeToSubmitMs} is null or ${t.timeToSubmitMs} >= 0`,
        ),
        // Bounded free text — unlike every existing `notes` column.
        check(
            "inquiries_free_text_len_chk",
            sql`coalesce(length(${t.interestNote}), 0) <= 4000 and coalesce(length(${t.reviewNotes}), 0) <= 4000 and coalesce(length(${t.declineReason}), 0) <= 500 and coalesce(length(${t.derivedTypeRationale}), 0) <= 500 and coalesce(length(${t.howHeard}), 0) <= 200 and coalesce(length(${t.baptismTradition}), 0) <= 200`,
        ),
        check(
            "inquiries_no_self_duplicate_chk",
            sql`${t.duplicateOfId} is null or ${t.duplicateOfId} <> ${t.id}`,
        ),
        // A fingerprint without its salt date is uninterpretable.
        check(
            "inquiries_fingerprint_salt_chk",
            sql`(${t.submitterFingerprint} is null) = (${t.fingerprintSaltDate} is null)`,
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
    duplicateOf: one(inquiries, {
        fields: [inquiries.duplicateOfId],
        references: [inquiries.id],
        relationName: "duplicateOf",
    }),
}))
