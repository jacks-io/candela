import { beforeAll, describe, expect, it } from "vitest"
import {
    DWELL_FLOOR_MS,
    issueFormToken,
    submitterFingerprint,
    userAgentFamily,
    verifyFormToken,
} from "./inquiry-abuse"

beforeAll(() => {
    process.env.INQUIRY_HASH_PEPPER =
        process.env.INQUIRY_HASH_PEPPER ??
        "test-pepper-that-is-long-enough-to-pass-the-length-guard"
})

describe("form token", () => {
    it("round-trips once the dwell floor has passed", () => {
        const issuedAt = 1_000_000
        const { formToken } = issueFormToken(issuedAt)
        const result = verifyFormToken(formToken, issuedAt + DWELL_FLOOR_MS)
        expect(result.ok).toBe(true)
        if (result.ok) {
            expect(result.submissionToken).toMatch(/^[0-9a-f-]{36}$/)
            expect(result.dwellMs).toBe(DWELL_FLOOR_MS)
        }
    })

    it("rejects a submission faster than a human reads the question", () => {
        const issuedAt = 1_000_000
        const { formToken } = issueFormToken(issuedAt)
        const result = verifyFormToken(formToken, issuedAt + DWELL_FLOOR_MS - 1)
        expect(result).toEqual({ ok: false, reason: "too_fast" })
    })

    it("puts NO ceiling on the dwell time — a slow fill is a careful human", () => {
        const issuedAt = 1_000_000
        const { formToken } = issueFormToken(issuedAt)
        const aWeekLater = issuedAt + 7 * 24 * 60 * 60 * 1000
        expect(verifyFormToken(formToken, aWeekLater).ok).toBe(true)
    })

    it("rejects a forged clock", () => {
        const { formToken } = issueFormToken(1_000_000)
        const [version, payload, signature] = formToken.split(".")
        const forged = Buffer.from(
            JSON.stringify({ t: 0, n: "11111111-1111-4111-8111-111111111111" }),
        ).toString("base64url")
        expect(forged).not.toBe(payload)
        expect(
            verifyFormToken(`${version}.${forged}.${signature}`, 2_000_000),
        ).toEqual({ ok: false, reason: "bad_signature" })
    })

    it("rejects garbage without throwing", () => {
        for (const bad of [
            "",
            "nonsense",
            "v1.a",
            "v2.a.b",
            "v1..",
            "v1.a.b",
        ]) {
            expect(verifyFormToken(bad, Date.now()).ok).toBe(false)
        }
    })

    it("mints a distinct submission id per render", () => {
        const a = verifyFormToken(issueFormToken(1).formToken, 1 + 10_000)
        const b = verifyFormToken(issueFormToken(1).formToken, 1 + 10_000)
        expect(a.ok && b.ok && a.submissionToken !== b.submissionToken).toBe(
            true,
        )
    })
})

describe("submitter fingerprint", () => {
    const day = new Date("2026-08-08T12:00:00Z")

    it("is stable for the same visitor on the same day", () => {
        const a = submitterFingerprint("203.0.113.7", "Mozilla/5.0", day)
        const b = submitterFingerprint("203.0.113.7", "Mozilla/5.0", day)
        expect(a).toEqual(b)
        expect(a.saltDate).toBe("2026-08-08")
        expect(a.hex).toMatch(/^[0-9a-f]{32}$/)
    })

    it("does not contain the address it was derived from", () => {
        const { hex } = submitterFingerprint("203.0.113.7", "Mozilla/5.0", day)
        expect(hex).not.toContain("203")
        expect(Buffer.from(hex, "hex").toString("utf8")).not.toContain("113")
    })

    it("becomes uncorrelatable the next day", () => {
        const today = submitterFingerprint("203.0.113.7", "Mozilla/5.0", day)
        const tomorrow = submitterFingerprint(
            "203.0.113.7",
            "Mozilla/5.0",
            new Date("2026-08-09T12:00:00Z"),
        )
        expect(today.hex).not.toBe(tomorrow.hex)
    })

    it("separates its inputs so adjacent values cannot collide", () => {
        const a = submitterFingerprint("1.2.3.4", "5Mozilla", day)
        const b = submitterFingerprint("1.2.3.45", "Mozilla", day)
        expect(a.hex).not.toBe(b.hex)
    })
})

describe("userAgentFamily", () => {
    it("stays coarse — the full UA is a fingerprint in its own right", () => {
        expect(userAgentFamily(undefined)).toBe("unknown")
        expect(userAgentFamily("Googlebot/2.1")).toBe("bot")
        expect(
            userAgentFamily("Mozilla/5.0 (Macintosh) Chrome/140 Safari/537"),
        ).toBe("chrome")
        expect(
            userAgentFamily("Mozilla/5.0 (iPhone) Version/17 Safari/605"),
        ).toBe("safari")
    })
})
