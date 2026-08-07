# OCIA Domain — Operational Model

**Audience:** parish OCIA directors and coordinators (so you can recognize your job in the software), and engineers/AI agents (so you know what to build).

**Scope:** this document covers the **operational process** of running an OCIA program and how faithfully the code models it. The theological, liturgical, and canonical dimension is documented separately in [`CATHOLIC-CONTEXT.md`](./CATHOLIC-CONTEXT.md) — where a distinction matters canonically (e.g. *why* a catechumen and a candidate are different), that document is the authority. This one asks a narrower question: **can a director actually run their program with this?**

Throughout, sections are split into **How it works in a parish** and **What this app does**, so the gaps are obvious rather than buried.

> **A note on route files.** In this repo the `routes/*/index.tsx` files are 5-line stubs that render `null` (`src/routes/participants/index.tsx:1`, `src/routes/sessions/index.tsx:1`, `src/routes/sponsors/index.tsx:1`). The real list pages are the **parent layout routes**: `src/routes/participants.tsx`, `src/routes/sessions.tsx`, `src/routes/sponsors.tsx`, `src/routes/reports.tsx`. `src/routes/reports/index.tsx:1-80` is dead code — an 80-line placeholder with five buttons that have no `onClick` handler, and `src/routes/reports.tsx:40` renders no `<Outlet/>`, so it is unreachable. **Delete it** before it misleads anyone else.

---

## Table of Contents

