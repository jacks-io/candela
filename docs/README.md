# OCIA Manager — Documentation

Documentation set for **St. Michael Parish OCIA Manager**, produced by a seven-specialist review
(infrastructure, product, UI, UX, database, Catholic liturgical, OCIA operations) on **2026-08-07**,
at the restart of development after roughly a year of dormancy.

Every claim in these documents is cited to `file:line`. Where a citation and this summary disagree,
trust the citation and re-verify — the code is the source of truth, and these docs are dated.

---

## Read this first

**The application is far more complete than its own README claims, and far less secure.**

The old documentation describes a Faker-powered prototype. That stopped being true roughly a year
ago. `src/lib/mock-data.ts` is orphaned — **nothing imports it** — and all 33 data hooks query live
Supabase. Roughly 40 features are genuinely shipped: dual OCIA/Confirmation tracks, cohort years,
walk-in self-registration, spreadsheet import, ten Excel exports, a liturgical session calendar, and
a polished self-service kiosk.

The one thing that is still mock is **authentication** — and because every other protection depends
on it, that single gap leaves the entire database publicly readable and writable.

---

## The documents

| Document | Audience | What it covers |
|---|---|---|
| [PRODUCT.md](PRODUCT.md) | Everyone | What the app does, personas, permissions matrix, route map, feature maturity, user journeys, roadmap |
| [domain/OCIA-DOMAIN.md](domain/OCIA-DOMAIN.md) | Parish staff, engineers | The program year, cohorts, participant lifecycle, requirements, attendance, sponsors, reporting — practitioner-first |
| [domain/CATHOLIC-CONTEXT.md](domain/CATHOLIC-CONTEXT.md) | **Read before touching sacraments, rites, or statuses** | Glossary, the catechumen/candidate distinction, liturgical calendar, canonical correctness findings |
| [architecture/DATABASE.md](architecture/DATABASE.md) | Engineers, agents | ER diagram, all 10 tables column-by-column, RLS, migrations, seeding, query-key registry, setup runbook |
| [architecture/INFRASTRUCTURE.md](architecture/INFRASTRUCTURE.md) | Engineers, agents | Stack inventory, build pipeline, rendering model, deployment, env vars, tooling, risks |
| [design/UI-SYSTEM.md](design/UI-SYSTEM.md) | Designers, engineers | Design tokens, theming, typography, component catalog, motion, kiosk visual language |
| [design/UX-PATTERNS.md](design/UX-PATTERNS.md) | Designers, engineers | IA, interaction patterns, form/data-state UX, touch, kiosk flow, accessibility audit |

### Work tracking & process

- [BACKLOG.md](BACKLOG.md) — every finding from this review as a prioritized, dependency-ordered
  work item with evidence and effort estimates.
- [AGENT-TEAM.md](AGENT-TEAM.md) — the 16-agent standing team, when to use each, and the standard
  design → integrate → build → verify workflow. Definitions in [`.claude/agents/`](../.claude/agents/).
- [NAMING.md](NAMING.md) — product and workflow names (**Candela** · Alba · Camino), the candidate
  register, naming rules, and the clearance check to run before adopting any new name.
- `features/` — per-feature design sets, one folder per feature.

### Removed documents

`PLAN.md`, `SCHEMA.md`, `SCREENS.md`, and `TECH-DECISIONS.md` were deleted on 2026-08-07. They
predated the current code and contradicted it in detail (wrong table count, mock-data assumptions,
screens that no longer exist, a `UNIQUE` constraint that was never created). Their accurate content
is carried forward in the documents above; keeping them risked misleading readers and agents.

---

## Verified state of the codebase

Run live on 2026-08-07 (Node v22.22.0, pnpm 11.10.0, `node_modules` absent → `pnpm install`):

| Check | Command | Result |
|---|---|---|
| Install | `pnpm install` | Succeeds; exits non-zero on `ERR_PNPM_IGNORED_BUILDS` (esbuild) |
| Build | `npx vite build` | **Succeeds** — 5.58s → `.output/` (Nitro) |
| Build (script) | `pnpm build` | **Fails** — the preflight re-runs `pnpm install`, which exits 1 above |
| Typecheck | `npx tsc --noEmit` | **32 errors** |
| Tests | `npx vitest run` | **0 test files** |
| Lint/format | `npx biome check src` | **188 errors, 44 warnings** (97 files) |

