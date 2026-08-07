# Public OCIA Sign-Up — Backend & Platform Design

**Owners:** backend-engineer, infrastructure-engineer
**Status:** design only. No code in `src/` is modified by this document.
**Prerequisite reading:** [`docs/architecture/INFRASTRUCTURE.md`](../../architecture/INFRASTRUCTURE.md), [`docs/architecture/DATABASE.md`](../../architecture/DATABASE.md), [`docs/BACKLOG.md`](../../BACKLOG.md)

---

## 0. The one thing that makes this feature different

Every endpoint in this application today is reachable only by someone who already loaded the app.
That has never mattered, because nothing checks who is calling anyway — the three existing
`createServerFn` handlers run with an RLS-bypassing service-role key
(`src/lib/supabase-admin.ts:6`) behind an identical `// TODO`
(`src/lib/server/invite-team-member.ts:18-19`, `src/lib/server/manage-team-member.ts:19-20`,
`src/lib/server/manage-team-member.ts:52-53`). BACKLOG SEC-5 tracks this.

A public sign-up page changes the threat model in one specific way: **we are now inviting
unauthenticated traffic and advertising a URL.** Bots will find it. The design below therefore has
one non-negotiable constraint:

> **The anonymous endpoint must not be able to do anything except insert one `inquiries` row.**
> Not "must be authorized to do more" — must be *incapable* of more, by construction.

That rules out the obvious implementation — a fourth `createServerFn` calling `supabaseAdmin` —
because a bug or an injection in that handler would inherit full service-role authority over ten
tables of parishioner PII. The public path uses a `SECURITY DEFINER` Postgres function with a
narrow grant instead. §1.1 specifies it.

### Dependency on SEC-3

`src/lib/auth.tsx:12-42` is a localStorage shim with hardcoded passwords, so `auth.uid()` is `NULL`
for every request the app makes (DATABASE.md §0). **The staff endpoints in §1.2–1.4 cannot
authenticate anyone until BACKLOG SEC-3 lands.** They are specified here in their post-SEC-3 form.
Shipping order:

| Phase | Ships | Gate |
|---|---|---|
| A | `inquiries` table + RLS + `submit_inquiry()` + public page | Independent of SEC-3 — the public path never needs `auth.uid()` |
| B | Staff triage/admit/decline | **Blocked on SEC-3.** Until then `INQUIRY_REVIEW_ENABLED=false` and the routes 404 |

Phase A alone is shippable and useful: inquiries accumulate safely; the director reads them in
Supabase Studio for a week. That is strictly better than today, where the alternative to a sign-up
page is a phone call nobody answers. Do **not** ship Phase B early by adding a fourth unauthenticated
service-role function.

---

## 1. Server function design

### 1.0 Shared shapes

The `inquiries` table is specified in the data-model document for this feature; the columns this
document depends on are:

```
inquiries
  id                 uuid pk default gen_random_uuid()
  parish_id          uuid not null references parishes(id)   -- server-derived, never client
  first_name         text not null
  last_name          text not null
  email              text not null                            -- normalized lowercase
  phone              text
  baptized           text not null                            -- 'yes' | 'no' | 'unsure'  (DOM-3)
  baptized_tradition text
  message            text
  status             text not null default 'new'              -- 'new'|'reviewing'|'admitted'|'declined'|'spam'
  participant_id     uuid references participants(id)         -- set on admission, idempotency anchor
  reviewed_by        uuid references profiles(id)
  reviewed_at        timestamptz
  ip_hash            text                                     -- HMAC, never a raw IP
  email_hash         text not null                            -- HMAC, for rate limiting + dedupe
  user_agent_family  text
  source             text not null default 'public_form'
  created_at         timestamptz not null default now()
```

Two indexes are load-bearing and must exist from day one (the database currently has **zero**
non-PK indexes — BACKLOG DB-5): `(parish_id, status, created_at desc)` for the triage queue, and
`(email_hash, created_at desc)` for rate limiting and dedupe. A partial unique index
`unique (participant_id) where participant_id is not null` is the idempotency anchor for §4.

Note `baptized` is a tri-state answer from the inquirer, **not** `participants.type`. DOM-3 records
that defaulting an unlabeled person to `"catechumen"` asserts they were never baptized — a
canonically meaningful claim the form is not competent to make. `participants.type`
(`src/db/schema.ts:147-149`) is chosen by the director at admission, never by the inquirer.

Typed errors, so failures are renderable rather than raw Postgres text — unlike
`throw new Error(profileError.message)` at `src/lib/server/manage-team-member.ts:28`, which
forwards constraint and column names to the caller:

```ts
export type InquiryErrorCode =
    | "validation_failed"
    | "challenge_failed"
    | "rate_limited"
    | "submissions_disabled"
    | "not_authorized"
    | "inquiry_not_found"
    | "invalid_transition"
    | "internal_error"

export class InquiryError extends Error {
    constructor(
        public code: InquiryErrorCode,
        message: string,
        public retryAfterSeconds?: number,
    ) {
        super(message)
    }
}
```

---

### 1.1 `submitInquiry` — the public endpoint

| Property | Value |
|---|---|
| **Who may call it** | Anyone. Anonymous by design. |
| **Caller authentication** | **None, and none is possible.** Replaced by four independent controls — see below. |
| **Database authority** | The **anon** key only, invoking one `SECURITY DEFINER` function whose `EXECUTE` grant is `anon`. Never `supabaseAdmin`. |
| **Returns** | `{ ok: true }` — constant shape, constant content, regardless of outcome. |

#### Why not `supabaseAdmin`

`src/lib/supabase-admin.ts:4-8` is a module-level singleton holding the service-role key. If
`submitInquiry` imported it, then the *effective* privilege of an anonymous HTTP request would be
"everything", and only handler correctness would stand between a bot and the `participants` table.
That is precisely the shape of R-02 / SEC-5, and the instruction not to add a fourth service-role
function is not merely about the TODO comment — it is about the capability.

Instead the public path uses a **second, server-side, anon-key client**. It is a distinct module from
`src/lib/supabase.ts:3-6` (which is the browser client) because the server one must not persist
sessions and must read `SUPABASE_URL` / `SUPABASE_ANON_KEY` from `process.env`, not
`import.meta.env`:

```ts
// src/lib/server/supabase-public.ts  (sketch)
import "@tanstack/react-start/server-only"
import { createClient } from "@supabase/supabase-js"

// Anon key, server side. Carries exactly the privileges of an unauthenticated visitor,
// which is the correct authority for a handler serving unauthenticated visitors.
export const supabasePublic = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_ANON_KEY!,
    { auth: { autoRefreshToken: false, persistSession: false } },
)
```

The RLS posture for `inquiries` is: **no policy grants `anon` anything.** `anon` cannot `select`,
`insert`, `update`, or `delete` the table directly through PostgREST. The only way a row is created
is through `submit_inquiry()`, which is `SECURITY DEFINER` and therefore bypasses RLS — but can only
do the one thing its body does. This is the inverse of the current posture, where every table carries
`FOR ALL USING (true) WITH CHECK (true)` granted to `PUBLIC` including `anon`
(`src/db/setup-rls.ts:34`).

> **Blocker:** this only holds if `inquiries` is *not* added to the array at
> `src/db/setup-rls.ts:15-26`. That script's allow-all loop would undo the entire design in one line.
> `inquiries` gets its policies in a migration, and `setup-rls.ts` should be deleted or
> narrowed as part of SEC-4.

#### The four controls that replace authentication

