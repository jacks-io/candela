# Public OCIA Sign-Up — Domain Design

**Audience:** engineers and AI agents implementing the public sign-up feature, and the OCIA director who
will live with it.
**Status:** design only. Nothing in `src/` has been modified.
**Authority:** [`../../domain/CATHOLIC-CONTEXT.md`](../../domain/CATHOLIC-CONTEXT.md) governs anything
canonical; [`../../domain/OCIA-DOMAIN.md`](../../domain/OCIA-DOMAIN.md) governs program operations. Where
this document and those disagree, they win.

Statements of Catholic practice are marked **[universal]** (fixed — do not "improve") or
**[configurable]** (varies by diocese/parish — belongs in settings, not a constant).

---

## 0. The three prior decisions

| # | Decision | Verdict |
|---|---|---|
| 1 | Sign-ups go to a moderated review queue, not straight into a cohort | **Right, wrong word.** See §0.1. |
| 2 | Sign-ups land in a new `inquiries` table, separate from `participants` | **Right, and for a stronger reason than stated.** See §0.2. |
| 3 | The public form does not ask people to self-select their type | **Right, and the strongest of the three.** See §0.3. |

### 0.1 — "Moderated review queue" will make engineers build the wrong thing

The word *moderation* implies approve/reject. **The Church does not reject inquirers.** There is no
canonical or pastoral basis for refusing to evangelize someone who asks. A person in an irregular
marriage, a person with a criminal record, a person who is hostile, a person who shows up drunk — every
one of them is welcome in the Inquiry period, which exists precisely to be open-ended and non-committal
(`src/lib/default-stages.ts:2-8`; OCIA-DOMAIN.md §1, "open sessions, unstable roster").

What is withheld from someone who is not ready is not *admission* — it is the **Rite of Acceptance**, the
threshold rite months later, which does require the pastor's and director's judgment **[universal]**.

So: build an **intake queue**, not a moderation queue. Its primary action is *"log the conversation,"* not
*"approve."* Outcomes are `admit` / `refer` / `hold` / `no_response`, with `decline` a rare,
reason-required, director-only exception (spam, abuse, or a safeguarding determination made outside this
app). If the UI ever shows a red "Reject" button next to a person's name, the feature is wrong.

### 0.2 — The separate table is load-bearing, not just tidy

`participants.type` and `participants.cohort_year` are both `notNull` (`src/db/schema.ts:147-149,158`),
and `current_stage_id` is a `notNull` FK (`src/db/schema.ts:150-152`). **A participant row cannot exist
without a type, a cohort, and a stage.** That is the mechanical reason the separate table is required: it
is the only way "baptismal state not yet determined" is representable at all. Decision 2 is what makes
decision 3 enforceable.

One consequence the decision did not account for: the kiosk walk-in flow already creates a review queue,
by writing `participants` with `status: "pending"` (`src/hooks/use-walk-in.ts:23`, count badge at
`src/hooks/use-walk-in.ts:40-56`). That will now be the **second** review queue with different semantics
— and the walk-in one defaults `type` to `"catechumen"` (`src/hooks/use-walk-in.ts:22`), the exact bug
this feature exists to avoid. **Recommendation:** migrate the walk-in flow to write `inquiries` too, or
directors will have two inboxes that disagree.

### 0.3 — Self-selection is unreliable in all three directions, not one

The stated rationale (catechumen means *unbaptized*, and DOM-3 shows silent defaulting is already live at
`src/lib/csv-import.ts:229` and `src/hooks/use-walk-in.ts:22`) is correct but understates the case.
People misclassify themselves in every direction:

- A lifelong churchgoer who was **dedicated** but never baptized (Baptist, Quaker, Salvation Army) will
  tick "baptized" with complete sincerity.
- Someone baptized in a Oneness Pentecostal congregation believes they were baptized; canonically they
  were not (§3).
- "I was raised Catholic" frequently means *raised in a Catholic household* and baptized Methodist at a
  grandmother's church.
- Since 2020, a number of people **baptized in Catholic parishes** have discovered their baptisms were
  invalid because the minister said "*We* baptize you…" **[universal]** — so even `confirmation_candidate`
  is not safe to self-select.

Baptismal state is a determination from evidence, never a self-declaration (CATHOLIC-CONTEXT.md:460-469,
rule 3). The form's job is to gather *testimony*; the director's job is to reach a *determination*.

### 0.4 — The gap in all three decisions: nobody owns the queue

None of the three decisions says who watches the inbox or how fast. **This is the single largest
operational risk in the feature.** A public form that collects inquiries nobody answers is worse than no
form — it converts an interested stranger into a person who concluded the Church did not care enough to
call back. An assigned reviewer and an aging indicator are launch requirements, not follow-ups (see §4.6,
constraint 24).

### 0.5 — Blocking dependency, stated plainly

Today RLS is `FOR ALL USING (true) WITH CHECK (true)` with no `TO` clause on all ten tables
(`src/db/setup-rls.ts:31-35`; BACKLOG SEC-4), which grants `PUBLIC`, including `anon`. A public,
unauthenticated form pointed at that database **is an open write endpoint into the parish's sacramental
records**, and the existing public route already demonstrates the failure mode: the kiosk renders every
participant in the database when a session has no cohort (`src/routes/kiosk/$sessionId.tsx:46-49`;
BACKLOG PRIV-1).

This feature must not ship before SEC-4, or it must route every write through a server function with its
own authorization, validation, and rate limiting. Shipping it as a direct client insert would put a
parish's confidential pastoral data behind a public form. Say so to the director before building.

---

## 1. What we may licitly and pastorally ask a stranger

### 1.1 The governing principles

1. **A public form is hospitality, not intake.** It is the digital equivalent of someone catching the
   priest after Mass and saying "I'd like to know more." Nothing on it has canonical effect. Nothing on it
   is evidence. It exists to start a conversation and to make the person easy to call back.
2. **Everything canonical is elicited in conversation.** Marriage situations, prior sacraments, and
   irregular circumstances are pastoral matters handled by a human, in private, with judgment. They are
   not form fields.