1. [The OCIA program year, operationally](#1-the-ocia-program-year-operationally)
2. [The domain model in practitioner terms](#2-the-domain-model-in-practitioner-terms)
3. [Cohorts](#3-cohorts)
4. [Participant lifecycle](#4-participant-lifecycle)
5. [Requirements tracking](#5-requirements-tracking)
6. [Sessions & attendance, operationally](#6-sessions--attendance-operationally)
7. [Sponsors & godparents](#7-sponsors--godparents)
8. [Reporting a director actually needs](#8-reporting-a-director-actually-needs)
9. [Roster import/export](#9-roster-importexport)
10. [Multi-parish / configurability](#10-multi-parish--configurability)
11. [Operational gaps & recommendations](#11-operational-gaps--recommendations)

Appendices: [A — jobs a director does most](#appendix-a-the-jobs-a-director-does-most-and-how-well-the-app-does-them) · [B — verification notes](#appendix-b-verification-notes)

---

## 1. The OCIA program year, operationally

### How it works in a parish

An OCIA program runs on a **liturgical** calendar, not a school calendar, and the two only roughly agree. The fixed point is the **Easter Vigil** — a moveable feast that can fall anywhere from late March to late April. Everything else is scheduled backwards from it.

A typical year in a mid-size parish:

- **Late summer (Aug–Sep).** You start recruiting. Bulletin announcements, pulpit announcements, the parish website form, and — realistically — the phone. People trickle in. You do an intake conversation with each one: are you baptized? Do you have a certificate? Are you married, and if so, how? This conversation determines everything downstream, and half the time the answer to "are you baptized?" is "I think so, at my grandmother's church, in Ohio, maybe."
- **Fall (Sep–Nov). Inquiry / Precatechumenate.** Open-ended, no commitment, people come and go. The roster is genuinely unstable — someone attends three weeks and vanishes; someone's spouse joins in week six. You are not taking formal attendance so much as noticing who keeps showing up.
- **Advent-ish (Nov–Dec). Rite of Acceptance.** The unbaptized who are ready become **catechumens**; the baptized are formally **welcomed** as candidates. This is the first hard roster event of the year, and the first one you need a written list for.
- **Winter (Dec–Feb). Catechumenate.** Weekly sessions, real curriculum, real attendance. Sponsors are supposed to be attending with their people. This is when you chase paperwork: baptismal certificates from other parishes and other denominations (which arrive slowly, by mail, or never), marriage situations that need a convalidation or a declaration of nullity started **now** because the tribunal takes months.
- **Late winter (roughly Jan–Feb). Diocesan deadline.** The **Rite of Election** happens at the cathedral on the First Sunday of Lent. Your diocese wants a submission list — names, sponsor/godparent names, sometimes dates of birth and baptismal data — typically **two to four weeks beforehand**. This is the single hardest administrative deadline of the year, and it is where a director's spreadsheet lives or dies.
- **Lent (Feb–Apr). Purification & Enlightenment.** The elect go through three **scrutinies** on the 3rd, 4th, and 5th Sundays of Lent, plus the presentations of the Creed and the Lord's Prayer. Attendance expectations tighten. Godparents step forward if they are different people from the sponsors.
- **Easter Vigil (Mar–Apr). Sacraments of Initiation.** Baptism, Confirmation, Eucharist. You record these in the **parish sacramental registers** — a canonical, physical book — and send notification to the church of baptism for anyone who was already baptized.
- **Easter season (Apr–Jun). Mystagogy.** Through Pentecost. The newly initiated are **neophytes**. Attendance drops sharply and nobody is surprised. You are also, at this point, already thinking about next year's inquiry.
- **Summer.** Wrap up, write the year-end report for the pastor, archive the roster, and start over.

**Two things break this tidy picture every single year:**

1. **The mid-year joiner.** Someone walks in in February. They cannot be initiated at this year's Vigil. They need an individualized plan: keep coming, join next year's group at the Rite of Acceptance, and meanwhile do some catch-up. There is no clean way to represent "in this year's room but next year's cohort."
2. **The person who isn't ready.** Someone in the catechumenate is not going to be ready by Lent — marriage case unresolved, attendance too thin, or they simply aren't there yet. They **defer** to next year. Operationally this is not a withdrawal, it's a carry-over.

### What this app does

The app has **no concept of the program year as a timeline.** There is no season, no phase, no calendar of expected rites, no deadlines. What it has:

- A **liturgical day widget** on the dashboard (`src/routes/index.tsx:67`, `src/routes/index.tsx:313-370`) driven by `romcal` (`src/lib/liturgical.ts:1`), which shows today's season, rank, and a **countdown to the Easter Vigil** (`src/hooks/use-liturgical-day.ts:123-176`). It's informational only — nothing in the domain model reacts to it.
- A **liturgical overlay on the session calendar** (`src/components/sessions/session-calendar.tsx:36-44`), so when you schedule a session you can see what feast it lands on. Genuinely useful. Each cell draws a colour stripe for the day's liturgical colour and prints the feast name (`src/components/sessions/session-calendar-cell.tsx:62-88`), and there is one domain-aware flourish: **Holy Saturday and the Easter Vigil get a Church icon and an "OCIA Rites" badge** (`src/components/sessions/session-calendar-cell.tsx:36`, `:90-98`). That is the *only* place in the app where the liturgical calendar and the OCIA process touch each other.
- **Stages** (`src/lib/default-stages.ts:1-65`) that name the periods but carry no dates, no expected duration, and no ordering enforcement.

Everything else about the year — when Inquiry opens, when the diocesan list is due, when the scrutinies fall — lives in the director's head.

### Timeline: real program year vs. what the app supports

| Period | Typical months | What happens in a parish | What the app does | Gap |
|---|---|---|---|---|
| **Recruitment / intake** | Aug–Sep | Inquiries arrive by phone, web form, bulletin. Intake conversation per person. | Manual `Add Participant` form (`src/routes/participants/new.tsx:36`); bulk import from spreadsheet (`src/lib/csv-import.ts:155`); kiosk walk-in self-registration (`src/hooks/use-walk-in.ts:4`). | No public inquiry form, no intake questionnaire, no "how did you hear about us." Intake notes go in a freetext `notes` blob. |
| **Inquiry / Precatechumenate** | Sep–Nov | Open sessions, unstable roster, informal attendance. | `inquiry` stage, sort order 1 (`src/lib/default-stages.ts:2-8`). Sessions + attendance work normally. | No "informal / not-yet-enrolled" state distinct from `active`. Everyone counts against attendance stats from day one, which makes inquiry-period rates look terrible. |
| **Rite of Acceptance / Welcoming** | Nov–Dec | Formal ritual; catechumens enrolled by name in the *Book of the Elect* / catechumen register. | Recorded as a **stage transition** with an optional `riteName` picked from a hardcoded list (`src/routes/participants/$id.tsx:1160-1173`). Must be recorded **one participant at a time**. | No bulk/ceremony-level action ("these 9 people were accepted on Nov 24"). The participants list has **no row selection and no bulk actions at all** (`src/routes/participants.tsx` — no `rowSelection` state anywhere), so a rite with 15 people is 15 separate multi-step forms. No register/roster output for the rite. |
| **Catechumenate** | Dec–Feb | Weekly sessions, real attendance, paperwork chase, sponsor pairing. | `catechumenate` stage (`src/lib/default-stages.ts:9-15`). Sessions, attendance, sponsor assignment, three requirement toggles. | Paperwork chase is only three booleans (see §5). No due dates, no reminders, no document storage. |
| **Diocesan submission for Rite of Election** | ~Jan–Feb | Hard deadline. Names + sponsors/godparents + baptismal data go to the chancery. | **Nothing purpose-built.** Closest is the Readiness Checklist export (`src/lib/export.ts:306`) or the Participant Roster export (`src/lib/export.ts:79`), neither of which matches any diocesan form. | **This is the single largest gap in the product.** See §8 and §11. |
| **Rite of Election** | 1st Sunday of Lent | At the cathedral. Catechumens become **the elect**. | Another one-at-a-time stage transition, `riteName: "Rite of Election"` (`src/routes/participants/$id.tsx:1163`). | No cohort-level event. No "who was elected on which date" report. |
| **Purification & Enlightenment / scrutinies** | Lent | Three scrutinies + two presentations, on specific Sundays. | Single `purification` stage (`src/lib/default-stages.ts:16-22`). Scrutinies exist only as `riteName` strings on transitions (`src/routes/participants/$id.tsx:1166-1170`) — but you can only record **one transition per stage change**, so recording all three scrutinies means three transitions between the same two stages, which the UI actively blocks (see §4). | **Scrutinies are effectively untrackable.** They are per-participant liturgical events, not stage changes, and the model has no place for them. |
| **Easter Vigil / Initiation** | Mar–Apr | Baptism + Confirmation + Eucharist. Entered in the parish sacramental register. Notification sent to church of baptism. | `sacraments_received` rows, added manually per participant per sacrament (`src/routes/participants/$id.tsx:1577-1589`). Three sacraments = three separate forms for one person. | No bulk "initiate this group at this Vigil" action. No register-format output. No notification-letter generation. `status` is **not** auto-set to `completed`. |
| **Mystagogy** | Easter–Pentecost | Continued formation for neophytes; attendance falls off. | `mystagogy` stage (`src/lib/default-stages.ts:23-29`). | No **neophyte** concept — the term never appears in the codebase. Falling attendance during mystagogy drags the year's headline attendance rate down with no way to scope the metric to a period. |
| **Year-end / archive** | May–Aug | Report to pastor; archive roster; roll over to next year. | Create a new cohort in Settings (`src/routes/settings/index.tsx:554-563`), which **deactivates** the old one. | No year-end summary report. No carry-over of deferred participants. Deleting a cohort **deletes every participant in it** (`src/routes/settings/index.tsx:570-585`) — the only "archive" is leaving it inactive and invisible. |

**Bottom line on the year:** the app models the *nouns* of an OCIA program well and the *calendar* of one not at all.

---

## 2. The domain model in practitioner terms

### Concept ↔ code mapping

| What a director calls it | Code entity | Where | Notes for practitioners |
|---|---|---|---|
| **The parish** | `parishes` | `src/db/schema.ts:16-29` | The tenant boundary. Holds name, address, phone, and — oddly — the kiosk PIN and kiosk timeout. Everything else hangs off `parish_id`. |
| **Staff & catechists** | `profiles` | `src/db/schema.ts:44-57` | Four roles: `director`, `coordinator`, `catechist`, `readonly` (`src/lib/types.ts:80-85`). Permissions in `src/lib/auth.tsx:63-87`. Director and coordinator are currently **identical** in permissions. |
| **This year's class / group** | `cohorts` | `src/db/schema.ts:323-333` | Just a name + an `is_active` flag. See §3 — this is the weakest part of the model. |
| **Inquirer / catechumen / candidate** | `participants` | `src/db/schema.ts:136-184` | One row per person. `type` distinguishes `catechumen` (unbaptized), `candidate` (baptized non-Catholic), `confirmation_candidate` (baptized Catholic) — `src/lib/types.ts:95-102`. |
| **Where they are in the process** | `stages` + `participants.current_stage_id` | `src/db/schema.ts:72-85`, `src/db/schema.ts:150-152` | Parish-customizable, ordered by `sort_order`, split into two **tracks**: `ocia` and `confirmation` (`src/db/schema.ts:78`). |
| **"He was accepted at the Rite in November"** | `stage_transitions` | `src/db/schema.ts:346-364` | The audit trail: from-stage, to-stage, date, optional `rite_name`, who recorded it, notes. This is your journey history. |
| **Sponsor** | `sponsors` | `src/db/schema.ts:99-118` | Name, contact, `is_parish_member` boolean, notes. That is the entire model. See §7. |
| **Godparent** | *— does not exist —* | — | The word appears nowhere in the codebase. See §7. |
| **Weekly session / class** | `sessions` | `src/db/schema.ts:252-269` | Date, topic, catechist, cohort, notes. No time, no location, no duration, no type. |
| **The attendance sheet** | `attendance` | `src/db/schema.ts:293-306` | One row per participant per session. Status is `present` / `absent` / `excused` / `unmarked`. |
| **"Do we have his baptismal certificate?"** | `participants.birth_certificate_provided`, `participants.interview_completed`, `sacraments_received.proof_provided` | `src/db/schema.ts:173-176`, `src/db/schema.ts:227` | Three booleans, total. See §5. |
| **Marriage situation** | `participants.marriage_status` | `src/db/schema.ts:164-172` | Seven values incl. `convalidation_needed` and `annulled` (`src/lib/types.ts:113-121`). A single enum — no case notes, no tribunal tracking, no dates. |
| **"He was baptized Lutheran in 1994"** | `sacraments_received` | `src/db/schema.ts:215-232` | Type, date, location, minister, `proof_provided`, notes. Used both for **prior** sacraments (candidate's baptism elsewhere) and for **sacraments conferred here** (Easter Vigil). The model does not distinguish the two — see §11. |
| **The sacramental register** | *— does not exist —* | — | `sacraments_received` is a formation-tracking table, not a canonical register. No register book/page/entry number, no notification-sent flag. |

### Entity relationships

```mermaid
erDiagram
    PARISHES ||--o{ PROFILES : "staff"
    PARISHES ||--o{ COHORTS : "program years"
    PARISHES ||--o{ STAGES : "customizable pipeline"
    PARISHES ||--o{ PARTICIPANTS : ""
    PARISHES ||--o{ SPONSORS : ""
    PARISHES ||--o{ SESSIONS : ""

    COHORTS ||--o{ SESSIONS : "cohort_id (FK)"
    COHORTS ||--o{ SPONSORS : "cohort_id (FK)"
    COHORTS |o..o{ PARTICIPANTS : "cohort_year (STRING match, NOT a FK)"

    STAGES ||--o{ PARTICIPANTS : "current_stage_id"
    SPONSORS ||--o{ PARTICIPANTS : "sponsor_id (one sponsor, many participants)"

    PARTICIPANTS ||--o{ STAGE_TRANSITIONS : "journey history"
    PARTICIPANTS ||--o{ ATTENDANCE : ""
    PARTICIPANTS ||--o{ SACRAMENTS_RECEIVED : ""

    SESSIONS ||--o{ ATTENDANCE : ""
    PROFILES ||--o{ SESSIONS : "catechist_id"
    PROFILES ||--o{ STAGE_TRANSITIONS : "recorded_by"
```

**The dotted line matters.** `sessions.cohort_id` and `sponsors.cohort_id` are proper UUID foreign keys (`src/db/schema.ts:260`, `src/db/schema.ts:109`). But `participants.cohort_year` is a **plain text column** (`src/db/schema.ts:158`) that is matched against `cohorts.name` by string comparison everywhere it's used (`src/hooks/use-participants.ts:22`, `src/routes/reports.tsx:69`, `src/routes/settings/index.tsx:545`). Two different linking mechanisms for the same concept. Rename a cohort and every participant in it silently detaches.

---

## 3. Cohorts

### How it works in a parish

A cohort is **this year's group** — "the 2025–2026 class." Directors think in cohorts constantly: *"how many do we have this year?"*, *"how does this compare to last year?"*, *"she was in the 2023 group."*

Four things happen to cohorts in reality:

1. **Mid-year joiners.** Someone starts in February. They're in the room with this year's group but they'll be initiated with next year's.
2. **Deferrals.** Someone isn't ready. They roll to next year's cohort — same person, same record, new group.
3. **Concurrent cohorts.** Larger and bilingual parishes run **two or more groups at once** — an English group Wednesday nights and a Spanish group Sunday afternoons, or an adult group and a teen-confirmation group. Different sessions, different catechists, one director.
4. **Archives.** Past years stay queryable forever. "Did we initiate a Robert Chen? Around 2019?" is a real question a parish office gets, because sacramental records are permanent.

### What this app does

A cohort is a name and an on/off switch:

```ts
export const cohorts = pgTable("cohorts", {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    isActive: boolean("is_active").notNull().default(true),
    parishId: uuid("parish_id").notNull().references(() => parishes.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
})
```
— `src/db/schema.ts:323-333`

No dates. No start/end. No language. No description. No archived flag distinct from inactive.

**Exactly one cohort can be active at a time**, enforced in two places:

- `useCreateCohort` deactivates every other active cohort for the parish before inserting (`src/hooks/use-cohorts.ts:37-45`).
- `useActivateCohort` deactivates all, then activates one (`src/hooks/use-cohorts.ts:64-87`).

And almost the entire app reads only the active cohort:

- Dashboard: `cohorts?.find((c) => c.isActive)` (`src/routes/index.tsx:69`), then filters participants by name string (`src/routes/index.tsx:139-140`).
- Reports: same pattern (`src/routes/reports.tsx:54`, `src/routes/reports.tsx:66-69`).
- New participant: `cohortYear` is stamped from the active cohort's **name** at creation (`src/routes/participants/new.tsx:42-43`, `src/routes/participants/new.tsx:82`).
- New sponsor: `cohortId` from the active cohort (`src/routes/sponsors/new.tsx:40`).
- New session: `cohortId` from the active cohort (`src/components/sessions/create-session-form.tsx:35`).
- CSV import: every imported row gets `cohortYear: activeCohortName` (`src/lib/csv-import.ts:289`).

The UI for managing cohorts is a section on the Settings page (`src/routes/settings/index.tsx:229-240`, component at `src/routes/settings/index.tsx:517-800`). `src/routes/settings/cohorts.tsx:1-8` is a redirect stub to `/settings`. It offers: add (with a suggested `YYYY-YYYY` name based on a July rollover, `src/routes/settings/index.tsx:547-552`), set-active, and delete.

### Does the model handle the real cases?

| Real case | Supported? | What actually happens |
|---|---|---|
| **Someone joins mid-year** | **Partial** | They get the active cohort automatically. Fine if they belong to it. There is no way to say "in the room now, but graduating next year." |
| **Someone defers to next year's cohort** | **No** | `cohortYear` is writable in the mutation layer (`src/hooks/use-participants.ts:197-198`) but **no UI exposes it.** The participant detail page's "OCIA Details" edit panel offers status, type, denomination, marriage status, and sponsor — not cohort (`src/routes/participants/$id.tsx:434-443`). A director's only options are to mark them `inactive` and lose them, or edit the database directly. |
| **Two cohorts at once (English + Spanish)** | **No** | The single-active-cohort invariant makes this structurally impossible. You can *create* both rows, but activating one deactivates the other, and dashboard/reports/creation flows all key off "the active one." Sessions and sponsors would land in the wrong cohort. |
| **Archiving past years** | **Barely** | Inactive cohorts appear as a one-line entry with a participant count (`src/routes/settings/index.tsx:631-675`). To *look at* a past year you must **activate it**, which deactivates the current year — so you cannot answer a historical question without disrupting the live program. And **deleting a cohort deletes every participant in it, plus their attendance, transitions, and sacrament records** (`src/routes/settings/index.tsx:570-585` calling `useDeleteParticipant`, `src/hooks/use-participants.ts:243-270`). The confirmation dialog says so plainly (`src/routes/settings/index.tsx:751-762`) — but for sacramental data this is the wrong default. |

### The cohort filter is invisible, and that will confuse directors

On the participants list (`src/routes/participants.tsx`), the active cohort is injected once on mount as a **hidden column filter** on `cohortYear` (`:132-142`), with the column itself hidden (`:394`). It is deliberately excluded from the removable filter pills (`:229`) and from the "Clear all filters" action (`:188-191`).

So a director looking at a list of 18 people, having cleared every visible filter, is still seeing a filtered view — with no indication of what is being hidden or how to see it. The full participant set **is** in the browser (`useParticipants()` is called with no argument at `:93`); only the display is restricted. The practical effect: *"I know Robert was in this program, why can't I find him?"* — because he was in last year's cohort and there is no way to say so from the UI.

**Recommendation (see §11):** make `cohort_id` a real FK on `participants`, drop the single-active invariant in favour of an explicit, **visible** cohort selector in the app header, give cohorts `start_date` / `end_date` / `language` / `archived_at`, add a "Move to cohort" action on participant detail, and soft-delete rather than cascade.

---

## 4. Participant lifecycle

### How it works in a parish

Someone inquires → they keep coming → they're accepted at a rite → they're formed through the winter → they're elected → they're purified through Lent → they're initiated at the Vigil → they're a neophyte through Pentecost → they're a parishioner. Alongside that main line, people go quiet, come back, defer, withdraw, or move away.

### What this app does

Two things are tracked independently and it is important not to confuse them:

- **`status`** — the administrative state of the *record*: `active` / `inactive` / `withdrawn` / `completed` / `pending` (`src/db/schema.ts:153-156`, `src/lib/types.ts:66-72`).
- **`current_stage_id`** — where they are in the formation *pipeline* (`src/db/schema.ts:150-152`).

Changing stage does **not** change status, and vice versa. Reaching the `completed` stage does not set `status = 'completed'`. Both are manual.

There are also **two parallel stage tracks** (`src/db/schema.ts:78`), selected by participant `type`:

```ts
export function getTrackForType(type: Participant["type"]): StageTrack {
    return type === "confirmation_candidate" ? "confirmation" : "ocia"
}
```
— `src/lib/types.ts:91-93`

| Track | Stages (`src/lib/default-stages.ts`) |
|---|---|
| `ocia` | 1. Inquiry Period → 2. Catechumenate → 3. Purification & Enlightenment → 4. Mystagogy → 5. Completed (`:1-36`) |
| `confirmation` | 1. Registration → 2. Preparation → 3. Ready for Confirmation → 4. Confirmed (`:37-64`) |

### The state machine as the code implements it

Because `status` and `current_stage_id` move independently, they are two separate machines. Both are shown.

**(a) Record status** — the administrative axis:

```mermaid
stateDiagram-v2
    direction LR

    [*] --> pending : kiosk walk-in (use-walk-in.ts:23)
    [*] --> active : Add Participant form (participants/new.tsx:85)
    [*] --> active : CSV import (csv-import.ts:240)

    pending --> active : Approve and Activate (participants/$id.tsx:182-186)
    pending --> withdrawn : Decline (participants/$id.tsx:168-172)

    active --> inactive : manual edit (participants/$id.tsx:434-443)
    active --> withdrawn : manual edit
    active --> completed : manual edit
    inactive --> active : manual edit
    withdrawn --> active : manual edit
    completed --> active : manual edit

    completed --> [*]

    note right of active
        No audit trail on any status change.
        No permission check on the buttons.
        Reaching the final STAGE does not set
        status = completed. It is always manual.
    end note
```

**(b) Formation stage** — the pipeline axis. Solid arrows are the intended path; dashed arrows are transitions the code **also permits**:

```mermaid
stateDiagram-v2
    direction LR

    state "OCIA track: type = catechumen or candidate" as ocia {
        direction LR
        inquiry : 1 Inquiry Period
        catechumenate : 2 Catechumenate
        purification : 3 Purification and Enlightenment
        mystagogy : 4 Mystagogy
        completedStage : 5 Completed

        inquiry --> catechumenate : Rite of Acceptance or Welcoming
        catechumenate --> purification : Rite of Election
        purification --> mystagogy : Easter Vigil
        mystagogy --> completedStage

        inquiry --> mystagogy : UNSAFE, skip allowed
        catechumenate --> completedStage : UNSAFE, skip allowed
        catechumenate --> inquiry : UNSAFE, backward allowed
    }

    state "Confirmation track: type = confirmation_candidate" as conf {
        direction LR
        registration : 1 Registration
        preparation : 2 Preparation
        ready : 3 Ready for Confirmation
        confirmed : 4 Confirmed

        registration --> preparation : Enrollment for Confirmation
        preparation --> ready
        ready --> confirmed : Rite of Confirmation
    }

    note right of ocia
        Every stage change writes a stage_transitions row
        via useRecordTransition (use-participants.ts:310).
        The ONLY gating is a UI filter that hides stages
        already used as a from-stage (participants/$id.tsx:1239-1241).
        Nothing is enforced in the database.
    end note

    note right of conf
        Track is derived from type by a hardcoded ternary
        (types.ts:91-93). Changing type does NOT move the
        participant to the new track's stage.
    end note
```

### What triggers each transition, and who can

| Transition | Trigger | Who can do it | What is recorded |
|---|---|---|---|
| **Create → `pending`** | Kiosk walk-in registration | **Anyone with the kiosk PIN** — `/kiosk` is a public route (`src/routes/__root.tsx:107`) | `participants` row: name, optional email, `type`, `status: "pending"`, first stage, cohort name (`src/hooks/use-walk-in.ts:16-31`). Plus an immediate `present` attendance row (`src/routes/kiosk/$sessionId.tsx:271-275`). |
| **Create → `active`** | Add Participant form / CSV import | `participants:write` — director, coordinator, catechist (`src/lib/auth.tsx:63-87`) | Full participant row. `created_by` stamped (`src/routes/participants/new.tsx:93`). |
| **`pending` → `active`** | "Approve & Activate" button on the pending banner | Any logged-in user viewing the page — **no permission check on the button** (`src/routes/participants/$id.tsx:179-192`) | Only `status`. **No `stage_transitions` row, no timestamp of who approved.** |
| **`pending` → `withdrawn`** | "Decline" button | Same — no permission check (`src/routes/participants/$id.tsx:165-178`) | Only `status`. |
| **Stage change** | Journey tab → "Record Transition" | Any logged-in user; the form is not permission-gated (`src/routes/participants/$id.tsx:1214-1228`) | `stage_transitions` row: `participant_id`, `from_stage_id` (always the *current* stage), `to_stage_id`, `date`, optional `rite_name`, `recorded_by`, `notes`. Then `participants.current_stage_id` is updated (`src/hooks/use-participants.ts:322-341`). |
| **Status change** | Profile tab → OCIA Details → Edit → Status | Not permission-gated (`src/routes/participants/$id.tsx:434-443`) | Only `status`, plus `updated_at`. **No audit trail** — you cannot answer "when did she withdraw, and who marked it?" |
| **Sacrament recorded** | Sacraments tab → Add Sacrament | Not permission-gated (`src/routes/participants/$id.tsx:1577-1589`) | `sacraments_received` row with `created_by`. |
| **Delete** | Trash icon on participant detail | Not permission-gated (`src/routes/participants/$id.tsx:228-234`) | **Hard delete**, cascading manually through attendance, transitions, and sacraments (`src/hooks/use-participants.ts:246-262`). Irreversible. |

### Does the app permit invalid transitions? — tested honestly

**Yes, several kinds. Here is the actual gating logic, which lives entirely in the UI:**

```ts
// src/routes/participants/$id.tsx:1233-1241
const sortedStages = (stages ?? [])
    .filter((s) => s.track === track)
    .sort((a, b) => a.sortOrder - b.sortOrder)

const completedIds = new Set(transitions.map((t) => t.fromStageId))
completedIds.add(currentStage.id)
const availableStages = sortedStages.filter((s) => !completedIds.has(s.id))
```

That is the **entire** validation. It is a "never revisit a stage you've already left" rule, not an ordering rule. Concretely:

| Scenario | Permitted? | Why |
|---|---|---|
| **Skipping stages** (Inquiry → Mystagogy, never touching Catechumenate) | **Yes, freely** | `availableStages` contains every stage in the track that isn't the current one and hasn't been a `from_stage`. Sort order is displayed (`src/routes/participants/$id.tsx:1305`) but never compared. Real cost: a director who mis-taps can put someone in Mystagogy in October with no warning. |
| **Moving backward** | **Yes, sometimes** | A participant created directly at Catechumenate has no transitions, so `completedIds = {catechumenate}` and **Inquiry is offered as a valid target.** Once they've actually transitioned *out of* Inquiry, it disappears. So backward moves are blocked only for stages you've genuinely passed through. Correcting a data-entry error by moving someone back is therefore impossible through the UI. |
| **Recording the same transition twice** (e.g. all three scrutinies) | **Blocked** | After Catechumenate → Purification, Purification is the current stage and Catechumenate is a `from_stage`; neither is selectable. There is no way to log a second dated event within a stage. **This is why scrutinies, presentations, and the Rite of Sending are untrackable.** |
| **Cross-track transitions** | **Blocked in the UI, but the data can go bad** | `sortedStages` filters to the participant's own track. But `type` is freely editable (`src/routes/participants/$id.tsx:434-443`) and changing it **does not reassign `current_stage_id`**. Flip a catechumen to `confirmation_candidate` and their current stage now belongs to the other track: `currentIdx` becomes `-1` (`src/routes/participants/$id.tsx:1236`) and the Stage Progress indicator silently renders every step as incomplete. |
| **Back-dated / out-of-order transition dates** | **Yes, unvalidated** | `date` is a free `DatePicker` (`src/routes/participants/$id.tsx:1316-1319`). Nothing compares it to the previous transition's date or to today. You can record a Rite of Election dated before the Rite of Acceptance. History is ordered by `date DESC` (`src/hooks/use-participants.ts:58`), so it will simply display in the wrong order. |
| **Anything at all, via the API** | **Yes** | `useRecordTransition` (`src/hooks/use-participants.ts:310-359`) performs **zero validation**. There are no DB constraints, no triggers, and RLS is a wide-open dev policy: `CREATE POLICY "Allow all for dev" ON <table> FOR ALL USING (true) WITH CHECK (true)` (`src/db/setup-rls.ts:30-35`). The client is the only gatekeeper. |

**One more integrity gap:** `stage_transitions` writes the transition row and then updates the participant in two separate un-transacted calls (`src/hooks/use-participants.ts:322-341`). If the second fails, history and current stage disagree.

---

## 5. Requirements tracking

### How it works in a parish

Every director keeps a checklist — usually a spreadsheet, sometimes a manila folder per person. A realistic version:

| Item | Applies to | Why it matters | Typical friction |
|---|---|---|---|
| **Baptismal certificate** (recently issued) | Candidates, confirmation candidates | Proves the baptism, and the receiving parish annotates the original register | Arrives by mail from another parish/state/country. Takes weeks. Non-Catholic churches may not keep registers at all. |
| **Birth certificate** | Sometimes all, varies by diocese | Identity, DOB for records | Easy but people forget. |
| **Sponsor confirmed** | All | Required for the rites | Sponsors flake. Reassignment is common. |
| **Sponsor eligibility verified** | All | Sponsor must be a confirmed, practicing Catholic in good standing; many parishes require a **letter of eligibility** from the sponsor's own parish if they're not a member here | The most-skipped step, and the one that causes problems at the Vigil. |
| **Marriage situation reviewed** | All adults | Irregular marriages must be resolved before initiation; tribunal cases take months | Discovered late, resolved slowly. The #1 reason someone defers a year. |
| **Godparent named** | Catechumens (for baptism) | Canonically required; may differ from sponsor | Often only settled during Lent. |
| **Saint / baptismal name chosen** | Catechumens & confirmandi | Used at the rite and in the register | Needed by ~Lent. |
| **Diocesan Rite of Election paperwork** | Catechumens | Hard external deadline | Format is diocese-specific; usually a form or spreadsheet. |
| **Attendance minimum** | All | Many programs require ~75–80% | Needs a per-participant percentage, not a program average. |
| **Interview / discernment conversation** | All | Readiness judgement | Notes matter more than the checkbox. |
| **Fees / registration form** | Varies | | |

### What this app does

`src/db/seed-requirements.ts` is **not** a requirements-definition file. Despite the name, it is a **demo-data backfill script** (`src/db/seed-requirements.ts:20-85`) that loops over existing participants and assigns pseudo-random values:

```ts
const marriageStatus = marriageWeights[i % marriageWeights.length]   // :41
const interviewCompleted = i % 5 !== 0                                // :45  (~80% true)
const birthCertificateProvided = i % 2 === 0                          // :48  (50%)
// …and for sacrament records:
const proofProvided = i % 3 !== 0                                     // :72  (~67%)
```

**There is no requirements table, no requirement definitions, and no per-parish configurability.** The entire checklist is **three hardcoded boolean columns plus one enum**, rendered as three toggle switches on the participant Profile tab (`src/routes/participants/$id.tsx:920-1006`):

| UI label | Backing column | Where |
|---|---|---|
| Initial Interview | `participants.interview_completed` | `src/db/schema.ts:173`; toggle at `src/routes/participants/$id.tsx:938-946` |
| Birth Certificate | `participants.birth_certificate_provided` | `src/db/schema.ts:174-176`; toggle at `src/routes/participants/$id.tsx:957-965` |
| Proof of Baptism | `sacraments_received.proof_provided` on the participant's `baptism` row | `src/db/schema.ts:227`; toggle at `src/routes/participants/$id.tsx:980-1003` — **disabled unless a baptism record already exists** (`:986-990`) |
| Marriage Status | `participants.marriage_status` | `src/db/schema.ts:164-172`; dropdown at `src/routes/participants/$id.tsx:781-800` |

The only place these are aggregated is the **Readiness Checklist** export, which hardcodes a five-item scoring rule:

```ts
const checks = [
    !!p.sponsor,
    p.interviewCompleted,
    p.birthCertificateProvided,
    !!p.marriageStatus,
    rate >= 75,
]
const passed = checks.filter(Boolean).length
const readiness = passed === 5 ? "Ready" : passed >= 3 ? "Partial" : "Needs Attention"
```
— `src/lib/export.ts:338-347`

Note that `!!p.marriageStatus` passes if *any* value is set — including `convalidation_needed`, which is precisely the case that should **block** readiness. A participant with an unresolved marriage and 100% attendance scores "Ready."

### Assessment against the real checklist

| Director's checklist item | Modeled? | Detail |
|---|---|---|
| Baptismal certificate | **Partial** | `sacraments_received.proof_provided` boolean, and only if someone first creates a baptism record by hand. No issue date, no "requested on," no file attachment. |
| Birth certificate | **Boolean** | `participants.birth_certificate_provided`. No date, no document. |
| Sponsor confirmed | **Derived** | `!!p.sponsor` from the `sponsor_id` FK. |
| **Sponsor eligibility** | **No** | Nothing. See §7. |
| Marriage situation reviewed | **Partial** | Enum only. No case notes, no tribunal reference, no dates, no resolution flag. `convalidation_needed` does not gate anything. |
| **Godparent named** | **No** | The concept does not exist. |
| **Saint / baptismal name** | **No** | No column anywhere. |
| **Diocesan Rite of Election paperwork** | **No** | No field, no report, no deadline. |
| Attendance minimum | **Partial** | Computed on the fly at a **hardcoded 75%** in `exportReadinessReport` (`src/lib/export.ts:343`) and a **hardcoded 60%** for the at-risk list (`src/routes/reports.tsx:205`). Not configurable, not stored, not visible on the participant page. |
| Interview | **Boolean** | No date, no interviewer, no notes field of its own — notes go into the shared `notes` blob. |
| **Document storage** | **No** | No file upload anywhere in the app. Directors will still keep the manila folder. |
| **Per-parish custom requirements** | **No** | Adding a requirement means a schema migration and a code change. |

**The honest summary:** requirements tracking is a demo, not a feature. Three booleans cannot replace a director's spreadsheet, which is the thing the product must beat to be adopted.

---

## 6. Sessions & attendance, operationally

### How it works in a parish

Sessions are usually **weekly**, same night, same room, September through Pentecost, with a published schedule handed out in the fall. Around that regular rhythm sit: **retreat days** (a whole Saturday, worth several sessions), **multi-part evenings** (dinner, then teaching, then small groups), **rites at Sunday Mass** (which count for attendance but aren't classes), **cancellations** (snow, the parish festival, Holy Week), and **makeup sessions** for people who missed something important.

Attendance is taken in one of a few ways: a catechist walking the room with a clipboard or tablet, a sign-in sheet by the door, or a check-in tablet in the lobby. In practice **people arrive late** — attendance gets taken at 7:05 and three people walk in at 7:20. **Excused** is a real category: "she told me her mother's in the hospital." And attendance data is **corrected afterwards** more often than anyone would like.

### What this app does

#### Scheduling

Sessions are created one at a time, from a form with **three fields**:

```ts
// src/components/sessions/create-session-form.tsx:23-40
const form = useForm({
    defaultValues: {
        date: defaultDate ?? todayDateString(),
        topic: "",
        notes: "",
    },
    onSubmit: async ({ value }) => {
        await createSession.mutateAsync({
            date: value.date,
            topic: value.topic,
            catechistId: null,          // ← never set from the UI
            parishId: user!.parishId,
            cohortId: activeCohort?.id ?? null,
            notes: value.notes || null,
            createdBy: user?.id ?? null,
        })
    },
})
```

Notable:
- **`catechistId` is hardcoded to `null`** (`src/components/sessions/create-session-form.tsx:33`) even though the column exists (`src/db/schema.ts:256`), the query joins it (`src/hooks/use-sessions.ts:12-13`), and the session report prints it (`src/lib/export.ts:516`). The field is simply never populated. The seed script sets it (`src/db/seed-data.ts:193`), which is why demo data looks complete and real data won't be.
- **No time of day, no duration, no location, no session type.** `sessions.date` is a `date`, not a timestamp (`src/db/schema.ts:253`).
- **No recurrence.** A 30-week year is 30 manual entries. (Confirmed by absence: no recurrence/repeat/bulk scheduling code exists anywhere in `src/`.)
- `cohortId` comes from the active cohort — so a session cannot be scheduled for a non-active cohort. If **no** cohort is active it is created with `cohort_id = null`, after which it is invisible in the cohort-filtered list (`src/routes/sessions.tsx:66`) and causes the kiosk roster to fall back to every participant in the database (see below).
- `src/routes/sessions/new.tsx:1-5` is a stub; `/sessions/new` is detected by the layout route and turned into a modal flag (`src/routes/sessions.tsx:39`, `:143`), rendering `src/components/sessions/create-session-modal.tsx`. Clicking an empty calendar day pre-fills the date (`src/components/sessions/session-calendar-cell.tsx:38-46` → `src/routes/sessions.tsx:102-105`).
- There **is** a nice month-grid calendar with liturgical-day colouring (`src/components/sessions/session-calendar.tsx:36-44`), which makes scheduling around feasts genuinely pleasant.

**Editing and deleting:**

- Editable inline on the session detail Details tab: **topic, date, notes** only (`src/components/sessions/session-detail-content.tsx:376-388`). `useUpdateSession` also supports `catechistId` (`src/hooks/use-sessions.ts:136-137`) but nothing in the UI sets it, and it **omits `cohortId` entirely** (`src/hooks/use-sessions.ts:133-139`) — a session can never be moved between cohorts.
- **A session cannot be deleted.** There is no `useDeleteSession` and no delete control on any session screen. The only code that removes session rows is the wholesale "reset all data" routine in Settings (`src/routes/settings/index.tsx:1966`). So a cancelled or mistakenly-created session is permanent, and it drags the attendance rate down forever.

#### Attendance records: when do they exist?

Attendance rows are **not** pre-created when a session is created. They spring into existence the first time someone saves attendance. Two independent implementations exist:

**(a) The session detail Attendance tab** — `src/components/sessions/session-detail-content.tsx:407-520`. Correct implementation: waits for the query, seeds local state from existing records via `useEffect`, tracks a dirty flag against `originalRecords` (`:441-473`).

**(b) The standalone `/sessions/$id/attendance` route** — `src/routes/sessions/$id.attendance.tsx:52-109`. **Buggy**: local state is seeded in a `useState` *initializer* (`:71-82`) which runs on first render, before the `useSessionAttendance` query has resolved. There is no `useEffect` to re-sync. Opening this page on a session that already has marks shows everyone at the default, and saving **overwrites the real data**.

The common logic in both:

```ts
const isPast = session.date < todayDateString()
const cycle = isPast ? pastCycle : currentCycle       // ["present","absent","excused"] vs ["unmarked","present","absent","excused"]
const defaultStatus = isPast ? "present" : "unmarked"
```
— `src/routes/sessions/$id.attendance.tsx:67-69`, `src/components/sessions/session-detail-content.tsx:427-429`

Tapping a participant **cycles** through the statuses (`src/routes/sessions/$id.attendance.tsx:84-91`). On save, any remaining `unmarked` on a **past** session is coerced to `absent` (`:93-100`).

#### The save path is destructive — and this matters

```ts
// src/hooks/use-sessions.ts:172-191
// Upsert attendance records — delete existing for session then insert
const { error: deleteError } = await supabase
    .from("attendance").delete().eq("session_id", sessionId)
if (deleteError) throw deleteError

if (records.length > 0) {
    const { error: insertError } = await supabase.from("attendance").insert(
        records.map((r) => ({
            session_id: sessionId,
            participant_id: r.participantId,
            status: r.status,
        })),
    )
}
```

Every save **deletes every attendance row for the session and re-inserts from client state**. Consequences:

- `attendance.notes` (`src/db/schema.ts:302`) is never written and is **destroyed** on every save — so "excused, mother in hospital" cannot survive.
- `attendance.created_at` is reset each save, so it is not a check-in time.
- Two people taking attendance simultaneously — a catechist on a tablet and a kiosk in the lobby — **overwrite each other completely.** Last write wins, whole-session.
- There is **no unique constraint** on `(session_id, participant_id)`. `docs/SCHEMA.md` claims one exists; the Drizzle schema (`src/db/schema.ts:293-306`) and all three migrations in `drizzle/` have none. Duplicate rows are possible.

#### The kiosk

`/kiosk/$sessionId` is a **public route** (`src/routes/__root.tsx:107`) — no login required, PIN-gated instead. The flow (`src/routes/kiosk/$sessionId.tsx:29-37`):

`pin-enter` → `list` → `confirm` → (optional `update-info`) → `success` → auto-reset back to `list`. Plus a `walk-in` branch and a `pin-exit` overlay.

- PIN comes from `parishes.kiosk_pin`, defaulting to `"1234"` (`src/db/schema.ts:24`, `src/routes/kiosk/$sessionId.tsx:58`). Configurable in Settings, 4–8 digits (`src/routes/settings/index.tsx:1485-1498`).
- Auto-reset delay from `parishes.kiosk_timeout_ms`, default 5000ms (`src/db/schema.ts:25`, `src/routes/kiosk/$sessionId.tsx:59`).
- The roster is scoped to the **session's** cohort (`src/routes/kiosk/$sessionId.tsx:46-49`).
- Nice touches: alphabet scrubber with pointer-drag scrubbing, fuzzy search, first/last-name sort toggle, grid/list view, virtual-keyboard handling (`src/routes/kiosk/$sessionId.tsx:91-130`, `:694-754`). The tablet experience is the most polished thing in the app.
- Kiosk entry points are on the **sessions list**, not the session detail page: the upcoming-session banner's "Start Check-In / Open Kiosk" button (`src/components/sessions/upcoming-session-banner.tsx:156-178`) and `TodayCard`'s "Start Kiosk" (`src/components/sessions/session-card.tsx:99-106`) — though `TodayCard` is exported and **never rendered** by `src/routes/sessions.tsx`. The session detail modal has no kiosk link at all (`src/components/sessions/session-detail-content.tsx:144-167`).

**Security and privacy problems on a route that is public by design:**

| Issue | Where | Consequence |
|---|---|---|
| PIN is compared **client-side** | `src/routes/kiosk/$sessionId.tsx:1160` | The correct PIN is fetched to the browser and checked in JS. |
| **No attempt limit, lockout, or delay** | `src/routes/kiosk/$sessionId.tsx:1156-1169` | Auto-submits on the last digit; a 4-digit PIN is ~4 taps per guess, unlimited. |
| PIN **length is leaked** | `src/routes/kiosk/$sessionId.tsx:1154`, `:1194-1205` | The dot count tells you how many digits to guess. |
| PIN shown **in plaintext** for any cohort named "demo" | `src/routes/kiosk/$sessionId.tsx:199`, `:1252-1258` | Fine for a demo; a footgun if a parish names a cohort "Demo". |
| **No idle timeout** outside the two success screens | `src/routes/kiosk/$sessionId.tsx:155-162` | A half-completed walk-in form containing a stranger's name and email sits on an unattended lobby tablet until a human clears it. |
| Roster falls back to **all participants** if the session has no cohort | `src/routes/kiosk/$sessionId.tsx:46-49`; loading gate at `:188` doesn't cover it | Sessions created while no cohort was active have `cohort_id = null`, and the kiosk then renders **every participant in the database** on a public screen. |
| No check that the session is today | URL is the only input | Any past or future session id accepts check-ins. |
| Write failures are swallowed | `src/routes/kiosk/$sessionId.tsx:149` (fire-and-forget `.mutate`, no `onError`) | The green success screen shows even when the save failed. |

**And one plainly broken screen:** the "Update Info" flow (`src/routes/kiosk/$sessionId.tsx:316-340`) presents an editable form with the button label **"Save & Check In"** (`:321`), but its handler ignores all four arguments and persists nothing:

```ts
onRegister={async () => {
    handleCheckIn(screen.participant)
}}
```
— `src/routes/kiosk/$sessionId.tsx:328-330`

A participant who corrects their email at the kiosk is told it was saved. It was not.

**No undo:** once checked in, a card is `disabled` (`src/routes/kiosk/$sessionId.tsx:538`, `:619`) and the seeding effect only ever *adds* to `checkedIn` (`:72-81`). A mis-tap on the wrong name cannot be corrected at the kiosk.

**But the kiosk check-in uses the same destructive save:**

```ts
// src/routes/kiosk/$sessionId.tsx:133-151
const handleCheckIn = useCallback((participant: Participant) => {
    const newCheckedIn = new Set(checkedIn).add(participant.id)
    setCheckedIn(newCheckedIn)
    setScreen({ type: "success", participant })

    const allActive = (participants ?? []).filter((p) => p.status === "active")
    const records = allActive.map((p) => ({
        participantId: p.id,
        status: newCheckedIn.has(p.id) ? ("present" as const) : ("unmarked" as const),
    }))
    updateAttendance.mutate({ sessionId, records })
}, [checkedIn, participants, sessionId, updateAttendance])
```

Every single tap rewrites the whole session's attendance from the kiosk's in-memory `checkedIn` set. So:

- **Any `excused` mark a catechist entered earlier is silently reset to `unmarked`** by the next person who checks in.
- The `records` list only includes participants with `status === "active"`. A walk-in registers as `status: "pending"` (`src/hooks/use-walk-in.ts:23`) and gets a direct `present` attendance insert (`src/routes/kiosk/$sessionId.tsx:271-275`) — which the **next check-in wipes out**, because pending participants aren't in `allActive`. The walk-in's own attendance disappears.

Also: the walk-in's starting stage is chosen as `stages?.find((s) => s.sortOrder === 1)` (`src/routes/kiosk/$sessionId.tsx:56`). Both tracks have a stage with `sortOrder: 1` (`src/lib/default-stages.ts:5` and `:41`), so this returns whichever the query happened to order first — a confirmation candidate can land in "Inquiry Period" or a catechumen in "Registration."

#### Unmarked resolution

`resolve_unmarked_attendance()` is a Postgres `security definer` function that flips `unmarked` → `absent` for any session whose date has passed (`src/db/setup-functions.ts:13-26`). It's invoked once per login from the root route (`src/routes/__root.tsx:129-134` calling `src/lib/resolve-attendance.ts:8-10`).

Operationally: **it runs the moment a director logs in**, which may be the very next morning. If attendance wasn't finished the night before, everyone unmarked is now permanently `absent` with no record that it was auto-inferred rather than observed.

### Scorecard: how attendance is really taken vs. what's supported

| Real practice | Supported? | Detail |
|---|---|---|
| Catechist with a tablet, tap-to-mark | **Good** | Tap-to-cycle UI, running counts, one save button (`src/components/sessions/session-detail-content.tsx:461-468`). |
| Kiosk self-check-in | **Good UX, unsafe writes** | Excellent kiosk experience; destructive save path (above). |
| **Walk-ins** | **Partial** | Self-registration works and creates a review queue (`pending` status, count badge polling every 30s at `src/hooks/use-walk-in.ts:55`), but their attendance is wiped by the next check-in and their starting stage may be from the wrong track. |
| **Late arrivals** | **No** | No arrival time. `created_at` is reset on every save. A latecomer is simply `present`. |
| Excused absences | **Status only** | The `excused` status exists, but **the reason cannot be stored** — `attendance.notes` is never written and is deleted on every save. |
| **Makeup sessions** | **No** | No concept. Marking someone `present` at a session they didn't attend is the only workaround, which corrupts the session's own attendance count. |
| **Retreat days / multi-part sessions** | **No** | One session = one date = one attendance value. A Saturday retreat worth four sessions counts as one. |
| **Cancelled sessions** | **No** | No cancelled flag — **and no way to delete a session either**, so a snow-day session sits in the record permanently, counting everyone absent. |
| **Bulk "mark all present"** | **No** | No select-all, no "mark the rest absent". The only bulk behaviour is implicit: past sessions default everyone to `present` (`src/components/sessions/session-detail-content.tsx:430`) and coerce leftover `unmarked` → `absent` on save (`:478-484`). |
| **Correcting attendance later** | **Yes, with a trap** | Editable from the participant's Attendance tab via `useUpdateSingleAttendance` (`src/hooks/use-sessions.ts:202-234`), which is a **safe single-row update** — but any later full-session save from the session page or kiosk will discard it. |
| Attendance notes | **No** | Column exists, never written. |
| Offline (church basement, no wifi) | **No** | Every action is a live Supabase call. `docs/PLAN.md` lists PowerSync as pending. This is the #1 reason a catechist reverts to paper. |

---

## 7. Sponsors & godparents

### How it works in a parish

A **sponsor** accompanies someone through formation — attends sessions, answers questions, vouches for them. A **godparent** stands with them at baptism and is entered permanently in the sacramental register. They are frequently the same person, and just as frequently not: a catechumen may be accompanied all year by a parish sponsor and then have their sister — who lives in another state and shows up for the Vigil — as godparent. Canonically the roles have different requirements (see [`CATHOLIC-CONTEXT.md`](./CATHOLIC-CONTEXT.md)); operationally, **a director tracks both names, and the diocesan Rite of Election form usually asks for the godparent, not the sponsor.**

Practical realities:
- A good sponsor gets asked to serve **multiple** participants in the same year.
- A sponsor must be a **confirmed, practicing Catholic in good standing**, at least 16, not the person's parent. If they belong to another parish, most dioceses require a **letter of eligibility** from that parish — a piece of paper the director has to collect and file.
- Some parishes maintain a pool of **parish-supplied sponsors** for people who don't bring their own.
- Sponsors change mid-year. Sponsors stop showing up. This is normal.

### What this app does

The entire sponsor model:

```ts
export const sponsors = pgTable("sponsors", {
    id: uuid().primaryKey().defaultRandom(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    email: text(),
    phone: text(),
    isParishMember: boolean("is_parish_member").notNull().default(true),
    parishId: uuid("parish_id").notNull().references(() => parishes.id),
    cohortId: uuid("cohort_id").references(() => cohorts.id),
    notes: text(),
    createdBy: uuid("created_by").references(() => profiles.id),
    // timestamps…
})
```
— `src/db/schema.ts:99-118`

Name, contact, one boolean, a cohort, and a notes field. That's it.

**Assignment** is a single nullable FK on the participant: `participants.sponsor_id` (`src/db/schema.ts:159`). It can be set from three places:

1. The Add Participant form (`src/routes/participants/new.tsx:539-572`) — dropdown scoped to the **active cohort's** sponsors (`:44`).
2. The participant detail's OCIA Details editor (`src/routes/participants/$id.tsx:806-827`) — same cohort scoping (`:103-104`).
3. The **sponsor** detail page's "Assign" picker (`src/routes/sponsors/$id.tsx:724-805`), which offers active participants who are unsponsored or already this sponsor's (`:737-742`), with a substring name search (`:744-749`).

Note the inconsistency: the picker in (3) calls `useParticipants()` **with no cohort argument** (`src/routes/sponsors/$id.tsx:733`), so a sponsor scoped to the 2025–2026 cohort can be assigned someone from 2024–2025 — while (1) and (2) filter strictly. Unassignment is an inline confirm on the sponsor page (`src/routes/sponsors/$id.tsx:628-719`).

Deleting a sponsor un-assigns their participants first, then deletes (`src/hooks/use-sponsors.ts:113-134`), with a dialog warning how many will be unassigned (`src/routes/sponsors/$id.tsx:232-233`) — no orphaned FKs, but also no record that the reassignment happened.

Sponsor **notes** work the same way as participant notes: a single text column into which stamped entries `[Full Name — Mon D, YYYY, h:mm AM]` are **prepended** (`src/routes/sponsors/$id.tsx:128-145`). They are an append-only blob, not records — they cannot be edited, deleted, filtered, or reported on.

### Assessment

| Operational reality | Supported? | Detail |
|---|---|---|
| **One sponsor serving several participants** | **Yes** | The FK direction is `participants → sponsors`, so many participants can point at one sponsor. The sponsor detail page lists them via `useParticipantsBySponsor` (`src/hooks/use-participants.ts:498-511`), and the Sponsor Directory export joins them into one cell (`src/lib/export.ts:151-165`). |
| **One participant with more than one sponsor** | **No** | Single FK. A person cannot have both a sponsor and a godparent, or co-sponsors. |
| **Sponsor vs. godparent distinction** | **Not modeled — and not conflated either** | The words "godparent" and "godmother/godfather" appear **nowhere in the codebase**. The model has one role called "sponsor" and no way to express the other. This is not a case of the code muddling two concepts; the second concept is simply absent. For a program whose whole purpose culminates in baptism, that is a significant omission — the godparent is the name that goes in the register. |
| **Sponsor eligibility (confirmed, practicing, good standing)** | **No** | No fields at all. Not a boolean, not a date, not a "letter received" flag. The only related column is `is_parish_member`, which is about *membership*, not eligibility — and it defaults to `true` on import when the column is blank (`src/lib/csv-import-sponsors.ts:197`). |
| **Letter of eligibility from another parish** | **No** | Directors will track this outside the app. |
| **Parish-supplied sponsor pool** | **Improvised** | `is_parish_member` plus the `notes` field can be used as a proxy; the sponsors list has a filter on it (`src/routes/sponsors.tsx:173-177`). No "available / assigned / at capacity" state. |
| **Sponsor attendance** | **No** | Sponsors are expected at sessions in many programs; the attendance model only knows participants. |
| **Sponsor changes mid-year** | **Yes, silently** | Reassigning is a dropdown change (`src/routes/participants/$id.tsx:806-827`). No history — you cannot answer "who was her sponsor in the fall?" |
| **Sponsor cohort scoping** | **Inconsistent** | `sponsors.cohort_id` is a real FK (`src/db/schema.ts:109`), unlike `participants.cohort_year` which is a string. `useUpdateSponsor` never writes `cohort_id` (`src/hooks/use-sponsors.ts:84-93`), so a sponsor **cannot be moved to a new cohort** — a returning sponsor must be re-created from scratch each year, losing their notes and history. Sponsors created while no cohort is active get `cohort_id = null` and then vanish from the list the moment a cohort is activated. Meanwhile the assignment picker ignores cohort entirely (`src/routes/sponsors/$id.tsx:733`). Three different behaviours for one concept. |

---

## 8. Reporting a director actually needs

### What the app provides

The real reports page is `src/routes/reports.tsx` (1184 lines). The export section is gated on the `export` permission (`src/routes/reports.tsx:705`) — which is effectively a **no-op**, because every role including `readonly` has it (`src/lib/auth.tsx:86`).

Everything is scoped to the active cohort (`src/routes/reports.tsx:54`, `:66-69`) — but note that `useParticipants()` is called with **no argument** (`:55`), fetching every participant in the database and filtering client-side by name-string match. **If no cohort is active, the filter is skipped entirely** (`:68`) and the page silently reports on every participant of every year as though they were one group.

There is **no cohort dropdown and no date-range filter on this page.** The only date cut is the implicit "past sessions" filter at `:116-119`, which excludes today — a session held this morning does not appear in the trend or the overall rate.

**On-screen analytics:**

| Element | Where | Logic |
|---|---|---|
| Session count + completed count | `src/routes/reports.tsx:283-300` | "Completed" = date strictly before today (`:110-113`) |
| Overall attendance rate | `src/routes/reports.tsx:122-134` | Record-weighted `present / (present + absent + excused)` over **past sessions only**; `unmarked` excluded from the denominator. **Excused counts against the rate.** Colour flips at **75%** (`:305-309`). |
| Attendance trend chart | `src/routes/reports.tsx:323-362` | Hand-rolled SVG area chart (`src/components/attendance-area-chart.tsx`), present/excused/absent per session |
| Stage distribution | `src/routes/reports.tsx:132-140`, rendered `:601-697` | Active participants per stage, split into OCIA and Confirmation sections. **Partial** — **Percentages divide by the combined active total** (`:630-637`), so in a parish running both tracks every bar under-reports. |
| Type breakdown | `src/routes/reports.tsx:142-155` | Catechumens / candidates / confirmation candidates |
| Status breakdown | `src/routes/reports.tsx:161-175` | active / inactive / withdrawn / completed |
| **Per-participant attendance rates** | `src/routes/reports.tsx:178-202` | `present / records where status !== "unmarked"` — a sound denominator, but filtered by participant **only**, with no session-date cut, so today's and future sessions count here and not in the overall rate. The two headline numbers can disagree. |
| **At-risk list** | `src/routes/reports.tsx:204-206` | **Hardcoded `< 60%`**, and only if `totalSessions > 0`. Badge turns destructive below **40%** (`:1035`). |
| **Without-sponsor list** | `src/routes/reports.tsx:209-212` | Active participants with no `sponsor` |
| Momentum / absence-creep / consistency insights | `src/routes/reports.tsx:215-252` | Compares recent vs. earlier session windows; flags rising `excused` as an early warning of drop-out. A thoughtful touch. Consistency threshold hardcoded at **75%** (`:263`). |

**Exports** (all XLSX via ExcelJS, `src/lib/export.ts:19-73`), wired at `src/routes/reports.tsx:705-793`:

| Button | Function | Contents |
|---|---|---|
| Participant Roster | `exportParticipants` (`src/lib/export.ts:79`) | 18 columns incl. marriage status, interview, birth cert, cohort, sponsor |
| Sponsor Directory | `exportSponsors` (`src/lib/export.ts:136`) | Sponsors + semicolon-joined assigned participants |
| Attendance Records | `exportAttendance` (`src/lib/export.ts:174`) | One row per session × participant |
| Attendance Grid | `exportAttendanceSummary` (`src/lib/export.ts:214`) | Participant × session matrix + present/excused/absent counts + rate. **The closest thing to a director's real spreadsheet.** |
| Readiness Checklist | `exportReadinessReport` (`src/lib/export.ts:306`) | 5-check scoring → Ready / Partial / Needs Attention |
| Contact Sheet | `exportContactSheet` (`src/lib/export.ts:375`) | Participant + sponsor phone/email |
| *(inline)* Follow-Up List | `exportFollowUpList` (`src/lib/export.ts:414`), button at `src/routes/reports.tsx:845` | The at-risk list |
| *(inline)* Without Sponsors | `exportWithoutSponsors` (`src/lib/export.ts:453`), button at `src/routes/reports.tsx:887` | |
| *(session detail modal)* Session Report | `exportSessionReport` (`src/lib/export.ts:482`), button at `src/components/sessions/session-detail-content.tsx:145-157` | Two-sheet workbook: summary + colour-coded roster. Disabled until attendance exists (`:148`). |

Two exported functions are **never wired to any button**: `exportStageSummary` (`src/lib/export.ts:279`) is dead, and `exportSessionReport` is reachable only from the session modal, not from Reports.

Three exports silently narrow to `status === "active"` regardless of what the page passes them — `exportAttendanceSummary` (`src/lib/export.ts:220-223`), `exportReadinessReport` (`:311-313`), `exportContactSheet` (`:380-382`) — so a director exporting a "full roster" for the year gets a different population depending on which button they press.

**Everything is `.xlsx`.** Despite `docs/PLAN.md` describing CSV exports and the dead placeholder page advertising PDFs, all nine exports funnel through `downloadXlsx` (`src/lib/export.ts:19-73`) via ExcelJS. There is **no PDF output anywhere in the product**.

### Gap table

| Report a director actually needs | Provided? | Gap |
|---|---|---|
| **Attendance % per participant, for eligibility** | **Nearly** | Computed correctly (`src/routes/reports.tsx:178-202`) and exported in the grid, but the **threshold is hardcoded** (60% at-risk, 75% readiness) and **not shown on the participant's own page**. A director looking at one person cannot see their rate. |
| **At-risk / follow-up list** | **Yes** | Good. Threshold should be a parish setting. |
| **Diocesan Rite of Election submission list** | **No** | No report produces the names + godparents + baptismal data a chancery asks for. Godparent doesn't exist (§7); nothing filters to "catechumens ready for Election." **The highest-value missing report.** |
| **Sacramental register entries** | **No** | `sacraments_received` has no register book/page/entry number and no notification-sent flag. No export at all — sacrament data cannot leave the app except by reading the screen. |
| **End-of-year summary** | **No** | No "2025–2026 in review": enrolled, initiated, withdrawn, retention. Reports only ever show the active cohort's *current* state. |
| **Year-over-year comparison** | **No** | Structurally blocked by the single-active-cohort model (§3). |
| Sponsor roster | **Yes** | `exportSponsors`. Missing eligibility columns because the fields don't exist. |
| **Roster by stage (printable)** | **No** | Stage distribution is a chart, not a printable per-stage roster. The dead placeholder page advertised exactly this (`src/routes/reports/index.tsx:22-27`). |
| **Rites/liturgy prep list** (who's being accepted/elected on a given date) | **No** | Transitions are per-participant only. No "who has `riteName = 'Rite of Election'` dated 2026-02-22" query. |
| **Certificates** (baptism, confirmation) | **No** | No PDF generation anywhere. |
| **Mailing labels / bulk email** | **No** | Contact Sheet is the closest. |
| **Catechist assignment / teaching schedule** | **No** | `catechist_id` is never populated (§6). |
| Date-range filtering on any report | **No** | Only the implicit "past sessions" cut. |
| PDF output | **No** | Everything is XLSX. Pastors and chanceries generally want PDF. |

---

## 9. Roster import/export

### How parishes really get data in

- **A spreadsheet from the parish secretary** — inconsistent columns, a merged title row on top, `Name` as one column rather than first/last, dates as `3/4/90`.
- **A Planning Center / ParishSOFT export** — machine-generated, correct, but with the software's own column names.
- **A stack of handwritten sign-up sheets** from the back of church, typed up by a volunteer.
- **Last year's file**, edited in place.

### What the app supports

Two importers — participants (`src/lib/csv-import.ts`) and sponsors (`src/lib/csv-import-sponsors.ts`) — both accepting **CSV, XLS, and XLSX** (`src/lib/csv-import.ts:161-165`, `src/lib/csv-import-sponsors.ts:116-130`). Both offer a **downloadable XLSX template with dropdown validations** (`src/lib/csv-import.ts:49`, `src/lib/csv-import-sponsors.ts:41`), which is the right idea — hand the secretary the template rather than parse whatever she sends.

#### Participant import — exact format

**File:** `.csv`, `.xls`, or `.xlsx`. First worksheet only (`src/lib/csv-import.ts:391`). Row 1 = headers; a row whose first or second cell contains `(example)` is skipped (`src/lib/csv-import.ts:199-206`); fully blank rows are skipped (`:195-196`).

**Header matching is forgiving:** headers are normalised by lowercasing and stripping all non-alphanumerics (`src/lib/csv-import.ts:447-449`), so `Last Name`, `last_name`, `LASTNAME`, and `Last-Name` all match. Column **order does not matter**. Extra columns are ignored. `headerValid` is true only if **all 13** expected headers are present (`src/lib/csv-import.ts:173-175`) — but parsing proceeds regardless, with missing columns read as empty strings (`:183-187`).

| # | Column header | Required? | Accepted values | Behaviour |
|---|---|---|---|---|
| 1 | `Last Name` | **Yes** | text | Error `"Last Name is required"` if blank (`:226`) |
| 2 | `First Name` | **Yes** | text | Error `"First Name is required"` if blank (`:225`) |
| 3 | `Type` | No | `Catechumen`, `Candidate`, `Confirmation`, `Confirmation Candidate`, `Unbaptized`, `Baptized non-Catholic`, `Baptized Catholic`, `Non-Catholic`, and the parenthetical long labels (full alias table at `:459-472`) | Case-insensitive; underscores→spaces (`:474-480`). **Defaults to `catechumen`** if blank (`:229`). Unrecognised → error `Invalid type "x"` |
| 4 | `Stage` | No | Any stage's `displayName` **or** internal `name`, case-insensitive (`:252-256`) | Defaults to the first `isDefault` stage, else `stages[0]` (`:189`). Unknown → error `Unknown stage "x"`. ****Partial** — Not validated against the row's track** — a `Confirmation` type can be imported into `Inquiry Period` |
| 5 | `Status` | No | `active`, `inactive`, `withdrawn`, `completed` (`:482-487`) | Case-insensitive. Defaults `active` (`:240`). `pending` is deliberately not importable |
| 6 | `Email` | No | text | Blank → `null`. **No format validation** |
| 7 | `Phone` | No | text | Stored verbatim, no normalisation |
| 8 | `Address` | No | text | |
| 9 | `City` | No | text | |
| 10 | `State` | No | text | No 2-letter validation |
| 11 | `ZIP` | No | text | |
| 12 | `Date of Birth` | No | anything `new Date()` parses (`:267`) | Template says **`MM/DD/YYYY`** (`:76`) and formats the column that way (`:102-104`). **Partial** — Parsing is `new Date(raw)`, so `03/04/1990` is US-order but `1990-03-04` is parsed as **UTC** and may shift a day via `toDateString` (`:271`). Invalid → error `Invalid date "x"` |
| 13 | `Denomination of Origin` | No | text | Free text, e.g. `Baptist` |

**Not importable:** cohort (always the active cohort, `:289`), sponsor (always `null`, `:290`), notes, marriage status, interview/birth-cert flags (all forced to `null`/`false`, `:291-296`), `created_by` (set later from the session user at `src/components/import-participants-modal.tsx:173`).

**Duplicate detection** runs after parse (`src/lib/csv-import.ts:320-373`): email match first (case-insensitive, trimmed), then exact first+last name match. Duplicates are **flagged, not blocked** — the modal lets the operator exclude rows (`src/components/import-participants-modal.tsx:173-184`).

**Error handling:** per-row errors accumulate into `ParsedRow.errors` and the row is marked `valid: false` (`src/lib/csv-import.ts:299-305`). Totals are surfaced as `totalValid` / `totalInvalid` (`:311-312`). Import is row-by-row `INSERT` — **not transactional**, so a mid-file failure leaves a partial import.

#### Sponsor import — exact format

| # | Column header | Required? | Behaviour |
|---|---|---|---|
| 1 | `Last Name` | **Yes** | Error if blank (`src/lib/csv-import-sponsors.ts:194`) |
| 2 | `First Name` | **Yes** | Error if blank (`:195`) |
| 3 | `Email` | No | Blank → `null` |
| 4 | `Phone` | No | Blank → `null` |
| 5 | `Parish Member` | No | `Yes` / `No` dropdown in the template (`:79-85`). **Anything other than the literal string `no` (case-insensitive) becomes `true`** (`:197`) — including blank, and including typos like `N` |
| 6 | `Notes` | No | Free text |

`cohortId` is forced to `null` on import (`:206`) — imported sponsors are therefore **invisible** to the participant sponsor dropdowns, which filter by the active cohort (`src/routes/participants/$id.tsx:103-104`). **An imported sponsor cannot be assigned to anyone.** This is a functional bug.

Header normalisation here differs from the participant importer — it lowercases and collapses underscores/whitespace but **keeps other punctuation** (`:109-111`), so `Last-Name` matches in the participant file and fails here.

The CSV path is also weaker: it splits on `,` with no quote handling (`:124-125`), so `"Smith, Jr."` breaks the row. The participant importer has a proper quote-aware parser (`src/lib/csv-import.ts:410-441`). **Use the same parser in both.**

### Assessment against how parishes really send data

| Real input | Handled? | Notes |
|---|---|---|
| The template, filled in | **Excellent** | Dropdowns prevent most bad values. |
| A Planning Center / ParishSOFT export | **Partial** | Forgiving header matching helps, but there is no column-mapping UI, so headers must coincidentally match. |
| A parish secretary's ad-hoc sheet | **Partial** | Order-independent matching is good. But a single `Name` column, merged title rows, or a header not on row 1 all fail. |
| Handwritten sign-ups typed up | **Fine** | It's a fresh sheet; use the template. |
| Re-importing last year's file to a new cohort | **Partial** — works, but flags everyone | Every row flags as a name duplicate; the operator must un-exclude them all by hand. |
| **Multi-sheet workbooks** | **No** | First worksheet only. |
| **Column mapping UI** | **No** | The single biggest usability gap in import. |
| **Update-existing (upsert)** | **No** | Import only inserts. Duplicates can only be skipped, never merged. |
| **Sponsor↔participant linking on import** | **No** | Both importers ignore the relationship entirely. |

**Export** is uniformly good: nine XLSX exports (§8) with bold headers, fills, borders, and auto-fitted columns (`src/lib/export.ts:29-59`). Note that `docs/PLAN.md` describes a "zero-dependency CSV" implementation — that is stale; the code uses ExcelJS and emits XLSX.

---

## 10. Multi-parish / configurability

### What a different parish can change today

| Setting | Where | Configurable? |
|---|---|---|
| Parish name, address, phone | `src/routes/settings/index.tsx:1027-1155` → `useUpdateParish` | **Yes** |
| **Stage names** | `src/routes/settings/index.tsx:1159-1385` → `useSaveStages` (`src/hooks/use-stages.ts:53`) | **Yes** — rename any stage, including defaults |
| **Custom stages** | `src/routes/settings/index.tsx:1198-1208`; insert path `src/hooks/use-stages.ts:129-145` | **Yes** — added per track, slug auto-generated from the display name |
| Stage deletion | `src/hooks/use-stages.ts:74-115` | **Yes**, with safety: blocked if participants are assigned or transitions reference it |
| Restore default stages | `src/hooks/use-stages.ts:177-280` | **Yes** — reassigns participants off custom stages first |
| Kiosk PIN | `src/routes/settings/index.tsx:1470-1505` | **Yes**, 4–8 digits, confirm-field validated |
| Kiosk timeout | `src/routes/settings/index.tsx:1597-1620` | **Yes**, from a fixed list of 5 options (`:90-96`) |
| Cohort years | `src/routes/settings/index.tsx:517-800` | **Yes** (with the limits in §3) |
| Team & roles | `src/routes/settings/index.tsx:804-1023` | **Yes** — invite, edit role, remove |

Stage customisation is the standout: `stages` is genuinely per-parish (`src/db/schema.ts:79-81`), reordering is derived from array position on save (`src/hooks/use-stages.ts:124-126`), and deletion is guarded. A parish that calls its first period "Inquiry & Welcome" can say so.

### What's hardcoded and shouldn't be

| Hardcoded thing | Where | Why it's a problem for another parish |
|---|---|---|
| **Stage *tracks*** | `src/lib/types.ts:88` (`["ocia", "confirmation"]`), `src/lib/types.ts:91-93` | Exactly two tracks, and track is derived from `type` by a hardcoded ternary. A parish running a separate youth/teen track, or a Spanish-language track, cannot add one. |
| **Participant types** | `src/lib/types.ts:61-65`, `src/db/schema.ts:147-149` | Three fixed values. |
| **Rite name lists** | `src/routes/participants/$id.tsx:1160-1173` (OCIA), `:1175-1179` (Confirmation) | 12 + 3 hardcoded strings. A diocese with different terminology must use the "Other (custom)" free-text path (`:1349-1365`) every time. |
| **Requirement checklist** | `src/routes/participants/$id.tsx:920-1006` | Three fixed toggles. No parish can add "Letter of eligibility received" without a migration. See §5. |
| **Attendance thresholds** | `src/routes/reports.tsx:205` (60% at-risk), `:263` (75% consistency), `:315` (75% colour), `src/lib/export.ts:343` (75% readiness), `src/routes/index.tsx:590` & `:700` (75%) | Programs set their own minimums. Six separate hardcoded numbers, two different values, no setting. |
| **Readiness scoring rule** | `src/lib/export.ts:338-347` | Five fixed checks with a fixed 5/3 cutoff. |
| **Marriage statuses** | `src/lib/types.ts:113-134` | Fixed enum. |
| **Kiosk PIN default `"1234"`** | `src/db/schema.ts:24`, fallback at `src/routes/kiosk/$sessionId.tsx:58` | A parish that never visits Settings ships a public, unauthenticated route with PIN 1234. |
| **Terminology** | Throughout — "OCIA Details", "Cohort Years", "Participant", "Stage Tracks" | No terminology settings. Parishes still saying "RCIA", or preferring "inquirer"/"class"/"group", cannot relabel. |
| **Cohort naming heuristic** | `src/routes/settings/index.tsx:547-552` | Assumes a July program-year rollover and a `YYYY-YYYY` format. |
| **Parish & user UUIDs** | `src/lib/auth.tsx:12-42`, `src/db/seed-data.ts:23-24`, `src/db/seed-profiles.ts:25-44` | Auth is a **mock** with three hardcoded users, hardcoded passwords (`"password"`), and one hardcoded parish UUID, persisted to `localStorage` (`src/lib/auth.tsx:91`). Real Supabase Auth is not wired up. |
| **RLS** | `src/db/setup-rls.ts:30-35` | `USING (true) WITH CHECK (true)` on all ten tables. **There is currently no tenant isolation at all** — the schema is multi-tenant, the enforcement is not. Blocking for any second parish. |
| **Session catechist** | `src/components/sessions/create-session-form.tsx:33` | Always `null`. |

**Verdict:** the app is *schema*-ready for multi-parish (everything carries `parish_id`) and *operationally* single-parish. The three blockers, in order: real auth, real RLS, and configurable thresholds/requirements.

---

## 11. Operational gaps & recommendations

Prioritised for the development restart. **P0** = the program cannot be run safely or the data cannot be trusted. **P1** = a director would still keep a parallel spreadsheet. **P2** = quality-of-life. **P3** = nice to have.

| # | Pri | Gap | Why it matters in a real program | Recommendation |
|---|---|---|---|---|
| 1 | **P0** | **Attendance saves delete and re-insert the whole session** (`src/hooks/use-sessions.ts:172-191`) | A catechist marks Maria "excused" at 6:50; at 7:02 someone taps in on the kiosk and Maria is silently `unmarked`, then auto-`absent` next morning. Attendance is the data everything else depends on. | Replace with a real `upsert` on `(session_id, participant_id)`. Add the unique constraint `docs/SCHEMA.md` already claims exists. Send only changed rows. Stop discarding `attendance.notes`. |
| 2 | **P0** | **Kiosk walk-in attendance is destroyed by the next check-in** (`src/routes/kiosk/$sessionId.tsx:133-151` excludes non-`active` participants) | The person you most want to follow up with — the walk-in who came in cold — has no record of having been there. | Fixed by #1. Meanwhile include `pending` participants in the rebuild set. |
| 3 | **P0** | **Auth is mocked; RLS is wide open** (`src/lib/auth.tsx:14-42`, `src/db/setup-rls.ts:30-35`) | This is sacramental and pastoral data — marriage situations, personal notes. Anyone with the anon key can read or write every parish's records. | Wire real Supabase Auth; write per-parish RLS keyed on `profiles.parish_id`; enforce the `Permission` set server-side, not just in `hasPermission()`. |
| 3b | **P0** | **The public kiosk route leaks PII**: PIN checked client-side with no lockout and a leaked length (`src/routes/kiosk/$sessionId.tsx:1154-1169`), no idle timeout outside the success screens (`:155-162`), and a fallback to **every participant in the database** when the session has no cohort (`:46-49`) | An unattended lobby tablet on an unauthenticated URL. A half-typed walk-in form with a stranger's name and email persists indefinitely; a null-cohort session displays the whole parish roster. | Move PIN verification server-side; add attempt throttling; hide the length; add a global idle reset on every screen; **fail closed** (show an error) rather than falling back to an unscoped roster. |
| 3c | **P0** | **Kiosk "Update Info" saves nothing** while its button reads "Save & Check In" (`src/routes/kiosk/$sessionId.tsx:321`, `:328-330`) | The app tells a participant their corrected email was saved. It was silently discarded. Actively erodes trust in the data. | Either wire the handler to `useUpdateParticipant`, or remove the screen until it works. |
| 4 | **P0** | **`/sessions/$id/attendance` seeds state before data loads** (`src/routes/sessions/$id.attendance.tsx:71-82`) | Re-opening attendance on a completed session shows blanks and saving wipes the real marks. | Mirror the correct `useEffect` pattern from `src/components/sessions/session-detail-content.tsx:441-458`, or delete the duplicate route and keep one implementation. |
| 5 | **P0** | **Deleting a cohort hard-deletes every participant and all their sacrament records** (`src/routes/settings/index.tsx:570-585`) | Sacramental data is canonically permanent. One mis-click erases a year of it, irreversibly. | Soft-delete / archive only. Never cascade sacraments. Add an `archived_at` on cohorts and hide rather than destroy. |
| 6 | **P1** | **No Rite of Election / diocesan submission report** | The hardest external deadline of the year, and the app does nothing for it. Directors will keep the spreadsheet that does — and then they'll keep using the spreadsheet for everything. | Build a configurable "Election submission" report: filter to catechumens in the catechumenate, include legal name, DOB, sponsor **and godparent**, baptismal data, parish. Export XLSX **and PDF**. Let the parish save a column template. |
| 7 | **P1** | **Godparent role does not exist** (§7) | The godparent is the name entered in the baptismal register and requested on diocesan forms. Absent entirely. | Introduce a `participant_supporters` join table with a `role` of `sponsor` / `godparent` / `co_sponsor`, replacing the single `sponsor_id` FK. Keep `sponsor_id` as a view for compatibility during migration. |
| 8 | **P1** | **Sponsor eligibility is unmodeled** (§7) | Parishes get caught at the Vigil with an ineligible sponsor. | Add `is_confirmed_catholic`, `eligibility_letter_received`, `eligibility_verified_at`, `verified_by` to sponsors. Surface on the readiness checklist. |
| 9 | **P1** | **Requirements are three hardcoded booleans** (§5) | A director's real checklist has ten-plus items and varies by diocese. Three toggles don't replace the spreadsheet. | Add `requirement_definitions` (per parish, per participant type, with due-date rules) and `participant_requirements` (status, date, note, optional document). Drive the readiness report from it instead of `src/lib/export.ts:338-347`. |
| 10 | **P1** | **Cohorts: single-active, string-linked, no deferral** (§3) | Bilingual and multi-group parishes are excluded outright; deferring a participant is impossible in the UI; past years can't be viewed without disrupting the present one. | Make `participants.cohort_id` a real FK. Drop the single-active invariant; add a cohort **selector** in the app header that scopes all views. Add `start_date`, `end_date`, `language`, `archived_at`. Add a "Move to cohort" action on participant detail. |
| 11 | **P1** | **Stage transitions permit skipping, some backward moves, and out-of-order dates; scrutinies can't be recorded at all** (§4) | Data-entry mistakes go undetected, and the Lenten rites — three scrutinies, two presentations, the Rite of Sending — have nowhere to live. | (a) Warn on non-adjacent transitions; block cross-track ones; allow a deliberate "correct an error" backward move that's marked as such. (b) Add a separate **`participant_rites`** table for dated liturgical events that are *not* stage changes. (c) Validate dates against the prior transition. (d) Enforce in the DB, not only the UI. (e) Wrap the two writes in `useRecordTransition` (`src/hooks/use-participants.ts:322-341`) in one transaction/RPC. |
| 12 | **P1** | **No offline support** | Sessions happen in church basements with bad wifi. One dropped connection and the catechist goes back to paper permanently. | Finish the PowerSync work in `docs/PLAN.md` Phase 6, or at minimum queue attendance writes locally and sync on reconnect. Attendance is the one screen that must work offline. |
| 13 | **P1** | **Attendance thresholds hardcoded in six places, at two different values** (§10) | Programs set their own minimums; 60% vs 75% inconsistency will produce contradictory lists. | One `parishes.attendance_threshold_pct` setting; read it everywhere. Show each participant's rate on their own detail page. |
| 13b | **P1** | **No bulk actions on the participants list** (`src/routes/participants.tsx` — no row-selection state at all) | Every rite is a group event. Recording a Rite of Acceptance for 15 people means 15 separate multi-step forms, on a deadline, at the end of a long evening. This is the single biggest time sink in the app. | Add row selection plus bulk **advance stage** (with a shared date and rite name — one dialog, one ceremony), bulk status change, and bulk cohort move. |
| 13c | **P1** | **The cohort filter on the participants list is invisible and unremovable** (`src/routes/participants.tsx:132-142`, `:394`, `:188-191`, `:229`) | "I know we had a Robert Chen — why can't I find him?" A director cannot tell they are looking at a filtered view, nor widen it. | Replace with a visible cohort selector (see #10) showing the current scope and an "all years" option. |
| 14 | **P2** | **Sessions: no recurrence, no time, no location, no type; no delete; `catechist_id` never set; cohort not editable** (§6) | 30 manual entries per year. A snow-day session can never be removed and counts everyone absent forever. The catechist column exists, is queried, is printed in the session report — and is always `null`. | Add a recurrence generator ("weekly Wednesdays, Sep 10 – May 20, skip these dates"), a `session_type` (class / retreat / rite / makeup), start/end times, location, a `cancelled` flag, a delete/cancel action, `cohortId` in the update patch (`src/hooks/use-sessions.ts:133-139`), and a catechist picker on the create form. |
| 15 | **P2** | **Status changes have no audit trail** (§4) | "When did he withdraw, and who marked it?" is unanswerable. Also true of sponsor reassignment. | A generic `participant_events` audit log, or extend `stage_transitions` into a broader event table. |
| 16 | **P2** | **Sacrament records aren't register entries; no sacrament export** (§8) | The register is the canonical artefact and the app can't feed it or reproduce it. Prior sacraments and conferred sacraments are also indistinguishable. | Add `register_book`, `register_page`, `register_entry_no`, `conferred_here` (bool), `notification_sent_at`. Add a register-format export and a bulk "initiate this group at this Vigil" action. |
| 17 | **P2** | **Sponsor cohort handling is broken three ways**: import sets `cohortId: null` so imported sponsors are unassignable (`src/lib/csv-import-sponsors.ts:206`); `useUpdateSponsor` can't write `cohort_id` so a returning sponsor must be recreated yearly (`src/hooks/use-sponsors.ts:84-93`); and the assign picker ignores cohort entirely (`src/routes/sponsors/$id.tsx:733`) | Bulk sponsor import silently produces unusable records, and the same human being becomes N duplicate rows over N years. | **Drop cohort-scoping of sponsors.** A sponsor is a person in the parish, not a member of a class. Scope the *assignment*, not the sponsor. If scoping must stay, fix all three paths together. |
| 17b | **P2** | **Reports: no cohort selector or date range; unscoped when no cohort is active** (`src/routes/reports.tsx:55`, `:68`); stage-distribution percentages divide by the combined cross-track total (`:630-637`); `exportStageSummary` is dead code (`src/lib/export.ts:279`) | A parish with no active cohort sees every year blended into one report with no warning. Two-track parishes get wrong percentages. | Add a cohort selector and a date-range filter; compute per-track denominators; wire or delete `exportStageSummary`. |
| 18 | **P2** | **No column-mapping UI on import** (§9) | Every parish's spreadsheet has different headers; forgiving normalisation only goes so far. | Add a mapping step. Also: unify the two CSV parsers on the quote-aware one (`src/lib/csv-import.ts:410-441`), support upsert-on-duplicate, and make the import transactional. |
| 19 | **P2** | **Walk-in starting stage picked by `sortOrder === 1` across both tracks** (`src/routes/kiosk/$sessionId.tsx:55`) | Silently puts people on the wrong track. | Select by `track === getTrackForType(type)` **and** lowest `sortOrder`. |
| 19b | **P2** | **No undo at the kiosk** (`src/routes/kiosk/$sessionId.tsx:538`, `:619`, `:72-81`), and unguarded `[0]` name indexing can crash the screen on a blank name (`:111-113`, `:561`, `:650`, `:780-781`) | A mis-tap on the wrong name is uncorrectable in the room, and one bad record white-screens the lobby tablet mid-session. | Add a long-press or PIN-gated un-check; guard all name indexing. |
| 20 | **P2** | **Changing `type` doesn't move the participant to the new track's stage** (§4) | Leaves the record in an inconsistent state that the progress UI renders wrongly. | On type change, map to the equivalent stage in the target track and record it as a transition. |
| 21 | **P2** | **`resolve_unmarked_attendance()` silently converts unmarked → absent on login** (`src/db/setup-functions.ts:13-26`, `src/routes/__root.tsx:129-134`) | Attendance not finished on the night becomes permanent absences with no indication it was inferred. | Add a grace window (e.g. 48h), record `auto_resolved: true`, and surface "N sessions have unfinished attendance" as a dashboard prompt instead. |
| 22 | **P3** | **No PDF output anywhere** | Pastors and chanceries want printable documents. | Add PDF for the roster-by-stage, readiness checklist, Election submission, and certificates. |
| 23 | **P3** | **No terminology configuration; no "neophyte"; no RCIA↔OCIA labels** (§10) | Parishes still saying "RCIA" see foreign language throughout. | A terminology map in parish settings. |
| 24 | **P3** | **No end-of-year or year-over-year reporting** (§8) | The pastor asks every June. | Unlocked once #10 lands. |
| 25 | **P3** | **Dead code: `src/routes/reports/index.tsx`** (80 lines, no handlers, unreachable) | It advertises five features that don't exist — a trap for the next developer or AI agent. | Delete it. Same for the redirect stubs `settings/cohorts.tsx`, `settings/parish.tsx`, `settings/kiosk.tsx` if the sheet-based Settings page is the intended design. |
| 26 | **P3** | **`docs/SCHEMA.md` is stale** — claims a unique constraint on `(session_id, participant_id)` that no migration creates, omits `cohorts`, `stages.track`, the kiosk columns, the requirement columns, and `status: pending` | Documentation that lies is worse than none, especially for AI agents reading the repo. | Regenerate from `src/db/schema.ts`. |

---

## Appendix A: the jobs a director does most, and how well the app does them

| Daily/weekly job | App support | Verdict |
|---|---|---|
| Take attendance at tonight's session | Session detail → Attendance tab, or the kiosk | **Good UX, unsafe writes.** Fix #1 and this is a genuinely nice product. |
| Look someone up and see where they stand | Participant detail: Profile / Journey / Sacraments / Attendance tabs (`src/routes/participants/$id.tsx:77-84`) | **Strong.** The Journey tab with the numbered stage progress indicator is the best screen in the app. Missing: their attendance percentage. |
| Move a group through a rite together | Nothing — no bulk actions anywhere | **Absent.** 15 people = 15 forms. |
| Chase paperwork | Three toggles | **Weak.** Directors will keep the spreadsheet. |
| Get the diocesan list out before the deadline | Nothing purpose-built | **Absent.** The highest-value thing to build. |
| Answer "how are we doing this year?" | Reports page | **Good** for the active cohort's present state. No history, no year-end summary. |
| Answer "was so-and-so in our program in 2019?" | Activate the old cohort, which deactivates the current one | **Poor.** And the invisible list filter means the answer looks like "no." |

---

## Appendix B: verification notes

Claims in this document were read directly from source at the paths and line numbers cited. Where a claim is an *absence* (e.g. "godparent does not exist", "no bulk actions", "no recurrence"), it was confirmed by repository-wide search across `src/`, not inferred.

Two documents in `docs/` are **stale and contradict the code** — treat this file and `src/db/schema.ts` as authoritative over both:

- `docs/SCHEMA.md` claims a unique constraint on `attendance (sessionId, participantId)` that no migration in `drizzle/` creates; omits the `cohorts` table, `stages.track`, `parishes.kiosk_pin`/`kiosk_timeout_ms`, the requirement columns on `participants`, `sacraments_received.proof_provided`, the `pending` participant status, and the `unmarked` attendance status.
- `docs/PLAN.md` describes "zero-dependency CSV export" and a "5-tab participant detail"; the code emits XLSX via ExcelJS and the detail page has four tabs (`src/routes/participants/$id.tsx:79-84`). Its Phase 6 (offline/PowerSync) and Phase 1b (real Supabase setup) remain genuinely pending and are load-bearing for adoption.
