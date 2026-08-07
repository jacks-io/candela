# UX-PATTERNS.md — Interaction & Behaviour Audit

**Scope.** This document describes *how the OCIA Manager behaves*: navigation, interaction
patterns, form mechanics, data-state handling, feedback, touch behaviour, the kiosk flow,
accessibility, and edge cases. Visual tokens (colour, type, spacing, elevation) are covered by
its companion, `docs/design/UI-SYSTEM.md`; where the two touch, this document defers.

**Audience.** Engineers restarting development, designers extending the system, and AI agents
generating code against it. Every behavioural claim carries a `path:line` citation so it can be
verified or invalidated.

**Posture.** This is an audit, not a brochure. The app has genuinely strong empty-state work, a
well-considered kiosk visual flow, and a sensible list→detail model. It also has a **complete
absence of error handling, notifications, and optimistic updates**, a **data-loss bug in kiosk
check-in**, and **systemic accessibility failures** (2 `aria-label`s in the entire codebase; 62 of
67 `<label>` elements not associated with any input). Those are stated plainly.

**Stack under review.** React 19, TanStack Start/Router v1, TanStack Query v5, TanStack Form v1,
TanStack Table v8, Radix UI, Tailwind v4, Supabase JS.

---

## 1. Information Architecture

### 1.1 Three shells, chosen by URL prefix

`src/routes/__root.tsx:51-82` picks one of three application shells from the current path. There
is no layout composition — it is a hard three-way branch.

| Shell | Trigger | What renders | Citation |
|---|---|---|---|
| **Fullscreen** | path starts `/login` or `/auth` | bare `<Outlet/>`, no chrome | `__root.tsx:55`, `:62-63` |
| **Kiosk** | path starts `/kiosk` | `<Header/>` (which self-nulls) + bare `<Outlet/>`, no `ContentShell` | `__root.tsx:54`, `:67-68`; `Header.tsx:83` |
| **App** | everything else | `<Header/>` + `ContentShell` + `<Outlet/>` + mobile spacer | `__root.tsx:70-73` |

`ContentShell` (`__root.tsx:84-104`) is a `fixed inset-0 overflow-hidden` panel that reserves
sidebar width by **injecting a `<style>` element on every render** that redefines the global
`:root { --sidebar-pl }` custom property. This works but is a global side effect from a component
body; a CSS variable set on the wrapper element would be equivalent and local.

The mobile tab bar is a floating pill fixed to the bottom (`Header.tsx:295`); `__root.tsx:72`
adds a `h-20 lg:hidden` spacer so content can scroll clear of it.

### 1.2 Navigation model

Six top-level destinations, defined once and rendered twice (`Header.tsx:33-40`):

| Route | Label | Icon | Badge |
|---|---|---|---|
| `/` | Home | `Home` | — |
| `/participants` | Participants | `Users` | pending walk-in count (`Header.tsx:166`, `:298`) |
| `/sponsors` | Sponsors | `Heart` | — |
| `/sessions` | Sessions | `CalendarDays` | — |
| `/reports` | Reports | `FileBarChart` | — |
| `/settings` | Settings | `Settings` | — |

- **Desktop (`lg:`)** — collapsible left rail, 60px collapsed / 200px expanded (`Header.tsx:99-101`),
  state persisted to `localStorage` and **defaulting to collapsed** (`src/lib/sidebar.tsx:16-24`).
  When collapsed, labels are replaced by a hover-only tooltip (`Header.tsx:42-48`, `:199-201`).
- **Mobile** — a 6-item floating pill plus an avatar dropdown (`Header.tsx:295-376`).
- Active state is computed twice — once by TanStack Router's `activeOptions` (`Header.tsx:183`)
  and once by a hand-rolled `isActive()` prefix match (`Header.tsx:87-88`). Only the second one
  actually drives the styling; the first is inert.
- The user menu (avatar → name/email/role → Sign Out) lives at the **top** of the desktop rail
  (`Header.tsx:103-160`) and at the **right end** of the mobile pill (`Header.tsx:323-375`), with
  theme and fullscreen toggles moving from the rail bottom (`Header.tsx:208-291`) into the mobile
  dropdown (`Header.tsx:352-365`). Two different mental models for the same menu.

### 1.3 Route inventory

| Path | File | Kind | Presentation |
|---|---|---|---|
| `/` | `routes/index.tsx` | page | Dashboard |
| `/login` | `routes/login.tsx` | page | Fullscreen |
| `/auth/callback` | `routes/auth/callback.tsx` | page | Fullscreen |
| `/participants` | `routes/participants.tsx` | **layout + list** | Page |
| `/participants/` | `routes/participants/index.tsx:4` | **null stub** | — |
| `/participants/new` | `routes/participants/new.tsx` | child | **Right Sheet** (`participants.tsx:1081-1099`) |
| `/participants/$id` | `routes/participants/$id.tsx` | child | **Right Sheet** (same) |
| `/sponsors`, `/sponsors/new`, `/sponsors/$id` | `routes/sponsors*.tsx` | layout + Sheet children | Mirror of participants |
| `/sessions` | `routes/sessions.tsx` | **layout + list** | Page |
| `/sessions/` | `routes/sessions/index.tsx:4` | **null stub** | — |
| `/sessions/new` | `routes/sessions/new.tsx:4` | **null stub** | **Dialog**, opened by route match (`sessions.tsx:143`) |
| `/sessions/$id` | `routes/sessions/$id.tsx` | child | **Full page** — bypasses layout (`sessions.tsx:47-49`) |
| `/sessions/$id/attendance` | `routes/sessions/$id.attendance.tsx` | grandchild | **Full page** — same bypass |
| `/reports` | `routes/reports.tsx` | page | Page — **renders no `<Outlet/>`** |
| `/reports/` | `routes/reports/index.tsx` | child | **Unreachable dead UI** — see §1.5 |
| `/settings` | `routes/settings/index.tsx` | single flat page | Page + **five local-state Sheet panes** (`settings/index.tsx:313-360`) |
| `/settings/{parish,cohorts,stages,users,kiosk}` | `routes/settings/*.tsx` | **redirect stubs** | `beforeLoad` throws `redirect({to:"/settings"})` (line 5 of each) |
| `/kiosk/$sessionId` | `routes/kiosk/$sessionId.tsx` | **standalone** | Fullscreen, **unauthenticated** (`__root.tsx:107`) |

### 1.4 IA diagram

```mermaid
graph TD
    ROOT["__root.tsx<br/>shell selector"]

    ROOT --> PUB["PUBLIC (no auth)<br/>__root.tsx:107"]
    ROOT --> APP["AUTHED APP<br/>Header + ContentShell"]

    PUB --> LOGIN["/login"]
    PUB --> CB["/auth/callback"]
    PUB --> KIOSK["/kiosk/$sessionId<br/>fullscreen self-service"]

    APP --> HOME["/ Dashboard"]
    APP --> P["/participants<br/>list + TanStack Table"]
    APP --> SP["/sponsors<br/>list + TanStack Table"]
    APP --> SE["/sessions<br/>calendar / cards"]
    APP --> R["/reports"]
    APP --> ST["/settings hub"]

    P -.->|Sheet overlay| PNEW["/participants/new"]
    P -.->|Sheet overlay| PID["/participants/$id<br/>tabs: Profile · Journey ·<br/>Sacraments · Attendance"]
    SP -.->|Sheet overlay| SPNEW["/sponsors/new"]
    SP -.->|Sheet overlay| SPID["/sponsors/$id"]

    SE -.->|Dialog, route-triggered| SNEW["/sessions/new"]
    SE -.->|Dialog, local state| SDET["Session detail modal<br/>tabs: Details · Attendance"]
    SE ==>|full page, layout bypassed| SID["/sessions/$id"]
    SID ==> SATT["/sessions/$id/attendance"]

    ST -.->|Sheet, local state<br/>NOT routed| STC["Parish · Stages · Kiosk ·<br/>Invite · Edit member"]
    STUB["/settings/parish, /cohorts,<br/>/stages, /users, /kiosk"] -->|beforeLoad redirect| ST
    R --> RDEAD["/reports/ — unreachable<br/>no Outlet in parent"]

    HOME -->|Start Check-In| KIOSK
    SE -->|Open Kiosk| KIOSK
    KIOSK -->|PIN exit| SE

    classDef stub fill:#fff3cd,stroke:#c19a00
    classDef dead fill:#fdecea,stroke:#c62828
    classDef kiosk fill:#e8f5e9,stroke:#2e7d32
    class KIOSK kiosk
    class SNEW,STUB stub
    class RDEAD dead
```

Legend: solid = page navigation, dotted = overlay (Sheet/Dialog) over the parent list,
double = full-page child that discards the parent layout.

### 1.5 IA observations

1. **Three different ways to open a detail view.** Participants and sponsors use a route-driven
   right Sheet (`participants.tsx:1081`). Sessions use a *local-state* Dialog
   (`sessions.tsx:78-81`, `:323-327`) **and** a full-page route (`sessions/$id.tsx`) rendering the
   same `SessionDetailContent`. A user can reach identical content through three affordances with
   three different dismissal behaviours.
2. **Modal state that is not in the URL.** The session detail modal is `useState`
   (`sessions.tsx:78-81`), so it cannot be linked, refreshed, or reached by Back. The dashboard
   works around this with a `?sessionId=` search param (`index.tsx:195`) that `sessions.tsx:84-91`
   consumes and then immediately strips with `replace: true` — deliberately making the modal
   non-restorable.
3. **Null-component stub routes.** `/participants/`, `/sponsors/`, `/sessions/`, `/sessions/new`
   all render `() => null`. `/sessions/new` exists purely so the URL can flip a modal
   (`sessions.tsx:143`). This is a legitimate trick but undocumented and fragile.
4. **`/sessions/$id` discards the sessions layout entirely** (`sessions.tsx:47-49`), so the user
   loses the calendar context on a hard navigation but keeps it on a modal click. Inconsistent.
5. **`/reports/` is unreachable dead UI.** `routeTree.gen.ts:168` types `/reports` as a parent
   with `/reports/` as its child, but `reports.tsx` never renders an `<Outlet/>` (`Outlet` appears
   only in `__root.tsx`). So `reports/index.tsx` — five cards whose buttons have no `onClick`
   (`reports/index.tsx:74-77`), including a "Import from CSV" card with no file input — never
   renders at all. Two layers of dead: an unreachable route containing non-functional controls.
6. **The five `/settings/*` routes were collapsed into redirect stubs.** Each throws
   `redirect({ to: "/settings" })` in `beforeLoad` (`settings/parish.tsx:5` and the four siblings).
   The redirect is *lossless of intent*: a director following an old bookmark or an invite email to
   `/settings/users` lands at the top of a 2,107-line settings page with no scroll-to-section, no
   `#users` hash, and no sheet auto-opened. The panes that replaced them are driven by a local
   `SettingsSheet` union (`settings/index.tsx:68-74`, `:110`) and are therefore **not linkable,
   not refreshable, and not reachable by Back**.
7. **Navigation is built on untyped `routeId` string matching.** `sponsors.tsx:79-84`,
   `participants.tsx:86-91`, and `sessions.tsx:39-44` all compare `m.routeId` to string literals
   to decide whether to open an overlay. Renaming a route file silently disables the overlay with
   no type error.
8. **Two detail models for structurally identical entities.** Participants and sponsors open in an
   overlay; sessions open as a full page (`sessions.tsx:46-49`). Nothing in the domain justifies
   the split.

---

## 2. Core Interaction Patterns

### 2.1 Pattern catalogue