3. **The form must not select against the people the Church most wants to reach.** This is the decisive
   argument, stronger than the privacy one. Someone divorced and civilly remarried who meets a required
   field labelled *"Marital status: … Convalidation Needed"* will close the tab. That person has just been
   turned away by a dropdown. The same is true of the parent who is not married to their partner, and of
   the person leaving a faith their family will not forgive them for leaving.
4. **Every answer is untrusted input about a possibly-unwilling third party.** An unauthenticated form
   accepts submissions about anyone, from anyone. Never collect data about a person who is not the
   submitter (a spouse's marital history, a sibling's baptism).
5. **Denomination of origin is GDPR Article 9 special-category data** (BACKLOG PRIV-2) and, in some
   families and countries, genuinely dangerous information (CATHOLIC-CONTEXT.md:429-431). It may be asked,
   optionally and gently (§3), but never rendered on a roster, a kiosk screen, or a default export
   (CATHOLIC-CONTEXT.md:498-501, rule 10).
6. **Assume the form is being filled in on a phone, in three minutes, by someone nervous.** Length is a
   pastoral property, not a UX one. Every field you add is a person who does not finish.

### 1.2 Field-by-field disposition

**Ask publicly** = safe on the unauthenticated form. **Ask at review** = the director's intake
conversation, recorded in the app. **Never on a form** = elicited only in conversation, recorded only with
judgment, by a human, at the point it becomes pastorally necessary.

| Field | Disposition | Why |
|---|---|---|
| First name, last name | **Ask publicly** — required | Minimum viable identity. |
| Preferred / name they go by | **Ask publicly** — optional | Cheap, and the first thing a good director gets right on the phone. |
| Email **or** phone (at least one) | **Ask publicly** — one required | Without this there is no inquiry, only a lost person. |
| Preferred contact method + best time | **Ask publicly** — optional | Materially raises the callback rate. |
| Town / city | **Ask publicly** — optional | Boundaries, campus, travel. Not the street address. |
| Full mailing address | **Ask at review** | Identity-grade PII; not needed to have a conversation. |
| "Are you 18 or older?" (yes/no) | **Ask publicly** — required | Minors need a guardian contact before any outreach, and often belong in youth confirmation rather than adult OCIA. See constraint 17; no minor flag exists today (BACKLOG PRIV-2). |
| Parent/guardian name + contact | **Ask publicly, conditionally** — required if under 18 | Safeguarding. Do not contact a minor without it. |
| Full date of birth | **Ask at review** | Needed eventually (`src/db/schema.ts:146`; diocesan Election forms ask for it) but never from a stranger on the open internet. |
| The baptism question set (§2) | **Ask publicly** — see §2 | Questions of *fact about their life*, not self-declarations of canonical status. This is the distinction that makes them askable. |
| Church/community of baptism + town | **Ask publicly** — optional, free text | §3. Free text, never a validity-coded dropdown. |
| Certificate/record on hand? | **Ask publicly** — optional | Sets the paperwork task early; certificates take weeks by mail (OCIA-DOMAIN.md §5). Must be visibly non-blocking. |
| Prior OCIA/RCIA participation, here or elsewhere | **Ask publicly** — optional | Changes the plan completely, and a returning inquirer deserves not to be treated as new. |
| Language preference | **Ask publicly** — optional | Practical, non-sensitive, and a bilingual parish needs it on day one. |
| Schedule / accessibility **needs** | **Ask publicly** — optional | "Needs," not diagnoses. "I can't do Wednesdays" and "I need a step-free room." |
| Is someone else coming with you? (name only) | **Ask publicly** — optional | Couples inquire together constantly. Capture the name; do **not** collect the other person's baptismal or marital data. |
| "How did you hear about us?" | **Ask publicly** — optional | The director has no other way to learn this (OCIA-DOMAIN.md §1 timeline table). |
| "Anything you'd like us to know, or a question you'd like answered first?" | **Ask publicly** — optional, free text | **The pressure valve.** This is where marriage situations, illness, doubt, and fear get volunteered *on the person's own terms*. It is the correct place for everything we refuse to ask directly. Label it plainly: seen only by the director. |
| Consent + "what happens next" | **Ask publicly** — required | One sentence: who reads this, when someone will call, and that it is not a commitment. |
| **Marriage / relationship status** | **Never on a form** | The #1 reason someone defers a year (OCIA-DOMAIN.md §5), the most private fact in the record, and the app's own enum is canonically wrong today (H-7/H-8, BACKLOG DOM-9/DOM-10). We would be putting a broken, judgmental taxonomy in front of a stranger. Elicited in conversation, resolved over months. |
| **Divorce, annulment, tribunal history** | **Never on a form** | A declaration of nullity is a finding about a prior marriage, not a status a person "has" (CATHOLIC-CONTEXT.md:397). Never a checkbox. |
| **Cohabitation / living situation** | **Never on a form** | |
| **Prior abortion, addiction, criminal history** | **Never on a form** | Pastoral matters, some of them matter for the internal forum only. A database field is the wrong container. |
| **Sexual orientation, gender identity** | **Never on a form** | |
| **Immigration status; SSN; any government ID** | **Never on a form, ever, for any reason** | Note the existing `birth_certificate_provided` requirement (`src/db/schema.ts:174-176`) is already a soft version of this and is **[configurable]** by diocese; do not let it leak onto a public page. |
| **"Why are you leaving your church?"** | **Never on a form** | Reads as an interrogation. Ask "what brought you here?" in person, or not at all. |
| **Denomination as a coded dropdown** | **Never on a form** | See §3.2. Free text only. |
| **Participant type (catechumen / candidate / confirmation candidate)** | **Never on a form** | Decision 3. Constraints 1-3. |
| Anything about a third party's baptism or marriage | **Never on a form** | Data about a non-consenting person. |
| Fees or payment | **Never on a form** | Inquiry is never gated on money **[universal]** in the sense that no one may be refused formation for inability to pay. If the parish charges for materials **[configurable]**, that conversation happens after admission. |

### 1.3 The two sentences the form must contain

Not microcopy — these are accuracy requirements (a peer owns the wording):

1. **What happens next, with a human timeframe.** "A member of our team will contact you within a week."
2. **That this is not a commitment.** The Inquiry period is by definition non-committal
   (`src/lib/default-stages.ts:2-8`) **[universal]**. Saying so is both true and the single most effective
   thing on the page.

