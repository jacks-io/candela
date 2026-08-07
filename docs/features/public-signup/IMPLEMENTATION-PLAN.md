# Implementation Plan — Public Sign-Up

Multi-agent build plan for the ["Becoming Catholic"](README.md) feature.

**Ordered by dependency, not severity.** Several steps are unsafe or wasted out of order — RLS
before auth locks everyone out, migrations before drift reconciliation stack on a bad baseline, and
seasonal copy before DOM-5 names the wrong season.

Agents are from the [standing team](../../AGENT-TEAM.md) in `.claude/agents/`.

---

## Shape of the work

```mermaid
flowchart TD
    W0["<b>Wave 0 — Unblock</b><br/>git · deploy target · drift<br/><i>nothing is safe before this</i>"]
    W1["<b>Wave 1 — Foundations</b><br/>real auth · lock profiles · RLS<br/><i>gates everything below</i>"]
    W2["<b>Wave 2 — Data</b><br/>inquiries · cohort FK · enrollment state"]
    W3["<b>Wave 3 — Server</b><br/>submit_inquiry · rate limit · staff endpoints"]
    W4["<b>Wave 4 — Primitives</b><br/>FormField · QueryState · ConfirmDialog<br/><i>reusable, not signup-specific</i>"]
    W5["<b>Wave 5 — Public page</b><br/>Narthex shell · form · confirmation"]
    W6["<b>Wave 6 — Intake queue</b><br/>triage · derive type · promote"]
    W7["<b>Wave 7 — Verify & launch</b><br/>a11y · security · docs · go/no-go"]

    W0 --> W1 --> W2 --> W3 --> W5 --> W6 --> W7
    W0 --> W4 --> W5
    W2 --> W6
```

Waves 2–4 parallelize once Wave 1 lands. Wave 4 depends only on Wave 0 and can start immediately —
it is the natural place to begin while auth is in flight.

---

## Wave 0 — Unblock

**Nothing else is safe until these land.** No feature work should begin in parallel.

| # | Task | Agent | Backlog | Effort |
|---|---|---|---|---|
| 0.1 | `git init`, initial commit, push to a remote | — | REL-1 | S |
| 0.2 | Determine if the Vercel project is publicly deployed; take down or protect. **Rotate anon + service-role keys** | infrastructure · security-privacy | SEC-1 | S |
| 0.3 | Strip real staff emails and `"password"` from `login.tsx:113-130`, `auth.tsx:17-39` | security-privacy | SEC-2 | S |
| 0.4 | Resolve deploy target → **Vercel**, `nitro({ preset: "vercel" })`. Delete the stale `dist/`; fix `netlify.toml` or remove it | infrastructure | ENG-2 | M |
| 0.5 | Fix `pnpm build` (`"pnpm": {"onlyBuiltDependencies": ["esbuild"]}`); add a `typecheck` script | infrastructure | ENG-1, ENG-3 | S |
| 0.6 | Reconcile migration drift — `created_by` appears **0 times** in `drizzle/*.sql`. Generate a reconciliation migration. **Never `db:push`** | data-architect | DB-2 | M |
| 0.7 | Fix `supabase-admin.ts:5` — reads `process.env.VITE_SUPABASE_URL!`; `undefined!` crashes the server bundle at module load where `VITE_*` is build-time-only | backend | — | S |
| 0.8 | CI: `typecheck` · `biome check` · `test` · `build` | infrastructure | ENG-4 | M |

**Exit:** clean `tsc`, green CI, one deploy target, a reconciled migration baseline, rotated keys.

---

## Wave 1 — Security foundations

**The gate.** `auth.uid()` is `NULL` today, so every policy below is meaningless until 1.1 lands.

| # | Task | Agent | Backlog | Effort |
|---|---|---|---|---|
| 1.1 | **Real Supabase Auth** replacing the localStorage shim (`auth.tsx:14-42`). Fixes invited-teammate sign-in (PERM-3) as a side effect | supabase · frontend · backend | SEC-3 | L |
| 1.2 | **Lock `profiles` first.** `anon` can currently `UPDATE profiles SET role='director'`, so every role-based policy inherits its weakness | supabase | SEC-4 | M |
| 1.3 | Replace the blanket dev policy on the remaining 9 tables, scoped by parish + role, **always with an explicit `TO` clause** | supabase | SEC-4 | L |
| 1.4 | **Companion: fix the kiosk**, which reads the roster as `anon` and *will* break under 1.3. Includes the PRIV-1 fail-open cohort filter (`kiosk:47-49`, `use-participants.ts:21`) | frontend · supabase | PRIV-1 | M |
| 1.5 | Caller auth on the 3 existing service-role functions; fix `updateTeamMember` privilege escalation | backend · security-privacy | SEC-5, SEC-6 | M |
| 1.6 | CI assertion on `pg_policies` — fails if any table carries a permissive `USING (true)` policy | qa · supabase | — | S |
| 1.7 | `robots.txt` — disallow now, allow `/becoming-catholic` at launch | infrastructure | SEC-8 | S |