**The README's "Known Issues" claim that the build fails with `path.replace is not a function`
(a vinxi/rollup issue) is false.** The build works, `vinxi` is not a dependency, and the only
blocker is the pnpm preflight. Fix by adding to `package.json`:

```json
"pnpm": {
    "onlyBuiltDependencies": ["esbuild"]
}
```

The 32 type errors are two systematic clusters, not scattered rot:
1. `src/lib/mock-data.ts` and the seed files drifted behind `src/db/schema.ts` (missing `cohortId`,
   `createdBy`, `updatedAt`, `marriageStatus`, `interviewCompleted`, `birthCertificateProvided`,
   `proofProvided`). Since `mock-data.ts` is dead code, deleting it removes most of them.
2. A TanStack Router bump made `search` required on typed links — 10 call sites.

---

## Cross-cutting findings

Each was independently verified against the code during review.

### P0 — Security. No access control exists at any layer.

Three failures compound into one: **anyone who can load the site has full read/write access to every
row of parishioner data.**

| # | Finding | Evidence |
|---|---|---|
| S1 | Auth is a localStorage shim over hardcoded users; `supabase.auth` is never called, so `auth.uid()` is always `NULL` | `src/lib/auth.tsx:14-42` |
| S2 | RLS installs `FOR ALL USING (true) WITH CHECK (true)` on all 10 tables with **no `TO` clause**, granting to `PUBLIC` (incl. `anon`) | `src/db/setup-rls.ts:31-35` |
| S3 | Three service-role server functions have **no caller authentication** — only a `// TODO` | `src/lib/server/manage-team-member.ts:19-20,52-53` |
| S4 | Real staff emails + password `"password"` rendered on the login page as click-to-fill helpers | `src/routes/login.tsx:113-130`, `src/lib/auth.tsx:17-39` |
| S5 | `robots.txt` permits indexing (`Disallow:` empty) | `public/robots.txt` |

S2 is **worse than disabling RLS**, because Supabase's dashboard reports these tables as protected.

**Ordering matters:** RLS cannot be tightened before auth is real. With `auth.uid()` always `NULL`,
any correct policy denies everyone. **Real Supabase Auth is the gating task for the entire security
fix.** Sequence: real auth → RLS policies → server-side authorization → gate write permissions.

> The data at risk is not synthetic: names, home addresses, birthdates, `denomination_of_origin`
> (GDPR Art. 9 special-category data), `marriage_status` including `divorced`/`annulled`, and
> sacramental records. Confirmation candidates are frequently 13–17 years old, and nothing in the
> schema flags minors or gates parental consent. See [DATABASE.md](architecture/DATABASE.md).

### P0 — Data loss. Three unrelated paths destroy real records.

| # | Finding | Evidence |
|---|---|---|
| D1 | **Every kiosk check-in erases catechist-entered attendance.** The kiosk seeds local state from `present` rows only, then rebuilds the *entire* roster defaulting everyone else to `unmarked`, then delete-all-and-insert. A catechist's "excused" is silently reset by the next tap. Deterministic, not a race. | `kiosk/$sessionId.tsx:74-76,143-148`; `use-sessions.ts:172-191` |
| D2 | **"Clear Data" in Settings wipes every parish.** It receives `parishId`, guards on it, then deletes 6 tables with `.neq("id","")` — matching all rows. Only `cohorts` is scoped. | `settings/index.tsx:1961-1966` |
| D3 | **`pnpm db:seed` wipes every parish.** Six deletes with no `.where()`. | `src/db/seed-data.ts:57-63` |

No `UNIQUE(session_id, participant_id)` exists on `attendance` in the schema or any migration,
despite `SCHEMA.md` claiming one — so the delete-then-insert has no backstop and can duplicate rows.

### P0 — Privacy. The kiosk can expose the whole database.

`kiosk/$sessionId.tsx:47-49` calls `useParticipants(sessionCohort?.name)`. If the session's
`cohortId` is null or the cohort lookup misses, the argument is `undefined`, and
`use-participants.ts:21` applies its cohort filter **only when the argument is truthy**. The filter
silently drops and **every participant in every cohort** renders full-screen on an unattended lobby
tablet. The screen looks normal, so the failure is invisible.

Root cause is a modeling inconsistency: `participants.cohort_year` is `text` with **no foreign key**
(`schema.ts:158`), while `sponsors` (`:109`) and `sessions` (`:260`) use real `uuid` FKs. Renaming a
cohort orphans every participant in it.