| Pattern | Where it is used | Implementation | Notes |
|---|---|---|---|
| **List → detail via overlay** | Participants, Sponsors, Settings | Radix `Sheet`, driven by route match (`participants.tsx:82-91`, `:1081-1099`) | Focus trap + Escape come free from Radix. `SheetTitle` is `sr-only` (`participants.tsx:1092`) and `showCloseButton={false}` (`:1090`) — dismissal is Escape / overlay click only |
| **List → detail via modal** | Sessions | Radix `Dialog` + `useState` (`sessions.tsx:323-327`, `session-detail-modal.tsx:20-31`) | Title hidden in `VisuallyHidden.Root` (`session-detail-modal.tsx:23-25`) |
| **List → detail via page** | Sessions (hard nav) | `sessions.tsx:47-49` returns `<Outlet/>` | Same content component as the modal |
| **Tabs** | Participant detail (`participants/$id.tsx:294-309`), Session detail (`session-detail-content.tsx:242-265`) | Plain `<button>` + `useState` | **Not a tablist** — no `role`, no `aria-selected`, no arrow-key navigation, state not in URL so Back does not step back through tabs |
| **Inline edit (section-level)** | Participant Contact / OCIA cards, Sponsor detail | "Edit" pencil swaps a read view for a form (`participants/$id.tsx:496-505` → `:508-657`; `:701-710` → `:713-854`) | State copied into locals on open (`:388-399`), discarded on Cancel. No dirty guard |
| **Inline edit (row-level)** | Sacrament rows | `SacramentRow` returns a form instead of a row when `editing` (`participants/$id.tsx:1862-1983`) | Full replacement, no animation |
| **Inline edit (control-level)** | Requirements checklist, Attendance history | `Switch` / `Select` mutate immediately on change (`participants/$id.tsx:938-946`, `:2137-2168`) | No confirmation, no undo, no success feedback |
| **Disclosure / progressive reveal** | Add-participant form | `ui/disclosure.tsx` — collapses optional field groups, shows an `N filled` pill (`disclosure.tsx:44-48`) so collapsed content is not lost | Best-in-app pattern. `aria-expanded` present (`:31`), `aria-controls` missing |
| **Grid-rows disclosure** | Notes form, transition form, sacrament form | `gridTemplateRows: '1fr' \| '0fr'` + `overflow-hidden` (`participants/$id.tsx:1035-1041`, `:1275-1281`, `:1623-1629`) | Smooth height animation; contents stay in the DOM and remain tabbable while collapsed |
| **Multi-step wizard** | CSV/XLSX import | 3 steps: `upload → review → importing` (`import-participants-modal.tsx:25`, `:51`, `:220-257`) | Excellent: template download, drag-drop, per-row include/exclude, duplicate detection with auto-exclude (`:103-110`), progress bar, per-row error list |
| **Destructive confirmation** | Delete participant / sponsor / sacrament / stage / cohort / team member | Two shapes — hand-rolled `fixed inset-0` overlay (`participants/$id.tsx:246-291`) or inline expanding warning panel (`participants/$id.tsx:2033-2065`) | See §2.2 |
| **Search / filter / sort** | Participants, Sponsors | TanStack Table with fuzzy `rankItem` global filter (`participants.tsx:400-404`), multi-select dropdown filters (`:480-589`), removable filter pills (`:639-655`), page-size select (`:1001-1022`) | All state persisted to `sessionStorage` (`:110-130`) |
| **View toggle** | Participants (table/cards), Sponsors, Sessions (calendar/cards), Kiosk (grid/list) | Segmented `<button>` pair (`participants.tsx:612-627`, `sessions.tsx:228-253`, `kiosk:464-479`) | Persisted everywhere except kiosk (`kiosk:64` is plain `useState`) |
| **State-machine screens** | Kiosk | Discriminated union `KioskScreen` + early returns (`kiosk:29-37`, `:201-340`) | See §7 |
| **Cycling toggle** | Attendance marking | Tap a row to advance through a status cycle (`sessions/$id.attendance.tsx:84-91`, `session-detail-content.tsx:462-469`) | Cycle differs for past vs. future sessions (`:49-50`, `:55-56`) — clever, but undiscoverable |
| **Batch save with dirty bar** | Session detail | Child reports `{hasChanges, onSave}` up to the parent (`session-detail-content.tsx:85-97`, `:370-372`, `:496-498`); a save bar appears only when dirty (`:296-314`) | Changed rows get a gold ring (`:542`) — good micro-affordance |
| **Banner → filter** | Pending walk-ins | Banner "Review" button writes a `status: ["pending"]` column filter (`participants.tsx:445-461`) and auto-clears when the count hits 0 (`:145-163`) | Genuinely thoughtful |
| **Sheet as a settings pane switcher** | Settings | One Radix `Sheet` (`settings/index.tsx:313-360`) whose body is switched by a `SettingsSheet` union (`:68-74`) across five panes (`:325-358`) | `showCloseButton={false}` (`:322`); exit is each pane's own Cancel plus Radix Escape/overlay |
| **Preview-then-expand** | Reports follow-up lists | `PREVIEW_LIMIT = 3` (`reports.tsx:805`) with "View all N participants" (`:862-870`, `:900-908`) opening a portalled list modal (`:914-943`, `:948-1012`) | Sound pattern; the modal itself is idiom 1 above |
| **Fake affordance** | Settings → Stage Tracks | A `GripVertical` drag handle is rendered (`settings/index.tsx:1417-1419`) with **no `draggable`, no dnd library, and no pointer handlers**, while the pane subtitle promises "Rename, reorder, or add stages" (`:1262-1264`) | Reordering is impossible. The UI states a capability that does not exist |

### 2.2 Destructive-action inventory

There is **no shared confirmation component**. Four distinct idioms coexist.

**Idiom 1 — hand-rolled `fixed inset-0 z-50` overlay (9 instances).** None is a real dialog:

| Location | Action | `role="dialog"` | Escape | Focus trap | Return focus |
|---|---|---|---|---|---|
| `participants/$id.tsx:247` | Delete participant | No | No | No | No |
| `sponsors/$id.tsx:214` | Delete sponsor | No | No | No | No |
| `settings/index.tsx:736` | Delete cohort year (cascades participants) | No | No | No | No |
| `settings/index.tsx:938` | Remove team member (deletes their account) | No | No | No | No |
| `settings/index.tsx:1338` | Restore default stages (destroys custom stages) | No | No | No | No |
| `settings/index.tsx:1998` | **Clear ALL program data** (2-step) | No | No | No | No |
| `import-participants-modal.tsx:200` | Import wizard shell | No | No | No | No |
| `import-sponsors-modal.tsx:195` | Import wizard shell | No | No | No | No |
| `reports.tsx:963` | List modal | **Yes** (`:964`) | Dead — `onKeyDown` at `:968` sits on a `div` with **no `tabIndex`**, so it can never fire | No | No |

Two of these are worse than the rest: `settings/index.tsx:1338` is portalled to `document.body`
**on top of an open Radix `Sheet`**, so Radix's still-active focus scope fights it and yanks focus
back out of the confirmation; and `sponsors/$id.tsx:214` renders *inside* the Sheet subtree at the
same `z-50` as the Sheet itself (`sheet.tsx:61`).

**Idiom 2 — inline row-replacement.** A sacrament row (`participants/$id.tsx:2033-2065`) or an
assigned-participant row (`sponsors/$id.tsx:648-686`) swaps itself for a red-bordered confirm
block. This avoids the modal problem but **destroys focus**: the button the user just activated
(`sponsors/$id.tsx:709-716`) unmounts, dumping focus to `<body>`.

**Idiom 3 — multi-step wizard.** Only for "Clear all program data": `step: 0|1|2`
(`settings/index.tsx:1952`, `:1999-2029`, `:2030-2067`). It has no type-to-confirm phrase.

**Idiom 4 — no confirmation at all.** Deleting a **stage** (`settings/index.tsx:1444-1450`)
removes it from local state immediately (`:1210-1212`) and persists on Save (`:1224`). The only
guard is that the delete button is hidden when the stage has participants (`:1411`, `:1435-1442`).
No confirm, no undo.

By contrast, the Radix-backed surfaces (`ui/dialog.tsx`, `ui/sheet.tsx`) get focus trap, Escape,
scroll lock, `aria-modal`, and a labelled close button (`dialog.tsx:68-76`, `sheet.tsx:75-80`) for
free. **`ui/dialog.tsx` is imported by exactly two files** (the two session modals). The finding is
not that dialogs are hard — it is that the codebase owns a correct one and hand-rolls nine wrong
ones beside it.

Confirmation *copy* is generally good: `participants/$id.tsx:255-263` enumerates the cascade
("All attendance records, stage transitions, and sacrament records will also be deleted"),
`sponsors/$id.tsx:232-233` states how many participants will be unassigned, and
`settings/index.tsx:789-791` puts the blast radius in the button label ("Delete N participants &
cohort"). But there is **no undo anywhere**, the deletes are hard (`use-participants.ts:243-270`
removes rows from four tables), and two confirmations report success on failure:
`settings/index.tsx:570-585` closes the dialog in a `finally` block regardless of outcome, and
`:829-841` catches the error, `console.error`s it, and closes anyway.

⚠️ Beyond UX: `DangerZone.handleClearData` (`settings/index.tsx:1961-1966`) deletes from
`attendance`, `sacraments_received`, `stage_transitions`, `sponsors`, `participants`, and
`sessions` using `.neq("id", "")` — **unscoped by parish**. Only the `cohorts` delete at `:1967` is
scoped. If RLS does not cover this, it is a cross-tenant wipe.

### 2.3 Design-system bypass

`ui/button.tsx`, `ui/input.tsx`, `ui/label.tsx`, `ui/textarea.tsx` are imported by **zero**
application files. Every button and input in the product is hand-rolled with an inline Tailwind
string (61 raw `<input>` elements across 15 files; a repeated `inputClass` constant at
`participants/new.tsx:33-34`, `sponsors/new.tsx:13-14`, `participants/$id.tsx:484-485`).

This single fact explains most of §8: the primitives carry `focus-visible:ring-[3px]`
(`button.tsx:8`, `input.tsx:12`), `aria-invalid` styling (`input.tsx:13`), and `sr-only` close
labels — and none of it reaches the product because the product does not use them.

---

## 3. Form UX

### 3.1 Two form systems, unequally applied

| System | Files | Count |
|---|---|---|
| **TanStack Form** | `participants/new.tsx:46`, `sponsors/new.tsx:23`, `components/sessions/create-session-form.tsx:23` | 3 |
| **Raw `useState`** | Participant detail (5 forms), sponsor detail (`sponsors/$id.tsx` — 13 `useState` calls), session detail (2), kiosk walk-in, settings (6 forms), import modals, `auth/callback.tsx:63-111` | ~18 |

Every *create* flow uses TanStack Form. Every *edit* flow uses `useState`. There is no stated
rule for this split; it appears to be historical. The consequence is that **create and edit for the
same entity behave differently** — creating a sponsor gives you field validators and a subscribed
submit button (`sponsors/new.tsx:110-146`); editing one gives you a greyed button and silence
(`sponsors/$id.tsx:360-361`).

Two further structural problems in the `useState` forms:

- **`settings/index.tsx` contains no `<form>` element at all**, and every submit control is
  `type="button"`. **Enter never submits** in any of the five settings panes. The single exception
  is the cohort-name input's manual key handler (`:699-702`).
- **Sibling forms share one pending flag.** In `sponsors/$id.tsx` the contact card, the details
  card, and the note form all bind to `updateSponsor.isPending` (`:359`, `:449`, `:597`), so saving
  one puts the other two into a spinner state. Both cards can also be in edit mode simultaneously.

### 3.2 Validation strategy

**Zod is a dependency (`package.json`) but is used only on the server** —
`src/lib/server/invite-team-member.ts:2` and `src/lib/server/manage-team-member.ts:2`. **No client
form validates with a schema.**

Client validation is entirely inline, per-field, and `onSubmit`-only:

```tsx
<form.Field
    name="firstName"
    validators={{
        onSubmit: ({ value }) =>
            !value ? "First name is required" : undefined,
    }}
>
```
— `participants/new.tsx:156-163` (identical shape at `:189-196`, `sponsors/new.tsx:110-117`,
`:147-154`, `create-session-form.tsx:52-57`, `:77-82`)

Consequences:

| Behaviour | Status | Evidence |
|---|---|---|
| Errors appear on submit only | Yes | `validators.onSubmit` is the only key used anywhere |
| `onBlur` validation | **Wired but unused** — `onBlur={field.handleBlur}` is attached (`participants/new.tsx:178`, `:211`) but no `onBlur` validator exists, so blurring never validates |
| `onChange` validation | Absent | — |
| Email format validated | **No** — `type="email"` only, inside a form that calls `e.preventDefault()` (`participants/new.tsx:101`), so native constraint validation never fires | `participants/new.tsx:231-240` |
| Phone/ZIP/date-of-birth validated | **No** | `participants/new.tsx:244-262`, `:338-356` |
| Error placement | Below field, `text-xs text-destructive` | `participants/new.tsx:181-185` |
| Error announced to AT | **No** — no `role="alert"`, no `aria-live`, no `aria-describedby` linking the message to the input | same |
| Error summary at top of form | **No** — on a long form the first invalid field may be inside a *collapsed* `Disclosure` and the user sees nothing happen | `participants/new.tsx:267`, `:505` |

Validation quality varies sharply by surface:

