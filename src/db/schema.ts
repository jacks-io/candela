import { relations } from "drizzle-orm"
import {
    boolean,
    date,
    integer,
    pgTable,
    text,
    timestamp,
    uuid,
} from "drizzle-orm/pg-core"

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

export const cohorts = pgTable("cohorts", {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    parishId: uuid("parish_id")
        .notNull()
        .references(() => parishes.id),
    createdAt: timestamp("created_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
})

export const cohortsRelations = relations(cohorts, ({ one }) => ({
    parish: one(parishes, {
        fields: [cohorts.parishId],
        references: [parishes.id],
    }),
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
