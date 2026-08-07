import type { InferSelectModel } from "drizzle-orm"
import type {
    attendance,
    cohorts,
    parishes,
    participants,
    profiles,
    sacramentsReceived,
    sessions,
    sponsors,
    stages,
    stageTransitions,
} from "@/db/schema"

// Base types inferred from Drizzle schema
export type Cohort = InferSelectModel<typeof cohorts>
export type Parish = InferSelectModel<typeof parishes>
export type Profile = InferSelectModel<typeof profiles>
export type Stage = InferSelectModel<typeof stages>
export type Participant = InferSelectModel<typeof participants>
export type Sponsor = InferSelectModel<typeof sponsors>
export type SacramentReceived = InferSelectModel<typeof sacramentsReceived>
export type Session = InferSelectModel<typeof sessions>
export type Attendance = InferSelectModel<typeof attendance>
export type StageTransition = InferSelectModel<typeof stageTransitions>

// Joined/enriched types for UI
export type ParticipantWithRelations = Participant & {
    currentStage: Stage
    sponsor: Sponsor | null
    createdByName?: string | null
}

export type SessionWithRelations = Session & {
    catechist: Profile | null
    attendanceCount?: number
    createdByName?: string | null
}

export type AttendanceWithParticipant = Attendance & {
    participant: Participant
}

export type StageTransitionWithDetails = StageTransition & {
    fromStage: Stage | null
    toStage: Stage
    recordedByProfile: Profile
}

// Form input types (omit generated fields)
export type ParticipantInput = Omit<
    Participant,
    "id" | "createdAt" | "updatedAt"
>

export type SponsorInput = Omit<Sponsor, "id" | "createdAt" | "updatedAt">

export type SessionInput = Omit<Session, "id" | "createdAt" | "updatedAt">

// Enum value arrays for forms/filters
export const PARTICIPANT_TYPES = [
    "catechumen",
    "candidate",
    "confirmation_candidate",
] as const
export const PARTICIPANT_STATUSES = [
    "active",
    "inactive",
    "withdrawn",
    "completed",
    "pending",
] as const
export const ATTENDANCE_STATUSES = [
    "present",
    "absent",
    "excused",
    "unmarked",
] as const
export const SACRAMENT_TYPES = [
    "baptism",
    "confirmation",
    "eucharist",
    "confession",
] as const
export const USER_ROLES = [
    "director",
    "coordinator",
    "catechist",
    "readonly",
] as const

// Stage tracks
export const STAGE_TRACKS = ["ocia", "confirmation"] as const
export type StageTrack = (typeof STAGE_TRACKS)[number]

export function getTrackForType(type: Participant["type"]): StageTrack {
    return type === "confirmation_candidate" ? "confirmation" : "ocia"
}

export const PARTICIPANT_TYPE_LABELS: Record<
    (typeof PARTICIPANT_TYPES)[number],
    string
> = {
    catechumen: "Catechumen (unbaptized)",
    candidate: "Candidate (baptized non-Catholic)",
    confirmation_candidate: "Confirmation Candidate (baptized Catholic)",
}

export const PARTICIPANT_TYPE_SHORT_LABELS: Record<
    (typeof PARTICIPANT_TYPES)[number],
    string
> = {
    catechumen: "Catechumen",
    candidate: "Candidate",
    confirmation_candidate: "Confirmation",
}

export const MARRIAGE_STATUSES = [
    "single",
    "married_catholic",
    "married_civil",
    "divorced",
    "widowed",
    "annulled",
    "convalidation_needed",
] as const

export const MARRIAGE_STATUS_LABELS: Record<
    (typeof MARRIAGE_STATUSES)[number],
    string
> = {
    single: "Single",
    married_catholic: "Married (Catholic)",
    married_civil: "Married (Civil)",
    divorced: "Divorced",
    widowed: "Widowed",
    annulled: "Annulled",
    convalidation_needed: "Convalidation Needed",
}