| Surface | Validation | Problem |
|---|---|---|
| Kiosk PIN change (`settings/index.tsx:1487-1498`) | length, numeric, match | **All three errors render under the *Confirm PIN* field** (`:1591-1595`) even when the fault is in the first field (`:1544-1555`). Save (`:1529`) is disabled only while pending, never for an invalid PIN — the rule is only discoverable by submitting |
| Invite / edit team member | none | `type="email"` at `:1769` and `:1899`, **never validated**; submit enables on non-empty (`:1733`, `:1843`), so a malformed address reaches the server |
| Stage rename (`settings/index.tsx:1217-1221`) | empty-name check | Surfaced as one aggregate banner (`:1291-1296`); the offending input is neither highlighted nor focused |
| Parish details | `!name.trim()` only (`:1085`) | — |
| Sponsor details edit | **none** (`sponsors/$id.tsx:448-450`) | Save is always enabled |
| Password setup (`auth/callback.tsx:67-78`) | name, ≥6 chars, match | Mismatch only checked on submit, not on blur of the confirm field; no strength meter |

### 3.3 Required-field signalling

Required-ness is communicated by appending ` *` to the label **text**
(`participants/new.tsx:168`, `:200`, `:390`; `create-session-form.tsx:62`, `:87`;
`sponsors/new.tsx:122`, `:159`). There is no `required` attribute, no `aria-required`, and no
legend explaining what `*` means. The kiosk walk-in form pushes it further and puts the asterisk
in the **placeholder** (`kiosk:985`, `:993`) — which disappears the moment the user types, so the
required marker vanishes exactly when it is being satisfied.

Login (`login.tsx:71`, `:87`) and `auth/callback.tsx:181`/`:199`/`:224` are the only places that use
the native `required` attribute. **`settings/index.tsx` has no required signalling of any kind** —
no `required`, no `aria-required`, no asterisks, and no "optional" markers across all six of its
forms. Which fields matter is discoverable only by watching the Save button stay grey
(`:1085`, `:1733`, `:1869`).

### 3.4 Submit / disabled / pending

The TanStack Form flows are consistent and correct:

```tsx
<form.Subscribe selector={(s) => s.isSubmitting}>
    {(isSubmitting) => (
        <button type="submit" disabled={isSubmitting} className="… disabled:opacity-50">
            {isSubmitting ? <Loader2 className="animate-spin" /> : <UserPlus />}
            Add Participant
        </button>
    )}
</form.Subscribe>
```
— `participants/new.tsx:124-142` (mirrored at `sponsors/new.tsx:73-93`,
`create-session-form.tsx:136-152`)

The `useState` flows instead use **validation-by-disabled-button**, with no explanation of *why*
the button is dead:

| Save button | Disabled when | Citation |
|---|---|---|
| Contact edit | first or last name blank | `participants/$id.tsx:639-643` |
| Record transition | no stage or no date | `participants/$id.tsx:1393-1397` |
| Add sacrament | no date, location, or minister | `participants/$id.tsx:1749-1754` |
| Edit sacrament | same | `participants/$id.tsx:1965-1970` |
| Add note | note text empty | `participants/$id.tsx:1065-1068` |
| Import | zero importable rows | `import-participants-modal.tsx:284` |

A greyed button with no message is a known dead end for non-technical users — the parish-volunteer
audience this app targets.

### 3.5 Keyboard behaviour

| Behaviour | Status | Evidence |
|---|---|---|
| Enter submits | Only in the three `<form>`-wrapped TanStack flows (`participants/new.tsx:100-106`) and login (`login.tsx:52`) | — |
| Enter submits inline edits | **No** — every inline editor is a `<div>` of inputs with `type="button"` save buttons (`participants/$id.tsx:508-657`, `:1286-1411`, `session-detail-content.tsx:374-400`) | — |
| Escape cancels an inline edit | **No** anywhere | — |
| Escape closes a modal | Radix modals yes; the nine hand-rolled overlays no (except partial handling at `reports.tsx:968`) | §2.2 |
| Autofocus on open | Only 3 places — custom rite input (`participants/$id.tsx:1363`), `settings/index.tsx:703`, `sponsors/$id.tsx:766` | — |
| Focus moves to the newly revealed form | **No** — opening the note/transition/sacrament forms leaves focus on the toggle button | `participants/$id.tsx:1014-1032` |
| Tab order excludes collapsed content | **No** — grid-rows disclosures keep collapsed inputs in the DOM and focusable | `participants/$id.tsx:1035-1041` |
| `inputMode` on numeric fields | Only `settings/index.tsx:1546`, `:1569` | — |
| `autoComplete` hints | Only `autoComplete="off"` on the address field (`address-autocomplete.tsx:187`). Name/email/phone fields have no `autocomplete` tokens, so browser and OS autofill do not assist | — |

### 3.6 Notable form components

- **`AddressAutocomplete`** (`components/address-autocomplete.tsx`) — Google Places, 300ms debounce
  (`:94`), 3-character minimum (`:54`), session tokens refreshed after each selection (`:118`),
  arrow-key + Enter + Escape navigation (`:126-151`), outside-click dismissal (`:154-165`).
  Selecting a suggestion back-fills city/state/ZIP through `form.setFieldValue`
  (`participants/new.tsx:278-291`). Behaviourally the most sophisticated control in the app.
  Degrades to a plain text input with placeholder "Enter address" when Places fails to load
  (`:185`) — a good silent fallback. Its ARIA is invalid; see §8.
- **`DatePicker`** (`ui/date-picker.tsx`) — a Popover + `react-day-picker` calendar, and the
  highest-friction control in the app.
  - **Calendar-only.** The trigger is a `<Button>` (`:30-40`), not an input; nothing can be typed.
  - **No year/month dropdowns.** `calendar.tsx:22` defaults `captionLayout` to `"label"` and the
    DatePicker never passes `"dropdown"` — so the year-select escape hatch that
    `calendar.tsx:72-83` is fully styled for is never enabled. Entering a date of birth means
    clicking the month chevron hundreds of times.
  - **`defaultMonth={selected}`** is `undefined` when empty (`:50`), so it opens on the current
    month — right for scheduling, wrong for birthdates.
  - **Cannot be labelled.** `DatePickerProps` is exactly `{ value, onChange, className }`
    (`:14-18`) — no `id`, `name`, `aria-label`, `required`, `disabled`, or min/max. A
    `<label htmlFor>` cannot be attached to it, and it cannot participate in native validation.
  - **No clear control**, so an accidentally-set date cannot be removed.
  - **Throws on malformed data.** `format(selected!, "PPP")` (`:39`) uses a non-null assertion; a
    stored value that is not `yyyy-MM-dd` yields `Invalid Date` and crashes the render.
  - Keyboard *inside* the calendar is good (arrows/Home/End/PageUp/PageDown from
    `react-day-picker`, plus an explicit focus call at `calendar.tsx:190-193`).
- **`Disclosure`** (`ui/disclosure.tsx`) — the `N filled` badge (`:44-48`) is the right answer to
  the classic "did I lose data in that collapsed section?" problem.
- **Notes as an append-only log** (`participants/$id.tsx:455-472`) — new notes are prepended into
  a single `notes` text column with a `[Author — Date, Time]` stamp and re-parsed for display
  (`:1129-1154`). It reads like a comment thread, but it is one string field: notes cannot be
  edited or deleted individually, and a user typing `[something]` on its own line will corrupt the
  parse.

---

## 4. Data-State UX

### 4.1 Global configuration

`new QueryClient()` is created with **no options at all** (`integrations/tanstack-query/root-provider.tsx:15`).
That means: `staleTime: 0` (refetch on every mount and window focus), `retry: 3` with exponential
backoff, `gcTime: 5min`, and **no global error handler**. On a weak church-basement connection,
every tab switch refires every query on the page, and every failure retries three times silently.

Only three queries override anything: `use-liturgical-calendar.ts:9` (`staleTime: Infinity`),
`index.tsx:90` (5min), and `use-walk-in.ts:55` (`refetchInterval: 30000` — the only polling in the app).

### 4.2 Coverage table

Legend: ✅ present · ⚠️ partial · ❌ missing.

| Screen | Loading | Empty | Error | Optimistic / pending |
|---|---|---|---|---|
| Dashboard `/` | ❌ — `loadingParticipants` is destructured (`index.tsx:71`) and **never used**; the page renders zeros and empty tables while loading | ✅ two distinct states: no sessions (`index.tsx:463-488`), no activity (`:615-629`) | ❌ | n/a |
| Participants list | ✅ spinner (`participants.tsx:670-674`) | ✅ **three** states: no participants at all (`:1053-1073`), cohort empty (`:939-960`), filters match nothing with a "Clear all filters" action (`:961-982`) | ❌ | ❌ |
| Participant detail | ✅ spinner (`participants/$id.tsx:116-122`) | ✅ per tab (`:1109-1123`, `:1516-1539`, `:1774-1796`, `:2078-2095`) | ⚠️ "Participant not found." plain text, no recovery link (`:124-130`) | ⚠️ `isPending` disables buttons only |
| Add participant | n/a | n/a | ❌ — a failed `mutateAsync` rejects inside `onSubmit` (`participants/new.tsx:70-95`); nothing catches it, so the user sees the spinner stop and **nothing else happen** | ✅ submit spinner (`:131-138`) |
| Sessions list | ✅ spinner (`sessions.tsx:167-171`) | ✅ two: no sessions (`:176-202`), no past sessions (`:302-316`) | ❌ | ❌ |
| Session detail (modal + page) | ✅ spinner (`session-detail-content.tsx:123-129`) | ✅ no active participants (`:508-520`) | ⚠️ "Session not found." (`:131-137`) | ⚠️ dirty-bar save spinner (`:304-308`) |
| Take attendance | ✅ spinner (`sessions/$id.attendance.tsx:111-117`) | ✅ with "Add Participant" CTA (`:171-191`) | ⚠️ "Session not found." (`:119-125`) | ❌ — local state until Save |
| Sponsors list | ✅ spinner (`sponsors.tsx:539-543`), no skeleton — content jumps | ✅ two: zero records with CTA (`:956-977`), filtered-to-zero with "Clear all filters" (`:840-861`) | ❌ **and it fails open** — both render branches are guarded by `sponsors && sponsors.length …` (`:546`, `:956`), so on error `sponsors` is `undefined`, **neither branch renders**, and the user gets a toolbar above a void with the header still reading "0 sponsors" (`:370-372`) | ❌ |
| Sponsor detail | ✅ (`sponsors/$id.tsx:152-158` — but inside a nested `<main>`) | ✅ three (`:522-525`, `:613-618`, `:769-772`) | ⚠️ conflated — network error, 500, and RLS denial all render "Sponsor not found." (`:160-168`) with **no retry and no back link**, inside a Sheet that has no close button | ❌ — four `mutateAsync` calls with no `try`/`catch` (`:92-101`, `:115-122`, `:128-145`, `:147-150`); on failure the editor stays open with no message and the rejection is unhandled |
| Reports | ⚠️ spinner gated only on participants+sponsors (`reports.tsx:255-261`); cohorts, stages, sponsors, and attendance have no loading flag, so the page paints zeros while they resolve | ⚠️ chart empty state is the best in the file (`:343-361`); **Stage Distribution renders an empty titled card** when both tracks are empty (`:667-693`); Export section has no empty treatment (`:705-796`) | ❌ **none** — a failed query renders as "0 sessions / 0% attendance" (`:288`, `:312`), indistinguishable from real zero data | ❌ — export buttons (`:722-792`, `:843-851`, `:885-893`) fire synchronously with no pending, disabled, or completion state |
| Settings | ⚠️ three skeletons (`:172`, `:290`, `:587`, `:843` via `LoadingPulse` at `:2092-2099`). **`useStages()` (`:105`) has no loading flag**, so during load `StagePipelines` renders the *false* empty state "No stages configured" (`:442-444`); `useParticipants()` (`:107`) likewise renders "0 participants" (`:544-545`, `:621-623`) | ✅ five (`:200`, `:443`, `:626-629`, `:726-730`, `:854`) — all text-only, **none offers a CTA** ("No team members yet" does not offer Invite) | ⚠️ **read errors missing entirely** — a failed `useParish` renders "Parish not found" (`:200`). Four *mutation* error states do exist (`:1291-1296`, `:1591-1595`, `:1746-1751`, `:1882-1887`), but `ParishSheet.handleSave` (`:1050-1061`), `handleAdd` (`:554-563`), `handleActivate` (`:565-568`), and `handleClearData` (`:1956-1973`, which never inspects the Supabase `error` field on any of seven calls) are all unguarded | ⚠️ pending states are thorough (`:708`, `:1085`, `:1278`, `:1733`, `:1869`, `:2046`) but **"Set Active" (`:652`) disables with no spinner** — nothing visibly happens on tap; the cohort delete loops participant deletes serially (`:577-579`) behind a bare spinner with no progress count |
| Auth callback | ✅ spinner (`auth/callback.tsx:138-142`) | n/a | ✅ real dead-end recovery with a "Go to Login" button (`:145-160`) | ✅ inputs and submit all disable while saving (`:181`, `:197`, `:222`, `:238-242`) — **but there is no success confirmation**: `:105-106` signs the user out and redirects to `/login` with no toast and no `?setup=complete`, so a successful setup is indistinguishable from a failure that bounced them |
| Import modal | ✅ parse spinner (`import-participants-modal.tsx:366-370`) + progress bar (`:603-608`) | n/a | ✅ **best in app** — per-row error list (`:630-643`), skipped count (`:623-628`), success count (`:612-621`) | ✅ live `n of m` counter (`:600`) |
| Login | ✅ (`login.tsx:96-98`) | n/a | ✅ inline error banner (`login.tsx:53-57`) | ✅ |
| **Kiosk** | ✅ full-screen spinner (`kiosk:188-194`) | ⚠️ search-miss state with walk-in CTA (`:495-517`); **no state for an empty roster** | ❌ **none** — see §7.10 | ⚠️ local `checkedIn` set, no rollback |

