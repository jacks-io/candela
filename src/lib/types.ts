import type { InferSelectModel } from "drizzle-orm"
import type {
    attendance,
    cohorts,
    inquiries,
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
export type Inquiry = InferSelectModel<typeof inquiries>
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

// ============================================================================
// Inquiries — public sign-up intake queue
// ----------------------------------------------------------------------------
// These arrays are derived from the pgEnums in src/db/schema.ts, so they are
// UI convenience, not the source of truth. Unlike every other array in this
// file, the database will reject a value that is not in the enum.
// ============================================================================

export type InquiryWithRelations = Inquiry & {
    cohort: Cohort
    reviewer?: Profile | null
    promoter?: Profile | null
    promotedParticipant?: Participant | null
}

/** Everything a public submission may set. Everything else is server-derived. */
export type InquirySubmission = Pick<
    Inquiry,
    | "firstName"
    | "lastName"
    | "preferredName"
    | "email"
    | "phone"
    | "preferredContact"
    | "postalCode"
    | "isAdult"
    | "guardianName"
    | "guardianEmail"
    | "guardianPhone"
    | "baptismStatus"
    | "baptismTradition"
    | "raisedCatholic"
    | "receivedCommunion"
    | "beenConfirmed"
    | "hasBaptismRecord"
    | "interestNote"
    | "howHeard"
    | "locale"
    | "consentContact"
>

export const INQUIRY_STATUSES = [
    "new",
    "contacted",
    "admitted",
    "referred",
    "held",
    "withdrawn",
    "duplicate",
    "spam",
    "declined",
] as const
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number]

/**
 * The statuses a queue view offers as actions. `declined` is a rare
 * director-only exception and is deliberately not in the default action set:
 * this is an intake queue, and the Church does not reject inquirers.
 */
export const INQUIRY_OUTCOMES = [
    "contacted",
    "admitted",
    "referred",
    "held",
] as const

export const INQUIRY_STATUS_LABELS: Record<InquiryStatus, string> = {
    new: "New",
    contacted: "Contacted",
    admitted: "Admitted",
    referred: "Referred",
    held: "On hold",
    withdrawn: "Stepped back",
    duplicate: "Duplicate",
    spam: "Spam",
    declined: "Declined",
}

export const INQUIRY_SOURCES = ["public_web", "staff_entry", "import"] as const
export type InquirySource = (typeof INQUIRY_SOURCES)[number]

export const TRI_STATES = ["yes", "no", "unsure"] as const
export type TriState = (typeof TRI_STATES)[number]

export const TRI_STATE_LABELS: Record<TriState, string> = {
    yes: "Yes",
    no: "No",
    unsure: "I'm not sure",
}

export const CONTACT_METHODS = ["email", "phone", "text_message"] as const
export type ContactMethod = (typeof CONTACT_METHODS)[number]

export const CONTACT_METHOD_LABELS: Record<ContactMethod, string> = {
    email: "Email",
    phone: "Phone call",
    text_message: "Text message",
}

export const COHORT_ENROLLMENT_STATES = ["draft", "open", "closed"] as const
export type CohortEnrollmentState = (typeof COHORT_ENROLLMENT_STATES)[number]

export const COHORT_ENROLLMENT_STATE_LABELS: Record<
    CohortEnrollmentState,
    string
> = {
    draft: "Draft — not published",
    open: "Open for sign-ups",
    closed: "Closed to sign-ups",
}

/**
 * Whether a cohort is currently accepting public sign-ups. Mirrors the
 * server-side resolution query exactly; it is NOT a substitute for it. The
 * public route resolves its target cohort in SQL with no client input, and
 * never falls back to the active cohort — the inversion of the PRIV-1
 * fail-open pattern in useParticipants.
 */
export function isCohortAcceptingSignups(
    cohort: Pick<
        Cohort,
        "enrollmentState" | "signupOpensAt" | "signupClosesAt"
    >,
    now: Date = new Date(),
): boolean {
    if (cohort.enrollmentState !== "open") return false
    if (cohort.signupOpensAt && new Date(cohort.signupOpensAt) > now)
        return false
    if (cohort.signupClosesAt && new Date(cohort.signupClosesAt) <= now)
        return false
    return true
}
