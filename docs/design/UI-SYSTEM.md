# UI System — OCIA Manager

**Status:** Documents the design system *as it actually exists in the code* as of this audit. Sections 1–10 are descriptive. Sections 11–12 are prescriptive.

**Stack:** React 19 · TanStack Start (SSR) · Tailwind CSS v4 · shadcn/ui (`new-york`, zinc base) · Radix UI (`radix-ui` unified package) · lucide-react · class-variance-authority · tailwind-merge · tw-animate-css

**The aesthetic in one paragraph.** A warm, parchment-and-gold liturgical palette — ivory surfaces (`#FAF9F6`), soft warm greys, and a single dominant accent of ecclesial gold (`#B8960C`) — paired with a two-font system: **Cormorant Garamond** (a high-contrast serif) for headings, numerals and dates, and **Nunito** (a rounded humanist sans) for body text. Depth comes from layered multi-stop shadows and an inset, rounded "content panel" that floats over a subtly textured radial-gradient background, rather than from hard borders. Motion is spring-eased (`cubic-bezier(0.22, 1, 0.36, 1)`) and used for staggered page-load reveals.

---

## Table of contents

1. [Design tokens](#1-design-tokens)
2. [Theming (light / dark)](#2-theming-light--dark)
3. [Typography](#3-typography)
4. [Spacing, radius, elevation, borders](#4-spacing-radius-elevation-borders)
5. [Component catalog](#5-component-catalog)
6. [Composition patterns](#6-composition-patterns)
7. [Iconography](#7-iconography)
8. [Motion & animation](#8-motion--animation)
9. [Layout system](#9-layout-system)
10. [Kiosk visual language](#10-kiosk-visual-language)
11. [Consistency audit](#11-consistency-audit)
12. [Contribution rules](#12-contribution-rules)

---

## 1. Design tokens

All tokens live in a single file: **`src/styles.css`**. There is no `tailwind.config.js` — this project uses Tailwind v4's CSS-first configuration.

### 1.1 How Tailwind v4 theming works here (read this first)

If you are coming from Tailwind v3, the mechanics are different. There are **three distinct blocks** in `src/styles.css` and they do different jobs:

| Block | Location | Job |
|---|---|---|
| `:root { … }` | `src/styles.css:21-78` | Declares raw CSS custom properties (the **light** palette + shared shadows/radii/easing). These are plain CSS variables — Tailwind does not know about them yet. |
| `.dark { … }` | `src/styles.css:80-126` | **Overrides** the same custom properties when a `.dark` class is present on an ancestor. Only overrides what changes; `--radius`, `--radius-card`, `--radius-pill`, `--ease-spring` and the fonts are *not* redeclared, so they inherit from `:root`. |
| `@theme inline { … }` | `src/styles.css:128-185` | **Registers** those variables with Tailwind so they generate utility classes. `--color-primary: var(--primary)` is what makes `bg-primary`, `text-primary`, `border-primary`, `ring-primary/50` etc. exist. |

Two Tailwind v4 directives do the heavy lifting:

```css
/* src/styles.css:3-7 */
@import 'tailwindcss';
@import 'tw-animate-css';

@custom-variant dark (&:is(.dark *));
```

- **`@import 'tailwindcss'`** replaces v3's `@tailwind base/components/utilities`.
- **`@custom-variant dark (&:is(.dark *))`** redefines the `dark:` variant to be **class-based** rather than `prefers-color-scheme`-based. `dark:bg-card` compiles to `.dark * .dark\:bg-card`. This is what lets `src/lib/theme.tsx` control the theme by toggling a class on `<html>`.
- **`@theme inline`** — the `inline` keyword matters. It tells Tailwind to emit `var(--primary)` *by reference* into the generated utilities instead of resolving the value at build time. Without `inline`, the dark-mode overrides in `.dark {}` would not take effect, because the light value would be baked into the class.

**Naming rule:** the `--color-*` prefix inside `@theme` is what determines the utility namespace. `--color-gold: #B8960C` generates `bg-gold`, `text-gold`, `border-gold`, `ring-gold`, and opacity modifiers like `bg-gold/15`. Likewise `--radius-*` generates `rounded-*` and `--font-*` generates `font-*`.

**Consequence for contributors:** to add a new semantic color you must edit *three* places — `:root`, `.dark`, and `@theme inline`. See [§12](#12-contribution-rules).

### 1.2 Core semantic palette

Defined at `src/styles.css:25-57` (light) and `src/styles.css:81-112` (dark). All are registered in `@theme inline` at `src/styles.css:129-164`.

| Token | Utility | Light | Dark | Semantic role |
|---|---|---|---|---|
| `--background` | `bg-background` | `#FFFFFF` | `#1E1E1E` | Base page background. Used for kiosk full-screen surfaces and inputs. |
| `--foreground` | `text-foreground` | `#2C2C2C` | `#D6D4CE` | Default body text. Warm near-black / warm light grey — never pure `#000`/`#fff`. |
| `--card` | `bg-card` | `#FFFFFF` | `#2C2C2C` | Card fill (Radix `DialogContent` uses `bg-background`; hand-rolled cards use `bg-card`). |
| `--card-foreground` | `text-card-foreground` | `#2C2C2C` | `#D6D4CE` | Text on cards. Rarely referenced directly. |
| `--popover` | `bg-popover` | `#FFFFFF` | `#2C2C2C` | Dropdown / select / popover / tooltip fill. |
| `--popover-foreground` | `text-popover-foreground` | `#2C2C2C` | `#D6D4CE` | Text inside popovers. |
| `--primary` | `bg-primary` | `#2C2C2C` | `#D6D4CE` | **Inverted neutral**, not a brand hue. Primary buttons, avatars, active dots. Flips light↔dark. |
| `--primary-foreground` | `text-primary-foreground` | `#FFFFFF` | `#1E1E1E` | Text on primary. |
| `--secondary` | `bg-secondary` | `#F5F3EF` | `#2C2C2C` | Secondary button fill; warm parchment in light mode. |
| `--secondary-foreground` | `text-secondary-foreground` | `#2C2C2C` | `#D6D4CE` | Text on secondary. |
| `--muted` | `bg-muted` | `#F5F3EF` | `#2C2C2C` | Subtle fills — kiosk numpad keys, table zebra, disabled areas. |
| `--muted-foreground` | `text-muted-foreground` | `#7A7A72` | `#9A9A92` | Secondary text. **Warm grey-green**, the most-used non-foreground color in the app. |
| `--accent` | `bg-accent` | `#F5EDD2` | `#3D3520` | Hover/active state for nav items, menu items, ghost buttons. Pale gold wash. |
| `--accent-foreground` | `text-accent-foreground` | `#2C2C2C` | `#D6D4CE` | Text on accent. |
| `--destructive` | `bg-destructive` | `#9B3B3B` | `#7A2E2E` | Errors, delete actions, sign-out. Muted brick red, not a bright alert red. |
| `--destructive-foreground` | `text-destructive-foreground` | `#9B3B3B` | `#D6D4CE` | ⚠️ **In light mode this equals `--destructive`** — a foreground identical to its background. Effectively dead; see [§11](#11-consistency-audit). |
| `--border` | `border-border` | `#D6D4CE` | `#3A3A36` | Default border. Applied globally to `*` at `src/styles.css:188-190`. |
| `--input` | `border-input` | `#D6D4CE` | `#3A3A36` | Form control borders. |
| `--ring` | `ring-ring` | `#B8960C` | `#B8960C` | **Focus ring — gold in both themes.** Also used as the calendar "has session" dot color. |

### 1.3 Chart palette

Theme-invariant (identical light and dark) — `src/styles.css:44-48` / `100-104`.

| Token | Utility | Value | Role |
|---|---|---|---|
| `--chart-1` | `bg-chart-1` | `#B8960C` | Gold — primary series |
| `--chart-2` | `bg-chart-2` | `#5A7A4A` | Sage green — positive/present |
| `--chart-3` | `bg-chart-3` | `#4A6A8A` | Slate blue — informational |
| `--chart-4` | `bg-chart-4` | `#9B3B3B` | Brick — negative. Used in dashboard quick-action tiles (`src/routes/index.tsx:431-432`) |
| `--chart-5` | `bg-chart-5` | `#C4930A` | Amber — warning/secondary gold |

### 1.4 Parish palette extensions

Declared **only** inside `@theme inline` (`src/styles.css:166-173`) as literal hex, so they are **theme-invariant** — they do not change between light and dark.

| Token | Utility | Value | Role |
|---|---|---|---|
| `--color-gold` | `bg-gold` / `text-gold` | `#B8960C` | **The brand accent.** Kiosk CTAs, cohort pill, countdowns, walk-in affordances. |
| `--color-gold-hover` | `hover:bg-gold-hover` | `#96790A` | Gold hover/pressed state. |
| `--color-gold-light` | `bg-gold-light` | `#F5EDD2` | Pale gold wash (same value as light `--accent`). Calendar "today", banner gradients. |
| `--color-surface` | `bg-surface` | `#F5F3EF` | Legacy alias for the parchment fill. Largely superseded by the `surface-N` scale. |
| `--color-success` | `text-success` | `#5A7A4A` | Sage. Kiosk check-in count, "Add Participant" tile. |
| `--color-warning` | `bg-warning` | `#C4930A` | Amber. Pending walk-in badges and alerts. |
| `--color-info` | `text-info` | `#4A6A8A` | Slate blue. "New Session" tile. |

> Because these are theme-invariant, `text-success` on a dark background is the *same* sage as on light. Contrast is acceptable but not tuned per-theme — a known limitation.

### 1.5 Surface layer system

A four-step elevation-by-fill scale. This is the project's own addition on top of stock shadcn. Light values at `src/styles.css:59-64`, dark at `src/styles.css:114-119`, registered at `src/styles.css:175-180`.

| Token | Utility | Light | Dark | Role |
|---|---|---|---|---|
| `--surface-0` | `bg-surface-0` | `#FAF9F6` | `#171717` | **Deepest** — the scrolling content panel background. Ivory. |
| `--surface-1` | `bg-surface-1` | `#FFFFFF` | `#222222` | Raised cards (`.card-elevated`), mobile tab bar. |
| `--surface-2` | `bg-surface-2` | `#F5F3EF` | `#2A2A28` | Inset/recessed (`.card-inset`), row hover, login inputs. |
| `--surface-raised` | `bg-surface-raised` | `#FFFFFF` | `#2C2C2C` | Floating cards (`.card-float`) — modals, login card. |
| `--sidebar-surface` | `bg-sidebar-surface` | `#EFEDE8` | `#1E1E1C` | **The app chrome behind everything.** Applied to `<body>` at `src/styles.css:196`. |

The visual hierarchy is deliberately *not* light-to-dark-on-top. In light mode the body chrome (`#EFEDE8`) is **darker** than the content panel (`#FAF9F6`), which is darker than a card (`#FFFFFF`) — so content appears to be lit from within.

### 1.6 Sidebar tokens

Present and registered (`src/styles.css:50-57`, `105-112`, `157-164`) — `--sidebar`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`, `--sidebar-border`, `--sidebar-ring`. These come from the stock shadcn sidebar block.

⚠️ **The app does not use shadcn's `<Sidebar>` component** — `src/components/Header.tsx` is a hand-rolled nav. Of this group only `--sidebar-surface` (a custom addition, §1.5) is actually referenced. The eight `--sidebar-*` tokens are inert.

### 1.7 Non-color tokens

| Token | Location | Value | Notes |
|---|---|---|---|
| `--radius` | `src/styles.css:49` | `0.75rem` | Base radius. Derives `--radius-sm/md/lg/xl`. |
| `--radius-card` | `src/styles.css:73` | `1.125rem` (18px) | Custom card radius. Used via `rounded-[var(--radius-card)]`. |
| `--radius-pill` | `src/styles.css:74` | `9999px` | Declared but **never referenced** — code uses `rounded-full`. |
| `--ease-spring` | `src/styles.css:77` | `cubic-bezier(0.22, 1, 0.36, 1)` | The house easing curve. Drives nearly every custom animation. |
| `--font-heading` | `src/styles.css:22`, `:183` | `'Cormorant Garamond', 'Georgia', serif` | Declared **twice** (in `:root` and in `@theme`). |
| `--font-body` | `src/styles.css:23`, `:184` | `'Nunito', sans-serif` | Also declared twice. |
| `--shadow-sm/md/lg/float` | `src/styles.css:67-70` / `122-125` | multi-layer | See [§4.3](#43-elevation--shadows). |

---

## 2. Theming (light / dark)

### 2.1 End-to-end flow

| Step | Where | What happens |
|---|---|---|
| 1. Variant definition | `src/styles.css:7` | `@custom-variant dark (&:is(.dark *))` makes `dark:` class-driven. |
| 2. Provider mounts | `src/routes/__root.tsx:58` | `<ThemeProvider>` wraps the entire app, outermost of all providers. |
| 3. Initial state | `src/lib/theme.tsx:30` | `useState<Theme>("system")` — **always** starts as `"system"`, never reads storage during render. |
| 4. Hydration effect | `src/lib/theme.tsx:32-40` | On mount, reads `localStorage` and calls `applyTheme()`. |
| 5. Class application | `src/lib/theme.tsx:17-27` | `applyTheme()` calls `document.documentElement.classList.toggle("dark", …)`. |
| 6. OS change listener | `src/lib/theme.tsx:42-48` | When mode is `"system"`, subscribes to `matchMedia("(prefers-color-scheme: dark)")` and re-applies on change. Correctly torn down. |
| 7. User toggle | `src/lib/theme.tsx:50-54` | `setTheme()` sets state, writes `localStorage`, and applies the class synchronously. |
| 8. UI control | `src/components/Header.tsx:76-81` | `cycleTheme()` cycles `light → dark → system → light`. Icon is `Sun` / `Moon` / `Monitor`. |

- **Persistence key:** `"ocia-theme"` (`src/lib/theme.tsx:15`)
- **Persisted values:** `"light" | "dark" | "system"`
- **Class target:** `<html>` (`document.documentElement`)
- **Consumer hook:** `useTheme()` (`src/lib/theme.tsx:63-65`)

### 2.2 FOUC / flash risk — present

⚠️ **There is a real flash-of-incorrect-theme.** There is no blocking inline `<script>` in `RootDocument` (`src/routes/__root.tsx:151-177`) that applies the theme class before first paint. The `.dark` class is only added in a `useEffect` after React hydrates (`src/lib/theme.tsx:32-40`).

Consequences:
- A dark-mode user sees a full-brightness ivory page for one hydration cycle on every hard load.
- The server-rendered HTML never carries `class="dark"`, so SSR output is always the light theme.

**Fix (recommended):** add a synchronous, render-blocking script inside `<head>` in `RootDocument` that reads `localStorage.getItem("ocia-theme")`, falls back to `matchMedia`, and sets the class before the stylesheet paints.

### 2.3 Components that read theme imperatively

`src/components/attendance-area-chart.tsx:111-118` sidesteps the context and uses a `MutationObserver` on `document.documentElement`'s `class` attribute to track dark mode, because it needs to vary **SVG gradient stop opacities** (values, not classes) — `0.55/0.5/0.45` dark vs `0.7/0.6/0.55` light (`src/components/attendance-area-chart.tsx:206-223`). This is a legitimate escape hatch, but it means the chart re-derives theme independently of `useTheme()`.

---

## 3. Typography

The app uses **two real webfonts**, not system defaults.

### 3.1 Font loading

```css
/* src/styles.css:1 */
@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=Nunito:wght@400;500;600;700&display=swap');
```

| Family | Role | Weights loaded | Italic |
|---|---|---|---|
| **Nunito** | Body / UI | 400, 500, 600, 700 | — |
| **Cormorant Garamond** | Headings, numerals, dates, liturgical text | 400, 600, 700 | 400 italic |

- `display=swap` means text renders in the fallback first — a FOUT, distinct from the theme FOUC in §2.2.
- ⚠️ The `@import` is a **render-blocking network request to a third-party origin on the critical path**, with no `preconnect`. Self-hosting these fonts is the standard fix.

### 3.2 Where each font is applied

| Mechanism | Location | Effect |
|---|---|---|
| `body { font-family: 'Nunito', sans-serif }` | `src/styles.css:11` | Global default for all text. |
| `h1…h6 { font-family: var(--font-heading); line-height: 1.3 }` | `src/styles.css:200-203` | All heading *elements* automatically get Cormorant Garamond. |
| `font-heading` utility class | generated from `--font-heading` in `@theme` (`src/styles.css:183`) | Available but **used only 11 times** — e.g. `src/routes/kiosk/$sessionId.tsx:869`, `src/components/sessions/session-calendar.tsx:79`, `src/routes/reports.tsx:387`. |
| `style={{ fontFamily: "var(--font-heading)" }}` | inline React prop | **Used 61 times** — the *de facto* mechanism. See [§11](#11-consistency-audit). |

Also set: `-webkit-font-smoothing: antialiased` and `-moz-osx-font-smoothing: grayscale` (`src/styles.css:12-13`), and a monospace stack on `code` (`src/styles.css:16-19`).

### 3.3 Type scale in use

Standard Tailwind scale, no custom `--text-*` tokens. Observed frequency across `src/**/*.tsx`:

| Class | Size / line-height | Uses | Typical role |
|---|---|---|---|
| `text-xs` | 0.75rem / 1rem | 192 | Metadata, timestamps, badges, helper text |
| `text-sm` | 0.875rem / 1.25rem | 364 | **The workhorse.** Body copy, labels, table cells, buttons |
| `text-base` | 1rem / 1.5rem | 33 | Kiosk body text, emphasized rows |
| `text-lg` | 1.125rem | 38 | Card titles, `DialogTitle`, kiosk list names |
| `text-xl` | 1.25rem | 42 | Section titles, modal headings |
| `text-2xl` | 1.5rem | 32 | Sub-page `h1`, kiosk masthead topic |
| `text-3xl` | 1.875rem | 22 | Page `h1` (mobile), kiosk confirm name |
| `text-4xl` | 2.25rem | 17 | Page `h1` (desktop, `md:`), kiosk success name |
| `text-5xl` | 3rem | 8 | Kiosk/banner countdown numerals |
| `text-6xl` / `text-7xl` | 3.75 / 4.5rem | 1 each | One-off display numerals |

**Arbitrary sizes below the scale** — the scale bottoms out at `text-xs` (12px), so smaller labels use arbitrary values: `text-[13px]` (`src/components/ui/disclosure.tsx:33`), `text-[11px]` (`src/components/sessions/session-card.tsx:204`), `text-[10px]` (`src/components/Header.tsx:146`, `:317`, `src/routes/index.tsx:57`), `text-[9px]` (`src/components/Header.tsx:188`, `src/components/sessions/session-calendar-cell.tsx:118`). These are consistent enough to deserve real tokens — see [§11](#11-consistency-audit).

### 3.4 Weights and tracking

| Class | Use |
|---|---|
| `font-medium` (500) | Nav labels, buttons, most UI text |
| `font-semibold` (600) | Card titles, badges, section headers, emphasis |
| `font-bold` (700) | `h1`/`h2`, avatar initials, kiosk display numerals |
| `tracking-tight` | Page headings and card titles (paired with Cormorant) |
| `tracking-tighter` | Large display numerals only (`src/components/sessions/upcoming-session-banner.tsx:52`) |
| `tracking-widest` | All-caps eyebrow labels — the recurring `text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60` micro-label (`src/routes/kiosk/$sessionId.tsx:370`, `:376`, `src/components/Header.tsx:146`) |
| `tracking-wider` | Section header caps (`src/routes/index.tsx:755`) |

**Canonical page heading:** `text-3xl font-bold leading-tight tracking-tight md:text-4xl` — used verbatim at `src/routes/index.tsx:269`, `src/routes/sessions.tsx:150`, `src/routes/reports.tsx:266`, `src/routes/sponsors.tsx:366`, `src/routes/participants.tsx:415`. Sub-pages use `text-2xl font-bold leading-tight tracking-tight` (`src/routes/participants/new.tsx:110`, `src/routes/settings/index.tsx:1067`).

---

## 4. Spacing, radius, elevation, borders

### 4.1 Spacing

Default Tailwind 4px-based scale; no custom `--spacing`. Observed conventions:

| Context | Convention |
|---|---|
| Page padding | `px-4 py-6 md:px-8 md:py-8` — set once in `PageContainer` (`src/components/PageContainer.tsx:19`) |
| Card padding | `p-4` (compact rows) · `p-5` (standard cards) · `p-6` (modals, forms) · `p-8` (kiosk cards) · `p-12` (empty states) |
| Section rhythm | `mb-10` between major dashboard sections; `mb-6` between subsections; `mb-5` under a `SectionHeader` |
| Inline gaps | `gap-1.5` / `gap-2` (icon + text) · `gap-3` (button rows) · `gap-4` (card internals) |
| Vertical stacks | `space-y-1` (list rows) · `space-y-4` (form fields) · `space-y-5` (kiosk form) · `space-y-6` (page sections) |
| Nav item height | `h-10` uniformly (`src/components/Header.tsx:108`, `:176`, `:217`, `:242`, `:271`) |

### 4.2 Radius

| Token / class | Value | Where |
|---|---|---|
| `rounded-sm` → `--radius-sm` | `calc(0.75rem - 4px)` = 8px | Menu items, select items |
| `rounded-md` → `--radius-md` | `calc(0.75rem - 2px)` = 10px | Buttons, inputs, textarea, select trigger |
| `rounded-lg` → `--radius-lg` | `0.75rem` = 12px | **Most used (215×).** Dialogs, generic containers, action buttons |
| `rounded-xl` → `--radius-xl` | `calc(0.75rem + 4px)` = 16px | Nav items, kiosk list rows, alert banners |
| `rounded-2xl` | Tailwind default 1rem | Kiosk touch targets, search field, numpad keys |
| `rounded-3xl` | Tailwind default 1.5rem | Kiosk full-screen cards only (5 uses) |
| `rounded-full` | — | Avatars, pills, badges, dots (107×) |
| `rounded-[var(--radius-card)]` | 1.125rem = 18px | `.card-elevated`, `SessionCard` (`src/components/sessions/session-card.tsx:230`), `UpcomingSessionBanner` (`…/upcoming-session-banner.tsx:35`) |
| `.content-panel` | `1.25rem` desktop / `1.125rem` mobile | Hardcoded in CSS, not tokenized (`src/styles.css:263`, `:270`) |

⚠️ `rounded-lg` (215×) and `rounded-xl` (39×) and `rounded-2xl` (31×) overlap in role without a documented rule. See [§11](#11-consistency-audit).

### 4.3 Elevation / shadows

Four custom **multi-layer** shadow tokens — each combines a tight contact shadow with a wide ambient one. Dark mode uses the same geometry with roughly 3–4× the opacity.

| Token | Light | Dark | Role |
|---|---|---|---|
| `--shadow-sm` | `0 1px 2px rgba(0,0,0,.04), 0 1px 3px rgba(0,0,0,.03)` | `…,.12), …,.08)` | Barely-there lift |
| `--shadow-md` | `0 2px 4px rgba(0,0,0,.04), 0 4px 12px rgba(0,0,0,.06)` | `…,.12), …,.16)` | `.card-elevated` resting state |
| `--shadow-lg` | `0 4px 8px rgba(0,0,0,.04), 0 8px 24px rgba(0,0,0,.08)` | `…,.12), …,.2)` | `.card-elevated` hover |
| `--shadow-float` | `0 8px 16px rgba(0,0,0,.06), 0 16px 48px rgba(0,0,0,.1)` | `…,.16), …,.24)` | `.card-float`, mobile tab bar |

Applied three ways — `.card-*` utility classes, `shadow-[var(--shadow-float)]` (`src/components/Header.tsx:295`), and `style={{ boxShadow: "var(--shadow-md)" }}` (`src/components/sessions/upcoming-session-banner.tsx:36`).

Stock Tailwind shadows (`shadow-xs`, `shadow-sm`, `shadow-md`, `shadow-lg`, `shadow-xl`) are **also** used throughout — every `src/components/ui/*` component uses them, and the kiosk uses `shadow-xl` on its cards. So two shadow systems coexist.

**Gold glow** is a recurring one-off effect for hero CTAs: `hover:shadow-[0_0_24px_rgba(184,150,12,0.3)]` (`src/routes/index.tsx:306`, `src/routes/kiosk/$sessionId.tsx:424`), `hover:shadow-[0_0_20px_rgba(184,150,12,0.3)]` (`…/upcoming-session-banner.tsx:172`), `shadow-[0_0_16px_rgba(184,150,12,0.12)]` and `shadow-[0_0_6px_rgba(184,150,12,0.5)]` (`src/routes/index.tsx:275`, `:278`).

### 4.4 Borders

A global base rule applies the border color and a default focus outline to everything:

```css
/* src/styles.css:187-190 */
@layer base {
  * {
    @apply border-border outline-ring/50;
  }
}
```

This means any `border` / `border-b` / `border-l` utility gets `--border` automatically without naming a color. Common patterns:

| Pattern | Meaning |
|---|---|
| `border border-border` | Standard 1px divider/outline |
| `border-border/30` `/50` `/80` | Softened dividers — `/30` for nav and kiosk masthead, `/50` for cards and calendar cells |
| `border-2` | Kiosk touch targets and full-screen cards only |
| `border-l-[3px]` | Status accent stripe on participant/sponsor cards (`src/routes/participants.tsx:779`, `:855`) |
| `border-2 border-dashed border-gold/40` | Walk-in / drop-zone affordance (`src/routes/kiosk/$sessionId.tsx:511`, `:585`, `:675`) |
| `.card-accent-gold/-emerald/-blue` | `border-left: 3px solid …` (`src/styles.css:235-243`) |

---

## 5. Component catalog

### 5.1 `src/components/ui/` — the shadcn layer

15 files. Every one is a **function component** (not `React.forwardRef`) using React 19's ref-as-prop, and every one tags its root with `data-slot`.

| Component | File | Radix primitive | cva variants | Notable props / customizations |
|---|---|---|---|---|
| **Button** | `ui/button.tsx` | `Slot.Root` (via `asChild`) | `variant`: `default` `destructive` `outline` `secondary` `ghost` `link`<br>`size`: `default` `xs` `sm` `lg` `icon` `icon-xs` `icon-sm` `icon-lg` | 🔧 **Customized.** Stock shadcn ships 4 sizes; this adds `xs`, `icon-xs`, `icon-sm`, `icon-lg` (`ui/button.tsx:25`, `:29-31`). Also emits `data-variant` / `data-size` (`:56-57`). Auto-sizes child SVGs to `size-4` via `[&_svg:not([class*='size-'])]:size-4`. Exports `buttonVariants` for `Calendar` reuse. |
| **Badge** | `ui/badge.tsx` | none (plain `div`) | `variant`: `default` `secondary` `destructive` `outline` `success` `warning` | 🔧 **Customized.** `success` / `warning` are additions (`ui/badge.tsx:15-18`) — but they hardcode `bg-emerald-100 … dark:bg-emerald-900` and `bg-amber-100 …`, bypassing `--color-success` / `--color-warning`. Renders a `div`, not a `span`; no `asChild`. |
| **Input** | `ui/input.tsx` | none | — | Stock. `h-9`, `text-base md:text-sm` (prevents iOS zoom), `aria-invalid:` error styling, 3px focus ring. |
| **Textarea** | `ui/textarea.tsx` | none | — | Stock. `field-sizing-content` (auto-grow), `min-h-16`. |
| **Label** | `ui/label.tsx` | `Label.Root` | — | Stock. `peer-disabled:` and `group-data-[disabled=true]:` dimming. |
| **Select** | `ui/select.tsx` | `Select.*` | `size` on trigger: `sm` `default` (via `data-size`, not cva) | 🔧 **Customized.** `SelectContent` defaults `position="item-aligned"` and `align="center"` (`ui/select.tsx:54-55`) — stock defaults to `"popper"`. Exports 10 parts. |
| **Dialog** | `ui/dialog.tsx` | `Dialog.*` | — | 🔧 **Customized.** `DialogContent` takes `showCloseButton` (default `true`, `:51`); `DialogFooter` *also* takes `showCloseButton` (default `false`) and renders a `<Button variant="outline">Close</Button>` (`:110-114`) — this is not stock. Max width `sm:max-w-lg`. Exports 10 parts. |
| **Sheet** | `ui/sheet.tsx` | `Dialog.*` (aliased `SheetPrimitive`) | `side`: `top` `right` `bottom` `left` (prop-driven, not cva) | 🔧 **Customized.** Adds `showCloseButton` (`ui/sheet.tsx:49`). Width `w-3/4 sm:max-w-sm`. Consumers routinely override with `sheet-slide` + custom widths (`src/routes/participants.tsx:1089`). |
| **Popover** | `ui/popover.tsx` | `Popover.*` | — | 🔧 **Customized.** Adds `PopoverHeader`, `PopoverTitle`, `PopoverDescription` (`:46-77`) — not in stock shadcn. `w-72 p-4` default. |
| **DropdownMenu** | `ui/dropdown-menu.tsx` | `DropdownMenu.*` | `variant` on item: `default` `destructive`; `inset` boolean | Stock. Exports 15 parts including `Sub`, `RadioGroup`, `CheckboxItem`, `Shortcut`. |
| **Switch** | `ui/switch.tsx` | `Switch.*` | `size`: `sm` `default` (via `data-size` + `group-data-[size=…]/switch`) | 🔧 **Customized.** `sm` size is an addition (`ui/switch.tsx:18`, `:26`). |
| **Slider** | `ui/slider.tsx` | `Slider.*` | — | Stock. Multi-thumb aware, vertical orientation supported. ⚠️ Thumb hardcodes `bg-white` (`ui/slider.tsx:56`) — wrong in dark mode. |
| **Calendar** | `ui/calendar.tsx` | none — wraps **`react-day-picker`** | `buttonVariant` (passes through to `buttonVariants`) | Stock shadcn v4 calendar. Exports `Calendar` and `CalendarDayButton`. Uses a `--cell-size` CSS var (`:36`). |
| **DatePicker** | `ui/date-picker.tsx` | composes Popover + Calendar + Button | — | 🔧 **Project-authored**, not shadcn. Controlled `value: string` / `onChange: (v: string) => void` in `"yyyy-MM-dd"`, displayed as `"PPP"` via `date-fns` (`ui/date-picker.tsx:39`, `:47`). |
| **Disclosure** | `ui/disclosure.tsx` | none (plain `button` + `div`) | — | 🔧 **Project-authored**, not shadcn. Props `label`, `filledCount`, `defaultOpen`. Uses the CSS grid `0fr → 1fr` height-animation trick plus an `overflowVisible` state machine so dropdowns inside can escape the clipped box (`:18`, `:53-59`). |

**Not present** (worth knowing when you reach for them): `Card`, `Table`, `Tabs`, `Tooltip`, `Toast`/`Sonner`, `Checkbox`, `RadioGroup`, `Form`, `Accordion`, `Command`, `Separator`, `Skeleton`, `Avatar`, `Alert`, `Sidebar`. Each of these roles is currently filled by ad-hoc markup — see [§11](#11-consistency-audit).

### 5.2 `src/components/` — the domain layer

| Component | File | Composition | Notes |
|---|---|---|---|
| **Header** | `Header.tsx` | `DropdownMenu`, `lucide` icons, TanStack `Link` | The entire app chrome. Renders **two** navs: a fixed desktop sidebar (`:98-292`, `lg:flex`) and a floating mobile pill tab bar (`:295-376`, `lg:hidden`). Returns `null` on `/kiosk/*` or when logged out (`:83`). Width is inline-styled `60px` / `200px` (`:100`). Includes theme cycling, fullscreen toggle, and a pending-walk-in badge. |
| **PageContainer** | `PageContainer.tsx` | plain `<main>` | 23 lines. `maxWidth` map: `sm`→`max-w-xl`, `md`→`max-w-2xl`, `lg`→`max-w-4xl`, `xl`→`max-w-6xl`, `7xl`→`max-w-7xl` (default). Applies `mx-auto px-4 py-6 md:px-8 md:py-8`. |
| **RecordMetadata** | `record-metadata.tsx` | `Clock` icon | Created/updated audit line. Suppresses "Updated" when within 1s of creation (`:23-25`, `:40`). Fixed style: `text-xs text-muted-foreground`. |
| **AttendanceAreaChart** | `attendance-area-chart.tsx` | hand-rolled **SVG**, no chart library | 369 lines. Fritsch–Carlson monotone cubic spline (`:23-78`). Fixed `viewBox 800×260`. Three overlapping (not stacked) gradient areas sharing a zero baseline. HTML tooltip with `animate-tooltip`. ⚠️ Colors are hardcoded `rgb()` literals (`:98-100`), *not* the `--chart-*` tokens. |
| **AddressAutocomplete** | `address-autocomplete.tsx` | Google Places API + custom listbox | Debounced; full keyboard nav (↑/↓/Enter/Esc, `:126-151`); outside-click close. ⚠️ Takes `className` and applies it raw to the `<input>` (`:186`) — no `cn()`, no default styling, so every caller must restyle it. |
| **ImportParticipantsModal** | `import-participants-modal.tsx` | ⚠️ **hand-rolled overlay**, not `Dialog` | 648 lines. 3-step wizard (`upload` → `review` → `importing`). `fixed inset-0 z-50 … bg-black/50` at `:200`. Drag-and-drop zone (`:355-392`). No focus trap, no Escape handler, no `aria-modal`. |
| **ImportSponsorsModal** | `import-sponsors-modal.tsx` | ⚠️ hand-rolled overlay | 657 lines. Near-identical twin of the above (overlay at `:195`). |
| **TodayCard** | `sessions/session-card.tsx:17-136` | `Badge`, `Link` | Hero card for today's session. `border-2 border-primary/30 bg-primary/5`. Three inline action buttons. ⚠️ Uses raw `bg-emerald-500` / `bg-red-400` / `bg-amber-400` status dots (`:84-92`) and `bg-emerald-600` for the kiosk CTA (`:102`). |
| **SessionCard** | `sessions/session-card.tsx:142-258` | `Badge`, `Link` | Compact row. `rounded-[var(--radius-card)] bg-surface-1`, gold-tinted hover gradient (`:230`), `group/card` chevron nudge (`:240`). |
| **SessionCalendar** | `sessions/session-calendar.tsx` | `.card-elevated`, `date-fns` | Month grid; prev/next/today controls; joins liturgical data by `YYYY-MM-DD`. `grid-cols-7`. |
| **SessionCalendarCell** | `sessions/session-calendar-cell.tsx` | liturgical color map | `aspect-4/3` button. Left liturgical color stripe (`:65`), today pill (`:73`), up to 2 session labels then "+N more", mobile dot fallback (`:123-135`). |
| **SessionDetailModal** | `sessions/session-detail-modal.tsx` | ✅ `Dialog` + `VisuallyHidden` | Correct pattern: `sm:max-w-3xl max-h-[85vh]`, `showCloseButton={false}`, a11y title hidden via `VisuallyHidden.Root` (`:23-25`). |
| **SessionDetailContent** | `sessions/session-detail-content.tsx` | `Badge`, `DatePicker`, `RecordMetadata` | 551 lines. Tabbed details/attendance with lifted save state (`:85-96`). Defines a `statusStyles` record mapping attendance status → Tailwind classes (`:29-53`) — ⚠️ all raw palette colors. |
| **CreateSessionModal** | `sessions/create-session-modal.tsx` | ✅ `Dialog` | Thin `sm:max-w-lg` wrapper over `CreateSessionForm`. |
| **CreateSessionForm** | `sessions/create-session-form.tsx` | `Input`, `Label`, `Select`, `DatePicker`, `Textarea` | The reference example of correct `ui/` primitive usage in this codebase. |
| **UpcomingSessionBanner** | `sessions/upcoming-session-banner.tsx` | `Link` | The most decorated component. Split grid (`sm:grid-cols-[1fr_auto]`, `:38`), gold gradient wash, a hover-glow blob (`:46`), a giant Cormorant countdown numeral (`:52`), and a circular gold kiosk CTA with a 20px glow (`:172`). |

---

## 6. Composition patterns

### 6.1 The `cn()` merge helper

```ts
// src/lib/utils.ts:5-7
export function cn(...inputs: ClassValue[]) {
    return twMerge(clsx(inputs))
}
```

`clsx` flattens conditionals/arrays/objects; `twMerge` then resolves Tailwind conflicts last-wins, so a caller's `className` can always override a component's defaults (`px-2` passed in beats a built-in `px-4`). **Every** `src/components/ui/*` component routes its final class string through `cn()`.

### 6.2 The cva variant pattern

Only two components use cva: `Button` and `Badge`. The shape is:

```ts
// pattern from src/components/ui/badge.tsx:4-25
const badgeVariants = cva(
    "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors",
    {
        variants: {
            variant: {
                default: "border-transparent bg-primary text-primary-foreground",
                secondary: "border-transparent bg-secondary text-secondary-foreground",
                outline: "text-foreground",
            },
        },
        defaultVariants: {
            variant: "default",
        },
    },
)
```

Then the component's props extend `VariantProps<typeof badgeVariants>`, so variant names are type-checked. `buttonVariants` is additionally **exported** so non-button elements can borrow button styling — `Calendar` does this for its nav arrows (`src/components/ui/calendar.tsx:59`, `:64`).

**Note the two call shapes**, both present in this repo:

```tsx
// Button folds className INTO cva (src/components/ui/button.tsx:58)
className={cn(buttonVariants({ variant, size, className }))}

// Badge passes className as a sibling arg (src/components/ui/badge.tsx:33)
className={cn(badgeVariants({ variant }), className)}
```

Both work. The `Badge` form is the more conventional one; prefer it for new components.

### 6.3 `data-slot` convention

Every shadcn component tags its DOM root with a stable `data-slot` attribute:

```tsx
// src/components/ui/input.tsx:9
<input type={type} data-slot="input" … />
```

This enables descendant styling without extra classes — e.g. `Select` targets its own value node with `*:data-[slot=select-value]:line-clamp-1` (`src/components/ui/select.tsx:38`), and `Calendar` neutralizes its own background when nested inside a popover with `[[data-slot=popover-content]_&]:bg-transparent` (`src/components/ui/calendar.tsx:36`). **New `ui/` components must set `data-slot`.**

### 6.4 State-driven styling via data attributes

Rather than conditional class logic in JS, components emit data attributes and style them in CSS/Tailwind:

```tsx
// src/components/ui/button.tsx:55-57
data-slot="button"
data-variant={variant}
data-size={size}
```

```tsx
// src/components/ui/disclosure.tsx:41-43 — read by plain CSS at src/styles.css:433-438
<ChevronDown size={13} className="disclosure-chevron" data-open={open} />
```

Radix supplies `data-state="open|closed"`, `data-side`, `data-disabled`, `data-placeholder` for free; the codebase styles these with `data-[state=open]:…` variants throughout.

### 6.5 React 19 function components (no `forwardRef`)

There is **no `React.forwardRef` anywhere** in `src/components/ui/`. React 19 passes `ref` as an ordinary prop, so the pattern is:

```tsx
function Input({ className, type, ...props }: React.ComponentProps<"input">) {
    return <input type={type} data-slot="input" className={cn("…", className)} {...props} />
}
```

`React.ComponentProps<"input">` / `React.ComponentProps<typeof Primitive.Root>` gives full prop inheritance including `ref`. Follow this; do not reintroduce `forwardRef`.

### 6.6 Radix import style

This project uses the **unified `radix-ui` package**, not `@radix-ui/react-*` scoped packages:

```ts
import { Dialog as DialogPrimitive } from "radix-ui"      // src/components/ui/dialog.tsx:3
import { Select as SelectPrimitive } from "radix-ui"      // src/components/ui/select.tsx:3
import { Slot } from "radix-ui"                            // src/components/ui/button.tsx:3
```

`Sheet` aliases the same `Dialog` primitive as `SheetPrimitive` (`src/components/ui/sheet.tsx:3`).

### 6.7 Domain components use template literals, not `cn()`

Outside `src/components/ui/`, the prevailing pattern is raw template-literal interpolation:

```tsx
// src/components/sessions/session-card.tsx:165
className={`truncate text-base font-semibold … ${isPast ? "text-muted-foreground" : "text-foreground"}`}
```

This works but loses `twMerge` conflict resolution. `cn()` is imported in **zero** files under `src/components/sessions/`.

### 6.8 CSS utility classes as components

Six reusable "component" classes live in plain CSS rather than React, and are applied as bare class names:

| Class | Definition | Usage |
|---|---|---|
| `.card-elevated` | `src/styles.css:210-221` | Standard raised card + hover lift. `src/routes/reports.tsx:323`, `:367`, `src/routes/index.tsx:438` |
| `.card-inset` | `src/styles.css:223-227` | Recessed panel. The de-facto **empty-state** container: `src/routes/participants.tsx:941`, `:962`, `:1054`, `src/routes/sponsors.tsx:842`, `:957` |
| `.card-float` | `src/styles.css:229-233` | Highest elevation. `src/routes/login.tsx:51`, `src/routes/reports.tsx:973` |
| `.card-accent-gold` / `-emerald` / `-blue` | `src/styles.css:235-243` | 3px left stripe |
| `.content-panel` | `src/styles.css:249-279` | The app's scrolling shell. `src/routes/__root.tsx:99` |
| `.bg-textured` | `src/styles.css:282-295` | Three-blob radial-gradient atmosphere. `src/routes/__root.tsx:99` |
| `.row-interactive` | `src/styles.css:298-307` | Hover-fill + press-scale list row |

`.card-elevated` is interaction-aware: it lifts on hover only when the element is an `<a>`, a `<button>`, or carries `.card-interactive` (`src/styles.css:216-221`).

---

## 7. Iconography

**Library:** `lucide-react` (`^0.561.0`), declared as `"iconLibrary": "lucide"` in `components.json:20`.

### 7.1 Two sizing conventions coexist

| Convention | Where | Example |
|---|---|---|
| **`size={N}` numeric prop** | All domain components and routes | `<ChevronRight size={16} />` (`src/components/sessions/session-card.tsx:239`) |
| **`className="size-N"`** | All `src/components/ui/*` (stock shadcn) | `<CheckIcon className="size-4" />` (`src/components/ui/select.tsx:123`) |

`Button` bridges the two: `[&_svg:not([class*='size-'])]:size-4` auto-sizes any unsized child SVG to 16px (`src/components/ui/button.tsx:8`), with `size-3` overrides for the `xs` sizes (`:25`, `:29`).

### 7.2 Size ladder

| Size | Uses | Role |
|---|---|---|
| `size={12}` | 33 | Micro-metadata (`RecordMetadata` clock, inline "Edit" links) |
| `size={14}` | 89 | **Most common.** Dropdown menu items, small buttons, table actions |
| `size={16}` / `size-4` | 68 / 21 | Default button icons, form affordances |
| `size={18}` | 30 | Sidebar utility icons (theme, fullscreen, collapse) |
| `size={20}` | 16 | Primary nav icons (`src/components/Header.tsx:186`, `:310`) |
| `size={22}` | 6 | Kiosk controls (search, grid/list toggle) |
| `size={24}`–`size={36}` | ~40 | Feature icons, empty-state glyphs, kiosk avatars |
| `size={48}` / `size={56}` | 1 each | Kiosk success glyphs (`src/routes/kiosk/$sessionId.tsx:1100`, `:860`) |

### 7.3 Conventions

- Icons in flex rows always get `shrink-0` (`src/components/Header.tsx:222`, `src/components/record-metadata.tsx:44`).
- Icon color is inherited from the parent, or set explicitly with `text-muted-foreground` / `text-muted-foreground/50`.
- `Loader2` + `animate-spin` is the universal loading spinner (`src/routes/login.tsx:97`, `src/routes/kiosk/$sessionId.tsx:191`, `:1057`, `src/components/sessions/session-detail-content.tsx:126`, `:152`).
- `strokeWidth={3}` is used once, on the kiosk success check (`src/routes/kiosk/$sessionId.tsx:860`).
- Nav icon set: `Home`, `Users`, `Heart`, `CalendarDays`, `FileBarChart`, `Settings` (`src/components/Header.tsx:33-40`).

---

## 8. Motion & animation

### 8.1 Easing vocabulary

| Curve | Value | Intent |
|---|---|---|
| `--ease-spring` | `cubic-bezier(0.22, 1, 0.36, 1)` | **House curve.** A fast-out, long-settle ease used for reveals, card lifts, chevrons, sheets. |
| Overshoot | `cubic-bezier(0.34, 1.56, 0.64, 1)` | Bouncy pop-in. Used only where an element should feel *physical*: `pill-in` and `kiosk-check-in`. |
| `ease-out` | — | Exits and one-directional fades |
| `ease-in` | — | `sheet-out` only |
| `cubic-bezier(0.4, 0, 0.2, 1)` | standard material ease | `disclosure-panel` height |
| `linear` | — | `kiosk-countdown` only (a timer must be linear to read as a timer) |

### 8.2 Keyframes defined in `src/styles.css`

| Keyframe | Lines | Driver class | Duration / easing | Intent |
|---|---|---|---|---|
| `fade-up` | `313-322` | `.animate-fade-up` | `0.5s var(--ease-spring) both` | Page-load reveal: `opacity 0→1`, `translateY(12px)→0`. **58 uses** across 15 routes |
| `tooltip-in` | `324-333` | `.animate-tooltip` | `0.15s var(--ease-spring) both` | Fast nudge from `translateX(-4px)`. Sidebar tooltips + chart tooltip |
| `float-up` | `335-344` | `.animate-float-up` | `0.4s var(--ease-spring) both` | Mobile tab bar rising into place from `translateY(20px)` |
| `pill-in` | `363-372` | `.animate-pill-in` | `0.5s cubic-bezier(0.34,1.56,0.64,1) both` | Overshoot pop for filter pills (`scale .85→1`). Used at `routes/participants.tsx:647`, `:660`; `routes/sponsors.tsx:516`, `:529` |
| `pill-out` | `378-387` | `.animate-pill-out` | `0.4s ease-out both` | Pill dismissal (`scale 1→0.8`). Paired with `pill-in` via an `exiting` flag at `routes/participants.tsx:647`, `routes/sponsors.tsx:516` |
| `sort-label-in` | `404-413` | `.sort-label` | `0.25s var(--ease-spring) both` | Sort-label swap on toggle |
| `sheet-in` | `451-460` | `.sheet-slide[data-state=open]` | `0.4s var(--ease-spring) both !important` | Slower, springier slide-in than stock Radix |
| `sheet-out` | `462-471` | `.sheet-slide[data-state=closed]` | `0.3s ease-in both !important` | Faster exit |
| `kiosk-check-in` | `477-481` | `.kiosk-check-in` | `0.6s cubic-bezier(0.34,1.56,0.64,1) forwards` | `scale 0 → 1.2 → 1` overshoot stamp |
| `kiosk-fade-in` | `483-486` | `.kiosk-fade-in` | `0.4s ease-out forwards` | Card/text entrance |
| `kiosk-pulse-ring` | `488-491` | `.kiosk-pulse-ring` | `1.5s ease-out infinite` | Expanding halo, `scale 0.8→2.5`, `opacity 1→0` |
| `kiosk-countdown` | `493-496` | `.kiosk-countdown` | `linear forwards`, **duration injected inline** | Auto-reset progress bar, `width 100%→0%` |
| `area-reveal` | `518-521` | `.area-chart-reveal` | `1.4s var(--ease-spring) 0.2s both` | Chart wipes in left→right via `clip-path: inset(0 100% 0 0)` |
| `dot-pop` | `526-530` | `.hover-dot` | `0.2s var(--ease-spring) both` | SVG `r: 0 → 5 → 3.5` on hover dots |

### 8.3 Stagger utilities

```css
/* src/styles.css:349-353 */
.stagger-1 { animation-delay: 0.05s; }
.stagger-2 { animation-delay: 0.1s; }
.stagger-3 { animation-delay: 0.15s; }
.stagger-4 { animation-delay: 0.2s; }
.stagger-5 { animation-delay: 0.25s; }
```

Paired with `.animate-fade-up` to orchestrate a single cascading page load. Every major route follows the sequence — header (no delay) → first section (`stagger-1`) → second (`stagger-2`) → …:

- `src/routes/index.tsx:266`, `:380`, `:398`, `:460`, `:612`
- `src/routes/reports.tsx:265`, `:280`, `:283`, `:323`, `:521`, `:710`
- `src/routes/sessions.tsx:148`, `:206`, `:222`
- `src/routes/participants.tsx:413`, `:437`, `:466`, `:678`
- `src/routes/login.tsx:40`, `:51`, `:105`

One place overrides the scale with an inline delay: `style={{ animationDelay: "120ms" }}` (`src/routes/index.tsx:460`).

### 8.4 CSS transitions (non-keyframe)

| Pattern | Where | Notes |
|---|---|---|
| `transition-[width] duration-300 ease-out` | `src/components/Header.tsx:99` | Sidebar collapse |
| `transition-[padding-left] duration-300 ease-out` | `src/routes/__root.tsx:88` | Content shell tracking the sidebar |
| `transition-[height] duration-200` | `src/routes/kiosk/$sessionId.tsx:347` | Virtual-keyboard height response |
| `transition-[color,box-shadow]` | `ui/input.tsx:11`, `ui/textarea.tsx:10`, `ui/select.tsx:38` | Deliberately narrow — avoids animating layout |
| `transition-all duration-200` | `src/components/Header.tsx:176` | Nav item state |
| `hover:-translate-y-0.5` | `src/routes/index.tsx:438`, `src/routes/participants.tsx:855` | Card lift |
| `active:scale-[0.97]` / `[0.99]` | throughout the kiosk | Touch press feedback |
| `group-hover:translate-x-0.5` | `src/components/sessions/session-card.tsx:240` | Chevron nudge |
| `group-hover:scale-110` | `src/routes/index.tsx:306`, `kiosk/$sessionId.tsx:424` | Circular CTA grow |
| `.sort-icon` / `.disclosure-chevron` rotate 180° | `src/styles.css:397-402`, `433-438` | `0.35s var(--ease-spring)`, driven by `data-desc` / `data-open` |
| `.disclosure-panel` `grid-template-rows: 0fr → 1fr` | `src/styles.css:422-432` | Height animation without a fixed height. `0.3s cubic-bezier(0.4,0,0.2,1)` |

### 8.5 `tw-animate-css`

Imported at `src/styles.css:5`. It supplies the `animate-in` / `animate-out` / `fade-in-0` / `zoom-in-95` / `slide-in-from-top-2` families that every Radix-based component uses for enter/exit — see `ui/dialog.tsx:62`, `ui/dropdown-menu.tsx:43`, `ui/popover.tsx:31`, `ui/select.tsx:63`, `ui/sheet.tsx:61`.

⚠️ **`animate-shake` at `src/routes/kiosk/$sessionId.tsx:1199` does not exist** — it is not defined in `src/styles.css` and not provided by `tw-animate-css` (verified against the installed package). The incorrect-PIN error state therefore has **no** shake feedback; only the color change to `bg-destructive` fires.

### 8.6 Reduced motion

There is **no `@media (prefers-reduced-motion)` block anywhere.** Continuous animations (notably `kiosk-pulse-ring`, which loops infinitely) run regardless of user preference. This is an accessibility gap.

---

## 9. Layout system

### 9.1 The page shell

The document is a **fixed, non-scrolling viewport** with exactly one scroll container:

```css
/* src/styles.css:191-199 */
html { height: 100%; overflow: hidden; }
body { @apply bg-sidebar-surface text-foreground; height: 100%; overflow: hidden; }
```

Layers, outside-in:

| Layer | Element | Notes |
|---|---|---|
| 1. Chrome | `<body>` → `bg-sidebar-surface` | `#EFEDE8` light / `#1E1E1C` dark. The "desk" the panel sits on. |
| 2. Nav | `Header` (`fixed inset-y-0 left-0 z-50`) | Sits *on* the chrome, transparent — no background of its own. |
| 3. Shell | `ContentShell` (`src/routes/__root.tsx:84-104`) | `fixed inset-0 overflow-hidden`, `padding-left` driven by `--sidebar-pl`. |
| 4. Panel | `.content-panel .bg-textured` | The only `overflow-y: auto` element. Rounded, inset, textured. |
| 5. Content | `PageContainer` → `<main>` | `mx-auto max-w-7xl px-4 py-6 md:px-8 md:py-8` |

### 9.2 Sidebar width coordination

The shell injects a `<style>` tag to publish the sidebar width as a CSS variable, so the padding transition can be pure CSS:

```tsx
// src/routes/__root.tsx:91-98
<style>{`
    @media (min-width: 1024px) {
        :root { --sidebar-pl: ${collapsed ? "60px" : "200px"}; }
    }
    @media (max-width: 1023px) {
        :root { --sidebar-pl: 0px; }
    }
`}</style>
```

The nav itself is inline-styled to the matching width (`src/components/Header.tsx:100`). ⚠️ `60` / `200` are duplicated in two files with no shared constant.

Collapse state lives in `src/lib/sidebar.tsx` — `SidebarProvider` / `useSidebar`, persisted to `localStorage` under `"ocia:sidebar:collapsed"`, **defaulting to collapsed** (`src/lib/sidebar.tsx:16-24`). Note this provider *does* read `localStorage` in the `useState` initializer, unlike `ThemeProvider` — which is an SSR hydration hazard, though the try/catch prevents a hard crash.

### 9.3 Responsive breakpoints

Tailwind defaults, no customization. Actual usage frequency: `md:` 82× · `sm:` 69× · `lg:` 9× · `xl:` 1×.

| Breakpoint | Min-width | What changes |
|---|---|---|
| `sm` | 640px | Card internals go horizontal; `sm:px-5`/`sm:px-6`; dialog widths; calendar cell labels appear (`hidden sm:block`) |
| `md` | 768px | `PageContainer` padding step-up; heading `md:text-4xl`; grid `md:grid-cols-4`; kiosk `md:px-8` |
| **`lg`** | **1024px** | **The primary layout switch.** Sidebar appears (`lg:flex`), mobile tab bar hides (`lg:hidden`), `.content-panel` margins change (`src/styles.css:259-272`) |
| `xl` | 1280px | Effectively unused |

### 9.4 Grid & flex conventions

| Pattern | Example |
|---|---|
| Dashboard tiles | `grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4` (`src/routes/index.tsx:400`) |
| Calendar | `grid grid-cols-7` (`src/components/sessions/session-calendar.tsx:111`, `:123`) |
| Split banner | `grid grid-cols-1 sm:grid-cols-[1fr_auto]` (`…/upcoming-session-banner.tsx:38`) |
| Kiosk auto-fill | `grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3` (`kiosk/$sessionId.tsx:609`) |
| Page header row | `flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between` (`src/routes/sessions.tsx:148`, `participants.tsx:413`) |
| Truncation trio | `min-w-0 flex-1` on the text child + `truncate` + `shrink-0` on siblings |

### 9.5 Max widths

| Value | Source | Use |
|---|---|---|
| `max-w-7xl` (80rem) | `PageContainer` default | All list/dashboard routes |
| `max-w-xl` … `max-w-6xl` | `PageContainer` `maxWidth` prop | Available; rarely exercised |
| `sm:max-w-lg` | `DialogContent` default | Standard modals |
| `sm:max-w-3xl` + `max-h-[85vh]` | `session-detail-modal.tsx:22` | Session detail |
| `max-w-2xl` | import modals | Wizard shells |
| `sm:max-w-sm` | `SheetContent` default | Overridden per-use, e.g. `w-[90vw] sm:w-[80vw] sm:max-w-5xl` (`participants.tsx:1089`) |
| `max-w-sm` / `max-w-md` | kiosk cards, login | Focused single-column surfaces |

### 9.6 Mobile bottom bar clearance

Because the mobile tab bar is `fixed bottom-[14px]`, the shell appends a spacer so content can scroll clear of it:

```tsx
// src/routes/__root.tsx:72
<div className="h-20 lg:hidden" />
```

---

## 10. Kiosk visual language

`src/routes/kiosk/$sessionId.tsx` (1262 lines) is a **separate design surface** with its own rules. It bypasses the app shell entirely — `Header` returns `null` for `/kiosk/*` (`src/components/Header.tsx:83`) and `__root.tsx:67-68` renders the `<Outlet />` without `ContentShell`. It is a full-bleed, unauthenticated (`PUBLIC_ROUTES`, `__root.tsx:107`), touch-first, standing-tablet interface.

### 10.1 Screen state machine

Eight screens, driven by a discriminated union (`kiosk/$sessionId.tsx:29-37`):

`pin-enter` → `list` → `confirm` → (`update-info`) → `success` → back to `list`, plus `walk-in` → `walk-in-success`, and `pin-exit`.

Each non-list screen is a full-viewport `h-dvh` component: `PinOverlay` (`:1137`), `ConfirmScreen` (`:763`), `SuccessScreen` (`:828`), `WalkInScreen` (`:907`), `WalkInSuccessScreen` (`:1072`).

### 10.2 Sizing rules — everything is bigger

| Element | Kiosk | App equivalent |
|---|---|---|
| Search input | `h-14` (56px), `text-lg` (`:443`) | `Input` = `h-9` (36px), `text-sm` |
| Sort / view toggles | `h-14`, `px-5`, `text-base` (`:460`, `:464`) | `Button` default = `h-9`, `text-sm` |
| Primary action button | `py-4 text-lg font-semibold` (`:798`, `:1054`) | `Button` = `h-9 px-4 text-sm` |
| Numpad key | `h-16` (64px), `text-2xl` (`:1222`, `:1238`) | — |
| Grid participant card | `h-44` (176px) fixed (`:626`) | — |
| Grid avatar | `h-[4.5rem] w-[4.5rem]` (72px) (`:641`) | Sidebar avatar `h-10 w-10` |
| List-row avatar | `h-12 w-12` (48px) (`:552`) | — |
| Confirm avatar | `h-28 w-28` (112px), `text-5xl` (`:779`) | — |
| Walk-in CTA circle | `h-14 w-14` (`:424`) | — |
| Borders | `border-2` everywhere | `border` (1px) |
| Radius | `rounded-2xl` (16px) controls, `rounded-3xl` (24px) cards | `rounded-md`/`rounded-lg` |

**Every interactive target is ≥ 44px**, most are 56–72px. `select-none` is applied to every kiosk root (`:347`, `:775`, `:840`, `:959`, `:1084`, `:1177`) to prevent text-selection artifacts on touch drag.

### 10.3 Color language

Three-color semantic system, distinct from the rest of the app:

| Color | Meaning | Examples |
|---|---|---|
| **Gold** (`--color-gold`) | Action / walk-in / unregistered | `bg-gold`, `border-gold/30`, `bg-gold/[0.06]`, `hover:bg-gold-hover` |
| **Emerald** (raw Tailwind) | Success / already checked in | `bg-emerald-50`, `border-emerald-300`, `bg-emerald-500`, `text-emerald-800` |
| **Zinc** (raw Tailwind) | Neutral / not yet checked in | `from-zinc-200 to-zinc-300 text-zinc-600` avatar gradient (`:555`, `:644`) |

Full-screen backgrounds are always vertical gradients washing to `background`:
- Gold context: `bg-gradient-to-b from-gold/5 via-gold/[0.02] to-background` (`:775`, `:959`, `:1177`)
- Success context: `bg-gradient-to-b from-emerald-500/20 via-emerald-500/8 to-background` (`:840`, `:1084`)

⚠️ Emerald/zinc/amber here bypass `--color-success` and the surface tokens entirely, so the kiosk does not respond to theme tokens the way the rest of the app does (though it does carry `dark:` variants).

### 10.4 The success screen — the "moment of delight"

`SuccessScreen` (`kiosk/$sessionId.tsx:828-894`) composes four animations into a single orchestrated beat:

| Layer | Class | Timing | Effect |
|---|---|---|---|
| Card entrance | `.kiosk-fade-in` (`:844`) | `0.4s ease-out` | Card fades up 10px |
| Pulse ring A | `.kiosk-pulse-ring` (`:849`) | `1.5s ease-out infinite` | Halo expands `scale .8→2.5`, fades out |
| Pulse ring B | same + `style={{ animationDelay: "0.5s" }}` (`:854`) | offset ⅓ cycle | Second halo for a continuous ripple |
| Check stamp | `.kiosk-check-in` (`:859`) | `0.6s` overshoot | `scale 0 → 1.2 → 1` — the punch |
| Delayed text | `.kiosk-fade-in` + `animationDelay: "0.3s"`, `opacity: 0` (`:865-868`) | starts after stamp | "Welcome, {name}!" resolves *after* the check lands |
| Countdown bar | `.kiosk-countdown` + `animationDuration: ${autoResetMs}ms` (`:880-885`) | linear, data-driven | Width `100%→0%`; visualizes the auto-reset timer |

The inline `opacity: 0` at `:867` is load-bearing — it hides the text until its delayed animation begins, since `animation-fill-mode: forwards` alone would not cover the delay window.

`WalkInSuccessScreen` (`:1072-1132`) is the same choreography recolored to gold/amber, using `UserPlus` instead of `Check`.

### 10.5 Kiosk-specific interaction affordances

| Feature | Location | Detail |
|---|---|---|
| **Alphabet scrubber** | `:695-754` | A vertical A–Z dial. Uses `document.elementFromPoint()` on `pointerdown`/`pointermove` to support drag-scrubbing (`:697-714`). Letters with no participants collapse into a `h-1 w-1` dot. `w-10 md:w-12`. |
| **Scroll fade** | `:485` | A `h-16` gradient overlay from `background` fades in (`duration-300`) once `scrollTop > 8` (`:175`). Inset `right-10 md:right-12` so it does not cover the scrubber. |
| **Virtual keyboard** | `:348`, `:947-956` | `useVirtualKeyboard()` drives `height: calc(100dvh - ${keyboardHeight}px)`; the walk-in card computes its own overlap and translates up by that amount + 24px. |
| **Auto-reset** | `:155-162` | Success screens return to `list` after `parish.kioskTimeoutMs ?? 5000`. |
| **PIN gate** | `:1137-1262` | 3×4 numpad, `h-5 w-5` dots that `scale-110` on fill; wrong PIN → `bg-destructive` (+ the non-existent `animate-shake`). Demo-cohort hint box at `:1252-1258`. |
| **Letter badges** | `:634` | First card of each alphabetical group gets an absolutely-positioned `h-5 w-5` primary-colored letter chip. |
| **Disabled = done** | `:538`, `:619` | Checked-in participants are `disabled`, preventing double check-in. |
| **Empty search** | `:497-516` | Uses `.card-inset` + a dashed gold walk-in CTA. |

---

## 11. Consistency audit

Opinions live here. Ordered roughly by impact.

### 11.0 Highest-leverage fixes

If only a few things get done, do these — each one collapses a whole class of drift:

| Priority | Fix | Impact |
|---|---|---|
| 1 | **Add a blocking theme script** (A2) | Removes the dark-mode flash on every load. One `<script>` tag. |
| 2 | **Migrate the 9 hand-rolled modals to `Dialog`** (A1) | Restores focus trap, Escape, scroll lock and `aria-modal` to a third of the app's dialogs. |
| 3 | **Replace the 61 inline `fontFamily` styles with the existing `font-heading` class** (C1) | Deletes 64% of all inline styles in the codebase. Mechanical, zero-risk. |
| 4 | **Map emerald+green→`success`, amber+yellow→`warning`, blue→`info`, red+rose→`destructive`** (B0) | Removes ~180 of ~370 raw palette utilities and fixes two same-semantic-different-color splits. |
| 5 | **Consolidate the three liturgical color maps** (B8) | Fixes a real visual bug — the same feast currently renders different colors on different screens. |
| 6 | **Add `text-2xs` / `text-3xs` scale steps** (C3) | Deletes 43 arbitrary `text-[9/10/11px]` values. |
| 7 | **Extract `EmptyState`, `Spinner`, `ConfirmDialog`, `PageHeader`, `Callout`, `StatValue`** (D2, D4, D4b, D5, D5b, D5c) | Collapses ~60 copy-pasted blocks. |
| 8 | **Add focus styles to the ~40 hand-rolled buttons that have none** (A6) | The sidebar is currently invisible to keyboard users. |

### 11.1 Structural / accessibility

| # | Issue | Evidence | Recommendation |
|---|---|---|---|
| A1 | **Nine hand-rolled modals bypass the `Dialog` primitive.** Each is a bare `fixed inset-0 z-50 … bg-black/50` div — no focus trap, no Escape key, no scroll lock, no `role="dialog"`/`aria-modal`, no restore-focus. | `import-participants-modal.tsx:200`, `import-sponsors-modal.tsx:195`, `routes/reports.tsx:963`, `routes/settings/index.tsx:736`, `:938`, `:1338`, `:1998`, `routes/participants/$id.tsx:247`, `routes/sponsors/$id.tsx:214` | Migrate all to `Dialog`/`DialogContent`. `session-detail-modal.tsx` is the reference implementation. Highest-value fix in this list. |
| A2 | **Theme FOUC.** No blocking script sets `.dark` before first paint; the class is applied in a `useEffect`. | `src/lib/theme.tsx:32-40`; absent from `src/routes/__root.tsx:151-177` | Add an inline `<script>` in `<head>` that reads `localStorage["ocia-theme"]` and sets the class synchronously. |
| A3 | **No `prefers-reduced-motion` support**, despite an infinite looping animation on the kiosk. | `src/styles.css` (entire file); `.kiosk-pulse-ring` at `:506-508` | Add a global `@media (prefers-reduced-motion: reduce)` block that neutralizes `animation` and `transition`. |
| A4 | **`animate-shake` is undefined.** Not in `styles.css`, not in `tw-animate-css`. The wrong-PIN shake never fires. | `src/routes/kiosk/$sessionId.tsx:1199` | Define a `shake` keyframe in `styles.css`, or drop the class. |
| A5 | **`SidebarProvider` reads `localStorage` in a `useState` initializer** while `ThemeProvider` correctly defers to an effect — inconsistent SSR handling within the same codebase. | `src/lib/sidebar.tsx:16-24` vs `src/lib/theme.tsx:30-40` | Pick one strategy. Given SSR, move the read into an effect (and accept one frame of default), or add the blocking-script pattern from A2 for both. |
| A6 | **~40 hand-rolled `<button>` elements have no focus style at all** — hover-only. The entire sidebar and mobile tab bar are keyboard-focus-invisible. The global `@apply … outline-ring/50` at `src/styles.css:189` sets a *color* but no `outline-width`/`outline-style`, so it produces no visible indicator. | `Header.tsx:176`, `:217`, `:242`, `:271`, `:303`; `settings/index.tsx:781`, `:970`, `:2016`, `:2023`, `:2055`; `reports.tsx:846`, `:866`, `:888`, `:904`, `:1029`, `:1089`; `participants.tsx:641+`; `sponsors.tsx:506+`; `participants/$id.tsx:268` | Add a shared focus recipe. Cheapest global fix: give the base `*` rule a real `outline-width`/`outline-offset` on `:focus-visible`. |
| A7 | **`focus:` used where `focus-visible:` is the system default**, in three mutually inconsistent ring recipes: `ring-[3px] ring-ring/50` (shadcn), `ring-2 ring-gold/40` (login/auth), `ring-1 ring-gold/30` (session detail). Worst case: the kiosk inputs use `focus:border-gold focus:outline-none`, which *removes* the outline and replaces it only with a border tint. | `routes/login.tsx:72`, `:88`; `routes/auth/callback.tsx:183`, `:200`, `:225`; `kiosk/$sessionId.tsx:988`, `:995`, `:1002`; `sessions/session-detail-content.tsx:382`, `:396`; `ui/calendar.tsx:77` (inconsistent with its `ui/` siblings) | Standardize on one `focus-visible:` recipe. `focus:bg-accent` inside `ui/dropdown-menu.tsx` and `ui/select.tsx` is correct as-is — Radix drives those programmatically. |

### 11.2 Tokens bypassed by raw palette colors

The `--color-success` / `--color-warning` / `--color-info` / `--chart-*` tokens exist precisely for these cases and are largely ignored in status UI.

| # | Issue | Evidence | Recommendation |
|---|---|---|---|
| B0 | **~370 raw Tailwind palette utilities across 21 files bypass the semantic tokens.** Worst offenders: `routes/reports.tsx` (86), `kiosk/$sessionId.tsx` (75), `routes/index.tsx` (40), the two import modals (29 each), `participants/$id.tsx` (24), `lib/liturgical.ts` (24), `sessions/$id.attendance.tsx` (21), `session-detail-content.tsx` (21), `settings/index.tsx` (20). Breakdown: emerald ~59, amber/yellow ~57, red/rose ~32, blue 22, zinc 13, green 12, purple/violet/pink 13. (No `slate`/`gray`/`neutral`/`stone` — good.) | see per-family rows below | Map emerald+green→`success`, amber+yellow→`warning`, blue→`info`, red+rose→`destructive`. This single pass removes roughly half of all occurrences. |
| B0b | **Two different colors for the same semantic.** Success is `emerald-*` in most files but `green-*` in `routes/index.tsx:35`, `:46` and both import modals. "Red" is `rose-500` in `lib/liturgical.ts:24-26` but `red-*` everywhere else. | `routes/index.tsx:35`, `:46`; `import-participants-modal.tsx:437`, `:555`, `:615`; `import-sponsors-modal.tsx:441`, `:561`, `:622`; `lib/liturgical.ts:24-26` | Resolving B0 fixes both splits automatically. |
| B0c | **A 9-color gradient palette hardcoded as hex in a JS constant** — and `#B8960C` in it is `--color-gold` retyped by hand. | `routes/reports.tsx:613-623` | Derive from `--chart-*`, or add explicit gradient tokens. |
| B1 | **Attendance status colors hardcoded to the raw Tailwind palette** in a style map that is **duplicated byte-for-byte in two files**. | `sessions/session-detail-content.tsx:29-53` **and** `routes/sessions/$id.attendance.tsx:22-47` | Hoist to `src/lib/attendance-styles.ts`, then promote to semantic tokens (`--color-present`, `--color-absent`, `--color-excused`). |
| B1b | **Four `bg-red-600 … text-white hover:bg-red-700` destructive buttons** hand-rolled despite `<Button variant="destructive">` existing. | `routes/settings/index.tsx:781`, `:970`, `:2023`, `:2055` | Replace with the `destructive` variant. |
| B2 | **The same status-dot trio is duplicated across three components** with slightly different sizes. | `sessions/session-card.tsx:84-92` (`h-2.5`), `:206-218` (`h-1.5`); `sessions/upcoming-session-banner.tsx:112-124` (`h-1.5`) | Extract an `<AttendanceDots present absent excused size="sm|md" />` component. |
| B3 | **Chart series colors are raw `rgb()` literals**, not `--chart-*`. `rgb(16,185,129)` ≠ `--chart-2` (`#5A7A4A`), so the chart is visually off-system. | `attendance-area-chart.tsx:98-100` | Read from the tokens, or add explicit `--color-attendance-*` tokens and reference them. |
| B4 | **`Badge` `success`/`warning` variants hardcode emerald/amber** instead of the `--color-success`/`--color-warning` tokens defined for exactly this. | `ui/badge.tsx:15-18` | Rewrite as `bg-success/15 text-success` etc. |
| B5 | **Kiosk uses emerald/zinc/amber throughout** rather than surface + success tokens. | `kiosk/$sessionId.tsx:547`, `:554-555`, `:564`, `:628`, `:643-644`, `:657`, `:844`, `:869`, `:1087`, `:1109`, `:1119` | Accept as an intentional sub-brand **or** tokenize. Either way, document the decision — currently it reads as drift. |
| B6 | **`Slider` thumb is `bg-white`** — a light-only value in a themed component. | `ui/slider.tsx:56` | Change to `bg-background`. |
| B7 | **`text-white` on colored fills** rather than a paired foreground token. | `Header.tsx:188`, `:312`; `session-card.tsx:102`; `kiosk/$sessionId.tsx:424`, `:554`, `:798`, `:860`, `:1054`, `:1100`; `upcoming-session-banner.tsx:172` | Introduce `--color-gold-foreground` / `--color-warning-foreground` and use them. |
| B8 | **The liturgical color map is implemented THREE times, with genuinely different colors** — so the same liturgical day renders a different hue depending on which screen you are on. Red is `rose-500` in one and `red-500` in another; green is `emerald-500` vs `green-500`; purple is `violet-500` vs `purple-500`. Keys are uppercase in one, lowercase in another, with a third module doing the normalization. | `src/lib/liturgical.ts:19-52` (`LITURGICAL_COLOR_CSS`, uppercase) · `src/routes/index.tsx:32-51` (`LITURGICAL_COLOR_CLASS` + `LITURGICAL_DOT_CLASS`, lowercase) · `src/hooks/use-liturgical-day.ts:21-29` (`COLOR_MAP` normalizer) | **Real bug, not just drift.** Consolidate into `src/lib/liturgical.ts` as the single source of truth. Liturgical colors are canonically defined, so keeping them outside the semantic token system is fine — but there must be exactly one map. |
| B9 | **Gold glow shadows repeat `rgba(184,150,12,…)`** — the literal for `--color-gold` — in five places at three different blur radii. | `routes/index.tsx:275`, `:278`, `:306`; `kiosk/$sessionId.tsx:424`; `upcoming-session-banner.tsx:172` | Add `--shadow-glow-gold` (and a `-sm` variant) to `styles.css`. |

### 11.3 Typography drift

| # | Issue | Evidence | Recommendation |
|---|---|---|---|
| C1 | **`style={{ fontFamily: "var(--font-heading)" }}` used 61×** while the `font-heading` utility (which exists, generated from `@theme`) is used only 11×. Inline styles cannot be overridden by a class and bloat the DOM. | 61 occurrences across `Header.tsx`, `kiosk/$sessionId.tsx`, `session-card.tsx`, `upcoming-session-banner.tsx`, `session-detail-content.tsx`, `routes/index.tsx`, `routes/reports.tsx`, `routes/sponsors.tsx`, `routes/participants.tsx`, `routes/settings/index.tsx`, `routes/participants/$id.tsx` | Global find-and-replace to the `font-heading` class. Mechanical, low-risk, removes ~61 inline style objects. |
| C2 | **`--font-heading` / `--font-body` declared twice** — once in `:root`, once in `@theme inline`. The `:root` copies are redundant since `@theme` also emits them. | `src/styles.css:22-23` and `:183-184` | Delete the `:root` pair. |
| C3 | **Sub-`text-xs` sizes are all arbitrary values** — `text-[13px]`, `text-[11px]`, `text-[10px]`, `text-[9px]` — with `text-[10px]` alone appearing 28×. | `ui/disclosure.tsx:33`; `Header.tsx:118`, `:146`, `:188`, `:312`, `:317`, `:347`; `session-card.tsx:170`, `:200`, `:204`; `upcoming-session-banner.tsx:57`, `:106`, `:110`, `:134`, `:145`, `:168`; `session-calendar-cell.tsx:73`, `:83`, `:94`, `:110`, `:118`, `:131`; `kiosk/$sessionId.tsx:370`, `:376`, `:420`, `:634`, `:1027` | Add `--text-2xs: 0.6875rem` (11px) and `--text-3xs: 0.625rem` (10px) to `@theme` to generate `text-2xs` / `text-3xs`. |
| C4 | **The all-caps eyebrow label is copy-pasted ~8×**: `text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60`. | `Header.tsx:146`, `:347`; `kiosk/$sessionId.tsx:370`, `:376`; `upcoming-session-banner.tsx:57`; `routes/index.tsx:316` | Extract an `<Eyebrow>` component or a `.text-eyebrow` CSS class. |

### 11.4 Duplicated patterns

| # | Issue | Evidence | Recommendation |
|---|---|---|---|
| D1 | **`SectionHeader` defined three times independently.** | `routes/index.tsx:745-761`, `routes/reports.tsx:1136-1154`, `routes/settings/index.tsx:367` | Move to `src/components/section-header.tsx`; keep the `className` version. |
| D2 | **Three unrelated empty-state treatments, ~16 sites, no shared component.** (a) `.card-inset p-12 text-center` — `participants.tsx:941`, `:962`, `:1054`; `sponsors.tsx:842`, `:957`; `settings/index.tsx:2103`; `kiosk/$sessionId.tsx:497`. (b) A *dashed-border* variant duplicated verbatim — `sessions.tsx:302-314` and `index.tsx:616-628` (identical `border-2 border-dashed border-border/40 px-8 py-12` + `14×14` icon tile, only icon/copy differ). (c) A local `EmptyCard` helper — `settings/index.tsx:2101-2107`, used at `:200`, `:443`, `:854`. Plus one-offs at `sponsors/$id.tsx:524`, `:616`, `:771`; `participants/$id.tsx:1117`, `:2088`; `reports.tsx:354`; `session-detail-content.tsx:133`. | as listed | Pick one treatment, promote to `src/components/empty-state.tsx` with `icon`/`title`/`description`/`action`/`variant` props, adopt everywhere. |
| D3 | **`ImportParticipantsModal` and `ImportSponsorsModal` are 648/657-line near-duplicates** — same wizard, same drop zone, same footer, same step components. | `import-participants-modal.tsx` and `import-sponsors-modal.tsx` in full | Extract a generic `<ImportWizard>` shell parameterized by parser + column config. Largest single duplication in the repo. |
| D4 | **22 `<h1>` elements across four competing type scales, no `PageHeader` component.** (a) `text-3xl … md:text-4xl` — `index.tsx:269`, `participants.tsx:415`, `sponsors.tsx:366`, `sessions.tsx:150`, `reports.tsx:266`, `reports/index.tsx:13`. (b) same **without** `md:` — `participants/$id.tsx:201`, `sponsors/$id.tsx:175`, `sessions/$id.attendance.tsx:148`. (c) `text-2xl …` — `settings/index.tsx:1067`, `:1259`, `:1511`, `:1714`, `:1850`; `participants/new.tsx:110`; `sponsors/new.tsx:59`. (d) `text-3xl font-bold leading-tight` (no tracking) — `login.tsx:44`, `auth/callback.tsx:128`. The surrounding row (`animate-fade-up mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between`) is also copy-pasted. | as listed | Extract `<PageHeader title subtitle actions level="page"\|"sub" />`. `PageContainer` already exists but handles only max-width. |
| D4b | **Stat/metric display repeated with no `Stat` component** — `text-4xl leading-none tracking-tighter … md:text-5xl` + inline `fontFamily` + a `hidden h-6 w-px bg-border sm:block` divider. | `reports.tsx:295-320`, `:523-563`; `index.tsx:500-545` (the `text-6xl … md:text-7xl` variant) | Extract `<StatValue value label size />`. |
| D5 | **48 `animate-spin` occurrences, no shared component, five different visual treatments.** The full-page centered form `<Loader2 className="animate-spin text-muted-foreground" />` alone is copy-pasted 9×. | **Full-page (9×):** `participants.tsx:672`, `sponsors.tsx:541`, `sessions.tsx:169`, `reports.tsx:258`, `participants/$id.tsx:119`, `sponsors/$id.tsx:155`, `sessions/$id.attendance.tsx:114`, `session-detail-content.tsx:126`, `:503` · **inline `size={14}`:** `settings/index.tsx:1089`, `:1282`, `:1533`, `:1737`, `:1873` · **CSS ring spinner (different look):** `routes/__root.tsx:139` · **`LoadingPulse`:** `settings/index.tsx:2092` | Extract `<Spinner size>`; retire the bespoke bordered-div spinner and `LoadingPulse`. |
| D5b | **Destructive confirm dialog duplicated in three variants across five sites** — same icon-circle + title + body + button row. | `participants/$id.tsx:247-270` and `sponsors/$id.tsx:214-236` (identical, `Trash2` variant) · `settings/index.tsx:736-745`, `:938-947`, `:2001-2008` (`AlertTriangle` variant) | Extract `<ConfirmDialog tone title description onConfirm />` built on `Dialog`. Fixes D5b and A1 together. |
| D5c | **Colored callout card duplicated, differing only in hue.** | `reports.tsx:833-868` (amber) and `:875-906` (blue) | Extract a single `<Callout>` with a `tone` prop (`warning` / `info`). |
| D5d | **Filter-pill infrastructure duplicated** — `pillColors` map, the `filterPills` `useMemo`, and the `gridTemplateRows` reveal with a literal `ease-[cubic-bezier(0.25,0.1,0.25,1)]`. | `participants.tsx:200-221`, `:631-635` and `sponsors.tsx:176-181`, `:496-501` | Extract a `<FilterPills>` component. |
| D5e | **Status→variant maps duplicated.** | `participants.tsx:75-81` and `participants/$id.tsx:86-92` (`statusVariant`); `lib/export.ts:550` (`statusColor`) | Hoist to `src/lib/`. |
| D6 | **Sidebar widths `60`/`200` duplicated** across two files with no shared constant. | `routes/__root.tsx:93` and `Header.tsx:100` | Export `SIDEBAR_WIDTH_COLLAPSED` / `SIDEBAR_WIDTH_EXPANDED` from `src/lib/sidebar.tsx`. |
| D7 | **Ad-hoc "button-like" links repeated** — `inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium …` instead of `<Button asChild>`. | `session-card.tsx:102`, `:110`, `:119`, `:127`; `import-participants-modal.tsx:285`, `:298`, `:348`; `routes/login.tsx:94` | Use `<Button asChild><Link …/></Button>` — `asChild` exists on `Button` precisely for this. |

### 11.5 Codebase hygiene

| # | Issue | Evidence | Recommendation |
|---|---|---|---|
| E1 | **Two path aliases for the same target.** `tsconfig.json:9-10` maps both `@/*` and `#/*` to `./src/*`. `components.json:13-19` configures shadcn to emit `#/`, so all 15 `ui/` files use `#/` while all 30 other files use `@/` (197 `@/` imports vs 19 `#/`). | `tsconfig.json:8-11`; `components.json:13-19` | Keep both (shadcn regenerates `#/` on every `add`), but document it — see §12. Alternatively change `components.json` aliases to `@/` and rewrite the 19 imports. |
| E2 | **Indentation split in `src/components/ui/`.** Biome mandates 4-space (`biome.json:20-24`), but 6 of 15 files are unreformatted shadcn CLI output at 2-space. `button.tsx` and `calendar.tsx` are worse — **mixed**, with hand-edited 4-space sections grafted onto 2-space originals, which maximizes diff noise. | **2-space:** `dropdown-menu.tsx` (80 lines), `dialog.tsx` (46), `sheet.tsx` (40), `popover.tsx` (27) · **mixed:** `button.tsx` (13 two / 7 four), `calendar.tsx` (28 / 5) · **4-space (conforming):** `badge.tsx`, `input.tsx`, `label.tsx`, `textarea.tsx`, `select.tsx`, `switch.tsx`, `slider.tsx`, `date-picker.tsx`, `disclosure.tsx`. Everything outside `ui/` is consistently 4-space. | Run `pnpm format` over `src/components/ui/` and re-run after every `shadcn add`. ✅ Separately, **semicolons are clean** — zero violations of `semicolons: "asNeeded"` anywhere in `src/`. |
| E3 | **`--destructive-foreground` is `#9B3B3B` in light mode — identical to `--destructive`.** Any `bg-destructive text-destructive-foreground` pairing would be invisible. In practice components use `text-white` instead, which is why the bug is latent. | `src/styles.css:40` (light) vs `:96` (dark, correctly `#D6D4CE`) | Set light `--destructive-foreground: #FFFFFF`. |
| E4 | **Eight `--sidebar-*` tokens are dead** — the app uses a hand-rolled nav, not shadcn's `Sidebar`. | `src/styles.css:50-57`, `:105-112`, `:157-164` | Delete, or add shadcn `Sidebar` and use them. |
| E5 | **`--radius-pill` is declared but never referenced** (code uses `rounded-full`). | `src/styles.css:74` | Delete. |
| E6 | **`.card-accent-gold` / `-emerald` / `-blue` are entirely unused** — and the effect they encode is hand-rolled as `border-l-[3px]` in 9 places instead. | Defined `src/styles.css:235-243`; hand-rolled at `routes/participants.tsx:779`, `:820`, `:824`, `:828`, `:855`; `routes/sponsors.tsx:659`, `:717`, `:721`, `:739` | Either adopt the classes at those 9 sites or delete them. |
| E6b | **`--color-surface` (`#F5F3EF`) is unused and redundant** — zero `bg-surface`/`text-surface` references, and its value is byte-identical to `--surface-2`. | `src/styles.css:170` vs `:62` | Delete; `bg-surface-2` already covers it. |
| E6c | **`--color-surface-0` and `--color-surface-raised` are registered as Tailwind colors but never used as utilities** — they are only consumed from raw CSS (`.content-panel`, `.bg-textured`, `.card-float`). | `src/styles.css:176`, `:179`; consumed at `:250`, `:283`, `:230` | Harmless, but note it: the utilities exist and are the intended way to reach these surfaces from JSX. |
| E7 | **Two parallel shadow systems.** Custom `--shadow-*` (via `.card-*` and `shadow-[var(--shadow-md)]`) coexists with stock Tailwind `shadow-sm`/`md`/`lg`/`xl` throughout `ui/` and the kiosk. | `styles.css:67-70` vs e.g. `ui/dialog.tsx:62`, `kiosk/$sessionId.tsx:777` | Decide which is canonical. Simplest path: override Tailwind's `--shadow-*` scale in `@theme` so both spellings resolve to the house shadows. |
| E8 | **Radius roles overlap without a rule** — `rounded-lg` (215×), `rounded-xl` (39×), `rounded-2xl` (31×) are used interchangeably for similar containers. | repo-wide | Document: `md`=controls, `lg`=containers, `xl`=nav/emphasis, `2xl`=kiosk-only, `[var(--radius-card)]`=cards. |
| E9 | **`AddressAutocomplete` applies a caller-supplied `className` raw to its `<input>`** with no base styles and no `cn()` — the only `src/components/` input with zero default styling. | `address-autocomplete.tsx:186` | Give it the `Input` base classes via `cn()`, or have it render `<Input>`. |
| E10 | **`cn()` is used in exactly zero files outside `src/components/ui/`.** All 14 importers are `ui/` components. Every domain component and route builds classes with template literals, losing `twMerge` conflict resolution — so a caller-supplied `className` cannot reliably override a base class. | `session-card.tsx:165`, `:230`; `session-calendar-cell.tsx:52-60`, `:71-75`; `Header.tsx:103`, `:176-182`, `:217-220`, `:303-306`; `kiosk/$sessionId.tsx:545-549`, `:626-630`, `:1018-1022`; `address-autocomplete.tsx:199-203` | Adopt `cn()` in any component that accepts a `className` prop, and for any multi-branch conditional class string. |
| E11 | **`ContentShell` injects a `<style>` tag on every render** to publish `--sidebar-pl`. | `routes/__root.tsx:91-98` | Set the variable via `style={{ "--sidebar-pl": … }}` on the element and use a media query in `styles.css`, avoiding a re-injected stylesheet. |
| E12 | **Arbitrary one-off sizing values.** | `Header.tsx:295` (`bottom-[14px] left-[14px] right-[14px]` — off the 4px scale); `kiosk/$sessionId.tsx:641` (`h-[4.5rem] w-[4.5rem]`); `routes/login.tsx:33-35` **duplicated at** `auth/callback.tsx:117-119` (`h-[500px]`/`[600px]`/`[300px]` decorative orbs); `session-calendar-cell.tsx:65` (`w-[3px]`); `session-detail-modal.tsx:22` (`max-h-[85vh]`); `settings/index.tsx:321` (`w-[92vw]`); sheet widths `w-[90vw] sm:w-[80vw]`/`w-[50vw]` duplicated at `participants.tsx:1089` and `sponsors.tsx:993` | Move recurring ones (the 3px stripe, the 14px float inset, the sheet width pair) to tokens or shared constants; leave genuinely decorative one-offs. |
| E14 | **`rounded-[var(--radius-card)]` written out 12×** because no `rounded-card` utility alias exists. | `index.tsx:467`, `:491`, `:616`, `:631`; `participants/$id.tsx:1109`, `:1516`, `:1775`, `:2080`; `sessions.tsx:180`, `:302`; `session-card.tsx:230`; `upcoming-session-banner.tsx:35` | Register `--radius-card` inside `@theme` so `rounded-card` is generated. |
| E15 | **Three different press-scale values for the same interaction.** | `active:scale-[0.97]` ×9 (`kiosk/$sessionId.tsx:511`, `:626`, `:675`, `:798`, `:808`, `:815`, `:1018`, `:1046`, `:1054`), `active:scale-[0.99]` ×2 (`:545`, `:585`), `active:scale-[0.98]` ×1 (`reports.tsx:1169`) | Standardize on one press scale (`0.97` for large touch targets, `0.99` for rows) and document it. |
| E16 | **Two competing easing conventions.** Some files use the token `ease-[var(--ease-spring)]`; two use a hardcoded, *different* curve. | Token: `participants/$id.tsx:1036`, `:1276`, `:1624`; `sponsors/$id.tsx:570` · Literal `ease-[cubic-bezier(0.25,0.1,0.25,1)]`: `participants.tsx:632`, `sponsors.tsx:497` | Replace the literals with `ease-[var(--ease-spring)]`. |
| E17 | **~39 arbitrary gold-opacity values across 7 distinct steps** (`0.02, 0.03, 0.04, 0.06, 0.08, 0.1, 0.14`) written as `bg-gold/[0.0x]`, `from-gold/[0.0x]`, `via-gold/[0.02]`. Several full strings are duplicated verbatim between files. | `index.tsx:469`, `:471` identical to `sessions.tsx:182`, `:184`; also `index.tsx:275`; `kiosk/$sessionId.tsx:511`, `:548`, `:585`, `:629`, `:675`, `:775`, `:959`, `:1177`; `upcoming-session-banner.tsx:43`, `:46`, `:159`; `login.tsx:33`; `auth/callback.tsx:117` | Collapse to 3–4 sanctioned steps, or define `--color-gold-wash-{sm,md,lg}` tokens. |
| E18 | **`ui/disclosure.tsx` is a `ui/` component that never calls `cn()`** and does not accept a `className` — it is the only member of the folder that breaks the convention. `PageContainer` likewise concatenates with a template literal. | `ui/disclosure.tsx` (whole file); `PageContainer.tsx:19` | Bring both in line with the `cn()` + `className` passthrough contract. |
| E19 | **Inline `animationDelay` bypasses the `stagger-*` scale** — in one case on an element that *already* carries `stagger-1`. | `index.tsx:460` (has `stagger-1` **and** `animationDelay: "120ms"`); `settings/index.tsx:301`; `kiosk/$sessionId.tsx:854`, `:867`, `:1096`, `:1107` | The kiosk ones are intentional choreography (see §10.4) — leave them. Fix `index.tsx:460` and `settings/index.tsx:301` to use the scale. |
| E20 | **Inline `boxShadow: "var(--shadow-md)"` where `shadow-md` would do**, plus other trivially-classable inline styles. | `index.tsx:492`, `upcoming-session-banner.tsx:36` (`boxShadow`); `index.tsx:587` (`height: "56px"` → `h-14`); `reports.tsx:974` (`maxHeight: "80vh"`); `ui/disclosure.tsx:59` (`overflow`) | Convert to utilities. Note `reports.tsx:659` sets a color inline and belongs to B0c. |
| E13 | **Google Fonts loaded via render-blocking `@import`** from a third-party origin with no `preconnect`. | `src/styles.css:1` | Self-host with `@font-face`, or at minimum move to `<link rel="preconnect">` + `<link rel="stylesheet">` in `RootDocument`. |

---

## 12. Contribution rules

### 12.1 Adding a shadcn component

```bash
pnpm dlx shadcn@latest add <name>
```

(Per `.cursorrules`. This project uses **pnpm**, not npm.) The CLI reads `components.json` and will:
- write to `src/components/ui/<name>.tsx` (`"ui": "#/components/ui"`),
- import `cn` from `#/lib/utils`,
- use the `new-york` style with the `zinc` base and CSS variables.

**Immediately after adding, do all four:**

1. **Run `pnpm format`** — the CLI emits 2-space indentation; Biome requires 4-space, no semicolons, double quotes (`biome.json:17-33`).
2. **Check for injected tokens.** If the CLI appended new `--*` variables to `src/styles.css`, verify they have a `.dark` counterpart and a `@theme inline` registration.
3. **Replace raw palette colors with tokens.** Stock components sometimes ship `bg-white`, `text-black`, or `emerald-*`. Map them to `bg-background`, `text-foreground`, `text-success`, etc.
4. **Confirm the `data-slot` attribute is present** on the root of every exported part.

### 12.2 Adding a new design token

Editing one place is not enough. All three:

```css
/* 1. src/styles.css — inside :root (light) */
:root {
    --my-token: #B8960C;
}

/* 2. src/styles.css — inside .dark (only if it differs) */
.dark {
    --my-token: #D4AC1E;
}

/* 3. src/styles.css — inside @theme inline (this is what creates the utility) */
@theme inline {
    --color-my-token: var(--my-token);
}
```

Now `bg-my-token`, `text-my-token`, `border-my-token`, and `bg-my-token/40` all work.

**Do not** declare a color directly in `@theme` with a literal value unless it is genuinely theme-invariant. The `--color-gold` family (`src/styles.css:167-173`) does this deliberately; copy that pattern only when you mean it.

### 12.3 Writing a new component

**Conventions checklist:**

- [ ] 4-space indent, **no semicolons**, double quotes (Biome).
- [ ] Function component — **never** `React.forwardRef` (React 19 passes `ref` as a prop).
- [ ] Type props as `React.ComponentProps<"div">` or `React.ComponentProps<typeof Primitive.Root>` and spread `{...props}`.
- [ ] Accept `className` and merge it **last** through `cn()`.
- [ ] Set `data-slot="<kebab-name>"` on the root (required for `ui/`, encouraged elsewhere).
- [ ] Use `cva` only when there are ≥2 real variant axes; otherwise a plain `cn()` is clearer.
- [ ] Use semantic tokens (`bg-card`, `text-muted-foreground`, `border-border`) — **never** `bg-white`, `text-gray-500`, `#hex`, or raw palette classes.
- [ ] `focus-visible:ring-ring/50 focus-visible:ring-[3px]` for focus, not `focus:`.
- [ ] Add `dark:` variants only where a token can't express the difference.
- [ ] Import from `@/…` in `src/components/` and `src/routes/`; `#/…` is what shadcn generates in `src/components/ui/` — leave those alone.

**Minimal reference component:**

```tsx
import type * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const noticeVariants = cva(
    "flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
    {
        variants: {
            tone: {
                info: "border-info/30 bg-info/5 text-info",
                warning: "border-warning/30 bg-warning/5 text-warning",
                danger: "border-destructive/30 bg-destructive/5 text-destructive",
            },
        },
        defaultVariants: {
            tone: "info",
        },
    },
)

function Notice({
    className,
    tone,
    ...props
}: React.ComponentProps<"div"> & VariantProps<typeof noticeVariants>) {
    return (
        <div
            data-slot="notice"
            data-tone={tone}
            className={cn(noticeVariants({ tone }), className)}
            {...props}
        />
    )
}

export { Notice, noticeVariants }
```

### 12.4 Layout rules

- Route components render `<PageContainer>` as their outermost element. Do not add your own `mx-auto max-w-*` — pass `maxWidth` instead.
- **Never** add `overflow-y-auto` or `h-screen` at the route level. `.content-panel` is the app's single scroll container (`src/styles.css:249-258`); a second one will produce nested scrollbars.
- Wrap top-level sections in `animate-fade-up` and assign sequential `stagger-1` … `stagger-5` so the page-load cascade stays coherent.
- Anything `position: fixed` must clear the mobile tab bar (bottom 14px + ~64px tall) and the desktop sidebar (60/200px left).

### 12.5 Modals

Use `Dialog` from `@/components/ui/dialog`. Do **not** hand-roll `fixed inset-0 z-50 bg-black/50` — see audit A1. Reference: `src/components/sessions/session-detail-modal.tsx`.

If the dialog has no visible title, still supply one for screen readers:

```tsx
<VisuallyHidden.Root>
    <DialogTitle>Session Details</DialogTitle>
</VisuallyHidden.Root>
```

### 12.6 Icons

- `lucide-react` only.
- In `src/components/ui/`, size with `className="size-4"`. Everywhere else, use the numeric `size={16}` prop.
- Ladder: 12 (micro) · 14 (menus/small buttons) · 16 (default) · 18 (utility nav) · 20 (primary nav) · 22+ (kiosk/feature).
- Always add `shrink-0` when the icon sits in a flex row next to text.

### 12.7 Motion

- Reach for `--ease-spring` first. Use the overshoot curve `cubic-bezier(0.34, 1.56, 0.64, 1)` only for physical "pop" moments.
- Reveals: 400–500ms. Micro-interactions: 150–250ms. Hovers: 200ms.
- Prefer the existing utility classes (`animate-fade-up`, `animate-tooltip`, `animate-float-up`) over new keyframes.
- New keyframes go in the **Animations** section of `src/styles.css` (from line 309), with a `@keyframes` block plus a `.animate-*` driver class.
- Transition specific properties (`transition-[color,box-shadow]`), not `transition-all`, on anything that affects layout.

### 12.8 Before you commit

```bash
pnpm check      # biome lint + format check
pnpm format     # biome format (write)
pnpm lint       # biome lint
pnpm build      # type-check + bundle
```

Then verify manually: **light mode**, **dark mode**, `lg` and below `lg` (sidebar ↔ tab bar), and — if you touched anything the kiosk renders — the `/kiosk/$sessionId` surface at tablet width.