### 4.3 What is missing, stated bluntly

- **Zero error UI for reads.** `grep -rn "isError" src/` returns nothing. Not one query result is
  checked for failure. If Supabase is unreachable, every list renders its *empty state* — the
  parish director sees "No participants yet — Get started by adding your first OCIA participant"
  when in fact the network is down. That is actively misleading, and it invites a director to
  re-enter data that already exists. On the sponsors list it is worse still: neither the data
  branch nor the empty branch renders (`sponsors.tsx:546`, `:956`), producing a silent blank region
  under a header that reads "0 sponsors".
- **Zero error boundaries.** No `errorComponent`, no `notFoundComponent`, no `pendingComponent` on
  any route; no React `ErrorBoundary` anywhere. A render-time throw white-screens the app.
- **Zero skeletons.** Every loading state is a centred `Loader2` spinner. On a list route the
  spinner replaces the whole content region, so the page jumps.
- **Zero success feedback.** See §5.
- **`.single()` throws on missing rows** (`use-sessions.ts:41`, `use-participants.ts:42`) rather
  than returning `null`, converting "not found" into "query error" — which, because nothing handles
  errors, becomes a silent undefined.

---

## 5. Feedback & Optimistic Updates

### 5.1 There is no notification system

`grep -rn "toast\|sonner\|Toaster\|notification" src/` returns **zero results**. There is no
toast, snackbar, banner queue, or `aria-live` region anywhere in the application.

The consequence is that every mutation succeeds *silently*. Concretely:

| Action | What the user sees on success |
|---|---|
| Toggle "Initial Interview" (`participants/$id.tsx:938-946`) | The switch moves. Nothing confirms it saved. |
| Change an attendance status in the history list (`participants/$id.tsx:2137-2168`) | The select value changes. Nothing confirms it saved. |
| Approve a pending walk-in (`participants/$id.tsx:179-192`) | The status badge eventually changes after a refetch round-trip. |
| Save session details (`session-detail-content.tsx:99-106`) | The dirty bar disappears. |
| Delete a participant (`participants/$id.tsx:111-114`) | Navigation to `/participants`. |
| Export a roster (`participants.tsx:1127-1133`) | Nothing for 1–3s (ExcelJS is dynamically imported at `lib/export.ts:25`), then a file downloads. |

And on **failure**, the user sees exactly the same thing: nothing. `updateParticipant.mutate(...)`
at `participants/$id.tsx:940-945` has no `onError`; the switch stays flipped, the write is lost,
and the truth only reappears on the next refetch.

### 5.2 Mutation patterns

All 20+ mutations follow one shape: `mutationFn` → `onSuccess` → `invalidateQueries`. There is
**no `onMutate`, no `cancelQueries`, no rollback, and no `onError`** anywhere in `src/hooks/`.

Invalidation is broad — `useUpdateParticipant.onSuccess` invalidates `["participants", id]`,
`["participants"]`, conditionally `["participants","sponsor"]` and `["pending-count"]`
(`use-participants.ts:222-240`). Because `["participants"]` is a prefix of every participant
query key, a single field edit refetches the whole roster.

### 5.3 The one "optimistic" update is broken

```ts
onSuccess: (newSponsor) => {
    queryClient.setQueryData<Sponsor[]>(["sponsors"], (old) => [
        ...(old ?? []),
        newSponsor,
    ])
},
```
— `use-sponsors.ts:68-73`

Three problems: (1) it runs in `onSuccess`, so it is not optimistic — it is a manual cache write
after the round-trip; (2) the list actually reads from `["sponsors", { cohortId }]`
(`use-sponsors.ts:7`), so this write lands on a key nothing subscribes to; (3) because it replaces
the usual `invalidateQueries`, **the sponsor list is never invalidated after a create** and a newly
added sponsor may not appear until a refetch is triggered by something else.

### 5.4 Attendance: local-state optimism with no safety net

Attendance is the app's highest-frequency mutation and the one with the weakest guarantees.

`useUpdateAttendance` (`use-sessions.ts:159-200`) implements "upsert" as **DELETE-then-INSERT**:

```ts
const { error: deleteError } = await supabase
    .from("attendance").delete().eq("session_id", sessionId)
if (deleteError) throw deleteError

if (records.length > 0) {
    const { error: insertError } = await supabase.from("attendance").insert(...)
    if (insertError) throw insertError
}
```

There is no transaction. If the network drops between the delete and the insert — the exact
failure mode of a church-basement tablet — **every attendance record for that session is
destroyed**, and because nothing handles `onError`, nobody is told.

In the kiosk this fires on **every individual check-in** (`kiosk:149`), so the destructive window
is re-opened once per participant. See §7.7 for the compounding walk-in bug.

The three attendance surfaces also disagree about when they write:

| Surface | Write timing | Rollback |
|---|---|---|
| Kiosk | Immediately, per check-in, fire-and-forget (`kiosk:133-152`) | None — `checkedIn` is already set and the success screen already shown |
| Take Attendance page | Explicit Save (`sessions/$id.attendance.tsx:93-109`) | n/a |
| Session detail tab | Explicit Save via dirty bar (`session-detail-content.tsx:477-493`) | n/a |

---

## 6. Touch & Mobile UX

### 6.1 Two target-size regimes

The kiosk was designed for fingers. The admin app was designed for a mouse.

| Kiosk control | Size | Citation |
|---|---|---|
| Search field | `h-14` (56px) | `kiosk:443` |
| Sort / view toggles | `h-14` (56px) | `kiosk:460`, `:464` |
| Participant grid card | `h-44` (176px) | `kiosk:626` |
| Participant list row | `py-3` + `h-12` avatar (≈72px) | `kiosk:545` |
| PIN keypad key | `h-16` (64px) | `kiosk:1222` |
| Confirm / Register buttons | `py-4` (≈60px) | `kiosk:798`, `:1046` |
| Walk-in FAB | `h-14 w-14` (56px) | `kiosk:424` |

| Admin control | Size | Citation |
|---|---|---|
| Filter dropdown trigger | `py-2` ≈ 36px | `participants.tsx:482`, `:527`, `:555` |
| View-mode toggle | `px-2.5 py-1.5` ≈ 30px | `participants.tsx:616` |
| Calendar view toggle | `p-1.5` ≈ 28px | `sessions.tsx:232`, `:243` |
| Row chevron link | `p-1` ≈ 24px | `participants.tsx:378` |
| Pagination Prev/Next | `py-1.5` ≈ 30px | `participants.tsx:1029`, `:1042` |
| Sacrament edit/delete | `p-1.5` ≈ 26px | `participants/$id.tsx:2016`, `:2024` |
| Inline "Edit" pencil | `px-2.5 py-1.5` ≈ 28px | `participants/$id.tsx:500`, `:705`; `sponsors/$id.tsx:279`, `:403` |
| Settings section Edit / Invite | `px-3 py-1.5 text-xs` ≈ 26px | `settings/index.tsx:164`, `:214`, `:252`, `:279` |
| Settings "Set Active" | `px-2.5 py-1` ≈ **24px** | `settings/index.tsx:649-656` |
| Sponsors "Clear all" | `px-2 py-1 text-xs` ≈ **24px** | `sponsors.tsx:529` |
| Sponsors unassign X | `p-1` + 14px icon ≈ **22px** | `sponsors/$id.tsx:712` |
| Import review checkbox | `h-3.5 w-3.5` = **14px** | `import-sponsors-modal.tsx:530` |
| Settings PIN eye toggles | icon only, **zero padding** ≈ 14-16px | `settings/index.tsx:407`, `:1556`, `:1579` |
| Sheet / Dialog close X | icon only, no padding ≈ **16px** | `sheet.tsx:76`, `dialog.tsx:71` |
| `Switch` (default / sm) | `h-[1.15rem]` ≈ **18px** / `h-3.5` = **14px** | `ui/switch.tsx:18` |
| `Slider` thumb | `size-4` = **16px** | `ui/slider.tsx:56` |
| `Calendar` day cell | `--cell-size: 8` = **32px** | `ui/calendar.tsx:36` |
| `Button` (default / xs / sm / lg / icon) | 36 / **24** / 32 / 40 / 36px | `ui/button.tsx:24-31` |
| `Select` trigger (default / sm) | 36 / 32px | `ui/select.tsx:38` |
| `SelectItem`, `DropdownMenuItem` | `py-1.5` ≈ 32px | `ui/select.tsx:113`, `ui/dropdown-menu.tsx:75`, `:93` |

**Not one variant in the design system reaches 44×44px.** The largest is `Button size="lg"` at
40px. WCAG 2.2 SC 2.5.8 sets a 24×24px floor, which several controls above (`Set Active`,
`Clear all`, unassign X, `Button size="xs"`, the import checkbox, the PIN eye toggles, and both
`Switch` sizes) also fail.

The `Switch` at 18px is the most consequential: it is what a catechist taps to record that a
baptismal certificate is on file (`participants/$id.tsx:938`, `:957`, `:980`) and whether a sponsor
is a parish member (`sponsors/$id.tsx:417-420`). The `Calendar` day cell at 32px is the second:
it is the *only* way to enter any date in the application (§3.6).

### 6.2 The alphabet scrubber

`kiosk:695-754` implements an iOS-style index scrubber:

```tsx
onPointerDown={(e) => {
    e.preventDefault()
    const el = document.elementFromPoint(e.clientX, e.clientY)
    const letter = el?.getAttribute("data-letter")
    if (letter) scrollToLetter(letter)
}}
onPointerMove={(e) => {
    if (e.buttons === 0) return
    …
}}
```

What is good:
- Hit-testing via `document.elementFromPoint` on the container means a drag keeps working even as
  the finger crosses child boundaries.
- `e.buttons === 0` (`:707`) correctly ignores hover-move on a mouse.
- Letters with no participants are collapsed into small dots (`kiosk:718-752`), so the rail shows
  only reachable sections — a genuinely nice touch.
- `scrollToLetter` (`:119-130`) special-cases a target inside the first row and scrolls to the top
  instead, avoiding the classic "first letter won't scroll" bug.

What is wrong:
- **No `setPointerCapture`.** If the finger drifts off the 40px rail, `elementFromPoint` returns a
  card and the drag silently stops. On a 10" tablet held one-handed this happens constantly.
- **No `touch-action: none`** on the rail, so the browser may claim the gesture as a page scroll
  before `pointermove` fires.
- **Targets are far under minimum.** The rail is `w-10 md:w-12` (40/48px) and the letters are
  `flex-1` inside `justify-evenly`; with 26 letters in ~700px of height each letter occupies
  ~27px. Combined with a 40px width, individual letters are ~27×40px.
- **No live feedback during the drag** — no magnified letter bubble, no haptic. `active:scale-110
  active:text-gold` (`:739`) only fires on the pressed element, which during a drag is often not
  the one under the finger.
- **Keyboard/AT inaccessible** — each letter is a `<button>` with no accessible name beyond its
  single character and no indication that it is a navigation control.

### 6.3 Virtual keyboard handling

`src/hooks/use-virtual-keyboard.ts` reads the Visual Viewport API, subtracts `visualViewport.height`
from `window.innerHeight`, and ignores deltas under a 100px threshold (`:19-20`) so browser
chrome show/hide does not register as a keyboard.

Two consumers, two strategies:

1. **Kiosk list** shrinks the container: `height: calc(100dvh - ${keyboardHeight}px)`
   (`kiosk:348`) with a `transition-[height] duration-200` (`:347`). The list keeps scrolling
   inside the reduced viewport.
2. **Kiosk walk-in form** translates the card upward by the measured overlap
   (`kiosk:947-956`): it measures `cardRect.bottom - keyboardTop + 24` and applies a
   `translateY`. This is the more delicate of the two and it works, but it recomputes only when
   `keyboardHeight` changes — not when the focused field changes — so tabbing between fields
   inside an already-open keyboard does not re-scroll.

`isKeyboardOpen` is returned by the hook (`:31`) and destructured at `kiosk:929` but never used.