**(a) Proof of humanity — Cloudflare Turnstile.** Verified server-side against
`https://challenges.cloudflare.com/turnstile/v0/siteverify` before anything else. Chosen over
hCaptcha/reCAPTCHA because it is free at any volume, needs no Google account, is accessible
(no image puzzles — this form will be used by elderly parishioners), and the managed mode is usually
invisible. The site key is public by design; the secret is server-only (§6).

**(b) Honeypot + dwell time.** A visually-hidden field (`aria-hidden`, `tabindex="-1"`,
`autocomplete="off"`) that must be empty, and a signed timestamp issued when the form renders that
must be between 3 seconds and 2 hours old. Both are re-checked server-side — the timestamp is HMAC'd
so it cannot be forged. These are free, catch unsophisticated bots before the Turnstile round-trip,
and are checked *first* for that reason.

**(c) Rate limiting.** §3.

**(d) Strict validation with server-derived tenancy.** §2.

#### Sketch

```ts
// src/lib/server/submit-inquiry.ts  (sketch)
import { createServerFn } from "@tanstack/react-start"
import { getRequestHeader, getRequestIP } from "@tanstack/react-start/server"
import { publicInquirySubmission } from "@/lib/schemas/inquiry"
import { supabasePublic } from "@/lib/server/supabase-public"
import { hashIdentifier, verifyFormNonce, verifyTurnstile } from "@/lib/server/abuse"
import { InquiryError } from "@/lib/server/errors"
import { logInquiryEvent } from "@/lib/server/observability"
import { sendInquiryNotifications } from "@/lib/server/inquiry-notify"

export const submitInquiry = createServerFn({ method: "POST" })
    .inputValidator(publicInquirySubmission)
    .handler(async ({ data }) => {
        const startedAt = Date.now()

        if (process.env.INQUIRY_SUBMIT_ENABLED === "false") {
            throw new InquiryError("submissions_disabled", "Sign-up is temporarily closed.")
        }

        // Cheap checks first — no network, no database.
        if (data.website !== "") {
            logInquiryEvent({ outcome: "rejected_honeypot", startedAt })
            return { ok: true } as const // silent accept: never tell a bot why it failed
        }
        if (!verifyFormNonce(data.formNonce)) {
            logInquiryEvent({ outcome: "rejected_nonce", startedAt })
            return { ok: true } as const
        }

        // xForwardedFor is only trustworthy behind a CDN that overwrites it — see §3.4.
        const ip = getRequestIP({ xForwardedFor: true }) ?? "unknown"
        const ipHash = hashIdentifier(ip)
        const emailHash = hashIdentifier(data.email.trim().toLowerCase())

        const challenge = await verifyTurnstile(data.turnstileToken, ip)
        if (!challenge.success) {
            logInquiryEvent({ outcome: "rejected_challenge", ipHash, startedAt })
            throw new InquiryError("challenge_failed", "Please complete the verification and try again.")
        }

        // Tenancy, status, and timestamps are derived here. Nothing above this line
        // may influence them. See SEC-7.
        const { data: result, error } = await supabasePublic.rpc("submit_inquiry", {
            p_parish_id: process.env.PARISH_ID!,
            p_first_name: data.firstName,
            p_last_name: data.lastName,
            p_email: data.email,
            p_phone: data.phone ?? null,
            p_baptized: data.baptized,
            p_baptized_tradition: data.baptizedTradition ?? null,
            p_message: data.message ?? null,
            p_ip_hash: ipHash,
            p_email_hash: emailHash,
            p_user_agent_family: uaFamily(getRequestHeader("user-agent")),
        })

        if (error) {
            if (error.code === "P0001" && error.message.startsWith("rate_limited")) {
                logInquiryEvent({ outcome: "rejected_ratelimit", ipHash, startedAt })
                throw new InquiryError("rate_limited", "Too many submissions. Please try again later.", 3600)
            }
            // Never surface error.message — it names constraints and columns.
            logInquiryEvent({ outcome: "error", ipHash, startedAt, pgCode: error.code })
            throw new InquiryError("internal_error", "We could not record your inquiry. Please call the parish office.")
        }

        // Fire-and-forget, AFTER the row is committed. A mail failure must never
        // fail a submission the inquirer already completed.
        void sendInquiryNotifications({
            inquiryId: result.inquiry_id,
            emailHash,
            suppressed: result.duplicate,
        })

        logInquiryEvent({
            outcome: "accepted",
            inquiryId: result.inquiry_id,
            ipHash,
            duplicate: result.duplicate,
            startedAt,
        })

        return { ok: true } as const
    })
```

#### Failure modes

| Failure | Behavior | Rationale |
|---|---|---|
| Honeypot filled / nonce bad | `{ ok: true }`, nothing written, nothing sent | Never teach a bot which control caught it |
| Turnstile fails | `challenge_failed` | Human-recoverable; the UI can re-render the widget |
| Rate limited | `rate_limited` + `retryAfterSeconds` | Distinguishable so the UI says "try later", not "you did it wrong" |
| Duplicate within 24h | `{ ok: true }`, row **is** written, ack email **is not** | §5. Staff may still want the second inquiry; the mailbox owner does not want the second mail |
| Postgres unreachable | `internal_error`, generic copy naming the parish phone number | The fallback for a pastoral process must be a human, not a retry button |
| Notification send fails | Submission still succeeds; error logged; staff alert retried once | Never couple the inquirer's success to a third-party API |
| `INQUIRY_SUBMIT_ENABLED=false` | `submissions_disabled` | Kill switch, §8 |

**Explicitly not a failure mode:** "this email already belongs to a participant." That check does not
happen on the public path at all. See §5.3 — it is an enumeration oracle.

---

### 1.2 `requireStaff` — one middleware, not three TODOs

The reason the existing three handlers each carry an identical comment
(`src/lib/server/manage-team-member.ts:19-20`, `:52-53`) is that authorization was designed as a
per-handler responsibility. It should be a middleware. `createMiddleware` is exported from
`@tanstack/start-client-core` and re-exported by `@tanstack/react-start` in the installed
`1.163.2`, and `createServerFn().middleware([...])` accepts it.

```ts
// src/lib/server/require-staff.ts  (sketch)
import { createMiddleware } from "@tanstack/react-start"
import { getCookie, getRequestHeader } from "@tanstack/react-start/server"
import { createClient } from "@supabase/supabase-js"
import { InquiryError } from "@/lib/server/errors"
import type { Permission } from "@/lib/auth"

/**
 * Authenticates the caller from their Supabase session and returns a Supabase
 * client scoped to THAT USER — not a service-role client. Two consequences:
 *
 *   1. RLS still applies to everything the handler does, so a bug in the role
 *      check cannot exceed what the caller could already do from the browser.
 *   2. auth.uid() is populated inside Postgres, so SECURITY INVOKER functions
 *      and audit columns (stage_transitions.recorded_by, schema.ts:357-359)
 *      are correct without the client supplying them. This is SEC-7.
 *
 * Depends on SEC-3. Until real Supabase Auth lands, getUser() returns null for
 * every request and every endpoint using this middleware denies. That is the
 * correct failure direction.
 */
export const requireStaff = (permission: Permission) =>
    createMiddleware({ type: "function" }).server(async ({ next }) => {
        const token =
            getCookie("sb-access-token") ??
            getRequestHeader("authorization")?.replace(/^Bearer /i, "")

        if (!token) {
            throw new InquiryError("not_authorized", "Sign in required.")
        }

        const scoped = createClient(
            process.env.SUPABASE_URL!,
            process.env.SUPABASE_ANON_KEY!,
            {
                auth: { autoRefreshToken: false, persistSession: false },
                global: { headers: { Authorization: `Bearer ${token}` } },
            },
        )

        const { data: auth, error } = await scoped.auth.getUser(token)
        if (error || !auth.user) {
            throw new InquiryError("not_authorized", "Session expired.")
        }

        const { data: profile } = await scoped
            .from("profiles")
            .select("id, role, parish_id")
            .eq("id", auth.user.id)
            .single()

        if (!profile || !roleHas(profile.role, permission)) {
            throw new InquiryError("not_authorized", "You do not have permission to do this.")
        }

        return next({
            context: {
                userId: profile.id,
                role: profile.role,
                parishId: profile.parish_id, // derived, never from the client — SEC-7
                supabase: scoped,
            },
        })
    })
```

