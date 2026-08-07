# Public OCIA Sign-Up — Visual Design Specification

**Owner:** ui-designer · **Scope:** visual design only.
Interaction and flow live in `ux.md`; wording lives in `content.md`. Where this document names a
control's *behaviour*, it does so only to pin the visual consequence, and defers.

**Read first:** `docs/design/UI-SYSTEM.md` (the system as it actually exists) and
`docs/BACKLOG.md` (UI-1..4, A11Y-1/4/7, DEAD-4, DOM-5, UX-1/10, SEC-8).

**Status:** proposal. Nothing in `src/` has been modified.

---

## Table of contents

1. [The layering decision](#1-the-layering-decision)
2. [Atmosphere — the Illuminated Margin](#2-atmosphere--the-illuminated-margin)
3. [Layout](#3-layout)
4. [Type scale](#4-type-scale)
5. [Spacing rhythm](#5-spacing-rhythm)
6. [The form](#6-the-form)
7. [The optional disclosure](#7-the-optional-disclosure)
8. [Buttons](#8-buttons)
9. [The confirmation screen](#9-the-confirmation-screen)
10. [Liturgical seasonality](#10-liturgical-seasonality)
11. [Motion](#11-motion)
12. [Tokens to add](#12-tokens-to-add)
13. [The review queue](#13-the-review-queue)
14. [System improvements this feature must drive](#14-system-improvements-this-feature-must-drive)
15. [Dependencies and blockers](#15-dependencies-and-blockers)

---

## 1. The layering decision

### 1.1 The question

Does the public page use the existing app design system stretched larger, or does it get a distinct
public layer that shares the tokens?

### 1.2 The decision

**A distinct public layer — the *Narthex* layer — built entirely from the existing token
vocabulary. One design system, two scales.**

The narthex is the vestibule of a church: the threshold room between the street and the nave. It is
recognisably part of the building, built of the same stone, and it is not the nave. That is exactly
the relationship this page has to the app.

**The governing law, one sentence, for this and every future public page:**

> A public surface may add **scale, air, and atmosphere**. It may not add a **colour, a typeface, an
> easing curve, or a shadow**.

Everything in this document obeys that. Every hue below is either an existing token or a liturgical
colour the app is already contractually required to render (§10). There is no second typeface, no
second easing curve, no second shadow ramp.

### 1.3 Why not simply stretch the app system

**Because the app shell physically forbids it.** This is not a taste argument:

- `src/styles.css:191-199` sets `html { height: 100%; overflow: hidden }` and
  `body { height: 100%; overflow: hidden }`. The document cannot scroll.
- The only scrolling element in the entire application is `.content-panel`
  (`src/styles.css:249-258`), mounted at `src/routes/__root.tsx:99`.
- `/login` and `/kiosk` already escape the shell through the `isFullscreen` / `isKiosk` branch at
  `src/routes/__root.tsx:54-55, 62-68`. They get away with it only because each fits in exactly one
  viewport. A sign-up page with a hero, a multi-field form, and an expandable section will not.

So the public page needs its own scroll root regardless. Given that we are building a shell anyway,
the choice is between building it *deliberately* and building it by accident.

### 1.4 Why not invent a second aesthetic

Because the codebase has already run this experiment and lost. The kiosk
(`docs/design/UI-SYSTEM.md` §10) is an undocumented second visual dialect: raw `emerald-*`,
`zinc-*`, `amber-*` instead of `--color-success` and the surface scale (audit B5), its own radius
ladder, its own three-colour semantics. It is not *bad* — it is *unaccounted for*, which is why the
audit cannot tell drift from intent. A third undocumented dialect would be the same mistake twice.

The Narthex layer is the kiosk's trick — "everything is bigger" (§10.2) — done legally, and it
gives the kiosk a documented home to be retrofitted into later.

### 1.5 What the layer physically consists of

| Piece | Count | Where |
|---|---|---|
| New CSS classes | 4 (`.narthex`, `.narthex-ground`, `.narthex-margin`, `.narthex-band`) | `src/styles.css`, after `.bg-textured` (`:282-295`) |
| New tokens | 14 (§12) | `:root` + `.dark` + `@theme inline` |
| New keyframes | 3 (`seal-press`, `seal-ring`, `shake`) | Animations block (`src/styles.css:309+`) |
| New fonts | **0** — Cormorant Garamond + Nunito (`src/styles.css:1`) |
| New hues outside the liturgical set | **0** |
| New easing curves | **0** — `--ease-spring` (`src/styles.css:77`) and the sanctioned overshoot |

### 1.6 The rule that keeps the two layers apart

| | App layer | Narthex layer |
|---|---|---|
| Scroll root | `.content-panel` | `.narthex` (own `100dvh` scroll container) |
| Chrome | `Header` sidebar / mobile pill | none |
| Ground | `--surface-0` + `.bg-textured` | `--narthex-ground` + tooth + band (§2) |
| Body size | `text-sm` (364 uses — the workhorse) | `text-base` / `--text-lead` |
| Display type | tops out at `text-4xl` | `--text-display` fluid clamp |
| Field height | `h-9` (36px) | `3rem` (48px) at every breakpoint |
| Vertical rhythm | `mb-10 / mb-6 / mb-5` | `--space-section / -group / -field` |
| Accent | `--color-gold` | `--color-gold`, edges tinted `--season-accent` |

**A surface belongs to exactly one layer. There is no third option and no blending.** The review
queue (§13) is an app-layer surface and is specified to look like one, deliberately, as the proof.

---

## 2. Atmosphere — the Illuminated Margin

### 2.1 The concept

A manuscript page. The text block is clean, generous and unornamented; **the margins carry the
decoration.** Ornament that surrounds rather than interrupts is the single most parish-specific
visual idea available, and it happens to be exactly what a form page needs — nothing competing with
the fields.

Four layers, all pure CSS, no assets, no `blur()`, no images.

### 2.2 Layer 1 — the vellum ground

Not a flat fill. `.narthex-ground` extends the technique already proven at `.bg-textured`
(`src/styles.css:282-288`), which layers soft radial gradients over `--surface-0`.

```css
.narthex-ground {
  background-color: var(--narthex-ground);
  background-image:
    /* clerestory bloom — light entering high on the wall, top-centre */
    radial-gradient(ellipse 80% 46% at 50% -8%,
      var(--season-accent-wash), transparent 68%),
    /* a second, colder pool low and right, for depth */
    radial-gradient(ellipse 55% 40% at 88% 82%,
      rgb(90 122 74 / 0.028), transparent 70%),
    /* laid-paper tooth — 3px period, off-axis so it never moirés with text */
    repeating-linear-gradient(0.6deg,
      var(--narthex-tooth) 0px, var(--narthex-tooth) 1px,
      transparent 1px, transparent 3px);
  background-attachment: fixed, fixed, scroll;
}
```

The tooth is at ~2% alpha. It is not visible as stripes; it is visible as *the page not being flat*.
This is the "paper texture" requirement met with zero bytes.

**Deliberately not used:** the blurred decorative orbs at `src/routes/login.tsx:33-35`
(`h-[500px] … blur-3xl`, three of them). They cost three compositing layers on the app's most
performance-sensitive page, they read as generic 2021 SaaS, and they are the one part of the login
screen that should not be propagated.

### 2.3 Layer 2 — the rule and the margin

A single hairline vertical rule, `1px`, `var(--narthex-rule)` (gold at 0.18 alpha), running the full
height of the content column, inset in a dedicated margin track. Section eyebrows hang **into** the
margin, outside the rule, the way a manuscript's marginal glosses do.

That one move reads as "manuscript" instantly and costs one grid track and one pseudo-element.

| Breakpoint | Margin track | Rule |
|---|---|---|
| `≥1024px` | `6rem` | vertical, full column height, eyebrows hang in the margin |
| `640–1023px` | `2.5rem` | vertical, eyebrows move inline above their sections |
| `<640px` | none | rule becomes a `2px` horizontal seasonal line under the masthead |

The rule's top `12rem` is drawn in `--season-accent` at 0.35 and fades to `--narthex-rule` via a
`mask-image: linear-gradient(...)`. Season touches the edge and lets go.

### 2.4 Layer 3 — the versal

Manuscripts open with a decorated initial. The **invitation paragraph** (the one lead paragraph
under the h1 — *not* the h1 itself) gets a genuine drop cap:

```css
.narthex-lead::first-letter {
  float: left;
  font-family: var(--font-heading);
  font-weight: 600;
  font-size: 4.2em;
  line-height: 0.82;
  padding: 0.06em 0.12em 0 0;
  color: var(--color-gold);
}
@supports (initial-letter: 3) {
  .narthex-lead::first-letter { initial-letter: 3; font-size: inherit; float: none; }
}
```

**Constrained on purpose:** one paragraph only, and only at `≥640px`. A drop cap over a two-line
paragraph in a 375px column looks like a rendering bug. Below `sm`, the paragraph renders plain and
the seasonal horizontal rule (§2.3) carries the ornament instead.

### 2.5 Layer 4 — the clerestory band

Behind the masthead only. Five to seven **irregularly spaced** narrow vertical slivers of
`--season-accent` at 0.05–0.09 alpha, dissolved by a mask before they reach the content.

```css
.narthex-band {
  position: absolute; inset: 0 0 auto 0; height: 22rem;
  background-image: repeating-linear-gradient(94deg,
    transparent 0 38px,
    color-mix(in oklab, var(--season-accent) 8%, transparent) 38px 52px,
    transparent 52px 96px,
    color-mix(in oklab, var(--season-accent) 5%, transparent) 96px 103px,
    transparent 103px 171px);
  mask-image: linear-gradient(to bottom, rgb(0 0 0 / .55) 0%, transparent 88%);
  pointer-events: none;
}
```

The `94deg` tilt and the uneven sliver widths matter: leaded lights are never a uniform stripe
pattern, and a uniform stripe pattern is what makes CSS "stained glass" look like a barcode.

This is **stained-glass light falling on a wall**, not a stained-glass window. That distinction is
the whole difference between reverent and clip-art.

### 2.6 Explicitly rejected

Stated so nobody re-proposes them:

| Rejected | Why |
|---|---|
| Purple/violet gradients | Banned by the house rules; also collides with Lent, where violet must mean something |
| Gradient-filled headline text | The single most-dated AI-frontend tell |
| Blurred orbs | Already overused at `login.tsx:33-35`; generic; three compositing layers |
| Any photograph | No stock congregations. A parish photo would need to be *this* parish's, and a bad one is worse than none |
| Cross / dove / flame / open-book glyphs | Every parish website on earth. The manuscript rule and the seal (§9) carry the same meaning without the clip-art |
| Glassmorphism / frosted card over a hero | 2020 |
| Full-viewport hero with a centred pill CTA | The generic SaaS shape. See §3.2 — the form must be near the fold |
| A second brand colour "for the public site" | Violates §1.2 |

---

## 3. Layout

### 3.1 Grid

A three-track centred grid. The margin track holds the rule and the hanging eyebrows.

```css
.narthex-column {
  display: grid;
  grid-template-columns: [margin] var(--narthex-margin-w) [text] minmax(0, 44rem) [end];
  justify-content: center;
  column-gap: 0;
}
```

| Breakpoint | `--narthex-margin-w` | Text column | Page inline padding |
|---|---|---|---|
| `<640px` | `0` | `100%` | `1.25rem` |
| `640–1023px` | `2.5rem` | `min(38rem, 100% - 4rem)` | `2rem` |
| `≥1024px` | `6rem` | `44rem` (704px) | `2.5rem` |

44rem is chosen for measure, not for symmetry: at `--text-lead` (≈20px desktop) that is ~68
characters — the top of the comfortable range for a page someone reads once, carefully.

### 3.2 Vertical composition and the fold

| Region | `<640px` | `≥1024px` |
|---|---|---|
| Seasonal ribbon (§10.3) | `3px` full-bleed | `3px` full-bleed |
| Masthead (parish name + eyebrow) | `pt-8 pb-6` | `pt-12 pb-8` |
| Hero (h1 + lead paragraph) | `pb-10` | `pb-14` |
| Form panel | — | — |
| Footer (parish contact, a11y links) | `pt-12 pb-16` | `pt-16 pb-20` |

**Hero budget — a hard constraint, not a preference.** The hero is *not* `100vh`. On a 900px-tall
desktop viewport the masthead, h1, lead paragraph and **the first form label** must all fall within
the first `1.0` viewport; the first two fields within `1.2`. On a 667px iPhone SE viewport the h1
and lead must fit within `1.0` and the first field within `1.15`.

The entire purpose of this page is the form. A hero that hides it is a hero that failed.

### 3.3 The shell

```
<body>                                    ← overflow:hidden, cannot scroll (styles.css:191-199)
  └── .narthex                            ← height:100dvh; overflow-y:auto; overflow-x:hidden
        ├── .narthex-ground               ← position:fixed inset:0 z:-1  (§2.2)
        ├── .narthex-band                 ← absolute, top 22rem          (§2.5)
        └── .narthex-column               ← the grid                     (§3.1)
```

`.narthex` **must** declare its own scroll because `body` cannot (§1.3). Use `100dvh`, not `100vh` —
mobile Safari's toolbar collapse is the exact failure this page will be judged on.

Wiring: `src/routes/__root.tsx:55` must add the sign-up path to the `isFullscreen` branch, and
`src/routes/__root.tsx:107` must add it to `PUBLIC_ROUTES`. Route path is `ux.md`'s call.

---

## 4. Type scale

The app's scale (`docs/design/UI-SYSTEM.md` §3.3) is stock Tailwind and tops out at a single
`text-7xl`. The Narthex layer adds a **fluid display ramp as real tokens** — not arbitrary values,
so `text-display` is a class and the size can be tuned in one place.

| Token | Value | Family / weight | Line-height | Tracking | Used for |
|---|---|---|---|---|---|
| `--text-display` | `clamp(2.75rem, 1.9rem + 4.2vw, 4.5rem)` | Cormorant Garamond **600** | `1.05` | `-0.02em` | the single `h1` |
| `--text-section` | `clamp(1.5rem, 1.35rem + 0.75vw, 2rem)` | Cormorant Garamond **600** | `1.2` | `-0.01em` | form section headings, confirmation heading |
| `--text-lead` | `clamp(1.125rem, 1.02rem + 0.5vw, 1.375rem)` | Nunito **400** | `1.65` | `0` | the invitation paragraph |
| `text-base` | `1rem` | Nunito 400 | `1.5` | `0` | inputs, help text, disclosure label |
| `text-sm` | `0.875rem` | Nunito **600** | `1.25` | `0` | field labels |
| `--text-2xs` | `0.6875rem` (11px) | Nunito **600** | `1` | `0.18em` | eyebrows, "Optional" chips |

`--text-display` yields ≈44px at 375px and ≈72px at 1440px.

**Colour of type:**

| Role | Token |
|---|---|
| `h1`, section headings | `--foreground` |
| Lead paragraph | `--muted-foreground` at **full strength** — not `/60`, not `/70`. This is the most-read sentence on the page |
| Field labels | `--foreground` (see §6.3 — deliberately not the app's `text-muted-foreground`) |
| Help text | `--muted-foreground` |
| Eyebrows | `--muted-foreground/70` |
| The versal | `--color-gold` |

**Cormorant Garamond weight note.** The app's heading convention is `font-bold` (700). At
`--text-display` sizes, 700 in a high-contrast old-style face gets muddy — the thins clog. The
display `h1` uses **600**. This is the only weight deviation in the document, and it is size-driven,
not taste-driven.

**No inline `fontFamily` anywhere on this page.** The `h1`…`h6` base rule at `src/styles.css:200-203`
already applies `--font-heading` to heading elements; everything else uses the `font-heading`
utility class. See §14.3.

---

## 5. Spacing rhythm

The Narthex rhythm is deliberately **coarser** than the app's (`mb-10 / mb-6 / mb-5`,
`space-y-4` for form fields). Four tokens on an 8px base:

| Token | `<640px` | `≥640px` | Between |
|---|---|---|---|
| `--space-section` | `3rem` | `4.5rem` | masthead ↔ hero ↔ form ↔ footer |
| `--space-group` | `2rem` | `2.5rem` | fieldset groups inside the form |
| `--space-field` | `1.25rem` | `1.5rem` | one field and the next |
| `--space-label` | `0.5rem` | `0.5rem` | label → control, control → help text |

`--space-field` at 24px against the app's `space-y-4` (16px) is a 50% increase. That single number
is most of what makes the page feel public rather than administrative.

Radius ladder on this page — narrower than the app's overlapping `lg`/`xl`/`2xl` (audit E8):

| Element | Radius |
|---|---|
| Inputs, textarea, select, buttons | `--radius-lg` (12px) |
| Form panel, disclosure panel, confirmation card | `--radius-card` (18px) — as the `rounded-card` utility (§12) |
| The seal | `rounded-full` |

Two radii on the whole page. Controls read as controls; containers read as containers.

---

## 6. The form

### 6.1 The panel

The form is not a floating card on a hero. It is a **region of the page**, separated by space and
by a rule, not by elevation:

- background: `transparent` (the vellum shows through)
- no border, no shadow, no fill
- separated from the hero by `--space-section` and the margin rule continuing past it

Rationale: a floating white card over an atmospheric background is the exact composition this brief
called out as generic. Here the page *is* the paper; the fields are pressed into it (§6.2).

### 6.2 A field, precisely

```
┌ label ─────────────────────────────────────────────  [Optional]
│  ↕ --space-label (8px)
├ control ───────────────────────────────────────────────────────┐
│  height 3rem · padding-inline 0.875rem · font-size 1rem        │
└────────────────────────────────────────────────────────────────┘
   ↕ --space-label (8px)
   help text
```

| Property | Value | Note |
|---|---|---|
| Height | `3rem` (48px) | At **every** breakpoint. A11Y-6 records that no component variant in the app reaches 44px; this page starts above it |
| Font size | `1rem` (16px) | At every breakpoint. `ui/input.tsx:11` uses `text-base md:text-sm` to dodge iOS zoom; the Narthex keeps 16px on desktop too, because touch is the primary case here |
| Fill | `--surface-1` | |
| Border | `1px solid --input` | |
| Radius | `--radius-lg` | |
| Resting shadow | `--shadow-field-inset` → `inset 0 1px 2px rgb(0 0 0 / .035)` | **Recessed**, not raised |
| Transition | `box-shadow .18s var(--ease-spring), border-color .18s var(--ease-spring)` | Never `transition-all` |

**The inversion is the point.** Everywhere else in the app, cards rise off the ground
(`--shadow-md`, `.card-elevated`). Here the ground is the artefact and the field is an *indentation
pressed into the page*. The manuscript metaphor holds all the way down to the control.

### 6.3 Label treatment

`text-sm font-semibold text-foreground`.

This deliberately breaks the app's convention of `text-xs font-medium text-muted-foreground`
(`src/routes/participants/new.tsx:167` and ~66 siblings). On an internal tool, a 12px grey label is
fine — the operator uses it daily. On this page the reader is a 68-year-old parishioner on a phone
in a parking lot, once. Labels are foreground-coloured and 14px semibold.

### 6.4 Required and optional

**Required is the default and carries no mark. Optional fields are marked.**

A trailing chip after the label text: `text-2xs uppercase tracking-[0.18em] text-muted-foreground/70
font-semibold`, no fill, no border.

This replaces the app's ` *` appended to label text (`participants/new.tsx:168`, `:200`, `:390`),
which has no `required` attribute, no `aria-required` and no legend explaining the asterisk. Marking
the minority is fewer marks and needs no legend. (Words are `content.md`'s; the slot is mine.)

Every required control also carries the real `required` and `aria-required` attributes.

### 6.5 States

| State | Border | Fill | Ring | Other |
|---|---|---|---|---|
| Rest | `--input` | `--surface-1` | — | `--shadow-field-inset` |
| Hover | `--input` → `color-mix(in oklab, var(--color-gold) 22%, var(--input))` | — | — | 180ms |
| **Focus** | `--color-gold` | `--surface-1` | `--focus-ring` = `0 0 0 3px rgb(184 150 12 / .35)` | `:focus-visible` **only** — never bare `:focus` (audit A7) |
| Invalid | `--destructive` | `--destructive/[0.03]` | `0 0 0 3px rgb(155 59 59 / .28)` on focus | Message below in `text-sm text-destructive`, with `role="alert"` and `aria-describedby` |
| Filled + valid | `--input` | `--surface-1` | — | No green tick. Silent success |
| Disabled | — | — | — | **Does not occur on this page** |

The invalid fill is 3% — a tint, never a red block. The app currently has no `aria-describedby`
linking any error to any input (`docs/design/UX-PATTERNS.md` §3.2); this page is where that is
fixed, in the shared `Field` component (§14.1).

### 6.6 The primitives

**The public form is the first consumer of `src/components/ui/input.tsx`,
`src/components/ui/label.tsx` and `src/components/ui/textarea.tsx` — which today have ZERO
importers.** See §14.1. Do not hand-roll `inputClass` (`src/routes/participants/new.tsx:33-34`) a
seventeenth time.

Required primitive work, shipped with this feature:

- `Input` and `Textarea` gain a `size` variant: `default` (`h-9`, today's) and `lg` (`h-12`,
  `text-base` at all breakpoints).
- A new `src/components/ui/field.tsx` — `<Field label help error optional>` — that owns the
  `htmlFor` / `id` / `aria-describedby` / `aria-invalid` wiring exactly once.

---

## 7. The optional disclosure

`src/components/ui/disclosure.tsx` is the best interaction pattern in the codebase
(`docs/design/UX-PATTERNS.md` §2.1) — the `N filled` pill at `:44-48` is the correct answer to "did I
lose data in that collapsed section?". **Reuse it. Do not build a second one.** It needs three fixes
first, all of which are owed anyway.

### 7.1 Fixes required

| # | Today | Required |
|---|---|---|
| 1 | Trigger is `text-[13px] text-muted-foreground/80` (`disclosure.tsx:33`) — a whisper, ~26px tall | `text-base font-semibold text-foreground`, ≥44px tap height |
| 2 | Accepts no `className` and never calls `cn()` — the only `ui/` file breaking the contract (audit E18) | Accept `className`, merge last through `cn()` |
| 3 | `aria-expanded` present (`:31`), `aria-controls` missing | Add `aria-controls` pointing at the panel `id` |

### 7.2 Visual treatment

The disclosure sits in a recessed panel — the margin rule again, at section scale:

| Property | Closed | Open |
|---|---|---|
| Background | `--surface-2` | `--surface-2` |
| Radius | `--radius-card` (`rounded-card`) | same |
| Left rule | `border-left: 2px solid rgb(184 150 12 / .25)` | `…/.45` — brightens over 240ms |
| Padding | `1rem 1.25rem` | `1rem 1.25rem 1.5rem` |
| Inner shadow | `inset 0 1px 3px rgb(0 0 0 / .04)` (matches `.card-inset`, `src/styles.css:223-227`) | same |

**Keep the typographic `+` / `−` glyph** at `disclosure.tsx:36`. It is set in the body face, it is
unmistakably not a generic chevron, and it is the small piece of character the component already
has. Render it at `--color-gold`, `1.25rem`, `line-height:1`. The `ChevronDown` at `:39-43` stays as
the secondary rotation cue.

The `N filled` pill (`:44-48`) keeps its gold treatment verbatim — `bg-gold/15 text-gold` — but
steps up from `text-[10px]` to `text-2xs` once that token exists (§12).

---

## 8. Buttons

### 8.1 Primary submit

| Property | Value |
|---|---|
| Width | `100%` below `640px`; `min-width: 16rem`, auto above — **left-aligned in the column**, not centred |
| Height | `3.25rem` (52px) |
| Radius | `--radius-lg` |
| Fill | `--color-gold` |
| Text | `--color-gold-foreground` (**new token** — see §12; this replaces the `text-white` at nine sites, audit B7) |
| Type | `text-base font-semibold`, `letter-spacing: 0.01em` |
| Rest shadow | `--shadow-md` |
| Hover | `--color-gold-hover` + `--shadow-glow-gold` + `translateY(-1px)`, 220ms `--ease-spring` |
| Active | `translateY(0) scale(0.99)`, 90ms |
| Focus | `--focus-ring` at `outline-offset: 3px`, `:focus-visible` |
| Pending | Label crossfades to `Loader2 animate-spin` + label. `min-width` is reserved so the button **does not resize** |
| Disabled | **Never.** See §8.3 |

Left-aligned, not centred: the button follows the last field, so the eye never leaves the column.
A centred CTA under a left-aligned form is the SaaS reflex and it breaks the reading line.

`--shadow-glow-gold` replaces five hand-written `rgba(184,150,12,…)` glows at three different blur
radii (`src/routes/index.tsx:275`, `:278`, `:306`; `src/routes/kiosk/$sessionId.tsx:424`;
`src/components/sessions/upcoming-session-banner.tsx:172` — audit B9). The public CTA would have
been the sixth.

### 8.2 Secondary

There is at most one secondary action on the page and it is a **ghost text link**:
`text-sm text-muted-foreground`, underline on hover, `--focus-ring` on focus. No second filled
button, no outline button.

**One gold thing per screen.** The accent only means "the action" if there is exactly one of it.

### 8.3 The primary button is never disabled

`docs/design/UX-PATTERNS.md` §3.4 documents validation-by-greyed-button across six surfaces with no
explanation of *why* the button is dead, and names it a known dead end for the non-technical
audience this app targets. The public page is that audience at its least patient.

The button stays live; validation surfaces on submit, at the field, with focus moved to the first
invalid control (`ux.md` owns the focus move). The visual consequence — **no `disabled:opacity-50`
state is designed for this control** — is stated here so nobody adds one.

---

## 9. The confirmation screen

Not a toast (none exists — `docs/design/UX-PATTERNS.md` §5.1), not a redirect. The form region is
replaced in place, same URL shell, same ground.

### 9.1 The seal

**Not a green check in a circle.** That is the universal reflex and it is also literally what the
kiosk already renders at `src/routes/kiosk/$sessionId.tsx:859`. Repeating it here would make the
parish's first public moment a copy of its tablet.

A **wax seal**:

```css
.narthex-seal {
  width: 104px; height: 104px; border-radius: 9999px;
  display: grid; place-items: center;
  background: radial-gradient(circle at 34% 28%,
    color-mix(in oklab, var(--season-accent) 82%, white),
    var(--season-accent) 72%);
  box-shadow:
    inset 0 0 0 1px rgb(255 255 255 / 0.22),
    inset 0 -2px 6px rgb(0 0 0 / 0.18),
    inset 0 2px 4px rgb(255 255 255 / 0.14),
    var(--shadow-md);
  color: var(--color-gold-foreground);
  font-family: var(--font-heading);
  font-weight: 600; font-size: 2.75rem; line-height: 1;
}
```

Inside it: the parish's initial letter (`M`) in Cormorant Garamond. Not a cross, not a dove, not a
flame. **A seal on a letter** — which is exactly the semantic of the moment: your note has been
sealed and sent. It is unmistakably ecclesial, and it is zero clip-art.

The seal is tinted `--season-accent`. It is the largest seasonal element on the site and the only
one that is not an edge.

### 9.2 Composition

| | |
|---|---|
| Max width | `34rem` |
| Padding block | `6rem` top / `5rem` bottom — sits **high-centre**, not dead-centre |
| Order | seal → heading → body → single ghost link |
| Heading | `--text-section`, **smaller than the hero `h1`** |
| Body | `--text-lead`, `--muted-foreground` |
| Above the seal | nothing |

The heading is deliberately smaller than the hero. The confirmation is the quiet end of the page,
not a louder version of its beginning. Escalating type here is what makes a "Success!" screen feel
like a sales funnel.

The clerestory band (§2.5) fades to 35% of its resting opacity as the seal lands. The page visibly
settles. Small, cheap, and legible as *done*.

---

## 10. Liturgical seasonality

### 10.1 Principle

**The season tints the page. It never repaints it.**

Gold is the *parish's* colour. The season is the *Church's* clock. If the season recoloured the
buttons, the page's identity would change six times a year and the parish would lose its own voice
— and a Lenten violet CTA is both ugly and semantically wrong.

`--season-accent` binds to exactly **four** things:

1. the clerestory band slivers (§2.5)
2. the top `12rem` of the margin rule (§2.3), fading to gold
3. a `3px` full-bleed seasonal ribbon at the very top of the document
4. the confirmation seal (§9.1)

Everything else — CTA, versal, focus ring, disclosure rule, the `N filled` pill — stays
`--color-gold`, always.

### 10.2 The colour map — and there must be only one

| Liturgical colour | Token | Value | Source |
|---|---|---|---|
| White / Gold | `--color-gold` | `#B8960C` | **existing** (`src/styles.css:167`) |
| Green | `--color-success` | `#5A7A4A` | **existing** (`src/styles.css:171`) |
| Violet | `--color-lit-violet` | `#5B4B8A` | new |
| Red | `--color-lit-red` | `#A03535` | new |
| Rose | `--color-lit-rose` | `#C08497` | new |
| Black | falls back to `--color-gold` | | not applicable to a sign-up page |

Three new hues; two reused. `#5B4B8A` is a muted ecclesial violet, explicitly **not** Tailwind
`violet-500` (`#8B5CF6`), which is the SaaS purple this brief bans and which the app currently uses
for Purple at `src/lib/liturgical.ts:28-32`.

Liturgical red gets its **own token rather than aliasing `--destructive`** (`#9B3B3B`, visually
close). A liturgical colour must never inherit error-state semantics; the day a `Callout` and a
Pentecost ribbon share a variable, one of them will be changed for the other's reason.

**This map is UI-1's answer.** Both existing maps — `LITURGICAL_COLOR_CSS` at
`src/lib/liturgical.ts:19-53` (UPPERCASE keys, `rose/violet/emerald/amber`) and
`LITURGICAL_COLOR_CLASS` / `LITURGICAL_DOT_CLASS` at `src/routes/index.tsx:32-51` (lowercase keys,
`red/purple/green/yellow`) — must be deleted and replaced by this one. Do not add a fourth. See
§14.2 for why it must return **token names**, not class strings.

### 10.3 The ribbon

```css
.narthex-ribbon {
  position: sticky; top: 0; z-index: 10;
  height: 3px;
  background: linear-gradient(90deg,
    var(--season-accent) 0%,
    color-mix(in oklab, var(--season-accent) 55%, transparent) 62%,
    transparent 100%);
}
```

Sticky, so it survives the scroll as a persistent thread of the season. 3px, so it is felt and not
read.

### 10.4 ⚠️ Dependency: `SEASON_MAP` is broken (DOM-5)

`SEASON_MAP` at `src/hooks/use-liturgical-day.ts:40-47` maps `ADVENT`, `CHRISTMASTIDE`, `LENT`,
`EASTER_TRIDUUM`, `EASTERTIDE`, `ORDINARY_TIME`. romcal 1.3.0 emits `Advent`, `Easter`,
`Holy Week`, `Early/Later Ordinary Time`. **0 of 6 keys match** — verified by running the library
(BACKLOG DOM-5). The lookup at `:110` (`SEASON_MAP[seasonKey] ?? seasonKey`) therefore always falls
through to the raw romcal key.

**Consequences this design must respect:**

1. **Do not derive `--season-accent` from `season`.** Derive it from **`liturgicalDay.color`**.
   `COLOR_MAP` at `src/hooks/use-liturgical-day.ts:21-29` is keyed on
   `WHITE/RED/GREEN/PURPLE/ROSE/GOLD/BLACK`, which romcal *does* emit correctly — this is the path
   the session calendar already uses successfully
   (`src/components/sessions/session-calendar-cell.tsx:32` → `src/lib/liturgical.ts:61-63`). Colour
   is verified working; season is verified broken.
2. **`--season-accent` ships with `var(--color-gold)` as its declared default.** If the hook returns
   `null` — and it will, silently, for any romcal shape change, because the entire hook is wrapped
   in `try/catch → null` at `:193-195` — the page renders gold and nobody notices.
3. **No copy on this page may name the season** until DOM-5 lands. Today it would print
   `Early Ordinary Time` or a raw key. Flagged to `content.md`.

### 10.5 ⚠️ Resolve the accent server-side, not in the client hook

`useLiturgicalDay()` computes romcal's **entire liturgical year in the browser** on every mount, and
`src/hooks/use-liturgical-day.ts:92` `console.log`s the result on every render.

On the app's most performance-critical and only genuinely public page, that means: a full-year
calendar computation before first meaningful paint, a debug dump into every visitor's console, and a
one-frame flash of the wrong accent while it resolves.

**Requirement:** resolve the liturgical colour during SSR (TanStack Start) and emit it as an inline
`style="--season-accent: var(--color-lit-violet)"` on `.narthex`. Correct on first paint, zero
client cost, no flash. The client hook is not used on this page at all.

---

## 11. Motion

House curve `--ease-spring` = `cubic-bezier(0.22, 1, 0.36, 1)` (`src/styles.css:77`) unless stated.
Overshoot `cubic-bezier(0.34, 1.56, 0.64, 1)` is used exactly once, per §8.1 of the UI system:
only where an element must feel physical.

### 11.1 Page-load reveal

Reuses `.animate-fade-up` (`src/styles.css:346-348`) and the `.stagger-*` scale (`:349-353`), which
must gain two steps (§12).

| Step | Element | Delay | Duration | Transform | Class |
|---|---|---|---|---|---|
| 0 | Ribbon + clerestory band | `0` | `900ms` | **opacity only, no transform** — atmosphere must not move | `animate-atmos-in` |
| 1 | Masthead | `50ms` | `500ms` | `translateY(12px)` → 0 | `animate-fade-up stagger-1` |
| 2 | `h1` | `100ms` | `600ms` | `translateY(16px)` → 0 | `animate-fade-up stagger-2` |
| 3 | Lead paragraph | `150ms` | `500ms` | `translateY(12px)` → 0 | `animate-fade-up stagger-3` |
| 4 | Form panel | `200ms` | `500ms` | `translateY(12px)` → 0 | `animate-fade-up stagger-4` |
| 5 | Footer | `300ms` | `500ms` | `translateY(8px)` → 0 | `animate-fade-up stagger-6` |

Total cascade ≈ 800ms. Step 2 runs 100ms longer than its neighbours: display type at 72px needs a
slower settle or it snaps.

Individual **form fields do not stagger.** The panel arrives as one object. Six staggered inputs is
a slot machine.

No inline `animationDelay` — audit E19 flags that pattern at `src/routes/index.tsx:460`. Use the
`.stagger-*` classes; add `.stagger-6` / `.stagger-7` (§12).

### 11.2 Disclosure expansion

Keep the grid `0fr → 1fr` mechanism at `src/styles.css:422-429` — it is the correct technique.
Two changes:

| | Today | Required |
|---|---|---|
| Panel timing | `0.3s cubic-bezier(0.4, 0, 0.2, 1)` — a Material curve, the **only** place the codebase abandons its own easing (§8.1) | `0.34s var(--ease-spring)` |
| Content | Snaps in at zero height | `.disclosure-inner` gains `opacity` `0 → 1` over `0.2s ease-out 0.06s` |

Chevron rotate (`:433-438`) and the left-rule brightening (§7.2) stay at `0.35s var(--ease-spring)`
and `240ms` respectively.

### 11.3 Submit transition

The form does **not** spin in place.

| t | Layer | Duration | Easing | Effect |
|---|---|---|---|---|
| `0` | Button label | `160ms` | `ease-out` | crossfade to spinner + label; width locked by `min-width` |
| `0` | Fields | `200ms` | `ease-out` | `opacity 1 → .55`, `pointer-events: none`. Visually *sealed*, not disabled-grey |
| `0'` | Form panel | `260ms` | `ease-out` | `opacity 1 → 0`, `translateY(0 → -8px)` |
| `0'` | Container | `400ms` | `--ease-spring` | `min-height` locked to the outgoing panel's height, then transitioned to the incoming height |
| `0' + 180ms` | Confirmation | — | — | mounts and runs §11.4 |

⚠️ **The `min-height` lock is the tricky part.** Animating `height: auto` will thrash layout on a
page whose ground is a fixed-position gradient. Measure the outgoing panel, pin `min-height` on the
wrapper, swap the child, then transition `min-height` to the new measurement. Call this out in
implementation.

### 11.4 The confirmation moment

Total ≈ 1.1s. This is the delighter; it earns its budget once, at the end, and never repeats.

| Layer | Delay | Duration | Easing | Effect |
|---|---|---|---|---|
| Seal | `0` | `620ms` | `cubic-bezier(0.34, 1.56, 0.64, 1)` | `scale(.4) → 1` + opacity — the sanctioned overshoot |
| Seal impress | `180ms` | `340ms` | `--ease-spring` | inner shadow deepens `inset 0 -1px 3px` → `inset 0 -3px 8px`. Reads as wax being **pressed** |
| Ring | `240ms` | `700ms` | `ease-out` | `scale(.9) → 1.9`, `opacity .5 → 0` — **once** |
| Heading | `380ms` | `520ms` | `--ease-spring` | fade-up 10px |
| Body | `480ms` | `500ms` | `--ease-spring` | fade-up 8px |
| Ghost link | `560ms` | `500ms` | `--ease-spring` | fade-up 8px |
| Clerestory band | `300ms` | `600ms` | `ease-out` | opacity → 35% of resting |

**The ring fires once.** The kiosk's `.kiosk-pulse-ring` (`src/styles.css:506-508`) loops
`infinite`, and it is precisely the animation A11Y-7 was written about. A permanent pulse on a public
page is a permanent distraction.

### 11.5 `prefers-reduced-motion` — A11Y-7

There is **no `@media (prefers-reduced-motion)` block anywhere in `src/styles.css`** today. This
feature ships the global fix, not a public-page-only one.

```css
@media (prefers-reduced-motion: reduce) {
  *:not(.kiosk-countdown),
  *:not(.kiosk-countdown)::before,
  *:not(.kiosk-countdown)::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

`.animate-fade-up` carries `animation-fill-mode: both`, so collapsing its duration still lands every
element at its final state — the cascade simply arrives instantly. Correct by construction.

**`.kiosk-countdown` is exempt** (`src/styles.css:510-512`). It conveys *time remaining*, not
decoration; WCAG 2.3.3's exception for essential motion applies. Freezing it would delete
information, not noise.

Narthex-specific degradations, layered on top:

| Element | Reduced-motion behaviour |
|---|---|
| Page cascade | All elements at final state; `120ms` opacity fade only |
| Clerestory band | Static at resting opacity; no fade on confirmation |
| Seal | Final scale immediately; `120ms` opacity fade; **no impress** |
| Ring | `display: none` |
| Submit transition | Panels crossfade over `120ms`; no `translateY`, no `min-height` animation |
| Invalid submit | `animate-shake` suppressed; border + `role="alert"` message only |
| Hover lifts | Colour change only, no `translateY` |

---

## 12. Tokens to add

Tailwind v4 is CSS-first — no config file. **Adding a colour means editing three places in
`src/styles.css`: `:root` (`:21-78`), `.dark` (`:80-126`), and `@theme inline` (`:128-185`). The
`inline` keyword is load-bearing** (`docs/design/UI-SYSTEM.md` §1.1).

### 12.1 Theme-invariant — `@theme inline` only

Follows the deliberate precedent of the `--color-gold` family at `src/styles.css:166-173`.

```css
@theme inline {
  /* Paired foreground for gold fills — audit B7, replaces text-white at 9 sites */
  --color-gold-foreground: #FFF9E6;

  /* Liturgical hues — the single map (§10.2, UI-1) */
  --color-lit-violet: #5B4B8A;
  --color-lit-red:    #A03535;
  --color-lit-rose:   #C08497;
  /* Green → --color-success (#5A7A4A); White/Gold → --color-gold. Reused, not added. */
}
```

### 12.2 Theme-aware — all three blocks

```css
:root {
  --narthex-ground: #FBFAF6;
  --narthex-tooth:  rgb(120 108 84 / 0.020);
  --narthex-rule:   rgb(184 150 12 / 0.18);

  --season-accent:      var(--color-gold);   /* overridden per-request via inline style, §10.5 */
  --season-accent-wash: rgb(184 150 12 / 0.07);

  --glow-gold:    0 0 24px rgb(184 150 12 / 0.28);
  --glow-gold-sm: 0 0 12px rgb(184 150 12 / 0.18);

  --shadow-field-inset: inset 0 1px 2px rgb(0 0 0 / 0.035);
  --focus-ring: 0 0 0 3px rgb(184 150 12 / 0.35);

  --narthex-margin-w: 0rem;
  --space-section: 3rem;
  --space-group:   2rem;
  --space-field:   1.25rem;
  --space-label:   0.5rem;
}

.dark {
  --narthex-ground: #14140F;
  --narthex-tooth:  rgb(230 220 190 / 0.016);
  --narthex-rule:   rgb(184 150 12 / 0.26);

  --season-accent-wash: rgb(184 150 12 / 0.10);

  --glow-gold:    0 0 28px rgb(184 150 12 / 0.20);
  --glow-gold-sm: 0 0 14px rgb(184 150 12 / 0.14);

  --shadow-field-inset: inset 0 1px 2px rgb(0 0 0 / 0.20);
  --focus-ring: 0 0 0 3px rgb(184 150 12 / 0.45);
}

@theme inline {
  --color-narthex-ground: var(--narthex-ground);
  --color-season-accent:  var(--season-accent);

  --shadow-glow-gold:    var(--glow-gold);
  --shadow-glow-gold-sm: var(--glow-gold-sm);
}
```

⚠️ **Name-collision footgun.** The raw variables are `--glow-gold`, **not** `--shadow-glow-gold`.
Inside `@theme inline`, `--shadow-*` is the namespace that generates `shadow-*` utilities; declaring
`--shadow-glow-gold: var(--shadow-glow-gold)` would be self-referential and the `.dark` override
would never land. This is the same reason the existing `--shadow-sm/md/lg/float`
(`src/styles.css:67-70`) are *not* registered in `@theme` and are reached as `shadow-[var(--shadow-md)]`
(e.g. `src/components/Header.tsx:295`). Registering the two glow shadows correctly means
`shadow-glow-gold` becomes a real utility and audit B9 closes.

`--space-*` and `--narthex-margin-w` are stepped up inside `.narthex` at the `sm` and `lg`
breakpoints (§3.1, §5), not via more tokens.

### 12.3 Scale tokens — `@theme inline`, and everyone benefits

```css
@theme inline {
  /* Sub-xs steps — audit C3. Deletes 43 arbitrary text-[9/10/11px] values app-wide. */
  --text-3xs: 0.625rem;    /* 10px */
  --text-2xs: 0.6875rem;   /* 11px */

  /* Narthex display ramp — §4 */
  --text-lead:    clamp(1.125rem, 1.02rem + 0.5vw,  1.375rem);
  --text-section: clamp(1.5rem,   1.35rem + 0.75vw, 2rem);
  --text-display: clamp(2.75rem,  1.9rem + 4.2vw,   4.5rem);

  /* Register the card radius so `rounded-card` exists — audit E14.
     Deletes 12 hand-written rounded-[var(--radius-card)] values. */
  --radius-card: var(--radius-card);
}
```

> `--radius-card` already exists at `src/styles.css:73` but is **not** registered, which is why 12
> sites spell out `rounded-[var(--radius-card)]`. Registering it is one line. If the self-reference
> is rejected by the compiler, rename the `:root` variable to `--card-radius` and register
> `--radius-card: var(--card-radius)` — the same shape as the glow fix above.

### 12.4 One correction while the file is open

`src/styles.css:40` sets light-mode `--destructive-foreground: #9B3B3B` — **identical to
`--destructive`** (audit E3). Any `bg-destructive text-destructive-foreground` pairing is invisible;
the bug is latent only because components use `text-white` instead. The public form's error states
are the first thing that would actually pair them.

```css
:root { --destructive-foreground: #FFFFFF; }   /* was #9B3B3B */
```

### 12.5 Keyframes to add

Three, in the Animations block (`src/styles.css:309+`):

```css
/* DEAD-4 — referenced at kiosk/$sessionId.tsx:1199, defined nowhere */
@keyframes shake {
  0%,100% { transform: translateX(0); }
  15% { transform: translateX(-6px); }
  30% { transform: translateX(5px); }
  45% { transform: translateX(-3px); }
  60% { transform: translateX(2px); }
  75% { transform: translateX(-1px); }
}
.animate-shake { animation: shake 0.4s cubic-bezier(0.36, 0.07, 0.19, 0.97) both; }

@keyframes seal-press { /* §11.4 — scale(.4) → 1 + opacity */ }
@keyframes seal-ring  { /* §11.4 — scale(.9) → 1.9, opacity .5 → 0, runs ONCE */ }
```

`animate-atmos-in` is a plain opacity fade and can reuse `tw-animate-css`'s `animate-in fade-in-0`
(`src/styles.css:5`) rather than a fourth keyframe.

### 12.6 Forbidden

**No raw palette utilities on this page.** `bg-amber-50`, `text-emerald-700`, `border-violet-500`,
`rgba(184,150,12,…)` — none of them. ~370 already bypass the tokens across 21 files (UI-3); this page
adds zero.

---

## 13. The review queue

Internal. Denser. **And visibly an app-layer surface** — that contrast is the proof that §1.6's rule
is real and not a vibe.

### 13.1 It is an app surface

| | |
|---|---|
| Shell | Inside `.content-panel` (`src/routes/__root.tsx:99`), wrapped in `PageContainer` |
| Type | App scale. `text-sm` workhorse. **Zero display type.** No `--text-display`, no `--text-lead` |
| Ground | `.bg-textured`, inherited. No vellum, no tooth, no band, no versal, no seal |
| Rhythm | App rhythm — `mb-6`, `space-y-2` |
| Season | `--season-accent` is **not** used here. The season belongs to the threshold, not the office |

### 13.2 Where it lives

**Extend `/participants` — do not add a seventh nav destination.**

A public sign-up produces the same object a kiosk walk-in produces: a `pending` participant. The app
already has a pending-walk-in banner (`src/routes/participants.tsx:436-463`), a one-click
`status: ["pending"]` filter shortcut, and a nav badge (`src/components/Header.tsx:166`). A second
parallel queue would split one mental model in two and give the director two places to look for the
same job.

One **Inquiries** queue, source-tagged.

### 13.3 The one new visual atom — the source chip

| Source | Fill | Text | Left stripe |
|---|---|---|---|
| Walk-in | `bg-warning/12` | `text-warning` | `--color-warning` |
| Web | `bg-info/12` | `text-info` | `--color-info` |

`text-2xs uppercase tracking-[0.14em] font-semibold`, `rounded-full`, `px-2 py-0.5`.

`--color-warning` (`#C4930A`) and `--color-info` (`#4A6A8A`) already exist (`src/styles.css:172-173`)
and are almost entirely ignored in favour of raw `amber-*` / `blue-*` (audit B0). **No new hue.**

### 13.4 Row anatomy

`rounded-card bg-surface-1 shadow-[var(--shadow-sm)] p-4 border-l-[3px]`, min-height `76px`.

```
┌─┬────────────────────────────────────────────────────────────────┐
│▌│  Maria Delgado                          [Accept]  Decline      │  ← text-base font-semibold, font-heading
│▌│  maria.d@example.com · (508) 555-0134                          │  ← text-sm text-muted-foreground
│▌│  WEB · 2 hours ago                              ⌄              │  ← text-2xs uppercase tracking-wider /70
└─┴────────────────────────────────────────────────────────────────┘
 ↑ 3px stripe: --color-info (web) / --color-warning (walk-in)
```

- **The stripe adopts `.card-accent-gold`/`-blue` etc.** (`src/styles.css:235-243`), which are
  currently 100% unused while the identical effect is hand-rolled as `border-l-[3px]` at nine sites
  (`src/routes/participants.tsx:779`, `:820`, `:824`, `:828`, `:855`; `src/routes/sponsors.tsx:659`,
  `:717`, `:721`, `:739` — audit E6, DEAD-3). Adopt or delete; this feature adopts, and adds the two
  missing tones.
- **Name uses the `font-heading` class**, never `style={{fontFamily}}` (UI-2).
- **Actions:** `Accept` = `<Button size="sm">` default variant. `Decline` = `<Button variant="ghost"
  size="sm">`. Not two filled buttons — the queue has one obvious path.
- **Expanded state:** the optional fields the inquirer actually filled, in a `.card-inset` at
  `text-sm`, `sm:grid-cols-2`, label `text-2xs uppercase tracking-wider text-muted-foreground/70`
  above value `text-sm`. **Empty optional fields are omitted entirely**, never rendered as `—`. A
  queue of dashes is noise wearing the costume of data.

### 13.5 Density

| | Public form | Review queue |
|---|---|---|
| Between items | `--space-field` = 24px | `space-y-2` = 8px |
| Control height | 48px | 32px (`size="sm"`) |
| Label size | 14px semibold | 11px uppercase |
| Body size | 16px | 14px |

Roughly 40% denser. That contrast is the design.

### 13.6 Empty, loading and error states

| State | Treatment |
|---|---|
| Empty | `.card-inset p-12 text-center` — the most common of the three competing empty treatments (audit D2, 16 sites). **Extract to `src/components/empty-state.tsx` here** with `icon` / `title` / `description` / `action` props |
| Loading | Skeleton rows, not a centred spinner. Three `.card-inset` rows at `76px` with a subtle pulse. The app has zero skeletons and 48 `animate-spin` sites (audit D5); a queue that jumps on every load is the worst place for a spinner |
| **Error** | `.card-inset` + `border border-destructive/25`, `AlertTriangle` at `--destructive`, message, and `<Button variant="outline" size="sm">Try again` |

⚠️ **The error state is not optional.** `grep -rn "isError" src/` returns **nothing** — zero error
reads app-wide (UX-1). Every list in the app currently renders its *empty state* when the network is
down. On this queue that failure mode means the director sees "No new inquiries" while real people
are waiting. This is the app's first error state; build it as the template.

### 13.7 Motion

`animate-fade-up` with `stagger-1..3` on the page's **sections**. Individual rows do not each
animate — forty staggered rows is a slot machine. Rows fade as one group.

---

## 14. System improvements this feature must drive

This feature is the forcing function. Each item below is already in the backlog; each is *cheaper
now* than later because the public page either needs it or would otherwise make it worse.

### 14.1 Adopt the `ui/*` primitives — A11Y-1, A11Y-2 · **highest leverage**

`src/components/ui/input.tsx`, `label.tsx`, `textarea.tsx` and `button.tsx` are imported by **zero**
application files (`docs/design/UX-PATTERNS.md` §2.3). Every input in the product is hand-rolled —
61 raw `<input>` elements across 15 files, from a repeated `inputClass` constant at
`src/routes/participants/new.tsx:33-34`, `src/routes/sponsors/new.tsx:13-14`,
`src/routes/participants/$id.tsx:484-485`.

That single fact is the root cause of A11Y-2 (62 of 67 `<label>`s associated with nothing), A11Y-3,
A11Y-4 and A11Y-6: the primitives carry `focus-visible:ring-[3px]`, `aria-invalid` styling and
`sr-only` labels, and none of it reaches the product because the product does not use them.

**The public form is the only greenfield form in the codebase — the one place where using the
primitives costs nothing.** Ship with it:

- `size` variant on `Input` and `Textarea` (`default` `h-9`, `lg` `h-12`)
- `src/components/ui/field.tsx` — owns `htmlFor` / `id` / `aria-describedby` / `aria-invalid` once
- `cn()` + `className` passthrough on `disclosure.tsx` (audit E18)

Then `participants/new.tsx` and its 15 siblings migrate onto a **proven** component instead of a
proposal.

### 14.2 One liturgical map, returning tokens not classes — UI-1

The seasonal accent forces the question. Delete `LITURGICAL_COLOR_CLASS` and `LITURGICAL_DOT_CLASS`
(`src/routes/index.tsx:32-51`) and `COLOR_MAP` (`src/hooks/use-liturgical-day.ts:21-29`); make
`src/lib/liturgical.ts` the sole map.

**And change its return type.** `LITURGICAL_COLOR_CSS` (`src/lib/liturgical.ts:19-53`) returns
Tailwind *class strings* — `{ border, bg, text }`. That shape is *why* the map got copied twice: a
class-string map has to be re-authored for every new context (a dot needs a different string from a
stripe, which needs a different string from a chip), so each new context grew its own copy.

A map returning **token names** — `--color-lit-violet`, `--color-gold`, `--color-success` — cannot
diverge, because there is nowhere to put the second copy. One map, three consumers (calendar
stripes, dashboard dots, Narthex accent), zero drift surface.

### 14.3 `font-heading`, never inline `fontFamily` — UI-2

61 inline `style={{ fontFamily: "var(--font-heading)" }}` against 11 uses of the `font-heading`
utility that already exists (audit C1) — 64% of all inline styles in the repo.

The Narthex introduces `--text-display` and `--text-section`. If the public page also uses the inline
idiom, the count becomes 68 and the new tokens become unreachable by class (inline styles cannot be
overridden by a class).

**Public page: zero inline `fontFamily`.** The mechanical 61-site replacement rides along — it is a
find-and-replace, zero-risk, and it deletes 61 style objects from the DOM.

### 14.4 Define `animate-shake` — DEAD-4

Referenced at `src/routes/kiosk/$sessionId.tsx:1199` for the wrong-PIN state; defined neither in
`src/styles.css` nor in `tw-animate-css`. The shake has never fired.

The public form needs an invalid-submit cue and would otherwise invent a second one. Define it once
(§12.5), use it in both places, with the reduced-motion fallback from §11.5.

### 14.5 Ship `prefers-reduced-motion` globally — A11Y-7

No `@media (prefers-reduced-motion)` block exists anywhere. A public page with a six-step reveal and
an overshoot seal is the point at which that becomes indefensible. Ship the global block (§11.5)
with this feature, not after it.

### 14.6 Make focus visible — A11Y-4 / audit A6, A7

~40 hand-rolled buttons have no focus style at all; the entire sidebar and mobile tab bar are
keyboard-focus-invisible. The global `@apply … outline-ring/50` at `src/styles.css:187-190` sets a
*colour* with no `outline-width` or `outline-style`, so it renders nothing.

The Narthex ships `--focus-ring` as a token. Pair it with one global rule:

```css
@layer base {
  *:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; }
}
```

One rule; the whole app becomes keyboard-navigable.

### 14.7 Small token wins that ride along

| Item | Audit | Effect |
|---|---|---|
| `--text-2xs` / `--text-3xs` | C3 | Deletes 43 arbitrary `text-[9/10/11px]` values |
| `rounded-card` registration | E14 | Deletes 12 `rounded-[var(--radius-card)]` values |
| `--color-gold-foreground` | B7 | Replaces `text-white` on gold fills at 9 sites |
| `--shadow-glow-gold{,-sm}` | B9 | Replaces 5 hardcoded `rgba(184,150,12,…)` glows at 3 blur radii |
| `--destructive-foreground` fix | E3 | Un-breaks a token pairing that is currently invisible |

### 14.8 `EmptyState` and the app's first error state — D2, UX-1

The review queue extracts both (§13.6). Sixteen ad-hoc empty states across three treatments collapse
to one component; the app gets its first `isError` branch, as a template.

### 14.9 Prerequisites that are now first-impression bugs

| Item | Backlog | Why it changes priority |
|---|---|---|
| **Theme FOUC** | UX-10 / audit A2 | `.dark` is applied in a `useEffect` (`src/lib/theme.tsx:32-40`); there is no blocking script in `RootDocument` (`src/routes/__root.tsx:151-177`). Today a dark-mode user gets a full-brightness flash on every load. On the parish's first public page, that flash is the first impression. One `<script>` tag |
| **Google Fonts `@import`** | audit E13 | `src/styles.css:1` is a render-blocking request to a third-party origin with no `preconnect`, on the critical path. On an authed internal tool that is a nuisance; on a public page it is Core Web Vitals *and* a third-party-request privacy question. Minimum: `preconnect` + `<link>`. Preferred: self-host, with `font-display: optional` on the display face so the 72px hero never reflows |
| **`robots.txt`** | SEC-8 | `public/robots.txt` currently has an empty `Disallow:` — everything is crawlable, including the authed app. When the sign-up page ships it must **selectively allow the sign-up path and disallow everything else**. Easy to miss, and the failure is public |

---

## 15. Dependencies and blockers

| # | Item | Blocks | Owner |
|---|---|---|---|
| 1 | **DOM-5 — `SEASON_MAP` is broken, 0/6 keys match.** Derive `--season-accent` from `liturgicalDay.color`, not `season` (§10.4). No copy may name the season until fixed | Seasonal accent correctness; season naming in copy | eng + `content.md` |
| 2 | **Server-side liturgical resolution** (§10.5). The client hook computes a full romcal year in the browser and `console.log`s it every render (`src/hooks/use-liturgical-day.ts:92`) | First-paint correctness, LCP, console hygiene | eng |
| 3 | **`ui/*` primitives gain `size="lg"` + a `Field` component** (§14.1) | The entire form spec (§6) | eng |
| 4 | **`disclosure.tsx` gains `cn()` + `className` + `aria-controls`** (§7.1) | The optional section (§7) | eng |
| 5 | **Shell wiring** — sign-up path added to `isFullscreen` (`src/routes/__root.tsx:55`) and `PUBLIC_ROUTES` (`:107`); `.narthex` owns its own scroll because `body` cannot (`src/styles.css:191-199`) | Any scrolling at all (§3.3) | eng |
| 6 | **Blocking theme script** (§14.9) | Dark-mode first impression | eng |
| 7 | **`robots.txt` selective allow** (SEC-8) | Ship gate | eng |
| 8 | **`min-height` measure-and-lock on submit** (§11.3) | Confirmation transition | eng |

### Verification checklist before this ships

Beyond `pnpm check` / `pnpm build` (`docs/design/UI-SYSTEM.md` §12.8):

- [ ] Light **and** dark, at 375 / 768 / 1440
- [ ] Hero budget met (§3.2): first field within 1.15 viewports at 667px tall
- [ ] `prefers-reduced-motion: reduce` — full page and full submit→confirmation flow
- [ ] Keyboard only, start to finish, with a visible focus ring on every stop
- [ ] Forced-colors / Windows High Contrast — the atmosphere layers must vanish cleanly, not smear
- [ ] Zero raw palette utilities (`grep -E '(amber|emerald|violet|zinc|rose|red|blue)-[0-9]'`)
- [ ] Zero inline `style={{ fontFamily`
- [ ] Zero `rgba(184,150,12` literals
- [ ] Seasonal accent renders gold, not broken, when the liturgical lookup returns `null`
