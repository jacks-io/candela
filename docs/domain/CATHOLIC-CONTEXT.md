# Catholic Context for OCIA Manager

**Audience:** engineers and AI agents working on this codebase who have no Catholic formation.
**Scope:** what the domain terms mean, what the code currently models, where the model is wrong, and what you must not change without asking the parish.

All code claims below are cited as `path:line`. All statements of Catholic teaching or practice are marked
**[universal]** (fixed by the Church's law/liturgical books — do not "improve" these) or
**[configurable]** (legitimately varies by diocese, parish, or pastoral judgment — these belong in settings, not in hardcoded logic).

---

## 1. Why this section exists

OCIA Manager is not a generic CRM with a `type` column. The values in this database describe a person's
**canonical status** — their actual standing in the Catholic Church — and that status determines which
liturgical rites they may receive, when, and from whom.

Concretely:

- A person recorded as `catechumen` is being treated as **unbaptized**. They will be scheduled for **Baptism**
  at the Easter Vigil.
- A person recorded as `candidate` is being treated as **already baptized**. They will make a **Profession of
  Faith** and be **received into full communion**. They will *not* be baptized.

If those two labels are swapped, the parish either (a) baptizes someone who is already baptized — which the
Church regards as a grave error, since Baptism is unrepeatable **[universal]** — or (b) refuses Baptism to
someone who needs it. Both are real pastoral harms, and both are things a director would have to explain to a
bishop. A mislabeled enum here is not a cosmetic bug.

Similarly, sacramental data is not ordinary PII. A record that someone was "married civilly," "divorced," or
"needs convalidation" is a statement about the most private part of their life, held by a parish under an
expectation of pastoral confidentiality. A CSV export that leaks it is a different category of incident than
leaking a mailing list.

The practical rule for anyone touching this code: **the vocabulary is the specification.** When a Catholic
term appears in an identifier, string, or enum, it has a fixed meaning defined by the Church's liturgical
books (the *Order of Christian Initiation of Adults*) and the *Code of Canon Law*. Look it up in §2 before
renaming, defaulting, or inferring it.

---

## 2. Glossary

| Term | Plain-language definition | Where it appears in code | Common mistakes to avoid |
|---|---|---|---|
| **Baptism** | The first sacrament; makes a person a Christian. Received **once only** and can never be repeated. **[universal]** Baptism performed by most other Christian churches (Anglican, Lutheran, Methodist, Baptist, Orthodox, Presbyterian…) is recognized by the Catholic Church as valid. | `src/db/schema.ts:222` (`sacramentType` enum); `src/lib/types.ts:75`; `src/routes/participants/$id.tsx:970-1005` ("Proof of Baptism" toggle) | Never model baptism as repeatable. Never let a `catechumen` (unbaptized) and a baptism record coexist without flagging it. Not *all* baptisms are valid — see §3. |
| **Candidate** | A person **already validly baptized** in another Christian community (or baptized Catholic but uncatechized) who is preparing to be **received into full communion** / complete initiation. **[universal]** | `src/db/schema.ts:149`; `src/lib/types.ts:63,100`; `src/lib/csv-import.ts:461` | A candidate is **never** baptized, **never** enrolled in the Order of Catechumens, and **never** one of "the elect." Do not call a candidate a catechumen as shorthand. |
| **Catechumen** | An **unbaptized** adult who has been formally admitted to the Order of Catechumens by the Rite of Acceptance. Canonically a real status: catechumens have a right to Christian burial and to marry in the Church. **[universal]** | `src/db/schema.ts:149`; `src/lib/types.ts:62,99`; `src/lib/csv-import.ts:229,460`; `src/hooks/use-walk-in.ts:22` | Do not use "catechumen" as a generic word for "OCIA participant." It means *unbaptized*, specifically. Do not use it as a default value (see Finding H-2). |
| **Catechumenate** | The second and longest period of formation, for catechumens, between the Rite of Acceptance and the Rite of Election. Typically at least one full liturgical year. **[configurable]** length. | `src/lib/default-stages.ts:10-15` | Not the whole program — it is one period of four. |
| **Confirmation** | Sacrament of Initiation that completes baptismal grace; conferred by a bishop or a delegated priest. In OCIA, the priest who baptizes an adult also confirms them at the same liturgy. **[universal]** A **sponsor** is required, and the candidate customarily takes a **saint's name**. **[configurable]** whether a new name is used. | `src/db/schema.ts:222`; `src/lib/types.ts:76`; `src/lib/default-stages.ts:52-64` (Confirmation track) | The schema has no field for confirmation name or sponsor-of-record (Finding M-1). |
| **Easter Vigil** | The liturgy on the **night of Holy Saturday**, the high point of the year. Catechumens are baptized, confirmed, and receive the Eucharist here. **[universal]** | `src/components/sessions/session-calendar-cell.tsx:36,90-98`; `src/hooks/use-liturgical-day.ts:123-181`; `src/routes/participants/$id.tsx:1172` | It falls on the *Saturday* date, but liturgically belongs to Easter Sunday. Do not assume every participant is initiated at the Vigil — see "Reception into full communion" below. |
| **Elect** | What catechumens are **called** after the Rite of Election. During Lent they are "the elect," not "catechumens." **[universal]** | **Not modeled.** No enum value, no derived label. | Only the unbaptized become "the elect." Candidates never do. |
| **Eucharist / First Communion** | The third Sacrament of Initiation — receiving Holy Communion for the first time. **[universal]** | `src/db/schema.ts:222`; `src/lib/types.ts:77` | "Eucharist" is the sacrament; "First Communion" is the event. Either label is acceptable in UI. |
| **Godparent** | Sponsor **for Baptism**. Must be a confirmed Catholic who has received the Eucharist, at least 16, living a life of faith, and not the candidate's parent (canon 874). One or two; if two, one man and one woman (canon 873). A baptized non-Catholic may only be a **"Christian witness,"** not a godparent (canon 874 §2). **[universal]** | Collapsed into `sponsors` — `src/db/schema.ts:99-118`; single `sponsorId` at `src/db/schema.ts:159` | Godparent ≠ sponsor. Only catechumens have godparents. Candidates have sponsors. Age/eligibility is not merely a parish preference — it is canon law. |
| **Holy day of obligation** | A day (besides Sunday) on which Catholics are obliged to attend Mass. The exact list varies by country and, in the US, some are transferred or the obligation abrogated by province. **[configurable per country/province]** | **Not modeled anywhere** (no hits for "obligation" in `src/`). | Do not hardcode a US list. Ascension in particular is Thursday in six US provinces and Sunday elsewhere — see Finding H-5. |
| **Lent** | The 40-day penitential season from Ash Wednesday to the Triduum. Liturgical colour **purple**. The Rite of Election opens it and the Scrutinies fall within it. **[universal]** | `src/hooks/use-liturgical-day.ts:43`; romcal season key is the string `"Lent"` | romcal v1 reports Holy Week and the Triduum under a **separate** season key `"Holy Week"`, not `"Lent"`. |
| **Mystagogy** | The fourth and final period, from Easter to Pentecost, in which the newly initiated reflect on the sacraments they have received. **[universal]** | `src/lib/default-stages.ts:24-29`; `src/lib/mock-data.ts:61` | Mystagogy comes *after* initiation, never before. |
| **Neophyte** | A person newly baptized at the Easter Vigil, during the Mystagogy period (roughly Easter → Pentecost). **[universal]** | **Not modeled.** The app uses a generic `completed` stage (`src/lib/default-stages.ts:30-36`). | Not a synonym for "graduate." Only the newly *baptized* are neophytes. |
| **OCIA** | *Order of Christian Initiation of Adults* — the Church's ritual process for bringing adults into the Church. | Used consistently throughout: `src/lib/default-stages.ts:7`, `src/db/schema.ts:78`, `src/routes/participants/$id.tsx:695-699`, `src/lib/types.ts:88` | See "RCIA→OCIA" below. |
| **Ordinary Time** | The two stretches of the year outside Advent/Christmas and Lent/Easter. Colour **green**. **[universal]** There is *one* season of Ordinary Time in two parts; romcal v1 splits it into the keys `"Early Ordinary Time"` and `"Later Ordinary Time"`. | `src/hooks/use-liturgical-day.ts:46` (maps a key that romcal never emits — Finding H-4) | Do not present "Early Ordinary Time" / "Later Ordinary Time" to users as if they were two seasons. |
| **Precatechumenate / Inquiry** | The first period: informal enquiry and evangelization, before any formal commitment. Officially "the Period of Evangelization and Precatechumenate"; **[configurable]** most parishes call it "Inquiry." | `src/lib/default-stages.ts:2-8` | Fine to call it "Inquiry" — this one *is* a parish naming choice. |
| **Profession of Faith** | The formula a baptized candidate professes when being received into full communion ("I believe and profess all that the holy Catholic Church believes, teaches, and proclaims…"). **[universal]** | **Not modeled** — absent from `OCIA_RITE_NAMES` (`src/routes/participants/$id.tsx:1160-1173`). | This, not Baptism, is the defining moment for a candidate. |
| **Purification and Enlightenment** | The third period — Lent, for the elect. Contains the Scrutinies and the Presentations. **[universal]** | `src/lib/default-stages.ts:16-22` | Strictly this period belongs to **the elect** (unbaptized). Candidates are not "purified and enlightened" in this technical sense; the app puts both on the same track (Finding H-1). |
| **RCIA → OCIA renaming** | The English ritual book was retitled from *Rite of Christian Initiation of Adults* (RCIA) to *Order of Christian Initiation of Adults* (OCIA) with the 2021/2024 US translation. Same process, new name. | This codebase uses **OCIA everywhere**; a repo-wide grep finds **zero** occurrences of "RCIA". | Use **OCIA** in all new code and UI. If historical records, imports, or parish documents say "RCIA," preserve that text verbatim — do not rewrite stored data. Accept "RCIA" as an input alias if a parish spreadsheet uses it. |
| **Reception into full communion** | The act by which a baptized non-Catholic Christian becomes Catholic: Profession of Faith + Confirmation + first Eucharist. **No baptism.** **[universal]** | **Not modeled** — no rite name, no stage, no status. | The single largest gap in the app's rite vocabulary (Finding H-1). |
| **Rite of Acceptance** | Full title: *Rite of Acceptance into the Order of Catechumens*. The threshold rite by which an inquirer becomes a **catechumen**. For the **unbaptized only**. **[universal]** | `src/routes/participants/$id.tsx:1161`; `src/db/seed-data.ts:267` | Offering this to a `candidate` is a canonical error. The app currently does (Finding H-1). |
| **Rite of Election** | Celebrated by the **bishop**, normally at the cathedral on the **First Sunday of Lent** **[universal]**; the diocese may schedule it on a nearby day **[configurable]**. Catechumens are chosen and become **the elect**. For the **unbaptized only**. | `src/routes/participants/$id.tsx:1163`; `src/db/seed-data.ts:269` | Candidates attend a parallel rite, the **Call to Continuing Conversion** — correctly listed at `src/routes/participants/$id.tsx:1164`. Do not offer "Rite of Election" to a candidate. |
| **Rite of Welcome** | Full title: *Rite of Welcoming the Candidates*. The optional parallel to the Rite of Acceptance, for the **already baptized**. **[universal]** that it is for the baptized; **[configurable]** whether a parish celebrates it. | `src/routes/participants/$id.tsx:1162` ("Rite of Welcoming") | Do not merge with the Rite of Acceptance. They exist precisely to keep baptized and unbaptized distinct. |
| **Sacrament** | One of seven efficacious signs of grace instituted by Christ: Baptism, Confirmation, Eucharist, Penance, Anointing of the Sick, Holy Orders, Matrimony. **[universal]** | `src/db/schema.ts:215-232`; `src/lib/types.ts:74-79` (only 4 of 7 modeled) | Marriage is a sacrament and is canonically relevant here, but the app models it as a string field instead (`src/db/schema.ts:164-172`). |
| **Sacraments of Initiation** | Baptism, Confirmation, Eucharist — the three that make someone a full member. For adults they are normally received **together**, at the Easter Vigil. **[universal]** | `src/routes/participants/$id.tsx:1172`; `src/db/seed-data.ts:39` (session topic) | Do not schedule adult Confirmation "later" as a matter of course — for adults, Confirmation follows Baptism immediately in the same liturgy. |
| **Scrutinies** | Three penitential/exorcistic rites celebrated over **the elect** on the **3rd, 4th, and 5th Sundays of Lent**. **[universal]** For the **unbaptized only**; baptized candidates have an optional *Penitential Rite* instead. | `src/routes/participants/$id.tsx:1166-1168` (First/Second/Third Scrutiny) | Not three arbitrary checkpoints. Their dates are fixed by the liturgical calendar. The candidates' Penitential Rite is missing from the app's list. |
| **Sponsor** | (a) The companion who accompanies an inquirer/candidate through formation, and (b) technically, the sponsor **for Confirmation** (canons 892–893, same qualifications as a godparent; ideally the same person as the baptismal godparent). **[universal]** qualifications; **[configurable]** how a parish assigns and vets them. | `src/db/schema.ts:99-118,159`; `src/routes/sponsors/**`; `src/routes/participants/$id.tsx:804-827` | The app tracks only `isParishMember: boolean` (`src/db/schema.ts:105`) — that is not the same as "confirmed Catholic in good standing, age 16+." |
| **Triduum** | The three days from the evening Mass of Holy Thursday through Easter Sunday evening — Holy Thursday, Good Friday, Holy Saturday/Easter Vigil. The summit of the liturgical year. **[universal]** | `src/lib/liturgical.ts:117` (`"TRIDUUM"` type); `src/hooks/use-liturgical-day.ts:44` | romcal v1 assigns Triduum days the **season key `"Holy Week"`**, and the `type` `"TRIDUUM"` — so season-based logic will not find them under "Lent" or "Easter." |

---

## 3. The critical distinction: unbaptized vs. baptized

### The rule **[universal]**

| | Unbaptized adult | Already-baptized Christian |
|---|---|---|
| Called | **Catechumen** (after Rite of Acceptance), then **the elect** (after Rite of Election), then **neophyte** | **Candidate** |
| Entry rite | Rite of Acceptance into the Order of Catechumens | Rite of Welcoming the Candidates *(optional)* |
| Lenten rite | Rite of Election (with the bishop) → becomes one of the elect | Call to Continuing Conversion |
| Lenten penitential rites | The three **Scrutinies** (3rd, 4th, 5th Sundays of Lent) | Optional **Penitential Rite** (2nd Sunday of Lent) |
| Culmination | **Baptism + Confirmation + Eucharist** at the Easter Vigil | **Profession of Faith + Confirmation + Eucharist** — *reception into full communion*. **No baptism.** |

A third case sits alongside these: a person **baptized Catholic** who was never catechized and never confirmed.
They are already Catholic — they are not "received into full communion" at all. They simply need catechesis,
Confirmation, and often first Eucharist and first Penance.

### How the code models it — and it gets the core right

`src/db/schema.ts:147-149` defines the participant type enum with exactly the three cases:

```
type: text().notNull().$type<"catechumen" | "candidate" | "confirmation_candidate">()
```

and `src/lib/types.ts:99-101` labels them **correctly and unambiguously**:

```
catechumen:             "Catechumen (unbaptized)"
candidate:              "Candidate (baptized non-Catholic)"
confirmation_candidate: "Confirmation Candidate (baptized Catholic)"
```

This is genuinely good modelling. The parenthetical baptismal state in the label is the single most valuable
thing in the codebase for preventing the conflation, and it is carried through to the CSV importer's alias
table (`src/lib/csv-import.ts:465-471`, which accepts `"unbaptized"`, `"baptized non-catholic"`, and
`"baptized catholic"` as inputs). **Do not remove those parentheticals to make the UI tidier.**

### Where the risk of conflation actually lives

**(a) Catechumens and candidates share one stage track.**
`src/lib/types.ts:91-93`:

```ts
export function getTrackForType(type: Participant["type"]): StageTrack {
    return type === "confirmation_candidate" ? "confirmation" : "ocia"
}
```

Both `catechumen` and `candidate` map to `"ocia"`. `src/routes/participants/$id.tsx:1230-1232` then uses that
track to pick which rite list to show — so a **candidate is offered the full catechumen rite list**, including
"Rite of Acceptance into the Order of Catechumens," "Rite of Election," the three Scrutinies, and "Sacraments
of Initiation (Easter Vigil)." Every one of those is canonically wrong for a baptized person. And the rite
list contains **no** entry for "Reception into Full Communion" or "Profession of Faith" — the one rite a
candidate actually needs. This is Finding **H-1**.

**(b) Nothing keeps `type` and the baptism record consistent.**
A participant typed `catechumen` may have a `sacraments_received` row of type `baptism`, and a `candidate` may
have none. There is no constraint, no validation, and no UI warning. `src/routes/participants/$id.tsx:419,738`
lets a director flip `type` in a dropdown with no confirmation step — silently changing a person from
"will be baptized" to "will not be."

**(c) `catechumen` is used as a silent default in three places.**
`src/routes/participants/new.tsx:50`, `src/lib/csv-import.ts:229`, and `src/hooks/use-walk-in.ts:22` all
default to `"catechumen"` when the type is absent. On the new-participant form that is at least visible; in
the bulk importer and the kiosk walk-in flow it means **an unlabelled person is silently recorded as
unbaptized**. That is the exact conflation this document exists to prevent (Finding **H-2**).

**(d) "Validly baptized" is not the same as "was baptized somewhere."**
The Church recognizes most Trinitarian baptisms, but **not all** **[universal]**: Mormon (LDS) and Jehovah's
Witness baptisms are held invalid; Oneness Pentecostal baptisms (non-Trinitarian formula) are invalid; and some
independent/non-denominational communities' practice must be investigated case by case. When a baptism is
doubtful, the person is baptized **conditionally**. `src/db/seed-data.ts:26-35` seeds `"Non-denominational"`
and `"Pentecostal"` as denominations of origin for `candidate` participants — precisely the cases that require
investigation — yet the schema has no field for baptism validity, doubt, or conditional baptism
(Finding **H-3**). A parish using this app has nowhere to record "we are checking whether this baptism was
valid," so the person sits as a `candidate` by default.

---

## 4. Liturgical calendar integration (romcal v1.3.0)

### What is used

Two independent integrations, both calling `romcal.calendarFor(...)` directly:

| | `src/lib/liturgical.ts` | `src/hooks/use-liturgical-day.ts` |
|---|---|---|
| Purpose | Month grid on the sessions calendar | "Today in the Church" panel on the dashboard |
| Call site | `src/lib/liturgical.ts:72` | `src/hooks/use-liturgical-day.ts:73` (and `:153` for next year) |
| Caching | TanStack Query, `staleTime: Infinity`, keyed by year (`src/hooks/use-liturgical-calendar.ts:5-12`) | `useMemo` with an **empty dep array** (`src/hooks/use-liturgical-day.ts:69,196`) — computed once per mount, never recomputed at midnight |
| Date extraction | `String(entry.moment).slice(0, 10)` — **correct** (`src/lib/liturgical.ts:76`) | `new Date(entry.moment)` then local getters — **incorrect**, see below (`src/hooks/use-liturgical-day.ts:128-134`) |

Consumers: `src/components/sessions/session-calendar.tsx:36-44,128-136` and
`src/components/sessions/session-calendar-cell.tsx:29-36,90-98`; dashboard at `src/routes/index.tsx:67,313-368`.

### What romcal v1 actually returns (verified against the installed package, year 2026)

- `calendarFor({ year })` returns the **civil year**, Jan 1 – Dec 31: exactly **365 entries, one per date**,
  no duplicate dates.
- Passing `type: "liturgical"` instead returns the **liturgical year** (2026-11-29 → 2027-11-27, 364 entries).
  The app does **not** use this — it uses civil years, which is a reasonable choice for a month-grid UI.
- Season keys are **human-readable strings**, not SCREAMING_CASE:
  `"Advent"`, `"Christmastide"`, `"Early Ordinary Time"`, `"Lent"`, `"Holy Week"`, `"Easter"`,
  `"Later Ordinary Time"`.
- Celebration `type` values: `SOLEMNITY`, `FEAST`, `SUNDAY`, `MEMORIAL`, `OPT_MEMORIAL`, `COMMEMORATION`,
  `FERIA`, `HOLY_WEEK`, `TRIDUUM`. **There is no `WEEKDAY`** — an ordinary weekday is `FERIA`.
- Colour keys emitted in 2026: `WHITE`, `GREEN`, `RED`, `PURPLE`, `ROSE`. `GOLD` and `BLACK` are declared in
  the app's maps but never produced.
- Easter Sunday's key is **`easter`** (not `easterSunday`); Holy Saturday's is `holySaturday`.

### Seasons and colours **[universal]**

| Season | Colour | Notes |
|---|---|---|
| Advent | Purple (Rose on *Gaudete*, 3rd Sunday) | Liturgical year **begins** here — see below |
| Christmas | White | |
| Ordinary Time | Green | One season, two stretches |
| Lent | Purple (Rose on *Laetare*, 4th Sunday) | |
| Holy Week / Triduum | Red (Palm Sunday, Good Friday), White (Holy Thursday, Easter Vigil) | |
| Easter | White; Red at Pentecost | |

`src/lib/liturgical.ts:19-53` maps colour keys to Tailwind classes. Note that `WHITE` renders as `amber-400`
and `GOLD` as `amber-500` — i.e. liturgical white is displayed as gold. That is a defensible aesthetic choice
(gold is a permitted substitute for white on solemnities **[universal]**) but it means white and gold are
visually indistinguishable, and `BLACK` (permitted for funerals and All Souls) has no entry and silently falls
back to grey via `DEFAULT_COLOR` (`src/lib/liturgical.ts:55-63`).

### The liturgical year begins at Advent, not January 1

The liturgical year starts on the **First Sunday of Advent** (late Nov/early Dec) and ends with the Solemnity
of Christ the King. Two consequences the app handles unevenly:

- **Handled:** `src/components/sessions/session-calendar.tsx:38-44` prefetches the adjacent civil year when
  the visible month is January or December, so cells spilling across the Dec/Jan boundary still resolve. Given
  romcal's civil-year semantics this is correct.
- **Not handled:** the app never surfaces the liturgical year itself, nor the **Sunday lectionary cycle**
  (Year A/B/C) or weekday cycle (Year I/II), even though romcal exposes them at `data.meta.cycle`. If those
  are ever added, note that the cycle changes at **Advent**, not January — a civil-year calendar contains two
  different cycles.

### OCIA program years run September → Pentecost

**[configurable]** but near-universal in US parishes: formation begins in September, the Rite of Election falls
on the First Sunday of Lent, initiation happens at the Easter Vigil, and Mystagogy runs to Pentecost. The app
does **not** model this at all:

- `cohortYear` is free text (`src/db/schema.ts:158`) and `cohorts` have only a name and an `isActive` flag
  (`src/db/schema.ts:323-333`) — no start date, no end date, no Easter Vigil date.
- Nothing computes a cohort's Rite of Election date (First Sunday of Lent) or Easter Vigil date.
- The only Easter Vigil computation in the app is the dashboard countdown
  (`src/hooks/use-liturgical-day.ts:123-181`), and it is off by one day in any timezone west of UTC (Finding
  **H-6**).

### National / proper calendar

`country: "unitedStates"` is hardcoded at `src/lib/liturgical.ts:72`, `src/hooks/use-liturgical-day.ts:73`,
and `src/hooks/use-liturgical-day.ts:154`. There is no parish setting for it and no diocesan **proper**
calendar (a diocese's own patronal feasts, dedication of the cathedral, etc.), nor the parish's own titular
feast — for St. Michael Parish, the Feast of Sts. Michael, Gabriel and Raphael (29 September) is a **solemnity
in this parish** **[universal rule, parish-specific date]** and romcal's general US calendar will show it only
as a Feast.

The romcal options that control genuinely diocese-varying observances — `ascensionOnSunday`,
`corpusChristiOnSunday`, `epiphanyOnJan6` — are declared in `src/romcal.d.ts:26-30` but **never passed**
(Finding **H-5**).

`src/romcal.d.ts` is also inaccurate as documentation: line 26 declares `christmpianyDay` (a typo for nothing
that exists) and line 28 `christmasOn25thDec`, neither of which is a real romcal v1 option. An engineer reading
the `.d.ts` to discover the API will be misled.

---

## 5. Sacramental records

### What the schema captures

`src/db/schema.ts:215-232`:

| Column | Line | Notes |
|---|---|---|
| `sacramentType` | `:220-222` | `"baptism" \| "confirmation" \| "eucharist" \| "confession"` |
| `dateReceived` | `:223` | `notNull` |
| `location` | `:224` | `notNull`, free text |
| `minister` | `:225` | `notNull`, free text |
| `notes` | `:226` | |
| `proofProvided` | `:227` | boolean only — no document reference |

The add/edit form is `src/routes/participants/$id.tsx:1549-1810`; save is blocked unless date, location, and
minister are all non-empty (`:1749-1754`).

### What real parish practice requires, and what is missing

**[universal]** Canon 877 §1 requires the **baptismal register** to record the baptized person, the minister,
the parents, the godparents, the witnesses, and the **place and date** of baptism. Canons 535 §2 and 895
require that Confirmation, marriage, and reception into full communion be **notated back on the baptismal
record at the church of baptism**. In practice the parish must be able to write to the baptizing parish and
say "please annotate your Book __, page __, entry __."

Missing from the schema:

| Missing | Why it matters |
|---|---|
| **Parish/church of baptism as a structured field** (name, city, state/country, diocese) | `location` is one free-text field, so the parish cannot reliably contact the baptizing church to request a certificate or send the required notation. |
| **Register book / page / entry number** | This is the identifier a baptizing parish needs to locate and annotate the record. Without it the notation request usually fails. |
| **Certificate document** | `proofProvided` is a bare boolean (`:227`). There is no upload, no filename, no date-received, no "requested / awaiting reply" state. A parish routinely waits weeks for a certificate; the app cannot express "requested." |
| **Baptism validity assessment / conditional baptism flag** | See §3(d). No way to record doubt, investigation, or a conditional baptism. |
| **Baptismal (Christian) name** | Often differs from the legal name; appears on the certificate. |
| **Confirmation saint name** | **[configurable]** whether the parish uses one, but very commonly recorded and printed on certificates. There is no field. |
| **Godparent / sponsor names *on the sacrament record*** | The participant has one `sponsorId` (`src/db/schema.ts:159`) pointing at the current OCIA sponsor. That is not the same as the godparents of record at a baptism 30 years ago, which is what a certificate shows. |
| **Marriage (Matrimony)** as a sacrament type | Modelled instead as a `marriageStatus` string on the participant (`src/db/schema.ts:164-172`) — see §7, Findings H-7 and H-8. |
| **Optionality of `minister`** | Required by both schema (`:225`) and form (`:1753`). For a convert baptized decades ago abroad, the minister's name is frequently unknown. Requiring it produces fabricated data in a sacramental record. |

### `"confession"` is the wrong value and a privacy hazard

`src/db/schema.ts:222` and `src/lib/types.ts:78` include `"confession"`. Two problems:

1. **Terminology.** The sacrament's proper name is **Penance** or **Reconciliation**; "confession" names one
   act within it. UI renders the raw enum value capitalized (`src/routes/participants/$id.tsx:1657-1659`), so
   users literally see "Confession."
2. **Confidentiality.** The seal of confession (canon 983) is absolute. Storing the **minister** — a required
   field (`:225`) — for a person's confession records *who heard whose confession*. Recording that a
   participant celebrated first Reconciliation is normal parish practice; recording the confessor in a
   queryable database is not, and would alarm any priest who saw it (Finding **H-9**).

---

## 6. Rites and stage progression

### The real structure **[universal]**

Four **periods** separated by three **steps** (threshold rites):

```
  Precatechumenate / Inquiry
      │  ── Rite of Acceptance into the Order of Catechumens   (unbaptized)
      │     Rite of Welcoming the Candidates                   (baptized, optional)
  Catechumenate
      │  ── Rite of Election, 1st Sunday of Lent, with the bishop   (unbaptized → "the elect")
      │     Call to Continuing Conversion                          (baptized)
  Purification & Enlightenment  (= Lent)
      │     Scrutinies — 3rd, 4th, 5th Sundays of Lent    (the elect only)
      │     Presentation of the Creed — week after 1st Scrutiny
      │     Presentation of the Lord's Prayer — week after 3rd Scrutiny
      │     Preparation Rites — Holy Saturday morning
      │  ── EASTER VIGIL: Baptism + Confirmation + Eucharist    (the elect)
      │     Reception into Full Communion: Profession of Faith + Confirmation + Eucharist  (candidates)
  Mystagogy  (Easter → Pentecost)
```

### Verification of `src/lib/default-stages.ts`

| Code | Line | Verdict |
|---|---|---|
| `inquiry` / "Inquiry Period" | `:2-8` | ✅ Correct **[configurable]** parish name for the Precatechumenate. |
| `catechumenate` / "Catechumenate" | `:9-15` | ✅ Correct. |
| `purification` / "Purification & Enlightenment" | `:16-22` | ✅ Correct name. ⚠️ Applied to candidates too, where it does not strictly belong. |
| `mystagogy` / "Mystagogy" | `:23-29` | ✅ Correct. |
| `completed` / "Completed" | `:30-36` | ⚠️ Administrative, not liturgical. The proper term for the newly baptized in this window is **neophyte**. Acceptable as a workflow state; note it is not a canonical status. |
| Confirmation track: `registration`, `preparation`, `ready_for_confirmation`, `confirmed` | `:37-64` | ✅ Fine — entirely **[configurable]** parish workflow, no canonical claim made. |

**The four OCIA periods are correct and correctly ordered.** This is the strongest part of the domain model.

### Rite names

`src/routes/participants/$id.tsx:1160-1173` (OCIA track) lists twelve rites. Checked individually:

- ✅ Rite of Acceptance into the Order of Catechumens, Rite of Welcoming, Rite of Election, Call to Continuing
  Conversion, Rite of Sending, First/Second/Third Scrutiny, Presentation of the Creed, Presentation of the
  Lord's Prayer, Preparation Rites (Holy Saturday), Sacraments of Initiation (Easter Vigil) — all real rites,
  all correctly named.
- ❌ **Missing: "Reception into Full Communion" / "Profession of Faith"** — the defining rite for candidates.
- ❌ **Missing: the optional Penitential Rite for candidates** (2nd Sunday of Lent).
- ⚠️ The whole list is shown to catechumens **and** candidates alike (`:1230-1232`) — see Finding H-1.

`src/routes/participants/$id.tsx:1175-1179` (Confirmation track): "Enrollment for Confirmation",
"Presentation of the Creed", "Rite of Confirmation" — fine, **[configurable]**.

### Ordering and date constraints: not encoded

The app records rites as **free text on a stage transition** (`riteName`, `src/db/schema.ts:356`), optional in
the form (`src/routes/participants/$id.tsx:1324-1327`), with a "custom" escape hatch (`:1216-1217`). There is:

- **No** constraint that the Rite of Election falls on the First Sunday of Lent.
- **No** constraint that the Scrutinies fall on the 3rd/4th/5th Sundays of Lent, or that there are exactly
  three, or that they precede the Vigil.
- **No** constraint that initiation happens at the Easter Vigil.
- **No** link between a rite name and the stage transition it is supposed to accompany — any rite can be
  attached to any transition.
- **No** warning if a rite is recorded on a liturgically impossible date, even though the app already has the
  liturgical calendar loaded.

Forward-only movement *is* enforced: `src/routes/participants/$id.tsx:1238-1241` removes the current stage and
any previously-departed stage from the dropdown. That prevents accidental regression but also prevents
**correcting a mis-entered transition**, and it still allows **skipping** a period (Inquiry → Mystagogy
directly).

This looseness is arguably the right product decision — parish calendars vary, dioceses schedule Election on
different days, and a rigid workflow would fight the director. But it should be a **documented, deliberate**
choice with soft warnings, not silence. See Finding M-3.

### Stage editing is destructive of canonical position

`src/routes/settings/index.tsx:1347-1353` warns that restoring default stages will move participants on custom
stages to **the first stage of their track**. For a catechumen who has already celebrated the Rite of Election,
that resets them to "Inquiry." The transition history survives (`stage_transitions` is not touched), and
`src/hooks/use-stages.ts:71-113` does block deleting a stage that has participants or transitions attached —
good — but the restore path has no such guard.

---

## 7. Correctness findings

| Sev | Finding | Evidence | Correct Catholic practice | Recommendation |
|---|---|---|---|---|
| **H-1** | **Candidates are offered catechumen-only rites, and cannot record the one rite they need.** Both `catechumen` and `candidate` map to the `"ocia"` track, which selects `OCIA_RITE_NAMES`. A baptized candidate is therefore offered "Rite of Acceptance into the Order of Catechumens," "Rite of Election," the three Scrutinies, and "Sacraments of Initiation (Easter Vigil)." There is no "Reception into Full Communion" or "Profession of Faith" anywhere in the app. | `src/lib/types.ts:91-93`; `src/routes/participants/$id.tsx:1160-1173,1230-1232` | A baptized person is **never** enrolled in the Order of Catechumens, **never** elected, **never** scrutinized, and **never** baptized. They make a Profession of Faith and are received into full communion. **[universal]** | Filter the rite list by `participant.type`, not by track. Add `RECEPTION_RITE_NAMES` for candidates (Rite of Welcoming, Call to Continuing Conversion, Penitential Rite, Presentation of the Creed / Lord's Prayer, **Reception into Full Communion — Profession of Faith, Confirmation, Eucharist**). Keep `OCIA_RITE_NAMES` for catechumens only. |
| **H-2** | **`"catechumen"` (= unbaptized) is a silent default in the bulk importer and the kiosk walk-in flow.** An unlabelled spreadsheet row or a walk-in registration silently becomes "unbaptized." | `src/lib/csv-import.ts:229`; `src/hooks/use-walk-in.ts:22`; `src/routes/participants/new.tsx:50` | Baptismal status is never assumed; it is established from a record or from the person. **[universal]** | Remove the default in the importer — make missing type a **validation error** on the row. In the walk-in flow, either require the choice or introduce an explicit `unknown`/`pending_review` type that cannot be transitioned until resolved. The explicit form default (`new.tsx:50`) is acceptable since the field is visible. |
| **H-3** | **No way to record that a baptism is doubtful, invalid, or conditional.** The seed data itself lists "Non-denominational" and "Pentecostal" origins — exactly the cases needing investigation. | `src/db/schema.ts:215-232` (no validity field); `src/db/seed-data.ts:26-35` | LDS and Jehovah's Witness baptisms are invalid; Oneness Pentecostal (non-Trinitarian formula) is invalid; some independent communities require case-by-case investigation. Doubtful baptism → **conditional baptism**. **[universal]** | Add `baptismValidity: "presumed_valid" \| "verified_valid" \| "doubtful" \| "invalid" \| "under_review"` and `isConditional: boolean` to `sacraments_received`. Surface "under review" prominently on the participant header. |
| **H-4** | **romcal key maps are wrong; the dashboard shows raw romcal internals to users.** `RANK_MAP` has `WEEKDAY` but romcal emits `FERIA`, so on an ordinary weekday the dashboard renders "· FERIA". `SEASON_MAP` uses `ADVENT`/`CHRISTMASTIDE`/`LENT`/`EASTER_TRIDUUM`/`EASTERTIDE`/`ORDINARY_TIME`; romcal emits `"Advent"`, `"Christmastide"`, `"Lent"`, `"Holy Week"`, `"Easter"`, `"Early Ordinary Time"`, `"Later Ordinary Time"` — **not one key matches**, so users see "Early Ordinary Time" and "Later Ordinary Time" as if they were seasons. `COMMEMORATION` is also unmapped. | `src/hooks/use-liturgical-day.ts:31-38,40-47,49-56`; rendered at `src/routes/index.tsx:320-323` | The seasons are Advent, Christmas, Lent, the Sacred Paschal Triduum, Easter, and **one** Ordinary Time. "Feria" is Latin jargon, not a user-facing word. **[universal]** | Rewrite both maps against romcal's actual strings. Map `FERIA` → "Weekday"; collapse `Early`/`Later Ordinary Time` → "Ordinary Time"; map `Holy Week` → "Holy Week" and detect the Triduum via `type === "TRIDUUM"`. Add a unit test asserting every key romcal emits for a given year is present in both maps. |
| **H-5** | **Diocese-varying observances are never configured.** `country: "unitedStates"` is hardcoded and `ascensionOnSunday` / `corpusChristiOnSunday` / `epiphanyOnJan6` are declared but never passed. | `src/lib/liturgical.ts:72`; `src/hooks/use-liturgical-day.ts:73,154`; `src/romcal.d.ts:26-30` | Ascension is observed on **Thursday** in the ecclesiastical provinces of Boston, Hartford, New York, Newark, Omaha and Philadelphia, and transferred to Sunday elsewhere in the US. **[configurable by province]** Getting it wrong misstates a holy day of obligation. | Add country and Ascension/Corpus Christi/Epiphany settings to the `parishes` table and thread them through both romcal call sites. Also add the parish's own titular feast (St. Michael, 29 Sept) as a parish-level solemnity overlay. |
| **H-6** | **Easter Vigil date is computed one day early in any timezone west of UTC.** `entry.moment` is a UTC-midnight ISO string; `new Date(...)` + local `getDate()` rolls back a day, then the code subtracts another. For 2026 (Easter = 5 Apr, Vigil = 4 Apr) a US user gets **3 April**, and the dashboard countdown is off by one. This also violates the project's own rule at `src/lib/utils.ts:23-24` ("NEVER use `new Date(dateStr)`"). | `src/hooks/use-liturgical-day.ts:128-134,166-173`; countdown rendered at `src/routes/index.tsx:348-368` | The Easter Vigil is the night of **Holy Saturday**, the day before Easter Sunday. **[universal]** | Do not compute it — romcal emits the key `holySaturday` directly (already used correctly at `src/components/sessions/session-calendar-cell.tsx:36`). Read that entry's `moment` and `.slice(0,10)`, then compare with `todayDateString()` using the project's own date helpers. |
| **H-7** | **`marriageStatus` mislabels a declaration of nullity and omits the case that actually matters.** The enum offers `annulled` but has no value for *divorced and civilly remarried without a declaration of nullity* — the one situation that genuinely impedes reception of the sacraments. | `src/db/schema.ts:164-172`; `src/lib/types.ts:113-134`; seeded mechanically at `src/db/seed-requirements.ts:32-41` | A declaration of nullity is a finding about a **prior** marriage; a person who has received one is canonically **free**, not in a state called "annulled." The genuine obstacle is an existing **prior bond** or an irregular union. **[universal]** | Replace with a model that asks the real question: `priorMarriage: boolean`, `priorBondResolved: "n/a" \| "death" \| "declaration_of_nullity" \| "case_pending" \| "unresolved"`, and `currentUnionStatus: "none" \| "canonically_valid" \| "needs_convalidation" \| "irregular"`. Never render the word "annulled" as a person's status. |
| **H-8** | **`married_civil` wrongly implies a defective marriage.** The label "Married (Civil)" combined with `convalidation_needed` invites the assumption that a civilly-married candidate needs convalidation. | `src/lib/types.ts:125-133`; `src/db/seed-requirements.ts:32-41` assigns `convalidation_needed` by index | **Canonical form binds only Catholics.** Two baptized non-Catholics married in a civil ceremony are presumed to have a **valid and sacramental** marriage; they need no convalidation. Convalidation is normally at issue for a **Catholic** who married outside the Church. **[universal]** | Make the field depend on `type`: for `candidate` (baptized non-Catholic) default to "presumed valid"; only surface convalidation prompts for `confirmation_candidate` (baptized Catholic) or where a prior bond exists. Add helper text stating the rule so a volunteer does not guess. |
| **H-9** | **`"confession"` as a sacrament type, with a required `minister` field.** Records who heard whose confession. | `src/db/schema.ts:220-222,225`; `src/lib/types.ts:78`; form at `src/routes/participants/$id.tsx:1697-1708,1753` | The sacrament is properly **Penance / Reconciliation**. The seal of confession (canon 983) is inviolable; the confessor's identity has no place in a searchable record. **[universal]** | Rename the value to `reconciliation` (label "Penance / Reconciliation") with a migration mapping `confession` → `reconciliation`. Make `minister` **optional** and hide it entirely for this type. Consider recording only "first Reconciliation celebrated: date." |
| **H-10** | **Row-level security is `USING (true)` on every table, including `sacraments_received` and `participants`.** There is no parish scoping and no role scoping in the database. | `src/db/setup-rls.ts:15-36` (`CREATE POLICY "Allow all for dev" ... FOR ALL USING (true) WITH CHECK (true)`), with a `TODO` at `:14` | Sacramental and marital records are confidential pastoral data. | Must not ship. Implement `parish_id`-scoped policies plus role-based restriction on `sacraments_received` and the marital fields before production. |
| **M-1** | **Sponsor model cannot express canonical eligibility, and only one sponsor is possible.** The only qualification tracked is `isParishMember: boolean`. | `src/db/schema.ts:99-118,105`; single `sponsorId` at `:159` | A godparent/sponsor must be a **confirmed Catholic who has received the Eucharist, at least 16, living a life consistent with the faith, and not the candidate's parent** (canons 873-874, 892-893). A candidate may have **two** godparents — one man, one woman. A baptized non-Catholic may serve only as a **Christian witness**. **[universal]**; the **eligibility-letter workflow** is **[configurable]**. | Add `isConfirmedCatholic`, `dateOfBirth` or `isAtLeast16`, `eligibilityLetterOnFile`, `relationshipToParticipant`, and `role: "godparent" \| "sponsor" \| "christian_witness"`. Allow up to two per participant via a join table. |
| **M-2** | **No consistency check between `type` and baptism records.** A `catechumen` may hold a baptism record; a `candidate` may hold none; changing `type` requires no confirmation. | `src/db/schema.ts:147-149` vs `:215-232`; type dropdown at `src/routes/participants/$id.tsx:419,719-739` | See §3. **[universal]** | Warn (do not block) in the UI: "This participant is marked unbaptized but has a baptism record on file." Require a confirmation dialog on any change to `type`, and record the change in an audit trail. |
| **M-3** | **No liturgical ordering or date sanity for rites.** Rite of Election, the Scrutinies, and the Easter Vigil can be recorded on any date, in any order, or skipped; stages can be skipped; transitions cannot be corrected once recorded. | `src/db/schema.ts:356`; `src/routes/participants/$id.tsx:1216-1217,1238-1241,1324-1327` | Rite of Election → 1st Sunday of Lent; Scrutinies → 3rd, 4th, 5th Sundays of Lent; initiation → Easter Vigil. **[universal]** for the liturgical day; **[configurable]** when a diocese schedules Election on a nearby date. | Add **soft** validation using the already-loaded romcal data: warn when a rite's date does not match its expected liturgical day, and when a stage is skipped. Never hard-block — parish reality varies. Add an "amend/undo last transition" path for the director role. |
| **M-4** | **`location` and `minister` are `notNull` on sacramental records.** | `src/db/schema.ts:224-225`; form guard at `src/routes/participants/$id.tsx:1749-1754` | Converts routinely cannot name the minister of a baptism performed decades ago or abroad. | Make `minister` nullable with an "unknown" affordance. Keep `location` required but split it into structured parish/city/state fields (see §5). |
| **M-5** | **The "Readiness" report makes a pastoral judgement from a naive formula.** Passing `!!p.marriageStatus` counts *any* recorded status as satisfied — including `convalidation_needed`, which is precisely *not* ready. `birthCertificateProvided` is checked for every type, and proof of **baptism** is never checked for candidates. Attendance ≥75% is weighted equally with canonical prerequisites. Output labels a person "Ready" / "Needs Attention." | `src/lib/export.ts:303-368`, esp. `:338-348` | Readiness for the sacraments is a **pastoral judgement reserved to the pastor/director**, informed by canonical prerequisites — not an arithmetic score. **[universal]** that it is a judgement; **[configurable]** what a parish's checklist contains. | Split the checks by participant type (catechumens: no baptism record expected; candidates: **valid** baptism proof required). Never count `convalidation_needed` as satisfied. Rename the output column to "Checklist Complete" and drop the "Ready" verdict, or clearly mark it "administrative checklist only — not a determination of readiness." |
| **L-1** | **`romcal.d.ts` misdocuments the library API.** `christmpianyDay` (`:26`) is a typo for nothing; `christmasOn25thDec` (`:28`) is not a romcal v1 option. `moment` is typed `string` but the code defensively handles non-strings (`src/hooks/use-liturgical-day.ts:129-131`). | `src/romcal.d.ts:21-31` | — | Correct the declaration against romcal v1's real options (`year, country, locale, christmastideEnds, epiphanyOnJan6, corpusChristiOnSunday, ascensionOnSunday, type, query`). |
| **L-2** | **Dead multi-celebration UI.** romcal v1 returns exactly one entry per date, so `celebrations.length > 1` never fires and optional memorials are invisible. | `src/routes/index.tsx:335-344`; `src/lib/liturgical.ts:98-103` (map-of-arrays always length 1) | Several optional memorials can fall on one day; a parish may celebrate any of them. **[configurable]** | Either remove the dead branch or query romcal for the full day's options if showing alternatives is desired. |
| **L-3** | **`WHITE` renders as gold; `BLACK` has no mapping.** | `src/lib/liturgical.ts:38-42,48-52,55-63` | Gold may substitute for white on solemnities; black is permitted for funerals and All Souls. **[universal]** | Give white a distinct light treatment from gold; add a `BLACK` entry. |
| **L-4** | **Debug logging dumps full liturgical entries to the console on every dashboard mount.** | `src/hooks/use-liturgical-day.ts:92` | — | Remove. |
| **L-5** | **"Completed" is used where "Neophyte" is the proper term** for the Easter→Pentecost window, and the app has no notion of "the elect" during Lent. | `src/lib/default-stages.ts:30-36`; no `elect`/`neophyte` anywhere | Catechumens are "the elect" from the Rite of Election until Baptism, and "neophytes" from Baptism through Mystagogy. **[universal]** | Derive a display-only label from `type` + current stage + transition history. Do **not** add these as new `type` enum values — they are phases of a catechumen's journey, not separate kinds of person. Stage *display names* remain **[configurable]** by the parish. |
| **L-6** | **"Restore default stages" resets participants on custom stages to the first stage of their track**, which can throw away a catechumen's canonical position (e.g. post-Election → back to Inquiry). Deletion of an in-use stage *is* correctly guarded. | `src/routes/settings/index.tsx:1347-1353`; guards at `src/hooks/use-stages.ts:71-113` | — | Block the restore, or require per-participant reassignment, when any participant would be moved backwards. |

---

## 8. Pastoral and privacy considerations

Sacramental and formation records are held by a parish under an expectation of **pastoral confidentiality**.
The data in this app is more sensitive than typical PII, and some of it is protected by canon law.

**Where the software must be careful:**

1. **Marital history.** `marriageStatus` (`src/db/schema.ts:164-172`) encodes divorce, annulment, and irregular
   unions. It is rendered on the participant profile (`src/routes/participants/$id.tsx:899-907`) with no
   role gate, and exported to Excel in **two** reports
   (`src/lib/export.ts:97,118-121` and `:322,357-360`). A volunteer catechist and even a `readonly` user can
   export it — every role in `ROLE_PERMISSIONS` has `"export"` (`src/lib/auth.tsx:62-86`). This should be
   restricted to director/coordinator, and the exports should omit it by default with an explicit opt-in.

2. **Conversion from another faith.** `denominationOfOrigin` (`src/db/schema.ts:157`) records that a person is
   leaving another religious community. In some families and some countries this is genuinely dangerous
   information. Treat it as sensitive; do not surface it in rosters, kiosk screens, or shared exports.

3. **The seal of confession.** See Finding H-9. Never store, display, or export the minister of a
   Reconciliation record.

4. **Minors.** `dateOfBirth` is captured (`src/db/schema.ts:146`) and exported (`src/lib/export.ts:95,116`).
   The OCIA process includes adapted forms for children of catechetical age; a minor's records carry
   additional legal and safeguarding obligations, and a minor's marital/family data should never be exported
   casually. The app does not distinguish minors at all.

5. **Notes fields.** `participants.notes` (`src/db/schema.ts:163`), `sponsors.notes` (`:110`),
   `stage_transitions.notes` (`:360`), and `sacraments_received.notes` (`:226`) are free text where directors
   will inevitably record pastorally sensitive detail. `notes:write` is granted to catechists
   (`src/lib/auth.tsx:78`) and notes are exported at `src/lib/export.ts:148,163`. Consider a separate
   "confidential note" visible only to director/coordinator.

6. **Deletion is real deletion.** Deleting a participant cascades to their sacrament records
   (`src/routes/participants/$id.tsx:261`), and settings has a bulk purge
   (`src/routes/settings/index.tsx:1960-1963`). Sacramental information is the parish's permanent record;
   prefer soft-delete/archive, and never let a non-director purge.

7. **No row-level isolation today.** Finding H-10: every table is `USING (true)`
   (`src/db/setup-rls.ts:33-35`). Until that is fixed, treat the database as if all parish data is public to
   anyone with the client key.

---

## 9. Guidance for AI agents and engineers

1. **Never rename a canonical status to a friendlier word.** `catechumen`, `candidate`, `elect`, `neophyte`,
   `sponsor`, `godparent` are technical terms with fixed meanings. "Student," "member," "attendee," "mentor,"
   and "graduate" are not synonyms. If a label reads awkwardly, add a tooltip — do not change the term.

2. **Never drop the baptismal parentheticals.** `"Catechumen (unbaptized)"`,
   `"Candidate (baptized non-Catholic)"`, `"Confirmation Candidate (baptized Catholic)"`
   (`src/lib/types.ts:99-101`) are the app's single strongest safeguard against the conflation described in §3.

3. **Never default a participant's `type`.** Absent baptismal information, fail loudly. Do not infer
   "catechumen" (see Finding H-2). Do not infer type from denomination, name, or anything else.

4. **Baptism is unrepeatable.** Any feature, migration, or seed that could result in a baptized person being
   routed to Baptism is a blocking bug, not a papercut.

5. **Use OCIA, not RCIA, in all new code, UI copy, and identifiers.** The codebase is already 100% OCIA.
   Preserve "RCIA" verbatim wherever it appears in historical data, imported spreadsheets, or parish
   documents, and accept it as an input alias — but never write it.

6. **Ask the parish before changing a stage definition.** Stage `displayName` and the stage list are
   **[configurable]** on purpose (`src/routes/settings/index.tsx:1157-1465`). The four underlying **periods**
   — Precatechumenate, Catechumenate, Purification & Enlightenment, Mystagogy — are **[universal]** and must
   not be reordered, merged, or removed in `src/lib/default-stages.ts`. Changing a stage rewrites where real
   people stand in a real process.

7. **Distinguish universal from configurable before you hardcode.** Fixed: which rites belong to whom; the
   liturgical days of Election, the Scrutinies, and the Vigil; the unrepeatability of Baptism; godparent
   qualifications. Parish- or diocese-specific: stage display names, program calendar, session topics, sponsor
   vetting workflow, Ascension/Epiphany/Corpus Christi transfer, the parish's titular feast. Configurable
   things belong in the `parishes` table, not in a constant.

8. **Do not invent liturgical dates.** romcal already emits `holySaturday`, `easter`, `1stSundayOfLent`,
   `3rdSundayOfLent`, `pentecostSunday`, etc. Read the key. Never derive a liturgical date by adding or
   subtracting days from another (this is how Finding H-6 happened).

9. **Follow the project's own date rules** in `src/lib/utils.ts:20-25`: use `parseDateString`/`toDateString`/
   `todayDateString`; never `new Date("YYYY-MM-DD")`; never `toISOString().split("T")[0]`. romcal's `moment`
   is a UTC-midnight ISO string — take `.slice(0, 10)`, never construct a local `Date` from it.

10. **Treat sacramental, marital, and denominational data as confidential by default.** New exports, reports,
    kiosk views, and API responses must exclude `marriageStatus`, `denominationOfOrigin`, `dateOfBirth`, and
    all `notes` fields unless the caller is a director or coordinator and has explicitly opted in.

11. **Never record or display the minister of a Reconciliation.** Seal of confession, canon 983.

12. **When in doubt, ask the OCIA director — do not guess and do not ask an LLM to adjudicate.** Canon law and
    liturgical norms have exceptions, diocesan variations, and pastoral discretion that this document
    deliberately does not attempt to encode. A plausible-sounding answer that is wrong here has consequences
    for a real person's sacramental life.