Three properties worth stating plainly:

1. **This is not a fourth service-role function.** It creates no service-role client. It is the
   *first* server function path in this repository whose authority is bounded by the caller's own.
2. **`parishId` comes from the profile row**, never from the request body — unlike
   `inviteTeamMember`, which accepts `parishId` from the client (`src/lib/server/invite-team-member.ts:9,16`).
3. **`roleHas` must be a server module.** `ROLE_PERMISSIONS` currently lives in a client component
   (`src/lib/auth.tsx:63`) alongside the mock passwords. Extract the permissions table to a shared
   pure module so the server is not importing a React context provider, and so SEC-2 can delete the
   credentials without touching authorization.

**New permission:** `"inquiries:manage"` added to the `Permission` union (`src/lib/auth.tsx:55-61`),
granted to `director` and `coordinator` only. Note SEC-6: `updateTeamMember` already permits
assigning `director` where `inviteTeamMember` forbids it, so self-promotion is possible today —
until SEC-6 is fixed, "director-only" is not a real boundary anywhere in this app.

---

### 1.3 `admitInquiry`

| Property | Value |
|---|---|
| **Who may call it** | `director`, `coordinator` — holders of `inquiries:manage` |
| **Authentication** | `requireStaff("inquiries:manage")` (§1.2) |
| **Validates** | `inquiryId` uuid; `type` ∈ the three participant types; `stageId` uuid; `cohortId` uuid |
| **Derives server-side** | `parish_id`, `reviewed_by`, `reviewed_at`, all status values |
| **Returns** | `{ participantId, inquiryId, alreadyAdmitted }` |

```ts
// src/lib/server/manage-inquiry.ts  (sketch)
import { createServerFn } from "@tanstack/react-start"
import { z } from "zod"
import { requireStaff } from "@/lib/server/require-staff"
import { InquiryError } from "@/lib/server/errors"

const admitInput = z.object({
    inquiryId: z.string().uuid(),
    type: z.enum(["catechumen", "candidate", "confirmation_candidate"]),
    stageId: z.string().uuid(),
    cohortId: z.string().uuid(),
})

export const admitInquiry = createServerFn({ method: "POST" })
    .middleware([requireStaff("inquiries:manage")])
    .inputValidator(admitInput)
    .handler(async ({ data, context }) => {
        // One RPC. One transaction. See §4.
        // cohortId and stageId are re-checked inside the function against
        // context.parishId — a valid uuid from another parish is still rejected.
        const { data: result, error } = await context.supabase.rpc("admit_inquiry", {
            p_inquiry_id: data.inquiryId,
            p_type: data.type,
            p_stage_id: data.stageId,
            p_cohort_id: data.cohortId,
        })

        if (error) {
            switch (error.code) {
                case "P0002":
                    throw new InquiryError("inquiry_not_found", "That inquiry no longer exists.")
                case "P0003":
                    throw new InquiryError("invalid_transition", "That inquiry was already declined.")
                default:
                    throw new InquiryError("internal_error", "Could not admit this inquiry.")
            }
        }

        return {
            participantId: result.participant_id,
            inquiryId: data.inquiryId,
            alreadyAdmitted: result.already_admitted as boolean,
        }
    })
```

**Failure modes.** Not found → `inquiry_not_found`. Already declined or marked spam →
`invalid_transition` (the director must un-decline first, deliberately). Already admitted →
**success**, `alreadyAdmitted: true`, same `participantId` (§4). Cohort or stage belongs to another
parish → RLS rejects the read inside the function → `internal_error` with a distinct log line, since
that is either a UI bug or an attack. Any mid-flight failure → nothing is written (§4).

---

### 1.4 `declineInquiry` and `triageInquiry`

Both take `requireStaff("inquiries:manage")`. Neither needs a Postgres function: each is a single
`update` against one table, so it is already atomic.

```ts
const declineInput = z.object({
    inquiryId: z.string().uuid(),
    reason: z.enum(["duplicate", "not_ocia", "spam", "no_response", "other"]),
    note: z.string().max(500).optional(),
})

export const declineInquiry = createServerFn({ method: "POST" })
    .middleware([requireStaff("inquiries:manage")])
    .inputValidator(declineInput)
    .handler(async ({ data, context }) => {
        const { data: row, error } = await context.supabase
            .from("inquiries")
            .update({
                status: data.reason === "spam" ? "spam" : "declined",
                decline_reason: data.reason,
                staff_note: data.note ?? null,
                reviewed_by: context.userId,   // derived — SEC-7
                reviewed_at: new Date().toISOString(),
            })
            .eq("id", data.inquiryId)
            .in("status", ["new", "reviewing"])   // guarded transition, not a blind write
            .select("id")
            .maybeSingle()

        if (error) throw new InquiryError("internal_error", "Could not update this inquiry.")
        if (!row) throw new InquiryError("invalid_transition", "That inquiry has already been resolved.")

        return { ok: true, inquiryId: data.inquiryId } as const
    })
```

`triageInquiry` is the same shape for `status: "reviewing"` and `staff_note`, transitioning only
from `"new"`. Note the `.in("status", [...])` guard — this is what makes the update
idempotent-safe and is the pattern missing from every existing mutation in `src/hooks/`.

**Declining never sends email.** A decline is a pastoral conversation, not an automated rejection.
The UI surfaces the inquirer's contact details so a human calls them.

---

## 2. Validation strategy

### 2.1 One schema, two consumers

`src/lib/schemas/inquiry.ts` is **isomorphic** — no `server-only` import, no `process.env`, no
Supabase import — so the same module is the client form validator and the server
`.inputValidator()`. This is not merely DRY: it guarantees the client cannot show a green field the
server will reject.

```ts
// src/lib/schemas/inquiry.ts  (sketch)
import { z } from "zod"

const cleanText = (max: number) =>
    z
        .string()
        .transform((s) => s.replace(/[ -]/g, "").trim())
        .pipe(z.string().min(1).max(max))

export const publicInquirySubmission = z
    .object({
        firstName: cleanText(80),
        lastName: cleanText(80),
        email: z
            .string()
            .max(254)
            .transform((s) => s.trim().toLowerCase())
            .pipe(z.string().email()),
        phone: z
            .string()
            .max(32)
            .transform((s) => s.replace(/[^\d+]/g, ""))
            .pipe(z.string().min(10).max(16))
            .optional()
            .or(z.literal("")),

        // Tri-state. No default, no "catechumen" — DOM-3.
        baptized: z.enum(["yes", "no", "unsure"]),
        baptizedTradition: cleanText(120).optional(),

        message: cleanText(2000).optional(),

        // Abuse controls, validated like any other field.
        turnstileToken: z.string().min(1).max(2048),
        formNonce: z.string().min(1).max(512),
        website: z.literal(""), // honeypot: any value fails the schema
    })
    .strict() // unknown keys are an error, not silently dropped
```

