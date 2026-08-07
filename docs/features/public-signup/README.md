# Feature — Public Sign-Up ("Becoming Catholic")

**Status:** Designed, not built. **Designed:** 2026-08-07 by a nine-agent team.
**Integrated by:** `reviewer-integrator` role.

A public, unauthenticated page where someone interested in becoming Catholic can reach the parish.
Submissions land in an **intake queue** for a director to respond to personally.

This document is the reconciled spec. The nine source designs sit beside it and carry the detail:

| Document | Owner | Covers |
|---|---|---|
| [domain.md](domain.md) | ocia-domain-expert | Question set, canonical derivation, intake workflow |
| [content.md](content.md) | content-designer | Every user-facing string, tone guide, delighters |
| [threat-model.md](threat-model.md) | security-privacy | Threats, bot mitigation, minimization, consent, minors |
| [access-control.md](access-control.md) | supabase-engineer | RLS, grants, the anon problem |
| [data-model.md](data-model.md) | data-architect | `inquiries` schema, enums, DB-1 migration, retention |
| [backend.md](backend.md) | backend + infrastructure | Server functions, rate limiting, email, deployment |
| [frontend.md](frontend.md) | frontend-engineer | Routing, form architecture, patterns |
| [ux.md](ux.md) | ux-architect | Flow, states, disclosure, review queue, patterns |
| [ui.md](ui.md) | ui-designer | The Narthex layer, Illuminated Margin, motion |

---

## What we are building

A stranger — possibly lapsed, possibly from another faith or none, possibly nervous — finds
**"Becoming Catholic"**, fills in a short form, and hears back from a real person. A director sees
the inquiry in a queue, has a conversation, and later admits them to a cohort as a participant.

**What this is not:** an application, an approval workflow, or a self-enrollment portal.

---

## Settled decisions

### D1 — An intake queue, not a moderated approval queue

**Changed during design.** The original framing was "moderated review queue," which would have led
to an Approve/Reject UI. The domain expert corrected it: **the Church does not reject inquirers.**
Readiness is not judged at sign-up; it is discerned months later at the Rite of Acceptance.

The queue's primary action is **"log the conversation."** Outcomes are *admit · refer · hold ·
awaiting response*, with `decline` a rare, director-only exception. Same table, same access rules,
materially different UI.

### D2 — A separate `inquiries` table

Two independent reasons, the second decisive:

1. Unverified public input must never enter the sacramental record directly.
2. **`participants.type`, `cohort_year`, and `current_stage_id` are all `notNull`**
   (`src/db/schema.ts:147-158`). There is no way to represent "baptismal state not yet determined"
   in `participants` without lying in three columns.

The existing walk-in `status: "pending"` path (`src/hooks/use-walk-in.ts:23`) is a second intake
queue and should migrate onto this model rather than persist beside it.

### D3 — The form never asks for a canonical type, and nothing auto-derives one

`catechumen` means *unbaptized*. That is a determination from evidence, not a self-declaration.
BACKLOG DOM-3 already shows silent defaulting to `catechumen` is a live bug.

The form asks plain-language questions. **The queue stores raw answers and must not derive
`participants.type` — not even as a suggested default.** Only a director sets it, at review, with a
recorded rationale.

Derivation rule (director-facing guidance, never automated):

| Evidence | Type |
|---|---|
| Never baptized, or baptism invalid | `catechumen` |
| Valid baptism, Catholic | `confirmation_candidate` (refer if already confirmed and communicant) |
| Valid baptism, non-Catholic | `candidate` — *received into full communion*, never re-baptized |
| **Doubtful** baptism | **`candidate`**, flagged for private conditional baptism — **never `catechumen`** |
| Insufficient information | **Not determined.** Admit to Inquiry anyway. |

> **A missing certificate is not a doubtful baptism.** One credible witness affidavit settles it.
> `proof_provided` (`schema.ts:227`) currently collapses these two very different cases.

