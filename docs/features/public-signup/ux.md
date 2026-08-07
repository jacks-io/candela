# Public OCIA Sign-Up — UX Architecture

**Owner:** UX architect (behaviour, flow, states).
**Peers:** `ui.md` owns visual design, tokens, and layout. `content.md` owns final wording — every
string in this document is *intent*, marked as such, and content.md may replace all of it.
**Prerequisite reading:** `docs/design/UX-PATTERNS.md`, `docs/domain/OCIA-DOMAIN.md`.

**Decisions already made and treated as fixed here:**
1. Moderated review queue — nothing auto-admits.
2. New `inquiries` table, separate from `participants`.
3. The public form asks plain-language questions. A stranger is never asked to self-select
   "catechumen" / "candidate" / "confirmation candidate".

---

## 0. Who this is designed for, and the one failure that matters

The primary user of the public surface is **a person who has never contacted a church before, on a
phone, alone, possibly late at night, possibly on poor mobile data.** They are not evaluating our
product; they are overcoming reluctance. Every design decision below is subordinate to one
sentence:

> **If it feels like an interrogation, or if it eats what they typed, they do not come back.**

Two failure modes therefore outrank everything else:

| Failure | Why it is terminal | What this design does about it |
|---|---|---|
| **Perceived interrogation** | The form asks 18 questions; the user closes the tab at question 4 | 5 required inputs, one optional message, everything else behind one collapsed, genuinely-optional section (§2) |
| **Lost input on a failed submit** | Bad wifi, submit fails, the page clears, they never retype it | Draft written to `localStorage` before the network is ever touched; failure never navigates; idempotent retry (§3.4) |

The secondary user is the **parish director** triaging the queue on a laptop or a tablet. Their
failure mode is different: an inquiry that sits unread for three weeks, or a duplicate that becomes
two participant records. §7 is designed around those.

This feature is also the app's chance to fix a class of defect, not one screen. `docs/BACKLOG.md:151`
(UX-1) records **zero `isError` reads and zero error boundaries app-wide**; `docs/BACKLOG.md:208`
(CAP-5) records **zero bulk actions anywhere**; `docs/BACKLOG.md:153` (UX-3) records **no
notification system at all**. §8 turns the work required here into named patterns the rest of the
app adopts later.

---

## 1. The public flow, end to end

### 1.1 Surfaces and routes

| Route | Auth | Shell | Purpose |
|---|---|---|---|
| `/inquire` | **public** | **Public Shell** (new — §8.9) | Landing + form + confirmation, all on one route |
| `/inquire?ref=<code>` | public | Public Shell | Confirmation state, restorable on refresh |
| `/inquiries` | authed | App Shell | Staff triage list (layout route) |
| `/inquiries/$id` | authed | App Shell + Sheet | Inquiry detail |

**Routing decisions and why:**

- **The confirmation is a state of `/inquire`, not a separate route.** A separate `/inquire/thanks`
  route 404s or renders blank on refresh and on Back, and the app has an existing example of exactly
  that class of bug (`sessions.tsx:84-91` strips its own search param with `replace: true`, making
  the modal unrestorable). Instead: on success we `navigate({ search: { ref }, replace: false })`
  on the same route. Refresh re-renders the confirmation from `ref` + the local receipt. Back returns
  to an **empty** form, not a pre-filled one (the draft is cleared on confirmed success).
- **`/inquire` must be added to `PUBLIC_ROUTES`** (`src/routes/__root.tsx:107`), which today lists
  only `/login`, `/kiosk`, `/auth`. The shell branch at `src/routes/__root.tsx:51-82` has no case
  for a public *content* page — it would fall through to the App shell and render `Header` and
  `ContentShell` to an anonymous stranger. See §8.9.
- **The URL gets printed in a bulletin.** `/inquire` must be sayable over the phone and short enough
  for a printed line. Add `/ocia` and `/join` as redirect aliases. (Not a UX-critical choice;
  content.md may override.)
- **`/inquiries` is a layout route with Sheet children**, following the established convention
  (`docs/design/UX-PATTERNS.md` Appendix A rule 1; model `participants.tsx:82-91`, `:1081-1099`).
  It gets a nav entry in `Header.tsx:33-40` with a pending-count badge, mirroring the walk-in badge
  at `Header.tsx:166`, `:298`.

### 1.2 Flow diagram

```mermaid
flowchart TD
    START(["Bulletin / website link / QR in the narthex"]) --> LAND

    LAND["/inquire<br/><b>Landing + form, one screen</b><br/>no separate 'landing page' step"]
    LAND --> DRAFTQ{Draft in<br/>localStorage?}
    DRAFTQ -->|yes, &lt; 7 days| RESTORE["Restore silently<br/>inline note: 'We kept what you started'<br/>+ Start over"]
    DRAFTQ -->|no| CORE
    RESTORE --> CORE

    CORE["<b>Core: 5 required + 1 optional message</b><br/>name · contact · baptized? · (conditional) Catholic?<br/>+ 'anything you'd like us to know'"]
    CORE -.->|user chooses| OPT["<b>Tell us more (optional)</b><br/>collapsed Disclosure, 7 fields<br/>never blocks submit"]
    OPT -.-> CORE

    CORE --> AUTOSAVE[["autosave to localStorage<br/>debounced 500ms + on pagehide"]]
    AUTOSAVE -.-> CORE

    CORE --> SUBMIT{{"Submit<br/>(≥56px, always reachable)"}}

    SUBMIT --> VALID{Client<br/>valid?}
    VALID -->|no| ERRSUM["Error summary at top<br/>role=alert · focus moves here<br/>each item focuses its field"]
    ERRSUM --> CORE

    VALID -->|yes| INFLIGHT["Sending…<br/>submit disabled, <b>fields stay editable</b>"]
    INFLIGHT --> RESULT{Result}

    RESULT -->|success| CONFIRM["<b>/inquire?ref=…</b><br/>Confirmation state<br/>draft cleared · receipt stored"]
    RESULT -->|offline| EOFF["<b>Offline error</b><br/>'We saved what you typed'<br/>auto-retry once on 'online' event"]
    RESULT -->|server 5xx| ESRV["<b>Server error</b><br/>Try again + <b>phone / email escape hatch</b>"]
    RESULT -->|server validation| EVAL["Map errors back to fields<br/>same summary treatment"]

    EOFF --> RETRY["Try again<br/><b>same submissionId — idempotent</b>"]
    ESRV --> RETRY
    EVAL --> CORE
    RETRY --> INFLIGHT

    CONFIRM --> NEXT["What happens next (3 steps)<br/>'You haven't committed to anything'<br/>+ office phone + 'if you don't hear in a week'"]
    NEXT --> TYPO["'I made a typo' → reopens form pre-filled,<br/>amends the SAME inquiry"]
    TYPO --> CORE

    CONFIRM ==>|server| QUEUE

    subgraph staff ["Staff side — /inquiries"]
        QUEUE["<b>New</b><br/>appears in triage list<br/>badge increments in nav"]
        QUEUE --> CONTACTED["<b>Contacted</b><br/>the intake conversation<br/>(the real OCIA step)"]
        CONTACTED --> DECIDE{Decision}
        DECIDE -->|Admit| ADMIT["Type Proposal + explicit confirm<br/>→ creates participant row"]
        DECIDE -->|Decline| DECLINE["Reason required<br/>archived, never deleted"]
        DECIDE -->|Duplicate| MERGE["Merge / Link to existing participant"]
    end

    classDef danger fill:#fdecea,stroke:#c62828,color:#000
    classDef good fill:#e8f5e9,stroke:#2e7d32,color:#000
    classDef opt fill:#fff8e1,stroke:#c19a00,color:#000
    class EOFF,ESRV,EVAL,ERRSUM danger
    class CONFIRM,ADMIT good
    class OPT,RESTORE opt
```

### 1.3 There is no separate landing step

A "learn more → then fill the form" two-page flow adds a decision point at which the user can leave.
`/inquire` is **one screen**: a short header (parish name, season, one sentence of reassurance), the
form immediately below the fold line, and the contextual reassurance (what OCIA is, that they are not
committing to anything, Mass times, the office phone) placed **below the submit button** for anyone
who wants it. The person ready to sign up never scrolls past the form; the person who needs
convincing scrolls and finds it.

The office phone number appears **twice**: once in the header (for the person who would rather call
a human than fill a form — let them go, that is a success) and once inside the error state (§3.4).

---

## 2. Progressive disclosure: core vs optional

### 2.1 The exact field split

**CORE — always visible, never collapsed. 5 required inputs, 1 optional.**