`.strict()` matters more than it looks. Without it, a client can attach `parish_id`, `status`, or
`participant_id` to the payload; they would be stripped by Zod but present in any logging or
pass-through that does not re-derive from the parsed output. `.strict()` makes an attempt to send
them a loud, logged validation failure — which is a useful attack signal.

### 2.2 What the server must derive, never trust

BACKLOG SEC-7. Anything in this table that arrives from a client is a bug, regardless of whether the
handler happens to ignore it:

| Field | Source of truth | If trusted from the client |
|---|---|---|
| `parish_id` | `PARISH_ID` env (public path) / `profiles.parish_id` via `requireStaff` (staff paths) | Cross-tenant write. `useRegisterWalkIn` takes `parishId` from the caller today (`src/hooks/use-walk-in.ts:14,26`) |
| `status` | Always `'new'` on insert; transitions only via guarded `.in()` / function | An anonymous submitter self-admits by posting `status: "admitted"` |
| `cohort_id` | Chosen by the director at admission, re-checked against `parish_id` | A submitter lands in a cohort they were never assigned to; note `participants.cohort_year` is untyped `text` with no FK (`src/db/schema.ts:158`, DB-1) |
| `participants.type` | Director's decision at admission | An unbaptized/baptized claim is canonically significant — DOM-1, DOM-3 |
| `reviewed_by`, `recorded_by`, `created_by` | `auth.uid()` / middleware context | Forged audit trail. `stage_transitions.recorded_by` is `not null` (`src/db/schema.ts:357-359`) and is the only audit column the schema enforces |
| `created_at`, `reviewed_at` | `now()` / `default now()` | Backdated records |
| `id` | `gen_random_uuid()` | Row-overwrite via a chosen PK |
| `ip_hash`, `email_hash` | Computed server-side from the request | Rate-limit evasion by supplying a fresh hash each time |

### 2.3 Re-validation the server owns exclusively

The client cannot meaningfully check these, so they exist only server-side:

- **Turnstile token** — verified against Cloudflare, including that the token has not already been
  redeemed (Turnstile tokens are single-use; a replayed token fails).
- **Form nonce** — HMAC over `issued_at`, verified for signature and age window.
- **Rate limit** — §3.
- **Cohort/stage tenancy** — a syntactically valid uuid from another parish must fail. Checked
  inside `admit_inquiry()` where RLS applies, not in TypeScript.
- **Status transition legality** — `new → reviewing → admitted|declined` is enforced in SQL.
  A client-side state machine is a UX affordance, not a control.
- **Length ceilings under adversarial input.** The client trims; the server re-trims. `message` at
  2000 chars is deliberately generous for a pastoral note and deliberately bounded for storage.

---

## 3. Rate limiting and abuse control

### 3.1 What is actually available on this stack

| Option | Works on `node-server`? | Works serverless? | Extra cost | Verdict |
|---|---|---|---|---|
| In-process `Map` | Yes — the last build is a single long-lived Node process (`.output/nitro.json:3`) | **No** — per-instance state, lost on every cold start, and Vercel/Netlify run many instances | Free | Rejected: silently ineffective on two of three targets |
| Nitro `useStorage()` / unstorage | Yes | Only with a persistent driver | Depends on driver | Rejected: just relocates the question |
| Vercel Firewall rate-limit rules | N/A | Yes | Free tier includes persistent rules + Attack Challenge Mode | **Adopt as layer 2** — but only if Vercel wins §7 |
| Netlify traffic rules / rate limiting | N/A | Yes | Paid plan feature | Rejected as primary |
| Upstash Redis (Vercel Marketplace) | Yes | Yes | Free tier exists, but it is a Marketplace integration and a new dependency | Rejected as primary — see §3.3 |
| **Postgres counter inside `submit_inquiry()`** | **Yes** | **Yes** | **Free — Supabase is already provisioned** | **Recommended primary** |

### 3.2 Recommendation: enforce the limit in the same transaction as the insert

The counter lives in Postgres and is incremented inside `submit_inquiry()` — the same statement that
writes the row. This gives four properties nothing else on this stack gives simultaneously:

1. **Atomic.** The check and the write cannot interleave. Two concurrent submissions from one IP
   cannot both observe "0 so far".
2. **Target-agnostic.** Identical behavior on `node-server`, Vercel, and Netlify. Given ENG-2 is
   unresolved (§7), this is decisive: any platform-native limiter would have to be designed twice
   and thrown away once.
3. **Survives cold starts and scales out.** No instance-local state.
4. **Zero new infrastructure, zero new vendor, zero new secret** beyond the hash pepper.

```sql
-- Bucketed counters. Retention is 48h; a nightly pg_cron job prunes.
create table inquiry_rate_buckets (
    scope       text        not null,   -- 'ip' | 'email' | 'global'
    key         text        not null,   -- the hash, or 'all' for global
    window_start timestamptz not null,
    hits        integer     not null default 0,
    primary key (scope, key, window_start)
);
```

```sql
create or replace function submit_inquiry(
    p_parish_id uuid, p_first_name text, p_last_name text, p_email text,
    p_phone text, p_baptized text, p_baptized_tradition text, p_message text,
    p_ip_hash text, p_email_hash text, p_user_agent_family text
) returns jsonb
language plpgsql
security definer            -- bypasses RLS; this is the ONLY anon write path
set search_path = public    -- mandatory: see DATABASE.md §7 issue 2
as $$
declare
    v_window   timestamptz := date_trunc('hour', now());
    v_ip_hits  integer;
    v_dup      boolean;
    v_id       uuid;
begin
    -- Fixed-window counters, upserted atomically.
    insert into inquiry_rate_buckets (scope, key, window_start, hits)
    values ('ip', p_ip_hash, v_window, 1)
    on conflict (scope, key, window_start)
        do update set hits = inquiry_rate_buckets.hits + 1
    returning hits into v_ip_hits;

    if v_ip_hits > 5 then
        raise exception 'rate_limited: ip' using errcode = 'P0001';
    end if;

    -- Daily global ceiling: this parish sees single-digit inquiries per WEEK.
    -- 200/day is not a limit, it is a circuit breaker.
    insert into inquiry_rate_buckets (scope, key, window_start, hits)
    values ('global', 'all', date_trunc('day', now()), 1)
    on conflict (scope, key, window_start)
        do update set hits = inquiry_rate_buckets.hits + 1
    returning hits into v_ip_hits;

    if v_ip_hits > 200 then
        raise exception 'rate_limited: global' using errcode = 'P0001';
    end if;

    -- Has this address been submitted in the last 24h? Governs email
    -- suppression only (§5.4) — the row is still recorded either way.
    select exists (
        select 1 from inquiries
        where email_hash = p_email_hash and created_at > now() - interval '24 hours'
    ) into v_dup;

    insert into inquiries (
        parish_id, first_name, last_name, email, phone, baptized,
        baptized_tradition, message, ip_hash, email_hash, user_agent_family,
        status, source
    ) values (
        p_parish_id, p_first_name, p_last_name, p_email, p_phone, p_baptized,
        p_baptized_tradition, p_message, p_ip_hash, p_email_hash, p_user_agent_family,
        'new', 'public_form'          -- status is a literal. Not a parameter.
    ) returning id into v_id;

    return jsonb_build_object('inquiry_id', v_id, 'duplicate', v_dup);
end;
$$;

revoke all on function submit_inquiry(uuid,text,text,text,text,text,text,text,text,text,text) from public;
grant execute on function submit_inquiry(uuid,text,text,text,text,text,text,text,text,text,text) to anon, authenticated;
```

Note `p_parish_id` *is* a parameter — but it is supplied by the server from `process.env.PARISH_ID`,
never by the browser, and the function's `references parishes(id)` FK means a garbage value fails.
Hardening option once multi-parish arrives: drop the parameter and resolve the parish from the
request hostname.

