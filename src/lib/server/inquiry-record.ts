/**
 * Form answers → `submit_inquiry()` arguments.
 *
 * Pure. No environment, no Supabase, no request. It is in `src/lib/server/`
 * because nothing on the client has any business knowing the column names, and
 * it is *not* marked server-only because being pure is what makes it testable
 * (`inquiry-record.test.ts`).
 *
 * ── The rule this file exists to keep ───────────────────────────────────────
 *
 * It maps. It never DERIVES. Nothing here looks at the baptism answers and
 * concludes `catechumen`, `candidate` or `confirmation_candidate`. `catechumen`
 * means *unbaptized* — a canonical determination from evidence, made by a
 * director at review with a recorded rationale, never by a stranger ticking a
 * radio button and never by this function (BACKLOG DOM-3, README.md §D3). The
 * raw answers go in; `derived_type` stays NULL.
 *
 * Likewise absent: `parish_id`, `cohort_id`, `status`, `source`,
 * `consent_contact`. All five are decided inside the SQL function, from the
 * enrollment-open cohort and from literals. A public payload that carries a
 * `parish_id` is a public payload an attacker can retarget (SEC-7).
 */

import {
    INQUIRY_MAX,
    type InquiryValues,
    PRIVACY_NOTICE_VERSION,
} from "@/lib/schemas/inquiry"

type TriState = "yes" | "no" | "unsure"

export type SubmitInquiryArgs = {
    p_submission_token: string
    p_first_name: string
    p_last_name: string
    p_preferred_name: string | null
    p_email: string | null
    p_phone: string | null
    p_preferred_contact: "email" | "phone"
    p_is_adult: boolean
    p_guardian_name: string | null
    p_guardian_email: string | null
    p_guardian_phone: string | null
    p_baptism_status: TriState
    p_baptism_tradition: string | null
    p_raised_catholic: TriState | null
    p_has_baptism_record: TriState | null
    p_interest_note: string | null
    p_how_heard: string | null
    p_privacy_notice_version: string
    p_fingerprint_hex: string | null
    p_fingerprint_salt_date: string | null
    p_time_to_submit_ms: number | null
}

function clean(value: string | undefined): string | null {
    const trimmed = (value ?? "").trim()
    return trimmed.length > 0 ? trimmed : null
}

/**
 * The optional answers the table has no column for.
 *
 * `inquiries` was designed to the minimum a first conversation needs, and the
 * form asks a handful of things beyond it. Dropping them silently is not an
 * option — someone typed "evenings after 7" and a director who calls at 10am
 * has been let down by us, not by them. They are appended to `interest_note`,
 * which is free text a human reads, labelled so it reads as a list rather than
 * as prose the inquirer wrote.
 *
 * Follow-up worth doing properly: real columns for language and contact-time.
 */
const APPENDIX: ReadonlyArray<[keyof InquiryValues, string]> = [
    ["city", "Town or neighborhood"],
    ["language", "Language they'd prefer"],
    ["contactTime", "Best time to reach them"],
    ["guardianRelationship", "Guardian's relationship"],
    ["churchBackground", "Church background"],
]

const MASS_BEFORE_LABEL: Record<string, string> = {
    yes: "Yes",
    no: "No",
    unsure: "Not sure",
}

function buildInterestNote(v: InquiryValues): string | null {
    const lines: Array<string> = []

    for (const [key, label] of APPENDIX) {
        const value = clean(String(v[key] ?? ""))
        if (value) lines.push(`${label}: ${value}`)
    }
    const mass = MASS_BEFORE_LABEL[v.massBefore]
    if (mass) lines.push(`Been to Mass here before: ${mass}`)

    const message = clean(v.message)
    const parts = [
        message,
        lines.length > 0 ? `— Also told us —\n${lines.join("\n")}` : null,
    ].filter((part): part is string => part !== null)
    if (parts.length === 0) return null

    // The component caps make this unreachable; it is here so a future field
    // added to APPENDIX cannot turn a submission into a CHECK violation.
    return parts.join("\n\n").slice(0, INQUIRY_MAX.interestNote)
}

/** `catholic | other_christian | unsure` → the tri-state the director reads. */
function baptismWasCatholic(v: InquiryValues): TriState | null {
    if (v.baptized !== "yes") return null
    switch (v.baptismPlace) {
        case "catholic":
            return "yes"
        case "other_christian":
            return "no"
        case "unsure":
            return "unsure"
        default:
            return null
    }
}

export function buildInquiryRecord(
    v: InquiryValues,
    envelope: {
        submissionToken: string
        fingerprintHex: string | null
        fingerprintSaltDate: string | null
        timeToSubmitMs: number | null
    },
): SubmitInquiryArgs {
    const email = clean(v.email)?.toLowerCase() ?? null
    const phone = clean(v.phone)
    const guardianContact = clean(v.guardianContact)
    const guardianIsEmail = guardianContact?.includes("@") ?? false

    return {
        p_submission_token: envelope.submissionToken,
        p_first_name: v.firstName.trim(),
        p_last_name: v.lastName.trim(),
        p_preferred_name: clean(v.preferredName),
        p_email: email,
        p_phone: phone,
        // Derived from what they actually gave us, not from a field they were
        // never shown. Email wins because the form says so in as many words.
        p_preferred_contact: email ? "email" : "phone",
        p_is_adult: v.isAdult !== "no",
        p_guardian_name: clean(v.guardianName),
        p_guardian_email: guardianIsEmail
            ? (guardianContact?.toLowerCase() ?? null)
            : null,
        p_guardian_phone: guardianIsEmail ? null : guardianContact,
        p_baptism_status: (v.baptized || "unsure") as TriState,
        // "Anything you remember about it?" — a church name, a town, a year.
        // Free text on purpose: a denomination dropdown is Art. 9 data in a
        // shape that invites reporting on it.
        p_baptism_tradition: clean(v.baptismDetails),
        // NOTE — column naming. `raised_catholic` is the tri-state
        // `promote_inquiry()` already reads as "was the baptism Catholic?"
        // (drizzle/0005: `baptism_status='yes' AND raised_catholic<>'yes'` is
        // what carries `baptism_tradition` into `denomination_of_origin`). The
        // form asks exactly that question, so this is the column that makes
        // promotion correct. The name is a poor fit for the meaning and is
        // worth a rename; storing the answer somewhere else would be worse.
        p_raised_catholic: baptismWasCatholic(v),
        // Ticking the box is a positive "no". Leaving it unticked is silence,
        // not a yes — a stranger who never opened the section has not told us
        // they can produce a certificate.
        p_has_baptism_record: v.noCertificate ? "no" : null,
        p_interest_note: buildInterestNote(v),
        p_how_heard: clean(v.heardFrom),
        p_privacy_notice_version: PRIVACY_NOTICE_VERSION,
        p_fingerprint_hex: envelope.fingerprintHex,
        p_fingerprint_salt_date: envelope.fingerprintSaltDate,
        p_time_to_submit_ms: envelope.timeToSubmitMs,
    }
}
