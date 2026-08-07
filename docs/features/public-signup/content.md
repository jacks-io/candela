# Public Sign-Up — Content & Copy Deck

**Surface:** the one page at St. Michael Parish that a stranger can reach without an account.
**Owner:** content-designer. **Authority:** this document is the source of truth for every user-facing
string on this page. If the implementation and this file disagree, this file is right.
**Domain authority:** [`docs/domain/CATHOLIC-CONTEXT.md`](../../domain/CATHOLIC-CONTEXT.md). Nothing here
overrides it.

**Status:** draft for review. Items marked 🟡 need the pastor's or the director's sign-off before
they go live. Items marked 🟢 are safe to ship as written.

---

## 0. Who is on the other side of this page

Every decision below is made for one of these five people. They are not hypothetical; they are the
people a director meets every August.

| | Who | What they are afraid of |
|---|---|---|
| **A** | Not Christian at all. Grew up with nothing, or with another religion entirely. | Being treated as a project. Being asked a question they can't answer. Being the only one. |
| **B** | Baptized Catholic as a baby, hasn't been to Mass since they were fourteen. | Being scolded. Being asked why they left. Being told they have to start over. |
| **C** | Baptized in another Christian church. Married to a Catholic. Has been going to Mass for years without receiving Communion. | Being told their baptism doesn't count. Being made to feel like a guest in their own family. |
| **D** | Divorced, remarried, no declaration of nullity. Wants in and assumes the answer is no. | Being disqualified by a form before a human ever hears their story. |
| **E** | Recently bereaved. Not entirely sure why they're on this page. | Being pushed. Being enrolled in something. |

**The page has exactly one job:** get person A through E to type their name and press one button. It
is not a screening tool, not an application, and not a catechesis. Everything that can wait for the
conversation waits for the conversation.

---

## 1. Naming the page

### The problem

"OCIA" is unsearchable and unknown. So is "RCIA," to everyone except the people who were told the
word by a Catholic friend — and that group is large and highly motivated. "Christian Initiation" is
liturgical-book English. "Convert" is a word we don't use about people. Meanwhile the page has to be
findable by someone typing *how do I become catholic near me* into a phone at 11pm.

Being found and being understood pull in different directions here. The recommendation resolves both
without ever making the visitor learn a word to get in the door.

### Options considered

| # | Name | Understood by a stranger | Findable | Verdict |
|---|---|---|---|---|
| 1 | **Becoming Catholic** | Yes, immediately | Strong — matches the actual search phrase | **Recommended** |
| 2 | Exploring the Catholic Faith | Yes, and lower-commitment | Weak — nobody searches this | Good subhead, weak nav label |
| 3 | OCIA | No | Very weak | Never as the only label |
| 4 | Christian Initiation for Adults | Partly | Weak | Too formal; sounds like a rite, not a door |
| 5 | Interested in the Catholic Church? | Yes | Weak | Question-mark labels age badly in nav |
| 6 | Join Us / Get Involved | No — reads as volunteering | Weak | Rejected |

### Recommendation

| Slot | String |
|---|---|
| **Nav label** | `Becoming Catholic` |
| **URL** | `/becoming-catholic` |
| **`<title>`** | `Becoming Catholic — St. Michael Parish` |
| **H1** | `Becoming Catholic` |
| **Meta description** | `Wondering about the Catholic Church? Tell us a little about yourself and someone at St. Michael Parish will get in touch. No commitment, no cost, and no question is too basic.` |

Rationale: the nav label, URL, title and H1 are all the same three words, which is what makes a page
feel trustworthy in a search result. "Becoming" is a process, not a status — it accommodates person E,
who has not decided anything.

### The OCIA / RCIA problem, stated plainly 🟡

`CATHOLIC-CONTEXT.md` §9 rule 5 says: use OCIA, never write RCIA. That rule governs **what we call
the process.** It should not cost us the person who was told "you need to sign up for RCIA" by their
mother-in-law and is now searching for that word.

Proposal, in three parts:

1. **Never** render "OCIA" or "RCIA" in the H1, nav, or above the fold. The page never asks anyone to
   learn a word to get in.
2. One glossing line, placed low in the FAQ, where it helps rather than gates:

   > **You might have heard this called OCIA — or RCIA.**
   > Same thing. The Church updated the name a few years ago and most of us still slip and say the old
   > one. If someone told you to "sign up for RCIA," you're in the right place.

   This is not writing RCIA as our name for the process; it is glossing what the visitor was already
   told. It is the single highest-value line on the page for person B and person C. **Needs director
   sign-off** on the exception, and pastor sign-off if he has a view on the naming.
3. Serve `/rcia` and `/ocia` as **redirects** to `/becoming-catholic`. Machine-facing, not copy.

If the director declines part 2, keep parts 1 and 3. The redirects alone recover most of the traffic.

---

## 2. The full copy deck

Every string, with an ID. IDs are stable; strings are not. Copy is written for a page that reads top
to bottom on a phone.

### 2.1 Hero

