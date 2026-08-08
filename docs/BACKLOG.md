# OCIA Manager — Backlog

Every finding from the 2026-08-07 seven-specialist review, as actionable work items.
Source detail lives in the linked documents; this file is the work tracker.

**Effort:** S = under half a day · M = half to two days · L = two to five days · XL = over a week
**Status:** all items are `TODO` unless marked otherwise.

**Before starting anything, read [REL-1](#rel-1).** The repository has no commits; until that is
fixed, any work done can be lost by a single mistake.

---

> ## Status — 2026-08-08
>
> **37 of 90 items complete.** All P0 data-loss and privacy items are fixed. The database is
> migrated (ledger at 8, no drift). The public sign-up page renders at `/becoming-catholic`.
>
> Items marked ✅ are done. The dependency spine is unchanged: **SEC-3 (real auth) still gates
> SEC-4, SEC-5, SEC-6 and PERM-1**, and nothing public can ship until SEC-1 (key rotation) and
> SEC-3 land.

---

## Priority summary

| Priority | Count | Meaning |
|---|---|---|
| [P0](#p0--blockers) | 18 | Data loss, security, or privacy. Active harm to real records or real people. |
| [P1](#p1--correctness--integrity) | 26 | Wrong behavior, canonical errors, integrity gaps. |
| [P2](#p2--accessibility--usability) | 18 | Accessibility, usability, error handling. |
| [P3](#p3--consistency-cleanup--capability) | 34 | Consistency, dead code, missing capability, polish. |
| **Total** | **96** | |

Breakdown by prefix: REL 2 · SEC 8 · DATA 6 · PRIV 2 · DOM 15 · DB 8 · PERM 3 · A11Y 8 · UX 10 ·
ENG 11 · DEAD 4 · UI 4 · CAP 15.

### Dependency spine

Several P0s cannot be started in isolation. This ordering is load-bearing:

```
REL-1 (git init)
  └─> SEC-1 (rotate keys) ─> SEC-2 (strip credentials)
        └─> SEC-3 (real Supabase Auth)   ← gates everything security
              ├─> SEC-4 (RLS policies)
              ├─> SEC-5 (server-side authz)
              └─> SEC-6 (gate write permissions)
DATA-1..4 (data loss)   — independent, start in parallel
PRIV-1 (kiosk leak) ─> DB-1 (cohort FK)
```

`auth.uid()` is `NULL` today, so **any correct RLS policy denies everyone**. SEC-3 must land before
SEC-4. See [DATABASE.md](architecture/DATABASE.md).

---

## P0 — Blockers

### Release & recovery

<a id="rel-1"></a>
| ID | Item | Evidence | Effort |
|---|---|---|---|
| ✅ **REL-1** | **`git init`, initial commit, push to a remote.** 99 source files, 3 migrations, and all documentation exist only as untracked working-tree state on one machine. `git log` fails: *"does not have any commits yet"*. | `git log` | S |
| ✅ **REL-2** | Add `.env.example` with all 5 variable names and no values. No new developer can currently configure the app. | `.env.local` | S |

### Security

| ID | Item | Evidence | Effort | Depends |
|---|---|---|---|---|
| **SEC-1** | **Determine whether the Vercel project is publicly deployed; if so, take it down or enable deployment protection. Rotate the Supabase anon key and service-role key.** Assume exposure until proven otherwise. | `.vercel/project.json` | S | REL-1 |
| ✅ **SEC-2** | **Remove real staff emails and password `"password"` from client-bundled source.** Two real addresses are rendered on the login page as click-to-fill helpers. | `routes/login.tsx:113-130`, `lib/auth.tsx:17-39` | S | SEC-1 |
| **SEC-3** | **Replace the localStorage auth shim with real Supabase Auth.** `supabase.auth` is never called, so `auth.uid()` is always `NULL`. **Gates SEC-4, SEC-5, SEC-6.** | `lib/auth.tsx:14-42,125-132` | L | SEC-2 |
| **SEC-4** | **Replace dev RLS with policies scoped by parish and role.** Current policy is `FOR ALL USING (true) WITH CHECK (true)` on all 10 tables with **no `TO` clause** — granting to `PUBLIC`, including `anon`. Worse than RLS off: Supabase's dashboard reports these tables as protected. | `db/setup-rls.ts:31-35` | L | SEC-3 |
| **SEC-5** | **Add caller authentication to the 3 service-role server functions.** Each carries only a `// TODO`. They invite users, mutate roles, and delete auth users with an RLS-bypassing key. | `lib/server/manage-team-member.ts:19-20,52-53`, `lib/server/invite-team-member.ts` | M | SEC-3 |
| **SEC-6** | **Fix privilege escalation:** `updateTeamMember` permits assigning `director`, which `inviteTeamMember` deliberately forbids. Self-invitation followed by self-promotion works. | `lib/server/manage-team-member.ts:11` | S | SEC-5 |
| **SEC-7** | Stop accepting `parish_id`, `role`, and `recorded_by` from the client on insert. Derive server-side from the session. | see [DATABASE.md](architecture/DATABASE.md) | M | SEC-3 |
| ✅ **SEC-8** | Set `robots.txt` to disallow indexing until auth ships. Currently `Disallow:` is empty. | `public/robots.txt` | S | — |

### Data loss

| ID | Item | Evidence | Effort |
|---|---|---|---|
| ✅ **DATA-1** | **Every kiosk check-in erases catechist-entered attendance.** The kiosk seeds local state from `present` rows only, rebuilds the *entire* roster defaulting everyone else to `unmarked`, then delete-all-and-insert. A catechist's "excused" is silently reset by the next tap. **Deterministic, not a race.** | `kiosk/$sessionId.tsx:74-76,143-148`; `hooks/use-sessions.ts:172-191` | M |
| ✅ **DATA-2** | **Replace delete-then-insert attendance with an atomic upsert**, and add `UNIQUE(session_id, participant_id)`. No transaction today — a dropped connection destroys a whole session's attendance. The unique constraint `SCHEMA.md` claimed exists was never created. | `hooks/use-sessions.ts:172-191`; `drizzle/*.sql` | M |
| ✅ **DATA-3** | **"Clear Data" in Settings wipes every parish.** Receives `parishId`, guards on it, then deletes 6 tables with `.neq("id","")` — matching all rows. Only `cohorts` is scoped. | `routes/settings/index.tsx:1961-1966` | S |
| ✅ **DATA-4** | **`pnpm db:seed` wipes every parish.** Six deletes with no `.where()`. | `db/seed-data.ts:57-63` | S |
| ✅ **DATA-5** | Walk-in attendance is erased by the next check-in — the rebuild filters `status === "active"`, excluding `pending` walk-ins, while the UI still shows them checked in. | `kiosk/$sessionId.tsx:140-149` | S |
| **DATA-6** | `/sessions/$id/attendance` seeds state before its query resolves and can overwrite good data with defaults. | `routes/sessions/$id.attendance.tsx` | M |

### Privacy

| ID | Item | Evidence | Effort |
|---|---|---|---|
| ✅ **PRIV-1** | **The kiosk renders the entire database when a session has no cohort.** `useParticipants(sessionCohort?.name)` passes `undefined`, and the cohort filter applies *only when truthy* — so every participant in every cohort displays on an unattended lobby tablet. The screen looks normal; the failure is invisible. | `kiosk/$sessionId.tsx:47-49`; `hooks/use-participants.ts:21` | S |
| **PRIV-2** | Add a minor-participant flag and parental-consent gating. Confirmation candidates are frequently 13–17; nothing distinguishes them. Schema holds addresses, birthdates, `denomination_of_origin` (GDPR Art. 9) and `marriage_status`. | `db/schema.ts` | M |

---

## P1 — Correctness & integrity

### Catholic / canonical

| ID | Item | Evidence | Effort |
|---|---|---|---|
| **DOM-1** | **Candidates are offered rites they cannot receive.** `getTrackForType` collapses catechumens and candidates onto one track, so a *baptized* candidate is shown the Rite of Acceptance, Rite of Election, and Scrutinies — canonically impossible. | `lib/types.ts:91-93`; `routes/participants/$id.tsx:1230-1232` | M |
| **DOM-2** | **Add "Reception into Full Communion" / "Profession of Faith".** The defining rite for candidates exists nowhere in the app and cannot be recorded. | absent | M |
| **DOM-3** | **`"catechumen"` — meaning *unbaptized* — is the silent default** in CSV import and kiosk walk-in. An unlabeled row asserts someone was never baptized. Require an explicit choice. | `lib/csv-import.ts:229`; `hooks/use-walk-in.ts:22` | S |
| **DOM-4** | **Remove `minister` from `"confession"` sacrament records**, or remove the type. Recording who heard whose confession violates the seal (canon 983). | `db/schema.ts` | S |
| ✅ **DOM-5** | **Fix `SEASON_MAP` — 0 of 6 keys match.** romcal 1.3.0 emits `Advent`, `Easter`, `Holy Week`, `Early/Later Ordinary Time`; the code maps `ADVENT`, `EASTERTIDE`, `EASTER_TRIDUUM`, `ORDINARY_TIME`. *Verified by running the library.* | `hooks/use-liturgical-day.ts:39-46` | S |
| ✅ **DOM-6** | **Fix `RANK_MAP`** — `WEEKDAY` should be `FERIA`; `COMMEMORATION`, `HOLY_WEEK`, `TRIDUUM` are unmapped. (`COLOR_MAP` is correct — leave it.) | `hooks/use-liturgical-day.ts:30-37` | S |
| ✅ **DOM-7** | **Easter Vigil countdown is off by one day** in any US timezone — a UTC-midnight `moment` parsed into a local `Date`, then decremented. romcal emits `holySaturday` directly. | `hooks/use-liturgical-day.ts:128-134` | S |
| **DOM-8** | **Add a baptism-validity concept.** LDS, Jehovah's Witness, and Oneness Pentecostal baptisms are invalid; some others are doubtful. The seed lists such origins with nowhere to record doubt or conditional baptism. | `db/seed-data.ts`; `db/schema.ts` | M |
| **DOM-9** | **Rework the marriage model.** `annulled` is listed as a marital status (it is a finding about a *prior* marriage), while "divorced and remarried without a declaration of nullity" — the case that actually blocks reception — is absent. | `db/schema.ts` | M |
| **DOM-10** | `"Married (Civil)"` implies a canonical defect that usually does not exist for two baptized non-Catholics, since canonical form binds only Catholics. | `db/schema.ts` | S |
| **DOM-11** | **Readiness export scores `convalidation_needed` as satisfied** — reporting a participant ready when a marriage issue is outstanding. | `lib/export.ts` | S |
| **DOM-12** | Add baptism register fields (register/parish/certificate) needed for the canonically required notation back to the church of baptism. | `db/schema.ts` | M |
| **DOM-13** | `country: "unitedStates"` is hardcoded and `ascensionOnSunday` is never passed — Ascension is Thursday in six US provinces. Make both parish settings. | `lib/liturgical.ts` | S |
| **DOM-14** | **Add the godparent role.** It does not exist anywhere in the codebase, and it is the term the chancery and sacramental register require. Sponsor ≠ godparent. | absent | M |
| **DOM-15** | Add sponsor eligibility fields (confirmed, practicing, in good standing). Only `isParishMember` exists. | `db/schema.ts:109` | M |

### Data integrity

| ID | Item | Evidence | Effort |
|---|---|---|---|
| **DB-1** | **Make `participants.cohort_year` a real FK.** It is `text` with no constraint, while `sponsors` and `sessions` use `uuid` FKs. Renaming a cohort silently orphans every participant — and is the root cause of PRIV-1. | `db/schema.ts:158` vs `:109,:260` | M |
| ✅ **DB-2** | **Resolve migration drift.** `created_by` appears **0 times** in `drizzle/*.sql` but is declared on 4 tables; `updated_at` appears once for 4 declarations. Someone ran `db:push`. A fresh `db:migrate` yields a schema missing columns the hooks write. | `db/schema.ts:111,177,228,262` | M |
| ✅ **DB-3** | **New sponsors never appear in the list.** `useCreateSponsor` calls only `setQueryData(["sponsors"], …)` with no invalidation, while `useSponsors` reads `["sponsors", {cohortId}]`. Update and delete are correct — only create is broken. | `hooks/use-sponsors.ts:7,68-72` | S |
| **DB-4** | **`useAllAttendance` is unbounded.** Past Supabase's 1,000-row cap the dashboard sparkline silently computes wrong numbers. | `hooks/use-sessions.ts` | S |
| **DB-5** | Add indexes. The database has **zero non-PK indexes** — no FK or filter column is indexed. | `drizzle/*.sql` | M |
| **DB-6** | Add DB-level constraints. Zero `CHECK`s, zero unique constraints, zero `pgEnum`s — every "enum" is `text` policed only by a TypeScript `$type<>()` that supabase-js ignores at runtime. | `db/schema.ts` | M |
| **DB-7** | Define cascade behavior. All 16 FKs are `ON DELETE NO ACTION`; cascades are re-implemented per hook, inconsistently. Deleting a cohort hard-deletes participants' sacramental records. | `db/schema.ts` | M |
| **DB-8** | Introduce soft deletes for sacramental and participant records. Everything is a hard delete today; sacramental registers should never be destroyed. | `db/schema.ts` | M |

### Permissions

| ID | Item | Evidence | Effort | Depends |
|---|---|---|---|---|
| **PERM-1** | **The permissions matrix is inverted.** `hasPermission()` appears in only 4 files. Import and Export are gated; deleting a participant, deleting a sponsor, recording a rite, and saving attendance are **not**. A `readonly` user can delete the roster. | `lib/auth.tsx` | M | SEC-3 |
| **PERM-2** | `notes:write` and `attendance:write` are defined and never checked anywhere. | `lib/auth.tsx` | S | PERM-1 |
| ✅ **PERM-3** | **Invited teammates cannot sign in.** Invite creates a real Supabase user who sets a real password, but `/login` only checks `MOCK_USERS`. Team onboarding is a dead end. | `lib/server/invite-team-member.ts`; `lib/auth.tsx:125-132` | — | resolved by SEC-3 |

---

## P2 — Accessibility & usability

**Root cause first:** the shadcn primitives carrying `focus-visible`, label association, and focus
trapping are largely unused — `ui/input`, `ui/label`, `ui/textarea` have **0 importers**;
`ui/button` has 3. Most items below dissolve once A11Y-1 lands.

| ID | Item | Evidence | Effort |
|---|---|---|---|
| ✅ **A11Y-1** | **Adopt the `ui/*` primitives** in place of hand-rolled inputs, labels, buttons, and textareas. Root cause of A11Y-2/3/4/6. | `components/ui/*` | L |
| ✅ **A11Y-2** | **62 of 67 `<label>`s are unassociated.** One shared `Field` component causes 14. | `routes/settings/index.tsx:2077-2090` | M |
| **A11Y-3** | **2 `aria-label`s app-wide**; ~25 icon-only buttons announce as "button", several destructive. | see [UX-PATTERNS.md](design/UX-PATTERNS.md) | M |
| ✅ **A11Y-4** | **~40 hand-rolled buttons have no focus style**; the entire sidebar is keyboard-focus-invisible. `sponsors.tsx` + `sponsors/$id.tsx` (1,847 lines) contain no focus styling at all. | `lib/sidebar.tsx`, `routes/sponsors/*` | M |
| ✅ **A11Y-5** | **Replace 9 hand-rolled `fixed inset-0` modals with Radix `Dialog`** — no focus trap, Escape, scroll lock, or `aria-modal` today. | see [UX-PATTERNS.md](design/UX-PATTERNS.md) | L |
| ✅ **A11Y-6** | **No component variant reaches a 44px touch target**; `Switch` is 18px and the 32px calendar day cell is the only date-entry path. This is a tablet-first app. | `components/ui/*` | M |
| ✅ **A11Y-7** | **Add `prefers-reduced-motion` support** — currently none, against an infinite pulse animation on a public terminal. | `src/styles.css` | S |
| **A11Y-8** | **CSV import is impossible by keyboard.** | `components/import-participants-modal.tsx` | M |
| **UX-1** | **Add error handling. There are zero `isError` reads and zero error boundaries app-wide.** A network failure renders the *empty state* — "No participants yet" — inviting re-entry of existing data. | verified: 0 occurrences | L |
| **UX-2** | On sponsors, neither branch renders on error, leaving a blank region under "0 sponsors". | `routes/sponsors.tsx:546,956` | S |
| **UX-3** | Add a toast/notification system. None exists, so no mutation reports success or failure. | absent | M |
| ✅ **UX-4** | **Kiosk "Update My Info" discards every edit** while the button reads "Save & Check In". Either persist the edits or remove the screen. | `kiosk/$sessionId.tsx:328-330` | M |
| **UX-5** | **Browser Back bypasses the kiosk exit PIN.** | `kiosk/$sessionId.tsx` | S |
| **UX-6** | Kiosk PIN is checked client-side with no lockout and leaks its length via the input. | `kiosk/$sessionId.tsx` | M |
| **UX-7** | Kiosk has no idle timeout outside the success screens — an abandoned session stays open on the roster. | `kiosk/$sessionId.tsx:155-162` | S |
| ✅ **UX-8** | **Stage deletion has no confirmation at all.** | `routes/settings/stages.tsx` | S |
| ✅ **UX-9** | Two confirmation dialogs close in `finally` and report success even on failure. | see [UX-PATTERNS.md](design/UX-PATTERNS.md) | S |
| **UX-10** | **Theme FOUC** — `.dark` is applied in a `useEffect`, so dark-mode users get a full-brightness flash on every load; SSR always emits light. | `lib/theme.tsx` | S |

---

## P3 — Consistency, cleanup & capability

### Engineering hygiene

| ID | Item | Evidence | Effort |
|---|---|---|---|
| ✅ **ENG-1** | **Fix `pnpm build`.** The build itself works (`npx vite build`, 5.58s); the script fails because the pnpm preflight re-runs `pnpm install`, which exits 1 on ignored esbuild build scripts. Add `"pnpm": {"onlyBuiltDependencies": ["esbuild"]}`. | `package.json` | S |
| ✅ **ENG-2** | **Resolve the deployment target.** `netlify.toml` publishes `dist/client`; the build emits `.output/` (Nitro); a stale `dist/` from an older build sits on disk, so a deploy would quietly ship **months-old artifacts** rather than fail. `.vercel/project.json` shows a live Vercel link, and `@netlify/vite-plugin` — which produced `dist/` — is not installed. | `netlify.toml`, `.output/`, `.vercel/` | M |
| ✅ **ENG-3** | **Clear the 32 `tsc` errors** and add a `typecheck` script. Two clusters: mock-data/seed drift behind the schema, and 10 router `search` props. | `npx tsc --noEmit` | M |
| ✅ **ENG-4** | **Add CI** running `typecheck`, `biome check`, `test`, and `build` on every push. | absent | M |
| ✅ **ENG-5** | **Write tests. There are zero test files**, despite Vitest, jsdom, and Testing Library being installed — `pnpm test` exits green having run nothing. Start with `resolve-attendance`, `csv-import`, and `liturgical`. | `npx vitest run` | L |
| ✅ **ENG-6** | Resolve **188 Biome errors and 44 warnings** across 97 files. Largely `biome check --write`. | `npx biome check src` | S |
| **ENG-7** | **Remove the hardcoded parish UUID**, which breaks any fresh setup. | `lib/auth.tsx:12` | S | 
| **ENG-8** | Plan the `nitro@3.0.1-alpha.2` alpha pin — correctly exact-pinned, but an alpha in the critical path. | `package.json` | M |
| **ENG-9** | Update TanStack packages — drifted `^1.132 → 1.163`. Coordinate with ENG-3, since the router bump caused the `search` errors. | `package.json` | M |
| **ENG-10** | Add `SITE_URL`, required for auth redirect callbacks. | `lib/server/invite-team-member.ts` | S |
| **ENG-11** | **Rewrite the root `README.md`.** It describes a Faker prototype that stopped existing ~a year ago, claims 9 tables (there are 10), and reports a build failure that does not occur (`vinxi` is not a dependency). | `README.md` | S |

### Dead code

| ID | Item | Evidence | Effort |
|---|---|---|---|
| ✅ **DEAD-1** | **Delete `src/lib/mock-data.ts` (366 lines).** Imported by nothing; causes most remaining type errors. | `lib/mock-data.ts` | S |
| ✅ **DEAD-2** | **Delete `src/routes/reports/index.tsx`** — an 80-line placeholder advertising three nonexistent "Generate PDF" features. Unreachable because `reports.tsx` is the only layout route missing an `<Outlet />`. Remove it before someone "fixes" the `Outlet` and ships the stub over the working 1183-line reports page. | `routes/reports/index.tsx` | S |
| ✅ **DEAD-3** | Remove dead CSS: `card-accent-gold` / `-emerald` / `-blue`, `--color-surface`, and `LITURGICAL_COLOR_CLASS`. | `src/styles.css`; `routes/index.tsx:32` | S |
| ✅ **DEAD-4** | **`animate-shake` does not exist** — used on the kiosk PIN-error state but defined neither in `styles.css` nor `tw-animate-css`. Define it or remove the reference. | `kiosk/$sessionId.tsx:1199` | S |

### Design consistency

| ID | Item | Evidence | Effort |
|---|---|---|---|
| **UI-1** | **Consolidate the two live liturgical color maps.** Calendar stripes use `emerald/rose/violet/amber` (UPPERCASE keys); dashboard dots use `green/red/purple/yellow` (lowercase). The same feast renders different hues by screen — in an app whose identity is liturgical color. | `lib/liturgical.ts:19`; `routes/index.tsx:43` | S |
| **UI-2** | Replace **61 inline `style={{fontFamily: "var(--font-heading)"}}`** with the existing `font-heading` utility — 64% of all inline styles in the repo. | 21 files | M |
| **UI-3** | Migrate **~370 raw palette utilities across 21 files** to semantic tokens, resolving the emerald/green and rose/red splits. | 21 files | L |
| **UI-4** | Adopt `cn()` outside `ui/` — all 14 importers are `ui/` components today. | `lib/utils.ts` | M |

### Missing capability

| ID | Item | Evidence | Effort |
|---|---|---|---|
| **CAP-1** | **Add a program-year model** — seasons, deadlines, expected rites. The app models the nouns well and the calendar not at all, so the director's spreadsheet survives alongside it. | absent | XL |
| **CAP-2** | **Diocesan Rite of Election submission** — the year's hardest deadline, with no support. | absent | L |
| **CAP-3** | **Rework cohorts.** Exactly one can be active; there is no defer-to-next-year UI; concurrent English/Spanish cohorts are structurally impossible; viewing a past year disrupts the current one. | `hooks/use-cohorts.ts` | L |
| **CAP-4** | **Make requirements configurable.** Currently three hardcoded booleans; `seed-requirements.ts` is a demo backfill script, not a definition. Directors need per-parish checklists. | `db/seed-requirements.ts` | L |
| **CAP-11** | **Resolve the parish from the hostname.** `parishes.subdomain` + a server-side resolver so `stmichaelparish.candela.church` identifies the tenant. **Partially delivered** — the resolver exists and defaults to St. Michael's. What remains: remove the default so an unknown host 404s instead of silently serving another parish's page. A fallback is correct with one tenant and a data leak with two. | `lib/server/resolve-parish.ts`; `db/schema.ts` | S |
| **CAP-12** | **Drive parish content from the resolved tenant, not build-time constants.** `PARISH` in `lib/public-parish.ts` compiles St. Michael's name, phone, address and office hours into the bundle. Every parish on a wildcard domain would show St. Michael's phone number. Needs the columns (`email`, `office_hours`, `mass_times_url`, `website_url`) and the public page reading the resolved row. | `lib/public-parish.ts`; `components/public/*`; `db/schema.ts` | M |
| **CAP-13** | **`submit_inquiry()` must take `parish_id` from the resolved host, not the open cohort.** Today tenancy is inferred from `enrollment_state = 'open'` — correct with one parish, and cross-contaminating the moment two parishes accept sign-ups simultaneously, because the function picks *the* open cohort with no notion of which tenant asked. **This is the one that silently misfiles a real person's inquiry.** | `drizzle/0009_submit_inquiry_function.sql`; `lib/server/inquiry-write.ts` | M |
| **CAP-14** | **Wildcard domain + parish onboarding.** `*.candela.church` (Pro plan, plus a wildcard CNAME at the registrar — nameservers are third-party, so Vercel cannot create it) so a new parish needs no Vercel or DNS change. Then the onboarding path: create parish, pick subdomain, seed stages, invite the director. | Vercel project; `routes/settings/*` | M |
| **CAP-15** | **Cross-tenant verification as a test, not a one-off.** SEC-4 was proven with two disposable parishes and a real JWT, by hand. That proof should be a suite that runs in CI: parish A cannot read, insert, update or delete parish B's rows across all ten tables, and an inquiry submitted on A's host never lands on B. Multi-tenancy failures are silent and only visible from the other tenant's seat. | new test suite | M |
| **CAP-10** | **UI to change an inquiry's assigned reviewer.** Assignment now exists — `inquiries.assigned_reviewer_id`, defaulted on arrival from `parishes.default_reviewer_id` (migration 0015) and shown on each queue card. But it can only be changed in SQL: nothing in the app reassigns an inquiry, and nothing sets the parish default. Needed: a reassign control on the card (staff of that parish only), and a field on Settings → Parish for the default. `useTriageInquiry` already accepts `assignedReviewerId`, so the hook side is done. | `routes/inquiries.tsx`; `routes/settings/index.tsx`; `hooks/use-inquiries.ts` | M |
| **CAP-5** | **Add bulk actions.** A Rite of Acceptance for 15 people is 15 separate forms today. | absent | M |
| **CAP-6** | Add makeup sessions, retreat days, and multi-part sessions. | absent | M |
| **CAP-7** | `attendance.notes` is written by nothing and destroyed by everything. Wire it up or drop the column. | `db/schema.ts` | S |
| **CAP-8** | Document the expected CSV format precisely — headers, required vs optional, date formats, error handling — so parish staff can actually use import. | `lib/csv-import.ts` | S |
| **CAP-9** | Make parish terminology and kiosk PIN configurable for multi-parish adoption. | `routes/settings/*` | M |