### P1 — Correctness

| # | Finding | Evidence |
|---|---|---|
| C1 | **Candidates are offered rites they cannot receive.** `getTrackForType` collapses catechumens and candidates onto one track, so a *baptized* candidate is shown the Rite of Acceptance, Rite of Election, and Scrutinies. **"Reception into Full Communion" exists nowhere in the app** — the one rite that applies to candidates cannot be recorded. | `src/lib/types.ts:91-93`; `participants/$id.tsx:1230-1232` |
| C2 | **`"catechumen"` — meaning *unbaptized* — is the silent default** in CSV import and kiosk walk-in. An unlabeled row asserts someone was never baptized. | `csv-import.ts:229`; `use-walk-in.ts:22` |
| C3 | **`SEASON_MAP` is 0-for-6.** romcal 1.3.0 emits `Advent`, `Easter`, `Holy Week`, `Early/Later Ordinary Time` — the code maps `ADVENT`, `EASTERTIDE`, `EASTER_TRIDUUM`, `ORDINARY_TIME`. Verified by running the library. `RANK_MAP` is 5/6 (`WEEKDAY` should be `FERIA`; `COMMEMORATION`/`HOLY_WEEK`/`TRIDUUM` unmapped). `COLOR_MAP` is correct. | `use-liturgical-day.ts:30-46` |
| C4 | **`"confession"` is a sacrament type with a required `minister` field** — recording who heard whose confession, against the seal (canon 983). | `schema.ts`; see CATHOLIC-CONTEXT.md |
| C5 | **New sponsors never appear.** `useCreateSponsor` calls only `setQueryData(["sponsors"], …)` with no invalidation, while `useSponsors` reads `["sponsors", {cohortId}]`. Update and delete invalidate correctly — only create is broken. | `use-sponsors.ts:7,68-72` |
| C6 | **Migration drift.** `created_by` appears **0 times** in `drizzle/*.sql` but is declared on 4 tables in `schema.ts`; `updated_at` appears once for 4 declarations. Someone ran `db:push`. A fresh `db:migrate` yields a schema missing columns the hooks write. | `schema.ts:111,177,228,262`; `drizzle/*.sql` |
| C7 | **Invited teammates cannot sign in.** Invite creates a real Supabase user, but `/login` only checks `MOCK_USERS`. | `src/lib/server/invite-team-member.ts`; `auth.tsx:125-132` |
| C8 | **Kiosk "Update My Info" discards every edit** while the button reads "Save & Check In". | `kiosk/$sessionId.tsx:328-330` |

### P1 — Accessibility

The shadcn primitives that carry `focus-visible` styling are **largely unused** — the app hand-rolls
its inputs, labels, and buttons, which is the root cause of most findings below:

```
ui/input importers: 0    ui/label importers: 0    ui/textarea importers: 0    ui/button importers: 3
```

| # | Finding | Evidence |
|---|---|---|
| A1 | **Nine hand-rolled `fixed inset-0` modals** bypass Radix `Dialog` — no focus trap, Escape, scroll lock, or `aria-modal` | see UX-PATTERNS.md |
| A2 | **62 of 67 `<label>`s are unassociated**; one shared `Field` component causes 14 | `settings/index.tsx:2077-2090` |
| A3 | **2 `aria-label`s in the entire app**; ~25 icon-only buttons announce as "button", several destructive | see UX-PATTERNS.md |
| A4 | **No component variant reaches 44px** touch target; `Switch` is 18px. This is a tablet-first app. | see UI-SYSTEM.md |
| A5 | **No `prefers-reduced-motion`**, against an infinite pulse on a public terminal | `src/styles.css` |
| A6 | CSV import is **impossible by keyboard**; browser Back **bypasses the kiosk exit PIN** | see UX-PATTERNS.md |
| A7 | **Zero `isError` reads and zero error boundaries app-wide.** A network failure renders the *empty state* — "No participants yet" — inviting re-entry of existing data | verified: 0 occurrences |
| A8 | Theme applies `.dark` in `useEffect` → full-brightness flash on every load for dark-mode users | `src/lib/theme.tsx` |

### P2 — Consistency & dead code

- **Two live liturgical color maps disagree.** Calendar stripes use `emerald/rose/violet/amber`
  (`liturgical.ts:19`, UPPERCASE keys); dashboard dots use `green/red/purple/yellow`
  (`index.tsx:43`, lowercase). The same feast renders different hues by screen. A third map,
  `LITURGICAL_COLOR_CLASS` (`index.tsx:32`), is dead code.