| ID | String |
|---|---|
| `hero.eyebrow` | `St. Michael Parish` |
| `hero.h1` | `Becoming Catholic` |
| `hero.subhead` | `However you got here — curious, returning, or just following someone you love — there's a way in. It starts with a conversation, not a commitment.` |
| `hero.season` | *(seasonal, rotates — see §5.1)* |
| `hero.cta` | `Tell us about yourself` *(anchor link to the form)* |

Rejected headlines, and why, so nobody re-proposes them:

- *"Begin Your Journey of Faith"* — could be any organization on earth. Says nothing.
- *"Come Home to the Catholic Church"* — excludes person A and person C outright, and lands on person B
  as a reproach.
- *"Take the First Step Toward Full Communion"* — insider language, and it presumes the decision.
- *"Are You Being Called?"* — puts the burden of discernment on someone who came to read a webpage.

### 2.2 Opening invitation

| ID | String |
|---|---|
| `intro.body` | `Every year a group of adults at St. Michael meets to ask questions about the Catholic faith — what Catholics believe, why we do what we do at Mass, and what it would mean to belong. Some of them join the Church at the end of it. Some don't. Both are honest outcomes, and nobody is asked to decide anything on the way in.` |
| `intro.body2` | `The group meets weekly through the fall and winter. You can come to one and see what you think.` |

### 2.3 "Who this is for"

Deliberately written as a list of *situations*, not categories of person. Nobody has to identify as a
type.

| ID | String |
|---|---|
| `for.heading` | `This is for you if…` |
| `for.item.1` | `You've never been baptized, and you're wondering what it would mean to be.` |
| `for.item.2` | `You were baptized in another church — Lutheran, Baptist, Methodist, Orthodox, Anglican, Presbyterian, non-denominational, something else — and you're thinking about becoming Catholic.` |
| `for.item.3` | `You were baptized Catholic as a child but it stopped there. No First Communion, no Confirmation, maybe no memory of any of it.` |
| `for.item.4` | `You've been coming to Mass with your spouse or your kids for years, and you'd like to stop being the one who stays in the pew.` |
| `for.item.5` | `You were raised Catholic, you've been away a long time, and you don't know how to walk back in.` |
| `for.item.6` | `You aren't sure you belong on this list at all. That's the most common reason people write to us.` |
| `for.footer` | `You don't need to know which one you are. That's what the first conversation is for.` |

`for.item.6` is doing more work than any other line on the page. Do not cut it for length.

### 2.4 "What actually happens"

Counters the fear of being enrolled in something.

| ID | String |
|---|---|
| `next.heading` | `What actually happens` |
| `next.step.1.title` | `You send this form.` |
| `next.step.1.body` | `It takes about a minute. Most of it is optional.` |
| `next.step.2.title` | `Someone writes back.` |
| `next.step.2.body` | `A real person here reads it — not a mailing list. They'll suggest a time to talk, in person or on the phone, whichever you'd rather.` |
| `next.step.3.title` | `You talk.` |
| `next.step.3.body` | `Half an hour, mostly them listening. You can ask anything. Nothing you say makes you ineligible for anything.` |
| `next.step.4.title` | `You decide what's next.` |
| `next.step.4.body` | `Come to a session. Or think about it. Or write back in a year. The door doesn't close.` |

### 2.5 The form — heading and framing

| ID | String |
|---|---|
| `form.heading` | `Tell us about yourself` |
| `form.intro` | `Just enough for someone to get back to you. Two of these are required; the rest are here if you feel like it.` |

### 2.6 Fields — required

| ID | Label | Placeholder | Helper |
|---|---|---|---|
| `field.firstName` | `First name` | `` | — |
| `field.lastName` | `Last name` | `` | — |
| `field.preferredName` | `What should we call you?` | `` | `Optional — if it's not the name above.` |
| `field.email` | `Email` | `` | `This is how we'll reach you unless you tell us otherwise.` |
| `field.phone` | `Phone` | `` | `Optional. Some people would much rather get a call than an email.` |

Design notes:

- Placeholders stay **empty**. Placeholder text inside a field disappears the moment someone types and
  is a known accessibility problem; every hint here lives in persistent helper text instead.
- Do not label the name fields "Legal name." A person's legal name is a sacramental-record question,
  and this is not a sacramental record. Ask later.
- One of email **or** phone is required, not both. See §2.10 for the validation string.

### 2.7 Fields — the baptism question set

See §3. It is required, it is the only substantive question on the required path, and it is the
hardest copy in the feature.

### 2.8 Fields — the optional section

A single collapsed disclosure, closed by default.

| ID | String |
|---|---|
| `optional.toggle` | `A little more, if you'd like` |
| `optional.why` | `None of this is required, and leaving it blank costs you nothing. It just means the first conversation can start further along instead of covering ground you've already covered.` |

Do **not** write the toggle as "Additional information," "More details," or "Optional questions
(recommended)." The word "recommended" turns an optional field into a test.

