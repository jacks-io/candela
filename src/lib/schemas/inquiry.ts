import { z } from "zod"

/**
 * The public inquiry — one schema, meant for two consumers.
 *
 * This module must stay free of any server-only or browser-only import so it
 * can cross the boundary: the form's submit path validates with it today, and
 * the `submitInquiry` server function will validate with the same object in
 * Wave 3. Client and server then cannot disagree about what a valid inquiry is.
 *
 * ── What this schema deliberately does NOT contain ──────────────────────────
 *
 * `type` — catechumen / candidate / confirmation_candidate. `catechumen` means
 * *unbaptized*, and that is a determination from evidence, not a
 * self-declaration. The form asks plain-language questions; the director sets
 * the canonical type after the conversation, with a recorded rationale. Any
 * code path that maps these answers to a `type` automatically re-creates the
 * silent-defaulting bug on a public, unauthenticated surface — which is
 * materially worse than the CSV importer, because nobody reviews it.
 *
 * `denomination` as a structured field — special-category data, and in some
 * families recording that someone is leaving another religious community is
 * genuinely dangerous information. Q3 captures the same thing as free text,
 * framed as a memory aid rather than a classification. Never add a dropdown.
 *
 * `dateOfBirth` — not needed to have a first conversation. `isAdult` is a
 * binary, with guardian fields on the minor branch.
 *
 * Anything server-derived — parishId, cohort, stage, status. A public payload
 * that carries a parishId is a public payload an attacker can retarget.
 */

export const BAPTIZED_ANSWERS = ["yes", "no", "unsure"] as const
export const BAPTISM_PLACES = ["catholic", "other_christian", "unsure"] as const
export const YES_NO = ["yes", "no"] as const
export const MASS_BEFORE_ANSWERS = ["yes", "no", "unsure"] as const

/**
 * Every user-facing validation string, verbatim from the copy deck.
 *
 * The rules these follow: name what happened, name what to do, never blame,
 * never say "invalid". Never ship "This field is required", "Please enter a
 * valid email address", "Oops!", or anything with an exclamation mark.
 */
export const INQUIRY_ERRORS = {
    firstName: "We need a first name to know who we're writing back to.",
    lastName: "And a last name, so we don't mix you up with someone else.",
    contact:
        "We need one way to reach you — an email address or a phone number, whichever you prefer.",
    email: "That email address looks like it might have a typo. Worth a second look.",
    phone: "We couldn't read that as a phone number. Digits are fine — no particular format needed.",
    baptized:
        "One more thing: whether you've been baptized. “I'm not sure” is a real answer here and a very common one.",
    baptismPlace:
        "And whether that was a Catholic church. “I'm not sure which” is a real answer here too.",
    isAdult:
        "Let us know whether you're 18 or older — the group looks a little different for someone younger.",
    guardianName:
        "For someone under 18 we need a parent or guardian's name as well.",
    guardianContact:
        "And a way to reach them — an email address or a phone number.",
    consent:
        "We need your go-ahead before the parish staff can hold on to this.",
    tooLong:
        "That's longer than this box can hold. Send us the short version and tell the rest to the person who calls — they'd rather hear it anyway.",
    summaryHeading: "A couple of things to fix before this can send:",
} as const

const MESSAGE_MAX = 2000
const TEXT_MAX = 500

/**
 * Permissive on purpose. A stranger typing their own contact details must not
 * be corrected: one `@` with something either side and a `.` in the domain is
 * the whole test. No RFC regex, no MX check, no "did you mean gmail.com?".
 */
function looksLikeEmail(value: string): boolean {
    const parts = value.split("@")
    if (parts.length !== 2) return false
    const [local, domain] = parts
    return local.length > 0 && domain.includes(".") && !domain.startsWith(".")
}

/** `(555) 123 4567 ext 2` passes. `+44 20 7946 0958` passes. */
function looksLikePhone(value: string): boolean {
    const digits = value.replace(/\D/g, "")
    if (value.trim().startsWith("+"))
        return digits.length >= 7 && digits.length <= 15
    return digits.length >= 10 && digits.length <= 11
}

/**
 * Names are never character-restricted. Apostrophes, hyphens, accents,
 * non-Latin scripts and single-word legal names all pass.
 */
const inquiryObject = z.object({
    // ── Core ──
    firstName: z.string(),
    lastName: z.string(),
    email: z.string(),
    phone: z.string(),
    baptized: z.string(),
    baptismPlace: z.string(),
    baptismDetails: z.string(),
    noCertificate: z.boolean(),
    message: z.string(),
    isAdult: z.string(),
    guardianName: z.string(),
    guardianContact: z.string(),
    guardianRelationship: z.string(),
    consent: z.boolean(),

    // ── Optional section ──
    preferredName: z.string(),
    city: z.string(),
    language: z.string(),
    contactTime: z.string(),
    heardFrom: z.string(),
    massBefore: z.string(),
    churchBackground: z.string(),
})