**Cost note.** One extra round-trip per submission — irrelevant at this parish's volume, and the
honeypot/nonce checks reject the cheapest attacks before any database contact. Use PostgREST (HTTP)
rather than a `pg` pool from serverless: Supabase's direct-connection limit is small and serverless
concurrency exhausts it.

### 3.3 Why not Upstash / Redis

It is the textbook answer and it is wrong here. It adds a vendor, a Marketplace integration, a
secret to rotate, and a second store that can disagree with Postgres — to solve a problem Postgres
solves atomically in the same transaction, for a form that will see perhaps five legitimate
submissions per week. Revisit only if `inquiry_rate_buckets` write volume becomes measurable, which
at this scale it will not.

### 3.4 The `X-Forwarded-For` trust boundary

`getRequestIP({ xForwardedFor: true })` is only safe behind a proxy that **overwrites** the header.
The TanStack type documentation says so explicitly. Vercel and Netlify both do. A self-hosted
`node-server` behind nothing does not — a client can then set `X-Forwarded-For` freely and defeat
the IP bucket entirely. **This is a second reason ENG-2 must resolve before launch (§7).** On
`node-server`, `xForwardedFor` must be `false` unless a trusted reverse proxy is in front.

Mitigation regardless: IP is the *weakest* bucket (CGNAT shares it, and rotating IPs defeat it).
The global circuit breaker and Turnstile are what actually hold. IP limiting is a speed bump.

### 3.5 Layered summary

| Layer | Control | Stops |
|---|---|---|
| 0 | Platform WAF (Vercel Firewall, once §7 resolves) | Volumetric floods before they reach a function invocation |
| 1 | Honeypot + signed nonce dwell time | Naive scripted posts — free, no network |
| 2 | Turnstile server-side verify | Automated submission at scale |
| 3 | Postgres IP + global buckets | Everything that got through, atomically |
| 4 | Email suppression per address (§5.4) | Mailbox bombing via our sender reputation |
| 5 | `INQUIRY_SUBMIT_ENABLED=false` kill switch | Whatever we did not anticipate |

---

## 4. The admission transaction

### 4.1 What must not be copied

`src/hooks/use-sessions.ts:172-189` is the pattern to avoid:

```ts
// Upsert attendance records — delete existing for session then insert
const { error: deleteError } = await supabase.from("attendance").delete().eq("session_id", sessionId)
if (deleteError) throw deleteError
if (records.length > 0) { /* ...insert... */ }
```

Two independent HTTP requests from a browser, no transaction. A dropped connection between them
destroys a whole session's attendance with nothing inserted (DATA-2). Admission touches three
tables; the same shape would leave a participant with no stage transition, or an inquiry marked
admitted with no participant.

### 4.2 The transaction

A single `plpgsql` function. A function body is one implicit transaction: every statement commits
or none does.

```sql
create or replace function admit_inquiry(
    p_inquiry_id uuid,
    p_type       text,
    p_stage_id   uuid,
    p_cohort_id  uuid
) returns jsonb
language plpgsql
security invoker            -- RLS applies; the caller's own grants bound this
set search_path = public
as $$
declare
    v_inq        inquiries%rowtype;
    v_cohort     cohorts%rowtype;
    v_participant_id uuid;
begin
    -- FOR UPDATE serializes concurrent callers on this row. The second of two
    -- double-clicks blocks here until the first commits, then observes the
    -- terminal state below. This is the whole idempotency mechanism.
    select * into v_inq from inquiries where id = p_inquiry_id for update;

    if not found then
        raise exception 'inquiry not found' using errcode = 'P0002';
    end if;

    -- Idempotent success. Not an error: the director clicked twice and got
    -- what they wanted. Returns the SAME participant id.
    if v_inq.status = 'admitted' and v_inq.participant_id is not null then
        return jsonb_build_object(
            'participant_id', v_inq.participant_id,
            'already_admitted', true
        );
    end if;

    if v_inq.status not in ('new', 'reviewing') then
        raise exception 'invalid transition from %', v_inq.status using errcode = 'P0003';
    end if;

    -- Tenancy re-check. SECURITY INVOKER means this select is already filtered
    -- by RLS to the caller's parish, so a cohort from another parish is simply
    -- not found.
    select * into v_cohort
    from cohorts
    where id = p_cohort_id and parish_id = v_inq.parish_id;

    if not found then
        raise exception 'cohort not in parish' using errcode = 'P0004';
    end if;

    -- 1. Create the participant.
    insert into participants (
        first_name, last_name, email, phone, type,
        current_stage_id, status, cohort_year, parish_id, created_by
    ) values (
        v_inq.first_name, v_inq.last_name, v_inq.email, v_inq.phone, p_type,
        p_stage_id, 'active', v_cohort.name, v_inq.parish_id, auth.uid()
    ) returning id into v_participant_id;

    -- 2. Close the inquiry and bind it to the participant. The partial unique
    --    index on participant_id is the belt to FOR UPDATE's braces: even if
    --    row locking were somehow bypassed, a second insert violates it and
    --    the whole transaction rolls back.
    update inquiries
    set status = 'admitted',
        participant_id = v_participant_id,
        reviewed_by = auth.uid(),
        reviewed_at = now()
    where id = p_inquiry_id;

    -- 3. Record the initial placement in the audit trail.
    insert into stage_transitions (
        participant_id, from_stage_id, to_stage_id, date, rite_name, recorded_by, notes
    ) values (
        v_participant_id, null, p_stage_id, current_date, null, auth.uid(),
        'Admitted from public inquiry'
    );

    return jsonb_build_object(
        'participant_id', v_participant_id,
        'already_admitted', false
    );
end;
$$;

revoke all on function admit_inquiry(uuid,text,uuid,uuid) from public;
grant execute on function admit_inquiry(uuid,text,uuid,uuid) to authenticated;
```

### 4.3 Idempotency, stated precisely

The double-click scenario, step by step:

1. Click A acquires the row lock via `for update`.
2. Click B issues the same `select ... for update` and **blocks** — it does not read stale data,
   it waits.
3. A inserts the participant, sets `status='admitted'` and `participant_id`, commits.
4. B's lock is granted. It now reads the committed row: `status = 'admitted'`,
   `participant_id` set.
5. B returns `{ participant_id: <A's id>, already_admitted: true }` and writes nothing.

Both callers receive the same participant id. The UI renders success for both. One participant
exists. **No client-supplied idempotency key is needed** — the inquiry id *is* the idempotency key,
and the terminal state is the record of prior work. This is more robust than a key, because it
survives the client losing the key.

`unique (participant_id) where participant_id is not null` is the second line of defense: if row
locking were ever bypassed (a different code path, a future direct `update`), the second write
violates the index and the entire transaction rolls back. Two participants is not a possible
outcome of any interleaving.

### 4.4 Failure behavior

| Failure point | Result |
|---|---|
| Stage id invalid | FK violation on `participants.current_stage_id` → **all three writes roll back** |
| Cohort in another parish | `P0004` before any write |
| `stage_transitions` insert fails | Participant insert and inquiry update **both roll back** |
| Connection drops mid-function | Postgres aborts the transaction; nothing is committed. Contrast DATA-2, where the delete had already committed |
| Called twice concurrently | §4.3 — one participant, both callers succeed |
| Called after decline | `P0003`, no writes |

### 4.5 Where this SQL lives