| ID | Label | Helper |
|---|---|---|
| `field.dob` | `Date of birth` | `We ask because a few Church records need it eventually, and because the program looks a little different for someone under 18. It isn't used for anything else.` |
| `field.city` | `Town or neighborhood` | `Helps us suggest a meeting time you can actually get to.` |
| `field.household` | `Is anyone else thinking about coming with you?` | `A spouse, a friend, an adult child. People very often do this in twos.` |
| `field.contactPreference` | `Best way to reach you` | `` — radio: `Email` / `Phone call` / `Text` / `Either is fine` |
| `field.contactTime` | `Best time to reach you` | `Optional. "Evenings after 7" is plenty.` |
| `field.language` | `Language you'd prefer` | `We run in English. If you'd rather talk in another language, say so and we'll find someone.` |
| `field.heardFrom` | `How did you hear about us?` | `Genuinely just curious — it helps us know what's working.` |
| `field.questions` | `Anything you'd like us to know, or anything you want to ask?` | `A sentence is fine. So is nothing. So is three paragraphs — someone will read all of it.` |

#### The marriage question 🟡

A public form must **not** enumerate marital statuses. `CATHOLIC-CONTEXT.md` §8.1 treats marital data
as confidential pastoral information, and a dropdown containing "Divorced and remarried" on an
unauthenticated page tells person D that they have been sorted before anyone said hello. Findings H-7
and H-8 also establish that the enum we use internally is itself wrong.

So the public page asks nothing about marriage as a structured field. Instead, one reassurance, placed
inside the optional section, with no input attached:

| ID | String |
|---|---|
| `marriage.note` | `**About marriage —** it comes up for almost everyone, and it's almost never simple. Divorce, a wedding that wasn't in a church, a spouse who isn't Catholic, a situation you've been told is a dead end. You don't need to explain any of it here. Bring it to the conversation whenever you're ready, and know in advance that the answer is much more often "here's what we can do" than "no."` |

That last clause is the load-bearing one and it is a claim about pastoral practice, not just tone.
**Needs pastor sign-off.** If he prefers something narrower, fall back to:
`You don't need to explain any of it here. Bring it up whenever you're ready — it's a conversation, not a verdict.` 🟢

### 2.9 Privacy and consent

Plain language, above the button, no checkbox. A consent checkbox on a parish inquiry form adds
friction and implies a legal relationship that doesn't exist. If counsel requires one, add it — but
the notice below is the copy either way.

| ID | String |
|---|---|
| `privacy.heading` | `What happens to what you write here` |
| `privacy.body.1` | `This goes to the parish staff who run the program. Nobody else sees it. It isn't published, it isn't shared with other parishes or the diocese, and it isn't sold or used for fundraising.` |
| `privacy.body.2` | `We'll keep it while we're in touch with you. If you'd rather we deleted it, say so at any point and we will.` |
| `privacy.body.3` | `Sending this doesn't sign you up for anything or add you to any list.` |
| `privacy.contact` | `Questions about any of this? Email {parish_email} or call {parish_phone}.` |

`privacy.body.1` must be verified against what the parish actually does before it ships. If the parish
does add inquirers to the bulletin list, the line has to change. 🟡 — **director must confirm.**

### 2.10 Validation and error messages

Rules: name what happened, name what to do, never blame, never say "invalid." Validate on blur and on
submit — never on keystroke, which punishes someone mid-typing.

| ID | Trigger | String |
|---|---|---|
| `err.firstName.required` | first name empty | `We need a first name to know who we're writing back to.` |
| `err.lastName.required` | last name empty | `And a last name, so we don't mix you up with someone else.` |
| `err.contact.required` | both email and phone empty | `We need one way to reach you — an email address or a phone number, whichever you prefer.` |
| `err.email.format` | email fails parse | `That email address looks like it might have a typo. Worth a second look.` |
| `err.phone.format` | phone fails parse | `We couldn't read that as a phone number. Digits are fine — no particular format needed.` |
| `err.baptism.required` | baptism question unanswered | `One more thing: whether you've been baptized. "I'm not sure" is a real answer here and a very common one.` |
| `err.dob.future` | DOB in the future | `That date is in the future — probably a typo in the year.` |
| `err.dob.implausible` | DOB > 120 years ago | `That date's a little further back than we expected. Worth checking.` |
| `err.notes.tooLong` | free text over limit | `That's longer than this box can hold. Send us the short version and tell the rest to the person who calls — they'd rather hear it anyway.` |
| `err.submit.network` | request failed | `That didn't send — it looks like the connection dropped. Your answers are still here. Try again?` |
| `err.submit.server` | 5xx | `Something went wrong on our end, not yours. Your answers are still on this page. Try again in a moment, or email {parish_email} and we'll take it from there.` |
| `err.submit.duplicate` | same email within 24h | `It looks like this already came through — we have it, and someone will be in touch. If you meant to add something, email {parish_email} and it'll reach the same person.` |
| `err.submit.rateLimited` | rate limit hit | `We've had a lot of submissions from this connection in a short time. If that's a mistake, email {parish_email} and we'll sort it out.` |
| `err.summary.heading` | >1 error on submit | `A couple of things to fix before this can send:` |

Never ship: "Invalid input." "This field is required." "Error 500." "Please enter a valid email
address." "Oops!" Anything with an exclamation mark.

### 2.11 Submit button

