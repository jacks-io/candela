import { describe, expect, it } from "vitest"
import {
    INQUIRY_DEFAULTS,
    INQUIRY_MAX,
    type InquiryValues,
    inquirySchema,
    inquirySubmissionSchema,
    PRIVACY_NOTICE_VERSION,
} from "@/lib/schemas/inquiry"
import { buildInquiryRecord } from "./inquiry-record"

const ENVELOPE = {
    submissionToken: "11111111-1111-4111-8111-111111111111",
    fingerprintHex: "abcdef0123456789abcdef0123456789",
    fingerprintSaltDate: "2026-08-08",
    timeToSubmitMs: 4200,
}

function values(overrides: Partial<InquiryValues> = {}): InquiryValues {
    return {
        ...INQUIRY_DEFAULTS,
        firstName: "Marianne",
        lastName: "Okafor",
        email: "marianne@example.com",
        baptized: "no",
        isAdult: "yes",
        consent: true,
        ...overrides,
    }
}

describe("buildInquiryRecord", () => {
    it("never derives a canonical type — DOM-3", () => {
        const record = buildInquiryRecord(
            values({ baptized: "yes", baptismPlace: "other_christian" }),
            ENVELOPE,
        )
        // The whole point: no key here decides catechumen / candidate /
        // confirmation_candidate. That is the director's call at review.
        expect(Object.keys(record)).not.toContain("p_derived_type")
        expect(JSON.stringify(record)).not.toContain("catechumen")
    })

    it("carries no tenancy — parish and cohort are derived in SQL (SEC-7)", () => {
        const record = buildInquiryRecord(values(), ENVELOPE)
        expect(Object.keys(record)).not.toContain("p_parish_id")
        expect(Object.keys(record)).not.toContain("p_cohort_id")
        expect(Object.keys(record)).not.toContain("p_status")
        expect(Object.keys(record)).not.toContain("p_consent_contact")
    })

    it("maps the three baptism-place answers onto the tri-state", () => {
        const place = (p: string) =>
            buildInquiryRecord(
                values({ baptized: "yes", baptismPlace: p }),
                ENVELOPE,
            ).p_raised_catholic

        expect(place("catholic")).toBe("yes")
        expect(place("other_christian")).toBe("no")
        expect(place("unsure")).toBe("unsure")
    })

    it("leaves the baptism follow-ups null when the answer was no", () => {
        const record = buildInquiryRecord(values({ baptized: "no" }), ENVELOPE)
        expect(record.p_baptism_status).toBe("no")
        expect(record.p_raised_catholic).toBeNull()
        expect(record.p_baptism_tradition).toBeNull()
    })

    it("treats an unticked certificate box as silence, not a yes", () => {
        expect(
            buildInquiryRecord(values({ noCertificate: false }), ENVELOPE)
                .p_has_baptism_record,
        ).toBeNull()
        expect(
            buildInquiryRecord(values({ noCertificate: true }), ENVELOPE)
                .p_has_baptism_record,
        ).toBe("no")
    })

    it("splits a guardian contact into the email or the phone column", () => {
        const withEmail = buildInquiryRecord(
            values({
                isAdult: "no",
                guardianName: "Ada Okafor",
                guardianContact: "Ada@Example.com",
            }),
            ENVELOPE,
        )
        expect(withEmail.p_is_adult).toBe(false)
        expect(withEmail.p_guardian_email).toBe("ada@example.com")
        expect(withEmail.p_guardian_phone).toBeNull()

        const withPhone = buildInquiryRecord(
            values({
                isAdult: "no",
                guardianName: "Ada Okafor",
                guardianContact: "(360) 555-0134",
            }),
            ENVELOPE,
        )
        expect(withPhone.p_guardian_phone).toBe("(360) 555-0134")
        expect(withPhone.p_guardian_email).toBeNull()
    })

    it("keeps every optional answer the table has no column for", () => {
        const record = buildInquiryRecord(
            values({
                message: "I'm nervous about this.",
                city: "Tumwater",
                language: "Spanish",
                contactTime: "Evenings after 7",
                massBefore: "unsure",
                churchBackground: "Raised Lutheran.",
            }),
            ENVELOPE,
        )
        const note = record.p_interest_note ?? ""
        expect(note).toContain("I'm nervous about this.")
        expect(note).toContain("Tumwater")
        expect(note).toContain("Spanish")
        expect(note).toContain("Evenings after 7")
        expect(note).toContain("Not sure")
        expect(note).toContain("Raised Lutheran.")
    })

    it("stays inside the interest_note CHECK at maximum input", () => {
        const record = buildInquiryRecord(
            values({
                message: "m".repeat(INQUIRY_MAX.message),
                churchBackground: "b".repeat(INQUIRY_MAX.churchBackground),
                city: "c".repeat(INQUIRY_MAX.shortAnswer),
                language: "l".repeat(INQUIRY_MAX.shortAnswer),
                contactTime: "t".repeat(INQUIRY_MAX.shortAnswer),
                guardianRelationship: "g".repeat(INQUIRY_MAX.shortAnswer),
                massBefore: "yes",
            }),
            ENVELOPE,
        )
        expect((record.p_interest_note ?? "").length).toBeLessThanOrEqual(
            INQUIRY_MAX.interestNote,
        )
    })

    it("stamps the privacy notice version server-side", () => {
        expect(
            buildInquiryRecord(values(), ENVELOPE).p_privacy_notice_version,
        ).toBe(PRIVACY_NOTICE_VERSION)
        expect(PRIVACY_NOTICE_VERSION.length).toBeLessThanOrEqual(32)
    })
})