> **1.4 is the one most likely to be skipped and most likely to cause a production revert.** RLS
> breaking the kiosk mid-session is exactly how someone re-runs `setup-rls.ts` under pressure and
> silently removes every guarantee this feature depends on.

**Exit:** staff authenticate for real; no table carries a permissive policy; the kiosk still works.

---

## Wave 2 — Data model

| # | Task | Agent | Backlog | Effort |
|---|---|---|---|---|
| 2.1 | `inquiries` table — 6 `pgEnum`s, 9 `CHECK`s, 11 indexes, `deleted_at`, `updated_at` trigger. **No anon policy** | data-architect | — | L |
| 2.2 | `submitter_fingerprint` — daily-salted HMAC of IP‖UA, salts destroyed at 30 days. **No raw IP** | data-architect · security-privacy | — | S |
| 2.3 | Partial unique on `(cohort_id, lower(email), lower(first_name), lower(last_name)) WHERE status='new'` + `UNIQUE(submission_token)`. **No `UNIQUE(email)`** | data-architect | — | S |
| 2.4 | **DB-1 cohort FK, expand→migrate→contract.** Add nullable `cohort_id` + `CONCURRENTLY` indexes → backfill (raise on unmatched) + bidirectional sync trigger → `CHECK NOT VALID`→`VALIDATE`→`SET NOT NULL` → drop `cohort_year` behind a soak | data-architect | DB-1 | L |
| 2.5 | `cohorts.enrollment_state` (`draft｜open｜closed`) + signup window, **orthogonal to `is_active`**; two partial unique indexes (one active, one open per parish) | data-architect | CAP-3 | M |
| 2.6 | `promote_inquiry()` — one transaction, `security invoker`, idempotent (a double-clicked Admit must not create two participants) | data-architect · backend | — | M |
| 2.7 | `pg_cron` retention job — `SET search_path`, `EXECUTE` revoked from `PUBLIC` | data-architect | — | S |
| 2.8 | PRIV-2 minor flag, and verify it **survives promotion** to `participants` | data-architect · security-privacy | PRIV-2 | M |

**Exit:** migrations apply cleanly from scratch; `participants` joins cohorts by FK; a fresh
`db:migrate` produces a schema the hooks can actually write to.

---

## Wave 3 — Server

| # | Task | Agent | Effort |
|---|---|---|---|
| 3.1 | `submit_inquiry()` — `SECURITY DEFINER`, atomic rate-limit counter + insert, server-derived tenancy. **`REVOKE EXECUTE FROM anon, PUBLIC`** | backend · supabase | M |
| 3.2 | `submitInquiry` server fn — honeypot · HMAC dwell nonce (3s floor, **no ceiling**) · Turnstile · Zod. Constant `200` on every path | backend · security-privacy | L |
| 3.3 | Shared Zod schema in `src/lib/schemas/inquiry.ts`, consumed by TanStack Form and `inputValidator` | backend · frontend | M |
| 3.4 | `requireStaff(permission)` middleware → user-scoped client, so RLS still bounds staff endpoints | backend | M |
| 3.5 | `admitInquiry` · `declineInquiry` · `triageInquiry` | backend | M |
| 3.6 | Circuit breaker at 40/hr with a kill switch | backend · security-privacy | S |
| 3.7 | Notifications via Resend over plain HTTPS. **Staff alert carries an id and link, zero submitter content. Acknowledgement body entirely static** — no name, no echo | backend | M |
| 3.8 | `.env.example` + every new var documented; `VITE_` never on a secret | infrastructure | S |

> **3.1's `REVOKE` is the single most important statement in the feature.** Without it, a bot calling
> the RPC directly bypasses the honeypot, the nonce, and Turnstile.

**Exit:** a submission works end to end; direct RPC and REST calls as `anon` are both denied.

---

