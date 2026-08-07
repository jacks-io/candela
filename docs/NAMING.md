# Naming

Product and workflow names, the register of everything considered, and the process for naming
anything new. Decided 2026-08-07.

---

## Decisions

| Name | Scope | Means | Visibility |
|---|---|---|---|
| **Candela** | The product | The **paschal candle** carried into a dark church at the Easter Vigil — where the OCIA journey ends | **Public.** Marketing, docs, repo, brand |
| **Alba** | Public sign-up + intake | **Dawn**, first light — and the **alb**, the white garment the newly baptized are clothed in | **Internal + marketing.** Never a UI label |
| **Camino** | The participant journey — stages, transitions, rites, progression | **The Way** — the pilgrimage road | **Internal only.** See the restriction below |

They form the arc of the process:

> **Alba** — they arrive at first light.
> **Camino** — they walk the way.
> **Candela** — they reach the candle at the Vigil.

**Mark:** a **scallop shell**. Chosen originally for the Camino de Santiago, but it survives on
stronger grounds — a scallop shell is the traditional vessel for pouring water at a **baptism**, and
sits in every sacristy. It names the sacrament, not the pilgrimage.

### ⚠️ Camino is internal-only, without exception

[Diocesan](https://diocesan.com/camino/) sells a product called **Camino** — Catholic parish
management software, 30-year vendor, same buyer, overlapping category (household records,
sacramental history, religious education).

Using it as an internal codename carries no trademark exposure. Using it anywhere a customer can see
does. The line:

| Allowed | Forbidden |
|---|---|
| Module and directory names | Any UI label or nav item |
| Schema, code, internal docs | Marketing, website, sales material |
| Commits, issues, agent prompts | Anything shown to a parish or diocese |

If it ever needs to surface externally, rename it first.

### Names are internal; users see plain language

A parish director should never learn our vocabulary to find a screen.

| We say | A user sees |
|---|---|
| Alba | **"Becoming Catholic"** (public) · **"Inquiries"** (staff) |
| Camino | **"Journey"** / **"Stages"** |
| Candela | **Candela** — the only one that is also the brand |

---

## Naming rules

Derived from this exercise. Apply to any future product, module, or workflow name.

1. **Clear it before you fall in love.** Two strong candidates died to prior art *after* being
   chosen. Run the [clearance check](#clearance-check) early, not at the end.
2. **Name a place, a threshold, or a moment — not a sacred thing.** *Narthex*, *Alba*, and *Candela*
   are safe. *Chrism*, *Sacrament*, or *Eucharist* as a commercial brand will make the pastors you
   are selling to wince.
3. **Pass the sound test.** Favour sonorants (L, M, N, R), open vowels, 2–3 syllables, no consonant
   clusters. *Lumen* and *Candela* pass; *Ianua* (vowel pile-up), *Initium* ("ti" cluster), and
   *Symbolum* (competing stresses) fail. You will say this out loud to pastors for years.
4. **Ownability beats beauty.** *Alba* was the prettiest candidate and was rejected as a product name
   because it cannot be owned — common given name, common place name, and the Gaelic name for
   Scotland. A name you cannot own is a name you will change in two years.
5. **Check Spanish.** A large share of US parishes are Spanish-speaking. *Candela* is the ordinary
   word for candle, but in Caribbean Spanish it also colloquially means fire in the sense of trouble
   (*"está candela"*). Known and accepted; check the next one too.
6. **Compounding does not escape a collision.** In the same product category, "Credo Path" reads as
   an *official companion* to Credo — more confusing than the bare name, not less.
7. **A name should teach the product.** *Candela* points at the Easter Vigil, so it tells an OCIA
   director what this is for. *Camino* — journey — could have been any product.

### Clearance check

Run in this order. Stop at the first hit.

1. **Catholic publishing and formation programs** — caught *Credo*
2. **Catholic parish and diocesan software** — caught *Camino*
3. **Trademark in the formation/software category**
4. **GitHub org/repo, npm, domains** (`.church`, `.app`, `.org`)
5. **Spanish and Italian colloquial meaning**

---

## Rejected, with cause

| Name | Why |
|---|---|
| **Credo** | [TAN Books / Thomistic Institute](https://tanbooks.com/catholic-programs/other-study-programs/credo-an-ocia-program/) publish *"Credo: An OCIA Program"* — 36 lessons, videos, catechist guide, prayer book. Same category, same buyer, same channel, same RCIA→OCIA moment. A parish seeing Credo software beside their Credo binder assumes TAN made it. |
| **Credence · Credere · Credens** | The whole `cred-` family sits in Credo's shadow within this niche |
| **Camino** *(as the public name)* | Diocesan's parish management software — see above. Retained internal-only |
| **Alba** *(as the product name)* | Unownable. Retained as a workflow name, where crowding does not matter |
| **Limen** | Best meaning of any candidate — *the threshold*, the literal state of a catechumen — but one letter from *Lumen* and two from *Linen*. Autocorrect would fight it forever |
| **Lumen** | No collision found; passed over for the autocorrect adjacency above and heavy use in tech |
| **Narthex** | Strong and precise — the room where catechumens historically waited — but did not sound good enough to say daily |

---

## Candidate register

Everything considered, kept for future modules and workflows. Nothing here is cleared — run the
[clearance check](#clearance-check) before using any of it.

### Threshold & place
`Narthex` (entrance hall; where catechumens waited) · `Limen` (the threshold; root of *liminal*) ·
`Ianua` (gate; *Ianua Caeli*) · `Porta` (door; *Porta Fidei*) · `Aditus` (approach) ·
`Atrium` (courtyard — note: owned by Catechesis of the Good Shepherd) · `Threshold`

### Light & dawn
`Candela` ✅ · `Alba` ✅ · `Lumen` · `Lucerna` (oil lamp) · `Oriens` (the rising; *O Oriens*) ·
`Claritas` · `Lux` · `Aurora`

### Journey
`Camino` ✅ · `Emmaus` (the road of recognition) · `Peregrina` (pilgrim) · `Iter` · `Gradus` (step,
stage) · `Via`

### Creed & profession
`Credo` ❌ · `Symbolum` (the Creed's formal name; *Traditio Symboli*) · `Professio` (*Professio
Fidei* — what candidates make at reception) · `Fides` · `Assensus` · `Credence` ❌

### Beginning & initiation
`Initium` (root of *initiation*) · `Adventus` (arrival) · `Fons` (the baptismal font) ·
`Vigilia` (*Vigilia Paschalis*) · `Kerygma` (the initial proclamation)

### Parish life
`Angelus` (the bell calling to prayer) · `Ambry` (cabinet holding the **Oil of Catechumens**) ·
`Novena` · `Ordo` (the book of liturgical directions) · `Adsum` (*"Here I am"* — the response when
called by name)

> **`Ambry` and `Adsum` are the two strongest unused candidates.** *Ambry* is where the Oil of
> Catechumens is literally kept. *Adsum* is what you say when your name is called — a good fit for
> attendance or the kiosk.

---

## Competitive landscape

Established in the clearance searches, and worth keeping current.

**General Catholic parish management (crowded):** ParishSOFT · ParishStaq (Pushpay) · eCatholic ·
OSV Church Manager · ACS Parish Data · Sacramentum · **Camino (Diocesan)**

**OCIA formation content:** Credo (TAN / Thomistic Institute) · Symbolon (Augustine Institute) ·
FORMED

**OCIA *process* management — roster, intake, stages, rites, attendance, cohorts: no established
product found.** Existing suites carry sacramental registers but do not model the initiation process
itself. That gap is what Candela is for — and it is why Diocesan holding "Camino" costs little: we
are not competing with them, and we do not want to be mistaken for them.