### D4 — Submission goes through a server function only

**No anon grant. No anon RLS policy. `inquiries` is closed to `anon` entirely.**

This resolved a three-way split between agents — see [Conflict C1](#c1--the-anon-write-path).

### D5 — Deploy target is Vercel

`nitro({ preset: "vercel" })` in `vite.config.ts`. Resolves BACKLOG ENG-2, which this feature
promotes from housekeeping to launch-blocking: `netlify.toml` currently publishes a static
`dist/client`, which **has no server**, so the form would 404 for every visitor.

---

## Resolved conflicts

Nine agents produced six genuine contradictions. Each is recorded with its resolution.

### C1 — The anon write path

Every agent specified something different:

| Agent | Proposal |
|---|---|
| supabase-engineer | No policy, no grant; server function only |
| backend-engineer | `SECURITY DEFINER submit_inquiry()` **granted to `anon`** |
| data-architect | **Anon `INSERT`-only RLS policy** shipped in the migration |

**Resolution: supabase-engineer's, with backend-engineer's rationale preserved.**

The deciding axis is rate limiting. Under either of the latter two, the browser talks **directly to
`*.supabase.co`** and the edge is never in the request path. The honeypot, the HMAC dwell-nonce, and
Turnstile all live in the server function — so a bot that finds the RPC or REST URL bypasses every
bot mitigation and is bounded only by the Postgres counter.

Backend-engineer was right that pointing a service-role key at a public endpoint is how SEC-5
happened. That concern is preserved differently: **capability reduction comes from the function's
narrow contract, not from the key's scope.** `submit_inquiry()` inserts one row into one table with
server-derived tenancy and no client-supplied privileged column. A service-role client that can call
only that function is bounded by the function.

`REVOKE EXECUTE ON submit_inquiry() FROM anon, PUBLIC` is the single most important grant statement
in the feature.

### C2 — How many fields

Domain wanted ~14 questions; security insisted on 8 inputs on one phone screen. Both were right
about their own concern.

**Resolution: security's set is the required core; domain's remainder becomes the optional
expandable section.** This is exactly the progressive disclosure the feature calls for, now with a
principled rule for what goes where rather than a judgment call.

### C3 — The URL

Content proposed `/becoming-catholic` (SEO, human-readable); frontend proposed `/join`.

**Resolution: `/becoming-catholic` is canonical.** `/join`, `/rcia`, and `/ocia` redirect to it.
Being *found* matters as much as being understood, and nobody searches for "join". Confirmation
lives at `/becoming-catholic/thank-you`.

### C4 — Date of birth

UX placed DOB in the optional section; security and data-model both excluded it entirely.

**Resolution: excluded.** `is_adult` binary only, with guardian fields on the minor branch. DOB is
not needed to have a first conversation, it is PII, and the `inquiries` schema has no column for it.

### C5 — Duplicate handling

**Converged independently.** Both supabase-engineer and data-architect rejected `UNIQUE(email)` —
a distinguishable "already exists" is a membership oracle for religious affiliation, and
**families share an email address**, so it would reject the second family member on a public form.

**Resolution:** a narrow partial unique on
`(cohort_id, lower(email), lower(first_name), lower(last_name)) WHERE status='new'` — catches the
impatient double-submitter, passes families — plus `UNIQUE(submission_token)` for idempotency. Both
conflicts absorb with `ON CONFLICT DO NOTHING` and return an identical success page. Anything
fuzzier is a soft `possible_duplicate` flag; nothing auto-merges.

### C6 — Bulk actions

CAP-5 was offered as an opportunity; UX **refused bulk Admit** specifically.

**Resolution: refusal upheld.** Admitting requires setting a canonical type, so bulk admit would
apply a *default* type to a batch — DOM-3 at scale, fifteen people at once. The Selection Action Bar
pattern still ships for safe operations (assign reviewer, mark contacted, archive spam).

---

## The form

### Core — always visible

| Field | Required | Notes |
|---|---|---|
| First name | Yes | |
| Last name | Yes | |
| Email **or** phone | Yes — as a group | At least one. Requiring email excludes older inquirers. |
| "Have you been baptized?" | Yes | Yes · No · **I'm not sure** — a peer option, not a footnote |
| "Was it a Catholic church?" | If baptized | Revealed inline on Yes |
| "Which church or tradition?" | No | Free text. **Never** a denomination dropdown — Art. 9 data |
| Message | No | Stays in core deliberately — where *"I'm nervous"* arrives |
| 18 or older? | Yes | Binary. Minor branch adds guardian name, contact, relationship |
| Consent | Yes | Unticked by default |

If the answer is **No**, there are no follow-up questions — just *"Good to know — that's where a lot
of people start."* The person with the least religious background gets the least interrogation.

### Optional — one collapsed disclosure

Preferred name · city (not street address) · language · best time to reach you · who invited you ·
been to Mass here before · anything about your church background.

**Never asked on a public form:** street address, marriage status (the model is known wrong —
DOM-9/10 — and it is the conversation's job), structured denomination, certificates, cohort, stage,
type, immigration status.

---

## Access control

```
anon ──► /becoming-catholic (SSR, zero queries) ──► submitInquiry (server fn)
                                                      │ honeypot · dwell nonce · Turnstile
                                                      │ Zod · server-derived tenancy
                                                      ▼
                                            submit_inquiry()  SECURITY DEFINER
                                            REVOKE EXECUTE FROM anon, PUBLIC
                                            atomic rate-limit counter + INSERT
                                                      ▼
                                                  inquiries
                                            (no anon policy, no anon grant)
```

Staff read/triage endpoints share one `requireStaff(permission)` middleware, authenticate from the
Supabase session, and return a **user-scoped** client so RLS still bounds them and `auth.uid()`
populates audit columns.

### Three findings that outlive this feature

1. **Permissive RLS policies are OR-ed.** If `inquiries` is ever added to the table array at
   `setup-rls.ts:15-26`, the blanket `FOR ALL USING (true)` ORs with every scoped policy and the
   queue goes world-readable — no error, no failing test. Needs a CI assertion on `pg_policies`.
2. **`profiles` must be locked first.** Role-based policies call `auth_role()`, which reads
   `profiles` — and `profiles` carries the same blanket policy, so **`anon` can currently run
   `UPDATE profiles SET role='director'`**. Every role-based policy is worth exactly as much as the
   `profiles` write policy, which today is nothing.
3. **SEC-4 will break the kiosk**, which reads the roster as `anon` today. That is the realistic
   path by which someone reverts RLS under pressure and silently removes this feature's guarantees.
   Plan it as a companion workstream.

---

## Design

**The Narthex layer** — a distinct public shell built *entirely from existing tokens*.

Not a second aesthetic by preference, but by structural necessity: `html` and `body` are
`overflow:hidden` (`src/styles.css:191-199`) and the only scroll container is `.content-panel`
(`:249-258`). `/login` and `/kiosk` escape via `__root.tsx:54-55` only because each fits one
viewport. A page with a hero and a disclosure will not.

Since a shell must exist anyway, it is governed by one law:

> **A public surface may add scale, air, and atmosphere. It may not add a colour, a typeface, an
> easing curve, or a shadow.**

The kiosk is the cautionary precedent — an undocumented second dialect that drifted into raw
emerald and zinc.

**Atmosphere: the Illuminated Margin.** The text block stays clean; the margins carry the ornament.
Four CSS-only layers — a vellum ground, a hairline manuscript rule with eyebrows in a dedicated
margin track, a gold drop-cap versal, and a "clerestory band" of seasonal slivers behind the
masthead: stained-glass *light on a wall*, not a window. Confirmation ends on a **wax seal**, not a
green check.

Explicitly rejected: purple gradients, blurred orbs, stock photography, cross/dove clip-art,
glassmorphism.

**Delighters:** the season knows you (liturgical line in the header — *gated on DOM-5/DOM-7*) · the
candle (one 900ms finite glow, not the kiosk's infinite pulse) · "I'm not sure" producing
reassurance instead of an error · the name echo on blur · the saved-draft whisper, shown once.

---

## Patterns this feature establishes

The feature is the vehicle for app-wide improvement. Each pattern names its first migration target.

| Pattern | Closes | First migration |
|---|---|---|
| **`FormField`** — label association + `aria-describedby` structural | A11Y-1, A11Y-2 | `settings/index.tsx:2077-2090` — one 14-line fix closes 14 of 62 unassociated labels |
| **State Ladder / `QueryState`** — `isError → isPending → empty → data`, error branch **required** | UX-1, UX-2 | Every list screen |
| **`ErrorState` card** | UX-1 | `sponsors.tsx:546,956` |
| **`OptionalSection`** | — | `participants/new.tsx:267,505,608` (three disclosures → one) |
| **`useDraft`** — allow-listed persistence | — | Replaces `use-persisted-state.ts` |
| **Idempotent Submit** | — | All create forms |
| **Inline Undo Strip** | UX-3 | Honest substitute for the absent toast system |
| **`ConfirmDialog`** (Radix) | A11Y-5, UX-8 | The nine hand-rolled modals |
| **44px `touch` size variant** | A11Y-6 | `ui/button`, `ui/input` |
| **Query-key registry** — invalidate by prefix; `setQueryData` only on the exact key a hook reads | DB-3 | `use-sponsors.ts:68-72` |
| **Selection Action Bar** | CAP-5 | Review queue (safe operations only) |
| **One liturgical map returning *tokens*, not class strings** | UI-1 | The class-string shape is *why* it was copied twice |

---

## Known blockers

| Blocker | Why it gates launch |
|---|---|
| **REL-1** — zero git commits | Nothing is recoverable |
| **SEC-1** — deployment status unknown, keys unrotated | Assume exposure |
| **SEC-2** — real staff emails + `"password"` in client source | Real people's details |
| **SEC-3** — real auth | "Only staff may read these" is unimplementable with `auth.uid()` always NULL |
| **SEC-4** — RLS | **The privacy notice is a lie until this lands.** You cannot promise confidentiality while `USING (true)` grants `PUBLIC` read |
| **SEC-8** — `robots.txt` | First page that *wants* indexing; currently `Disallow:` is empty |
| **ENG-2** — deploy target | A static publish has no server; the form 404s |
| **DB-2** — migration drift | New migrations stack on an inconsistent baseline |
| **DOM-5 / DOM-7** — liturgical bugs | Seasonal delighters would name the wrong season |
| **PRIV-2** — minor flag | Must survive promotion to `participants` |

**One blocking accessibility fix:** `disclosure.tsx:50-65` always renders children — collapse is
CSS-only with no `hidden` or `inert`, so collapsed fields stay tabbable. On a public form that is a
keyboard dead end. It already affects the three disclosures on `participants/new.tsx`.

---

## Open questions for humans

**Pastor (4):** the RCIA-gloss line; "nobody reads it looking for a reason to say no"; the
come-to-Mass invitation; whether any seasonal copy needs review.

**Director (8):** who owns the queue and its response-time commitment; what "refer" means locally;
whether declines are ever recorded; cohort naming; language options; whether minors are accepted
unaccompanied; retention period; who receives staff alerts.

**Engineering (3):** confirm the Vercel target; DNS access for a sending subdomain; whether SEC-3
lands before or alongside this feature.

> **Nobody currently owns the queue.** An unanswered form is worse than no form — someone works up
> the courage to contact a church and hears nothing. Assigned reviewer and an aging indicator are
> launch requirements, not polish.