## Wave 4 — Reusable primitives

**Not signup-specific.** This is where the feature pays for itself across the app. Depends only on
Wave 0 — start it while auth is in flight.

| # | Task | Agent | Backlog | Effort |
|---|---|---|---|---|
| 4.1 | `ui/field.tsx` (`FormField`) — label association + `aria-describedby` structural | ui · accessibility | A11Y-1, A11Y-2 | M |
| 4.2 | **Fix `disclosure.tsx:50-65`** — collapsed children stay tabbable (no `hidden`/`inert`). **Blocking** | accessibility · frontend | — | S |
| 4.3 | `QueryState` / State Ladder with a **required** error branch | frontend · ux | UX-1 | M |
| 4.4 | `ErrorState` card + route `errorComponent`s with a phone-number off-ramp | frontend · content | UX-1, UX-2 | M |
| 4.5 | `ConfirmDialog` on Radix | frontend · accessibility | A11Y-5, UX-8 | M |
| 4.6 | 44px `touch` size variant on `ui/button`, `ui/input` | ui · accessibility | A11Y-6 | S |
| 4.7 | Global `prefers-reduced-motion` (exempt `.kiosk-countdown` — it conveys state) | ui · accessibility | A11Y-7 | S |
| 4.8 | Global `:focus-visible` rule | ui · accessibility | A11Y-4 | S |
| 4.9 | `useDraft` — allow-list persistence that **never writes `baptized`, `baptismTradition`, or `message`** to disk, asserted by test | frontend · security-privacy | — | M |
| 4.10 | Query-key registry + the rule: invalidate by prefix, `setQueryData` only on the exact key a hook reads. **Fixes DB-3 outright** | frontend | DB-3 | M |
| 4.11 | **One liturgical map returning tokens, not class strings** — the class-string shape is why it was copied twice | ui | UI-1 | S |
| 4.12 | Fix `SEASON_MAP` (0/6 keys) and `RANK_MAP` (`WEEKDAY`→`FERIA`); Easter Vigil off-by-one | ocia-domain · frontend | DOM-5, DOM-6, DOM-7 | S |
| 4.13 | Define `animate-shake` (used at `kiosk:1199`, exists nowhere) | ui | DEAD-4 | S |
| 4.14 | Delete `mock-data.ts` and `routes/reports/index.tsx`; fix the 10 router `search` props | frontend | DEAD-1, DEAD-2, ENG-3 | M |

**Exit:** primitives exist and are adopted by at least one existing screen each, proving they are
reusable rather than bespoke.

---

## Wave 5 — The public page

| # | Task | Agent | Effort |
|---|---|---|---|
| 5.1 | `_public` pathless layout via `staticData: { shell: "public" }`; `__root.tsx` derives chrome **and** auth exemption from one source, deleting both `startsWith` checks at `:54-55` and the `PUBLIC_ROUTES` array at `:107` | frontend | M |
| 5.2 | **Module-graph test: the public tree makes zero queries.** The kiosk reading the whole roster with the anon key is the precedent to reject | frontend · qa | M |
| 5.3 | Narthex shell + Illuminated Margin (vellum ground, manuscript rule, drop-cap versal, clerestory band) — **existing tokens only** | ui | L |
| 5.4 | The form: core fields, inline conditional, `OptionalSection`, group validation for email-or-phone | frontend · ux | L |
| 5.5 | All four states + the post-submit summary that **expands the collapsed disclosure before focusing** an invalid field | frontend · ux | M |
| 5.6 | Copy deck from [content.md](content.md); `/becoming-catholic` canonical, `/join` `/rcia` `/ocia` redirect | content · frontend | M |
| 5.7 | Confirmation page + wax seal; SEO/OG meta | frontend · ui · content | M |
| 5.8 | Delighters — season line (**gated on 4.12**), finite candle glow, name echo on blur, draft whisper | ui · ux | M |
| 5.9 | Minor branch — guardian fields, and what changes when a minor submits | frontend · security-privacy | M |

**Exit:** a stranger can complete the form on a phone, by keyboard, and with a screen reader.

---

## Wave 6 — The intake queue

**Build as intake, never approval.** Primary action is *log the conversation*.