| # | Field | Required | Control | Notes |
|---|---|---|---|---|
| 1 | First name | ✅ | text, `autocomplete="given-name"` | |
| 2 | Last name | ✅ | text, `autocomplete="family-name"` | |
| 3 | Email | ▢ group | email, `inputMode="email"`, `autocomplete="email"` | |
| 4 | Phone | ▢ group | tel, `inputMode="tel"`, `autocomplete="tel"` | |
| — | *(group rule)* | ✅ | — | **At least one of 3 or 4.** Validated as a group, error announced once, not duplicated under both fields (§4.4) |
| 5 | "Have you been baptized?" | ✅ | radio group in a `<fieldset><legend>` — **Yes / No / I'm not sure** | Three options. `I'm not sure` is a first-class answer, never an error (§4.5) |
| 5a | *(conditional, only if 5 = Yes)* "Was it a Catholic church?" | ✅ | radio — **Yes / No / I'm not sure** | Revealed inline directly beneath 5. This is the candidate ÷ confirmation-candidate discriminator |
| 5b | *(conditional, only if 5 = Yes)* "Do you know which church or tradition?" | ❌ | free text | **Never validated for content.** "Grandma's church in Ohio" is a valid, useful answer |
| 6 | "Is there anything you'd like us to know, or anything you'd like to ask?" | ❌ *(marked Optional)* | textarea, 3 rows | **Stays in core deliberately.** It is where "I'm nervous", "my fiancée is Catholic", "I was baptized but I don't know where" arrive. It is the single highest-value field for the director and the single most humanising field for the user |

So: **five things a person must answer**, two of which are their own name.

**CONDITIONAL CORE** is a third category and must be named as such, because it behaves differently
from both core and optional: 5a/5b are required-when-shown, appear inline with a height transition,
and are included in the error summary. They are never hidden inside the optional section.

**OPTIONAL — one collapsed `Disclosure`, "Tell us more (optional)", 7 fields.**

| Field | Control | Why it earns its place |
|---|---|---|
| What should we call you? | text | A "Margaret" who goes by "Peg" is a warmth win at zero cost |
| Date of birth | date, `autocomplete="bday"` | Needed eventually; also the minor-safeguarding signal (§9.7) |
| City or town | text, `autocomplete="address-level2"` | **Not** full street address — see below |
| Preferred language | select | Parishes run concurrent English/Spanish cohorts (`docs/BACKLOG.md:206`, CAP-3) |
| Best time to reach you | select — Morning / Afternoon / Evening / Any | Directly improves the contact-success rate, and is a low-anxiety question |
| Did someone invite you, or how did you hear about us? | text | Connects them to a sponsor and tells the parish what actually works |
| Have you been to Mass at St. Michael before? | radio — Yes / No / Not sure | Warm, zero-stakes, and genuinely changes the first conversation |

**Deliberately NOT asked on the public form** — this list is as much a design decision as the
fields that are present:

| Not asked | Why |
|---|---|
| **Full street address** | `AddressAutocomplete` exists (`components/address-autocomplete.tsx`) and is the app's best control, but asking a stranger for their home address before any human contact is over-collection and reads as surveillance. City is enough to route them |
| **Marriage status** | `MARRIAGE_STATUSES` (`lib/types.ts:113-121`) is the most sensitive field in the schema and the model is known to be wrong (`docs/BACKLOG.md:104-105`, DOM-9/DOM-10). Asking a stranger "are you divorced and remarried?" on a web form before anyone has spoken to them is the fastest way to lose them. This belongs to the intake conversation (`docs/domain/OCIA-DOMAIN.md:39`) |
| **`denomination_of_origin` as a structured field** | GDPR Art. 9 special-category data (`docs/BACKLOG.md:86`, PRIV-2). Field 5b captures the same thing as free text, framed as a memory aid rather than a classification |
| **Certificates / documents** | Nothing a stranger can act on. Belongs to the catechumenate paperwork chase |
| **Sponsor, cohort, stage, participant type** | Staff-derived. Asking a stranger to pick a cohort year is the kind of question that makes an app feel like a form for the institution rather than for the person |
| **CAPTCHA** | See §9.8. It is a barrier to precisely our anxious user and an accessibility failure. Honeypot + timing floor + server rate limit instead |

### 2.2 Reusing `Disclosure` — verdict and required changes

**Verdict: reuse it, but not unmodified.** `src/components/ui/disclosure.tsx` is correctly
identified as the best-in-app pattern (`docs/design/UX-PATTERNS.md` §2.1, Appendix A rule 8). The
`N filled` badge at `disclosure.tsx:44-48` is the right answer to "did I lose something in that
collapsed section?", and it already does the important thing correctly: it renders **only when
closed and only when `filledCount > 0`** (`disclosure.tsx:44`). There is no "0 filled" state. That
is exactly right and must not be "improved".

Five gaps block reuse on a public surface:

| # | Gap | Evidence | Fix |
|---|---|---|---|
| D1 | **Collapsed content stays in the DOM and stays tabbable.** A keyboard user tabs out of the last core field and lands in seven invisible inputs | `disclosure.tsx:50-65` (grid-rows collapse, same idiom as `participants/$id.tsx:1035-1041`); recorded as A19 in `docs/design/UX-PATTERNS.md` §8.1 | Add `inert` to the panel when closed. **This is the one blocking defect** — on a public form it is a dead end, not a nuisance |
| D2 | `aria-expanded` is present, `aria-controls` and a panel `id` are not | `disclosure.tsx:31` | `useId()` → `aria-controls` on the button, `id` on the panel |
| D3 | Toggle row is `py-1 text-[13px]` ≈ 24px | `disclosure.tsx:33` | ≥44px row on the public form (A10 / `docs/BACKLOG.md:148` A11Y-6) |
| D4 | The panel transition is ungated | `disclosure.tsx:51` + `styles.css` | Requires the global `prefers-reduced-motion` block (`docs/BACKLOG.md:149`, A11Y-7 — currently zero rules repo-wide) |
| D5 | `filledCount` is computed by every caller by hand and can drift from the field list | `participants/new.tsx:267`, `:505`, `:608` | Derive from one declared field descriptor — see `OptionalSection`, §8.3 |

### 2.3 Making optional *feel* optional

People over-read "optional" as "optional but you'll look bad". Seven concrete mechanics:

1. **One section, not three.** `participants/new.tsx` uses three separate `Disclosure`s (`:267`,
   `:505`, `:608`). Three collapsed rows read as three chores. The public form has **exactly one**,
   with visually grouped subheadings inside. One decision, not three.
2. **The submit button is never below the optional section in the reading order that matters.**
   Order is: core → optional row → submit. On mobile the submit is **sticky to the bottom of the
   viewport** from the moment core is valid, so "you can finish now" is visible while the optional
   section is still closed. The user never has to travel *through* optional content to reach Done.
3. **The label states the payoff, not the ask.** Intent: *"Tell us more (optional) — it helps us
   prepare, but skip it and send this now if you'd rather."* content.md owns the wording; the
   structural requirement is that the label contains an explicit permission to skip.
4. **The badge is a reward, never a debt.** "3 added", never "3 of 7", never a progress ring, never
   a percentage. Progress affordances convert optional into required in the user's head.
5. **Submitting with it closed and empty produces no comment.** No "you left some things blank",
   no confirm dialog, no amber warning. Silence is the whole point.
6. **No required-field styling ever appears inside it.** Enforced structurally by `OptionalSection`
   (§8.3): a required validator inside an `OptionalSection` is a development-time error. This also
   guarantees the error summary never has to open a collapsed section — the exact trap called out at
   `docs/design/UX-PATTERNS.md` §3.2 ("the first invalid field may be inside a *collapsed*
   `Disclosure` and the user sees nothing happen").
7. **Opening it does not commit you.** Closing the section with fields filled keeps the values and
   shows the badge. Nothing is discarded, nothing is asked about.

---

## 3. All four data states, every surface

### 3.1 The rule this feature establishes

Every query-backed region renders in this order, with no fall-through:

```
isError  →  isPending  →  data.length === 0  →  data
```

`isError` **first**. Today the app renders the empty state on failure — a director sees "No
participants yet — Get started by adding your first OCIA participant" when the network is down
(`docs/design/UX-PATTERNS.md` §4.3), and the sponsors list renders *neither* branch, leaving a blank
region under a header reading "0 sponsors" (`sponsors.tsx:546`, `:956`). This is codified as the
**State Ladder** pattern, §8.1.

### 3.2 Public form — `/inquire`

| State | Design |
|---|---|
| **Loading** | **The form renders immediately. It is never gated on a query.** The only things fetched are chrome: parish name, office phone, whether a session date is known, today's liturgical day. Those render as skeleton text (not a spinner — `docs/design/UX-PATTERNS.md` P2 "replace spinners with skeletons"); the form's fields, labels, and submit are static and present on first paint. A person on 3G can start typing before anything resolves |
| **Empty** | *No active cohort* (`hooks/use-cohorts.ts`) is **not** a blocking state. An inquiry is valid year-round; OCIA runs on an annual cycle (`docs/domain/OCIA-DOMAIN.md:39-45`) and someone who asks in June is exactly who the parish wants to hear from. The form still submits; the header copy changes to set the right expectation ("Our next group starts in the autumn — tell us now and we'll be in touch when it does"). **We never show a stranger a closed door** |
| **Error** | Chrome query fails → **degrade the chrome, never the task**. Parish name falls back to a build-time constant, the season decoration is omitted entirely (not shown broken), the session date line is omitted. The form is unaffected and the user never learns anything failed. Log it |
| **Success** | Form ready, draft restored if present |

**The rule generalises: on a public surface, a read error must never be visible to the stranger and
must never block the task.** Only a *write* error is theirs to see.

### 3.3 Submission in flight

- Submit button → disabled, label changes to a progress verb, spinner. Matches the existing correct
  pattern at `participants/new.tsx:124-142`.
- **Fields stay enabled.** Disabling the form during submit is a small politeness that becomes a
  cruelty when the request hangs for 30 seconds on bad data. They can keep editing; a change during
  flight simply means the retry sends the newer values.
- A 10-second soft timeout flips the button copy to something honest ("Still sending — your
  connection may be slow"), announced politely. No auto-cancel.
- Double-submit is impossible via the disabled button **and** neutralised server-side via the
  idempotency key (§3.5) — belt and braces, because the kiosk shipped only the braces and a retry
  after partial failure creates a duplicate participant (`docs/design/UX-PATTERNS.md` §7.6 problem 2).

### 3.4 Submission failure — the state that decides whether this feature works

**Non-negotiables:**

1. **Failure never navigates.** The user stays exactly where they are, scrolled where they were.
2. **Every value stays in the fields.** Not "restored from a draft" — never removed in the first
   place. The draft is the backstop for the *tab closing*, not for the failure.
3. **A success screen is never shown for a failed write.** `docs/BACKLOG.md:159` (UX-9) records two
   existing dialogs that do this; the kiosk shows "Welcome, {name}!" for a lost check-in
   (`docs/design/UX-PATTERNS.md` §7.10). This feature does not join them.
4. **The error appears immediately above the submit button, not as a toast.** There is no toast
   system (`docs/BACKLOG.md:153`, UX-3), and a toast is the wrong shape anyway: it vanishes, and
   this message must persist until resolved.
5. **Focus moves to the error region** (`role="alert"`, `tabIndex={-1}`).

**Three distinguishable failures, three different messages and three different actions:**

| Case | Detection | Message intent | Actions |
|---|---|---|---|
| **Offline / network** | `navigator.onLine === false`, or a fetch-level rejection | "You're offline. Nothing is lost — we've saved what you typed on this phone." | **Try again** (primary). Plus **one automatic retry** when the `online` event fires, announced politely on success ("Sent — thank you"). No retry loop, no counter shown |
| **Server error (5xx / Supabase error)** | error response | "Something went wrong on our end — not on yours. Your answers are saved on this device." | **Try again** (primary) **+ the escape hatch: the parish office phone as a `tel:` link and an email as a `mailto:` with a pre-filled subject and their name in the body.** This is the anti-abandonment lever: if our form is broken, hand them a human rather than a dead end |
| **Server-side validation** | 4xx with a field map | The specific field problem | Errors mapped back to fields, error summary shown, focus to the summary. No generic banner |

**Draft preservation — precise specification:**

| Aspect | Decision | Rationale |
|---|---|---|
| Storage | `localStorage`, key `ocia:draft:inquiry` | **Not** `sessionStorage`. `usePersistedState` (`hooks/use-persisted-state.ts:12`) namespaces `ocia:` on `sessionStorage`, which is correct for *UI* state but dies when the tab closes — and a stranger on a phone closes the tab. This is *user input*; it must survive the tab, the browser, and the phone restarting |
| Write timing | Debounced 500ms on change, **plus a synchronous flush on `pagehide` and `visibilitychange`** | The debounce alone loses the last 500ms of typing when they swipe away to answer a text message. `pagehide` is the only reliable mobile lifecycle hook |
| Contents | All field values + `submissionId` + `savedAt` | The `submissionId` must persist with the draft so a retry days later is still idempotent |
| TTL | 7 days, checked on read | Stale drafts on a shared family phone are a privacy problem |
| Clear | **Only on confirmed server success.** Never on submit, never on navigate, never in a `finally` | `settings/index.tsx:570-585` closes a dialog in `finally` regardless of outcome (`docs/BACKLOG.md:159`). Not here |
| Restore UX | Silent restore + one quiet inline line above the form: *"We kept what you started."* with a **Start over** action | Not a modal. A stranger returning to a form should not be interrogated about their own draft |
| Start over | Clears in place with an inline confirm (the button becomes "Clear everything? / Yes, start over / Keep it"), **not** a `fixed inset-0` overlay | The app hand-rolls nine of those with no focus trap (`docs/design/UX-PATTERNS.md` §2.2, A2). Do not add a tenth |
| Feedback | The "saved on this device" line appears **once**, after ≥2 fields have content, and never repeats | See delighter §6.5. A save indicator that blinks on every keystroke is anxiety, not reassurance |
| Failure of the draft itself | `localStorage` unavailable (private mode, quota) → silently skip, exactly as `use-persisted-state.ts:33-35` does | Never surface a storage failure to the user |

### 3.5 Idempotent retry

A `submissionId` (UUID) is generated **once per draft**, stored with it, and sent with every attempt.
The server treats it as a unique key: a second arrival with the same id updates the existing row and
returns the same reference code rather than creating a second inquiry.

This closes three separate holes at once: the double-tap, the retry-after-timeout (where the write
actually succeeded but the response was lost — the nastiest case), and the "I wasn't sure it went
through so I filled it in again tomorrow" case. Generalised as the **Idempotent Submit** pattern,
§8.5.

### 3.6 Confirmation surface

| State | Design |
|---|---|
| **Loading** | Not applicable and must stay that way. **The confirmation renders entirely from the mutation response** — no follow-up read. A confirmation screen with a spinner is a confirmation that can fail |
| **Empty** | Landing on `/inquire?ref=…` with no local receipt and an unknown ref → render a graceful generic confirmation ("If you submitted a form, we have it") + the office phone. Never a 404, never "not found" |
| **Error** | Structurally unreachable by design (no fetch). If the `ref` write to `localStorage` fails, the confirmation still renders for the current page view; only refresh-survival is lost |
| **Success** | §5 |

### 3.7 Staff queue — list

| State | Design |
|---|---|
| **Loading** | **Three skeleton rows** in the shape of real rows. Not a centred `Loader2` — every loading state in the app is a spinner that replaces the whole content region and makes the page jump (`docs/design/UX-PATTERNS.md` §4.3) |
| **Empty** | *Genuine zero.* Full card in the established shape (Appendix A rule 4; model `participants/$id.tsx:1109-1123`): icon tile, heading, one sentence, and — critically — **a subline stating when the last inquiry arrived** ("The most recent was 4 days ago"). An empty state that proves it is connected is an empty state that cannot be mistaken for a broken one |
| **Filtered-to-zero** | Distinct from genuine zero, with a **Clear all filters** action. The participants list already does this well and is the model (`participants.tsx:961-982`) |
| **Error** | **ErrorState card** (§8.2), rendered *instead of* — never alongside, never fallen-through-to — the empty state. Says what failed in plain words, offers **Retry** wired to `refetch()`, and puts the technical detail behind a collapsed "Details" the director can read to support. This is the single most important instance of UX-1 in the feature: a director who sees "No one is waiting" during an outage concludes the form is broken and turns it off |
| **Success** | Triage list, §7.2 |

### 3.8 Staff queue — detail (Sheet)

| State | Design |
|---|---|
| **Loading** | Skeleton inside the Sheet. The Sheet opens **immediately** on row click with the name already rendered from the list row's data — never an empty Sheet with a spinner |
| **Empty** | Not applicable (an inquiry always has core fields). Unanswered *optional* fields are rendered explicitly as "not answered", never omitted or blank — see §7.3 |
| **Error** | Distinguish **not found** (deleted/merged by a colleague → "This inquiry was merged into another" + link) from **could not load** (Retry). Today the app conflates network error, 500, and RLS denial into one "Sponsor not found." with no retry and no back link, inside a Sheet with no close button (`sponsors/$id.tsx:160-168`; A23). **The Sheet here ships with its close button** — do not repeat `showCloseButton={false}` (`participants.tsx:1090`, `sponsors.tsx:994`) |
| **Success** | §7.3 |

### 3.9 Decision mutations (admit / decline / contacted / bulk)

| State | Design |
|---|---|
| **Loading** | Optimistic: the row leaves the list immediately, the count decrements. Buttons disable |
| **Error** | **Rollback** — the row returns to its exact position with an inline error attached to that row ("Couldn't admit Maria — try again"), plus an announcement. `onMutate` / `onError` rollback does not exist anywhere in `src/hooks/` today (`docs/design/UX-PATTERNS.md` §5.2); this feature introduces it |
| **Success** | **Inline Undo Strip** (§8.6) for 8 seconds: "Admitted Maria García — Undo". `aria-live="polite"`. Then it collapses |
| **Empty** | Last item decided → transition to the genuine-zero empty state with a warmer heading ("The queue is clear") |

---

## 4. Validation UX

### 4.1 When errors appear

The rule is **reward early, punish late**:

| Phase | Behaviour |
|---|---|
| Before the first submit attempt | **No validation at all.** No `onChange`, no `onBlur`. A red "Email is required" the instant someone tabs out of an empty field is the interrogation feeling in miniature |
| On submit | `validators.onSubmit` runs. Errors appear, summary appears, focus moves |
| After a field has failed once | That field **upgrades to `onChange`** so the error clears the moment they fix it. It never re-upgrades to punish |
| A field that has never failed | Stays silent until the next submit |

Baseline in the codebase: `validators.onSubmit` is the only key used anywhere
(`participants/new.tsx:156-163`), and `onBlur={field.handleBlur}` is wired but inert because no
`onBlur` validator exists (`participants/new.tsx:178`, `:211`). The submit-only half is already
right; this feature adds the post-failure upgrade and the schema.

**Validation is Zod, shared client and server.** Zod is installed and used only server-side today
(`lib/server/invite-team-member.ts:2`); no client form validates with a schema
(`docs/design/UX-PATTERNS.md` §3.2). One `inquirySchema` module, imported by the form's
`validators.onSubmit` and by the insert endpoint, so client and server cannot disagree.

### 4.2 How errors are announced

| Mechanism | Spec |
|---|---|
| **Error summary** | On failed submit, a region at the top of the form: heading + a count + one focusing button per invalid field. `role="alert"`, `tabIndex={-1}`, **focus moves to the summary heading** — not to the first field, so a screen-reader user hears "3 things need your attention" before being teleported |
| **Per-field** | `aria-invalid="true"` on the control; `aria-describedby` pointing at *both* the hint id and the error id; the message carries `role="alert"` only once it is rendered post-submit. None of this exists today (A12, `docs/design/UX-PATTERNS.md` §8.1) |
| **Placement** | Below the field, as the existing convention (`participants/new.tsx:181-185`) |
| **Group errors** | The contact-method error renders **once**, attached to the group's `<fieldset>`, and focuses the email field. It does **not** render under both inputs — the kiosk PIN form renders all three of its errors under the *Confirm PIN* field even when the fault is elsewhere (`settings/index.tsx:1591-1595`), and it is a reliable source of confusion |
| **No collapsed-section problem** | Because no required field may live inside `OptionalSection` (§2.3 rule 6), a summary item can never point at a hidden field |

### 4.3 How required is signalled

**Inverted from the app's convention: mark the optional, not the required.**

The app appends ` *` to label text with no `required` attribute, no `aria-required`, and no legend
explaining what `*` means (`participants/new.tsx:168`, `:200`; A13). The kiosk puts the asterisk in
the *placeholder*, so the marker vanishes exactly when it is being satisfied (`kiosk:985`, `:993`).

On the public form, core is 5 required fields and 1 optional one. So:

- Required fields carry **no marker at all**, plus `required` + `aria-required="true"`.
- The one optional core field carries a plain, quiet **"Optional"** next to its label.
- One sentence at the top of the form: *"Everything here is needed unless it says optional."*
- The entire optional section is labelled optional at its toggle, so nothing inside needs a marker.

No asterisks anywhere. Nothing to decode.

Disabled-submit is also banned here. The app has six disabled-button dead ends with no explanation
(`docs/design/UX-PATTERNS.md` §3.4) — a grey button with no message is a known dead end for
non-technical users. **The submit button on this form is always enabled** (except in flight);
pressing it with invalid input produces the summary. Submit-then-explain, never
disable-and-say-nothing.

### 4.4 Permissive formats

A stranger typing their own phone number must not be corrected.

| Field | Rule |
|---|---|
| Email | Contains exactly one `@` with something either side and a `.` in the domain. That is all. No RFC regex, no MX check, no "did you mean gmail.com?" |
| Phone | Strip non-digits; accept 10–11 digits. `(555) 123 4567 ext 2` passes. `+44 20 7946 0958` passes (accept 7–15 digits if it starts with `+`) |
| Names | Non-empty after trim. **No character restrictions** — apostrophes, hyphens, accents, non-Latin scripts, single-word legal names all pass |
| Free text (5b, message) | **Never validated.** Length cap 2000 with a live counter only in the last 100 characters |
| Date of birth | Optional; typed entry accepted (see §9.6 — the app's `DatePicker` is calendar-only and cannot be labelled, `ui/date-picker.tsx:14-18`, `:30-40`) |

### 4.5 "I don't know" is never a dead end

This is a domain requirement, not a nicety. `docs/domain/OCIA-DOMAIN.md:39` states plainly that
*"half the time the answer to 'are you baptized?' is 'I think so, at my grandmother's church, in
Ohio, maybe.'"*

| Mechanic | Spec |
|---|---|
| **Every uncertain-able question has an explicit third option** | Baptized? → Yes / No / **I'm not sure**. Catholic? → Yes / No / **I'm not sure**. Been to Mass here? → Yes / No / **Not sure** |
| **Choosing it never produces an error** and never blocks submit | It is a valid, complete answer |
| **It produces reassurance, inline, immediately** | Selecting "I'm not sure" reveals one quiet line beneath the group: intent — *"That's completely normal. We'll help you find out — a lot of people don't know."* Announced `aria-live="polite"`. This is delighter §6.3 |
| **It is stored as `unknown`, never mapped to a default** | `docs/BACKLOG.md:98` (DOM-3): `"catechumen"` — meaning *unbaptized* — is the silent default in CSV import (`lib/csv-import.ts:229`) and kiosk walk-in (`hooks/use-walk-in.ts:22`). **An unlabelled row asserts someone was never baptized.** This form must never make that assertion on a stranger's behalf |
| **It routes to a human, visibly** | An inquiry with any `unknown` lands in the queue flagged **"Needs a conversation"**, with the exact question the director should ask rendered verbatim (§7.4). Uncertainty becomes a work item, not a data defect |

Generalised as the **Answer-with-Uncertainty** pattern, §8.10.

---

## 5. Confirmation and expectation-setting

### 5.1 What the success screen must contain

In order. (Wording is content.md's; the *structure and the promises* are UX's.)

1. **Named acknowledgment.** "Thank you, {firstName}." Uses the name they gave, not "Thank you!".
2. **Echo of what we received** — the contact method, rendered back verbatim. This is how a typo
   gets caught (`maria@gmial.com` is visible here in a way it never was while typing), and it is the
   proof-of-receipt an anxious person is actually looking for.
3. **"I made a typo" link** → reopens the form pre-filled, **amending the same inquiry** via the same
   `submissionId`. It does not create a second one.
4. **What happens next**, three concrete steps, no dates we cannot keep:
   - Someone from the OCIA team reads this (a person, named role, not "our system").
   - They will reach out by {the method they gave}.
   - You'll have a conversation — no commitment, no test, no paperwork.
5. **The most important sentence on the screen:** *"You haven't committed to anything. You can stop
   at any point, and no one will pressure you."* For the anxious stranger this is the line that
   makes the difference between an inquiry and a withdrawn inquiry.
6. **The self-service escape:** the office phone number and *"If you haven't heard from us within a
   week, please call — sometimes email goes astray and we'd hate to miss you."*
7. **Reference code**, small, plain, at the bottom — for the phone call at step 6.
8. **Optional next steps, only if real:** Mass times; the date of the next inquiry session **only if
   a session actually exists in the data** — otherwise omit the whole block rather than render a
   placeholder. `reports/index.tsx:74-77` (buttons with no `onClick`) and the Stage Tracks grip
   handle that promises reordering it cannot do (`settings/index.tsx:1417-1419`, `:1262-1264`) are
   the anti-patterns.

### 5.2 What it must NOT do

| Never | Why |
|---|---|
| Promise "within 24 hours" / "within 2 business days" | A volunteer-run parish office cannot guarantee it. A broken promise on first contact is worse than no promise. **Promise only what the parish controls: that a person will read it, and that the inquirer may call if a week passes** |
| Auto-redirect or clear on a timer | The kiosk's auto-reset is right for a shared terminal (`kiosk:155-162`); it is wrong here. This is their phone. Let them read it, screenshot it, show it to their spouse |
| Say "check your email for a confirmation" unless one actually sends | If a transactional email exists, say so and name the address. If it does not, say nothing about email. This is the same class of defect as the kiosk "Save & Check In" that discards every edit (`docs/BACKLOG.md:154`, UX-4) — the worst UX bug in the app is a promise the code doesn't keep |
| Ask for anything else | No "while you're here, would you also…". The transaction is complete |
| Show confetti | §6 |

---

## 6. Delighters

Five. Warmth and reverence, not celebration. Each degrades under `prefers-reduced-motion` —
which requires the global block that does not exist yet (`docs/BACKLOG.md:149`, A11Y-7: zero
`prefers-reduced-motion` rules repo-wide, against ~20 motion effects, and note the `!important`
trap at `styles.css:445`, `:448`).

### 6.1 The season knows you *(liturgical)*

The app **computes the liturgical calendar and uses it decoratively only** — a 3px colour stripe on
a calendar cell (`session-calendar-cell.tsx:62-67`) and dashboard dots. `generateLiturgicalMap`
(`lib/liturgical.ts:69-107`) and `useLiturgicalDay` (`hooks/use-liturgical-day.ts`) already produce
the season, the day's name, the colour, and `easterVigil` / `daysUntilEasterVigil`.

**Two moments:**

- **On the form:** the header carries the current season's colour as a single restrained accent, with
  the **season named in text** — "Advent", "Lent", "Ordinary Time" — and one line of season-aware
  copy. Intent: *"We're in Lent — a good season to begin."* / *"It's Ordinary Time, which is a
  better name than it sounds."* content.md owns the lines; the requirement is one line per season,
  pre-written, never generated.
- **On the confirmation:** if the Easter Vigil date is known, one quiet sentence — *"The Easter Vigil
  is April 4th this year. That's the night people are received. No pressure — just so you can
  picture it."* For someone who has no idea what they've just started, being handed one concrete,
  beautiful, far-off image is the single warmest thing this product can do.

**Degradation:** the season accent is static colour and static text; there is no motion to reduce
except the first-paint fade, which lives inside the global block. **Never colour-only** — the season
name is always present as text (A18). If the liturgical query fails, the whole block is omitted, not
rendered grey.

**Dependency:** `docs/BACKLOG.md:100-102` — `SEASON_MAP` matches 0 of 6 romcal keys (DOM-5) and the
Easter Vigil countdown is off by one day in any US timezone (DOM-7). **Both must be fixed before
this delighter ships**, or it will confidently name the wrong season and the wrong date. A charming
detail that is wrong is worse than no detail.

### 6.2 The candle

On confirmed success, **one** small candle mark lights: a 900ms warm glow rising to full, the card
settling 4px, once. No confetti, no bounce, no repeat.

**Degradation:** under `prefers-reduced-motion`, the lit candle is simply present at full opacity on
first paint. No flicker, no scale, no settle.

**Explicit contrast:** the kiosk success screen runs `kiosk-pulse-ring` **infinitely** on a public
terminal (`styles.css:506-508`, A7). This animation is finite, single-shot, and under 1 second.

### 6.3 "I'm not sure" is a good answer

Selecting **I'm not sure** does not produce an error — it produces a quiet reassurance line that
slides in beneath the question over 200ms and is announced `aria-live="polite"`.

This is a delighter because it **inverts the expected punishment**. Every form this person has ever
filled has scolded them for not knowing something. This one thanks them.

**Degradation:** appears instantly, no height transition. The announcement is unaffected.

### 6.4 The name echo

Once the first-name field blurs with ≥2 characters, the page warms: the submit button's label becomes
personal (intent: *"Send my introduction"* → the confirmation opens with *"Thank you, Maria."*), and
the optional section's label uses their name. **On blur only, never per keystroke** — a label that
mutates while you type is unsettling, not delightful.

**Degradation:** no motion involved. It degrades trivially and completely.

### 6.5 The saved-draft whisper

After the user has content in ≥2 fields, **one** line appears beneath the form: intent — *"Saved on
this device. You can close this and come back."* It fades in once over 300ms and **never appears
again**, never blinks, never counts, never says "Saving…".

This is a delighter because it answers, unprompted, the exact fear the whole flow is built around.
It is also the honest inverse of the app's worst bug (`docs/BACKLOG.md:154`, UX-4: a screen that says
"Save & Check In" and discards every edit) — here the claim is true, and it is stated once, quietly.

**Degradation:** no fade; the line is simply present from the moment it qualifies.

---

## 7. The staff review queue

### 7.1 Status model — the missing middle step

```mermaid
stateDiagram-v2
    [*] --> New: public submit
    New --> Contacted: "Mark as contacted"<br/>records who + when
    New --> Duplicate: auto-detected or manual
    Contacted --> Admitted: Type Proposal + explicit confirm<br/>→ creates participant
    Contacted --> Declined: reason required
    New --> Declined: reason required (spam, obvious duplicate)
    Duplicate --> Merged: merge into the original inquiry
    Duplicate --> New: "Not a duplicate" (splits permanently)
    Declined --> Contacted: Reopen (from Archived filter)
    Admitted --> [*]: lives on as a participant
    Declined --> [*]: archived, never deleted
    Merged --> [*]
