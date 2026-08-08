import { createServerFn } from "@tanstack/react-start"
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server"
import { inquirySubmissionSchema } from "@/lib/schemas/inquiry"
import {
    issueFormToken,
    submitterFingerprint,
    userAgentFamily,
    verifyFormToken,
} from "@/lib/server/inquiry-abuse"
import { notifyInquiry } from "@/lib/server/inquiry-notify"
import { buildInquiryRecord } from "@/lib/server/inquiry-record"
import { callSubmitInquiry } from "@/lib/server/inquiry-write"

/**
 * The public sign-up write path.
 *
 * ── On authentication ───────────────────────────────────────────────────────
 *
 * This endpoint does NOT authenticate its caller, and it is the only endpoint
 * in this application for which that is the correct design rather than BACKLOG
 * SEC-5 repeating itself. The three existing service-role functions perform
 * privileged actions — mutating roles, deleting auth users — for a caller who
 * merely *claims* to be staff. Those are missing authorization. This one is a
 * stranger telling a parish they exist; there is no identity to check, and any
 * design that pretends otherwise is lying to itself.
 *
 * Identity is replaced by four independent controls, cheapest first:
 *
 *   1. **Honeypot.** A hidden field that must stay empty. Filled → accepted
 *      and discarded, with the ordinary success response.
 *   2. **HMAC dwell token.** Server-issued at form render, signed, carrying
 *      both the clock and the submission id. Floor of three seconds, and
 *      deliberately NO ceiling — a slow fill is a careful human.
 *   3. **Per-fingerprint rate limit**, enforced inside `submit_inquiry()` in
 *      the same transaction as the INSERT, so check and write cannot
 *      interleave.
 *   4. **Server-derived tenancy.** `parish_id` and `cohort_id` come from the
 *      enrollment-open cohort inside SQL; the payload cannot carry them.
 *
 * ── On the response shape ───────────────────────────────────────────────────
 *
 * Success, duplicate, honeypot and rate-limited all return the identical
 * `{ ok: true }`. This is not politeness. A response that varies with who was
 * submitted is an enumeration oracle: post a name and an address, read the
 * difference, learn that a specific person is enquiring about conversion.
 * Religious affiliation is GDPR Art. 9 special-category data and this parish
 * is a small town. The only distinguishable outcomes are the two that depend
 * on the parish's own state and not on the submitter at all — enrollment being
 * closed, and the service being down — because a person who is told nothing
 * will simply assume they were heard.
 */

export type SubmitInquiryResult =
    | { ok: true }
    | { ok: false; code: "signups_closed" | "unavailable" }

const OK = { ok: true } as const

type LogEvent = {
    outcome: string
    fingerprint?: string
    uaFamily?: string
    inquiryId?: string | null
    dwellMs?: number
    latencyMs?: number
    pgCode?: string
    staffAlert?: string
    acknowledgement?: string
}

/**
 * One structured line per submission.
 *
 * NEVER a name, an email, a phone number, the message, any baptism answer, or
 * a raw IP. On a serverless host these lines land in a retained log drain that
 * anyone with project access can read; the database at least has RLS in front
 * of it, logs have nothing. The fingerprint prefix is enough to correlate an
 * attacker across requests and is useless for identifying a person.
 */
function logInquiryEvent(event: LogEvent): void {
    console.info(JSON.stringify({ event: "inquiry.submit", ...event }))
}

/**
 * Issued when the form mounts, not when the page renders.
 *
 * On purpose: an SSR-issued token would be baked into HTML that a CDN can
 * cache, which would hand every visitor the same submission id and the same
 * (long-expired) dwell clock — turning the idempotency key into a collision
 * and the dwell floor into a no-op.
 */
export const issueInquiryFormToken = createServerFn({ method: "GET" }).handler(
    async () => issueFormToken(),
)

export const submitInquiry = createServerFn({ method: "POST" })
    .inputValidator(inquirySubmissionSchema)
    .handler(async ({ data }): Promise<SubmitInquiryResult> => {
        const startedAt = Date.now()

        // 1. Honeypot. No network, no database, no explanation to the bot.
        if (data.website.trim().length > 0) {
            logInquiryEvent({
                outcome: "rejected_honeypot",
                latencyMs: Date.now() - startedAt,
            })
            return OK
        }

        // 2. The signed dwell token.
        const token = verifyFormToken(data.formToken)
        if (!token.ok) {
            logInquiryEvent({
                outcome: `rejected_token_${token.reason}`,
                latencyMs: Date.now() - startedAt,
            })
            return OK
        }

        // 3. Fingerprint. `xForwardedFor` is only trustworthy behind a proxy
        //    that OVERWRITES the header — Vercel and Netlify do, a bare
        //    `node-server` behind nothing does not, and there a client sets it
        //    freely and defeats the bucket entirely. This app deploys to
        //    Vercel (`vite.config.ts`, nitro preset "vercel"); if that ever
        //    changes to self-hosted, this must become `false`.
        //    The address is hashed immediately and never stored or logged.
        const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown"
        const userAgent = getRequestHeader("user-agent") ?? ""
        const fingerprint = submitterFingerprint(ip, userAgent)

        const record = buildInquiryRecord(data, {
            submissionToken: token.submissionToken,
            fingerprintHex: fingerprint.hex,
            fingerprintSaltDate: fingerprint.saltDate,
            timeToSubmitMs: token.dwellMs,
        })

        const result = await callSubmitInquiry(record)

        logInquiryEvent({
            outcome: result.outcome,
            fingerprint: fingerprint.hex.slice(0, 12),
            uaFamily: userAgentFamily(userAgent),
            inquiryId: result.inquiryId,
            dwellMs: token.dwellMs,
            latencyMs: Date.now() - startedAt,
            pgCode: result.pgCode,
        })

        // Notify on a genuine acceptance ONLY.
        //
        // Not on `duplicate`: a second submission of the same identity must not
        // produce a second email, or the duplicate path becomes the amplifier
        // the rate limiter exists to prevent. Not on `rate_limited` either,
        // for the same reason.
        //
        // Awaited rather than fire-and-forget because serverless functions can
        // be frozen the moment the response is returned, which silently drops
        // in-flight work. It cannot change the response: notifyInquiry never
        // rejects, and its result is deliberately discarded — a uniform reply
        // is what stops this endpoint being an oracle for whether an address
        // is known.
        if (result.outcome === "accepted") {
            const notified = await notifyInquiry({
                inquiryId: result.inquiryId ?? null,
                email: data.email ?? null,
            })
            logInquiryEvent({
                outcome: "notified",
                fingerprint: fingerprint.hex.slice(0, 12),
                uaFamily: userAgentFamily(userAgent),
                inquiryId: result.inquiryId,
                staffAlert: notified.staff,
                acknowledgement: notified.ack,
            })
        }

        switch (result.outcome) {
            case "accepted":
            case "duplicate":
            case "rate_limited":
                // Identical, deliberately. See the header.
                return OK
            case "closed":
                return { ok: false, code: "signups_closed" }
            case "unavailable":
                return { ok: false, code: "unavailable" }
        }
    })