| # | Task | Agent | Effort |
|---|---|---|---|
| 6.1 | Triage list — assigned reviewer + **aging indicator** (launch requirements, not polish) | ux · frontend | M |
| 6.2 | Detail view: raw answers verbatim. **Nothing derives a type — not even a suggested default** | frontend · ocia-domain | M |
| 6.3 | Director-facing derivation guidance inline + required `derived_type_rationale` | ocia-domain · content | M |
| 6.4 | Outcomes: admit · refer · hold · awaiting response. `decline` rare, director-only | frontend · ux | M |
| 6.5 | Promote → participant via `promote_inquiry()`; inquiry row **retained** for audit | frontend · backend | M |
| 6.6 | Selection Action Bar — safe operations only. **No bulk Admit** | ux · frontend | M |
| 6.7 | Soft `possible_duplicate` flag; nothing auto-merges; `duplicate → new` reversible | frontend | S |
| 6.8 | Migrate the walk-in `pending` path (`use-walk-in.ts:23`) onto this model | frontend · ocia-domain | M |

**Exit:** a director can take an inquiry from arrival to admitted participant without touching SQL.

---

## Wave 7 — Verify and launch

| # | Task | Agent | Effort |
|---|---|---|---|
| 7.1 | Tests: domain logic, the derivation rule, rate limiting, draft allow-list, cohort scoping. **Every fixed backlog item gets a regression test naming its ID** | qa | L |
| 7.2 | Full WCAG 2.2 AA audit of both surfaces — keyboard, screen reader, contrast in both themes, 44px, reduced motion | accessibility | M |
| 7.3 | Security verification — run the [go/no-go checklist](threat-model.md); prove `anon` cannot SELECT or INSERT `inquiries`, and cannot call `submit_inquiry()` directly | security-privacy · qa | M |
| 7.4 | Trigger the circuit breaker in staging; observe the purge job delete a real row | qa · backend | S |
| 7.5 | Export sanitizer for leading `= + - @` (CSV injection) | backend · security-privacy | S |
| 7.6 | Gate `TanStackDevtools` behind `import.meta.env.DEV` — panels don't ship today, but the event-bus code does | frontend | S |
| 7.7 | Analytics: views · starts · completions · per-field drop-off · spam-rejection rate · **queue aging**. First-party, aggregate-only, no PII | analytics | M |
| 7.8 | Update `docs/`: PRODUCT, DATABASE, UI-SYSTEM, UX-PATTERNS, BACKLOG; write parish-staff guidance | tech-writer | M |
| 7.9 | Resolve the 15 open questions — 4 pastor, 8 director, 3 engineering | product-strategist | — |
| 7.10 | Final integration review | reviewer-integrator | M |

---

## Launch gate

Every one must be true before the page is publicly reachable.

- [ ] REL-1, SEC-1, SEC-2, SEC-3, SEC-4, SEC-8, ENG-2, DB-2 complete
- [ ] `anon` proven — by test — unable to SELECT or INSERT `inquiries`, or call `submit_inquiry()`
- [ ] `profiles` locked; no table carries a permissive `USING (true)` policy; CI asserts it
- [ ] The kiosk still works under the new policies
- [ ] Circuit breaker triggered once in staging; purge job observed deleting a real row
- [ ] Notification email verified to carry **zero** submitter content
- [ ] Minor flag survives promotion to `participants`
- [ ] DOM-5/DOM-7 fixed, or all seasonal copy removed
- [ ] **A named person owns the queue, with a response-time commitment the parish can meet**
- [ ] Pastor has signed off on the four flagged copy lines
- [ ] Keyboard and screen-reader completion verified end to end

> The last two are not engineering tasks, and neither is optional. A form nobody answers is worse
> than no form at all.

---

## Sequencing notes

**Do not build Waves 5–6 first.** They are the visible part, and every one of their guarantees —
"only staff can read this", "your information is private", "we will get back to you" — is false
until Waves 0–1 land. Shipping the page early means publishing a promise the database does not keep.

**Wave 4 is the highest-leverage work in this plan** and the only wave with no dependency on auth.
It is where "improve the UI and UX of the entire application" actually happens: `FormField` closes
14 unassociated labels in one 14-line change, `QueryState` closes the app-wide missing error state,
and the query-key registry fixes DB-3 outright. If the feature stalls for any reason, Wave 4 still
leaves the codebase materially better.

**A two-phase ship is available if auth slips.** Phase A — Waves 0–5, the public form writing to
`inquiries` with the queue behind a feature flag. Phase B — Wave 6, once SEC-3 lands. This is only
safe because the write path genuinely does not depend on `auth.uid()`. The *read* path does, so the
queue cannot ship early under any circumstances.
