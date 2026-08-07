# OCIA Manager — Product Documentation

**Status:** Reverse-engineered from source on 2026-08-07, after a development pause.
**Audience:** Parish staff, engineers, and AI coding agents.
**Authority:** This document describes what the *code* does. Where `README.md`, `docs/PLAN.md`,
`docs/SCREENS.md`, `docs/SCHEMA.md`, or `docs/TECH-DECISIONS.md` disagree, **this document is
correct and those documents are stale** — see [§9 Documentation Drift](#9-documentation-drift).

---

## 1. Product Summary

**OCIA Manager is the record book for St. Michael Parish's OCIA program** — the Order of Christian
Initiation of Adults, the year-long process by which unbaptized adults (catechumens) and baptized
Christians from other traditions (candidates) are received into the Catholic Church.

Today most parishes run OCIA out of a shared spreadsheet, a paper sign-in sheet, and the director's
memory. That breaks down in predictable ways: nobody knows who has missed the last three sessions
until they stop coming entirely; nobody notices a catechumen still has no sponsor two weeks before
the Rite of Election; and the year-end report to the diocese is assembled by hand.

OCIA Manager replaces that with one place to:

| Job to be done | How the app does it |
|---|---|
| Keep the roster | Participants and sponsors with contact info, type, stage, status, and documents |
| Run the weekly class | Schedule sessions on a liturgical calendar; take attendance in a few taps |
| Let people sign themselves in | A locked-down tablet **kiosk** at the door, including walk-in registration |
| Track the journey | Record each rite (Acceptance, Election, Scrutinies…) and stage transition, with a permanent history |
| Catch problems early | Dashboard and Reports surface at-risk attendance, missing sponsors, incomplete paperwork |
| Produce paperwork | One-click Excel exports: roster, attendance grid, readiness checklist, contact sheet |
| Onboard the team | Invite catechists by email with role-based access |

**Who it's for.** The primary user is the **OCIA Director** (in the seeded data, <real-name-redacted>),
who owns the program. **Catechists** teach sessions and take attendance. A **read-only** role exists
for pastors or staff who need visibility without edit rights. Participants themselves never log in —
they only ever touch the kiosk.

**Scope reality check.** The schema is multi-tenant (`parishes` table, `parish_id` on everything),
but no read query filters by parish (`src/hooks/use-participants.ts:17-24`, `use-stages.ts:10-14`,
`use-sponsors.ts:5-21`). In practice this is a **single-parish application** with multi-tenancy
scaffolding in place for later.

---

## 2. Personas, Roles & Permissions

### 2.1 The roles that actually exist

Roles are defined in two places and they do **not** agree with the docs:

- `src/db/schema.ts:48-51` — `"director" | "coordinator" | "catechist" | "readonly"`
- `src/lib/types.ts:80-85` — `USER_ROLES` (same four)
- `src/lib/auth.tsx:63-87` — `ROLE_PERMISSIONS` (same four)

`docs/SCHEMA.md` still lists only three roles. **Coordinator exists and has full Director-level
permissions.**

| Persona | Role key | Who they are | What they do all day |
|---|---|---|---|
| **Director** | `director` | Owns the OCIA program | Everything: roster, rites, settings, team, kiosk PIN, data deletion |
| **Coordinator** | `coordinator` | Deputy / assistant director | Identical permissions to Director (see §2.3 note) |
| **Catechist** | `catechist` | Teaches weekly sessions | Add/edit participants, take attendance, add notes, export |
| **Read Only** | `readonly` | Pastor, office staff, auditor | *Intended:* view + export only |

### 2.2 The permission vocabulary

Six capabilities, `src/lib/auth.tsx:55-62`:
`participants:write`, `attendance:write`, `notes:write`, `users:manage`, `settings:edit`, `export`.

### 2.3 Role → capability grant table

Source: `src/lib/auth.tsx:63-87`.

| Capability | Director | Coordinator | Catechist | Read Only |
|---|:--:|:--:|:--:|:--:|
| `participants:write` | ✅ | ✅ | ✅ | ❌ |
| `attendance:write` | ✅ | ✅ | ✅ | ❌ |
| `notes:write` | ✅ | ✅ | ✅ | ❌ |
| `export` | ✅ | ✅ | ✅ | ✅ |
| `settings:edit` | ✅ | ✅ | ❌ | ❌ |
| `users:manage` | ✅ | ✅ | ❌ | ❌ |

> **Note on Coordinator:** the grant list is a copy-paste of Director's
> (`auth.tsx:64-79`). If Coordinator is meant to be weaker (e.g. no `users:manage`), that
> distinction was never implemented.

### 2.4 PERMISSIONS MATRIX — capability × where it is actually enforced

This is the table that matters. **A capability is only real if something checks it.**
`hasPermission()` is called in exactly **four files**; every other write path in the app is ungated.

| # | Capability / action | Required permission | Director | Coord. | Catechist | Read Only | Enforced in UI at | Enforced in DB (RLS)? |
|---|---|---|:--:|:--:|:--:|:--:|---|:--:|
| 1 | See "Import" button (participants) | `participants:write` | ✅ | ✅ | ✅ | ❌ hidden | `routes/participants.tsx:1105-1106` | ❌ |
| 2 | See "Export" button (participants) | `export` | ✅ | ✅ | ✅ | ✅ | `routes/participants.tsx:1124-1125` | ❌ |
| 3 | See "Import" button (sponsors) | `participants:write` | ✅ | ✅ | ✅ | ❌ hidden | `routes/sponsors.tsx:1009-1010` | ❌ |
| 4 | See "Export" button (sponsors) | `export` | ✅ | ✅ | ✅ | ✅ | `routes/sponsors.tsx:1030-1031` | ❌ |
| 5 | See Reports "Export Data" section | `export` | ✅ | ✅ | ✅ | ✅ | `routes/reports.tsx:51-52, 705` | ❌ |
| 6 | Edit Parish info | `settings:edit` | ✅ | ✅ | ❌ hidden | ❌ hidden | `routes/settings/index.tsx:102, 160-169` | ❌ |
| 7 | Edit Stage tracks | `settings:edit` | ✅ | ✅ | ❌ hidden | ❌ hidden | `routes/settings/index.tsx:210-219, 224` | ❌ |
| 8 | Add / activate / delete Cohort | `settings:edit` | ✅ | ✅ | ❌ disabled | ❌ disabled | `routes/settings/index.tsx:238, 647, 677, 691` | ❌ |
| 9 | Edit Kiosk PIN & timeout | `settings:edit` | ✅ | ✅ | ❌ hidden | ❌ hidden | `routes/settings/index.tsx:278-288` | ❌ |
| 10 | Clear ALL program data (Danger Zone) | `settings:edit` | ✅ | ✅ | ❌ hidden | ❌ hidden | `routes/settings/index.tsx:298-309` | ❌ |
| 11 | Invite team member | `users:manage` | ✅ | ✅ | ❌ hidden | ❌ hidden | `routes/settings/index.tsx:103, 248-257` | ❌ **and not server-side** — `lib/server/invite-team-member.ts:18` |
| 12 | Edit / remove team member | `users:manage` | ✅ | ✅ | ❌ hidden | ❌ hidden | `routes/settings/index.tsx:264, 859-860` | ❌ **and not server-side** — `lib/server/manage-team-member.ts:19, 52` |
| 13 | **Create participant** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/new.tsx` has no gate | ❌ |
| 14 | **Edit participant contact / OCIA details** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/$id.tsx:401, 434` | ❌ |
| 15 | **Delete participant** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/$id.tsx:111-114, 228-234` | ❌ |
| 16 | **Add participant note** | `notes:write` *(defined, never checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/$id.tsx:455-472` | ❌ |
| 17 | **Toggle requirements checklist** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/$id.tsx:938-946, 957+` | ❌ |
| 18 | **Record stage transition / rite** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/$id.tsx:1214-1228` | ❌ |
| 19 | **Add / edit / delete sacrament record** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/$id.tsx:1577-1589` | ❌ |
| 20 | **Approve / decline pending walk-in** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/participants/$id.tsx:165-193` | ❌ |
| 21 | **Create sponsor** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/sponsors/new.tsx:9-11` | ❌ |
| 22 | **Edit / delete sponsor, assign participants** | *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/sponsors/$id.tsx` (no `hasPermission` anywhere in 806 lines) | ❌ |
| 23 | **Create / edit session** | `attendance:write`? *(none checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `components/sessions/create-session-form.tsx` | ❌ |
| 24 | **Take / save attendance** | `attendance:write` *(defined, never checked)* | ✅ | ✅ | ✅ | ⚠️ **allowed** | — `routes/sessions/$id.attendance.tsx:93-109` | ❌ |
| 25 | **Run CSV/XLSX import (writes rows)** | gated only by button visibility (#1/#3) | ✅ | ✅ | ✅ | ⚠️ URL-reachable | — modal itself ungated | ❌ |
| 26 | **Open the kiosk & check people in** | *(public route + PIN)* | ✅ | ✅ | ✅ | ✅ | PIN gate `routes/kiosk/$sessionId.tsx:201-212` | ❌ |

**Legend:** ✅ permitted and intended · ❌ blocked · ⚠️ **allowed but should not be** — the role
lacks the capability, yet nothing stops the action.

### 2.5 Where permissions are enforced — the honest summary

```
Browser  ──►  hasPermission()  ──►  supabase-js (anon key)  ──►  Postgres RLS
              4 files, 12 checks       full read/write         "Allow all for dev"
              ▲                                                 USING (true)
              └── forgeable: session is a localStorage JSON blob
```

Three separate facts combine into one conclusion:

1. **Auth is mock.** `src/lib/auth.tsx:14-42` hardcodes three users with the password
   `"password"`. The session is a plain JSON object in `localStorage` under key `ocia-auth-user`
   (`auth.tsx:91, 136`). A user can edit that value in DevTools and become a Director.
2. **RLS is wide open.** `src/db/setup-rls.ts:30-35` enables RLS on all ten tables and then creates
   `CREATE POLICY "Allow all for dev" ... FOR ALL USING (true) WITH CHECK (true)`, with the comment
   `// TODO: Add proper RLS policies before production` (`setup-rls.ts:14`).
3. **The anon key is in the client bundle.** `src/lib/supabase.ts:3-6` reads
   `VITE_SUPABASE_ANON_KEY`, which is public by design.

> ### ⛔ Security conclusion — read this before any production deployment
> **Every permission in this app is cosmetic.** Anyone who can load the site can read and write
> every row in every table — participant addresses, dates of birth, marriage status, sponsor contact
> details — without logging in at all. The role system is a UI convenience, not a security boundary.
> Closing this is item **P0-1** in the roadmap (§8).

### 2.6 Bonus finding: invited users cannot log in

There are two auth systems in the repo and they are not connected:

| Flow | Implementation | Works? |
|---|---|---|
| Invite a teammate | `lib/server/invite-team-member.ts:22-25` → `supabaseAdmin.auth.admin.inviteUserByEmail()` → real email | ✅ |
| Accept the invite | `routes/auth/callback.tsx:32, 84-105` → real `supabase.auth.updateUser({password})`, writes `profiles.full_name` | ✅ |
| **Then sign in** | `routes/login.tsx:22` → `useAuth().login()` → `auth.tsx:125-133` matches against `MOCK_USERS` only | ❌ **fails** |

An invited catechist receives an email, sets a password, is redirected to `/login`, and is told
"Invalid email or password." The invite feature is **shipped but unusable end-to-end.**

---

## 3. Feature Inventory

**Maturity scale**
| Rating | Meaning |
|---|---|
| **Shipped** | Complete, wired to Supabase, usable today |
| **Partial** | Works, but with a material gap (missing sub-feature, silent failure, no gating) |
| **Stubbed** | Route/component exists, does nothing meaningful |
| **Mock-data-only** | Renders from fake data |

> **Headline:** `src/lib/mock-data.ts` (366 lines of Faker data) is **dead code — nothing imports
> it.** Every screen in the app reads from real Supabase. `docs/PLAN.md` and
> `docs/TECH-DECISIONS.md` describing a "mock data layer" are ~1 year out of date.

### 3.1 Dashboard

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| Liturgical day banner: season, rank, celebration name, color dot, concurrent celebrations | `/` | `routes/index.tsx:313-345`, `hooks/use-liturgical-day.ts`, `lib/liturgical.ts:72` (romcal v1) | **Shipped** |
| Easter Vigil countdown ("N days until Easter Vigil") | `/` | `routes/index.tsx:347-371`, `use-liturgical-day.ts:123-182` | **Shipped** |
| Active-cohort chip linking to Settings | `/` | `routes/index.tsx:272-286` | **Shipped** |
| "Start Check-In" → kiosk for next session | `/` | `routes/index.tsx:289-310` | **Shipped** |
| Pending walk-in alert banner | `/` | `routes/index.tsx:377-395`, `hooks/use-walk-in.ts:40-56` (polls every 30s) | **Shipped** |
| 4 quick-action cards | `/` | `routes/index.tsx:398-457` | **Shipped** |
| Next-session billboard with day countdown | `/` | `routes/index.tsx:496-556` | **Shipped** |
| Attendance rate + 5-session bar chart | `/` | `routes/index.tsx:558-605` | **Shipped** |
| Recent Activity table (6 event types: transition, session, enrolled, sponsor, sacrament, walk-in) | `/` | `routes/index.tsx:144-261, 611-739` | **Shipped** |

### 3.2 Participants

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| Roster: TanStack Table, fuzzy search, multi-select stage/type/status filters, animated filter pills, pagination, table↔card view toggle, all state persisted | `/participants` | `routes/participants.tsx:83-1102`, `hooks/use-persisted-state.ts` | **Shipped** |
| Auto-filter to active cohort | `/participants` | `routes/participants.tsx:132-142` | **Shipped** |
| Pending walk-in banner + "Review" filter shortcut | `/participants` | `routes/participants.tsx:436-463` | **Shipped** |
| Create participant (contact, address autocomplete, DOB, type, starting stage, denomination, marriage status, sponsor, notes, document switches) | `/participants/new` | `routes/participants/new.tsx` | **Partial** — only first/last name validated (`:158-196`); ungated; `user!` non-null assertion can crash (`:85, 93`); no error UI |
| Detail — Profile tab: inline edit of contact + OCIA details, requirements checklist switches, timestamped notes log | `/participants/$id` | `routes/participants/$id.tsx:363-1155` | **Partial** — fully ungated (see matrix #14-17) |
| Detail — Journey tab: numbered stage progress bar, transition history, record transition with **12 OCIA rites / 3 Confirmation rites** + custom | `/participants/$id` | `routes/participants/$id.tsx:1160-1544` | **Shipped** (ungated) |
| Detail — Sacraments tab: add/edit/delete baptism, confirmation, eucharist, confession with location, minister, proof-provided | `/participants/$id` | `routes/participants/$id.tsx:1549-2069` | **Shipped** (ungated) |
| Detail — Attendance tab: per-session inline status change | `/participants/$id` | `routes/participants/$id.tsx:2074-2173` | **Partial** — hard-capped at 20 rows (`:2122`) |
| Approve / decline pending walk-in | `/participants/$id` | `routes/participants/$id.tsx:135-196` | **Shipped** (ungated) |
| Delete participant (cascades attendance, transitions, sacraments) | `/participants/$id` | `routes/participants/$id.tsx:111-114`, `hooks/use-participants.ts:243-270` | **Shipped** (ungated) |

**Dual-track support** is a real, undocumented feature: participants are `catechumen`, `candidate`,
or `confirmation_candidate`; the last maps to a separate **Confirmation** stage track
(`lib/types.ts:91-93`, `lib/default-stages.ts:37-64`). Rite lists, stage pickers, stage
distribution charts, and settings pipelines all branch on track.

### 3.3 Sponsors

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| Sponsor directory: search, parish-member filter, table/card views, pagination, persisted state | `/sponsors` | `routes/sponsors.tsx` | **Shipped** |
| Create sponsor | `/sponsors/new` | `routes/sponsors/new.tsx` | **Partial** — ungated; `isParishMember` hardcoded `true` (`:29`); if no cohort is active, sponsor is created with `cohort_id = null` and becomes **invisible** in the list (`new.tsx:40` vs `sponsors.tsx:88`) |
| Detail: inline edit contact & details, timestamped notes, assign/unassign participants | `/sponsors/$id` | `routes/sponsors/$id.tsx` | **Partial** — zero permission checks in 806 lines; two competing notes UIs can clobber each other (`:426-433` vs `:128-145`) |
| Delete sponsor (unassigns participants first) | `/sponsors/$id` | `hooks/use-sponsors.ts:107-121` | **Shipped** (ungated) |

### 3.4 Sessions

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| **Liturgical month calendar** — sessions overlaid on the Church year, click a day to create | `/sessions` | `components/sessions/session-calendar.tsx`, `session-calendar-cell.tsx`, `hooks/use-liturgical-calendar.ts` | **Shipped** |
| Card view: next-session banner + past sessions with attendance chips | `/sessions` | `routes/sessions.tsx:266-318`, `session-card.tsx`, `upcoming-session-banner.tsx` | **Shipped** |
| Create session (date, topic, notes) via modal | `/sessions/new` (modal) | `components/sessions/create-session-form.tsx` | **Partial** — **catechist is hardcoded `null`** (`:33`); no way to assign who teaches, though the schema, session header, and Excel report all display it |
| Session detail: Details/Attendance tabs, inline edit, pinned save bar | `/sessions/$id` | `components/sessions/session-detail-content.tsx` | **Shipped** |
| Deep-link `?sessionId=` opens the detail modal | `/sessions` | `routes/sessions.tsx:28-31, 84-91` | **Shipped** |
| Per-session Excel report (2 sheets, color-coded statuses) | `/sessions/$id` | `session-detail-content.tsx:112-121`, `lib/export.ts:482-596` | **Shipped** |

### 3.5 Attendance

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| Tap-to-cycle attendance, tablet-sized targets, live counts, sticky save | `/sessions/$id/attendance` | `routes/sessions/$id.attendance.tsx` | **Shipped** (ungated) |
| Same UI embedded as a tab in session detail, with change highlighting | `/sessions/$id` | `session-detail-content.tsx:407-551` | **Shipped** |
| Four statuses incl. `unmarked`; past sessions cycle without it and coerce leftovers to `absent` | both | `$id.attendance.tsx:48-50, 93-100` | **Shipped** |
| **Auto-resolve** `unmarked` → `absent` for past sessions, once per login | — | `lib/resolve-attendance.ts`, `db/setup-functions.ts:16-25` (Postgres `security definer` fn), called at `routes/__root.tsx:130-134` | **Shipped** |
| Save semantics | — | `hooks/use-sessions.ts:172-191` | **Partial** — save is `DELETE all for session` then `INSERT`, not an upsert. Not atomic; two people saving at once can lose data (see §7) |

### 3.6 Kiosk Self-Service Check-In

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| Full-screen, header-less, public route | `/kiosk/$sessionId` | `routes/kiosk/$sessionId.tsx`, `routes/__root.tsx:54, 67-68, 107` | **Shipped** |
| **PIN gate on entry** *and* exit (PIN + timeout read from `parishes` table) | " | `$sessionId.tsx:199-228, 1137-1262` | **Shipped** |
| Grid **and** list view, letter badges, sticky A–Z scrubber with touch-drag | " | `$sessionId.tsx:464-479, 520-754` | **Shipped** |
| Fuzzy search, first/last name sort toggle, virtual-keyboard-aware layout | " | `$sessionId.tsx:102-106, 455-463`, `hooks/use-virtual-keyboard.ts` | **Shipped** |
| Confirm → animated success screen with pulse rings + countdown bar | " | `$sessionId.tsx:763-894` | **Shipped** |
| **Walk-in registration** — self-serve enrolment with type pills, creates a `pending` participant and checks them in | " | `$sessionId.tsx:249-292, 907-1132`, `hooks/use-walk-in.ts:4-38` | **Shipped** |
| Demo-cohort PIN hint (shown only when cohort is named "Demo") | " | `$sessionId.tsx:199, 1252-1258` | **Shipped** |
| **"Update My Info" screen** | " | `$sessionId.tsx:316-340` | ⚠️ **Stubbed** — the form renders and accepts edits, but `onRegister` at `:328-330` **discards every field** and only checks the person in. Edits are silently lost |

### 3.7 Reports & Analytics

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| Headline stats: total/completed sessions, overall attendance %, active participants, type split, at-risk count | `/reports` | `routes/reports.tsx:283-321, 523-564` | **Shipped** |
| Attendance trend — hand-rolled SVG area chart with monotone cubic (Fritsch-Carlson) spline, no chart library | `/reports` | `components/attendance-area-chart.tsx:23-90` | **Shipped** |
| **Insight cards**: Momentum (trend delta), Absence Creep (rising excused = dropout predictor), Consistency (sessions ≥75%) | `/reports` | `routes/reports.tsx:216-253, 364-516` | **Shipped** |
| Stage distribution split by OCIA / Confirmation track | `/reports` | `routes/reports.tsx:600-697` | **Shipped** |
| "Needing Follow-Up" (<60% attendance) & "Without Sponsors" cards + view-all modals + per-list export | `/reports` | `routes/reports.tsx:700, 813-946` | **Shipped** |
| Export Data section (6 buttons) | `/reports` | `routes/reports.tsx:705-796` | **Shipped**, gated on `export` |
| **Old stub reports page** (5 non-functional cards: "Generate PDF", "Upload CSV"…) | `/reports/` | `routes/reports/index.tsx` | 💀 **Dead code** — `routes/reports.tsx` has no `<Outlet/>`, so this file is unreachable |

### 3.8 CSV / XLSX Import

| Feature | Entry point | Key files | Maturity |
|---|---|---|---|
| 3-step wizard: upload → review → import, with drag-and-drop | Participants & Sponsors list | `components/import-participants-modal.tsx`, `import-sponsors-modal.tsx` | **Shipped** |
| Accepts `.csv`, `.xlsx`, `.xls` | " | `lib/csv-import.ts:161-165, 379-404` | **Shipped** |
| Downloadable XLSX template with dropdown validations for Type/Stage/Status and a DOB number format | " | `lib/csv-import.ts:49-149` | **Shipped** |
| 13-column participant mapping, order-independent, normalized headers | " | `lib/csv-import.ts:33-47, 447-449` | **Shipped** |
| Per-row validation, type-alias resolution, stage matching, defaults | " | `lib/csv-import.ts:225-293, 459-487` | **Shipped** |
| Duplicate detection (email, then first+last name); duplicates auto-excluded but re-checkable | " | `lib/csv-import.ts:320-373`, modal `:103-110, 141-151` | **Shipped** |
| Writes to Supabase row-by-row with per-row error collection | " | `import-participants-modal.tsx:173` | **Partial** — sequential, no transaction; a mid-run failure leaves partial data |
| Sponsor import (6 columns) | Sponsors list | `lib/csv-import-sponsors.ts` | **Partial** — naive `line.split(",")` parser (`:125`) breaks on quoted commas; over-broad example-row filter (`:180`) drops any row whose name contains "example" |
| **Column-mapping UI** | — | — | ❌ **Does not exist.** Headers must match the template |

### 3.9 Settings

All settings live on **one page** with slide-over sheets. The five sub-routes are redirect shims.

| Feature | Route | Key files | Maturity |
|---|---|---|---|
| Account identity card (name, role badge, email) | `/settings` | `routes/settings/index.tsx:132-150` | **Shipped** |
| Parish info edit (name, address w/ Google autocomplete, city/state/zip, phone) | `/settings` sheet | `settings/index.tsx:1027-1155`, `hooks/use-parish.ts` | **Shipped**, gated |
| **Stage Tracks**: dual pipeline visual; rename/add/delete stages per track; refuses to delete a stage with participants or transitions; **Restore Defaults** safely reassigns participants | `/settings` sheet | `settings/index.tsx:1159-1466`, `hooks/use-stages.ts:53-280` | **Shipped**, gated |
| **Cohort years**: create, exclusive activate, delete-with-cascade + count-aware confirm | `/settings` | `settings/index.tsx:517-800`, `hooks/use-cohorts.ts` | **Shipped**, gated |
| **Team**: list with roles, invite by email (real Supabase invite), edit name/email/role, remove (deletes auth user + profile); self-role and director-role locked | `/settings` sheets | `settings/index.tsx:804-1023, 1626-1947`, `lib/server/*` | **Partial** — server functions never verify the caller (`invite-team-member.ts:18`; `manage-team-member.ts:19, 52`) |
| **Kiosk**: PIN (4–8 digits, confirm field, show/hide) + auto-reset timeout, persisted to `parishes` | `/settings` sheet | `settings/index.tsx:1470-1624` | **Shipped**, gated |
| **Danger Zone**: two-step confirm, deletes all attendance/sacraments/transitions/sponsors/participants/sessions/cohorts | `/settings` | `settings/index.tsx:1951-2073` | **Shipped**, gated |
| Stage drag handles (`GripVertical`) | `/settings` sheet | `settings/index.tsx:1417-1419` | ⚠️ **UI-only** — the handle is decorative; there is no drag-and-drop. Order is derived from array position only |
| Sub-routes `/settings/{parish,stages,users,cohorts,kiosk}` | " | `routes/settings/*.tsx` | **Stubbed** — each is an 8-line `beforeLoad` redirect to `/settings` |

### 3.10 Liturgical Calendar

| Feature | Key files | Maturity |
|---|---|---|
| Full US liturgical year from **romcal v1.3.0** — seasons, ranks, colors, all celebrations | `lib/liturgical.ts:69-107` | **Shipped** |
| Per-day overlay in the session calendar with liturgical color coding | `components/sessions/session-calendar-cell.tsx:30-33` | **Shipped** |
| Today's highest-ranked celebration + concurrent celebrations on the dashboard | `hooks/use-liturgical-day.ts:49-103` | **Shipped** |
| Easter Vigil countdown with roll-over to next year | `hooks/use-liturgical-day.ts:123-182` | **Shipped** |
| Robustness | `use-liturgical-day.ts:193-195` | **Partial** — whole hook wrapped in a bare `try/catch → null`, so any romcal shape change silently removes all liturgical UI with no error |

---

## 4. Route Map

Rendering note: `/participants` and `/sponsors` are **layout routes that render their own list**;
their `new` and `$id` children render inside a right-side `Sheet` overlay
(`participants.tsx:1081-1099`, `sponsors.tsx:985-1003`). `/sessions` is a layout that
**bypasses itself** for full-page children (`sessions.tsx:47-49`).

| Path | Purpose | Auth | Role gating | Key component / file |
|---|---|---|---|---|
| `/` | Dashboard | **Required** | none | `routes/index.tsx` |
| `/login` | Sign in (mock, 3 demo buttons) | Public | — | `routes/login.tsx` |
| `/auth/callback` | Accept email invite, set password | Public | — | `routes/auth/callback.tsx` |
| `/participants` | Roster list + sheet host | **Required** | Import/Export buttons gated | `routes/participants.tsx` |
| `/participants/` | — | Required | — | `routes/participants/index.tsx` (renders `null`) |
| `/participants/new` | Create participant (in sheet) | **Required** | ⚠️ **none** | `routes/participants/new.tsx` |
| `/participants/$id` | Detail — 4 tabs (in sheet) | **Required** | ⚠️ **none** | `routes/participants/$id.tsx` |
| `/sponsors` | Sponsor directory + sheet host | **Required** | Import/Export buttons gated | `routes/sponsors.tsx` |
| `/sponsors/` | — | Required | — | `routes/sponsors/index.tsx` (renders `null`) |
| `/sponsors/new` | Create sponsor (in sheet) | **Required** | ⚠️ **none** | `routes/sponsors/new.tsx` |
| `/sponsors/$id` | Sponsor detail (in sheet) | **Required** | ⚠️ **none** | `routes/sponsors/$id.tsx` |
| `/sessions` | Calendar / card list; `?sessionId=` opens detail modal | **Required** | ⚠️ **none** | `routes/sessions.tsx` |
| `/sessions/` | — | Required | — | `routes/sessions/index.tsx` (renders `null`) |
| `/sessions/new` | Opens Create Session modal on the list | **Required** | ⚠️ **none** | `routes/sessions/new.tsx` (`null`) + `sessions.tsx:143` |
| `/sessions/$id` | Session detail (full page) | **Required** | ⚠️ **none** | `routes/sessions/$id.tsx` → `session-detail-content.tsx` |
| `/sessions/$id/attendance` | Take attendance (full page) | **Required** | ⚠️ **none** | `routes/sessions/$id.attendance.tsx` |
| `/kiosk/$sessionId` | **Public** self-service kiosk | **None** (PIN only) | PIN from `parishes.kiosk_pin` | `routes/kiosk/$sessionId.tsx` |
| `/reports` | Analytics + exports | **Required** | Export section gated on `export` | `routes/reports.tsx` |
| `/reports/` | 💀 unreachable stub | — | — | `routes/reports/index.tsx` |
| `/settings` | Settings hub (all sections + sheets) | **Required** | Sections gated on `settings:edit` / `users:manage` | `routes/settings/index.tsx` |
| `/settings/parish` | → redirect `/settings` | Required | — | `routes/settings/parish.tsx` |
| `/settings/stages` | → redirect `/settings` | Required | — | `routes/settings/stages.tsx` |
| `/settings/users` | → redirect `/settings` | Required | — | `routes/settings/users.tsx` |
| `/settings/cohorts` | → redirect `/settings` | Required | — | `routes/settings/cohorts.tsx` |
| `/settings/kiosk` | → redirect `/settings` | Required | — | `routes/settings/kiosk.tsx` |

**Auth guard.** `routes/__root.tsx:109-149`. `PUBLIC_ROUTES = ["/login", "/kiosk", "/auth"]`
(`:107`). Unauthenticated users hitting anything else are redirected to `/login`. The guard is a
client-side `useEffect` — there is no server-side route protection.

**Layout modes.** `/login` and `/auth/*` render full-screen; `/kiosk/*` renders full-screen with no
sidebar; everything else gets the collapsible sidebar shell (`__root.tsx:51-104`).

---

## 5. User Journeys

### Journey 1 — Enrol a new participant

1. Director clicks **Add Participant** on the dashboard or roster → `routes/index.tsx:403` /
   `routes/participants.tsx:425-431`.
2. `/participants/new` opens **in a right-side sheet** over the roster
   (`routes/participants.tsx:1081-1099`).
3. Fills Contact Information; the Address field is a live Google Places autocomplete that
   auto-fills city/state/zip (`components/address-autocomplete.tsx:103-118`,
   `lib/google-places.ts`). Without `VITE_GOOGLE_PLACES_API_KEY` it silently degrades to a plain
   text box (`google-places.ts:26`).
4. Picks **Type** — choosing "Confirmation Candidate" switches the Starting Stage list to the
   Confirmation track (`routes/participants/new.tsx:398-401, 446-501`, `lib/types.ts:91-93`).
   Choosing "Candidate" reveals *Denomination of Origin* (`new.tsx:419-444`).
5. Optionally sets marriage status, sponsor, notes, and the two document switches.
6. Submit → `useCreateParticipant()` (`hooks/use-participants.ts:131-170`) inserts into Supabase
   with `cohort_year` forced to the active cohort (`new.tsx:82`), then navigates back to
   `/participants`.
7. The new person appears in the roster and in the dashboard's Recent Activity as "Enrolled"
   (`routes/index.tsx:216-226`).

*Gotchas:* only first and last name are validated; if no cohort is active the participant is saved
with an empty `cohort_year` and disappears from the cohort-filtered roster.

### Journey 2 — Run a weekly session and take attendance

1. Director opens `/sessions`, which defaults to the **liturgical calendar**
   (`routes/sessions.tsx:72-75`). Each cell shows the feast/season alongside any sessions
   (`session-calendar-cell.tsx`).
2. Clicking an empty day opens the Create Session modal pre-filled with that date
   (`sessions.tsx:102-105`, `create-session-modal.tsx`).
3. Enters date + topic → `useCreateSession()` (`hooks/use-sessions.ts:98-124`) attaches the active
   `cohort_id` (`create-session-form.tsx:35`). *Note: `catechist_id` is always `null` — there is no
   picker.*
4. On class night the catechist opens the session and hits **Take Attendance**
   (`session-card.tsx:106-113`) → `/sessions/$id/attendance`.
5. Taps each name to cycle status. Today/future sessions cycle
   `unmarked → present → absent → excused`; past sessions skip `unmarked`
   (`$id.attendance.tsx:48-50`).
6. **Save Attendance** → `useUpdateAttendance()` deletes then re-inserts every row for the session
   (`hooks/use-sessions.ts:172-191`), and returns to the session detail.
7. Any `unmarked` rows on past sessions are later coerced to `absent` by the Postgres function
   `resolve_unmarked_attendance()` (`db/setup-functions.ts:16-25`), which fires once per login from
   `routes/__root.tsx:130-134`.
8. The result flows into the dashboard sparkline, the Reports trend chart, and every attendance
   export.

### Journey 3 — Kiosk self-check-in at the door

1. Before class, a leader opens the session and taps **Start Kiosk**
   (`session-card.tsx:99-106`, `upcoming-session-banner.tsx:156-158`, or the dashboard
   "Start Check-In" at `routes/index.tsx:289-310`) → `/kiosk/$sessionId`, a **public** route.
2. The kiosk demands the parish PIN before showing anything
   (`kiosk/$sessionId.tsx:201-212`); the PIN and the auto-reset timeout come from the `parishes`
   row (`:58-59`, configurable at `settings/index.tsx:1470-1624`).
3. The tablet is left on the list screen: a live `checked-in / total` counter, search, first/last
   sort, grid or list view, and an A–Z scrubber (`:345-757`).
4. A participant taps their name → **"Is this you?"** confirm card → **Check Me In**
   (`:763-823`).
5. `handleCheckIn` (`:133-152`) marks them present and rebuilds the *entire* attendance record set
   for the session, then shows an animated success screen with pulse rings and a countdown bar
   (`:828-894`) that auto-resets.
6. **Not on the list?** The Walk-In card opens a self-registration form — first/last name, optional
   email, and a three-way type picker with plain-language hints ("Not yet baptized" / "Baptized
   non-Catholic" / "Baptized Catholic") (`:907-1067`).
7. Submitting creates a participant with `status: "pending"` (`hooks/use-walk-in.ts:23`) and
   immediately inserts a `present` attendance row (`$sessionId.tsx:264-268`).
8. Staff see the count within 30 seconds: a badge on the Participants nav item
   (`components/Header.tsx:57, 187-191`), a dashboard banner (`routes/index.tsx:377-395`), and a
   roster banner with a one-click "Review" filter (`routes/participants.tsx:436-463`).
9. Exiting requires the PIN again (`:217-228`).

*Known defect:* the **Update My Info** path (`:316-340`) shows an editable form but throws the edits
away — see §7.

### Journey 4 — Advance a participant through a rite

1. Open the participant → **Journey** tab (`routes/participants/$id.tsx:318-325`).
2. The tab shows a numbered pipeline for the participant's track and every transition recorded so
   far (`:1416-1544`).
3. Click **Record Transition** (`:1254-1270`).
4. Pick the **New Stage** — the dropdown only offers stages ahead of the current one on the correct
   track (`:1233-1241`).
5. Pick the **Rite** from the canonical list — 12 OCIA rites from Rite of Acceptance through
   Sacraments of Initiation at the Easter Vigil (`:1160-1173`), or 3 Confirmation rites
   (`:1175-1179`) — or choose "Other (custom)".
6. Set the date and optional notes, then **Record** → `useRecordTransition()`
   (`hooks/use-participants.ts:310-359`) writes a `stage_transitions` row **and** updates
   `participants.current_stage_id` in one mutation, attributing it to the signed-in user.
7. Downstream: the pipeline advances, the Reports stage distribution shifts, and the dashboard
   Recent Activity shows `Inquiry Period → Catechumenate` with the recorder's name
   (`routes/index.tsx:161-178`).

### Journey 5 — Import a roster from a spreadsheet

1. On `/participants`, click **Import** (visible to `participants:write` holders,
   `participants.tsx:1104-1116`).
2. Step 1 — download the **XLSX template**, which ships with dropdown validations for Type, Status,
   and the parish's live Stage names, plus a greyed example row
   (`lib/csv-import.ts:49-149`).
3. Fill it in, then drag it back onto the modal (`.csv`, `.xlsx`, `.xls` all accepted,
   `csv-import.ts:161-165`).
4. Step 2 — **Review**. The modal reports rows / valid / errors / duplicates, and renders a table
   with per-row checkboxes. Invalid rows are disabled; likely duplicates are flagged
   ("Possible duplicate of Jane Doe (Email match)") and **pre-unchecked**, but can be re-included
   (`import-participants-modal.tsx:407-572`).
5. Step 3 — **Import**. Rows are inserted one at a time via `useCreateParticipant()`
   (`import-participants-modal.tsx:173`), with a progress bar and a per-row error list at the end.
   Cohort is forced to the active cohort and sponsor is left unassigned (`csv-import.ts:289-290`).
6. Sponsors follow the same flow from `/sponsors` (`import-sponsors-modal.tsx`).

*Gotchas:* no column-mapping step (headers must match); no transaction, so a failure mid-import
leaves rows already written; the sponsor CSV parser cannot handle quoted commas.

### Journey 6 — Produce the year-end report

1. Director opens `/reports`. Everything is scoped to the **active cohort**
   (`routes/reports.tsx:53-70`).
2. Reads the headline numbers: sessions held, overall attendance %, active participants by type,
   and how many need follow-up (`:283-321, 523-564`).
3. Scans the **attendance trend** chart and the three insight cards — Momentum, Absence Creep,
   Consistency (`:216-253, 364-516`).
4. Reviews **Stage Distribution**, split by OCIA and Confirmation track (`:600-697`).
5. Works the two action lists — **Needing Follow-Up** (<60% attendance) and **Without Sponsors** —
   each with a "View all" modal and its own export (`:700, 813-946`).
6. Downloads from **Export Data** (`:705-796`) — six one-click Excel workbooks. For a single
   session, the per-session 2-sheet report is on the session detail
   (`session-detail-content.tsx:112-121`).

---

## 6. Data & Reporting Capabilities

### 6.1 Format

**Everything exports as `.xlsx` (Excel), not CSV.** `src/lib/export.ts` uses **exceljs**
(dynamically imported at `export.ts:20`) with bold shaded header rows, thin borders, and
auto-fitted column widths (`export.ts:19-73`). *There is no CSV export path in the app*, despite
what `README.md` and `docs/TECH-DECISIONS.md` claim.

### 6.2 Export catalogue

| # | Export | Sheet(s) | Contents | Where |
|---|---|---|---|---|
| 1 | Participant Roster | Participants | 18 cols: name, type, stage, status, full contact, DOB, denomination, marriage status, interview ✓, birth cert ✓, cohort, sponsor | `/reports`, `/participants` — `export.ts:79-130` |
| 2 | Sponsor Directory | Sponsors | Name, contact, parish member, semicolon-joined assigned participants, notes | `/reports`, `/sponsors` — `export.ts:136-168` |
| 3 | Attendance Records | Attendance | One row per session × participant | `/reports` — `export.ts:174-208` |
| 4 | **Attendance Grid** | Attendance Grid | Participant × session matrix + present/excused/absent totals + rate % | `/reports` — `export.ts:214-273` |
| 5 | **Readiness Checklist** | Readiness Checklist | Sponsor ✓, interview ✓, birth cert ✓, marriage status, attendance rate — scored **Ready / Partial / Needs Attention** (5 checks, ≥75% attendance) | `/reports` — `export.ts:306-369` |
| 6 | Contact Sheet | Contact Sheet | Printable participant + sponsor phone/email list | `/reports` — `export.ts:375-408` |
| 7 | Follow-Up List | Follow-Up List | At-risk participants with rate, present/total, contact | `/reports` follow-up card — `export.ts:414-447` |
| 8 | Without Sponsors | Without Sponsors | Unpaired participants | `/reports` sponsors card — `export.ts:453-476` |
| 9 | **Session Report** | *Summary* + *Attendance* | Session metadata + metrics sheet, plus a color-coded roster sheet | Session detail — `export.ts:482-596` |
| 10 | ~~Stage Summary~~ | Stage Summary | Per-stage active/total counts + % | 💀 **Dead code** — `export.ts:279-300` is never imported by any component |

### 6.3 KPIs computed in-app

| KPI | Definition | Where |
|---|---|---|
| Overall attendance rate | present ÷ (present+absent+excused) across **past** sessions only | `reports.tsx:122-134` |
| Per-session rate | present ÷ decided, per session | `reports.tsx:93-113` |
| Per-participant rate | present ÷ non-`unmarked` records | `reports.tsx:178-202` |
| **At risk** | active participant, rate < 60%, ≥1 session | `reports.tsx:205-207` |
| **Momentum** | mean rate of last N sessions − previous N (N ≤ 3) | `reports.tsx:223-227` |
| **Absence Creep** | change in excused-% between the two windows; rising = dropout warning | `reports.tsx:229-237` |
| **Consistency** | count of the last ≤8 sessions at ≥75% | `reports.tsx:239-243` |
| Readiness score | 5 boolean checks → Ready (5) / Partial (≥3) / Needs Attention | `export.ts:338-347` |
| Stage distribution | active participants per stage, per track | `reports.tsx:137-145` |
| Pending walk-ins | count of `status = 'pending'`, polled every 30s | `hooks/use-walk-in.ts:40-56` |

### 6.4 What is **not** available

- No PDF output anywhere (the stub page at `routes/reports/index.tsx:26, 37` advertises "Generate
  PDF" but is unreachable dead code).
- No cross-cohort / year-over-year comparison — everything is scoped to the single active cohort.
- No scheduled or emailed reports.
- No sacrament-register export (sacrament data is captured but only reachable per-participant).

---

## 7. Gaps & Unfinished Work

### 7.1 Every TODO / FIXME in `src/`

| File:line | Comment | Severity |
|---|---|---|
| `src/lib/auth.tsx:11` | `// TODO: Replace with real Supabase Auth when ready` | 🔴 Critical |
| `src/db/setup-rls.ts:14` | `// TODO: Add proper RLS policies before production` | 🔴 Critical |
| `src/lib/server/invite-team-member.ts:18` | `// TODO: When real auth is added, validate the caller's session here` | 🔴 Critical |
| `src/lib/server/manage-team-member.ts:19` | same, on `updateTeamMember` | 🔴 Critical |
| `src/lib/server/manage-team-member.ts:52` | same, on `removeTeamMember` | 🔴 Critical |

There are **no** `FIXME`, `HACK`, or `XXX` markers in the codebase.

### 7.2 Mock data

| Item | Finding |
|---|---|
| `src/lib/mock-data.ts` (366 lines) | 💀 **Dead code.** Grepped across `src/` — nothing imports it. Safe to delete |
| Faker in `src/db/seed-data.ts` | ✅ Legitimate — a dev seeder run via `tsx`, not shipped to the client |
| `MOCK_USERS` in `src/lib/auth.tsx:14-42` | 🔴 **Live in production code path.** Three hardcoded users, password `"password"`, hardcoded `PARISH_ID` at `:12` |

### 7.3 Dead / unreachable code

| Item | Why it's dead |
|---|---|
| `src/routes/reports/index.tsx` (81 lines) | `routes/reports.tsx` renders no `<Outlet/>`, so this child route never mounts. All 5 of its buttons are `<button>` with no `onClick` (`:75`) |
| `src/lib/export.ts:279-300` `exportStageSummary` | Never imported by any component |
| `src/lib/mock-data.ts` | Never imported |
| `src/routes/{participants,sponsors,sessions}/index.tsx` | Each is `component: () => null` — placeholder children of their layout routes |
| `src/routes/settings/{parish,stages,users,cohorts,kiosk}.tsx` | 8-line redirect shims |
| `use-persisted-state.ts:24-25` `stateRef` | Assigned, never read |
| `sponsors/$id.tsx:737-742` | Filter clause is unreachable — those IDs are already in `assignedIds` |

### 7.4 Features that are UI-only or silently broken

| # | Issue | Location | Impact |
|---|---|---|---|
| 1 | **Kiosk "Update My Info" discards all edits.** The form collects phone/email/name but `onRegister` ignores its arguments and only checks the person in | `routes/kiosk/$sessionId.tsx:328-330` | 🔴 Participants believe they updated their contact details; nothing is saved |
| 2 | **Invited users cannot sign in.** Real Supabase invite + callback, mock-only login | `routes/auth/callback.tsx` vs `lib/auth.tsx:125-133` | 🔴 Team onboarding is a dead end |
| 3 | **Attendance save is delete-then-insert, not upsert** | `hooks/use-sessions.ts:172-191` | 🔴 Non-atomic. Kiosk check-ins (which rewrite the whole set, `kiosk/$sessionId.tsx:140-149`) race with a catechist saving in the app — one side's absent/excused marks are silently destroyed |
| 4 | **No way to assign a catechist to a session** — hardcoded `null` | `components/sessions/create-session-form.tsx:33` | 🟠 The schema, session header, and Excel report all display a catechist that can never be set |
| 5 | Stage **drag handles don't drag** | `routes/settings/index.tsx:1417-1419` | 🟠 Implies reordering that doesn't exist |
| 6 | Sponsor created with no active cohort becomes **invisible** | `sponsors/new.tsx:40` vs `sponsors.tsx:88` | 🟠 Silent data loss from the user's point of view |
| 7 | Participant created with no active cohort gets **empty `cohort_year`** | `participants/new.tsx:82` | 🟠 Same |
| 8 | Participant created before stages load gets **empty `current_stage_id`** | `participants/new.tsx:69` | 🟠 Violates a NOT NULL FK; insert will fail with no error UI |
| 9 | **No error UI on any create form** — a failed mutation just stops the spinner | `participants/new.tsx`, `sponsors/new.tsx` | 🟠 Users can't tell success from failure |
| 10 | `user!` non-null assertions in both create forms | `participants/new.tsx:85, 93`; `sponsors/new.tsx:39, 42` | 🟠 Unguarded TypeError |
| 11 | Sponsor CSV parser can't handle quoted commas | `lib/csv-import-sponsors.ts:125` | 🟠 Silent field-shifting corruption |
| 12 | Sponsor import drops any row whose name contains "example" | `lib/csv-import-sponsors.ts:180` | 🟡 |
| 13 | Import default stage is always "Inquiry Period" regardless of track | `lib/csv-import.ts:189` | 🟡 Confirmation candidates land on an OCIA stage |
| 14 | `useCreateSponsor` writes to the wrong query key (`["sponsors"]` vs `["sponsors", {cohortId}]`) | `hooks/use-sponsors.ts:68-73` | 🟡 Imported sponsors don't appear until refetch |
| 15 | Two competing notes editors on the sponsor page can clobber the stamped history | `sponsors/$id.tsx:426-433` vs `:128-145` | 🟡 |
| 16 | Participant Attendance tab hard-capped at 20 rows with no pagination | `routes/participants/$id.tsx:2122` | 🟡 A full year is ~30 sessions |
| 17 | Debug `console.log` left in the liturgical hook, runs every render | `hooks/use-liturgical-day.ts:92` | 🟡 |
| 18 | Whole liturgical hook wrapped in `try/catch → null` | `hooks/use-liturgical-day.ts:193-195` | 🟡 Failures are invisible |
| 19 | Google Places failure is completely silent | `lib/google-places.ts:26`; `address-autocomplete.tsx:54-58` | 🟡 Autocomplete just stops working on any deploy missing the key |
| 20 | Address parser only reads `c.types[0]` | `lib/google-places.ts:48` | 🟡 Some addresses lose the city |
| 21 | Autocomplete ARIA is half-wired (`role="option"` without `role="listbox"`/`combobox`) | `address-autocomplete.tsx:176-198` | 🟡 Screen readers won't announce suggestions |
| 22 | `db:setup-rls` and `db:setup-functions` have **no npm scripts** | `package.json:11-24` vs `src/db/setup-*.ts` | 🟡 A fresh environment silently lacks `resolve_unmarked_attendance()` |
| 23 | Imports are sequential with no transaction or rollback | both import modals | 🟡 Partial-write on failure |

### 7.5 Missing infrastructure

| Missing | Evidence |
|---|---|
| **Any tests at all** | `pnpm test` runs vitest; `find src -name "*.test.*"` returns nothing. Vitest, jsdom, and Testing Library are installed and unused |
| **Offline / PowerSync** | `PLAN.md` Phase 6. No `@powersync/*` in `package.json`; no service worker |
| **Capacitor / native** | `PLAN.md` Phase 7. Not installed |
| **Server-side authorization** | The only server functions (`lib/server/*`) explicitly skip it |
| **Parish scoping on reads** | No query filters by `parish_id` |
| **CI configuration** | No `.github/` workflows |
| **A single deployment target** | Both `netlify.toml` **and** `.vercel/project.json` are present — ambiguous |

---

## 8. Product Roadmap Recommendations

Prioritized for **restarting development**. Effort is engineer-days for one developer familiar with
the stack.

### P0 — Blockers. Do not deploy to a real parish until these are done.

| # | Item | Rationale (evidence) | Effort |
|---|---|---|---|
| **P0-1** | **Replace mock auth with Supabase Auth** | `auth.tsx:11` TODO; `MOCK_USERS` with password `"password"` at `:14-42`; the invite→callback flow already uses real Supabase (`auth/callback.tsx:84-105`) so half the work exists. Unblocks P0-2 and fixes gap §7.4-2 | 3–5 d |
| **P0-2** | **Write real RLS policies** | `setup-rls.ts:33-35` is `USING (true)`. Until this lands, the anon key in the client bundle grants full read/write on participant PII — names, addresses, DOB, marriage status | 3–4 d |
| **P0-3** | **Enforce `users:manage` server-side** | `invite-team-member.ts:18`, `manage-team-member.ts:19, 52` — these run with the **service-role key** (`supabase-admin.ts:5-7`) and never check the caller. Any visitor can POST to them and delete every user | 1 d |
| **P0-4** | **Gate the ungated write paths** | Matrix rows 13–24. A `readonly` user can today delete participants and sponsors. Cheapest version: a `<RequirePermission>` wrapper + `beforeLoad` guards on the create routes | 2 d |
| **P0-5** | **Make attendance saves atomic** | `use-sessions.ts:172-191` delete-then-insert races the kiosk's whole-set rewrite (`kiosk/$sessionId.tsx:140-149`). Add the `UNIQUE(session_id, participant_id)` constraint `docs/SCHEMA.md` already claims exists, then `upsert` | 1–2 d |

### P1 — High value, low cost. Fix visible product lies.

| # | Item | Rationale (evidence) | Effort |
|---|---|---|---|
| **P1-1** | **Fix or remove kiosk "Update My Info"** | `kiosk/$sessionId.tsx:328-330` throws away everything the participant typed. Wire it to `useUpdateParticipant` — the mutation already exists | 0.5 d |
| **P1-2** | **Add a catechist picker to sessions** | `create-session-form.tsx:33` hardcodes `null` while three surfaces display the field. `useTeam()` already returns the list | 0.5 d |
| **P1-3** | **Guard the "no active cohort" paths** | Gaps §7.4-6/7/8 — silently orphaned or invisible records. Block the form or default sensibly | 1 d |
| **P1-4** | **Error + success toasts on all mutations** | No create form surfaces failure (§7.4-9). Users cannot distinguish saved from lost | 1 d |
| **P1-5** | **Delete dead code** | `lib/mock-data.ts`, `routes/reports/index.tsx`, `export.ts:279-300`. Removes the single biggest source of "is this real?" confusion for the next developer or agent | 0.5 d |
| **P1-6** | **Rewrite README + PLAN + TECH-DECISIONS, delete SCREENS** | §9 — the docs describe a mock-data prototype that no longer exists, and would mislead any new contributor | 0.5 d |
| **P1-7** | **Add `db:setup-rls` / `db:setup-functions` npm scripts** | `package.json` omits them, so a fresh environment lacks `resolve_unmarked_attendance()` and attendance never auto-resolves | 0.25 d |
| **P1-8** | **Paginate the participant Attendance tab** | Hard cap of 20 (`participants/$id.tsx:2122`) truncates a full OCIA year | 0.5 d |

### P2 — Product completeness

| # | Item | Rationale | Effort |
|---|---|---|---|
| **P2-1** | Test suite for business logic | Zero tests. Start with the highest-risk pure logic: `lib/csv-import.ts` parsing/dedup, `lib/export.ts` readiness scoring, `reports.tsx` KPI math, `hooks/use-stages.ts` restore-defaults | 4–5 d |
| **P2-2** | Column-mapping step in the import wizard | The one real gap vs. a standard importer; headers must match the template exactly | 2 d |
| **P2-3** | Harden the sponsor CSV parser | `csv-import-sponsors.ts:125` naive split corrupts quoted fields. Reuse the participant parser (`csv-import.ts:410-441`) | 0.5 d |
| **P2-4** | Batch imports in a transaction | Partial writes on failure | 1 d |
| **P2-5** | Stage drag-and-drop reordering | The handle already implies it (`settings/index.tsx:1417`) | 1–2 d |
| **P2-6** | Sacrament register export | Sacrament data is captured but only visible one participant at a time — parishes need a register for the diocese | 1 d |
| **P2-7** | Scope all reads by `parish_id` | Multi-tenancy is schema-only; no hook filters. Cheap now, expensive after a second parish | 1 d |
| **P2-8** | Pick one deploy target | Both `netlify.toml` and `.vercel/` exist | 0.25 d |

### P3 — Deferred / previously planned

| # | Item | Rationale | Effort |
|---|---|---|---|
| **P3-1** | Offline support (PowerSync) | `PLAN.md` Phase 6, never started. Genuinely valuable — parish halls have poor wifi and the kiosk is the most latency-sensitive screen — but it's a large project and should follow P0/P1 | 10–15 d |
| **P3-2** | Native wrapper (Capacitor) | `PLAN.md` Phase 7. The PWA already works on tablets; defer until offline lands | 5–8 d |
| **P3-3** | Year-over-year / cross-cohort reporting | Everything is single-cohort today; multi-year retention trends are a natural director ask | 3 d |
| **P3-4** | PDF output | The dead stub advertised it; Excel currently covers the need | 3 d |
| **P3-5** | Accessibility pass | Half-wired autocomplete ARIA (`address-autocomplete.tsx:176-198`), unlabeled icon-only delete buttons (`sponsors/$id.tsx:195-201`), hand-rolled modals with no focus trap or Escape handling | 3 d |

---

## 9. Documentation Drift

Everything below is a claim in an existing doc that the code contradicts. **Treat the existing docs
as historical artifacts of an early prototype phase.**

### 9.1 `README.md`

| README claim | Reality |
|---|---|
| "Data: TanStack Query v5 **(currently mock data)**" | All hooks query real Supabase. `lib/mock-data.ts` is unimported dead code |
| "Database: Drizzle ORM + PostgreSQL **(schema defined, not connected)**" | Connected. 3 migrations applied (`drizzle/meta/_journal.json`), live Supabase client at `lib/supabase.ts` |
| "**CSV exports**: Participant Roster, Attendance Records, Attendance Grid, Stage Summary" | **XLSX** via exceljs; **10** export functions, 9 wired; Stage Summary is the one that *isn't* wired |
| Demo accounts `director@stmichaels.org` / `catechist@stmichaels.org` | Actually `<real-staff-email-redacted>` and `<real-personal-email-redacted>` (`auth.tsx:17, 26`) |
| "Role-based access: Director, Catechist, Read Only" | Four roles — **Coordinator** is missing from the docs |
| "Phase 1b Database: **Pending**" | Done |
| "**9 tables** defined in `src/db/schema.ts`" | **10** — `cohorts` was added and is central to the app |
| "Default OCIA Stages: 1–5" | **9** stages across **two tracks** (OCIA + Confirmation), `lib/default-stages.ts` |
| "PIN-protected exit (default `1234`)" | PIN is required on **entry and exit**, and is parish-configurable in Settings |
| "Attendance: present/absent/excused" | Four statuses — `unmarked` exists and drives auto-resolution |
| Project structure tree | Omits `cohorts`, kiosk walk-in, liturgical calendar, CSV import, sponsors detail, `lib/server/`, `components/sessions/` |
| "`pnpm test` — Run tests (Vitest)" | **There are no test files** |
| Known issue: "`pnpm build` fails … vinxi/rollup on Windows" | Build is `vite build` now (`package.json:9`); vinxi is not a dependency |
| "Auth is mock-only … Replace before production" | ✅ **Still true** — the one accurate warning |
| "All data is Faker-generated mock data" | False |
| Settings routes listed as separate pages | All five are redirects to a single `/settings` page |

### 9.2 `docs/PLAN.md`

| PLAN claim | Reality |
|---|---|
| "Phase 1b Database Setup (**PENDING**)" | Complete — Supabase live, migrations applied, seeders written |
| "**Mock Data First** — all UI built against `src/lib/mock-data.ts`" | Obsolete; that file is orphaned |
| "Every TanStack Query hook has a `// TODO: Replace mock implementations`" | **Zero** such comments remain |
| "Export Without Dependencies … custom zero-dependency CSV, keeps the bundle small" | `exceljs` is a dependency and every export is XLSX |
| "Kiosk … PIN-protected **exit**" | Entry gate added too; walk-in registration added; grid/list toggle added |
| Phase 2 "Settings pages with permission gating / User management page" | Consolidated into one page; permission gating covers settings but **not** participant/sponsor/session writes |
| Phase 3 "Participant detail — **5 tabs** (Profile, Journey, Sacraments, Attendance, **Notes**)" | **4 tabs**; Notes was folded into Profile as a timestamped log |
| Phases 6 & 7 (PowerSync, Capacitor) marked PENDING | ✅ Accurate — not started |

### 9.3 `docs/SCREENS.md`

Substantially obsolete. Notable contradictions:

- Route table omits `/auth/callback`, `/settings/cohorts`, `/settings/kiosk`, and `/sponsors/$id`
  behaviour; lists `/settings/stages` and `/settings/users` as pages when both redirect.
- Dashboard described with "Stat cards" and a "Stage Pipeline" — the dashboard now leads with the
  **liturgical day and Easter Vigil countdown**; the stage pipeline moved to Reports/Settings.
- Sessions List "split into Upcoming and Past sections" — the default view is now a **liturgical
  month calendar**.
- Participant Detail "5 tabs" — there are 4, and Profile is fully editable inline, not read-only.
- Kiosk flow describes 5 screens — there are **8** (adds PIN entry, walk-in, walk-in success).
- Reports page described with a "cohort year filter dropdown" — filtering is implicit on the active
  cohort, with no dropdown.
- Sponsors List "Card grid with search" — now a full table/card toggle with filters and pagination.

**Recommendation: delete `docs/SCREENS.md`.** §4 of this document supersedes it.

### 9.4 `docs/SCHEMA.md`

| SCHEMA claim | Reality (`src/db/schema.ts`) |
|---|---|
| 9 tables | **10** — `cohorts` (`schema.ts:323-333`) is missing entirely |
| `profiles.role` = director / catechist / readonly | Four values incl. **coordinator** (`:48-51`) |
| `parishes` columns | Missing `kiosk_pin` and `kiosk_timeout_ms` (`:24-25`) |
| `stages` columns | Missing `track` (`:78`) — the whole dual-track feature |
| `participants.type` = catechumen / candidate | Three values incl. `confirmation_candidate` (`:147-149`) |
| `participants.status` | Missing `pending` (`:156`) — the walk-in state |
| `participants` columns | Missing `marriage_status`, `interview_completed`, `birth_certificate_provided`, `created_by` (`:164-177`) |
| `attendance.status` = present / absent / excused | Four values incl. `unmarked` (`:301`) |
| `attendance` "**Unique constraint:** (sessionId, participantId)" | ❌ **No such constraint exists** — directly relevant to roadmap item P0-5 |
| `sponsors` / `sessions` columns | Both missing `cohort_id`, `created_by`, `updated_at` |
| `sacraments_received` columns | Missing `proof_provided`, `created_by` |
| Default stages "Inquiry → … → Completed" | Correct for OCIA, but omits the four Confirmation-track stages |

### 9.5 `docs/TECH-DECISIONS.md`

| Claim | Reality |
|---|---|
| "Data Layer: **Mock-first**… will switch to Supabase when the database phase begins" | Already switched |
| "Auth: Mock Provider **→** Supabase Auth" | ✅ Still mock — accurate as written, but the arrow never happened |
| "CSV Export: **Zero-dependency** implementation… no papaparse/xlsx dependency" | `exceljs@4.4.0` is a direct dependency |
| "Windows build: `vinxi build` fails" | vinxi is gone; build is `vite build` |
| "Pre-existing lint warnings in… `settings/users.tsx`" | That file is now an 8-line redirect |
| "Kiosk: PIN exit with **4-digit** code, auto-reset timer (**5s**)" | PIN is 4–8 digits and parish-configurable; timeout is configurable 3–15s |
| Missing entirely | romcal liturgical calendar, the dual-track stage model, cohorts, CSV **import**, walk-in registration, TanStack Start server functions with the Supabase service-role key |

---

## Appendix A — Environment & Operations

**Required environment variables** (`.env.local`):

| Variable | Used by | Notes |
|---|---|---|
| `VITE_SUPABASE_URL` | `lib/supabase.ts:4`, `lib/supabase-admin.ts:5` | Client-exposed |
| `VITE_SUPABASE_ANON_KEY` | `lib/supabase.ts:5` | Client-exposed. **Currently grants full DB access — see §2.5** |
| `SUPABASE_SERVICE_ROLE_KEY` | `lib/supabase-admin.ts:6` | Server-only. Powers invite/update/remove team member |
| `DATABASE_URL` | `db/index.ts:5`, all seeders | Server-only, Drizzle migrations |
| `VITE_GOOGLE_PLACES_API_KEY` | `lib/google-places.ts:1` | Optional. Absence silently disables address autocomplete. Needs HTTP-referrer restrictions in Google Cloud |
| `SITE_URL` | `lib/server/invite-team-member.ts:24` | Invite redirect base; falls back to `http://localhost:3000` |

**Scripts** (`package.json:7-24`): `dev` · `build` · `preview` · `test` (no tests exist) ·
`format` / `lint` / `check` (Biome) · `db:generate` / `db:migrate` / `db:push` / `db:pull` /
`db:studio` (drizzle-kit) · `db:seed`.

**Not scripted — must be run manually with `tsx`:**
`src/db/setup-rls.ts`, `src/db/setup-functions.ts`, `src/db/seed-profiles.ts`,
`src/db/seed-data.ts`, `src/db/seed-requirements.ts`. See roadmap P1-7.

**Migrations:** 3 applied (`drizzle/meta/_journal.json`). `0002` added `sessions.cohort_id`,
`sponsors.cohort_id`, and `stages.track`.

**Conventions** (`biome.json`, and `/Users/newjackscity/Code/CLAUDE.md`): 4-space indent, no
semicolons, double quotes. Path aliases `@/*` and `#/*` both → `./src/*`.
`src/routeTree.gen.ts` is generated — never edit by hand.

**Date handling:** `src/lib/utils.ts:9-52` documents a strict date policy. Postgres `date` columns
come back as `"YYYY-MM-DD"` strings; always use `parseLocalDate()` / `toDateString()` /
`todayDateString()`, **never** `new Date(dateStr)` or `.toISOString().split("T")[0]`.