```

**`Contacted` is load-bearing.** A director does not admit someone off a web form — they have the
intake conversation first (`docs/domain/OCIA-DOMAIN.md:39`: *"You do an intake conversation with each
one: are you baptized? Do you have a certificate? Are you married, and if so, how? This conversation
determines everything downstream"*). A New → Admitted model would force the director to either admit
prematurely or leave everything in New, and the queue would stop meaning anything within a month.

**Nothing is ever hard-deleted.** Declined and merged inquiries are archived and reachable by filter.
(In the spirit of `docs/BACKLOG.md:123`, DB-8.)

### 7.2 Triage list

| Aspect | Design |
|---|---|
| **Default sort** | **Oldest first.** Someone waiting nine days outranks someone from this morning. This is the opposite of every other list in the app and it is deliberate: the queue's job is to surface neglect |
| **The primary column is age** | "Waiting 9 days", with escalating typographic weight at 3 days and 7 days. **Weight and wording, not colour alone** — no red-only signal |
| **Row content** | Name · waiting-for · contact method icon · **the first line of their message** · derived-type suggestion with confidence · "Needs a conversation" flag · duplicate marker. Showing the message in the row is what makes triage fast — the director can tell in one glance which three of the eleven need a call today |
| **Filters** | Status, needs-conversation, has-duplicate, date range. **In URL search params via `validateSearch`**, not `sessionStorage`. The app's list state is `sessionStorage`-persisted (`participants.tsx:110-130`, `sponsors.tsx:92-112`) which makes filtered views unshareable and unbookmarkable — a director cannot send "here are the four people nobody has called" to a coordinator. `sessions.tsx:28-30` already shows the app knows how |
| **Row activation** | Whole row, ≥44px, opens the Sheet. Keyboard-activatable as a row, not just a chevron (`participants.tsx:378` is a 24px chevron link) |
| **View toggle** | Table on desktop, cards on mobile, from one `table.getRowModel()` — the existing correct approach (`participants.tsx:684`, `:764`) |
| **Selection** | Checkbox column → Selection Action Bar, §7.6 |

### 7.3 Detail view (Sheet)

- **A visible close button.** `showCloseButton` stays default. On a tablet there is no Escape key and
  the current Sheets leave a ~10vw overlay strip as the only exit (A23; `participants.tsx:1090`,
  `sponsors.tsx:994`).
- **Their answers, verbatim, in the order they answered them.** No re-ordering into "our" schema.
- **Unanswered optional fields render as "not answered"**, explicitly, rather than being omitted.
  The director must be able to tell *"she said no"* from *"we never asked"* from *"she skipped it"* —
  three different facts that all look identical as a blank.
- **Their message is never truncated and sits near the top.** It is the most informative thing on
  the screen.
- **Contact block:** `tel:` and `mailto:` links (pre-filled subject and greeting), and a **Mark as
  contacted** control that records *who* and *when*. Repeatable — a second attempt logs a second
  entry, because "called twice, no answer" is the fact that justifies a decline.
- **Inquiry notes**, append-only, on the *inquiry* — the intake conversation is captured before any
  participant record exists. (Do **not** copy the participant notes implementation: it prepends into
  a single `notes` text column with a `[Author — Date]` stamp that is re-parsed for display, so notes
  cannot be edited or deleted individually and a user typing `[something]` corrupts the parse —
  `participants/$id.tsx:455-472`, `:1129-1154`.)
- **Duplicate panel** when applicable, §7.5.
- **Type Proposal card**, §7.4.
- **Decision bar** pinned to the bottom of the Sheet: Mark as contacted · Admit · Decline.

### 7.4 Deriving the canonical type without being a canon lawyer

**The app proposes. The director disposes. There is never a silent default.**

The form collects three facts — `baptized` (yes/no/unknown), `catholicBaptism` (yes/no/unknown/n-a),
`traditionText` (free text). The **Type Proposal card** maps them:

| baptized | Catholic? | Proposal | Confidence | Card behaviour |
|---|---|---|---|---|
| No | — | **Catechumen** (`catechumen`) | High | Proposed, still requires explicit confirm |
| Yes | Yes | **Confirmation Candidate** (`confirmation_candidate`) | High | Proposed, still requires explicit confirm |
| Yes | No | **Candidate** (`candidate`) | Medium | Proposed + *"confirm the tradition when you speak"* |
| Yes | No, **and** `traditionText` matches a known-invalid tradition | **No proposal — "Needs review"** | — | Flags: *"Baptism in this tradition is generally not recognised as valid. Verify before setting a type."* Lists LDS, Jehovah's Witness, Oneness Pentecostal (`docs/BACKLOG.md:103`, DOM-8). **It does not silently propose Catechumen** |
| Any `unknown` | — | **No proposal — "Needs a conversation"** | — | Renders the exact question to ask: *"Ask: do you know the church, and roughly the year? We can write and request the certificate."* |

**Card anatomy — four parts, all required:**

1. **The proposal**, in the human label. `PARTICIPANT_TYPE_LABELS` (`lib/types.ts:97-102`) already
   reads *"Candidate (baptized non-Catholic)"*. **The raw string `confirmation_candidate` is never
   shown to a human.**
2. **The reason, in their words:** *"Because they told us they were baptized in a Lutheran church."*
   The director can audit the inference in one second without knowing the rules.
3. **The consequence, in one line:** *"Candidates are received into full communion — they are not
   baptized again."* This is what turns a coordinator into someone who can make the call.
4. **An explicit confirm.** The proposal is **never pre-submitted**. The director actively selects.
   This is the direct answer to DOM-3 (`docs/BACKLOG.md:98`): a default that asserts someone was
   never baptized is a canonical claim the software has no business making.

Also surfaced on the card: an **"I'm not sure either"** action that files it back to Contacted with
a note, rather than forcing a decision. The director is allowed to not know too.

> **Dependency, must be flagged in the admit flow:** `getTrackForType` (`lib/types.ts:91-93`)
> collapses catechumens and candidates onto one track, so admitting a Candidate today places them on
> a track that offers the Rite of Acceptance, Rite of Election, and Scrutinies — **canonically
> impossible for a baptized person** (`docs/BACKLOG.md:96`, DOM-1). And "Reception into Full
> Communion", the defining rite for candidates, does not exist in the app at all
> (`docs/BACKLOG.md:97`, DOM-2). Admitting a candidate is correct here and broken downstream; DOM-1
> and DOM-2 are prerequisites for this feature being *useful*, not just present.

### 7.5 Duplicate handling

**Detection** (server-side, on insert; and on display):

- Same email, case-insensitive and trimmed
- Same phone, digits only
- Same normalised first + last name within 12 months
- Matched against **both `inquiries` and `participants`**

**The public submitter is never blocked, never warned, never told.** A person who isn't sure their
first submission went through will submit again — punishing that is the worst available outcome. We
accept it silently and merge it on our side. The idempotency key (§3.5) already eliminates the
double-tap case before it reaches this logic.

**In the queue:**

| Case | Presentation | Primary action |
|---|---|---|
| Duplicate of another **inquiry** | The group collapses to **one row** with a "2 submissions" marker. The detail view stacks both, newest first, with a diff of what changed (*"added a phone number"*) | **Merge** (keeps newest values, both timestamps, one inquiry) · **Not a duplicate** (splits permanently, never re-flagged) |
| Duplicate of an existing **participant** | The row reads *"Already in the program — Maria García · active · 2026–27"* with a link to the record | **Link to existing** replaces Admit. Optionally appends the message as a note on the participant |

The participant case matters most: it is the precise scenario UX-1 warns about, where a director
re-enters data that already exists. Here we make the existing record impossible to miss.

### 7.6 Bulk actions — the app's first (CAP-5)

`docs/BACKLOG.md:208` records that bulk actions exist **nowhere**, and that a Rite of Acceptance for
fifteen people is fifteen separate forms today. The queue is the right place to establish the
pattern, because duplicates and spam arrive in batches.

| Aspect | Design |
|---|---|
| **Selection** | Checkbox column, ≥44px hit area (the import wizard's checkboxes are **14px** — `import-sponsors-modal.tsx:530`, A16b, and unlabelled). Shift-click range select. Every checkbox has an `aria-label` naming the person |
| **Select-all** | Header checkbox selects the **filtered** set and says so explicitly: *"Select all 14 matching"*, with a separate *"Select all 63"* if the filter is narrower than the data. Never ambiguous about scope |
| **Action bar** | Appears when ≥1 row is selected. Desktop: below the toolbar. Mobile: fixed above the floating tab bar (`Header.tsx:295`), respecting the `h-20` spacer (`__root.tsx:72`). Contains the count, the actions, and **Clear selection** |
| **Allowed bulk actions** | **Mark as contacted** · **Archive** · **Decline with one shared reason** · **Export selected** |
| **Banned: bulk Admit** | Admitting requires a per-person canonical type decision. A bulk admit would have to pick a default type — which is precisely DOM-3 (`docs/BACKLOG.md:98`) at scale. **The refusal is the design point**, and the UI should say why when a director selects rows and looks for Admit: *"Admitting sets each person's type, so it's done one at a time."* |
| **Confirmation** | Names the blast radius and the count in the button, following the strongest existing convention (`settings/index.tsx:789-791`: *"Delete N participants & cohort"*) |
| **Execution feedback** | Live *"Updating 7 of 12"* counter (model: `import-participants-modal.tsx:600`) with progress, and **cancellable** |
| **Result reporting** | **Per-item, never a single pass/fail.** Reuse the import wizard's result model — n succeeded / n skipped / per-row error list (`import-participants-modal.tsx:612-643`), which `docs/design/UX-PATTERNS.md` §4.2 calls the best error handling in the app. The anti-pattern is the cohort delete, which loops serially behind a bare spinner with no progress count (`settings/index.tsx:577-579`) |
| **Partial failure** | Successful items stay done; failed items stay selected with their errors attached, so **Retry failed** operates on exactly those |
| **Undo** | Bulk actions land in the Inline Undo Strip as a group: *"Archived 6 inquiries — Undo"* |

---

## 8. New reusable patterns this feature establishes

The explicit ask. Each is named, defined, and given adoption targets. **1–6 are load-bearing** —
they are the ones the rest of the app is measurably missing.

### 8.1 State Ladder *(load-bearing)*

**Definition.** Any surface backed by a query renders in exactly this order, with no fall-through:
`isError → isPending → empty → data`. Shipped as a small `<QueryState>` component (or a
`useQueryState` hook returning a discriminated union), so the ordering cannot be got wrong by hand.

**Why.** `grep -rn "isError" src/` returns nothing (`docs/BACKLOG.md:151`, UX-1). Every list renders
its *empty state* on failure, telling a director their data does not exist.

**Adopt later:** participants list (`participants.tsx:670-674`) · sponsors list — the fail-open bug
where neither branch renders (`sponsors.tsx:546`, `:956`, UX-2) · sessions (`sessions.tsx:167-171`) ·
dashboard, where `loadingParticipants` is destructured and never used (`index.tsx:71`) · reports,
which paints zeros indistinguishable from real zeros (`reports.tsx:255-261`, `:288`) · settings,
which renders "No stages configured" during load (`settings/index.tsx:442-444`) · kiosk roster
(`kiosk:493`, §7.9).

### 8.2 `ErrorState` card *(load-bearing)*

**Definition.** The mandatory sibling of `EmptyState`. Same visual shape as the app's genuinely good
empty states (Appendix A rule 4; model `participants/$id.tsx:1109-1123`) but carrying: what failed in
plain language · a **Retry** wired to `refetch()` · a secondary escape (Back, or a phone number on
public surfaces) · technical detail behind a collapsed "Details".

**Why.** Appendix A rule 5 already states *"Every empty state needs an error sibling"* and notes
*"This rule is currently violated everywhere."* This makes the sibling exist.

**Adopt later:** every one of the ~14 existing empty states, and the four "not found" dead ends that
conflate network error, 500, and RLS denial (`participants/$id.tsx:124-130`, `sponsors/$id.tsx:160-168`,
`session-detail-content.tsx:131-137`, `sessions/$id.attendance.tsx:119-125`).

### 8.3 `OptionalSection` *(load-bearing)*

**Definition.** A thin wrapper over `Disclosure` that:
(a) derives `filledCount` from one declared field descriptor, so it cannot drift from the fields;
(b) applies `inert` + `aria-controls`/`id` to the collapsed panel;
(c) **rejects required validators inside it** at development time;
(d) renders a ≥44px toggle row;
(e) uses reward framing — *"3 added"*, never *"0 of 7"*, never a progress ring.

**Why.** `Disclosure` is the best pattern in the app and one `inert` away from being safe on a public
surface (§2.2).

**Adopt later:** the three disclosures in `participants/new.tsx:267`, `:505`, `:608` · sponsor create
(`sponsors/new.tsx`) · the grid-rows disclosures in participant detail
(`participants/$id.tsx:1035-1041`, `:1275-1281`, `:1623-1629`), which have the same tabbable-when-
collapsed defect (A19).

### 8.4 `useDraft` — draft preservation *(load-bearing)*

**Definition.** `localStorage`-backed under `ocia:draft:<formId>`; debounced write plus a
`pagehide`/`visibilitychange` flush; TTL; `clear()` **only** on confirmed success; a visible restore
affordance with an inline **Start over**. Companion to — not replacement for — `usePersistedState`
(`hooks/use-persisted-state.ts:12`), which is `sessionStorage` and correct for UI state.

**Why.** The app has **no unsaved-changes guard of any kind** — zero matches for `beforeunload` or
`useBlocker` (`docs/design/UX-PATTERNS.md` §9). Escape on a Sheet silently discards a half-entered
participant record (`sponsors/$id.tsx:346-354`).

**Adopt later:** `participants/new.tsx` · `sponsors/new.tsx` · kiosk walk-in (`kiosk:907-1067`) ·
session create · every inline editor in `participants/$id.tsx`. Paired with a router blocker this
closes the "Sheet dismissal destroys edits" finding.

### 8.5 Idempotent Submit *(load-bearing)*

**Definition.** Every create mutation carries a client-generated `submission_id` persisted with the
draft; the server treats it as a unique key so retries update rather than duplicate.

**Why.** `docs/design/UX-PATTERNS.md` §7.6 problem 2: a kiosk walk-in retry after a partial failure
creates a duplicate participant. The same shape of bug is latent in every create flow.

**Adopt later:** kiosk walk-in (`kiosk:252-271`) · participant create · sponsor create · CSV import
rows (which are row-by-row `INSERT`, non-transactional, so a mid-file retry duplicates —
`docs/domain/OCIA-DOMAIN.md:787`).

### 8.6 Inline Undo Strip *(load-bearing)*

**Definition.** A single `aria-live="polite"` strip pinned under the page toolbar, showing the most
recent reversible action for 8 seconds with an **Undo**, then collapsing. It appears **only after the
mutation resolves successfully** — never optimistically, never in a `finally`.

**Why.** There is no toast system at all (`docs/BACKLOG.md:153`, UX-3) and this feature should not
wait for one. A corner toast is also the wrong shape for a tablet held in two hands. And because the
strip is gated on resolution, it structurally cannot reproduce UX-9 (dialogs that report success on
failure — `settings/index.tsx:570-585`, `:829-841`).

**Adopt later:** participant delete · sponsor delete · **stage delete, which has no confirmation at
all** (`settings/index.tsx:1444-1450`, UX-8) · attendance save · cohort activation, where "Set
Active" disables with no spinner and nothing visibly happens (`settings/index.tsx:652`).

### 8.7 Selection Action Bar

**Definition.** Checkbox column with labelled ≥44px targets · shift-range select · filtered
select-all with an explicit count · an action bar that appears on selection and states the count ·
per-item result reporting borrowed from the import wizard · **Retry failed** on partial failure.

**Why.** CAP-5 (`docs/BACKLOG.md:208`) — no bulk anything exists, and the canonical example is a
Rite of Acceptance for fifteen people as fifteen separate forms.

**Adopt later:** participants list (bulk stage transition — the CAP-5 case exactly) · sponsors list ·
sessions list · the import review table, which already has per-row checkboxes and is one refactor
away.

### 8.8 Proposal + Confirm (decision assist)

**Definition.** Wherever the app knows enough to guess but not enough to be right: show the
proposal · the plain-language **reason** · the **consequence** in one line · and require an explicit
human confirm. **Never pre-select a canonically consequential default.**

**Why.** DOM-3 (`docs/BACKLOG.md:98`): a silent `"catechumen"` default asserts someone was never
baptized. That is a claim about a sacrament, made by a text parser.

**Adopt later:** CSV import type inference (`lib/csv-import.ts:229`) · kiosk walk-in type pills,
which already have good plain-language hints and just need the confirm semantics (`kiosk:901-905`) ·
stage-transition target suggestion · sacrament validity (DOM-8).

### 8.9 Public Shell

**Definition.** A fourth shell in the `__root.tsx:51-82` branch: no `Header`, no `ContentShell`, no
mobile tab bar, no sidebar variable injection — instead a lightweight public header (parish name,
office phone) and a public footer (address, Mass times, privacy line). Route added to
`PUBLIC_ROUTES` (`__root.tsx:107`).

**Why.** The shell selector currently has three branches — fullscreen (`/login`, `/auth`), kiosk, and
app — and no case for a public *content* page. Without this, `/inquire` renders the authenticated
navigation to an anonymous stranger.

**Adopt later:** any future public page — Mass times, event RSVP, a "request a baptismal record"
form.

### 8.10 Answer-with-Uncertainty

**Definition.** Every question a user can plausibly not know the answer to gets an explicit
**"I'm not sure"**. Choosing it is never an error, never blocks, is stored as `unknown` (never
mapped to a default), and **routes to a human step that is visible in the staff UI**.

**Why.** §4.5, and `docs/domain/OCIA-DOMAIN.md:39`. Uncertainty is the normal state of an inquirer,
and the software should model it rather than launder it into a false fact.

**Adopt later:** kiosk walk-in type choice · `sacraments_received.proof_provided` (currently a
boolean where "we think so, the certificate is coming" is the common truth) · marriage status
(DOM-9) · baptism validity (DOM-8, where "doubtful" is a real canonical category with nowhere to
live).

---

## 9. Accessibility by design

Designed in, not retrofitted. Baseline for context: **2 `aria-label`s in the entire app**, **62 of 67
`<label>`s unassociated**, **0 `aria-live` regions**, **0 `prefers-reduced-motion` rules**, **0
design-system variants reaching 44px** (`docs/design/UX-PATTERNS.md` §8).

### 9.1 Keyboard flow — public form

Tab order, exactly:

```
skip-link ("Skip to the form")
  → [restore-draft note: Start over]        (only if a draft was restored)
  → First name → Last name → Email → Phone
  → Baptized? radio group                    (arrow keys within; one tab stop)
      → [Catholic? radio group]              (conditional; inserted in place)
      → [Which church? text]                 (conditional)
  → Reassurance line                          (NOT focusable — aria-live only)
  → Message textarea
  → "Tell us more (optional)" toggle          (Enter/Space toggles)
      → 7 optional fields                     (ONLY when open — `inert` when closed)
  → Submit
  → Office phone link → Mass times → privacy line
