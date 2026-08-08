import "@tanstack/react-start/server-only"
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto"

/**
 * The abuse controls for the one endpoint in this application that cannot
 * authenticate its caller.
 *
 * `submitInquiry` is anonymous by necessity: the whole point is that a stranger
 * who has never heard of us can reach the parish. There is no identity to
 * check, so it is protected by layers instead — a honeypot, a signed dwell
 * token, and a per-fingerprint rate limit enforced inside the SQL function.
 * None of them is strong alone; each costs an attacker something different.
 *
 * Two things this module deliberately does NOT do:
 *
 *   1. **It never stores or logs a raw IP address.** An IP is personal data
 *      (GDPR Rec. 30, *Breyer* C-582/14) and it would sit in the same row as
 *      `baptism_tradition`, which is Art. 9 special-category. Equality on an
 *      opaque, daily-salted token is all that burst detection needs, and once
 *      the salt is 30 days gone (`purge_inquiries()`) the token is noise
 *      rather than pseudonymous data.
 *   2. **It puts no ceiling on the dwell time.** A three-second floor catches
 *      a script that POSTs the instant it parses the form. An upper bound
 *      would catch a careful person who read the page, thought about it, made
 *      a cup of tea and came back — which is exactly the person this form is
 *      for.
 */

/** Below this, nobody read the question. Above it, no opinion. */
export const DWELL_FLOOR_MS = 3000

const TOKEN_VERSION = "v1"

/**
 * Read lazily, never at module load. `supabase-admin.ts` documents why: a
 * module-load env read crashed the whole server bundle on a host where the
 * variable was scoped differently. Missing here is a hard failure — a form
 * token nobody can verify is a form token that accepts every bot.
 */
function pepper(): string {
    const value = process.env.INQUIRY_HASH_PEPPER
    if (!value || value.length < 32) {
        throw new Error(
            "inquiry-abuse: INQUIRY_HASH_PEPPER is missing or shorter than 32 characters. " +
                "It is the HMAC key for the form token and the submitter fingerprint; " +
                "generate one with `openssl rand -base64 48`. Server-only — never a VITE_ prefix.",
        )
    }
    return value
}

function sign(payload: string): string {
    return createHmac("sha256", pepper()).update(payload).digest("base64url")
}

function equal(a: string, b: string): boolean {
    const left = Buffer.from(a)
    const right = Buffer.from(b)
    if (left.length !== right.length) return false
    return timingSafeEqual(left, right)
}

export type IssuedFormToken = {
    /** Opaque to the client. Echoed back verbatim on submit. */
    formToken: string
    /** So the client can hold a too-eager submit until the floor is met. */
    dwellFloorMs: number
}

/**
 * Issued when the form renders, verified when it posts.
 *
 * The token carries the submission id as well as the clock, which means one
 * form render maps to exactly one `inquiries` row: a double POST replays onto
 * the same `submission_token` and the unique index absorbs it. The client
 * never mints that id, so a retry after a dropped connection is idempotent
 * rather than a second inquiry.
 *
 * Minting a fresh token per row is of course possible for an attacker — it is
 * one more request. That is the rate limiter's job, not this token's.
 */
export function issueFormToken(now: number = Date.now()): IssuedFormToken {
    const payload = Buffer.from(
        JSON.stringify({ t: now, n: randomUUID() }),
    ).toString("base64url")
    return {
        formToken: `${TOKEN_VERSION}.${payload}.${sign(payload)}`,
        dwellFloorMs: DWELL_FLOOR_MS,
    }
}

export type VerifiedFormToken =
    | { ok: true; submissionToken: string; dwellMs: number }
    | { ok: false; reason: "malformed" | "bad_signature" | "too_fast" }

export function verifyFormToken(
    token: string,
    now: number = Date.now(),
): VerifiedFormToken {
    const parts = token.split(".")
    if (parts.length !== 3 || parts[0] !== TOKEN_VERSION) {
        return { ok: false, reason: "malformed" }
    }
    const [, payload, signature] = parts

    if (!equal(signature, sign(payload))) {
        return { ok: false, reason: "bad_signature" }
    }

    let issuedAt: unknown
    let submissionToken: unknown
    try {
        const decoded = JSON.parse(
            Buffer.from(payload, "base64url").toString("utf8"),
        ) as { t?: unknown; n?: unknown }
        issuedAt = decoded.t
        submissionToken = decoded.n
    } catch {
        return { ok: false, reason: "malformed" }
    }

    if (typeof issuedAt !== "number" || typeof submissionToken !== "string") {
        return { ok: false, reason: "malformed" }
    }

    const dwellMs = now - issuedAt
    // A negative dwell means a clock moved, not that a human is fast.
    if (dwellMs < DWELL_FLOOR_MS) return { ok: false, reason: "too_fast" }

    return { ok: true, submissionToken, dwellMs }
}

export type SubmitterFingerprint = {
    /** Hex, 16 bytes. Cast to `bytea` inside `submit_inquiry()`. */
    hex: string
    /** `YYYY-MM-DD`, stored so the fingerprint stays interpretable. */
    saltDate: string
}

/**
 * A daily-salted HMAC of IP ‖ 0x1f ‖ user-agent.
 *
 * The salt is derived from the pepper and the UTC date rather than stored, so
 * there is no salt table to leak and no salt rotation job to forget. Yesterday
 * and today produce unlinkable values for the same visitor, which bounds how
 * far any correlation can reach to a single day — and after 30 days
 * `purge_inquiries()` nulls the pair entirely.
 */
export function submitterFingerprint(
    ip: string,
    userAgent: string,
    at: Date = new Date(),
): SubmitterFingerprint {
    const saltDate = at.toISOString().slice(0, 10)
    const dailySalt = createHmac("sha256", pepper())
        .update(`inquiry-fingerprint-salt:${saltDate}`)
        .digest()
    // The 0x1f unit separator below cannot occur in an IP or a UA header, so
    // "1.2.3.4" + "5Mozilla" and "1.2.3.45" + "Mozilla" cannot collide.
    const hex = createHmac("sha256", dailySalt)
        .update(`${ip}${userAgent}`)
        .digest("hex")
        // 16 bytes. Enough that collisions are not a concern at parish volume,
        // short enough that the stored value is plainly not a hash of anything
        // reversible.
        .slice(0, 32)
    return { hex, saltDate }
}

/**
 * Coarse user-agent family, for logs only. Never the full UA string: it is a
 * fingerprinting surface in its own right and it is not why we are here.
 */
export function userAgentFamily(userAgent: string | undefined): string {
    if (!userAgent) return "unknown"
    const ua = userAgent.toLowerCase()
    if (ua.includes("bot") || ua.includes("spider") || ua.includes("crawl"))
        return "bot"
    if (ua.includes("edg/")) return "edge"
    if (ua.includes("firefox")) return "firefox"
    if (ua.includes("chrome")) return "chrome"
    if (ua.includes("safari")) return "safari"
    return "other"
}