### 6.4 Responsive transformations

| Transformation | Implementation |
|---|---|
| **Table → cards** | Participants renders a `hidden md:block` `<table>` (`participants.tsx:684`) and a `flex md:hidden` card list (`:764`) from the same `table.getRowModel()`. Sponsors mirrors it. Correct approach — one data model, two presentations |
| **Sidebar → tab bar** | `lg:flex` rail (`Header.tsx:99`) / `lg:hidden` pill (`Header.tsx:295`) |
| **Calendar cell density** | Session topics are `hidden sm:block` (`session-calendar-cell.tsx:110`); on mobile the cell degrades to coloured dots (`:123-135`) |
| **Sheet width** | Overridden from the `w-3/4 sm:max-w-sm` default to `w-[90vw] sm:w-[80vw] sm:max-w-5xl` for detail, `sm:max-w-2xl` for create (`participants.tsx:1089`) |
| **Header actions** | `flex-col gap-4 sm:flex-row` (`participants.tsx:413`) |
| **Kiosk grid** | `grid-cols-[repeat(auto-fill,minmax(180px,1fr))]` (`kiosk:609`) — fluid, no breakpoints |

### 6.5 Gesture and pointer notes

- `select-none` is applied to every kiosk surface (`kiosk:347`, `:775`, `:840`, `:959`, `:1084`,
  `:1177`) to prevent text-selection callouts during taps. Correct for kiosk.
- No `-webkit-tap-highlight-color` reset anywhere, so iOS draws its default grey flash over the
  carefully designed `active:scale-[0.97]` press states.
- No swipe gestures anywhere — the Sheet is dismissed by Escape or overlay tap only, and Radix's
  Dialog-based Sheet has no drag-to-dismiss.
- No pull-to-refresh and no manual refresh control; with `staleTime: 0` the app relies entirely on
  window-focus refetching, which does not fire on a kiosk tablet that never loses focus.
- `import-participants-modal.tsx:355-365` drag-and-drop is desktop-only by nature; the same `div`
  doubles as the click-to-browse target, which is fine functionally but see §8.

---

## 7. Kiosk Mode — Deep Dive

`src/routes/kiosk/$sessionId.tsx` (1,262 lines) is the highest-stakes surface in the product: it
is used **unsupervised, by untrained members of the public, on a shared tablet, unauthenticated**
(`__root.tsx:107` lists `/kiosk` as public).

### 7.1 State machine

```ts
type KioskScreen =
    | { type: "pin-enter" }
    | { type: "list" }
    | { type: "confirm"; participant: Participant }
    | { type: "update-info"; participant: Participant }
    | { type: "success"; participant: Participant }
    | { type: "walk-in" }
    | { type: "walk-in-success"; name: string }
    | { type: "pin-exit" }
```
— `kiosk:29-37`

A discriminated union with the payload attached to the state is the right model, and each screen
is dispatched by an early `return` (`kiosk:201-340`). The union is exhaustive and readable. This
is the strongest architectural decision in the file.

```mermaid
stateDiagram-v2
    [*] --> pin_enter
    pin_enter --> list: correct PIN
    pin_enter --> exit_sessions: Cancel
    list --> confirm: tap participant card
    list --> walk_in: tap Walk-In (4 entry points)
    list --> pin_exit: tap Exit
    confirm --> success: "Check Me In"
    confirm --> list: "Not Me"
    confirm --> update_info: "Update Info"
    update_info --> success: "Save & Check In"
    update_info --> confirm: Back
    walk_in --> walk_in_success: Register
    walk_in --> list: Back
    success --> list: tap anywhere OR auto-reset
    walk_in_success --> list: tap anywhere OR auto-reset
    pin_exit --> exit_sessions: correct PIN
    pin_exit --> list: Cancel
    exit_sessions: navigate /sessions
```

### 7.2 Entry & the PIN gate

- Entry points: dashboard "Start Check-In" (`index.tsx:290-309`), the upcoming-session banner
  (`upcoming-session-banner.tsx:156-178`), and the today card (`session-card.tsx:99-106`).
- On mount the screen is `{ type: "pin-enter" }` (`kiosk:61`) — the kiosk is PIN-gated *in* as
  well as *out*.
- `PinOverlay` (`kiosk:1137-1262`): a 3×4 numeric pad, `h-16` keys, dot indicators sized to the
  PIN length (`:1154`, `:1194`). Auto-submits on the final digit (`:1159-1168`) — correct for a
  kiosk, no Enter key needed. On failure it clears the PIN and sets an error (`:1163-1164`).
- PIN and idle timeout come from the parish record (`kiosk:58-59`) with fallbacks of `"1234"` and
  `5000ms`.

Problems:

1. **The PIN is compared in the browser.** `kioskPin` is fetched from `parishes` via an
   unauthenticated query (`use-parish.ts:5-19`) and compared client-side (`kiosk:1160`). The exit
   PIN is readable in DevTools and in the network response. It is a speed bump, not a lock.
2. **The fallback PIN is `"1234"`** (`kiosk:58`). If the parish row has no `kiosk_pin`, every
   kiosk in the world opens with `1234`.
3. **The demo PIN is printed on screen** (`kiosk:1252-1258`), gated on the cohort being literally
   named "demo" (`kiosk:199`). A production cohort accidentally named `Demo` prints its own PIN.
4. **Browser Back bypasses the exit PIN entirely.** All kiosk screens are React state, not routes,
   so the tablet's Back gesture/button navigates out of `/kiosk/$sessionId` to whatever preceded
   it — typically the authenticated `/sessions` page. The PIN exit gate protects one of two exits.
5. **No idle timeout on the list screen.** Auto-reset only exists on the two success screens
   (`kiosk:155-162`). A participant who opens the walk-in form and walks away leaves a
   half-completed form with a previous person's data on a shared tablet indefinitely.
6. **No attract/idle screen.** The kiosk sits on the participant list forever. There is no
   "Tap to check in" state, no screensaver, and no burn-in mitigation.

### 7.3 Search & selection

- **Search** (`kiosk:437-444`): a single `h-14` field with a magnifier and a clear button that
  appears only when non-empty (`:445-453`). Filtering is fuzzy via
  `rankItem(name, search).passed` (`:102-106`), so "jonh smth" still matches — the right choice
  for a phone keyboard.
- **Deliberately not auto-focused.** `kiosk:164-169` blurs the search field on return to the list,
  with the comment *"don't auto-focus to avoid tablet keyboard"*. Correct: a keyboard covering
  half the roster on arrival would be worse than a tap.
- **Sort toggle** (`:455-463`) flips first/last name and re-labels itself with the *current* mode
  ("Last Name") rather than the action ("Sort by first name") — ambiguous.
- **View toggle** grid/list (`:464-479`), not persisted (`:64`), so it resets on every reload.
- **Alphabet index** — §6.2.
- **Letter grouping**: list view renders real section headers (`:523-530`); grid view instead
  stamps a tiny 20px badge on the first card of each letter (`:633-637`). Two different grouping
  metaphors for the same data.
- **Already-checked-in participants are `disabled`** (`:538`, `:619`) and re-skinned emerald with
  a check glyph (`:546-556`) and a "Checked in" label (`:569-573`). Clear, and it prevents
  duplicate check-ins — but a genuine mis-tap ("that's not me, I checked in the wrong person")
  has **no undo path from the kiosk**.

### 7.4 Confirm screen

`ConfirmScreen` (`kiosk:763-823`): a large initials avatar, the full name at `text-3xl`, and the
question "Is this you?" with three actions — **Check Me In** (primary, gold, full width),
**Not Me**, and **Update Info**. Confirming identity before writing is the right call for a
shared device.

Two issues: **Check Me In has no `disabled` state** (`:795-801`), so a double-tap fires
`handleCheckIn` twice and triggers two DELETE+INSERT cycles (§5.4); and **"Update Info" is a
trap** — see §7.5.

### 7.5 "Update Info" does not update anything

```tsx
<WalkInScreen
    title="Update Info"
    submitLabel="Save & Check In"
    initialValues={{ …screen.participant }}
    onRegister={async () => {
        handleCheckIn(screen.participant)
    }}
    …
/>
```
— `kiosk:316-340`

The `onRegister` callback **ignores its arguments entirely** and simply checks the participant in.
A participant who corrects a misspelled surname or adds an email address is shown "Save & Check
In", taps it, sees the success screen — and their edits are discarded. This is worse than not
offering the affordance: it silently teaches the participant that their correction was recorded.

### 7.6 Walk-in registration

`WalkInScreen` (`kiosk:907-1067`) — four entry points: the masthead CTA (`:408-427`), a dashed
card at the end of the grid (`:672-688`), a dashed row at the end of the list (`:582-593`), and
the no-results state (`:508-515`). Excellent discoverability.

The form asks for first name, last name, optional email, and a three-way type choice rendered as
pills with plain-language hints — "Catechumen / Not yet baptized", "Candidate / Baptized
non-Catholic", "Confirmation / Baptized Catholic" (`kiosk:901-905`). Asking a walk-in to
self-classify their canonical status is a real design problem and the hints are a good answer to it.

Submission (`kiosk:252-271`) does three things in sequence:

```tsx
const newParticipant = await registerWalkIn.mutateAsync({ … })   // status: "pending"
await supabase.from("attendance").insert({                        // direct write, no hook
    session_id: sessionId,
    participant_id: newParticipant.id,
    status: "present",
})
setCheckedIn((prev) => new Set(prev).add(newParticipant.id))
setScreen({ type: "walk-in-success", name: firstName })
```

Problems:

1. **Non-atomic.** If the attendance insert fails, the participant exists but is not checked in,
   and the success screen shows anyway.
2. **The `await` chain has no `try`.** `WalkInScreen.handleSubmit` (`kiosk:931-942`) wraps its own
   `onRegister` call in `try/catch`, so a rejection does surface as "Something went wrong. Please
   try again." — but by then a participant row may already exist, so retrying creates a duplicate.
3. **It bypasses the query layer** by calling `supabase` directly (`kiosk:264-268`) instead of a
   hook, so `["sessions", sessionId, "attendance"]` is never invalidated.
4. **Silent no-op on missing prerequisites**: `if (!session?.parishId || !inquiryStage || !activeCohort) return`
   (`kiosk:253`). If `stages` has not loaded, the Register button appears to do nothing at all.
5. The success message — "A team member will follow up with you" (`kiosk:1113`) — sets the right
   expectation, and the walk-in lands as `status: "pending"` (`use-walk-in.ts:23`), which drives
   the sidebar badge (`Header.tsx:166`) and the review banner (`participants.tsx:436-463`). The
   *follow-up loop is genuinely well designed.*

### 7.7 The walk-in data-loss bug

This is the most serious defect found.

```tsx
const allActive = (participants ?? []).filter((p) => p.status === "active")
const records = allActive.map((p) => ({
    participantId: p.id,
    status: newCheckedIn.has(p.id) ? "present" : "unmarked",
}))
updateAttendance.mutate({ sessionId, records })
```
— `kiosk:140-149`

`handleCheckIn` rebuilds the *entire* attendance set from participants whose status is `"active"`.
A walk-in registered moments earlier has status `"pending"` (`use-walk-in.ts:23`), so they are
**excluded from `records`**. `useUpdateAttendance` then deletes every attendance row for the
session and re-inserts only `records` (`use-sessions.ts:172-190`).

**Net effect: the next participant to check in erases the walk-in's attendance record.** The
walk-in still exists as a pending participant, but their presence at the session they physically
attended is gone.

Note also that `activeParticipants` (`kiosk:83-91`) deliberately *includes* pending participants
who are in `checkedIn`, so the walk-in remains visible in the roster and in the `n / m` counter —
the UI shows them as checked in while the database no longer records it.

### 7.8 Success screen & auto-reset

`SuccessScreen` (`kiosk:828-894`) is the best-executed moment in the product: a spring-scaled
check mark (`kiosk-check-in`, `styles.css:498-500`), two staggered expanding pulse rings
(`:849-856`), a delayed fade-in of "Welcome, {firstName}!" (`:865-875`), and a countdown bar whose
CSS animation duration is bound to the configured timeout (`:880-885`, `styles.css:493-496`). It
ends with "Tap anywhere to continue" and the whole screen is tappable.

- Auto-reset: `setTimeout(…, autoResetMs)` (`kiosk:155-162`), default 5000ms, parish-configurable.
- The reset clears `search` as well as the screen (`kiosk:158-159`) — important on a shared device.
- **The countdown bar and the timer are independent.** The bar is a CSS animation; the reset is a
  JS timeout. They will drift, and if the tab is backgrounded the CSS animation pauses while the
  timeout does not.