export const inquirySchema = inquiryObject.superRefine((v, ctx) => {
    const fail = (path: string, message: string) =>
        ctx.addIssue({ code: "custom", path: [path], message })

    if (!v.firstName.trim()) fail("firstName", INQUIRY_ERRORS.firstName)
    if (!v.lastName.trim()) fail("lastName", INQUIRY_ERRORS.lastName)

    // Email OR phone — validated as a GROUP, announced once, attached to the
    // fieldset rather than duplicated under both inputs. Requiring email would
    // exclude older inquirers who would much rather get a call.
    const email = v.email.trim()
    const phone = v.phone.trim()
    if (!email && !phone) fail("contactGroup", INQUIRY_ERRORS.contact)
    if (email && !looksLikeEmail(email)) fail("email", INQUIRY_ERRORS.email)
    if (phone && !looksLikePhone(phone)) fail("phone", INQUIRY_ERRORS.phone)

    if (
        !BAPTIZED_ANSWERS.includes(
            v.baptized as (typeof BAPTIZED_ANSWERS)[number],
        )
    ) {
        fail("baptized", INQUIRY_ERRORS.baptized)
    }

    // Conditional core: required *when shown*, and only then. If the answer is
    // "No" there are no follow-up questions at all — the person with the least
    // religious background gets the least interrogation.
    if (
        v.baptized === "yes" &&
        !BAPTISM_PLACES.includes(
            v.baptismPlace as (typeof BAPTISM_PLACES)[number],
        )
    ) {
        fail("baptismPlace", INQUIRY_ERRORS.baptismPlace)
    }

    if (!YES_NO.includes(v.isAdult as (typeof YES_NO)[number])) {
        fail("isAdult", INQUIRY_ERRORS.isAdult)
    }
    if (v.isAdult === "no") {
        if (!v.guardianName.trim())
            fail("guardianName", INQUIRY_ERRORS.guardianName)
        if (!v.guardianContact.trim())
            fail("guardianContact", INQUIRY_ERRORS.guardianContact)
    }

    if (!v.consent) fail("consent", INQUIRY_ERRORS.consent)

    if (v.message.length > MESSAGE_MAX) fail("message", INQUIRY_ERRORS.tooLong)
    if (v.baptismDetails.length > TEXT_MAX)
        fail("baptismDetails", INQUIRY_ERRORS.tooLong)
    if (v.churchBackground.length > TEXT_MAX)
        fail("churchBackground", INQUIRY_ERRORS.tooLong)
})

export type InquiryValues = z.infer<typeof inquiryObject>

/**
 * Keys that never reach `localStorage`.
 *
 * An explicit allow-list is derived from this rather than a deny-list, so a
 * field added later is not persisted by accident. The draft lives on a device
 * that may be a shared family phone.
 */
export const DRAFT_PERSIST_KEYS = [
    "firstName",
    "lastName",
    "email",
    "phone",
    "baptized",
    "baptismPlace",
    "baptismDetails",
    "noCertificate",
    "message",
    "isAdult",
    "guardianName",
    "guardianContact",
    "guardianRelationship",
    "preferredName",
    "city",
    "language",
    "contactTime",
    "heardFrom",
    "massBefore",
    "churchBackground",
] as const satisfies ReadonlyArray<keyof InquiryValues>

/** Consent is never restored from a draft — it must be given, not remembered. */
export const INQUIRY_DEFAULTS: InquiryValues = {
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    baptized: "",
    baptismPlace: "",
    baptismDetails: "",
    noCertificate: false,
    message: "",
    isAdult: "",
    guardianName: "",
    guardianContact: "",
    guardianRelationship: "",
    consent: false,
    preferredName: "",
    city: "",
    language: "",
    contactTime: "",
    heardFrom: "",
    massBefore: "",
    churchBackground: "",
}

/** Field name → first message. `contactGroup` is the email-or-phone group. */
export type InquiryErrors = Partial<Record<string, string>>

export function validateInquiry(values: InquiryValues): InquiryErrors {
    const result = inquirySchema.safeParse(values)
    if (result.success) return {}

    const errors: InquiryErrors = {}
    for (const issue of result.error.issues) {
        const key = String(issue.path[0] ?? "")
        if (key && !errors[key]) errors[key] = issue.message
    }
    return errors
}

/**
 * The order the error summary lists problems in, and the order focus moves in.
 * Matches the reading order of the form so "the first thing that needs fixing"
 * means the same to the summary and to the eye.
 */
export const INQUIRY_FIELD_ORDER = [
    "firstName",
    "lastName",
    "contactGroup",
    "email",
    "phone",
    "baptized",
    "baptismPlace",
    "isAdult",
    "guardianName",
    "guardianContact",
    "message",
    "baptismDetails",
    "churchBackground",
    "consent",
] as const

/** Short, human labels for the error summary links. */
export const INQUIRY_FIELD_LABELS: Record<string, string> = {
    firstName: "First name",
    lastName: "Last name",
    contactGroup: "How to reach you",
    email: "Email",
    phone: "Phone",
    baptized: "Have you been baptized?",
    baptismPlace: "Where you were baptized",
    isAdult: "Whether you're 18 or older",
    guardianName: "Parent or guardian's name",
    guardianContact: "How to reach your parent or guardian",
    message: "Anything you'd like us to know",
    baptismDetails: "What you remember about your baptism",
    churchBackground: "Your church background",
    consent: "Your go-ahead",
}