| State | String |
|---|---|
| Default | `Send this to the parish` |
| Pending | `Sending…` |
| Success (pre-navigation) | `Sent` |
| After a failure | `Try sending again` |
| Disabled reason (tooltip / `aria-describedby`) | never disable the button; let it submit and show the errors |

Rejected: "Submit" (bureaucratic), "Apply" (implies acceptance — see §6), "Register" / "Enroll"
(implies commitment), "Get Started" (SaaS).

Alternate for the parish to consider, warmer but brittle if staff changes:
`Send this to <director-first-name>` 🟡 — director's call, and only if the app can keep the name in sync with the
actual director.

### 2.12 Confirmation screen

Full page replacement, not a toast. This is the last thing the visitor reads and it does more work
than the hero.

| ID | String |
|---|---|
| `done.h1` | `Got it. Thank you.` |
| `done.body.1` | `Someone here is going to read this — an actual person, at a desk, in this building. Not a form-letter, not an autoresponder.` |
| `done.body.2` | `They'll write back to {email_or_phone_they_gave} to find a time to talk. If you don't hear anything in a couple of weeks, please nudge us at {parish_email} — occasionally a message goes astray, and we'd much rather you chased us than assumed we weren't interested.` |
| `done.body.3` | `In the meantime you're welcome at any Mass. You don't have to tell anyone why you're there, and nobody will ask. Times are {mass_times_link}.` |
| `done.body.4` | `And if you thought of something after you hit send — you usually do — just reply to the email when it comes.` |
| `done.cta.secondary` | `Back to the parish website` |