---

## 2. The question set that lets a director derive the type

### 2.1 What must be derived

Three canonical outcomes, defined at CATHOLIC-CONTEXT.md:79-91 and modelled correctly at
`src/lib/types.ts:99-101`:

| Outcome | `type` | Path |
|---|---|---|
| Not validly baptized | `catechumen` | Rite of Acceptance → Rite of Election → Scrutinies → **Baptism** + Confirmation + Eucharist at the Easter Vigil |
| Validly baptized, not Catholic | `candidate` | Rite of Welcoming *(optional)* → Call to Continuing Conversion → **Profession of Faith** + Confirmation + Eucharist. **Never baptized.** |
| Baptized Catholic, lacking Confirmation and/or Eucharist | `confirmation_candidate` | Already Catholic. Not "received into full communion." Catechesis, then Confirmation and first Eucharist. |

A fourth outcome is mandatory and is the whole reason for the `inquiries` table:

| Outcome | `type` | Path |
|---|---|---|
| **Not yet determined** | *(none)* | Admitted to Inquiry. Investigation open. §2.4. |

### 2.2 The question set

Plain language, no Catholic vocabulary, no canonical terms. Every one asks about **events in the person's
life**, never about their status in the Church. That is what makes them licit to ask a stranger — the
answers are testimony, and the director still makes the determination.

| # | Question | Answers | Derivation role |
|---|---|---|---|
| **B0** | Have you ever taken part in a group like this before — here or at another parish? *(Some parishes call it OCIA or RCIA.)* | Yes / No, plus optional free text | Not a type input. Changes the plan entirely and prevents treating a returning inquirer as new. |
| **B1** | **Have you ever been baptized?** | Yes · No · I'm not sure | **The fork.** Helper: *"Many people were baptized as babies and don't remember. 'I'm not sure' is a completely normal answer — we'll help you find out, and it doesn't change whether you're welcome."* |
| **B2** | *(if B1 ≠ No)* Do you know which church or community it was, and roughly where? | Free text, optional | Evidence trail. Helper: *"A name and a town is plenty — 'St. Paul's Lutheran, Toledo' or 'my grandmother's church in Ohio.' Partial information is fine."* Feeds §3, never shown back with a judgment. |
| **B3** | *(if B1 ≠ No)* **Was it a Catholic church?** | Yes · No · I'm not sure | Splits `confirmation_candidate` from `candidate`. Asking this plainly is far more reliable than parsing B2. |
| **B4** | *(if B1 = Yes)* Do you have a baptism certificate, or know where the record would be? | I have it · I know where to ask · No · I don't know | Sets the paperwork task. Helper: *"'No' is a normal answer — tracking down records is part of what we do."* **Must never gate submission.** |
| **B5** | *(if B3 = Yes)* Have you made your First Communion? | Yes · No · I'm not sure | Detects the already fully-initiated Catholic, who does not belong in OCIA at all and should be referred (§4.4). |
| **B6** | *(if B3 = Yes)* Have you been confirmed? | Yes · No · I'm not sure | As above. Helper: *"Confirmation usually happens in the teenage years — a bishop anoints you with oil on the forehead. If you don't remember it, the answer is probably no."* |
| **B7** | Anything else about your church background we should know? | Free text, optional | Catches the cases no fixed question reaches: *"I was baptized twice"* · *"a nurse baptized me at the hospital"* · *"my mother says I was baptized but my father says no"* · *"I was in RCIA in 2019 and stopped."* Read this field first at review. |

**Optional, and only if the parish wants it** **[configurable]** — the canonical question about *matter and
form*, phrased about the ceremony rather than the church, placed after B2:

> *If you happen to know: was water poured over you, or were you immersed — and do you remember what words
> were said? (Most people have no idea. That's completely fine.)*

This is what actually decides validity (§3), it reads as curiosity rather than suspicion, and the "most
people have no idea" clause is doing essential pastoral work. If it feels interrogative in testing, drop
it — B2 plus the intake call gets there anyway.

### 2.3 The derivation rule (director-only, at review)

```
Evidence, not answers, decides. The reviewer sets `type` explicitly. No code executes this.

  baptism established as INVALID or NEVER OCCURRED
      → catechumen                         (unbaptized; will be baptized at the Vigil)

  baptism established as VALID and CATHOLIC
      → confirmation_candidate             (already Catholic; needs Confirmation and/or Eucharist)
      → if Confirmation AND Eucharist already received: NOT an OCIA case — refer (§4.4)

  baptism established as VALID and NON-CATHOLIC
      → candidate                          (received into full communion; never re-baptized)

  baptism DOUBTFUL after investigation
      → candidate, flagged for CONDITIONAL baptism        ← NOT catechumen. See §3.4.

  anything else
      → NOT DETERMINED — admit to Inquiry, keep the investigation open
```

Two traps engineers reliably fall into, both worth a comment in the code:

- **Doubtful ≠ unbaptized.** A doubtful baptism does not make someone a catechumen. See §3.4.
- **Missing certificate ≠ doubtful baptism.** See §2.5.

### 2.4 "I don't know if I was baptized" — never a dead end

Common, and completely normal. The path:

1. **Admit to Inquiry immediately, with no type.** A person may attend the precatechumenate with nothing
   determined — the period exists for exactly this **[universal]**. Nothing downstream is blocked yet.
2. **Open an investigation.** In order of ease: ask the family (a parent, godparent, or older sibling's
   testimony is admissible); look for a certificate among family papers; look for photographs of the day;
   write to any parish or church named in B2; check the register of the parish where the family lived.
3. **Set a deadline that matters.** The determination must be reached before the **Rite of Acceptance**,
   and at the absolute latest before the **Rite of Election** — you cannot enrol a baptized person in the
   Order of Catechumens **[universal]**. The queue should surface this as a dated task, not a note.
4. **If diligent search yields no moral certainty**, the person is baptized **conditionally** and follows
   the candidate's path (§3.4).

### 2.5 "Baptized, but there's no record" — a different case, and not doubtful

Extremely common. Many non-Catholic communities keep no register at all (OCIA-DOMAIN.md §5); others have
lost theirs to a fire, a closure, or a merger.

**A missing certificate is a paperwork problem, not a validity problem.** If the person — or one credible
witness — can testify that they were baptized with water in the name of the Father, the Son, and the Holy
Spirit, the baptism is presumed valid **[universal]**. The Church accepts the testimony of a single
unimpeachable witness, or the oath of the person themselves if they were baptized as an adult.

Correct handling:

- Take a signed statement from the person and/or a witness. File it. That statement *is* the record.
- `type` = `candidate`. No conditional baptism. No delay.
- The sacrament record's evidence is `witness_affidavit` or `oath_of_the_baptized`, not "none" (§3.5).

**The software's job is to keep these two cases apart.** Today it cannot: `proof_provided` is a bare
boolean (`src/db/schema.ts:227`, toggled at `src/routes/participants/$id.tsx:980-1003`) that collapses
"certificate not yet arrived," "no register exists anywhere," and "we doubt this baptism happened" into
one unchecked box. Do not extend that boolean; replace it (§3.5, BACKLOG DOM-8/DOM-12).

---

## 3. Baptism validity (BACKLOG DOM-8)

### 3.1 What the Church has determined **[universal]**

| Class | Communities | Consequence |
|---|---|---|
| **Invalid** | Latter-day Saints (Mormon) · Jehovah's Witnesses · Oneness / "Jesus Only" Pentecostal · Christian Science · Unitarian Universalist · Iglesia ni Cristo · Christadelphian · Scientology | The person is **unbaptized** → `catechumen`, baptized at the Vigil. Not a re-baptism. |
| **No baptism performed at all** | Quakers (Society of Friends) · Salvation Army | People say "I was in the Salvation Army" meaning they were *dedicated*. Also `catechumen`. |
| **Presumed valid** | Orthodox · Anglican/Episcopal · Lutheran · Methodist · Presbyterian · Reformed · Baptist · Congregational · Disciples of Christ · Moravian · Nazarene · Adventist · Old Catholic · Polish National Catholic · mainstream Trinitarian Pentecostal (e.g. Assemblies of God) | `candidate`. Received into full communion; **never** re-baptized. |
| **Investigate case by case** | Non-denominational · "community church" · "Bible church" · independent and house churches · **"Pentecostal" unqualified** (Oneness and Trinitarian bodies share the word) · Churches of Christ | Determination required before the Rite of Welcoming / Election deadlines. |
| **Invalid regardless of community** | Any baptism using an altered formula — notably *"**We** baptize you…"* instead of *"I baptize you…"* | Affects people **baptized in Catholic parishes**, discovered in several US dioceses since 2020. So `confirmation_candidate` is not automatically safe either. |

The seed data itself is loaded with the ambiguous cases: `src/db/seed-data.ts:26-35` seeds
`"Non-denominational"` and `"Pentecostal"` as denominations of origin for `candidate` participants
(CATHOLIC-CONTEXT.md:144-152). The demo data demonstrates the bug.

### 3.2 How to surface denomination without the applicant feeling judged

**Never encode the invalidity list in the public form.** Three reasons, in order of severity:

1. **It is an insult delivered by a computer.** A dropdown that shows a warning, a red field, or a
   different follow-up question when the user selects "Latter-day Saints" tells a stranger, at their first
   contact with the parish, that their baptism does not count — before any human has spoken to them, and
   without the pastoral framing that makes that conversation survivable. This alone is disqualifying.
2. **The list changes and would be wrong within a few years.** The "We baptize" determination is from
   2020. Edge cases are decided by the Dicastery and applied with diocesan variation. A hardcoded constant
   in `src/` will rot silently, and the failure mode is someone being baptized twice or not at all.
3. **It is GDPR Article 9 data** (BACKLOG PRIV-2) and, for some people, dangerous
   (CATHOLIC-CONTEXT.md:429-431).

**The design that works:**

- The applicant sees **a free-text box** (B2) — church name and town — with an explicit escape hatch
  (*"I'd rather talk about this in person"*). Optional. No dropdown, no validation, no branching visible
  to them.
- The applicant *may* be asked what happened at the ceremony (§2.2 optional question), which is the real
  canonical question and reads as interest rather than suspicion.
- **The classification appears only on the director's review screen**, as a private advisory annotation
  derived from the free text:

  > ⚑ *"Latter-day Saints"* — the Church has determined that baptism in this community is not valid. If
  > confirmed, this person is **unbaptized** and would be a **catechumen**, baptized at the Easter Vigil.
  > Verify in conversation before setting the type; confirm with the pastor.

  Advisory only. It may inform the director; it may never set `type` or `validity` (constraint 12).
- **The list lives in parish/diocese-editable configuration**, each entry carrying its source and a
  last-reviewed date — not a constant in `src/`. **[configurable]** which is the whole point.
- Nothing about the classification is ever shown to, emailed to, or inferable by the applicant
  (constraint 21).

### 3.3 What the director actually says

Not our copy to write, but the software must not make it harder: the conversation is *"tell me about your
baptism"*, and if it turns out to be invalid, *"what that means is that the Church can offer you something
you haven't received yet"* — a gift, not a deficiency. A UI that pre-labels the person "invalid" before
that conversation happens sabotages it. Keep the annotation on the review screen, never on a roster, a
badge, or an export.

### 3.4 The trap: doubtful baptism does **not** produce a catechumen

Where a baptism remains doubtful after diligent investigation, the person is baptized **conditionally**
**[universal]**. And then:

- They are **not** enrolled in the Order of Catechumens, **not** presented at the Rite of Election, **not**
  scrutinized, and **not** initiated as one of the elect at the Vigil.
- Conditional baptism is celebrated **privately and simply**, ahead of the reception — precisely so the
  person is not publicly presented as though their whole prior Christian life counted for nothing.
- They then make the Profession of Faith and are **received into full communion**, on the candidate's path.

So: `type` = `candidate`, with a conditional-baptism flag. Any UI that routes a conditionally-baptized
person to the Rite of Acceptance, the Rite of Election, the Scrutinies, or "Sacraments of Initiation
(Easter Vigil)" is canonically wrong (constraint 14). Note that the app currently offers all of those to
every `candidate` (`src/lib/types.ts:91-93`; `src/routes/participants/$id.tsx:1160-1173,1230-1232`;
BACKLOG DOM-1), so this constraint is violated the moment the first candidate is admitted, independent of
this feature.

Confirm the governing text with the director before printing any statute number in the UI — the US
National Statutes for the Catechumenate address this case, and the exact citation should come from the
parish's own copy rather than from this document.

### 3.5 How the director records doubt and conditional baptism

Extend `sacraments_received` (`src/db/schema.ts:215-232`). This is BACKLOG DOM-8 and CATHOLIC-CONTEXT H-3;
this feature makes it urgent rather than creating the need.

| Column | Type | Notes |
|---|---|---|
| `validity` | `"verified_valid" \| "presumed_valid" \| "under_review" \| "doubtful" \| "invalid"` | **Default `under_review`** for any baptism this parish did not confer and has not verified. Never default `presumed_valid` (constraint 11). |
| `conferred_conditionally` | boolean | For a baptism this parish confers under condition. Must render as **"Baptism (conditional)"**, never as a second baptism. |
| `evidence_type` | `"certificate" \| "register_entry" \| "witness_affidavit" \| "oath_of_the_baptized" \| "none"` | Replaces the bare `proof_provided` boolean (`:227`), which cannot distinguish §2.4 from §2.5. |
| `validity_basis` | text | *"Register entry seen 12 Oct"* · *"Affidavit of mother on file"* · *"Community's baptism held invalid — see diocesan guidance"*. |
| `validity_determined_by` / `_at` | FK to `profiles` / timestamp | A determination is an act by a person, at a time. Record both. |

Two integrity rules the UI must warn on (never hard-block — CATHOLIC-CONTEXT M-2/M-3):

- A baptism marked `invalid` on a participant whose `type` is not `catechumen` is a contradiction.
- A baptism record of any validity on a `catechumen` is a contradiction.

And a workflow note the director will need: `location` and `minister` are both `notNull`
(`src/db/schema.ts:224-225`, form guard at `src/routes/participants/$id.tsx:1749-1754`). A convert
routinely cannot name the minister of a baptism performed decades ago abroad, so today the form forces
fabricated data into a sacramental record (CATHOLIC-CONTEXT M-4). Fix that before admission ever tries to
create a baptism row — or, as recommended in §5, don't have admission create one at all.

---

## 4. The review workflow a director actually needs

### 4.1 The mental model

The review is **not an approval**. It is the assignment of a conversation. In a real parish the first
action on 100% of inquiries is *call this person* (OCIA-DOMAIN.md §1: *"You do an intake conversation with
each one"*). The queue's primary button should therefore be **"Log intake conversation,"** and the outcome
is recorded after that call, not before it.

### 4.2 What the director sees

A list, newest first, each row carrying:

- Name, submitted date, **age of the inquiry in days** (§4.6)
- Contact method and preferred time
- A one-line derived summary of the baptism answers — *"Says: baptized, Lutheran (Toledo), has
  certificate"* — so triage happens without opening anything
- Badges: **minor** · **needs baptism investigation** · **prior OCIA/RCIA** · **possible duplicate** ·
  **language**
- Assigned reviewer
- Status

And on the detail view: every answer verbatim, the B7 free text **first and most prominent**, the private
denomination annotation (§3.2), a duplicate-match panel against existing `participants` and prior
`inquiries`, a contact log, and the outcome control.

Statuses on `inquiries`:

```
new → assigned → contacted → { admitted | referred | held | closed_no_response | declined | duplicate }
```

`needs_baptism_investigation` is a **flag**, not a status — it coexists with `contacted` and even with
`admitted`, because the investigation routinely runs for months after someone starts attending.

### 4.3 What the director decides, in order

1. **Acknowledge** — automatic and immediate to the inquirer. Names a human and a timeframe. Contains no
   date of Baptism or reception and no indication of which path they are on (constraint 21).
2. **Triage** — real person? duplicate? minor? *Is this even an OCIA request?* A large fraction of parish
   web-form traffic is misrouted: infant baptism, a wedding, an annulment, "my son needs Confirmation," a
   different parish's territory. **Referral is a first-class outcome, not a failure.**
3. **Intake conversation** — the whole "ask at review" column of §1.2 happens here. Record the date, who
   called, and a note.
4. **Determine the type — or explicitly defer it.** Both are valid completions of the review.
5. **Record the outcome.**

### 4.4 Outcomes

| Outcome | When | What happens |
|---|---|---|
| **Admit — current cohort** | The normal case in Sep–Feb | `inquiries` → `participants`, stage = Inquiry, status `active` (§5) |
| **Admit — next cohort** | Inquired in May, or too late for this year's Vigil | Same transition, into the *next* cohort. Requires cohorts to have real dates — BACKLOG CAP-3 / OCIA-DOMAIN #10. |
| **Admit — type not yet determined** | Baptism under investigation (§2.4) | **Must be supported.** Participant created without a settled type is impossible today (`src/db/schema.ts:147-149` is `notNull`), so either the inquiry stays open while they attend, or `type` gains an explicit unresolved value that blocks every rite and transition. Prefer the former. |
| **Refer** | Not an OCIA request | Closed with a referral note and a destination. Not a rejection; the inquirer is helped, just elsewhere. |
| **Refer — already fully initiated** | B3/B5/B6 = all yes | Baptized, communicant, confirmed Catholic. There is nothing for OCIA to do. Welcome them to the parish; do not enrol them in a formation program they have already completed. |
| **Hold / not now** | *"Call me in the fall"*; summer inquiries | Stays open with a `follow_up_on` date and **auto-resurfaces**. The single most-needed queue feature. |
| **Closed — no response** | The most common real outcome | Three attempts, then archive with a note. Must not read as a rejection anywhere in the UI, and must remain searchable — people come back years later. |
| **Duplicate** | Already in the system | Merge into the existing person; keep the inquiry as provenance. |
| **Decline** | Rare | Spam, abuse, or a safeguarding determination made by the pastor and safe-environment coordinator **outside this app**. Reason required. Director-only. **Never for "not ready"** — see §4.5. |

### 4.5 The "poor fit"

There isn't one, at this stage. The Inquiry period is where an unready person belongs, by design
**[universal]**.

The genuine judgment — *is this person ready?* — is made months later, at the threshold of the **Rite of
Acceptance**, and it is the director's and pastor's, informed by the whole formation relationship. It is
never made from a web form by someone who has not met the person.

So model it this way:

- The inquiry queue has **no "not ready" outcome**. Not-ready people are admitted.
- The readiness judgment lives on the participant, at the Rite of Acceptance, and it is a *deferral to the
  next rite*, not a rejection of the person.
- The one true exception — a safeguarding concern — is a pastor-level decision recorded outside this
  system. The app's role is to permit `decline` with a reason, restricted to the director, and to say
  nothing else about it.

A related caution for the readiness machinery: the existing Readiness Checklist scores a naive formula and
prints "Ready / Needs Attention" (`src/lib/export.ts:338-347`; CATHOLIC-CONTEXT M-5, BACKLOG DOM-11).
Readiness for the sacraments is a pastoral judgment reserved to the pastor and director **[universal]**.
Do not let the inquiry queue grow a score.

### 4.6 The program rhythm — what a given month's inquiry actually means

A public form receives inquiries in all twelve months. The program has one shape. Mapping them is most of
the design work.

| Inquiry arrives | Program state | Realistic outcome |
|---|---|---|
| **Jun–Aug** | Wrapping up / dormant | **Hold.** Acknowledge warmly, name the month Inquiry starts, set `follow_up_on`. Admit when the cohort opens. Do **not** create a participant — there may be no active cohort, and `cohort_year` is `notNull` (`src/db/schema.ts:158`). |
| **Sep–Nov** | Inquiry / Precatechumenate open | **Admit now.** The normal case, and the one everything should be optimized for. |
| **Nov–Dec** | Around the Rite of Acceptance | **Admit to Inquiry.** They will most likely be accepted later or with next year's group. Do not rush someone into a threshold rite to fit the calendar. |
| **Jan–early Feb** | Before the diocesan Election deadline | **Admit to Inquiry**, and say kindly and early that initiation will almost certainly be *next* Easter. The Rite of Election submission is already in flight (OCIA-DOMAIN.md §1) — do not disturb it. |
| **Lent** | Purification & Enlightenment; the elect are in the Scrutinies | **Admit to Inquiry**, definitely next year. Invite them to the Vigil as a guest — it is the best recruiting the parish has. |
| **Easter–Pentecost** | Mystagogy | **Admit** if Inquiry sessions are running; otherwise **hold** for the fall with a dated follow-up. |

**The mid-year joiner is now the common case, not the exception.** Someone who walks in in February is in
*this year's room* but *next year's cohort* — a case OCIA-DOMAIN.md:51,185 records as unrepresentable
today, because `participants.cohort_year` is a plain text column matched against `cohorts.name` by string
comparison (`src/db/schema.ts:158`; `src/hooks/use-participants.ts:22`), exactly one cohort may be active
(`src/hooks/use-cohorts.ts:37-45,64-87`), and no UI can move a participant between cohorts
(`src/routes/participants/$id.tsx:434-443`).

**This feature has a hard dependency on BACKLOG CAP-3 / OCIA-DOMAIN gap #10.** A public form makes
year-round inquiry the norm, and the cohort model cannot express it. Say this to the director before
scoping. The interim mitigation — hold inquiries in the queue with a follow-up date rather than admitting
them into the wrong cohort — is genuinely workable, and is why "hold" is a first-class outcome.

### 4.7 The queue's own health

The failure mode of every parish web form is that nobody watches the inbox. The queue must therefore:

- Assign each inquiry to a named reviewer.
- Show the **age in days** on every row, and escalate visually past the parish's threshold
  **[configurable]**.
- Surface an unmissable count on the dashboard, in the pattern already used for pending walk-ins
  (`src/hooks/use-walk-in.ts:40-56`).
- Never auto-close anything on age alone. A person is not a ticket.

---

## 5. What happens on admission

The `inquiries` → `participants` transition. It is the only place unverified public input becomes part of
a record that will eventually be sacramental, so it is the most safety-critical code path in the feature.

### 5.1 Carried over from the inquiry

| Target | Source | Notes |
|---|---|---|
| `first_name`, `last_name` | Inquiry | Director may correct to the legal name; keep what the person typed as their preferred name. |
| `email`, `phone` | Inquiry | |
| `city`, `state` | Inquiry | Street address and ZIP come from the intake conversation. |
| `notes` (seed entry) | Inquiry's B7 free text and B0 answer | Prepended as a stamped entry in the existing convention (`src/routes/participants/$id.tsx:128-145` pattern), attributed to **the inquiry**, not to the reviewing director. Do not paste it as the director's own note. |
| `inquiry_id` (**new FK**) | The inquiry row | Permanent provenance. Non-negotiable. |

### 5.2 Director-supplied — must not be defaulted from anything

| Field | Rule |
|---|---|
| **`type`** | **Required, explicit, human.** The entire point of decision 3. No `??`, no inference, no derivation from B1-B6, no derivation from denomination. The reviewer's `profile.id` and the timestamp are recorded alongside it. |
| `cohort_year` / cohort | The director's explicit choice — **not** "whatever cohort is active." A February admission frequently belongs to next year's group (§4.6). |
| `current_stage_id` | The lowest-`sort_order` stage **of the track returned by `getTrackForType(chosenType)`** (`src/lib/types.ts:91-93`): `inquiry` / "Inquiry Period" (`src/lib/default-stages.ts:2-8`) for `catechumen` and `candidate`; `registration` / "Registration" (`src/lib/default-stages.ts:37-42`) for `confirmation_candidate`. **Never** `sortOrder === 1` across all tracks — that is the live walk-in bug at `src/routes/kiosk/$sessionId.tsx:56`, which puts people on the wrong track (BACKLOG DOM/#19). |
| `status` | `active`. Not `pending` — the inquiry queue *is* the review step, and reusing `pending` (`src/hooks/use-walk-in.ts:23`) would create two overlapping semantics. |
| `date_of_birth`, `address`, `zip` | From the intake conversation, or left null. |
| `denomination_of_origin` | Only after the conversation, only if it is genuinely their origin. Access-controlled; excluded from rosters, kiosk screens, and default exports (CATHOLIC-CONTEXT.md rule 10). |
| `marriage_status` | **Leave null.** Never populated by this feature, from any source. The enum is canonically wrong today (BACKLOG DOM-9/DOM-10) and there is no public field it could be derived from. |
| `sponsor_id` | Null. Sponsors are matched later. |
| `interview_completed` | `false` by default. Whether the intake call counts as the parish's initial interview is **[configurable]** — do not decide it in code. |
| `birth_certificate_provided` | `false`. |
| `created_by` | The reviewing director's `profile.id`. |

### 5.3 Sacrament records: do not create one

Admission creates **the participant and nothing else**.

A baptism answer on a public form is *testimony*. A `sacraments_received` row is an *assertion of fact*
about a sacrament, and it drives whether the person is baptized at the Vigil. The gap between those two
things is exactly where this feature could do real harm.

So: the director creates the baptism record as a separate, deliberate step, once there is evidence
(certificate, register entry, or the affidavit of §2.5) — with `validity` and `evidence_type` set (§3.5).
There is also a mechanical reason: `location` and `minister` are `notNull` (`src/db/schema.ts:224-225`)
and an admission flow would have to invent them.

### 5.4 Initial stage and audit

- Initial stage as in §5.2. **Do not write a `stage_transitions` row for admission** — admission is an
  administrative act, not a rite, and `stage_transitions` is the liturgical journey history
  (`src/db/schema.ts:346-364`). Polluting it with non-rites will corrupt the one screen directors trust
  (OCIA-DOMAIN Appendix A: the Journey tab).
- **Do** stamp the inquiry: `reviewed_by`, `reviewed_at`, `outcome`, `resulting_participant_id`,
  `type_assigned`, `type_rationale`.
- **Never delete an inquiry.** Archive it. It is the provenance of a record that becomes sacramental, and
  the app already hard-deletes too much (`src/hooks/use-participants.ts:243-270`;
  `src/routes/settings/index.tsx:570-585`; BACKLOG DATA-3/#5).

---

## 6. Terminology for the public page

Canonical accuracy only. A peer owns the microcopy.

### 6.1 Naming the page

**"Becoming Catholic."** Everyone understands it, including people who have never heard of OCIA.

- **`OCIA` is meaningless to the public** and nearly meaningless to Catholics — the ritual book was
  retitled from RCIA only with the 2021/2024 US translation (CATHOLIC-CONTEXT.md:64). It must not be the
  page title, the headline, or the URL slug.
- **`RCIA` is the term people actually search for**, because a relative or a search engine gave it to
  them. Mention it **once**, in the body, for findability: *"sometimes called OCIA, or RCIA."* This is the
  one legitimate exception to rule 5 (CATHOLIC-CONTEXT.md:474-476) — it is public marketing copy, not
  data. **Never** write "RCIA" to the database, an identifier, an enum, or a filename. Flag this exception
  in a code comment so a future agent does not "fix" it.
- URL: `/becoming-catholic`. Not `/ocia`, not `/ocia-signup`.

### 6.2 Word by word

| Word | Verdict on a public page |
|---|---|
| Becoming Catholic · baptized · Confirmation · Communion · priest · deacon · parish | **Use.** Understood, and accurate. |
| Catechumen · candidate · confirmation candidate | **Never.** Jargon, and per decision 3 not selectable anyway. |
| Catechumenate · precatechumenate · mystagogy · neophyte · the elect · scrutiny · Rite of Election · Rite of Acceptance | **Never.** All jargon. |
| Inquiry | **Acceptable as an event name** — *"come to an Inquiry night"* — but *"submit an inquiry"* reads bureaucratic. |
| **Convert** | **Avoid.** Flatly wrong for the unbaptized (converting from nothing) and for the unconfirmed Catholic (already Catholic), only loosely right for the baptized non-Catholic — and it carries a triumphalist tone that the process itself does not. |
| **Full communion** | Accurate, but jargon. If used, gloss it in the same sentence. |
| **Initiation / Sacraments of Initiation** | **Avoid publicly.** Correct **[universal]** and standard internally, but "initiation" reads culty to an outsider. |
| Sacrament | Fine with a short gloss. |
| **Class** | Acceptable publicly — it is what people understand. **Never** in the schema, an identifier, or internal UI: OCIA is formation with liturgical rites, not a course. |
| **Cohort** | **Never public.** Internal word (`src/db/schema.ts:323-333`). |
| **Register / Enroll / Apply / Sign up** | **Avoid all four.** "Register" and "enroll" imply a commitment the Inquiry period explicitly does not require. "Apply" implies you can be turned down, which per §4.5 you cannot. Prefer *"Tell us you're interested"* / *"Get in touch."* The feature's engineering name may stay `public-signup`; the button must not say it. |
| Convalidation · declaration of nullity · annulment · irregular | **Never.** Not on a public page, in any context. |

### 6.3 Four accuracy constraints on the copy

Canonical, not stylistic:

1. **Do not promise Baptism.** The majority of US OCIA participants are already baptized. *"You'll be
   baptized at Easter"* is false for most readers and, for a `candidate`, canonically alarming. Say
   instead: *"Some people are baptized; others, already baptized, are received into full communion."*
2. **Do not promise a particular Easter.** Timing depends on when someone arrives and on the pastor's
   judgment (§4.6). *"Usually the following Easter"* is true; a date printed next to a form is not.
3. **Do not contradict the Inquiry period's non-committal nature.** *"No commitment — come and see"* and
   *"attendance is required"* are both true, at different periods. The public page describes Inquiry only.
4. **Do not describe the process as uniform.** Three paths exist and they differ in the rites received
   **[universal]** (CATHOLIC-CONTEXT.md:79-91). One sentence acknowledging that — *"what happens next
   depends on your own background, which is the first thing we'll talk about"* — is more accurate and more
   welcoming than a single timeline.

---

## 7. Correctness constraints

A checklist for engineers and agents. Violations 1-4 and 14 are canonical errors, not bugs.

1. **No code path may write `participants.type` without an explicit human choice, recorded with the
   reviewer's `profile.id` and a timestamp.** No `??`, no default, no inference from denomination, name,
   age, or free text. Existing violations to avoid replicating: `src/lib/csv-import.ts:229`,
   `src/hooks/use-walk-in.ts:22` (BACKLOG DOM-3).
2. **The `inquiries` table must contain no column typed `"catechumen" | "candidate" |
   "confirmation_candidate"`**, and no such value may appear in the public form's payload, its API
   contract, or its validation schema.
3. **The public form must never render** the words *catechumen*, *candidate*, *elect*, *neophyte*,
   *catechumenate*, *precatechumenate*, *mystagogy*, or *scrutiny*.
4. **Public submission may write only to `inquiries`.** It may never write to `participants`,
   `sacraments_received`, `stage_transitions`, `attendance`, `sponsors`, or `cohorts` — and it must read
   nothing beyond what it renders (cf. `src/routes/kiosk/$sessionId.tsx:46-49`, BACKLOG PRIV-1, where a
   public route falls back to rendering every participant in the database).
5. **Admission is director/coordinator only, enforced server-side**, not merely in the UI. Every existing
   status mutation is ungated (`src/routes/participants/$id.tsx:165-192`); do not follow that pattern.
6. **Admission must be atomic** — one transaction or RPC creating the participant, stamping
   `inquiries.resulting_participant_id`, and setting the outcome. Not two un-transacted writes
   (cf. `src/hooks/use-participants.ts:322-341`).
7. **Admission must be idempotent.** Double-submission must not create a second participant.
8. **Inquiries are never hard-deleted.** Archive only. They are the provenance of a record that becomes
   sacramental.
9. **`current_stage_id` at admission** = lowest `sort_order` stage of the track returned by
   `getTrackForType(chosenType)` (`src/lib/types.ts:91-93`). Never `sortOrder === 1` across all tracks —
   both tracks have one (`src/lib/default-stages.ts:5,41`), which is the live bug at
   `src/routes/kiosk/$sessionId.tsx:56`.
10. **No `sacraments_received` row may be created from form input.** A form answer is testimony; a
    sacrament record asserts a fact. Only a director creates one, from evidence (§5.3).
11. **`validity` defaults to `under_review`**, never `presumed_valid`, for any baptism the parish did not
    confer and has not verified (BACKLOG DOM-8).
12. **The denomination → validity classification lives in parish/diocese-editable configuration**, with a
    source and a review date — never a constant in `src/` — and it is **advisory only**. It may display a
    note to the director. It may never set `type` or `validity`.
13. **Warn (never block) on contradictions:** a baptism marked `invalid` on a non-`catechumen`; any
    baptism record on a `catechumen` (CATHOLIC-CONTEXT M-2).
14. **A doubtful baptism does not produce a catechumen.** Conditional baptism belongs to the candidate's
    path, celebrated privately. Never route a conditionally-baptized person to the Rite of Acceptance, the
    Rite of Election, the Scrutinies, or "Sacraments of Initiation (Easter Vigil)" (§3.4).
15. **`marriage_status` is left null on admission**, is absent from the public form, and is not inferable
    from any public field. Do not populate it from this feature at all while the enum remains wrong
    (BACKLOG DOM-9/DOM-10).
16. **`denomination_of_origin` is GDPR Art. 9 data** (BACKLOG PRIV-2). Access-controlled; excluded from
    rosters, kiosk screens, and default exports (CATHOLIC-CONTEXT.md:429-431, rule 10).
17. **Under-18 submissions are flagged as minors** and require a parent/guardian contact. No outreach to a
    minor without it. No minor flag exists today (BACKLOG PRIV-2).
18. **"Type not yet determined" must be representable end to end.** Every screen, filter, export, and
    report must handle its absence rather than defaulting. If a report cannot render without a type, it
    must say "not yet determined," not pick one.
19. **Rate-limit and spam-guard server-side.** See §0.5: this must not ship as a direct client insert
    against `USING (true)` RLS (`src/db/setup-rls.ts:31-35`, BACKLOG SEC-4).
20. **No outcome is ever rendered to the inquirer as "rejected," "denied," or "declined."** The only things
    an inquirer sees are an acknowledgment and a human being.
21. **The acknowledgment states no date** of Baptism, reception, or the Easter Vigil, and **no indication
    of which of the three paths** the person is on. Both are determinations that have not been made.
22. **Never write the string `"RCIA"`** to the database, an identifier, an enum, or a filename. The single
    permitted mention is public marketing copy for searchability (§6.1), which is not data
    (CATHOLIC-CONTEXT.md:474-476).
23. **Do not write a `stage_transitions` row for admission.** Admission is administrative; that table is
    the liturgical journey (`src/db/schema.ts:346-364`).
24. **The queue exposes an assigned reviewer and an inquiry-age indicator.** An uncontacted inquiry past
    the parish threshold **[configurable]** is an operational failure and the system must say so. Nothing
    auto-closes on age alone.
25. **Do not add a readiness score to the inquiry queue.** Readiness is a pastoral judgment reserved to
    the pastor and director **[universal]**; the existing arithmetic version is already a known defect
    (`src/lib/export.ts:338-347`, CATHOLIC-CONTEXT M-5, BACKLOG DOM-11).

---

## Open questions for the director

1. Does the intake conversation count as the parish's "Initial Interview"
   (`participants.interview_completed`, `src/db/schema.ts:173`)? **[configurable]**
2. How many contact attempts before an inquiry is archived as no-response, and over how many days?
3. Who is the default assigned reviewer, and what is the acceptable age of an uncontacted inquiry?
4. Should the optional matter-and-form question (§2.2) appear on the public form, or wait for the call?
5. Does the diocese publish its own guidance on doubtful baptisms and on communities requiring
   case-by-case investigation? If so, that guidance — not this document — seeds the configuration in §3.2,
   and it supplies the statute citation referenced in §3.4.
6. Does the parish want a Spanish-language version of the form at launch? (`cohorts` has no `language`
   column today — BACKLOG CAP-3.)