**In a hand-written migration** — `drizzle/0003_inquiries.sql`, registered in
`drizzle/meta/_journal.json` — **not** in another orphan `src/db/setup-*.ts` script.
`resolve_unmarked_attendance()` lives only in `src/db/setup-functions.ts:13-26`, which has no
`package.json` script and is invisible to `db:migrate`; a fresh environment that runs migrations and
forgets the script gets runtime RPC 404s (DATABASE.md §7 issue 6). Do not repeat that for a function
on the critical path of a public feature.

Also unlike `resolve_unmarked_attendance` (`src/db/setup-functions.ts:14-25`), both new functions
set `search_path` and revoke the default `PUBLIC` execute grant.

---

## 5. Notifications

### 5.1 What exists today: nothing usable

The only outbound mail in the codebase is `supabaseAdmin.auth.admin.inviteUserByEmail`
(`src/lib/server/invite-team-member.ts:22`), which rides Supabase's built-in SMTP. That sender is
rate-limited to a handful of messages per hour, is reserved for auth templates, sends from a
Supabase-owned domain, and cannot carry arbitrary content. It is not a foundation.

### 5.2 Options

| Option | Free tier | Deliverability | Target coupling | Verdict |
|---|---|---|---|---|
| **Resend** | 3,000/mo, 100/day | Good; DKIM/SPF/DMARC guided setup | None — plain HTTPS API | **Recommended** |
| Supabase custom SMTP + Edge Function | — | Depends on the SMTP provider you still have to pick | Adds an Edge Function runtime to maintain | Rejected: does not remove the provider decision |
| SendGrid | 100/day | Good, heavier setup | None | Viable alternative; more configuration surface |
| Parish Google Workspace SMTP | Existing | Poor from cloud IPs; relay caps; risks the parish's primary domain reputation | None | **Rejected** |
| Postmark | 100/mo | Excellent | None | Viable; tighter free tier |

**Recommendation: Resend, called over plain HTTPS.** No SDK, so nothing to port if §7 changes.

**Marketplace integration: optional, not required.** On Vercel, `vercel integration add resend`
provisions `RESEND_API_KEY` into the project automatically — convenient, and the reason to prefer
Resend if Vercel wins §7. But the integration only sets an env var; a manually created API key works
identically on any target. **Do not let the notification design depend on a Marketplace
integration** while ENG-2 is open.

### 5.3 Deliverability

- **Send from a subdomain**, e.g. `ocia@mail.saintmichaelparish.org` — never the parish's primary
  domain. If this sender is ever abused, the blast radius is a subdomain, not the parish's actual
  mail.
- **SPF, DKIM, DMARC** on that subdomain. Start `p=none`, monitor two weeks, move to
  `p=quarantine`. DNS access from the parish is the real long pole here — start that conversation
  before writing code.
- `Reply-To: ocia@saintmichaelparish.org` so replies reach a human.
- **Plain-text alternative, no tracking pixels, no click wrapping.** Open tracking on a religious
  inquiry is data collection nobody consented to, and it hurts inbox placement.
- **Never put attacker-controlled text in the outbound body.** See §5.4.
- Include `List-Unsubscribe` on the acknowledgement — it improves placement and costs nothing.

### 5.4 Why the acknowledgement must leak nothing

An acknowledgement email is a read oracle. The attack: submit `victim@example.com`, read the reply,
learn something about that person. What must never appear:

- Whether the address is already a participant or has inquired before.
- Any stage, cohort, status, or date.
- Any content the *submitter* typed.

That last one is the mailbox-bombing amplifier and the least obvious. If the ack echoes "Thanks
Marriann, we received your note: *<attacker text>*", the attacker has turned our verified sending
domain into a channel for delivering arbitrary text to any inbox. **The acknowledgement body is
entirely static** — same words every time, no name, no message quotation, no submitted details.

The **HTTP response** must be equally uniform: `{ ok: true }` whether the row is the first of its
kind or the tenth duplicate, with no observable latency difference. Duplicate detection happens in
`submit_inquiry()` and governs only whether mail is *sent*; it never changes the response.

This is not abstract. Religious affiliation is GDPR Article 9 special-category data, and the schema
already carries `denomination_of_origin` and `marriage_status` (`src/db/schema.ts:157,164-172`),
which DATABASE.md §3 flags as the most sensitive fields present. Confirming "this address is in the
OCIA program" is a disclosure in itself.

### 5.5 Preventing the endpoint from becoming a spam relay

| Control | Detail |
|---|---|
| **Per-address send cap** | At most **one** acknowledgement per `email_hash` per 24h. `submit_inquiry()` returns `duplicate`; the sender honors it. Repeated submissions of a victim's address produce rows for staff and **zero** additional mail |
| **Global daily send cap** | `INQUIRY_ACK_DAILY_CAP`. On breach: stop acking, keep accepting, alert staff. A cap that stops *mail* rather than *submissions* fails in the direction that keeps a genuine inquirer's data |
| **Static body** | §5.4. No amplification value even if a send gets through |
| **Turnstile in front** | Automating the relay requires solving a challenge per message |
| **Kill switch** | `INQUIRY_ACK_ENABLED=false` disables acknowledgements without disabling the form |
| **Self-service disavowal** | "If you did not fill out this form, please ignore this message or call the parish office at …" — no link, no token, nothing clickable that could be used to confirm the address is live |

### 5.6 Staff alert

```ts
// src/lib/server/inquiry-notify.ts  (sketch)
export async function sendInquiryNotifications(input: {
    inquiryId: string
    emailHash: string
    suppressed: boolean
}) {
    if (process.env.INQUIRY_ACK_ENABLED !== "false" && !input.suppressed) {
        // Static body. No name, no message, no echo of anything submitted.
        await sendMail({
            to: "<the address that was submitted>",
            subject: "We received your OCIA inquiry",
            text: ACKNOWLEDGEMENT_BODY,
        })
    }

    // Staff alert carries NO PII — only an id and a deep link. The inquirer's
    // details stay in the database, behind auth, out of a shared mailbox and
    // out of the mail provider's logs.
    await sendMail({
        to: process.env.INQUIRY_NOTIFY_EMAIL!,
        subject: "New OCIA inquiry",
        text: `A new inquiry was received.\n\n${process.env.SITE_URL}/inquiries/${input.inquiryId}`,
    })
}
```

Immediate rather than a digest: a person who fills out this form is at a pastorally time-sensitive
moment, and the volume is a handful per week. If volume ever justifies batching, a `pg_cron` digest
is the mechanism — see §8.

Both sends are awaited *inside* a function the handler invokes with `void` (§1.1). The submission
has already committed; mail failures are logged and never surfaced to the inquirer.

---

## 6. Environment and configuration

### 6.1 The `VITE_` rule, stated once

**Any variable named `VITE_*` is inlined into the client bundle at build time and served to every
visitor.** It is not a secret, cannot be made one, and cannot be rotated without a rebuild and
redeploy. `src/lib/supabase.ts:4-5` reads two such variables via `import.meta.env` — correctly, they
are public by design.

### 6.2 New variables