Note that `done.body.2` gives a **backstop** ("a couple of weeks") rather than a **promise** ("within
48 hours"). See §6. If the parish commits to a real service level and will honor it, swap to:
`They'll be in touch within about a week.` 🟡 — **only with the director's explicit commitment.**

### 2.13 FAQ

Six questions, each answering a fear rather than a fact.

| ID | Q / A |
|---|---|
| `faq.1.q` | `Do I have to become Catholic?` |
| `faq.1.a` | `No. People come for a year, ask everything they've ever wanted to ask, and decide it isn't for them. That's a real outcome and it's an honest one. Nobody chases you.` |
| `faq.2.q` | `Does it cost anything?` |
| `faq.2.a` | `No. There's no fee. If a book gets handed out, it's given to you.` |
| `faq.3.q` | `I don't know anything about the Bible or the Church. Is that a problem?` |
| `faq.3.a` | `It's the normal starting point. Most people in the room can't find a book of the Bible without the index either, and the questions people are most embarrassed to ask are usually the ones everyone else was also wondering about.` |
| `faq.4.q` | `Can I bring someone?` |
| `faq.4.a` | `Please do. A spouse, a friend, whoever makes the door easier to walk through. They don't have to be Catholic and they don't have to sign anything.` |
| `faq.5.q` | `I was baptized somewhere, but I have no idea where and there's no certificate.` |
| `faq.5.a` | `Very common, and it's not your problem to solve. Parishes and churches keep registers, we know how to write to them, and we've done it plenty of times with less to go on than you'd think. A city, a decade, a grandmother's church — often that's enough.` |
| `faq.6.q` | `You might have heard this called OCIA — or RCIA.` 🟡 (see §1) |
| `faq.6.a` | `Same thing. The Church updated the name a few years ago and most of us still slip and say the old one. If someone told you to "sign up for RCIA," you're in the right place.` |

### 2.14 States other than the happy path

| ID | Context | String |
|---|---|---|
| `state.closed.heading` | Parish has turned the form off | `The sign-up form is closed just now` |
| `state.closed.body` | | `We're between groups at the moment. Email {parish_email} or call {parish_phone} and we'll put you on the list for the next one — that works exactly as well as the form.` |
| `state.offline` | No network on submit | `You appear to be offline. Nothing's lost — leave this page open and try again when you're back.` |
| `state.jsDisabled` | `<noscript>` | `This form needs JavaScript. If that's not an option, email {parish_email} or call {parish_phone} — a phone call has worked for two thousand years.` 🟢 (the last clause is a joke; cut it if the director doesn't like it) |

---

## 3. The baptism question set

### What it has to accomplish

The director must be able to derive one of three canonical types — `catechumen` (unbaptized),
`candidate` (baptized non-Catholic), `confirmation_candidate` (baptized Catholic) — from what a
stranger types, **without** the stranger encountering either word, and **without** the form guessing
when the answer is unclear.

Constraints from `CATHOLIC-CONTEXT.md`:

- §3 — the unbaptized/baptized distinction is the one thing that must not be conflated.
- Finding **H-2** — baptismal status is never defaulted or inferred. "I'm not sure" must reach the
  review queue as *unknown*, and the record must not be typeable until a human resolves it.
- §3(d) — "was baptized somewhere" ≠ "validly baptized." Latter-day Saint, Jehovah's Witness, Oneness
  Pentecostal and some independent baptisms need investigation. **The form must never adjudicate
  this**, and must never say or imply "that one doesn't count."

### The questions

**Q1 — always shown, required.**

> ### Have you been baptized?
> *Baptism is the ceremony with water — in any Christian church, at any age. If it happened when you
> were a baby you may only know because someone told you.*
>
> - ( ) Yes
> - ( ) No
> - ( ) I'm not sure

Notes on every word of that:

- **"Have you been baptized?"** — not "What is your baptismal status?", not "Are you a Christian?"
  Baptism is a fact about an event; Christianity is a claim about a person. Only the first one is
  ours to ask on a form.
- The gloss exists because person A may genuinely not know what the word means, and asking a question
  whose vocabulary you don't share is how you make someone leave a page.
- **"in any Christian church"** — pre-emptively tells person C that we are not asking whether it was
  Catholic, and that we are not about to tell them theirs was the wrong kind.
- **"I'm not sure"** sits in the list as a peer, not in a footnote. It is not "Other" and it is not
  last-by-shame — it is last because it is the natural reading order of yes/no/unsure.

**Q2 — shown only if Q1 = Yes. Required.**

> ### Where were you baptized?
>
> - ( ) In a Catholic church
> - ( ) In another Christian church — Lutheran, Baptist, Methodist, Orthodox, Anglican, Presbyterian,
>   non-denominational, or another
> - ( ) I'm not sure which

Notes:

- Naming the traditions out loud does two things: it makes the option legible to someone who doesn't
  think of themselves as belonging to a "denomination," and it signals that we recognize these
  baptisms rather than treating them as a curiosity. That signal matters enormously to person C.
- **Do not** turn this into a searchable denomination dropdown on the public page.
  `denominationOfOrigin` is flagged in §8.2 as sensitive — in some families, recording that someone is
  leaving another religious community is genuinely dangerous information. A radio with three options
  gives the director what they need to route the record; the specific church can be asked in the
  conversation, by a person, who can read the room.
- **Never** add an option like "In a church that isn't recognized" or list LDS / Jehovah's Witnesses
  separately. A public form must not tell anyone their baptism is invalid. That determination belongs
  to the pastor, after investigation, and it is one of the most sensitive conversations in the whole
  process.

**Q3 — shown if Q1 = Yes or "I'm not sure". Optional.**

> ### Anything you remember about it?
> *A church name, a town, roughly what year, whose idea it was. Anything at all helps — and if you have
> nothing, that's genuinely fine.*
>
> [ free text, 3 rows ]
>
> `☐ I don't have a baptism certificate.`
> *Most people don't. Tracking one down is our job, not yours, and we're good at it.*

Notes:

- The certificate checkbox is the single most anxiety-reducing control on the page. "Baptized but no
  record" is, per `OCIA-DOMAIN.md` §1, roughly half of all intake conversations. Naming it as normal
  and claiming it as parish work — *our job, not yours* — removes the most common reason someone
  abandons this form.
- "whose idea it was" is deliberate: it gives person B a way in that isn't a document. *"My
  grandmother, apparently"* is a genuinely useful answer for a director tracing a register.

**Q4 — shown only if Q1 = No. Not a question. One line.**

> Good to know — that's where a lot of people start, and it's the most straightforward path there is.

No follow-up, no "would you like to be baptized?", no anything. Person A has just told us the thing
that will define their whole year and we say *fine* and move on. That restraint is the copy.

### What the director receives

| Q1 | Q2 | Derived by the director | Queue must record |
|---|---|---|---|
| No | — | likely `catechumen` (unbaptized) | `baptized: false` |
| Yes | Catholic church | likely `confirmation_candidate` (baptized Catholic) | `baptized: true`, `tradition: catholic` |
| Yes | Another Christian church | likely `candidate` (baptized non-Catholic), **pending validity check** | `baptized: true`, `tradition: other_christian` |
| Yes | Not sure which | **unresolved** | `baptized: true`, `tradition: unknown` |
| Not sure | — | **unresolved** | `baptized: unknown` |

**Implementation requirement, not copy:** the review-queue record must carry the raw answers and must
**not** write `participants.type` at all. The director sets `type` after the conversation. Any code
path that maps a queue row to a `type` automatically re-creates Finding H-2 on a public, unauthenticated
surface — which is materially worse than the CSV importer, because nobody reviews it. The word
"likely" in the table above is doing real work.

### Two things the form must never do

1. **Never branch the visible flow** so that answering one way produces a visibly longer or shorter
   path than another. If "No" leads to four more questions and "Yes" to none, the visitor learns that
   one answer is the "problem" answer. The set above is deliberately near-symmetric: everyone answers
   one or two questions and sees one reassurance.
2. **Never show a progress meter, score, or "you may be eligible for…" summary.** No sorting language
   is ever shown back to the person.

---

## 4. Tone guide

For future contributors, and for AI agents generating copy against this surface.

### The seven rules

**1. Ask about events, not identities.**
People can answer *what happened*. They can't always answer *what they are*, and being asked to is
what makes a form feel like a test.

> ❌ "What is your current religious affiliation?"
> ✅ "Have you been baptized?"

**2. Make "I don't know" a first-class answer, visibly.**
If uncertainty is only expressible by leaving a field blank, uncertain people leave the page.

> ❌ "Denomination of baptism: [ dropdown, required ]"
> ✅ "Where were you baptized? · In a Catholic church · In another Christian church · I'm not sure which"

**3. Say why you're asking for anything non-obvious.**
A birthdate on a church form needs a reason. So does an address.

> ❌ "Date of birth *"
> ✅ "Date of birth — We ask because a few Church records need it eventually, and because the program
> looks a little different for someone under 18. It isn't used for anything else."

**4. Name the anxiety before the visitor has to.**
The fear they're carrying is almost always one you can predict. Saying it out loud costs one sentence
and buys enormous trust.

> ❌ "Please provide your baptismal certificate at your earliest convenience."
> ✅ "I don't have a certificate. — Most people don't. Tracking one down is our job, not yours."

**5. Errors describe the situation and the next move. Never the person.**

> ❌ "Invalid email address."
> ✅ "That email address looks like it might have a typo. Worth a second look."

**6. Warmth is specificity, not punctuation.**
Delight comes from a detail only this parish could have written. It never comes from an exclamation
mark or an emoji.

> ❌ "Thanks so much! We're SO excited to hear from you! 🎉"
> ✅ "Someone here is going to read this — an actual person, at a desk, in this building."

**7. Understate. Every time.**
This page is read by someone deciding whether we're safe. Enthusiasm reads as sales; restraint reads
as trustworthy. When a sentence could be warm or could be effusive, pick warm.

> ❌ "We can't wait to welcome you into the family of God!"
> ✅ "You're welcome at any Mass. You don't have to tell anyone why you're there, and nobody will ask."

### Words we never use on public surfaces

| Never | Why | Say instead |
|---|---|---|
| **catechumen**, **candidate**, **the elect**, **neophyte**, **catechumenate**, **mystagogy**, **precatechumenate** | Canonical statuses. Correct internally, meaningless-to-alienating to a stranger, and asking someone to self-select one is the failure mode this whole feature exists to avoid. | describe the situation: "if you've never been baptized…" |
| **OCIA**, **RCIA** as the page's name | Nobody searches them, nobody knows them. (One glossing line in the FAQ, per §1, is the sole exception.) | "Becoming Catholic" |
| **convert** *(as verb or noun about a person)* | Reduces a person to a transaction and lands badly on person B and C, who may not consider themselves to be converting from anything. | "becoming Catholic", "joining the Church" |
| **lapsed**, **fallen away**, **non-practicing**, **unchurched** | All four locate a fault in the reader. | "been away", "it stopped there", or just don't characterize it |
| **non-Catholic** *(as a label for a person)* | Defines someone by what they aren't. | "baptized in another church", "your spouse" |
| **irregular marriage**, **invalid marriage**, **annulled**, **convalidation**, **declaration of nullity** | Canonical vocabulary about the most private part of someone's life. Also — per Finding H-7 — "annulled" is not a status a person has. | "your marriage", "your situation", or say nothing and wait for the conversation |
| **eligible**, **qualify**, **requirements**, **accepted**, **approved**, **apply**, **application** | Turn a welcome into an admissions process. See §6. | "get in touch", "what happens next" |
| **enroll**, **register**, **sign up for the program** | Imply commitment at the point of first contact. | "tell us about yourself", "send this to the parish" |
| **journey** *(as a noun for their life)* | Exhausted. Also presumes a destination they haven't chosen. | say the actual thing: "the year", "the group", "these conversations" |
| **invalid**, **error**, **failed**, **required field** *(in UI text)* | Blames the person for a system's expectations. | see §2.10 |
| **seeker**, **inquirer** *(to their face)* | Fine as internal nouns. As a form of address they're jargon. | "you" |
| exclamation marks, emoji, **"Oops"**, **"Awesome"**, **"We're excited"** | Sales register. Wrong for a page someone opened at 11pm because their father died. | plain declaratives |

### One more, for AI agents specifically

When you cannot verify a claim about what the parish does, **do not write the claim.** "Sessions are
Wednesday evenings," "we respond within 48 hours," "the program is a year long," and "there's no cost"
are all facts about a specific parish, not general truths. Leave a `{token}` and flag it, or write the
sentence without the claim. A warm sentence that turns out to be false is worse than a plain one.

---

## 5. Delighters

Five, in descending order of confidence. "Delighter" here means *a moment where the page does
something a form has no business doing* — not decoration.

### 5.1 The seasonal line 🟢 (with 🟡 exceptions noted)

One sentence beneath the hero subhead, drawn from the liturgical calendar the app already loads
(`src/hooks/use-liturgical-day.ts`). Nobody else's sign-up page can do this, and it quietly tells the
visitor that this parish lives on a different calendar than the rest of the internet.

| Season | Line |
|---|---|
| **Ordinary Time (autumn)** | `The group forms in the fall, so this is a good moment to write.` 🟢 |
| **Advent** | `It's Advent — four weeks of the Church waiting for something. As good a season as any to begin.` 🟢 |
| **Christmas** | `It's still Christmas here — the season runs well past the 25th, which surprises most people.` 🟢 |
| **Lent** | `It's Lent. If you're wondering whether it's too late to start this year: it usually is, for this Easter. It's an unusually good time to start for the next one.` 🟡 — the "too late" claim is a scheduling fact the director must confirm, and the phrasing must not read as a closed door. |
| **Holy Week / Triduum** | `This is the busiest week of our year. It may take us a few extra days to write back — but we will.` 🟢 |
| **Easter** | `It's Easter — fifty days of it. A handful of people were baptized here at the Vigil this year, and every one of them started with a note like the one you're about to send.` 🟡 — factually depends on there having *been* baptisms this year; must be data-driven or suppressed. |
| **Pentecost → summer** | `Things are quiet over the summer and the next group starts in the fall. Write now and you'll be first on the list.` 🟢 |
| **29 September — Sts. Michael, Gabriel and Raphael** | `Today is our parish feast — Michael, Gabriel and Raphael. Ours is the one with the sword. Welcome.` 🟡 — pastor's call on tone; it's a joke, and the feast is a solemnity in this parish. |

Implementation note: default to the Ordinary Time line if the calendar lookup fails or returns a
season with no entry. Never render a raw romcal key (Finding H-4 — users have already seen "FERIA" and
"Early Ordinary Time" on the dashboard; do not repeat that here).

### 5.2 "You are not applying for anything" 🟡

Placed immediately above the form, in the visitor's line of sight as they decide whether to type.

> **You aren't applying for anything.**
> There's no decision being made about you at the other end of this. Nobody reads it looking for a
> reason to say no. It's a form because a form is easier than a phone call — that's all it is.

This is the line that speaks directly to person D, who arrived assuming they'd be disqualified. It is
also a claim about how the parish behaves, so it needs the director to confirm it's true and the
pastor to be comfortable with "nobody reads it looking for a reason to say no." **Pastor sign-off.**

Safe fallback if either declines: `It's a form because a form is easier than a phone call. That's all it is.` 🟢

### 5.3 The certificate line 🟢

Already specified at Q3 and FAQ 5, but calling it out as a delighter because it is the one people
remember:

> **I don't have a baptism certificate.**
> Most people don't. Tracking one down is our job, not yours, and we're good at it.

Two moves in eighteen words: it normalizes the gap, and it transfers the work from the anxious person
to the institution. Ship it.

### 5.4 The confirmation screen 🟢

Specified in §2.12. The delighter is `done.body.1`:

> Someone here is going to read this — an actual person, at a desk, in this building. Not a form-letter,
> not an autoresponder.

And the invitation to nudge us in `done.body.2` — *"we'd much rather you chased us than assumed we
weren't interested"* — which pre-forgives the parish's own slowness and hands the visitor permission
to follow up. Nobody expects a church form to do that.

### 5.5 "Come and see nothing happen" 🟡

For the FAQ or the bottom of the page.

> **Can I just come to Mass first and see?**
> Yes, and plenty of people do exactly that for months before they write to us. Sit at the back. Stand
> when everyone stands or don't. You don't have to receive Communion and nobody is counting. If you'd
> like someone to sit with you the first time, say so on the form and we'll arrange it.

The last sentence is an operational commitment — the parish must actually be able to do this. **Director
sign-off**, and it should be cut rather than softened if they can't reliably deliver it. The rest of
the answer is 🟢.

---

## 6. What must not be promised

The page is a first contact with a stranger. Every sentence below is a promise the copy must not make,
because breaking it would be a pastoral failure, not a customer-service one.

| Never promise | Why | What we say instead |
|---|---|---|
| **A response time** ("within 24 hours", "we'll call you tomorrow") | Parishes are small and Holy Week exists. A missed promise from a church is read as indifference from the Church. | A backstop with an escape hatch: "if you don't hear anything in a couple of weeks, please nudge us." Only state a real SLA if the director commits to it. |
| **That they will be received / baptized** | Reception and Baptism follow discernment, formation, and a pastoral judgement reserved to the pastor (`CATHOLIC-CONTEXT.md` M-5). Nobody on this page can commit to it. | "Some of them join the Church at the end of it. Some don't." |
| **That it will happen at *this* Easter Vigil** | The Vigil date is fixed and readiness is not a function of enthusiasm. Someone writing in February is almost certainly next year's group (`OCIA-DOMAIN.md` §1). Promising otherwise sets up a painful conversation in Lent. | Seasonal Lent line (§5.1), phrased as *usually*, and the offer of the next group. |
| **That a marriage situation can be resolved** | Tribunal cases take months and can fail. Nobody can forecast one from a web form. | "The answer is much more often 'here's what we can do' than 'no'." — an accurate statement about frequency, not about their case. 🟡 |
| **That a prior baptism is valid** | §3(d): some baptisms are not recognized, and the determination requires investigation. | Never mention validity at all. Ask *where*, not *whether it counts*. |
| **That a non-Catholic spouse won't need anything from the Church** | Depends entirely on the marriage's canonical situation. | Silence. It's a conversation. |
| **Acceptance / eligibility language of any kind** | There is no admissions decision, and implying one invents a gate that doesn't exist — which is exactly what person D fears. | §5.2. |
| **Confidentiality beyond what is true** | Until Finding H-10 is fixed, the database has no row-level isolation. Do not write "your information is secure" or "encrypted." | Describe the human practice — who reads it, what it's not used for — which is verifiable. |
| **That the program is free / a year long / meets on Wednesdays** | All parish-specific and all subject to change. | Tokenize (`{...}`) and have the director confirm each. FAQ 2 asserts no cost — **confirm before shipping.** 🟡 |
| **"God is calling you"** | A claim about the reader's interior life that we are in no position to make, and presumptuous even where true. | Describe what we do, not what God is doing. |

---

## 7. Inclusivity checks

Run every proposed string against all four. A line fails if **any** column produces a wince.

| Copy element | A · not Christian | B · away 30 years | C · spouse is Catholic, they're not | D · irregular marriage |
|---|---|---|---|---|
| H1 "Becoming Catholic" | ✅ describes a possibility, not an assumption | ✅ doesn't say "returning", so no verdict on the past | ✅ | ✅ no gate implied |
| `hero.subhead` "curious, returning, or just following someone you love" | ✅ *curious* | ✅ *returning* — stated without reproach | ✅ *following someone you love* — this clause exists for C | ✅ none of the three excludes them |
| `for.item.*` | ✅ item 1 | ✅ items 3 and 5 | ✅ items 2 and 4 | ⚠️ no item names them — **which is deliberate.** A "if your marriage is complicated" bullet on a public page would be the pre-judgment we're avoiding. Item 6 ("You aren't sure you belong on this list at all") is their door. |
| Q1 baptism | ✅ gloss explains the word; "No" gets a warm one-liner | ✅ "I'm not sure" is offered as normal | ✅ "in any Christian church" pre-empts the fear | ✅ untouched by marriage |
| Q2 tradition | n/a (not shown) | ✅ "In a Catholic church" is not framed as failure | ✅ their tradition is named by name | ✅ |
| `marriage.note` | ✅ opt-in, no input, easy to skip | ✅ | ✅ "a spouse who isn't Catholic" named without alarm | ✅ their situation is named as *ordinary* before anyone judges it |
| `field.dob` reason | ✅ | ✅ | ✅ | ✅ |
| Privacy notice | ✅ | ✅ "isn't shared with the diocese" matters most to B and D | ✅ | ✅ |
| Confirmation screen | ✅ "welcome at any Mass, nobody will ask" | ✅ same line, doing different work | ✅ | ✅ |
| FAQ 1 "Do I have to become Catholic?" | ✅ the reason A is still reading | ✅ | ✅ removes the pressure C feels from family | ✅ |

Plus three checks that aren't a persona:

- **Person E, the bereaved.** Nothing on the page asks *why now.* No "What brings you to us?" required
  field. `field.questions` is optional and open, which lets someone say "my mother died in March" or
  say nothing.
- **Someone under 18, or a parent asking for a teenager.** The DOB helper acknowledges that the program
  differs for minors without turning it into a barrier. Do not add an age gate. 🟡 — the director should
  confirm what the parish actually does with a 16-year-old inquirer before this ships.
- **Someone whose first language isn't English.** `field.language` exists and its helper is honest
  ("We run in English") rather than pretending to a capability the parish doesn't have. Read the page
  at a 7th-grade level; the current draft is close but `intro.body` and `marriage.note` are the two
  longest sentences and should be checked.

---

## 8. Open questions for the pastor and the director

Consolidated. Nothing on this list blocks a build — the fallbacks in each section are shippable — but
every one of them should be answered before the page goes public.

**Pastor:**

1. §2.8 `marriage.note` — the clause *"the answer is much more often 'here's what we can do' than
   'no'."* Accurate for this parish? Comfortable saying it publicly?
2. §5.2 — *"Nobody reads it looking for a reason to say no."*
3. §5.1 — the 29 September parish-feast line, which is a joke about a sword on a page some people
   reach while grieving. His call.
4. §1 — whether he has a view on glossing "RCIA" anywhere on parish web properties.

**Director:**

5. §2.9 — is `privacy.body.1` true? Specifically: does an inquirer get added to the bulletin or
   fundraising list?
6. §2.12 — is there a real response-time commitment, or do we ship the backstop phrasing?
7. §2.13 FAQ 2 — confirm there is genuinely no cost, including books.
8. §5.1 Lent — confirm the "usually too late for this Easter" scheduling claim and its phrasing.
9. §5.1 Easter — should this line be suppressed in a year with no baptisms at the Vigil?
10. §5.5 — can the parish reliably arrange for someone to sit with a first-time visitor at Mass?
11. §7 — what does the parish do with an inquirer under 18?
12. §2.11 — "Send this to the parish" or "Send this to <director-first-name>"?

**Engineering (not copy, but load-bearing on it):**

13. The review-queue record must store raw baptism answers and must **not** derive
    `participants.type`. See §3. This is Finding H-2 on a public surface.
14. `denominationOfOrigin` is not collected here by design (§3, and §8.2 of `CATHOLIC-CONTEXT.md`).
    Don't add it later "for completeness."
15. Finding H-10 (RLS `USING (true)`) must be closed before a public form writes to this database.
    Until it is, §2.9's privacy notice is aspirational.