describe("inquiry schema", () => {
    it("accepts a phone-only inquirer — requiring email excludes people", () => {
        expect(
            inquirySchema.safeParse(values({ email: "", phone: "3605550134" }))
                .success,
        ).toBe(true)
    })

    it("rejects an inquirer with no way to reach them", () => {
        expect(
            inquirySchema.safeParse(values({ email: "", phone: "" })).success,
        ).toBe(false)
    })

    it("rejects an email the database CHECK would reject", () => {
        // `a@b.c` passes a naive "has an @ and a dot" test and violates
        // inquiries_email_shape_chk, which wants two characters after the dot.
        expect(
            inquirySchema.safeParse(values({ email: "a@b.c" })).success,
        ).toBe(false)
        expect(
            inquirySchema.safeParse(values({ email: "a@b.co" })).success,
        ).toBe(true)
    })

    it("requires consent", () => {
        expect(
            inquirySchema.safeParse(values({ consent: false })).success,
        ).toBe(false)
    })

    it("requires a guardian for a minor — PRIV-2", () => {
        expect(inquirySchema.safeParse(values({ isAdult: "no" })).success).toBe(
            false,
        )
        expect(
            inquirySchema.safeParse(
                values({
                    isAdult: "no",
                    guardianName: "Ada",
                    guardianContact: "ada@example.com",
                }),
            ).success,
        ).toBe(true)
    })

    it("enforces the length caps the database enforces", () => {
        expect(
            inquirySchema.safeParse(
                values({ firstName: "x".repeat(INQUIRY_MAX.name + 1) }),
            ).success,
        ).toBe(false)
        expect(
            inquirySchema.safeParse(
                values({
                    baptized: "yes",
                    baptismPlace: "catholic",
                    baptismDetails: "x".repeat(INQUIRY_MAX.baptismDetails + 1),
                }),
            ).success,
        ).toBe(false)
    })

    it("shares one definition of valid with the wire schema", () => {
        const envelope = { formToken: "v1.a.b", website: "" }
        expect(
            inquirySubmissionSchema.safeParse({ ...values(), ...envelope })
                .success,
        ).toBe(true)
        // A filled honeypot must NOT fail validation: a distinguishable
        // rejection teaches a bot which control caught it. The handler accepts
        // and discards instead.
        expect(
            inquirySubmissionSchema.safeParse({
                ...values(),
                ...envelope,
                website: "http://spam.example",
            }).success,
        ).toBe(true)
        expect(
            inquirySubmissionSchema.safeParse({
                ...values({ consent: false }),
                ...envelope,
            }).success,
        ).toBe(false)
    })
})