```

**Critical:** the collapsed optional panel is `inert`, so tab goes toggle → Submit. Without this
(D1, §2.2) a keyboard user falls into seven invisible fields with no way to know where they are —
which is a dead end on a public surface, not a nuisance.

### 9.2 Focus management

| Event | Focus goes to |
|---|---|
| Page load | Nothing is auto-focused. **No autofocus on a public form** — it scrolls the page unpredictably and pops the mobile keyboard over the reassurance copy. (The kiosk deliberately does the same for the same reason — `kiosk:164-169`) |
| Draft restored | Stays at the top; the restore note is announced politely, not focused |
| Submit fails validation | **The error summary heading** (`tabIndex={-1}`), not the first field |
| Summary item activated | Its field, scrolled into view with the label visible above the fold |
| Conditional field revealed (5a/5b) | **Focus does not move.** The user is mid-thought in a radio group. The new field is announced via the group's live region and is the next tab stop |
| Submit fails on the network | The error region (`role="alert"`, `tabIndex={-1}`) |
| Submit succeeds | The confirmation `<h1>` (`tabIndex={-1}`) |
| Optional section opened by click | First field inside |
| Optional section opened by draft restore | **Focus does not move** — nothing was requested |
| Queue row → Sheet opens | The Sheet's title (Radix handles this if we do not fight it) |
| Sheet closes | **The row that opened it.** Radix returns focus correctly; the risk is unmounting the row underneath, so preserve it |
| Bulk action completes | The action bar's result summary |
| Undo activated | The restored row |

Note the inline-confirm hazard: replacing a row with a confirm block **destroys focus** — the button
just activated unmounts and focus falls to `<body>` (`sponsors/$id.tsx:709-716`,
`participants/$id.tsx:2033-2065`). The **Start over** inline confirm (§3.4) must move focus to the
confirm's first button explicitly.

### 9.3 Announcements

| What | Mechanism |
|---|---|
| One `aria-live="polite"` status region per surface, in the shell | Announces: draft restored · draft saved (once) · reassurance on "I'm not sure" · auto-retry success · queue result counts · bulk progress · undo availability |
| Submit failure | `role="alert"` (assertive) — the only assertive announcement in the flow |
| Field errors | `role="alert"`, applied only once the error is rendered post-submit |
| In-flight | The submit button's own label change is announced via `aria-live="polite"` on the button's text node; **no separate spinner announcement** |
| Draft-saved whisper | Announced exactly once — reset the live region's content afterwards so it cannot re-announce |

### 9.4 Labels and semantics

- Every field: `<label htmlFor>` + `useId()`. **No placeholder-as-label anywhere** (`settings/index.tsx:693-704`, `:1423-1430` are the anti-pattern: inputs with no label element at all).
- Radio groups: `<fieldset>` + `<legend>` carrying the question. The legend is the question — do not duplicate it as a heading above.
- Hints (e.g. *"We'll only use this to reach you"*) get their own id and join `aria-describedby` alongside the error id.
- One `<h1>` per view, sequential levels (A25 — `settings/index.tsx` renders six `<h1>`s).
- Decorative icons `aria-hidden="true"` (A28).
- Status badges render `<span>`, not `<div>` (A29 — `ui/badge.tsx:27-35`).
- Every icon-only control in the queue carries an `aria-label` (A3 — ~25 controls in the app announce as "button" today, several destructive).

### 9.5 Touch and pointer

| Surface | Floor |
|---|---|
| Public form — all controls | **≥44px** |
| Public form — primary submit | **≥56px**, matching the kiosk floor (`kiosk:798`, `:1046`). A nervous person on a phone is the worst-case pointer in the product |
| Radio options | Full-width rows, ≥56px, the whole row a target — not a 20px circle |
| Optional-section toggle | ≥44px row (D3) |
| Queue rows, checkboxes, action bar | ≥44px |

The design system reaches **none** of these — the largest variant is `Button size="lg"` at 40px
(`ui/button.tsx:24-31`), `Switch` is 18px, the import checkbox is 14px
(`docs/design/UX-PATTERNS.md` §6.1). This feature needs a `@media (pointer: coarse)` size floor
(A11Y-6, `docs/BACKLOG.md:148`) or its own sizing; `ui.md` owns which.

Also: add a `-webkit-tap-highlight-color` reset, absent app-wide, so iOS does not draw a grey flash
over the press states (`docs/design/UX-PATTERNS.md` §6.5).

### 9.6 Input aids

- `autocomplete`: `given-name`, `family-name`, `email`, `tel`, `bday`, `address-level2`, `language`.
  **Currently the app sets no autocomplete tokens on any name/email/phone field**
  (`docs/design/UX-PATTERNS.md` §3.5), so OS autofill assists with nothing. On a phone, autofill is
  the difference between four taps and forty.
- `inputMode`: `email`, `tel`, `numeric`.
- **Date of birth accepts typed entry.** `ui/date-picker.tsx` is calendar-only with no year/month
  dropdowns (`ui/date-picker.tsx:30-40`, `ui/calendar.tsx:22`), opens on the current month
  (`:50`), and **cannot be labelled at all** — `DatePickerProps` is `{ value, onChange, className }`
  (`:14-18`), so no `<label htmlFor>` can attach. Entering a 1961 birthdate means hundreds of chevron
  clicks. On this form, DOB is a plain typed field with a permissive parser. (Fixing `DatePicker`
  properly is `docs/design/UX-PATTERNS.md` P2.)
- **Virtual keyboard:** reuse `hooks/use-virtual-keyboard.ts` (`:19-20`). When the keyboard is open,
  the sticky submit **unsticks and scrolls with the content** rather than being translated. This is
  the simpler of the two kiosk strategies (`kiosk:348` shrinks the container; `kiosk:947-956`
  translates the card and only recomputes on keyboard-height change, not on focus change — the more
  fragile one).

### 9.7 Reduced motion, colour, and reflow

- **Every animation in §6 lives inside the global `@media (prefers-reduced-motion: reduce)` block**,
  which must be created (A11Y-7 — zero rules today). Note the `!important` trap: `styles.css:445`,
  `:448` mean the reduced-motion rule needs `!important` of its own.
- **No meaning by colour alone.** Liturgical season always names itself in text (A18). Proposal
  confidence is a word. Waiting-time escalation uses weight and wording.
- **320px width and 200% zoom** must both work. The sticky submit must never occupy more than ~15%
  of the viewport height.
- Contrast: avoid `text-muted-foreground/NN` opacity modifiers, which already drop below AA
  (`styles.css:35`, A17). `ui.md` owns the palette; this is a constraint on it.

### 9.8 Minors, privacy, and bots

- **Minors.** `docs/BACKLOG.md:86` (PRIV-2) notes confirmation candidates are frequently 13–17 and
  nothing distinguishes them. This design does **not** gate the public form with an age question —
  a required "are you a minor?" on the first screen is chilling and easily lied to. Instead:
  (a) one plain line near the submit, informational not blocking: *"If you're under 18, it's best if
  a parent or guardian signs up with you"*; (b) an optional DOB in the expandable; (c) the queue
  shows an explicit **"Age unknown"** state and requires the director to record minor status before
  admitting. **Flagged as an open question for the privacy owner** — the UX position is that consent
  is obtained in the human conversation, not by a checkbox from a 15-year-old.
- **Consent copy, not a consent checkbox.** A required checkbox adds friction and a failure mode
  without adding meaningful consent. One sentence stating who sees this and what it is used for,
  above the submit.
- **No CAPTCHA.** It is a direct barrier to our anxious user, an accessibility failure, and a
  third-party request on a poor connection. Instead: a honeypot field (`aria-hidden`, `tabindex="-1"`,
  off-screen — never `display:none`), a time-to-complete floor (a sub-3-second submit is a bot), and
  a server-side per-IP rate limit. Bot submissions are **accepted silently** and land with
  `status: spam`, hidden from the default queue filter. Never show a human a "you look like a robot"
  screen.
- **RLS dependency:** the `inquiries` table needs `INSERT`-only for `anon` and no `SELECT`. Current
  policy is `FOR ALL USING (true) WITH CHECK (true)` with no `TO` clause, granting to `PUBLIC`
  including `anon` (`db/setup-rls.ts:31-35`; `docs/BACKLOG.md:64`, SEC-4). **A public write endpoint
  against the current policy set exposes every table.** SEC-3 and SEC-4 are hard prerequisites for
  shipping this route publicly.
- **`robots.txt`** currently has an empty `Disallow:` (`docs/BACKLOG.md:68`, SEC-8). `/inquire`
  *should* be indexable — that is half the point — but only once auth is real. Until then the whole
  site stays disallowed.

---

## 10. Dependencies and open questions

**Hard prerequisites (this feature is unsafe or wrong without them):**

| Item | Why it blocks |
|---|---|
| SEC-3 + SEC-4 (`docs/BACKLOG.md:63-64`) | A public write endpoint against `FOR ALL USING(true)` for `anon` exposes every table |
| DOM-5, DOM-7 (`docs/BACKLOG.md:100`, `:102`) | The liturgical delighter would name the wrong season and the wrong Easter Vigil date |
| A11Y-7 (`docs/BACKLOG.md:149`) | Every delighter in §6 depends on the global reduced-motion block existing |
| DOM-1, DOM-2 (`docs/BACKLOG.md:96-97`) | Admitting a Candidate places them on a track offering rites they cannot receive, and the rite they *can* receive does not exist |

**Open questions for peers and owners:**

1. **Transactional email.** Does a confirmation email send? If not, the confirmation screen says
   nothing about email (§5.2). Needs an answer before content.md finalises.
2. **Minor consent** (§9.8) — privacy owner's call; the UX position is documented above.
3. **Where the pending-walk-in banner goes.** `participants.tsx:436-463` is a second, parallel review
   surface. Long term there should be one queue. Out of scope here; flagged so it does not become two
   permanently.
4. **Office phone number and Mass times as parish settings** — currently the settings page has no
   home for them, and hardcoding them blocks CAP-9 (`docs/BACKLOG.md:212`).
5. **Reference-code format** — content.md's call. Constraint from UX: readable aloud over the phone,
   no ambiguous characters (no `0`/`O`, no `1`/`I`/`l`).