| Variable | Scope | Purpose | Notes |
|---|---|---|---|
| `PARISH_ID` | **Server only** | The parish `submit_inquiry` writes to | Also fixes the hardcoded UUID at `src/lib/auth.tsx:12` (ENG-7). Not secret, but server-only so it cannot be tampered with client-side |
| `TURNSTILE_SECRET_KEY` | **Server only** | Cloudflare siteverify | **Secret.** Never `VITE_` |
| `VITE_TURNSTILE_SITE_KEY` | **Client** | Renders the widget | Public by design — this is the one new `VITE_` var, and it is correct |
| `INQUIRY_HASH_PEPPER` | **Server only** | HMAC key for `ip_hash` / `email_hash` / form nonce | **Secret.** ≥32 random bytes. Rotating it resets all rate-limit buckets and breaks dedupe for 24h — acceptable, but do it deliberately |
| `RESEND_API_KEY` | **Server only** | Outbound mail | **Secret** |
| `INQUIRY_FROM_EMAIL` | **Server only** | Verified sender, e.g. `ocia@mail.saintmichaelparish.org` | |
| `INQUIRY_NOTIFY_EMAIL` | **Server only** | Staff distribution address | |
| `INQUIRY_SUBMIT_ENABLED` | **Server only** | Kill switch — `"false"` closes the form | Changeable without a rebuild (server-only vars are read at runtime) |
| `INQUIRY_ACK_ENABLED` | **Server only** | Disable acknowledgements only | |
| `INQUIRY_ACK_DAILY_CAP` | **Server only** | Global ack ceiling | Default 100 |
| `SUPABASE_URL` | **Server only** | Server-side Supabase URL | **Also fixes an existing landmine — see below** |
| `SUPABASE_ANON_KEY` | **Server only** | Server-side anon client (§1.1) | Same value as `VITE_SUPABASE_ANON_KEY`; separate name so scoping is unambiguous |
| `SITE_URL` | **Server only** | Deep links in staff alerts | **Already required and already undocumented** — `src/lib/server/invite-team-member.ts:24` falls back to `http://localhost:3000`, so production invites silently redirect to localhost today. R-11 / ENG-10 |

### 6.3 The existing landmine this feature will trip

`src/lib/supabase-admin.ts:5` reads `process.env.VITE_SUPABASE_URL` — a **server** read of a
**client-prefixed** name, with a non-null assertion. This works locally because the whole `.env.local`
lands in the process environment. On Vercel or Netlify, a deployer who reasonably scopes `VITE_*`
variables to build-time-only makes this `undefined`, the `!` passes typecheck, and `createClient`
throws at module load.

Today that would break the settings page. Once a public page exists, the same misconfiguration can
take down a page the parish is advertising. **Introduce `SUPABASE_URL` and have `supabase-admin.ts`
prefer it** (`process.env.SUPABASE_URL ?? process.env.VITE_SUPABASE_URL`) before launch.

### 6.4 `.env.example` (BACKLOG REL-2)

There is no `.env.example` today (R-12); the five current variables are discoverable only by
grepping. Commit one, **names only, no values**, ordered by scope with an unmissable divider:

```dotenv
# =============================================================================
# CLIENT — every VITE_ value below is compiled into the browser bundle and is
# visible to anyone who loads the site. Never put a secret here.
# =============================================================================
VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_GOOGLE_PLACES_API_KEY=
VITE_TURNSTILE_SITE_KEY=

# =============================================================================
# SERVER ONLY — never prefix any of these with VITE_.
# =============================================================================
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
DATABASE_URL=
SITE_URL=
PARISH_ID=

# Public sign-up
TURNSTILE_SECRET_KEY=
INQUIRY_HASH_PEPPER=
RESEND_API_KEY=
INQUIRY_FROM_EMAIL=
INQUIRY_NOTIFY_EMAIL=
INQUIRY_SUBMIT_ENABLED=true
INQUIRY_ACK_ENABLED=true
INQUIRY_ACK_DAILY_CAP=100
```

**Fail fast, do not fall back.** Add `src/lib/server/env.ts` — a `server-only` module that parses
`process.env` through Zod at import time and throws with the missing names listed. A missing
`TURNSTILE_SECRET_KEY` must break the deploy, not silently accept every bot; a missing `SITE_URL`
must break the deploy, not email localhost links to staff. This replaces the
`process.env.SITE_URL || "http://localhost:3000"` pattern at
`src/lib/server/invite-team-member.ts:24`.

---

## 7. Deployment implications

### 7.1 The unresolved state (BACKLOG ENG-2 / R-05)

Four mutually contradictory signals:

| Signal | Says | File |
|---|---|---|
| `netlify.toml` | Netlify, publishing `dist/client` | `netlify.toml:1-3` |
| `.cta.json` | Scaffolded with the `netlify` add-on | `.cta.json:22` |
| `.vercel/project.json` | A live Vercel project is linked | — |
| `.output/nitro.json:3` | The most recent build is preset `node-server` | — |

Three facts make it worse:

1. `netlify.toml:3` uses `dir`, which is **not a valid `[build]` key** — Netlify expects `publish`.
2. It points at `dist/client`, which the current toolchain does not produce. A stale `dist/` from an
   uninstalled `@netlify/vite-plugin@2.10.2` sits on disk, so a deploy **silently ships months-old
   artifacts rather than failing**.
3. `dist/`, `.output/`, `.netlify/`, and `.vercel/` are all gitignored
   (`.gitignore:3,10,16,18`). The only deployment intent that survives a clone is the *most stale*
   signal — `netlify.toml`.

### 7.2 Why a public page makes this urgent rather than merely untidy

- **A static publish has no server.** `createServerFn` compiles to an HTTP RPC endpoint. Publishing
  `dist/client` as a static directory means `submitInquiry` 404s and the public form fails for every
  visitor — on a URL the parish is handing out.
- **Rate limiting is target-shaped.** §3.4: `getRequestIP({ xForwardedFor: true })` is only sound
  behind a proxy that overwrites the header. On a bare `node-server` it is client-controlled and the
  IP bucket is worthless. The layer-0 WAF is also platform-specific.
- **SEC-1 is open.** It is not currently established whether the linked Vercel project is publicly
  serving this app *right now*, with mock auth (`src/lib/auth.tsx:14-42`), real staff email
  addresses in the bundle, and `FOR ALL USING (true)` RLS (`src/db/setup-rls.ts:34`). Deliberately
  advertising a public URL while that is unknown is not acceptable.

### 7.3 Recommendation: **Vercel**

Set the preset explicitly at `vite.config.ts:18`:

```ts
nitro({ preset: "vercel" }),
```

Reasoning:

1. **The link already exists** (`.vercel/project.json`) — no provisioning, and SEC-1 has to be
   resolved on this project regardless. Adopting it converts an open liability into managed
   infrastructure.
2. **Vercel Firewall gives free persistent rate-limit rules and Attack Challenge Mode** — the
   layer-0 defense in §3.5, at no cost. Netlify's equivalent traffic rules are a paid-plan feature.
3. **Deployment Protection** can gate previews and, if needed, non-public routes while SEC-3 is
   outstanding — directly useful for the Phase A / Phase B split in §0.
4. **`X-Forwarded-For` is trustworthy** (§3.4), unlike self-hosted `node-server`.
5. **Marketplace provisioning for Resend** removes one manual secret (§5.2), though the design does
   not depend on it.
6. **Nitro ships a first-class `vercel` preset**, so this is a one-line config change, not a port.

**Rejected — self-hosted `node-server`:** it is what the last build produced, and it is the only
target where an in-process rate limiter would work. But it needs a host, TLS, a process manager, and
patching, from a parish with no ops staff. The operational burden is the disqualifier, not the
technology.

**Rejected — Netlify:** the config is the most stale signal in the repository, the plugin that
produced its artifacts is not installed, rate limiting costs money, and nothing here needs anything
Netlify does better.

### 7.4 Required actions before the public page ships

