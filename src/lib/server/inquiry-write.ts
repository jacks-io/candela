import "@tanstack/react-start/server-only"
import type { SubmitInquiryArgs } from "@/lib/server/inquiry-record"
import { getSupabaseAdmin } from "@/lib/supabase-admin"

/**
 * The one capability the public sign-up path has against the database.
 *
 * ── Why a service-role client appears on an anonymous endpoint ──────────────
 *
 * There is no narrower client available, and that is a deliberate consequence
 * of the access-control design rather than a shortcut:
 *
 *   * `anon` holds ZERO privileges on `inquiries` and zero EXECUTE on
 *     `submit_inquiry()`. That is the point — a grant to `anon` would publish
 *     `POST /rest/v1/rpc/submit_inquiry` on a hostname we do not control, and
 *     every control in `submit-inquiry.ts` lives at our edge. Publishing that
 *     URL would not weaken the bot defence, it would remove it (README §C1).
 *   * `authenticated` is equally revoked: staff logging a phone enquiry insert
 *     with `source = 'staff_entry'` through the table's RLS policy, not
 *     through a function that hard-codes `public_web`.
 *   * Minting a short-lived JWT for a dedicated `inquiry_writer` role was
 *     considered and rejected in access-control.md §2.4: it requires handling
 *     the project JWT secret, whose compromise is *equivalent* to service-role
 *     compromise, in exchange for a bound this module already provides.
 *
 * So `service_role` is the only grantee, and the containment is the function's
 * contract rather than the key's scope:
 *
 *   > `submit_inquiry()` inserts ONE row into ONE table. `parish_id`,
 *   > `cohort_id`, `status`, `source` and `consent_contact` are derived or
 *   > literal inside SQL. No client value reaches a privileged column.
 *
 * This module is the narrowing. It exports a single async function taking
 * typed arguments; it does not export the client, so no future edit to
 * `submit-inquiry.ts` can reach `.from()`, `.delete()` or
 * `.auth.admin.*` without deliberately importing `supabase-admin` and
 * explaining itself. Per access-control.md §6.2 rule 3, stating which rule
 * this module follows: it performs **a single additive write with zero
 * client-controlled privileged fields**, not caller authentication — because
 * its caller is an anonymous member of the public and there is no identity to
 * authenticate.
 *
 * This is NOT a precedent for BACKLOG SEC-5. The three existing service-role
 * functions mutate roles and delete auth users while merely *claiming* the
 * caller is staff. Those need authentication. This one has no privileged
 * action to authorize; it needs constraint, which is what it has.
 */

export type SubmitInquiryOutcome =
    | "accepted"
    | "duplicate"
    | "rate_limited"
    | "closed"
    | "unavailable"

export type SubmitInquiryDbResult = {
    outcome: SubmitInquiryOutcome
    /** For log correlation only. Never returned to the browser. */
    inquiryId: string | null
    /** SQLSTATE only. Never the message — it names columns and constraints. */
    pgCode?: string
}

const OUTCOMES: ReadonlyArray<SubmitInquiryOutcome> = [
    "accepted",
    "duplicate",
    "rate_limited",
    "closed",
    "unavailable",
]

export async function callSubmitInquiry(
    args: SubmitInquiryArgs,
): Promise<SubmitInquiryDbResult> {
    const { data, error } = await getSupabaseAdmin().rpc("submit_inquiry", args)

    if (error) {
        return { outcome: "unavailable", inquiryId: null, pgCode: error.code }
    }

    const row = data as { result?: unknown; inquiry_id?: unknown } | null
    const result = row?.result

    if (
        typeof result !== "string" ||
        !OUTCOMES.includes(result as SubmitInquiryOutcome)
    ) {
        // The function returned something this build does not understand —
        // a migration/deploy skew. Fail closed and loudly rather than
        // reporting success for a row that may not exist.
        return {
            outcome: "unavailable",
            inquiryId: null,
            pgCode: "unknown_result",
        }
    }

    return {
        outcome: result as SubmitInquiryOutcome,
        inquiryId: typeof row?.inquiry_id === "string" ? row.inquiry_id : null,
    }
}