- **The whole screen is a `<button>`** (`kiosk:838-842`) wrapping headings and paragraphs. See §8.
- `WalkInSuccessScreen` (`kiosk:1072-1132`) mirrors it in gold/amber.

### 7.9 What happens when a participant is not found

The no-results state (`kiosk:495-517`) is well written: it asks *"Can't find your name?"*, echoes
the query — `No results for "{search}"` — and offers a large dashed Walk-In Registration button.
This is exactly right.

But it only triggers when `search.length > 0` (`:493`). If the roster itself is empty — because
the session has no cohort, or the cohort name does not match any `cohort_year`, or the participants
query **failed** — the user sees a bare grid containing nothing but the Walk-In card, with no
explanation. Every participant would then register as a walk-in, corrupting the roster.

### 7.10 Kiosk failure modes

| Scenario | Current behaviour | Citation |
|---|---|---|
| Bad `sessionId` in URL | `useSession` throws (`.single()`); nothing handles it; loading ends and the list renders with the title fallback `"Check-In"` and an empty roster | `use-sessions.ts:41`, `kiosk:383` |
| Participants query fails | Empty roster, no message, walk-in card only | `kiosk:48-49` |
| Attendance write fails | Success screen already shown; check-in silently lost | `kiosk:137`, `:149` |
| Network drops mid-session | No detection, no queue, no retry surface (React Query retries 3× silently then gives up) | `root-provider.tsx:15` |
| Tablet reloaded mid-session | `checkedIn` is rebuilt from server attendance (`kiosk:72-81`) — this part is correct — but the PIN gate re-appears, so an unattended tablet locks itself out until a volunteer returns | `kiosk:61` |
| Two tablets on the same session | Each holds its own `checkedIn` set and each writes DELETE+INSERT of *its own* view; the second tablet erases the first's check-ins | `use-sessions.ts:172-190` |

---

## 8. Accessibility Audit

Baseline counts across `src/routes/**` and `src/components/**`:

| Metric | Count |
|---|---|
| `aria-label` attributes in the entire app | **2** (`session-calendar.tsx:95`, `:103`) |
| Other `aria-*` attributes written by hand | **4** — `aria-expanded` (`ui/disclosure.tsx:31`), `role="option"`/`aria-selected` (`address-autocomplete.tsx:197-198`), `role="dialog"` (`reports.tsx:964`) |
| `aria-*` / `role=` in `settings/index.tsx` (2,107 lines) | **0** |
| `<label>` elements | 67 |
| `<label htmlFor>` (associated) | **5** (`login.tsx:60`, `:77`; `auth/callback.tsx:172`, `:187`, `:212`) |
| `aria-live` regions | 0 |
| Hand-rolled `fixed inset-0 z-50` modals | 9 |
| Routes with an error boundary | 0 |
| `prefers-reduced-motion` rules | 0 |
| Custom `focus-visible` styles outside `components/ui/` | 0 |
| Design-system variants meeting 44×44px | **0** |

### 8.1 Prioritized findings

| # | Sev | Issue | Evidence | Fix |
|---|---|---|---|---|
| A1 | **Critical** | **62 of 67 `<label>`s are not associated with their input.** Screen readers announce the fields as unlabelled; clicking the label does not focus the input; the tap target is not extended. One 14-line component causes a fifth of it: the shared `Field` wrapper renders `<label className="…">{label}</label>` with **no `htmlFor`** and does not wrap its control, silently unlabelling every input across all five settings panes | `settings/index.tsx:2077-2090` (the `Field` component) and its consumers `:1099`, `:1120`, `:1129`, `:1137`, `:1146`, `:1544`, `:1567`, `:1602`, `:1753`, `:1768`, `:1779`, `:1889`, `:1898`, `:1907`; also `participants/new.tsx:167-180` (+14 in that file), `participants/$id.tsx:512-522` (+29), `sponsors/$id.tsx:291`, `:304`, `:319`, `:332`, `:423`, `sponsors/new.tsx:121-133`, `create-session-form.tsx:61-67`, `session-detail-content.tsx:377-383` | Route every field through `ui/label.tsx` + `ui/input.tsx` with `useId()`, or wrap the input inside the `<label>`. Fixing `Field` alone closes 14 of them |
| A1b | **Critical** | **Two inputs have no label element at all** — only a placeholder: the cohort-name field and the stage-rename field. A screen reader announces "edit field" with a value and no name | `settings/index.tsx:693-704` (`:697` placeholder), `:1423-1430` | Add associated labels; keep the placeholder as a hint only |
| A2 | **Critical** | **Nine hand-rolled modals have no focus trap, no Escape handler, no `aria-modal`, no focus return, and no background inert.** Keyboard users tab straight out of a delete confirmation into the page behind it | `participants/$id.tsx:246-291`, `sponsors/$id.tsx:214`, `settings/index.tsx:736`, `:938`, `:1338`, `:1998`, `import-participants-modal.tsx:200`, `import-sponsors-modal.tsx:195`, `reports.tsx:963` (partial — has `role="dialog"` at `:964`) | Replace all nine with `ui/dialog.tsx`, which already does this correctly (`dialog.tsx:57-79`) |
| A3 | **Critical** | **Icon-only buttons have no accessible name** — roughly 25 controls announce as "button". Several destroy data. `title=` is used in a handful of places (`participants/$id.tsx:2017`, `settings/index.tsx:910`, `:922`, `sponsors/$id.tsx:713`) but it is not a reliable accessible name and **never appears on touch devices at all** | **No name whatsoever:** `sponsors/$id.tsx:195-201` (delete sponsor), `participants/$id.tsx:228-234` (delete participant), `settings/index.tsx:657-669` (delete cohort year — cascades participants), `:1444-1450` (delete stage), `:407-413` + `:1556-1562` + `:1579-1589` (PIN reveal eye toggles, also no `aria-pressed`), `reports.tsx:993-999` (modal close), `kiosk:1242-1248` (PIN backspace), `kiosk:445-453` (clear search), `sponsors.tsx:478-491` (view-mode toggles, also no `aria-pressed`), `import-sponsors-modal.tsx:205-211` + `import-participants-modal.tsx:209-215` (close), `auth/callback.tsx:202-208` + `:227-233` (password reveal), `session-detail-content.tsx:158-166` (modal close). **`title` only:** `participants/$id.tsx:2013-2028`, `settings/index.tsx:904-926`, `sponsors/$id.tsx:709-716` | Add `aria-label` (or `<span className="sr-only">`) to every icon-only control; add `aria-pressed` to the five toggles |
| A4 | **Critical** | **The kiosk success screen is a `<button>` containing an `<h*>`, paragraphs, and a progress bar.** A screen reader concatenates the entire screen into one control name; the participant's name is not announced as a heading | `kiosk:838-842`, `kiosk:1082-1086` | Make the card a `<div role="status" aria-live="polite">` and add a separate full-bleed "Continue" button, or an invisible overlay button with `aria-label="Continue"` |
| A5 | **High** | **No `aria-live` region anywhere.** Nothing is announced when a check-in succeeds, a PIN is rejected, a filter changes the result count, an import finishes, or a save completes | app-wide; e.g. `kiosk:1208-1212` (PIN error), `import-participants-modal.tsx:612-621`, `participants.tsx:419` (result count) | Add a polite live region to the app shell; announce mutation outcomes and result counts |
| A6 | **High** | **Tab bars are not tab bars.** Four plain buttons with no `role="tablist"`/`role="tab"`, no `aria-selected`, no `aria-controls`, and no arrow-key navigation | `participants/$id.tsx:294-309`, `session-detail-content.tsx:242-265` | Use Radix Tabs, or add the roles + roving tabindex |
| A7 | **High** | **`prefers-reduced-motion` is not honoured anywhere** — zero occurrences repo-wide, against ~20 distinct motion effects. `kiosk-pulse-ring` runs **infinitely** on a public-terminal success screen (`styles.css:506-508`); `animate-pill-in` is a 0.5s overshoot spring (`styles.css:363-376`); `animate-fade-up` uses `both` fill with stagger delays to 0.25s (`styles.css:346-353`), so content starts at `opacity: 0`. **Two rules use `!important`** (`styles.css:445`, `:448` — the `sheet-slide` override), so a reduced-motion rule cannot neutralise them without `!important` of its own. There is also a JS-timed 450ms animation that ignores the preference entirely (`sponsors.tsx:239-242`) | `styles.css:313-531`, `kiosk:849-856`, `Header.tsx:295`, `sponsors.tsx:497-501`, `:516` | Add a global `@media (prefers-reduced-motion: reduce)` block using `!important`, and gate the pill-exit `setTimeout` on `matchMedia` |
| A8 | **High** | **`focus-visible` styling never reaches the product.** The ring styles live in `ui/button.tsx:8` and `ui/input.tsx:12`, which no application file imports; the hand-rolled controls style only `hover:` and `active:`. **`sponsors.tsx` (1,042 lines) and `sponsors/$id.tsx` (805 lines) contain not one `focus-visible`, `focus:`, or `outline` declaration between them** — an entirely hover-blind interaction layer. Three places actively remove the UA fallback with `focus:outline-none` (`auth/callback.tsx:183`, `:200`, `:225`) | verified: `ui/button`, `ui/input`, `ui/label`, `ui/textarea` have 0 non-`ui/` importers; the only global fallback is `outline-ring/50` at `styles.css:189`, which sets colour but no width or offset | Adopt the primitives, or add a global `:focus-visible` outline with explicit width/offset in `styles.css` |
| A8b | **Medium** | **The two shipped dialog primitives use `focus:` rather than `focus-visible:`**, so their close buttons show a ring on mouse click, and both add `focus:outline-hidden` removing the fallback | `dialog.tsx:71`, `sheet.tsx:76` | Switch to `focus-visible:` |
| A9 | **High** | **Invalid ARIA on the address combobox.** `role="option"` on `<li>` with no ancestor `role="listbox"`; the input has no `role="combobox"`, `aria-expanded`, `aria-controls`, or `aria-activedescendant`, so the highlighted suggestion is never announced | `address-autocomplete.tsx:190-221`, `:176-188` | Complete the combobox pattern or swap to a Radix/Downshift primitive |
| A10 | **High** | **Touch targets below 44px throughout the admin app**, including the `Switch` used for sacramental requirements at ~18px | `ui/switch.tsx:18`, `participants.tsx:378`, `:482`, `:616`, `:1029`; `sessions.tsx:232`; `participants/$id.tsx:500`, `:2016`, `:2024`; `ui/button.tsx:24` (`h-9`) | Raise the default `Button`/`Select`/`Switch` sizes, or add a `@media (pointer: coarse)` block that pads interactive elements |
| A11 | **High** | **Kiosk alphabet rail is inaccessible and undersized** — ~27×40px per letter, no accessible name, keyboard-only users get 26 single-character buttons with no context | `kiosk:695-754`, `:734-742` | Wrap in `<nav aria-label="Jump to letter">`, give each button `aria-label="Jump to {letter}"`, widen to ≥44px, add `setPointerCapture` and `touch-action: none` |
| A12 | **Medium** | **Form errors are not programmatically linked to their fields** — no `aria-describedby`, no `aria-invalid`, no `role="alert"` | `participants/new.tsx:181-185`, `:214-218`; `sponsors/new.tsx:135-143`; `create-session-form.tsx:68-72`; `kiosk:1037-1039` | Add `aria-invalid` + `aria-describedby` pointing at the message; give the message `role="alert"` |
| A13 | **Medium** | **Required fields are marked only by a `*` in label text** — and in the kiosk walk-in form the `*` is inside the *placeholder*, so it vanishes on input | `participants/new.tsx:168`, `:200`; `kiosk:985`, `:993` | Add `required` + `aria-required`, and move the kiosk markers out of the placeholder into visible labels |
| A14 | **Medium** | **Calendar day cells have no accessible name.** Each cell is a `<button>` whose content is a bare day number; nothing conveys the date, the session count, or that clicking an empty day creates a session | `session-calendar-cell.tsx:48-61`, `:38-46` | `aria-label={format(date,'EEEE, MMMM d')} + session summary + action`; add `aria-current="date"` for today |
| A15 | **Medium** | **PIN entry conveys state only visually.** The dots are decorative `<div>`s; the error uses an undefined animation class; there is no announcement of "3 of 4 digits entered" or of a rejection | `kiosk:1192-1212` | Use a visually-hidden live region for digit count and error; add `aria-label` to the keypad |
| A16 | **High** | **CSV/XLSX import is impossible by keyboard.** The drop zone is a `<div onClick>` with no `role`, no `tabIndex`, and no key handler, and the real `<input type="file">` it proxies is `className="hidden"` — so it is also out of the tab order. There is no keyboard path to the file picker at all | `import-participants-modal.tsx:355-365`, `:385-391`; `import-sponsors-modal.tsx:355-365`, `:390` | Make the zone a `<button>`, or use a `<label htmlFor>` over a visually-hidden (not `display:none`) input |
| A16b | **Medium** | **Import review checkboxes have no label** — a column of unnamed checkboxes controlling which rows get written | `import-sponsors-modal.tsx:525-531`, `import-participants-modal.tsx:529-535` | `aria-label={\`Include row ${row.rowNumber}: ${name}\`}` |
| A17 | **Medium** | **Contrast risk from opacity-modified muted text.** `--muted-foreground: #7A7A72` on `#FFFFFF` is ≈4.1:1 *before* the opacity modifiers used throughout — `/25` on the kiosk Exit control, `/35`, `/40`, `/50`, `/60` elsewhere | `styles.css:35`; `kiosk:398` (`text-muted-foreground/25`), `index.tsx:726` (`/35`), `session-card.tsx:200` (`/40`), `Header.tsx:146` (`/60`) | Audit every `text-muted-foreground/NN`; define explicit `--muted-foreground-subtle` tokens that still pass 4.5:1 |
| A18 | **Medium** | **Liturgical season is encoded by colour alone** — a 3px coloured stripe on the calendar cell with no text alternative | `session-calendar-cell.tsx:62-67` | Add the season name to the cell's `aria-label` |
| A19 | **Low** | **Collapsed disclosure content stays focusable.** Grid-rows collapse hides content visually with `0fr` + `overflow-hidden`, but the inputs remain in the tab order | `participants/$id.tsx:1035-1041`, `:1275-1281`, `:1623-1629` | Add `inert` (or `hidden`) to the collapsed panel |
| A20 | **Low** | **Nav tooltips are hover-only and not announced.** `NavTooltip` renders on `onMouseEnter` only, with no `role="tooltip"` and no keyboard trigger, so a keyboard user tabbing a collapsed sidebar gets six unlabelled icons | `Header.tsx:42-48`, `:168-173`, `:199-201` | Add `aria-label` to each `<Link>`; render the tooltip on focus as well as hover |
| A21 | **Low** | **`animate-shake` is not defined.** The PIN error state references a class that exists in neither `styles.css` nor `tw-animate-css`, so the intended error feedback never renders | `kiosk:1199` | Define the keyframes, or remove the reference |
| A22 | **Low** | **Google Fonts is imported at the top of the stylesheet** (`@import url('https://fonts.googleapis.com/…')`), a render-blocking third-party request. On the app's stated poor-wifi context this delays first paint and, if it fails, changes metrics mid-render | `styles.css:1` | Self-host the two families; add `font-display: swap` |
| A23 | **High** | **The sponsors and participants Sheets ship with no visible close control.** `showCloseButton={false}` removes the one correctly-labelled dismissal button (`sheet.tsx:75-80`), leaving Escape and overlay-tap as the only exits. On a tablet there is no Escape key, so the only way out is hitting the ~10vw overlay strip. When the Sheet shows "Sponsor not found." (`sponsors/$id.tsx:160-168`, no back link) it is a near-dead-end | `sponsors.tsx:994`, `participants.tsx:1090` | Restore the close button, or add an explicit in-content Close |
| A24 | **Medium** | **Sheet accessible names are wrong.** `SheetTitle` is hardcoded and `sr-only`, so all five settings panes announce as "Settings", and both sponsor child routes (including *create*) announce as "Sponsor Details". No `SheetDescription` is supplied anywhere, which also triggers Radix's missing-description warning | `settings/index.tsx:324` (vs. the five visible `<h1>`s at `:1067`, `:1259`, `:1511`, `:1714`, `:1850`), `sponsors.tsx:996-998`, `participants.tsx:1092-1094` | Derive the title from the active pane/route |
| A25 | **Medium** | **Heading structure is broken in several places.** `settings/index.tsx` renders **six `<h1>` elements** in one DOM (page `:122` plus five sheet panes); `reports.tsx` uses `<h2>` for both card titles and eyebrow labels (`:325`, `:602`, `:714`, `:1148`); `reports/index.tsx` skips from `h1` (`:13`) to `h3` (`:71`); `sponsors/$id.tsx:154` renders a **second, nested `<main>`** inside `PageContainer`'s `<main>` (`PageContainer.tsx:19`) | as cited | One `h1` per view; sequential heading levels; one `main` landmark |
| A26 | **Medium** | **Sortable table headers give no state.** Every sortable `<th>` renders a static `ArrowUpDown` icon regardless of direction or which column is active, and there is **no `aria-sort`** on any header. In card view the sort control is a separate A–Z toggle that only sorts by name, so the two views disagree | `sponsors.tsx:576-596`, `:588-595`, `:455-476`; `participants.tsx:703-723` | Render directional icons from `column.getIsSorted()`; add `aria-sort` |
| A27 | **Medium** | **Read-only mode is signalled by `opacity-60` on whole cards**, dropping already-muted text below AA. The accompanying Lock line is the only non-visual cue | `settings/index.tsx:450`, `:595`, `:846`, `:451-456`, `:597-602`, `:847-852` | Use a badge plus `aria-disabled`, not blanket opacity |
| A28 | **Low** | **Lucide icons are never `aria-hidden`.** Decorative icons throughout are exposed to the accessibility tree; avatar initials are raw letters in a `div` read out as gibberish beside the name that follows | app-wide; e.g. `settings/index.tsx:156-158`, `:867-872`, `reports.tsx:1171-1174` | Add `aria-hidden="true"` to decorative icons |
| A29 | **Low** | **`Badge` renders a `<div>`**, so every status badge ("Parish Member", "Active", attendance state) is semantically inert text | `ui/badge.tsx:27-35` | Render a `<span>`; consider `role="status"` where it reflects live state |
| A30 | **Low** | **`RecordMetadata` prints formatted dates as raw `<span>` text** with no `<time dateTime>` | `record-metadata.tsx:45-53` | Wrap in `<time dateTime={iso}>` |