- **`animate-shake` does not exist** — used on the kiosk PIN-error state (`kiosk:1199`), defined
  neither in `styles.css` nor in `tw-animate-css`. The error shake is inert.
- **`src/routes/reports/index.tsx` is unreachable** — an 80-line placeholder advertising three
  nonexistent "Generate PDF" features. It never renders because `reports.tsx` is the only layout
  route missing an `<Outlet />`. Delete it before someone "fixes" the `Outlet` and ships the stub
  over the working 1183-line reports page.
- **`src/lib/mock-data.ts` (366 lines) is imported by nothing** and causes most remaining type errors.
- ~370 raw palette utilities across 21 files bypass semantic tokens; 61 inline
  `style={{fontFamily: …}}` where a `font-heading` utility already exists.

### P2 — Engineering hygiene

- **The repository has zero commits.** `git log` fails with *"does not have any commits yet"* — all
  99 source files, 3 migrations, and this documentation exist only as untracked working-tree state
  on one machine. **Nothing else on this list is safe to start until this is fixed.**
- No CI, no tests (despite Vitest installed and `pnpm test` documented — it exits green having run
  nothing), and no `typecheck` script. `tsconfig` is strict but `tsc` is never invoked, and
  `noEmit: true` means the build doesn't typecheck either.
- **Deployment target is undecided, and fails dangerously.** `netlify.toml` publishes `dist/client`;
  the build now emits `.output/` (Nitro); a stale `dist/` from an older build still sits on disk. A
  deploy would quietly ship **months-old artifacts** rather than fail. `.vercel/project.json` shows
  a live Vercel link, and `@netlify/vite-plugin` — which produced `dist/` — is not installed.
- `nitro@3.0.1-alpha.2` is an alpha pin (correctly exact-pinned); TanStack has drifted `^1.132 → 1.163`.
- A hardcoded parish UUID (`auth.tsx:12`) breaks any fresh setup. No `.env.example`.

---

## Suggested restart sequence

Ordered by dependency, not just severity.

| Step | Work | Why first |
|---|---|---|
| 0 | `git init` + initial commit; add `.env.example` | Nothing is recoverable until this exists |
| 1 | Take down / protect any public deployment; rotate the Supabase anon + service-role keys | Assume exposure until proven otherwise |
| 2 | Remove real staff emails and `"password"` from `auth.tsx` and `login.tsx` | Real people's contact details in client-bundled source |
| 3 | Real Supabase Auth | Gates every other security fix — `auth.uid()` must be non-`NULL` |
| 4 | RLS policies scoped by parish + role; server-side authz on the 3 service-role functions | The actual fix for S2/S3 |
| 5 | Fix D1/D2/D3 data loss; add `UNIQUE(session_id, participant_id)`; make attendance an upsert | Stops active corruption of real records |
| 6 | Fix the kiosk cohort fallback; make `participants.cohort_year` a real FK | Closes the privacy leak at its root |
| 7 | Delete `mock-data.ts` + `reports/index.tsx`; fix the 10 router `search` props; add a `typecheck` script + CI | Gets to a green `tsc` and keeps it there |
| 8 | C1/C2 canonical corrections (candidate track, Reception into Full Communion, import defaults) | Correctness a parish would notice |
| 9 | Accessibility: adopt `ui/*` primitives, associate labels, Radix `Dialog`, 44px targets, error states | Broad but mechanical once primitives are adopted |

---

## Conventions for contributors and agents

- **4-space indentation, no semicolons, double quotes** (Biome). Run `pnpm check`.
- Path aliases `@/*` and `#/*` both resolve to `./src/*`.
- **pnpm only.** Add shadcn components with `pnpm dlx shadcn@latest add <name>`.
- `src/routeTree.gen.ts` is generated — never edit by hand.
- **Before changing anything touching sacraments, rites, participant `type`, or stage names, read
  [domain/CATHOLIC-CONTEXT.md](domain/CATHOLIC-CONTEXT.md).** These are canonically meaningful
  statuses with pastoral consequences, not arbitrary enum values. Never rename a canonical status to
  a friendlier word, and confirm with the parish before altering a stage definition.
- Prefer `ui/*` primitives over hand-rolled inputs, buttons, and modals — most accessibility debt in
  this codebase traces to bypassing them.