| # | Action | Files |
|---|---|---|
| 1 | Resolve **SEC-1** — determine whether the Vercel project is publicly serving; take it down or enable Deployment Protection; rotate both Supabase keys | `.vercel/project.json` |
| 2 | Set `nitro({ preset: "vercel" })` | `vite.config.ts:18` |
| 3 | Delete `netlify.toml`, `.netlify/`, and the stale `dist/` | — |
| 4 | Remove `"netlify"` from `chosenAddOns` | `.cta.json:22` |
| 5 | Fix **ENG-1** so `pnpm build` runs — add `"pnpm": { "onlyBuiltDependencies": ["esbuild"] }` | `package.json` |
| 6 | Add `"typecheck": "tsc --noEmit"` and clear ENG-3's 32 errors. `noEmit: true` means the build never typechecks | `package.json`, `tsconfig.json:19` |
| 7 | Configure all §6.2 variables in the Vercel dashboard, scoped correctly | — |
| 8 | Verify `nitro@3.0.1-alpha.2` (`package.json:45`) builds cleanly under the `vercel` preset. **An alpha on a public critical path with no tests — smoke-test manually before and after any bump** (R-06 / ENG-8) | — |
| 9 | Update `robots.txt` — see below | `public/robots.txt:3` |
| 10 | Document the `vercel link` step in the README; `.vercel/` stays gitignored | `README.md` |

### 7.5 `robots.txt` — a deliberate exception to SEC-8

BACKLOG SEC-8 says disallow indexing entirely. This feature changes that: the sign-up page **should**
be indexable — being findable is the point. `public/robots.txt:3` currently has an empty
`Disallow:`, which permits everything, including routes serving PII.

```
User-agent: *
Allow: /signup
Disallow: /participants
Disallow: /sponsors
Disallow: /sessions
Disallow: /settings
Disallow: /kiosk
Disallow: /inquiries
Disallow: /reports
```

`robots.txt` is a request, not a control. The authorization for those routes must be real (SEC-3,
SEC-4) regardless.

---

## 8. Observability

### 8.1 What to log

One structured JSON line per submission, emitted from `logInquiryEvent`:

| Field | Example | Why |
|---|---|---|
| `event` | `"inquiry.submit"` | Filterable |
| `outcome` | `accepted` \| `rejected_honeypot` \| `rejected_nonce` \| `rejected_challenge` \| `rejected_ratelimit` \| `rejected_validation` \| `error` | The single most useful field |
| `inquiry_id` | uuid | Correlates to the row; meaningless without database access |
| `parish_id` | uuid | Multi-parish readiness |
| `ip_hash` | HMAC prefix, 12 chars | Correlate an attacker across requests **without storing an IP** |
| `email_domain` | `"gmail.com"` | Domain only, never the local part — a burst from one disposable domain is a strong bot signal |
| `ua_family` | `"Chrome"` | Coarse; not the full UA string |
| `duplicate` | bool | Whether the ack was suppressed |
| `challenge_action` | Turnstile `action`/`cdata` | Distinguishes challenge failure from challenge absence |
| `bucket_hits` | `{ ip: 3, global: 47 }` | Watch the limiter approach its ceiling before it fires |
| `latency_ms` | int | A rising p95 is the first sign of a flood |
| `pg_code` | `"P0001"` | Postgres SQLSTATE only — never the message |

### 8.2 What must NEVER be logged

Absolute, no exceptions, no debug-only carve-out:

- `first_name`, `last_name`, full `email`, `phone`, address fields, `date_of_birth`
- `message` — free text, the field most likely to contain something deeply personal
- `baptized`, `baptized_tradition`, `denomination_of_origin`, `marriage_status` — GDPR Art. 9
  special-category data (`src/db/schema.ts:157,164-172`)
- **Raw IP addresses.** Hash with `INQUIRY_HASH_PEPPER`, always
- The request body, in whole or part — no `console.log(data)`, no `JSON.stringify(input)`
- Any Supabase key, `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, or the pepper
- Raw Postgres error messages — they name columns and constraints, and
  `throw new Error(profileError.message)` (`src/lib/server/manage-team-member.ts:28`) forwards them
  to the caller. Map SQLSTATE to a code; log the code

Rationale that is easy to forget: on a serverless host these lines go to a **retained log drain**
accessible to anyone with project access. A parishioner's name and the sentence "I am leaving my
church and my marriage is complicated" in a log drain is a disclosure whether or not anyone reads
it. The database at least has (eventually) RLS. Logs have nothing.

The staff alert email follows the same rule (§5.6): an id and a link, never a name.

### 8.3 Detecting a flood

Volume context: this parish will see **single-digit inquiries per week**. Anything with two digits
in an hour is an incident, not a busy day.

| Signal | Query / source | Threshold |
|---|---|---|
| Submission rate | `select count(*) from inquiries where created_at > now() - interval '1 hour'` | `> 20/hr` → alert |
| Source concentration | `count(distinct ip_hash) / count(*)` over the last hour | `< 0.2` → one source; block that hash |
| Source dispersion | Same ratio near `1.0` **with** high volume | Distributed — enable Vercel Attack Challenge Mode |
| Limiter effectiveness | `rejected_ratelimit / total` | Rising with `accepted` **flat** = working. Rising with `accepted` **also** rising = the limits are too loose |
| Challenge failure rate | `rejected_challenge / total` | A sustained spike means either an attack or a broken Turnstile config — check the widget renders before assuming attack |
| Ack send volume | Resend dashboard vs. `INQUIRY_ACK_DAILY_CAP` | Approaching the cap = probable relay attempt |
| Latency p95 | `latency_ms` | Rising p95 on the public endpoint precedes DB saturation |

**Alerting with no new infrastructure:** a `pg_cron` job every 15 minutes that runs the rate query
and, on breach, calls the same Resend endpoint to notify `INQUIRY_NOTIFY_EMAIL`. `pg_cron` runs
inside Supabase, works identically on every §7 target, and there is already an independent case for
adopting it (DATABASE.md §7 issue 3 — `resolve_unmarked_attendance` fires on page load rather than
on a schedule). This is the "prefer platform-native primitives" choice.

**Response playbook:**

1. `INQUIRY_SUBMIT_ENABLED=false` — a server-only env var, so an env change and redeploy closes the
   form in about a minute without a code change. The page renders "sign-ups are temporarily closed,
   please call the parish office."
2. Vercel Firewall: block the offending IP or enable Attack Challenge Mode (§7.3).
3. Triage the accumulated rows: `update inquiries set status='spam' where ip_hash = $1 and status='new'`.
4. If mail was involved, `INQUIRY_ACK_ENABLED=false` to protect sender reputation while the
   submission path stays open.

Note step 1 depends on §7 being resolved — you cannot change an env var quickly on a deployment
target that does not exist.

---

## 9. Open questions

| # | Question | Owner | Blocks |
|---|---|---|---|
| 1 | Is the Vercel project publicly serving right now? (SEC-1) | infrastructure | Everything |
| 2 | Who controls DNS for `saintmichaelparish.org`? SPF/DKIM/DMARC records are required for §5 | parish staff | Notifications |
| 3 | Does the director want the acknowledgement at all, or would a "we'll call you within 3 days" on-page confirmation suffice? Not sending is the safest design | product | §5 |
| 4 | Should `PARISH_ID` be an env var or resolved from the request hostname? Env var is right for one parish; hostname is right the moment there are two (CAP-9) | backend | §1.1 |
| 5 | Retention policy for declined and spam inquiries — these hold PII with no pastoral value after triage. Propose: purge `spam` at 30 days, `declined` at 12 months, via `pg_cron` | product + backend | Post-launch |
| 6 | Is a minor allowed to submit this form unaccompanied? PRIV-2 notes confirmation candidates are frequently 13–17 and nothing in the schema distinguishes them. An anonymous public form collecting a minor's contact details without parental consent is a distinct legal exposure | product + legal | **Launch** |