### 8.2 What Radix already gets right

Where the app uses `components/ui/*`, accessibility is largely correct and should be preserved:
`Dialog`/`Sheet` provide focus trap, Escape, scroll lock, and an `sr-only` "Close" label
(`dialog.tsx:74`, `sheet.tsx:78`); `Select`, `DropdownMenu`, and `Popover` provide typeahead,
arrow navigation, and correct roles; `Switch` provides `role="switch"` and `aria-checked`;
`SheetTitle`/`DialogTitle` are supplied (`sr-only` at `participants.tsx:1092`, `VisuallyHidden` at
`session-detail-modal.tsx:23-25`) so the dialogs are named. The fix for most of §8.1 is not new
work — it is *using what is already installed*.

---

## 9. Error & Edge-Case Handling

| Case | Current behaviour | Citation |
|---|---|---|
| **Offline** | Not detected. No `navigator.onLine`, no service worker, no offline queue, no "you are offline" banner. Writes fail into silence | verified: 0 matches for `onLine\|serviceWorker\|offline` |
| **Network failure on read** | React Query retries 3× (default) then sets `isError` — which nothing reads. The screen renders its **empty state** instead, telling the user their data does not exist | `root-provider.tsx:15`; §4.3 |
| **Network failure on write** | No `onError` on any mutation. UI keeps the optimistic-looking local state | all of `src/hooks/*` |
| **Render-time throw** | White screen — no `errorComponent` on any route and no `ErrorBoundary` | verified: 0 matches |
| **Stale data** | `staleTime: 0` means aggressive refetching on mount and window focus. Good for freshness, expensive on weak wifi, and *ineffective on a kiosk tablet* that never blurs | `root-provider.tsx:15` |
| **Concurrent editors** | No conflict detection. `useUpdateSession`/`useUpdateParticipant` are last-write-wins full-field updates (`use-sessions.ts:126-157`) — one catechist's save silently reverts another's | — |
| **Double-submit — forms** | Protected: `disabled={isSubmitting}` on all three TanStack Form flows | `participants/new.tsx:128` |
| **Double-submit — inline saves** | Protected: `disabled={mutation.isPending}` | `participants/$id.tsx:640`, `:840` |
| **Double-submit — kiosk confirm** | **Unprotected.** "Check Me In" has no `disabled` and no in-flight guard | `kiosk:795-801` |
| **Double-submit — kiosk walk-in** | Protected by `isSubmitting` (`kiosk:1053`), but a *retry after a partial failure* creates a duplicate participant (§7.6) | — |
| **Back button — kiosk** | **Exits kiosk mode, bypassing the exit PIN.** Screens are state, not routes | `kiosk:29-37` |
| **Back button — detail tabs** | Does not step back through tabs; jumps out of the record entirely | `participants/$id.tsx:108` |
| **Back button — session modal** | Does nothing; the modal is `useState` and its search param was stripped with `replace: true` | `sessions.tsx:78-81`, `:89` |
| **Refresh on `/participants/$id`** | Works — the Sheet is rebuilt from the route match, though the full list refetches behind it | `participants.tsx:86-91` |
| **Refresh on `/sessions/new`** | Works — `createOpen = isNewRoute \|\| showCreate` re-opens the dialog | `sessions.tsx:143` |
| **Deep link to session modal** | Not possible — `?sessionId=` is consumed and stripped on arrival | `sessions.tsx:84-91` |
| **Unsaved-changes guard** | None anywhere. No `beforeunload`, no router blocker. Closing the Sheet, pressing Escape, or clicking the overlay discards an in-progress edit with no prompt | verified: 0 matches for `beforeunload\|useBlocker` |
| **Session expiry** | `AuthProvider` reads a JSON blob from `localStorage` with no expiry (`auth.tsx:99-115`). The "session" never ends; auth is **mock, with plaintext passwords in source** (`auth.tsx:14-42`) |
| **Empty-cohort filter duplication** | `participants.tsx:134-142` appends a `cohortYear` filter once per mount, guarded by local state — but `columnFilters` is restored from `sessionStorage` (`:122-123`), so a persisted cohort filter gets a duplicate entry appended | `participants.tsx:134-142` |
| **Export feedback** | The session export tracks `exporting` and shows a spinner (`session-detail-content.tsx:111-121`). The roster and sponsor exports do not — `exportParticipants()` is called without `await` or pending state, so the button is dead for the 1–3s ExcelJS takes to load and build | `participants.tsx:1129`, `sponsors.tsx:1035`, `lib/export.ts:25` |
| **Import partial failure** | Handled well: per-row errors are collected and listed, and the import continues past failures | `import-participants-modal.tsx:170-183`, `:630-643` |
| **Attendance non-atomicity** | DELETE-then-INSERT with no transaction; failure between the two destroys all attendance for the session | `use-sessions.ts:172-190` |
| **Empty result + pagination** | The sponsors pagination block renders unconditionally inside the data branch, so alongside "No sponsors match your filters" the user simultaneously reads **"Showing 1–0 of 0"** and **"Page 1 of 0"** | `sponsors.tsx:864-951`, `:867-889`, `:935-940` |
| **Persisted page index vs. persisted filters** | Both survive navigation independently (`sponsors.tsx:103-112`), so returning to a page index that no longer exists under the restored filter shows an empty table above a confident "Page 4 of 2" | `sponsors.tsx:108-112` |
| **Persisted search with no clear button** | `sponsors:search` persists (`sponsors.tsx:95-98`) but the input has no × control (`:399-407`), unlike the kiosk (`kiosk:445-453`) — the classic "why is my list empty" trap |
| **Search scope vs. displayed columns** | Email and phone are rendered as sortable columns (`sponsors.tsx:276-291`) but `rankItem` matches on name only (`:351-355`), so searching for a known email returns nothing and reads as broken | `sponsors.tsx:351-355` |
| **Filter-pill exit race** | `setExitingPills` **replaces** rather than appends (`sponsors.tsx:236-238`) against a 450ms timeout (`:239-242`), so removing two pills inside 450ms drops the first one's exit animation | `sponsors.tsx:236-242` |
| **Setup completion** | `auth/callback.tsx:105-106` signs the user out and redirects to `/login` with no confirmation — success is visually identical to failure. The `profiles` update at `:98-102` is not error-checked, so a failed name write still redirects | `auth/callback.tsx:96-110` |
| **Auth callback hash handling** | `getSession()` (`:32`) races Supabase's hash auto-detection with no `onAuthStateChange` fallback, and a hash of the form `#error=access_denied&…` counts as "present" at `:24` and is reported with the generic expired-link message | `auth/callback.tsx:22-38` |
| **Redirect stubs lose intent** | `/settings/users` and its four siblings redirect to `/settings` with no hash, no scroll target, and no `search`/`state` handoff — an invite-email deep link lands at the top of a 2,107-line page | `settings/users.tsx:5` (+4 siblings) |
| **Serial bulk delete** | Deleting a cohort loops participant deletes one at a time behind a bare spinner with no progress count — a multi-second to multi-minute freeze | `settings/index.tsx:577-579` |
| **Sheet dismissal destroys edits** | Escape or overlay-tap navigates back to the list (`sponsors.tsx:987-989`), discarding any open inline editor with no prompt — and there is no dirty tracking to prompt with | `sponsors/$id.tsx:346-354`, `:436-444` |

---

## 10. Recommendations

Prioritised for the development restart. P0 = do before any user touches this; P1 = do in the
first iteration; P2 = do before it is called finished.

| P | Recommendation | Why | Where |
|---|---|---|---|
| **P0** | **Fix the kiosk walk-in data-loss bug** — build the attendance record set from all participants currently in `checkedIn`, not from `status === "active"` | A walk-in's attendance is erased by the next person to check in | `kiosk:140-149` |
| **P0** | **Replace DELETE-then-INSERT with a real upsert** (`.upsert(..., { onConflict: 'session_id,participant_id' })`) or a Postgres function | A dropped connection mid-write destroys an entire session's attendance, on the least reliable device in the building | `use-sessions.ts:172-190` |
| **P0** | **Make the kiosk check-in confirm the write before showing success** — or show success optimistically *and* surface a retry banner on failure | Today a failed check-in shows "Welcome, {name}!" and loses the record | `kiosk:133-152` |
| **P0** | **Either implement "Update Info" or remove it** | It shows "Save & Check In" and silently discards every edit | `kiosk:316-340` |
| **P0** | **Add a global error surface.** At minimum: a `QueryCache` `onError` + a toast/banner system, an `errorComponent` on the root route, and an `isError` branch on every list | A network failure currently renders "No participants yet", which is a data-integrity hazard, not just a UX gap | `root-provider.tsx:15`; every list route |
| **P0** | **Add `aria-label` to every icon-only button** (≈25 controls) | Blind and low-vision users cannot identify Delete, Edit, Close, or the PIN backspace — several of these destroy data | A3 in §8.1 |
| **P0** | **Associate every `<label>` with its input.** Start with the shared `Field` component — one 14-line fix closes 14 fields | 62 of 67 fields are unlabelled to assistive tech; this is the single largest a11y defect | A1 in §8.1; `settings/index.tsx:2077-2090` |
| **P0** | **Scope the "Clear all program data" deletes by parish** | Six of seven deletes use `.neq("id","")` with no parish filter — a cross-tenant wipe if RLS does not cover it | `settings/index.tsx:1961-1966` |
| **P0** | **Add a confirmation to stage deletion**, and stop closing destructive dialogs in `finally` | Deleting a stage has no confirm at all; cohort deletion and member removal report success on failure | `settings/index.tsx:1444-1450`, `:570-585`, `:829-841` |
| **P0** | **Restore the Sheet close button** (`showCloseButton` back to default) | On a tablet there is no Escape key; the only exit from a participant or sponsor record is a ~10vw overlay strip | `sponsors.tsx:994`, `participants.tsx:1090` |
| **P1** | **Introduce a toast/notification system** and wire every mutation's success and failure to it | 20+ mutations currently give zero confirmation; volunteers cannot tell a save from a no-op | `src/hooks/**` |
| **P1** | **Replace the nine hand-rolled modals with `ui/dialog.tsx`** and extract one `<ConfirmDialog>` | Focus trap, Escape, and `aria-modal` already exist in the codebase and are simply not used | A2 in §8.1 |
| **P1** | **Adopt `ui/button`, `ui/input`, `ui/label`, `ui/textarea`** across the app (currently zero importers) | Fixes focus-visible, `aria-invalid`, and touch sizing in one systemic change rather than 200 individual ones | §2.3 |
| **P1** | **Add `prefers-reduced-motion` support**, starting with the infinitely-looping kiosk pulse rings | Vestibular-disorder users face an unavoidable infinite animation on a public terminal | A7 in §8.1 |
| **P1** | **Add an idle timeout + attract screen to the kiosk list screen** | An abandoned half-filled walk-in form persists indefinitely on a shared tablet | `kiosk:155-162` |
| **P1** | **Add a `@media (pointer: coarse)` size floor of 44px** for buttons, selects, switches, and pagination | The stated audience is catechists on tablets; the admin app is mouse-sized | A10 in §8.1 |
| **P1** | **Validate forms with Zod schemas via TanStack Form's `validators.onChange`/`onBlur`**, and validate email and phone | Zod is already installed and already used server-side; email is currently unvalidated | `participants/new.tsx:156-163` |
| **P1** | **Guard destructive navigation** — router blocker + `beforeunload` when an inline editor or form is dirty | Escape on a Sheet silently discards a half-entered participant record | app-wide |
| **P1** | **Convert kiosk screens to routed states** (e.g. `/kiosk/$sessionId/confirm/$participantId`) | Restores Back-button semantics and closes the PIN-exit bypass | `kiosk:29-37` |
| **P1** | **Remove the fake drag handle** (or implement reordering) and correct the pane copy | The UI promises "Rename, reorder, or add stages" beside a grip that does nothing | `settings/index.tsx:1417-1419`, `:1262-1264` |
| **P1** | **Add `aria-live` announcements** for check-in success, PIN rejection, import completion, filter result counts, and the auth-callback phase changes | Nothing in the app is announced; the kiosk in particular changes screen with total silence | A5 in §8.1 |
| **P1** | **Make CSV import keyboard-reachable** | The drop zone is a `div` and the real file input is `display:none` — there is no keyboard path to importing a roster at all | A16 in §8.1 |
| **P1** | **Confirm successful account setup** before redirecting to `/login` | A completed invite currently looks identical to a failed one | `auth/callback.tsx:105-106` |
| **P2** | **Unify the three detail-view presentations.** Pick route-driven overlays and use them everywhere | Sessions currently open as a Dialog, a page, or a stripped-layout route depending on entry point | §1.5 |
| **P2** | **Replace spinners with skeletons** on the list, dashboard, and detail routes | Spinners cause layout jump; skeletons preserve the reading position on slow connections | `participants.tsx:670-674`, `sessions.tsx:167-171` |
| **P2** | **Add explanatory text to disabled save buttons**, or switch to submit-then-validate | Six disabled-button dead ends with no message | §3.4 |
| **P2** | **Make tabs real tabs** (Radix Tabs) and put the active tab in the URL | Restores Back, deep links, and keyboard arrow navigation | A6 in §8.1 |
| **P2** | **Give `DatePicker` a typed-entry input**, `captionLayout="dropdown"`, a clear button, an `id`/`aria-label` API, and a guard against malformed stored values | Entering dates of birth by month-grid clicking is the slowest interaction in the app; the component also cannot be labelled and throws on bad data | `ui/date-picker.tsx:14-54`, `ui/calendar.tsx:22` |
| **P2** | **Fix the sponsors error branch** — the guards at `:546`/`:956` make a failed query render as a blank region under "0 sponsors" | Silent data loss presented as a valid empty result | `sponsors.tsx:546`, `:956` |
| **P2** | **Hide pagination when the filtered set is empty** | "Showing 1–0 of 0 · Page 1 of 0" renders beside the empty state | `sponsors.tsx:864-951` |
| **P2** | **Widen search to the columns actually displayed** (email, phone) | Searching a visible email column returns nothing | `sponsors.tsx:351-355` |
| **P2** | **Put list state in the URL** via `validateSearch` instead of `sessionStorage` | Filtered views are unshareable, unbookmarkable, and not restorable by Back — and `sessions.tsx:28-30` already shows the app knows how | `sponsors.tsx:92-112`, `participants.tsx:110-130` |
| **P2** | **Give the settings redirect stubs a scroll/pane target** (`#users`, or a `search` param that opens the pane) | Invite-email deep links dump the user at the top of a 2,107-line page | `settings/users.tsx:5` +4 |
| **P2** | **Show sort direction on table headers and add `aria-sort`** | The arrow icon is static on every column, so nothing indicates what is sorted | A26 in §8.1 |
| **P2** | **Fix the sponsor cache write** — invalidate `["sponsors"]` instead of writing to an unsubscribed key | New sponsors may not appear in the list | `use-sponsors.ts:68-73` |
| **P2** | **Add pending state to the roster/sponsor export buttons** | 1–3s of dead button while ExcelJS loads | `participants.tsx:1129`, `sponsors.tsx:1035` |
| **P2** | **Self-host fonts and set `staleTime` sensibly per query family** | Reduces first-paint blocking and refetch chatter on poor wifi | `styles.css:1`, `root-provider.tsx:15` |
| **P2** | **Delete `/reports/index.tsx`** — it is unreachable (no `<Outlet/>` in `reports.tsx`) *and* its five cards have no `onClick` | Dead code that reads as a planned feature | `reports/index.tsx:22-51`, `:74-77` |
| **P2** | **Add pending/disabled state to the reports export buttons** | Three export controls fire synchronously with no feedback of any kind | `reports.tsx:722-792`, `:843-851`, `:885-893` |
| **P2** | **Fix `settings` loading flags** — `useStages()` and `useParticipants()` expose none, so the page renders the *false* empty state "No stages configured" and "0 participants" during load | Users are told their configuration is missing while it is still loading | `settings/index.tsx:105`, `:107`, `:442-444`, `:544-545` |
| **P2** | **Make the settings panes routed** rather than local-state union | Five panes are unlinkable, unrefreshable, and unreachable by Back — and the routes that would have done this were turned into redirects | `settings/index.tsx:68-74`, `:313-360` |
| **P2** | **Harden the kiosk PIN** — verify server-side, remove the `"1234"` fallback, remove the on-screen demo hint | The exit PIN is client-compared and visible in DevTools | `kiosk:58`, `:1160`, `:1252-1258` |

---

## Appendix A — Conventions for new code

Rules distilled from the strongest existing patterns. New work should follow these; existing
divergences are listed above as findings.

1. **List routes are layout routes.** The list lives in the layout component; `/new` and `/$id`
   are children rendered into a Radix `Sheet` driven by `useMatches()`.
   Model: `participants.tsx:82-91`, `:1081-1099`.
2. **List UI state is persisted per tab.** Search, sort, filters, pagination, and view mode go
   through `usePersistedState` (`hooks/use-persisted-state.ts`), which namespaces
   `sessionStorage` under `ocia:`. Model: `participants.tsx:110-130`.
3. **Create flows use TanStack Form. Edit flows should too** — the current `useState` split is
   historical, not intentional.
4. **Empty states are full cards, not one-liners.** Icon in a rounded tile, heading in
   `var(--font-heading)`, one supporting sentence, and a primary action. Model:
   `participants/$id.tsx:1109-1123`.
5. **Every empty state needs an error sibling.** If a query can fail, the screen must distinguish
   "no data" from "could not load", with a Retry. *This rule is currently violated everywhere.*
6. **Destructive actions name the cascade.** Model: `participants/$id.tsx:255-263`.
7. **Batch-edit surfaces use a dirty bar**, and changed rows get a visible marker. Model:
   `session-detail-content.tsx:85-97`, `:296-314`, `:542`.
8. **Optional fields go in a `Disclosure` with a `filledCount`**, never in a raw collapsed
   `<details>`. Model: `participants/new.tsx:265-375`.
9. **Kiosk-facing controls are ≥56px; admin controls should be ≥44px.**
10. **Every icon-only control carries an `aria-label`.** Every `<label>` carries an `htmlFor`.

## Appendix B — File map

| Concern | File |
|---|---|
| Shell selection, auth guard, public routes | `src/routes/__root.tsx` |
| Navigation (sidebar + mobile pill) | `src/components/Header.tsx` |
| Sidebar collapse state | `src/lib/sidebar.tsx` |
| Mock auth + role permissions | `src/lib/auth.tsx` |
| Kiosk (all 8 screens) | `src/routes/kiosk/$sessionId.tsx` |
| Participant list / table / filters | `src/routes/participants.tsx` |
| Participant detail (4 tabs, 5 forms) | `src/routes/participants/$id.tsx` |
| Session list / calendar / modals | `src/routes/sessions.tsx` |
| Session detail (shared by modal + page) | `src/components/sessions/session-detail-content.tsx` |
| Bulk attendance page | `src/routes/sessions/$id.attendance.tsx` |
| Import wizard | `src/components/import-participants-modal.tsx` |
| Address autocomplete | `src/components/address-autocomplete.tsx` |
| Virtual keyboard detection | `src/hooks/use-virtual-keyboard.ts` |
| Persisted list state | `src/hooks/use-persisted-state.ts` |
| Walk-in registration + pending count | `src/hooks/use-walk-in.ts` |
| Attendance mutations | `src/hooks/use-sessions.ts` |
| Query client configuration | `src/integrations/tanstack-query/root-provider.tsx` |
| Animations / keyframes | `src/styles.css:313-531` |
