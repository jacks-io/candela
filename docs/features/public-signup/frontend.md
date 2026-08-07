# Public OCIA Sign-Up — Frontend Design

**Status:** design only. No code in `src/` has been changed by this document.
**Audience:** the engineer who implements this, and the agents that follow.
**Method:** every claim about the current codebase carries a `path:line` citation. Where the
existing code is wrong, that is stated rather than worked around silently.

**The feature in one paragraph.** A stranger — no account, possibly on a phone, on parish-basement
wifi — arrives at `/join`, fills a short form, and submits an *inquiry*. The inquiry lands in a new
`inquiries` table with `status: "new"`. It does **not** become a participant. A director later opens
a staff-only review queue, reads the inquiry, decides the canonical participant type (catechumen /
candidate / confirmation candidate — a canonical judgement a stranger cannot reliably self-assign),
and approves it into a real `participants` row. Two surfaces, one data flow, one moderation gate.

**Why this feature is architecturally load-bearing.** It is the first surface in this application
that is (a) genuinely public, (b) genuinely indexable, and (c) genuinely written to by an
unauthenticated stranger. Every latent defect the audits catalogue — no error boundaries
([UX-PATTERNS §4.3](../../design/UX-PATTERNS.md)), permissive RLS behind a browser-shipped anon key
([INFRASTRUCTURE R-03](../../architecture/INFRASTRUCTURE.md)), 62 unassociated labels (A1), zero
44px touch targets (A10), a design system with zero importers (§2.3) — becomes a *public* defect
here. So this feature does not merely avoid those problems; it establishes the patterns that fix
them, and §8 names each one with a migration note.

---

## Table of contents

1. [Routing](#1-routing)
2. [SSR, SEO, and what must not ship to the client](#2-ssr-seo-and-what-must-not-ship-to-the-client)
3. [Form architecture](#3-form-architecture)
4. [Draft preservation](#4-draft-preservation)
5. [Data layer](#5-data-layer)
6. [Component inventory](#6-component-inventory)
7. [Error handling and boundaries](#7-error-handling-and-boundaries)
8. [Reusable patterns established](#8-reusable-patterns-established)
9. [Testing hooks](#9-testing-hooks)
10. [Implementation order](#10-implementation-order)

---

## 1. Routing

### 1.1 How the app currently decides what chrome to render

`src/routes/__root.tsx` makes two independent decisions, both by **string prefix matching on the
current path**, and both inside the root component:

```tsx
const isKiosk = currentPath.startsWith("/kiosk")
const isFullscreen = currentPath.startsWith("/login") || currentPath.startsWith("/auth")
```
— `src/routes/__root.tsx:54-55`

```tsx
const PUBLIC_ROUTES = ["/login", "/kiosk", "/auth"]
const isPublic = PUBLIC_ROUTES.some((r) => currentPath.startsWith(r))
```
— `src/routes/__root.tsx:107`, `:115`

Three problems with copying this:

1. **The authorization decision is a string array.** Whether a route is public is decided by
   `Array.prototype.some` over literals at `__root.tsx:107`, not by the route itself. A new route
   is private-by-accident or public-by-accident depending on whether someone remembered to edit a
   const in a different file. For a route that accepts PII from the public internet, "we remembered
   to edit the array" is not an acceptable safety property.
2. **The two lists can drift.** `isFullscreen` (`:55`) and `PUBLIC_ROUTES` (`:107`) are separate
   literals that happen to overlap. Nothing enforces that a chrome-free route is also an
   auth-exempt route, or vice versa.
3. **Prefix matching is greedy.** `startsWith("/join")` would also match a hypothetical
   `/joinery-report`. Today the prefixes are lucky; that is not a design.

### 1.2 The kiosk precedent — what to take and what to reject

`/kiosk/$sessionId` (`src/routes/kiosk/$sessionId.tsx:20`) is the closest existing thing to a
chrome-free, unauthenticated, full-screen surface. It achieves that through **two cooperating
mechanisms in two files**:

| Mechanism | Location | Effect |
|---|---|---|
| Root renders a bare `<Outlet/>` instead of `ContentShell` | `__root.tsx:67-68` | No content panel, no mobile spacer |
| `Header` self-nulls | `src/components/Header.tsx:83` — `if (isKiosk \|\| !user) return null` | No sidebar, no mobile pill |
| Path listed in `PUBLIC_ROUTES` | `__root.tsx:107` | `AuthGuard` does not redirect to `/login` |

**Take:** the shape — a route that opts out of the shell entirely and renders its own full-bleed
layout, with a state machine local to the route (`kiosk:29-37` is the strongest architectural
decision in that file).

**Reject, explicitly:**

- **`Header` self-nulling.** `Header.tsx:83` means the component still *mounts*, still subscribes
  to `useAuth()`, `useSidebar()`, `useTheme()`, and still calls `usePendingCount()`
  (`Header.tsx:166`) — a Supabase query — before deciding to render `null`. That is a query fired
  on a public page. Our public layer must not mount `Header` at all.
- **Reading the database with the anon key from an unauthenticated page.** The kiosk calls
  `useParticipants()`, `useParish()`, `useCohorts()`, `useStages()` (`kiosk:41-52`) from a browser
  holding `VITE_SUPABASE_ANON_KEY` (`src/lib/supabase.ts:5`) against tables whose RLS is
  deliberately permissive (`src/db/setup-rls.ts:12-13`). The kiosk therefore exposes the entire
  parish roster to anyone who opens DevTools on the narthex tablet. **The public sign-up page must
  make zero authenticated-scope reads and zero browser-side writes.** See §2.4.
- **Screens-as-state instead of routes.** `kiosk:29-37` puts eight screens in `useState`, which is
  why the browser Back button bypasses the exit PIN (UX-PATTERNS §7.2 item 4). Our success state is
  a **route** (`/join/thanks`), not a state flag, so Back and refresh behave.

### 1.3 Proposed route structure

A **pathless layout route** — `_public` — that owns the public shell, plus a `/join` segment under
it. Pathless (leading underscore) means the segment does not appear in the URL: the public page
lives at `/join`, not `/_public/join`.

```
src/routes/
    _public.tsx                  ← pathless layout: public shell, no auth, no chrome
    _public/
        join.tsx                 ← GET /join      — the form
        join.thanks.tsx          ← GET /join/thanks — post-submit confirmation
    inquiries.tsx                ← staff layout route + queue list (authed)
    inquiries/
        index.tsx                ← null stub (list lives in the layout — Appendix A rule 1)
        $id.tsx                  ← review sheet child
```

Why a pathless layout and not just two flat routes:

- The public shell (skip-link, minimal header, parish footer, error boundary, `noindex` control) is
  declared **once**, at `_public.tsx`, and every child inherits it. Adding `/join/spanish` or a
  future public event RSVP costs one file, not one more entry in a string array.
- `errorComponent` and `notFoundComponent` are declared once on the layout and cover the whole
  public layer (§7).
- It gives us a single, greppable answer to "what is publicly reachable": `ls src/routes/_public/`.

Why `/join` and not `/signup` or `/ocia/inquiry`: it is short enough to print on a bulletin insert
and read aloud from the ambo, which is how this URL will actually be distributed.

`src/routeTree.gen.ts` is generated by the router plugin from the files under `src/routes/`
([INFRASTRUCTURE §3.2](../../architecture/INFRASTRUCTURE.md)), is excluded from Biome
(`biome.json:15`) and marked read-only in the editor (`.vscode/settings.json:2`). **Create the
files and run `pnpm dev`; never hand-edit the generated tree.**

### 1.4 Replacing prefix matching with declarative shell selection

Rather than adding `"/join"` to `PUBLIC_ROUTES` at `__root.tsx:107` — which perpetuates the defect
— the route declares its own shell via `staticData`, and the root reads it from the matched route
chain. A route is public because *it says so*, in its own file, next to its component.

```ts
// src/lib/route-shell.ts
export type Shell = "app" | "fullscreen" | "kiosk" | "public"

declare module "@tanstack/react-router" {
    interface StaticDataRouteOption {
        shell?: Shell
    }
}

export const SHELL_DEFAULT: Shell = "app"

/** Shells that AuthGuard must not gate. Derived from the shell, never a second list. */
export const UNAUTHENTICATED_SHELLS: ReadonlySet<Shell> = new Set([
    "fullscreen",
    "kiosk",
    "public",
])
```

```tsx
// src/routes/_public.tsx
import { createFileRoute, Outlet } from "@tanstack/react-router"
import { PublicShell } from "@/components/public/public-shell"
import { PublicErrorPage, PublicNotFoundPage } from "@/components/public/public-error-page"

export const Route = createFileRoute("/_public")({
    staticData: { shell: "public" },
    component: PublicLayout,
    errorComponent: PublicErrorPage,
    notFoundComponent: PublicNotFoundPage,
})

function PublicLayout() {
    return (
        <PublicShell>
            <Outlet />
        </PublicShell>
    )
}
```

The root then derives both decisions from one source:

```tsx
// src/routes/__root.tsx — replaces :52-55 and :107,:115
function RootComponent() {
    const matches = useMatches()
    const shell =
        [...matches].reverse().find((m) => m.staticData?.shell)?.staticData.shell ?? SHELL_DEFAULT

    // The public layer renders OUTSIDE AuthProvider, SidebarProvider, AuthGuard and Header.
    // There is no branch inside this subtree that can mount app chrome.
    if (shell === "public") {
        return (
            <ThemeProvider>
                <Outlet />
            </ThemeProvider>
        )
    }

    return (
        <ThemeProvider>
            <AuthProvider>
                <SidebarProvider>
                    <AuthGuard shell={shell}>
                        {shell === "fullscreen" ? (
                            <Outlet />
                        ) : (
                            <>
                                <Header />
                                {shell === "kiosk" ? (
                                    <Outlet />
                                ) : (
                                    <ContentShell>
                                        <Outlet />
                                        <div className="h-20 lg:hidden" />
                                    </ContentShell>
                                )}
                            </>
                        )}
                    </AuthGuard>
                </SidebarProvider>
            </ThemeProvider>
        )
    )
}
```

`AuthGuard` then takes the shell as a prop and drops its own path parsing (`__root.tsx:112-115`):

```tsx
function AuthGuard({ shell, children }: { shell: Shell; children: React.ReactNode }) {
    const isPublic = UNAUTHENTICATED_SHELLS.has(shell)
    // …rest unchanged from __root.tsx:117-148
}
```

### 1.5 The four guarantees, and how each is enforced

The requirement is not "we intend not to leak authenticated data onto the public page". It is a
property that must survive a future contributor who has not read this document.

| # | Guarantee | Enforcement |
|---|---|---|
| G1 | **No app chrome renders on `/join`, even for a logged-in staff member.** | The `shell === "public"` branch returns before `Header` or `ContentShell` are in the tree at all. There is no `if (user)` anywhere in that subtree. Contrast `Header.tsx:83`, which mounts first and nulls second. |
| G2 | **No authenticated identity is readable from the public tree.** | `AuthProvider` is not an ancestor of the public branch, so `useAuth()` throws (or returns the default) rather than silently handing back a `Profile`. Make `useAuth` throw outside its provider — today it would return the context default, which is a quiet failure. |
| G3 | **No authenticated *data* is fetched from the public tree.** | The public tree performs exactly one network call: the submit `createServerFn` (§2.4). It has no `useQuery` at all, so there is no cache to leak and no anon-key read to intercept. |
| G4 | **Nobody can accidentally add a leak later.** | A Biome/`tsc`-adjacent import guard: nothing under `src/routes/_public/**` or `src/components/public/**` may import `@/lib/auth`, `@/lib/supabase`, `@/components/Header`, or anything from `@/hooks/use-*` except `@/hooks/use-draft`. Implement as a test (§9) so it fails CI rather than living in a comment. |

G3 deserves emphasis because it is the one the kiosk gets wrong. The public form needs *no* server
data to render: the participant-type question is not asked (the director derives it — that is the
whole point of the moderation queue), the cohort is resolved server-side at review time, and stages
are irrelevant until approval. **A public page that fetches nothing cannot leak anything.**

### 1.6 Staff-side review queue routing

Mirrors the participants pattern verbatim, which Appendix A rule 1 already names as the house
style (`participants.tsx:82-91`, `:1081-1099`):

- `src/routes/inquiries.tsx` — layout route, `staticData: { shell: "app" }` (or omitted; `app` is
  the default). Renders the queue table **and** an `<Outlet/>` into a Radix `Sheet`.
- `src/routes/inquiries/index.tsx` — `component: () => null` stub, matching
  `participants/index.tsx:4`.
- `src/routes/inquiries/$id.tsx` — the review pane.

Two deliberate improvements over the participants precedent:

1. **Do not use `routeId` string comparison to decide whether the sheet is open.**
   `participants.tsx:86-91`, `sponsors.tsx:79-84` and `sessions.tsx:39-44` all compare
   `m.routeId` to string literals — renaming a route file silently disables the overlay with no
   type error (UX-PATTERNS §1.5 item 7). Use the generated route's `id` constant instead:
   `matches.some((m) => m.routeId === InquiryDetailRoute.id)`, imported from the route module, so
   a rename is a compile error.
2. **Restore the Sheet close button.** `participants.tsx:1090` and `sponsors.tsx:994` pass
   `showCloseButton={false}`, leaving Escape and a ~10vw overlay strip as the only exits — and
   tablets have no Escape key (A23). The inquiry sheet keeps the default close button and supplies
   a real `SheetTitle` derived from the inquirer's name, not a hardcoded `sr-only` string
   (A24, cf. `participants.tsx:1092`).

Add `/inquiries` to the nav array at `Header.tsx:33-40` with a pending-count badge, reusing the
existing badge treatment at `Header.tsx:166`/`:298`.

---

## 2. SSR, SEO, and what must not ship to the client

### 2.1 How rendering works here

There is **no `index.html`** in the repository. The document is produced by `RootDocument`, wired
as `shellComponent` at `src/routes/__root.tsx:48` and defined at `:151-177`, with `<HeadContent/>`
in `<head>` and `<Scripts/>` before `</body>`. Nitro streams it
([INFRASTRUCTURE §4.1](../../architecture/INFRASTRUCTURE.md)).

Consequences for a public page:

- **The first paint is real server-rendered HTML.** Good — a crawler and a slow phone both get
  content without executing React. Preserve this: the `/join` route must render its full form
  markup on the server, which means **no `useEffect`-gated content** and no client-only guards
  around the form itself.
- **No route in the app currently declares a `head`** except the root (`__root.tsx:27`). `/join`
  will be the first, which is exactly what `head` is for.

### 2.2 Route-level head, meta, and Open Graph

```tsx
// src/routes/_public/join.tsx
import { createFileRoute } from "@tanstack/react-router"

const SITE = "https://ocia.saintmichaelparish.org" // read from a build-time constant, not hardcoded twice
const TITLE = "Become Catholic — OCIA Inquiry · Saint Michael Parish"
const DESCRIPTION =
    "Curious about becoming Catholic, completing your sacraments, or just want to ask a question? Tell us a little about yourself and someone from Saint Michael Parish will follow up."

export const Route = createFileRoute("/_public/join")({
    head: () => ({
        meta: [
            { title: TITLE },
            { name: "description", content: DESCRIPTION },
            { name: "robots", content: "index,follow" },
            { property: "og:type", content: "website" },
            { property: "og:title", content: TITLE },
            { property: "og:description", content: DESCRIPTION },
            { property: "og:url", content: `${SITE}/join` },
            { property: "og:image", content: `${SITE}/og/join.png` },
            { property: "og:image:alt", content: "Saint Michael Parish — OCIA inquiry" },
            { property: "og:site_name", content: "Saint Michael Parish" },
            { name: "twitter:card", content: "summary_large_image" },
        ],
        links: [{ rel: "canonical", href: `${SITE}/join` }],
    }),
    component: JoinPage,
})
```

Notes:

- The root `head` hardcodes `{ title: "OCIA Manager — Saint Michael Parish" }` at
  `__root.tsx:37`. A child `head` merges over it, so `/join` gets its own title without touching
  the root. Do **not** delete the root title — it is the fallback for every other route.
- `/join/thanks` declares `{ name: "robots", content: "noindex" }`. A confirmation page has no
  search value and indexing it produces the classic "I searched for the parish and landed on
  someone else's thank-you page" confusion.
- The OG image is a **static asset in `public/og/`**, not a generated image. There is no image
  pipeline in this build and adding one for a single card is not worth it.
- `public/robots.txt` currently reads `Disallow:` — i.e. *allow everything* — on an app serving
  parishioner PII (R-21). This feature is the forcing function to fix it:

```
User-agent: *
Disallow: /
Allow: /join
Allow: /join/
Sitemap: https://ocia.saintmichaelparish.org/sitemap.xml
```

  Note that `robots.txt` is advisory. It is not the access control; §1.5 G1–G4 and server-side
  auth are. It exists so the *authenticated* app stops inviting crawlers, not to protect anything.

### 2.3 SSR hazards this page will be the first to hit

| Hazard | Current state | Required fix |
|---|---|---|
| **Devtools ship to production** | `TanStackDevtools` + both panels are imported and rendered unconditionally at `__root.tsx:1,11,160-171`, as runtime `dependencies` (R-22, INFRASTRUCTURE §2.1) | Gate on `import.meta.env.DEV`. A public marketing-adjacent page must not ship a devtools bundle to a stranger's phone. |
| **Theme FOUC** | `.dark` is applied in a `useEffect` in `src/lib/theme.tsx`, so SSR always emits light and dark-mode users get a full-brightness flash (BACKLOG UX-10) | Emit a tiny blocking inline script in `RootDocument`'s `<head>` that sets the class from `localStorage`/`prefers-color-scheme` before first paint. On an authed dashboard this is annoying; on a first impression it looks broken. |
| **Render-blocking Google Fonts** | `@import url('https://fonts.googleapis.com/…')` is the **first line** of `src/styles.css:1` (A22) | Self-host Cormorant Garamond and Nunito, `font-display: swap`, `<link rel="preload">` the two woff2 files used above the fold. This is a third-party render-blocking request on the app's own stated poor-wifi context, and it is worst on the one page where the visitor has no reason to wait. |
| **Cross-request cache bleed** | `QueryClient` is a module-level singleton (`src/integrations/tanstack-query/root-provider.tsx:4-8,15`); one Node process shares it across all SSR requests (R-13) | Today the blast radius is zero because nothing prefetches on the server. **Therefore: the public route must declare no `loader` and no SSR prefetch** until a per-request client (or `@tanstack/react-router-ssr-query`, installed at `package.json:34` and never imported) lands. This is a hard constraint on this feature, not a nice-to-have — `/join` is the first route likely to see genuine concurrent traffic. |
| **`sessionStorage` in a `useState` initializer** | `use-persisted-state.ts:14-22` reads storage during render | Hydration mismatch risk. See §4.3. |

### 2.4 What must not be in the client bundle

`VITE_SUPABASE_ANON_KEY` is inlined into the browser bundle by design
(`src/lib/supabase.ts:5`, INFRASTRUCTURE §6). It is safe **only if RLS is enforced**, and
`src/db/setup-rls.ts:12-13` says in plain text: *"For development, allow full access via anon key /
TODO: Add proper RLS policies before production."*

**Therefore the public page does not touch the browser Supabase client at all.** The submission is
a `createServerFn`, following the existing pattern at `src/lib/server/invite-team-member.ts:13-14`,
running against `supabaseAdmin`, which is correctly guarded by
`import "@tanstack/react-start/server-only"` (`src/lib/supabase-admin.ts:1`) so the build fails
loudly if it is ever pulled into a client graph.

> ⚠️ **Blocking dependency.** The three existing server functions are *unauthenticated and run as
> service-role* with an explicit `// TODO` where the authorization check belongs
> (`invite-team-member.ts:18-19`, `manage-team-member.ts:19-20`, `:52-53`; R-02, the highest-severity
> finding in the infrastructure audit). Our submit endpoint is *deliberately* unauthenticated — that
> is the feature — but it must therefore be **narrow, rate-limited, and write-only**: it accepts one
> validated shape, inserts one row into `inquiries` with `status: "new"`, and returns
> `{ ok: true }`. It never returns a row id, never reads another table, and never reflects input
> back. Backend design owns the rate limiting and spam mitigation; the frontend contract is
> "opaque boolean out". Do not ship this feature before R-02 is closed on the other three RPCs —
> the public URL is what makes them discoverable.

Explicit do-not-import list for the public route graph:

| Must not appear in the `/join` chunk | Why |
|---|---|
| `@/lib/supabase-admin` and `SUPABASE_SERVICE_ROLE_KEY` | Full RLS bypass. Already guarded; keep it that way. |
| `@/lib/supabase` (the browser client) | G3. If it is not imported, there is no anon-key surface on this page. |
| `@/lib/auth` | Contains three hardcoded accounts with the literal password `"password"`, two of them real staff email addresses (`src/lib/auth.tsx:11-40`, R-04). It is *already* in the app bundle, which is its own emergency; it must not additionally be on the page strangers are invited to. |
| `@/components/address-autocomplete` | Pulls `VITE_GOOGLE_PLACES_API_KEY` (`src/lib/google-places.ts:1`) into the page and its ARIA is invalid (A9). The public form asks for city/state, not a validated street address. |
| `romcal` / `moment` / `moment-recur` | ~CJS + moment, force-prebundled at `vite.config.ts:27`, pulled in by `@/hooks/use-liturgical-day`. No liturgical calendar on this page. |
| `exceljs` | ~1 MB. Already dynamically imported everywhere (`lib/export.ts:25`), so this is just "don't start". |
| `@tanstack/react-table`, `@tanstack/match-sorter-utils` | Queue-side only. |

Verify with a bundle-analysis step, not by inspection. A one-line check — assert the `/join` entry
chunk's module graph excludes those specifiers — belongs in the test suite (§9).

---

## 3. Form architecture

### 3.1 The problem being fixed

Zod is a dependency but is **used only on the server** — `invite-team-member.ts:2`,
`manage-team-member.ts:2`. **No client form in this application validates with a schema**
(UX-PATTERNS §3.2). Client validation today is inline, per-field, and `onSubmit`-only:

```tsx
<form.Field
    name="firstName"
    validators={{ onSubmit: ({ value }) => (!value ? "First name is required" : undefined) }}
>
```
— `participants/new.tsx:156-163`, repeated identically at `:189-196`, `sponsors/new.tsx:110-117`,
`:147-154`, `create-session-form.tsx:52-57`, `:77-82`

Consequences documented in the audit: `onBlur={field.handleBlur}` is wired but no `onBlur`
validator exists so blurring never validates (`participants/new.tsx:178`); email is unvalidated
because `type="email"` sits inside a form that calls `e.preventDefault()` so native constraint
validation never fires (`:101`, `:231-240`); errors are not announced — no `role="alert"`, no
`aria-describedby`, no `aria-invalid` (A12); and there is no error summary, so **a first invalid
field inside a collapsed `Disclosure` produces a submit where nothing visibly happens**
(UX-PATTERNS §3.2). That last one is fatal for this feature specifically, because the optional
section is exactly such a `Disclosure`.

### 3.2 One schema, two consumers

```ts
// src/lib/schemas/inquiry.ts
// Imported by BOTH the client form and the server function. This module must stay free of
// any server-only or browser-only import so it can cross the boundary.
import { z } from "zod"

export const CONTACT_PREFERENCES = ["email", "phone", "either"] as const
export const INQUIRY_INTERESTS = [
    "becoming_catholic",
    "completing_sacraments",
    "returning_to_church",
    "child_or_teen",
    "just_asking",
] as const

const trimmed = z.string().trim()
const optionalText = trimmed.max(500).optional().or(z.literal("")).transform((v) => v || undefined)

/** Required path. Nothing here depends on the optional block. */
const requiredShape = {
    firstName: trimmed.min(1, "Please tell us your first name.").max(100),
    lastName: trimmed.min(1, "Please tell us your last name.").max(100),
    email: trimmed
        .min(1, "We need an email or a phone number so we can reach you.")
        .max(254)
        .email("That doesn't look like an email address — check for a typo."),
    phone: optionalText.pipe(
        z
            .string()
            .regex(/^[\d\s().+-]{7,20}$/, "Use digits, spaces, and () + - only.")
            .optional(),
    ),
    contactPreference: z.enum(CONTACT_PREFERENCES).default("either"),
    interest: z.enum(INQUIRY_INTERESTS, {
        message: "Choose the option that fits best — we'll sort out the details when we talk.",
    }),
}

/** Optional path. Every member is `.optional()`; none can block submit. */
const optionalShape = {
    preferredName: optionalText,
    city: optionalText,
    state: trimmed.length(2).optional().or(z.literal("")).transform((v) => v || undefined),
    baptized: z.enum(["yes", "no", "unsure"]).optional(),
    baptismTradition: optionalText,
    message: trimmed.max(2000).optional().or(z.literal("")).transform((v) => v || undefined),
    referredBy: optionalText,
}

export const inquirySchema = z
    .object({ ...requiredShape, ...optionalShape })
    .refine((v) => Boolean(v.email) || Boolean(v.phone), {
        message: "Give us at least one way to reach you — email or phone.",
        path: ["email"],
    })

export type InquiryInput = z.input<typeof inquirySchema>
export type InquiryPayload = z.output<typeof inquirySchema>

/** Form defaults. Exported so the draft hook and the tests share one source of truth. */
export const INQUIRY_DEFAULTS: InquiryInput = {
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    contactPreference: "either",
    interest: "becoming_catholic",
    preferredName: "",
    city: "",
    state: "",
    baptized: undefined,
    baptismTradition: "",
    message: "",
    referredBy: "",
}
```

Two things this schema deliberately does **not** contain:

- **`type` (catechumen / candidate / confirmation candidate).** The kiosk walk-in form asks a
  stranger to self-classify their canonical status with plain-language hints (`kiosk:901-905`) —
  a genuinely good answer to a hard problem, but still an answer the parish then has to verify. This
  feature moves that decision where it belongs: the director derives it at review, from `interest`
  + `baptized` + `baptismTradition` + the conversation. Do not add a `type` field to the public
  form later; the moderation queue exists precisely so that field can be wrong-free.
- **Anything derived server-side** — `parishId`, `cohortYear`, `currentStageId`, `status`. A
  public payload that carries a `parishId` is a public payload an attacker can retarget.

The server function reuses the identical object:

```ts
// src/lib/server/submit-inquiry.ts
import { createServerFn } from "@tanstack/react-start"
import { inquirySchema } from "@/lib/schemas/inquiry"
import { supabaseAdmin } from "@/lib/supabase-admin"

export const submitInquiry = createServerFn({ method: "POST" })
    .inputValidator(inquirySchema)
    .handler(async ({ data }) => handleSubmitInquiry(data, supabaseAdmin))

/** Exported separately so it is unit-testable without the RPC wrapper (see §9). */
export async function handleSubmitInquiry(data: InquiryPayload, db: SupabaseAdminLike) {
    // …rate limit, honeypot check, insert with status "new", parish resolved server-side
    return { ok: true as const }
}
```

`.inputValidator(zodObject)` is the shape already used at `invite-team-member.ts:14`, so this is
not a new mechanism — it is the existing one, finally shared with the client.

### 3.3 Wiring TanStack Form v1

Zod 4 implements Standard Schema, and TanStack Form v1 consumes Standard Schema validators
directly — no adapter package.

```tsx
// src/components/public/signup-form.tsx (abridged)
import { useForm } from "@tanstack/react-form"
import { useNavigate } from "@tanstack/react-router"
import { INQUIRY_DEFAULTS, inquirySchema } from "@/lib/schemas/inquiry"
import { useSubmitInquiry } from "@/hooks/use-inquiries"
import { useDraft } from "@/hooks/use-draft"

export function SignupForm() {
    const navigate = useNavigate()
    const submit = useSubmitInquiry()
    const draft = useDraft("join", INQUIRY_DEFAULTS)
    const summaryRef = useRef<HTMLDivElement>(null)
    const [optionalOpen, setOptionalOpen] = useState(false)

    const form = useForm({
        defaultValues: draft.value,
        validators: {
            // Blur-then-submit. Not onChange: a stranger typing "j" should not be told
            // their email is invalid before they have finished the local part.
            onBlur: inquirySchema,
            onSubmit: inquirySchema,
        },
        onSubmit: async ({ value }) => {
            await submit.mutateAsync(value)
            draft.clear()
            navigate({ to: "/join/thanks" })
        },
    })

    return (
        <form
            noValidate
            onSubmit={(e) => {
                e.preventDefault()
                e.stopPropagation()
                form.handleSubmit()
            }}
        >
            <form.Subscribe selector={(s) => [s.isSubmitted, s.errorMap] as const}>
                {([isSubmitted]) =>
                    isSubmitted ? (
                        <FormErrorSummary
                            ref={summaryRef}
                            form={form}
                            onRevealSection={() => setOptionalOpen(true)}
                        />
                    ) : null
                }
            </form.Subscribe>

            <form.Field name="firstName">
                {(field) => (
                    <FormField
                        label="First name"
                        required
                        field={field}
                        autoComplete="given-name"
                    />
                )}
            </form.Field>

            {/* …lastName, email, phone, contactPreference (RadioGroup), interest (RadioGroup) */}

            <Disclosure
                label="Anything else you'd like us to know?"
                open={optionalOpen}
                onOpenChange={setOptionalOpen}
                filledCount={countFilled(form.state.values, OPTIONAL_FIELD_NAMES)}
            >
                {/* …preferredName, city, state, baptized, baptismTradition, message, referredBy */}
            </Disclosure>

            <SubmitRow form={form} mutation={submit} />
        </form>
    )
}
```

`FormField` is the single component that makes accessibility structural rather than optional:

```tsx
// src/components/ui/field.tsx  — NEW ui/ primitive
import { useId } from "react"
import type { AnyFieldApi } from "@tanstack/react-form"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

interface FormFieldProps extends Omit<React.ComponentProps<typeof Input>, "id" | "size"> {
    label: string
    field: AnyFieldApi
    required?: boolean
    description?: string
    /** Render a Textarea/Select/RadioGroup instead of an Input. */
    render?: (controlProps: ControlProps) => React.ReactNode
}

export function FormField({
    label,
    field,
    required,
    description,
    render,
    ...inputProps
}: FormFieldProps) {
    const id = useId()
    const errorId = `${id}-error`
    const descriptionId = `${id}-description`

    // Show an error only after the user has left the field or attempted submit —
    // never mid-typing on first entry.
    const showError = field.state.meta.errors.length > 0 && field.state.meta.isTouched
    const message = showError ? String(field.state.meta.errors[0]) : undefined

    const controlProps = {
        id,
        name: field.name,
        value: field.state.value ?? "",
        onChange: (e: React.ChangeEvent<HTMLInputElement>) => field.handleChange(e.target.value),
        onBlur: field.handleBlur,
        "aria-invalid": showError || undefined,
        "aria-describedby":
            [description ? descriptionId : null, message ? errorId : null]
                .filter(Boolean)
                .join(" ") || undefined,
        "aria-required": required || undefined,
        size: "touch" as const,
    }

    return (
        <div className="space-y-1.5">
            <Label htmlFor={id} required={required}>
                {label}
            </Label>
            {description ? (
                <p id={descriptionId} className="text-xs text-muted-foreground">
                    {description}
                </p>
            ) : null}
            {render ? render(controlProps) : <Input {...controlProps} {...inputProps} />}
            {message ? (
                <p id={errorId} role="alert" className="text-xs text-destructive">
                    {message}
                </p>
            ) : null}
        </div>
    )
}
```

What this closes by construction, without any per-site discipline:

- `htmlFor`/`id` association via `useId()` — A1, the single largest a11y defect (62 of 67 labels
  unassociated).
- `aria-invalid` — A12, and it activates the styling that already exists at `input.tsx:13` and
  `textarea.tsx:10` but never reaches the product because nothing imports the primitives (§2.3).
- `aria-describedby` linking message to control — A12.
- `role="alert"` on the message — A12.
- `aria-required` plus a real visual marker, instead of ` *` appended to label *text*
  (`participants/new.tsx:168`) or, worse, inside a placeholder that vanishes on input
  (`kiosk:985`, A13).
- `size="touch"` → 44px, the floor the design system has never had (A10, §6.1).

### 3.4 Error surfacing: three layers

1. **Per-field, below the control**, `role="alert"`, only after touch/submit. (`FormField` above.)
2. **Form-level summary at the top**, rendered only after a failed submit, listing every invalid
   field as a link that focuses that control. This is what makes a collapsed optional section safe:
   `onRevealSection` opens the `Disclosure` before focusing, so the user is never sent to an
   invisible field. UX-PATTERNS §3.2 records "Error summary at top of form: **No**" as a current
   gap; this feature is where it stops being one.
3. **Submit-level banner** for the mutation itself — network failure, rate limit, server error. See
   §7.3.

### 3.5 Submit / pending / error states

The three existing TanStack Form flows get the pending state right (`participants/new.tsx:124-142`)
and the error state completely wrong: a failed `mutateAsync` rejects inside `onSubmit`
(`participants/new.tsx:70-95`), nothing catches it, and **the user sees the spinner stop and
nothing else happen** (UX-PATTERNS §4.2). On an internal admin screen that is bad. On a public form
it means a stranger's only attempt to contact the parish silently evaporates.

```tsx
function SubmitRow({ form, mutation }: { form: AnyFormApi; mutation: SubmitMutation }) {
    return (
        <div className="space-y-3">
            {mutation.isError ? (
                <Alert variant="destructive" role="alert">
                    <AlertTitle>We couldn't send that.</AlertTitle>
                    <AlertDescription>
                        {toPublicMessage(mutation.error)} Your answers are still here — try
                        again, or call the parish office at {PARISH_PHONE}.
                    </AlertDescription>
                    <Button type="submit" variant="outline" size="touch">
                        Try again
                    </Button>
                </Alert>
            ) : null}

            <form.Subscribe selector={(s) => s.isSubmitting}>
                {(isSubmitting) => (
                    <Button type="submit" size="touch" disabled={isSubmitting} className="w-full">
                        {isSubmitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : null}
                        {isSubmitting ? "Sending…" : "Send my information"}
                    </Button>
                )}
            </form.Subscribe>

            <p aria-live="polite" className="sr-only">
                {mutation.isPending ? "Sending your information." : ""}
                {mutation.isError ? "We could not send your information." : ""}
            </p>
        </div>
    )
}
```

Four things being established here that exist nowhere in the app today:

- The mutation rejection is **caught and rendered**, not swallowed.
- The form values **survive the failure** — `mutateAsync` rejecting does not reset the form, and
  the draft (§4) is not cleared until success.
- There is an `aria-live` region. `grep -rn "aria-live" src/` currently returns **zero** (A5).
- `toPublicMessage(error)` maps to human copy. A raw Supabase/Postgres error string must never
  reach a stranger — it leaks schema and reads as a crash.

### 3.6 The optional section

Reuse `ui/disclosure.tsx` — the `N filled` badge at `disclosure.tsx:44-48` is called out in the
audit as the best-in-app pattern and the right answer to "did I lose data in that collapsed
section?" (UX-PATTERNS §2.1, Appendix A rule 8).

Three changes it needs to be safe here (details in §6.2): a controlled `open`/`onOpenChange` pair so
the error summary can reveal it; `aria-controls` + a panel `id` (present `aria-expanded` at
`disclosure.tsx:31`, missing `aria-controls`); and `inert` on the collapsed panel, because the
grid-rows collapse keeps content in the DOM and **tabbable** (`disclosure.tsx:50-65`, A19) — on a
public form that means a keyboard user tabs from "Send" into seven invisible fields.

How it avoids penalising the required path:

- Every optional field is `.optional()` in the schema. The form is submittable with the section
  never opened; there is no state in which the section can block submit.
- The section is **collapsed by default**, so the required path is six controls on one screen.
- The section renders *below* the submit button in DOM order? No — **above it**, closed. Putting
  optional content after the primary action reads as a footer and gets ignored; putting it before,
  collapsed, is one line of text.
- Validation for optional fields runs `onBlur` only, and only for fields the user actually touched.
  An untouched empty optional field is never an error.

---

## 4. Draft preservation

### 4.1 The stake

A logged-in catechist who loses a half-typed note retypes it. A stranger who loses their input
closes the tab and does not come back — this is a one-shot funnel, and it is the only path this
parish has to a person who is quietly wondering whether they can become Catholic. The cost of
losing input is not annoyance; it is the whole feature.

### 4.2 Evaluating `use-persisted-state.ts`

```ts
export function usePersistedState<T>(key: string, defaultValue: T) {
    const storageKey = `ocia:${key}`
    const [state, setState] = useState<T>(() => {
        try {
            const stored = sessionStorage.getItem(storageKey)
            if (stored !== null) return JSON.parse(stored) as T
        } catch { /* noop */ }
        return defaultValue
    })
    // …
    sessionStorage.setItem(storageKey, JSON.stringify(next))
}
```
— `src/hooks/use-persisted-state.ts:8-43`

**Correction to a common assumption: this hook uses `sessionStorage`, not `localStorage`**
(`:16`, `:32`). That is materially better for us, and it is the right default — but the hook is
still the wrong tool here, for five reasons:

| # | Issue | Why it matters for this form |
|---|---|---|
| 1 | **SSR / hydration.** The `useState` initializer reads `sessionStorage` during render (`:14-22`). On the server there is no `sessionStorage`; the `try/catch` at `:18` swallows it and returns the default. On the client the same initializer *does* find a draft — so server HTML and first client render disagree. | `/join` is the app's first SSR-critical route. A hydration mismatch on a public form is a visible flash and a React warning. |
| 2 | **Writes on every keystroke.** `setPersistedState` `JSON.stringify`s and writes synchronously inside the setter (`:31-35`). | ~40 stringify+write cycles per field on a low-end Android. Needs debounce. |
| 3 | **No TTL.** A draft persists for the life of the tab with no expiry concept. | A parish-narthex kiosk browser that is never closed keeps one visitor's half-typed answers available to the next. |
| 4 | **No clear/eviction API.** The return type is `[T, setter]` (`:11`) — there is no `remove`. | We must clear on successful submit and offer the user a Clear control. |
| 5 | **Whole-value persistence.** Whatever you put in state goes to storage. | We need field-level control over *what* gets persisted (see §4.4). |

Also note the namespace collision risk: `ocia:` is a flat prefix (`:12`) shared with list-state
keys like `participants:filters` (`participants.tsx:110-130`). A draft key must not sit in the same
undifferentiated namespace as UI preferences that are safe to keep forever.

**Verdict: do not reuse `usePersistedState` for this. Write `useDraft`, and treat the five fixes
above as the reason.** `usePersistedState` stays exactly right for its current job — list filters,
sort, view mode, page size (Appendix A rule 2).

### 4.3 `useDraft`

```ts
// src/hooks/use-draft.ts
import { useCallback, useEffect, useRef, useState } from "react"

const NAMESPACE = "ocia:draft:"
const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000 // 2 hours
const DEBOUNCE_MS = 400

interface DraftEnvelope<T> {
    v: 1
    savedAt: number
    value: T
}

export interface DraftOptions<T> {
    /** Fields safe to write to disk. Everything else is dropped. Explicit allow-list, never a deny-list. */
    persistKeys: ReadonlyArray<keyof T>
    ttlMs?: number
    /** Injected for tests; defaults to sessionStorage, or a null store when unavailable. */
    storage?: Storage | null
}

export function useDraft<T extends object>(key: string, defaults: T, options: DraftOptions<T>) {
    const { persistKeys, ttlMs = DEFAULT_TTL_MS } = options
    const storageKey = NAMESPACE + key

    // 1. ALWAYS start from defaults, so the server render and the first client render agree.
    const [value, setValue] = useState<T>(defaults)
    const [restoredAt, setRestoredAt] = useState<number | null>(null)
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

    // 2. Rehydrate after mount, never during render.
    useEffect(() => {
        const store = resolveStorage(options.storage)
        if (!store) return
        try {
            const raw = store.getItem(storageKey)
            if (!raw) return
            const envelope = JSON.parse(raw) as DraftEnvelope<Partial<T>>
            if (envelope.v !== 1 || Date.now() - envelope.savedAt > ttlMs) {
                store.removeItem(storageKey)
                return
            }
            setValue((prev) => ({ ...prev, ...pick(envelope.value, persistKeys) }))
            setRestoredAt(envelope.savedAt)
        } catch {
            store.removeItem(storageKey)
        }
    }, [storageKey, ttlMs])

    // 3. Debounced, allow-listed write.
    const save = useCallback(
        (next: T) => {
            setValue(next)
            const store = resolveStorage(options.storage)
            if (!store) return
            if (timer.current) clearTimeout(timer.current)
            timer.current = setTimeout(() => {
                try {
                    const envelope: DraftEnvelope<Partial<T>> = {
                        v: 1,
                        savedAt: Date.now(),
                        value: pick(next, persistKeys),
                    }
                    store.setItem(storageKey, JSON.stringify(envelope))
                } catch {
                    // quota exceeded or storage disabled — degrade silently, never block typing
                }
            }, DEBOUNCE_MS)
        },
        [storageKey, persistKeys],
    )

    const clear = useCallback(() => {
        if (timer.current) clearTimeout(timer.current)
        resolveStorage(options.storage)?.removeItem(storageKey)
        setRestoredAt(null)
    }, [storageKey])

    return { value, save, clear, restoredAt, isRestored: restoredAt !== null }
}
```

Wire it to the form with `form.Subscribe` on `state.values` rather than per-field handlers, so the
draft logic is one subscription and not seven.

### 4.4 Privacy — stated plainly, then handled

**This is sensitive personal data, written to a browser store, on a device that may be shared.**
Say it out loud because the design has to answer it:

- The data includes full name, email, phone, city, and — in the optional block — **baptismal status
  and tradition of origin**. A person's religious history is special-category data under GDPR
  Art. 9 and is the kind of thing people are quiet about precisely because it is theirs to disclose.
- The realistic devices are: the inquirer's own phone (low risk), a family iPad (medium), and a
  parish narthex or library machine (high — the exact "walked away mid-form" scenario the audit
  already flags for the kiosk walk-in form, UX-PATTERNS §7.2 item 5).

The handling:

| Control | Decision |
|---|---|
| **Store** | `sessionStorage`, never `localStorage`. It dies with the tab, which converts "shared machine, next user" from a data-exposure event into a non-event in the common case. Explicitly reject `localStorage`: the marginal recovery benefit (surviving a browser restart) is not worth durable religious-history data on a shared disk. |
| **Allow-list, not deny-list** | `persistKeys` for `/join` is exactly `["firstName", "lastName", "email", "phone", "contactPreference", "interest", "preferredName", "city", "state", "referredBy"]`. **`baptized`, `baptismTradition`, and `message` are never written to disk.** Those are the sensitive answers and the free-text confessional field; losing them on a reload costs a retype, and that is the correct trade. An allow-list means a field added later is non-persistent by default. |
| **TTL** | 2 hours, checked on read, with the key removed on expiry. |
| **Explicit clear** | On successful submit (`draft.clear()` in `onSubmit`), and via a visible control. |
| **Disclosure to the user** | When a draft is restored, render a small, non-modal notice: *"We kept what you'd typed on this device. [Start over]"* — with `restoredAt` formatted as a relative time. Silent restoration on a shared device is worse than no restoration: the next person sees a stranger's name in the box and has no idea why. |
| **No autofill of the sensitive block** | Because those keys are not persisted, they are always blank on restore. That is the intended, visible behaviour, and the restore notice should not claim otherwise. |
| **Storage unavailable** | Private-mode Safari and locked-down enterprise profiles throw on `setItem`. `resolveStorage` returns `null` and every path degrades to plain `useState`. Draft preservation is an enhancement; it must never be able to break typing. |

One more, worth a line in the UI copy: the form itself should say what happens next
("Someone from the parish will reach out within a week — we won't add you to any mailing list").
The kiosk already does the equivalent well — *"A team member will follow up with you"*
(`kiosk:1113`) — and the audit calls that follow-up loop genuinely well designed. Match it.

---

## 5. Data layer

### 5.1 The bug not to repeat

```ts
export function useSponsors(cohortId?: string) {
    return useQuery({ queryKey: ["sponsors", { cohortId }], … })   // reads this
}

export function useCreateSponsor() {
    return useMutation({
        onSuccess: (newSponsor) => {
            queryClient.setQueryData<Sponsor[]>(["sponsors"], (old) => […(old ?? []), newSponsor])
        },                                                          // writes THIS
    })
}
```
— `src/hooks/use-sponsors.ts:7`, `:68-72`

Three failures in six lines (UX-PATTERNS §5.3, BACKLOG DB-3): it runs in `onSuccess` so it is not
optimistic; it writes `["sponsors"]` while the list reads `["sponsors", { cohortId }]`, so the
write lands on a key nothing subscribes to; and because it *replaces* the usual
`invalidateQueries`, the list is never invalidated and a newly created sponsor may never appear.

The root cause is that key shapes are string literals scattered across nine hook files with nothing
relating a writer's key to a reader's key. The fix is a registry plus one rule.

### 5.2 Query-key registry

```ts
// src/lib/query-keys.ts
export const inquiryKeys = {
    all: ["inquiries"] as const,
    lists: () => [...inquiryKeys.all, "list"] as const,
    list: (filters: InquiryListFilters) => [...inquiryKeys.lists(), filters] as const,
    details: () => [...inquiryKeys.all, "detail"] as const,
    detail: (id: string) => [...inquiryKeys.details(), id] as const,
    pendingCount: () => [...inquiryKeys.all, "pending-count"] as const,
} as const

export interface InquiryListFilters {
    status: InquiryStatus | "all"
    search?: string
}
```

Two properties that matter:

1. **Every specific key is spread from a broader one.** `detail(id)` starts with
   `["inquiries", "detail"]` which starts with `["inquiries"]`. So `invalidateQueries({ queryKey:
   inquiryKeys.all })` provably invalidates every inquiry query, including ones added later. That
   is structurally impossible to get wrong; `use-sponsors.ts` got it wrong because the keys had no
   structural relationship.
2. **Filters are the last element.** `list({ status, search })` differs from `lists()` only in the
   tail, so a prefix invalidation reaches every filter combination.

Add sibling namespaces in the same file as they migrate — `participantKeys`, `sponsorKeys`,
`sessionKeys` — so the registry becomes the one place a reviewer can check that writers and readers
agree.

### 5.3 The rule

> **A mutation invalidates by prefix. It may only `setQueryData` on a key that is byte-for-byte the
> key some hook in the same module reads — and even then, it also invalidates the prefix.**

Applied:

```ts
// src/hooks/use-inquiries.ts

/** Public surface. Runs on /join. Imports the server fn, NOT @/lib/supabase. */
export function useSubmitInquiry() {
    return useMutation({
        mutationFn: (input: InquiryInput) => submitInquiry({ data: input }),
        retry: 1,                 // one automatic retry on flaky wifi; the UI owns the rest
        // No invalidation: the public client holds no inquiry cache, by design (§1.5 G3).
    })
}

/** Staff surface. */
export function useInquiries(filters: InquiryListFilters) {
    return useQuery({
        queryKey: inquiryKeys.list(filters),
        queryFn: () => fetchInquiries(filters),
        staleTime: 30_000,        // the global default is 0 (root-provider.tsx:15)
    })
}

export function useInquiry(id: string) {
    return useQuery({
        queryKey: inquiryKeys.detail(id),
        queryFn: () => fetchInquiry(id),
    })
}

export function usePendingInquiryCount() {
    return useQuery({
        queryKey: inquiryKeys.pendingCount(),
        queryFn: fetchPendingInquiryCount,
        staleTime: 30_000,
        refetchInterval: 60_000,  // cf. use-walk-in.ts:55 which polls every 30s
    })
}

/** Approve → create a participant with the director-derived type. */
export function useReviewInquiry() {
    const queryClient = useQueryClient()
    return useMutation({
        mutationFn: (input: ReviewInquiryInput) => reviewInquiry({ data: input }),
        onSuccess: (updated, variables) => {
            // Legal: this is exactly the key useInquiry reads.
            queryClient.setQueryData(inquiryKeys.detail(variables.id), updated)
            // …and still invalidate the prefix, so every list/filter/count refetches.
            queryClient.invalidateQueries({ queryKey: inquiryKeys.all })
            // Approval creates a participant, so that cache is stale too.
            queryClient.invalidateQueries({ queryKey: participantKeys.all })
            queryClient.invalidateQueries({ queryKey: ["pending-count"] })
        },
    })
}
```

`useReviewInquiry` is the one place a `setQueryData` is justified — the review sheet is open on
exactly `inquiryKeys.detail(id)`, and writing it makes the pane update instantly instead of
flickering through a refetch. It is safe because the key is produced by the same factory the reader
uses, and it is belt-and-braces because the prefix invalidation follows regardless.

### 5.4 Optimistic updates: deliberately none

The audit records that there is **no `onMutate`, no `cancelQueries`, no rollback, and no `onError`
anywhere in `src/hooks/`** (UX-PATTERNS §5.2), and that the one thing calling itself optimistic is
the broken sponsor write. Introducing real optimistic updates in this feature would mean writing
the first `onMutate`/rollback pair in the codebase on the surface with the least room for error.
Don't. Queue actions are low-frequency and director-initiated; invalidation is fast enough, and
correct.

The public submit is likewise **not** optimistic. It shows a pending state, waits for the server,
and only then routes to `/join/thanks`. The kiosk shows what the alternative costs: a check-in that
displays "Welcome, {name}!" while the write is lost (UX-PATTERNS §7.10). A stranger must never be
told the parish has their information when it does not.

### 5.5 Review-queue reads

Three queries, one table, all staff-side:

| Hook | Key | Used by |
|---|---|---|
| `useInquiries({ status, search })` | `inquiryKeys.list(filters)` | `/inquiries` table |
| `useInquiry(id)` | `inquiryKeys.detail(id)` | `/inquiries/$id` review sheet |
| `usePendingInquiryCount()` | `inquiryKeys.pendingCount()` | `Header.tsx` nav badge |

Filter state goes in the URL via `validateSearch` on the `/inquiries` route — not `sessionStorage`.
`sessions.tsx:28-30` already shows the app knows how, and UX-PATTERNS P2 asks for exactly this
migration. A director triaging inquiries wants to send a colleague a link to "the four new ones",
which `sessionStorage` cannot do.

---

## 6. Component inventory

### 6.1 The constraint that shapes this section

`ui/button.tsx`, `ui/input.tsx`, `ui/label.tsx`, `ui/textarea.tsx` are imported by **zero**
application files today (UX-PATTERNS §2.3; `ui/button` has 3 importers counting `ui/`-internal
ones). Every input in the product is hand-rolled — 61 raw `<input>` elements across 15 files, with
a duplicated `inputClass` constant at `participants/new.tsx:33-34`, `sponsors/new.tsx:13-14`, and
`participants/$id.tsx:484-485`.

That single fact causes most of the accessibility audit: `focus-visible:ring-[3px]`
(`button.tsx:8`, `input.tsx:12`), `aria-invalid` styling (`input.tsx:13`, `textarea.tsx:10`), and
disabled handling all exist and none of it reaches users. **This feature adopts the primitives.
It does not hand-roll a single input, button, label, or modal.**

### 6.2 Primitives to extend

| File | Add | Why |
|---|---|---|
| `src/components/ui/input.tsx` | A `size` variant via `cva`, mirroring `button.tsx:23-32`: `default: "h-9"`, `sm: "h-8"`, **`touch: "h-11 text-base"`** (44px). Extract the class string at `:11` into the cva base. | Not one variant in the design system reaches 44×44px; the largest is `Button size="lg"` at 40px (UX-PATTERNS §6.1, A10). `text-base` at touch size also stops iOS Safari zooming on focus, which currently reflows the whole form. |
| `src/components/ui/label.tsx` | A `required?: boolean` prop rendering a visible `<span aria-hidden="true">*</span>` **plus** `<span className="sr-only"> (required)</span>`. | Required-ness is currently signalled only by appending ` *` to label text (`participants/new.tsx:168`), with no `required`, no `aria-required`, and no legend (A13). Radix `Label` already handles `htmlFor` correctly at `label.tsx:13` — this is the only gap. |
| `src/components/ui/textarea.tsx` | Same `size` variant; `touch` sets `min-h-24`. | Parity with Input so `FormField` can switch control type without special-casing. |
| `src/components/ui/button.tsx` | `size: { touch: "h-11 px-5 has-[>svg]:px-4", "icon-touch": "size-11" }`. | A10. The public form's primary action and every icon-only control in the review sheet use it. |
| `src/components/ui/disclosure.tsx` | (a) controlled `open`/`onOpenChange` alongside the existing `defaultOpen` (`:15`); (b) `id` on the panel + `aria-controls` on the trigger — `aria-expanded` is already there at `:31`; (c) `inert` on the panel when closed (`:50-59`). | (a) lets the error summary reveal a section before focusing into it; (b) completes the pattern; (c) closes A19 — collapsed content currently stays in the tab order, which on a public form means tabbing from Submit into seven invisible fields. |
| `src/components/ui/badge.tsx` | Render `<span>` instead of `<div>` (`badge.tsx:27-35`). | A29. Needed for the inquiry status badge; a one-line fix while we are there. |

### 6.3 New `ui/` primitives

| Component | Role | Notes |
|---|---|---|
| `ui/field.tsx` — `FormField` | The label/control/description/error unit (§3.3). | **The single highest-leverage component in this document.** It makes A1 and A12 structurally impossible for any form that uses it. |
| `ui/alert.tsx` | `Alert` / `AlertTitle` / `AlertDescription`, variants `default` / `destructive` / `success`, with `role="alert"` on destructive and `role="status"` on success. | There is no banner component in the app. Login hand-rolls one at `login.tsx:53-57`; settings hand-rolls four more. Install via `pnpm dlx shadcn@latest add alert` per `.cursorrules`. |
| `ui/radio-group.tsx` | The `interest` and `contactPreference` questions, and the director's participant-type choice. | Radix gives roving tabindex, arrow keys, and `aria-checked` for free. The kiosk's three-way type choice is hand-rolled pills (`kiosk:901-905`) with none of that. `pnpm dlx shadcn@latest add radio-group`. |
| `ui/form-error-summary.tsx` | Post-submit summary of invalid fields as focus links (§3.4). | Generic over any TanStack Form instance. |
| `ui/query-state.tsx` — `QueryState` | Forces loading / empty / **error** on every query surface (§7.2). | The error branch is a *required* prop, so it cannot be omitted. |
| `ui/confirm-dialog.tsx` — `ConfirmDialog` | Radix `Dialog`-based destructive confirmation. | **Never hand-roll a modal.** Nine `fixed inset-0` overlays exist with no focus trap, no Escape, no `aria-modal`, no focus return (A2, BACKLOG A11Y-5) — beside a correct `ui/dialog.tsx` that only two files import (`dialog.tsx:57-79`). Extracting `ConfirmDialog` here gives the A11Y-5 migration a destination. |

### 6.4 Domain components

**Public (`src/components/public/`)** — no import may reach `@/lib/auth`, `@/lib/supabase`,
`@/components/Header`, or `@/hooks/use-*` other than `use-draft` (§1.5 G4).

| Component | Role |
|---|---|
| `public-shell.tsx` | Skip-link, parish wordmark (not the app `Header`), `<main>` landmark, footer with address/phone/office hours. One `<h1>` per view (A25). |
| `signup-form.tsx` | The form (§3.3). |
| `signup-optional-section.tsx` | The `Disclosure` body — kept separate so the required path is readable in one screen. |
| `signup-draft-notice.tsx` | "We kept what you'd typed on this device. [Start over]" (§4.4). |
| `public-error-page.tsx` | `errorComponent` + `notFoundComponent` for `_public` (§7.1). Human copy, phone number, no stack trace. |
| `contact-preference-field.tsx` | `RadioGroup` wrapper for email/phone/either. |
| `interest-field.tsx` | `RadioGroup` for the five plain-language interest options. This is the field the director reads to derive the canonical type — the copy matters more than the code. |

**Staff (`src/components/inquiries/`)**

| Component | Role |
|---|---|
| `inquiry-queue-table.tsx` | TanStack Table v8; mirror `participants.tsx:400-404` (fuzzy `rankItem` filter) and its multi-select filters. Search must cover **every displayed column** — `sponsors.tsx:351-355` matches on name only while rendering email and phone columns, which reads as broken. |
| `inquiry-review-sheet.tsx` | The `/inquiries/$id` pane. Radix `Sheet`, close button **restored** (A23), real `SheetTitle` from the inquirer's name (A24). |
| `participant-type-selector.tsx` | The canonical derivation UI. `RadioGroup` over `PARTICIPANT_TYPES` (`src/lib/types.ts:61-65`) using `PARTICIPANT_TYPE_LABELS` (`:95-103`), which already carry the disambiguating parentheticals ("Candidate (baptized non-Catholic)"). Shows the inquirer's `interest` + `baptized` answers alongside as evidence, and pre-selects a *suggestion* the director must confirm — never a silent default. |
| `inquiry-status-badge.tsx` | `new` / `contacted` / `approved` / `declined` / `duplicate`, on `ui/badge`. |
| `inquiry-empty-state.tsx` | Full card — icon in a rounded tile, `var(--font-heading)` heading, one sentence, primary action (Appendix A rule 4; model `participants/$id.tsx:1109-1123`). |
| `approve-inquiry-dialog.tsx` | `ConfirmDialog`; names the cascade ("This creates a participant record in the 2026 cohort and marks the inquiry approved") per Appendix A rule 6. |

**Reused as-is:** `ui/sheet`, `ui/dialog`, `ui/select`, `ui/switch`, `ui/dropdown-menu`,
`ui/popover`, `ui/badge`, `PageContainer`, `RecordMetadata`, `Disclosure`.

**Deliberately not reused on the public page:**

- `ui/date-picker.tsx` — it cannot be labelled (`DatePickerProps` is exactly
  `{ value, onChange, className }` at `:14-18`, so `<label htmlFor>` cannot attach), it has no
  year/month dropdowns so a birth year takes hundreds of chevron clicks (`calendar.tsx:22`), it has
  no clear control, and it **throws on malformed stored data** via `format(selected!, "PPP")` at
  `:39`. The public form does not ask for a date at all; if a future revision needs one, fix the
  component first (UX-PATTERNS P2).
- `components/address-autocomplete.tsx` — ships a Google API key to the page and its ARIA is
  invalid (A9). City + state as plain fields is enough for a first contact.

---

## 7. Error handling and boundaries

Baseline: **zero `isError` reads and zero error boundaries app-wide** (BACKLOG UX-1;
`grep -rn "isError" src/` returns nothing). A failed query renders the *empty state* — a director
sees "No participants yet — Get started by adding your first OCIA participant" when the network is
down, which invites re-entry of data that already exists. On the sponsors list it is worse: both
render branches are guarded by `sponsors && sponsors.length …` (`sponsors.tsx:546`, `:956`), so on
error **neither branch renders** and the user gets a toolbar above a void under a header reading
"0 sponsors".

This feature establishes four layers. All four are small; the reason they do not exist is that
nobody has ever had to write the first one.

### 7.1 Route-level `errorComponent` and `notFoundComponent`

No route in the app declares either (`grep` over `src/routes/` finds only `head:` and
`validateSearch`). Declare them on `_public.tsx` and on `inquiries.tsx`, then on `__root.tsx` as
the global backstop.

```tsx
// src/components/public/public-error-page.tsx
import type { ErrorComponentProps } from "@tanstack/react-router"

export function PublicErrorPage({ error, reset }: ErrorComponentProps) {
    // Log for us; show nothing technical to them.
    useEffect(() => {
        reportError(error, { surface: "public-signup" })
    }, [error])

    return (
        <div role="alert" className="mx-auto max-w-md space-y-4 px-6 py-16 text-center">
            <h1 className="font-heading text-3xl">Something went wrong on our end</h1>
            <p className="text-muted-foreground">
                That's our fault, not yours. Please try again — or just call the parish office and
                we'll take your information over the phone.
            </p>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
                <Button size="touch" onClick={reset}>
                    Try again
                </Button>
                <Button size="touch" variant="outline" asChild>
                    <a href={`tel:${PARISH_PHONE_E164}`}>Call {PARISH_PHONE}</a>
                </Button>
            </div>
        </div>
    )
}
```

The public error page has a hard requirement the staff one does not: **an off-ramp that does not
involve the application.** A staff member who hits an error can Slack someone. A stranger cannot,
and if the page fails they are gone. The phone number is the recovery path; `reset` is a bonus.

Corollary rule: `error.message` is never rendered on a public surface. It leaks schema and reads as
a crash. `toPublicMessage(error)` maps known cases (offline, rate-limited, validation) to human
sentences and everything else to one generic apology.

### 7.2 The three-branch query surface

```tsx
// src/components/ui/query-state.tsx
interface QueryStateProps<T> {
    query: UseQueryResult<T>
    /** Required. There is no overload that lets you skip the error branch. */
    error: (error: Error, retry: () => void) => React.ReactNode
    loading: () => React.ReactNode
    empty: () => React.ReactNode
    isEmpty?: (data: T) => boolean
    children: (data: T) => React.ReactNode
}

export function QueryState<T>({ query, error, loading, empty, isEmpty, children }: QueryStateProps<T>) {
    if (query.isPending) return <>{loading()}</>
    if (query.isError) return <>{error(query.error as Error, () => void query.refetch())}</>
    const data = query.data as T
    if (isEmpty ? isEmpty(data) : isEmptyDefault(data)) return <>{empty()}</>
    return <>{children(data)}</>
}
```

The point is the type signature. `error` is a required prop, so "we forgot the error branch" — the
defect on every list route in the app — becomes a compile error rather than a silent misleading
empty state. Appendix A rule 5 already states the rule ("Every empty state needs an error sibling…
*This rule is currently violated everywhere*"); `QueryState` is what makes the rule enforceable.

Order matters: **error is checked before empty.** That inversion is the entire bug class.

### 7.3 Global mutation/query error surface

`new QueryClient()` is constructed with **no options at all**
(`root-provider.tsx:15`) — so `staleTime: 0`, `retry: 3`, and no global error handler.

```ts
// src/integrations/tanstack-query/root-provider.tsx
const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            retry: (failureCount, error) => !isClientError(error) && failureCount < 2,
        },
        mutations: { retry: 0 },
    },
    queryCache: new QueryCache({
        onError: (error, query) => reportError(error, { queryKey: query.queryKey }),
    }),
    mutationCache: new MutationCache({
        onError: (error) => reportError(error),
    }),
})
```

Retrying three times with exponential backoff on a church-basement connection means ~7 seconds of
apparent nothing before a failure is even acknowledged. Two attempts, no retry on 4xx.

> Note: this file also holds the module-level singleton at `:4-8` (R-13). Changing the options does
> not fix that, and this feature does not need it fixed — but do not add SSR prefetching to any
> route until it is (§2.3).

### 7.4 Public-submit error taxonomy

| Case | Detection | What the visitor sees |
|---|---|---|
| Offline / DNS / timeout | `TypeError` from fetch, or `navigator.onLine === false` | "You look like you're offline. Your answers are saved on this device — try again when you're back." Draft **not** cleared. |
| Rate limited | 429 from the server fn | "We've had a lot of submissions in the last minute. Give it thirty seconds and try again." |
| Server error | 5xx | Generic apology + phone number. Logged with a correlation id. |
| Validation rejected server-side | 400 from `.inputValidator` | Should be unreachable — the same schema ran client-side. If it happens, map back onto fields via the Zod issue paths and scroll to the summary. Also log it loudly: it means the two sides diverged. |
| Duplicate detected | 200 with `{ ok: true }` | **Success.** Duplicate handling is a backend concern; never tell a stranger "we already have you" — it is both an information leak and a discouraging thing to read. |

### 7.5 Rollout to the rest of the app

Order chosen by damage-per-hour-of-work:

1. `__root.tsx` — `errorComponent`. Today a render-time throw white-screens the entire app.
2. `root-provider.tsx` — defaults + cache `onError` (§7.3). One file, app-wide effect.
3. `ui/query-state.tsx` + `ui/alert.tsx` land with this feature.
4. **Sponsors list** (`sponsors.tsx:546`, `:956`) — the fail-open blank region. Worst symptom.
5. **Participants list**, then **Dashboard** (`index.tsx:71` destructures `loadingParticipants` and
   never uses it, so the page renders zeros while loading).
6. **Reports** (`reports.tsx:288`, `:312` — a failed query renders "0 sessions / 0% attendance",
   indistinguishable from real zero data — arguably the most dangerous instance, since it is the
   screen decisions get made from).
7. **Settings** — `useStages()` (`settings/index.tsx:105`) has no loading flag and renders the
   *false* empty state "No stages configured" during load.
8. Mutations: add `onError` to the hooks in `src/hooks/`, wired to the alert/live-region surface.

---

## 8. Reusable patterns established

Each of these is introduced by this feature, is small enough to review in one sitting, and has a
named first migration target.

| # | Pattern | Established in | Migration note |
|---|---|---|---|
| **P1** | **Declarative shell selection via `staticData.shell`** — a route's chrome and its auth exemption come from the route, not a string array. | `src/lib/route-shell.ts`, `_public.tsx`, `__root.tsx` | Convert `/login`, `/auth/callback`, `/kiosk/$sessionId` to declare `staticData.shell`, then **delete `PUBLIC_ROUTES` (`__root.tsx:107`) and both `startsWith` checks (`:54-55`)**. Do all four in one commit — a half-migrated state has two sources of truth for an authorization decision. |
| **P2** | **One Zod schema, shared by the client form and `createServerFn().inputValidator()`**, living in `src/lib/schemas/`. | `src/lib/schemas/inquiry.ts` | Move the three existing server-side schemas (`invite-team-member.ts:5-11`, `manage-team-member.ts:7-12`, `:43-45`) into `src/lib/schemas/`, then have the settings invite/edit forms validate against them — closing "invite/edit team member: no validation, malformed address reaches the server" (UX-PATTERNS §3.2). Then `participants/new.tsx:156-163` and `sponsors/new.tsx:110-117`. |
| **P3** | **`FormField` primitive** — label association, `aria-invalid`, `aria-describedby`, `role="alert"`, 44px control, by construction. | `src/components/ui/field.tsx` | **First target: the `Field` component at `settings/index.tsx:2077-2090`.** It renders `<label>` with no `htmlFor` and does not wrap its control, silently unlabelling every input across all five settings panes — one 14-line fix closes 14 of the 62 unassociated labels (A1). Then `participants/new.tsx` (+14), `participants/$id.tsx` (+29). |
| **P4** | **Query-key registry** with prefix-nested factories, plus the rule in §5.3. | `src/lib/query-keys.ts` | **First target: `use-sponsors.ts` — it fixes BACKLOG DB-3 outright.** Replace `setQueryData(["sponsors"], …)` at `:68-72` with `invalidateQueries({ queryKey: sponsorKeys.all })`. Then migrate `use-participants.ts`, whose `["participants"]` prefix invalidation (`:222-240`) refetches the whole roster on a single field edit — a narrower registry makes the over-invalidation visible and fixable. |
| **P5** | **`QueryState` three-branch boundary** with a *required* error branch. | `src/components/ui/query-state.tsx` | Closes BACKLOG UX-1. Rollout order in §7.5. Ban the `data && data.length` guard pattern (`sponsors.tsx:546`) in review — it is the shape that fails open. |
| **P6** | **Route-level `errorComponent` / `notFoundComponent`**, with public surfaces getting a non-app off-ramp. | `_public.tsx`, `inquiries.tsx` | Add to `__root.tsx` first (a throw currently white-screens everything), then every layout route. `notFoundComponent` also fixes the conflated "Sponsor not found." (`sponsors/$id.tsx:160-168`) which today reports network errors, 500s, and RLS denials identically, with no retry and no back link. |
| **P7** | **`ConfirmDialog` on Radix** — no hand-rolled modals, ever. | `src/components/ui/confirm-dialog.tsx` | Closes BACKLOG A11Y-5. Migrate the nine `fixed inset-0` overlays (A2), starting with `settings/index.tsx:1338` (portalled onto `document.body` *above an open Radix Sheet*, so the Sheet's focus scope actively fights it) and `sponsors/$id.tsx:214` (renders inside the Sheet at the same `z-50` as the Sheet). Also stop closing destructive dialogs in `finally` (`settings/index.tsx:570-585`, `:829-841` report success on failure). |
| **P8** | **44px `touch` size variant** across Button / Input / Textarea. | `ui/button.tsx`, `ui/input.tsx`, `ui/textarea.tsx` | Closes A10 for new work. Then add a global `@media (pointer: coarse)` floor so the ~20 existing sub-44px controls improve without 200 edits. Priority instances: `ui/switch.tsx:18` (18px — the control a catechist taps to record that a baptismal certificate is on file) and the pagination controls. |
| **P9** | **Draft persistence with allow-list, TTL, debounce, visible restore notice, and explicit clear.** | `src/hooks/use-draft.ts` | Apply next to the kiosk walk-in form (`kiosk:907-1067`), where an abandoned half-filled form currently persists indefinitely on a shared tablet with no timeout (UX-PATTERNS §7.2 item 5). Note the inverse requirement there: the kiosk needs **eviction**, not preservation. |
| **P10** | **Unauthenticated surfaces write through server functions, never the browser Supabase client.** | `src/lib/server/submit-inquiry.ts` | Migrate the kiosk walk-in, which writes attendance directly via `supabase.from("attendance").insert(...)` (`kiosk:264-268`) — bypassing the query layer *and* using the anon key from an unauthenticated page. Blocked on R-02 (the three existing server fns are unauthenticated service-role endpoints). |
| **P11** | **List/queue filter state in the URL via `validateSearch`**, not `sessionStorage`. | `inquiries.tsx` | Migrate `participants.tsx:110-130` and `sponsors.tsx:92-112`. Fixes the "Page 4 of 2" and "Showing 1–0 of 0" artefacts caused by page index and filters persisting independently (`sponsors.tsx:103-112`, UX-PATTERNS §9). |
| **P12** | **`aria-live` region for async outcomes.** | `SubmitRow`, `QueryState` | The app has **zero** `aria-live` regions (A5). Add a polite region to the app shell and announce mutation outcomes, filter result counts, import completion, and kiosk check-in success. |

---

## 9. Testing hooks

The repository has **zero test files**, and — the part that bites first — **no `vitest.config.*`,
no `test` block in `vite.config.ts`, and no setup file**, while `vitest`, `jsdom`, and Testing
Library are all installed ([INFRASTRUCTURE §8](../../architecture/INFRASTRUCTURE.md), R-07).
`pnpm test` currently exits green having run nothing, which reads as passing.

### 9.1 Prerequisite (one-time, ~20 lines)

```ts
// vite.config.ts — add to the existing config (currently only plugins/build/optimizeDeps/ssr, :12-35)
test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    globals: true,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
},
```

```tsx
// src/test/render.tsx
export function renderWithProviders(ui: React.ReactNode) {
    // A FRESH QueryClient per test. Never getContext() — that returns the module singleton
    // at root-provider.tsx:4-8 and would leak cache between test files.
    const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>)
}
```

### 9.2 Design decisions made *for* testability

These are constraints on the implementation, not afterthoughts:

1. **The schema is a standalone module** (`src/lib/schemas/inquiry.ts`) with no React, no Supabase,
   no `import.meta.env`. It is importable by a plain Node test.
2. **The server-fn handler is an exported plain function**, `handleSubmitInquiry(data, db)`, with
   the `createServerFn` wrapper as a thin call site (§3.2). The RPC machinery is framework code and
   does not need testing; the handler logic does.
3. **The inquiry → participant mapping is a pure function**, extracted out of the mutation:
   `deriveParticipantFromInquiry(inquiry, { type, stageId, cohortYear, parishId })`. This is the
   canonical-judgement logic — the part with actual domain risk — and it must be testable without a
   database. The mutation body becomes three lines.
4. **`useDraft` takes an injectable `storage`** (`DraftOptions.storage`, §4.3), so tests pass a fake
   `Storage` rather than stubbing globals and fighting jsdom.
5. **No inline `Date.now()` / `crypto.randomUUID()`** in testable units — pass a clock/id function
   or accept them as arguments. `useDraft` reads `Date.now()` only in the effect and the debounce,
   both of which tests control with fake timers.
6. **`toPublicMessage(error)` is a pure mapping** from error → copy, so the error taxonomy in §7.4
   is a table test rather than a UI walk.

### 9.3 What to test, in order of value

**Tier 1 — pure, zero mocking, highest value per line**

| Target | Assertions |
|---|---|
| `inquirySchema` | Table-driven: minimum valid payload; missing first name; malformed email; neither email nor phone (the `.refine` at the object level); phone format; over-length message; that every optional field is genuinely optional; that `.transform` turns `""` into `undefined` so empty strings never reach the database as data. |
| `deriveParticipantFromInquiry` | All three `PARTICIPANT_TYPES` map to the right `StageTrack` via `getTrackForType` (`types.ts:91-93`); optional fields absent → `null`, not `""`; status is always `"active"`; nothing from the payload can override `parishId`. |
| `toPublicMessage` | Offline / 429 / 5xx / unknown each produce human copy; **a raw Postgres error string never appears in the output** (assert on a `/relation .* does not exist/` fixture). |
| `inquiryKeys` | Snapshot every factory output. A shape change becomes a failing test — this is exactly the DB-3 class of bug, caught structurally. Plus: assert `inquiryKeys.all` is a prefix of `list()`, `detail()`, and `pendingCount()` outputs. |

**Tier 2 — component, jsdom**

| Target | Assertions |
|---|---|
| `FormField` | Renders `<label for>` matching the control `id`; sets `aria-invalid` only when touched *and* invalid; `aria-describedby` includes the error id when erroring and the description id when described; the message carries `role="alert"`. This one test protects the fix for 62 labels. |
| `QueryState` | All three branches render for the right query state; **error wins over empty** when both could apply; `retry` calls `refetch`. |
| `SignupForm` | (a) submit empty → error summary appears, submit fn **not** called; (b) fill required → submit fn called exactly once with the parsed payload; (c) double-click submit → called once (the kiosk confirm has no such guard, `kiosk:795-801`); (d) mutation rejects → error banner renders **and every entered value is still in the DOM**; (e) mutation resolves → navigates to `/join/thanks` and the draft is cleared. |
| `Disclosure` (extended) | Collapsed panel is `inert` and its inputs are not reachable by Tab; `aria-controls` points at the panel `id`; controlled `open` responds to `onOpenChange`. |
| `useDraft` | Restores an allow-listed field; **does not restore `baptismTradition` / `message` / `baptized`** (the privacy contract, asserted as a test rather than a comment); drops an expired envelope and removes the key; debounces writes under fake timers; degrades to plain state when `storage` is `null`. |

**Tier 3 — architectural guards (cheap, and they are the ones that rot)**

| Target | Assertions |
|---|---|
| Public import boundary (§1.5 G4) | Walk the module graph from `src/routes/_public/**`; assert it never reaches `@/lib/auth`, `@/lib/supabase`, `@/lib/supabase-admin`, `@/components/Header`, `romcal`, or `exceljs`. This is the test that keeps G3 true in twelve months. |
| Shell declaration | Every file under `src/routes/_public/` resolves to `shell === "public"`; no route outside `UNAUTHENTICATED_SHELLS` is reachable without auth. |
| Schema parity | The client form's `defaultValues` keys are exactly `inquirySchema`'s input keys — catches a field added to one side only. |

**Not tested:** Supabase itself, Radix behaviour, the router. Mock the network at the server-fn
boundary (one seam), never at the `fetch` level.

---

## 10. Implementation order

Sequenced so each step is independently reviewable and nothing public ships before its guard rails.

| # | Step | Blocks |
|---|---|---|
| 0 | **Commit the repository.** It has zero commits and all 17 top-level entries are untracked (R-01). Nothing in this document survives a disk failure until this is done. | everything |
| 1 | Vitest config + `src/test/` harness (§9.1) | 4, 6, 9 |
| 2 | `src/lib/schemas/inquiry.ts` + its tests | 5, 7 |
| 3 | Primitive extensions: `touch` sizes, `Label required`, `Disclosure` controlled/`inert`/`aria-controls`, `Badge` → `<span>` (§6.2) | 6 |
| 4 | `ui/field.tsx`, `ui/alert.tsx`, `ui/query-state.tsx`, `ui/form-error-summary.tsx`, `ui/radio-group.tsx` + tests | 6, 7 |
| 5 | `src/lib/query-keys.ts` + `src/hooks/use-inquiries.ts` (§5) | 7, 8 |
| 6 | `useDraft` + tests (§4) | 7 |
| 7 | Routing: `route-shell.ts`, `_public.tsx`, `__root.tsx` refactor, `_public/join.tsx`, `_public/join.thanks.tsx` (§1) | 8 |
| 8 | `submit-inquiry` server fn wired to the form; the public page is now functional end to end | 10 |
| 9 | Error layer: root `errorComponent`, `QueryClient` defaults + cache `onError` (§7.1, §7.3) | 10 |
| 10 | SSR/SEO pass: route `head`, `robots.txt`, OG image, devtools gating, theme FOUC script, self-hosted fonts (§2) | 12 |
| 11 | Staff side: `inquiries.tsx` + `inquiries/$id.tsx`, queue table, review sheet, `participant-type-selector`, `ConfirmDialog` | 12 |
| 12 | **Pre-launch gate** — R-02 (unauthenticated service-role RPCs) and R-03 (permissive RLS) must be closed before `/join` is reachable from the public internet. Publishing the URL is what makes the existing holes discoverable. | launch |
| 13 | Migrations P1–P12 (§8), starting with `settings/index.tsx`'s `Field` (14 labels) and `use-sponsors.ts` (DB-3) | — |

---

## Appendix — citation index

| Claim | Source |
|---|---|
| Three-way shell branch by path prefix | `src/routes/__root.tsx:52-55` |
| `PUBLIC_ROUTES` string array | `src/routes/__root.tsx:107`, `:115` |
| Kiosk renders bare `Outlet`; `Header` self-nulls | `src/routes/__root.tsx:67-68`; `src/components/Header.tsx:83` |
| Kiosk state machine (screens as state, not routes) | `src/routes/kiosk/$sessionId.tsx:29-37` |
| Kiosk reads roster with anon key, unauthenticated | `src/routes/kiosk/$sessionId.tsx:41-52`; `src/lib/supabase.ts:5` |
| Kiosk writes attendance directly, bypassing hooks | `src/routes/kiosk/$sessionId.tsx:264-268` |
| Route tree is generated; never hand-edit | `src/routeTree.gen.ts`; `biome.json:15`; `.vscode/settings.json:2` |
| Shell component / no `index.html` | `src/routes/__root.tsx:48`, `:151-177` |
| Root `head` is the only `head` in the app | `src/routes/__root.tsx:27`, `:37` |
| Devtools mounted unconditionally | `src/routes/__root.tsx:1`, `:11`, `:160-171` |
| Anon key inlined into the browser bundle | `src/lib/supabase.ts:5` |
| Service-role client guarded by `server-only` | `src/lib/supabase-admin.ts:1`, `:6` |
| Unauthenticated service-role RPCs (R-02) | `src/lib/server/invite-team-member.ts:18-19`; `manage-team-member.ts:19-20`, `:52-53` |
| `createServerFn` + Zod `inputValidator` pattern | `src/lib/server/invite-team-member.ts:5-14` |
| Permissive RLS by design | `src/db/setup-rls.ts:12-13` |
| Hardcoded mock credentials, real staff emails | `src/lib/auth.tsx:11-40` |
| `robots.txt` allows full indexing | `public/robots.txt` |
| Google Fonts render-blocking `@import` | `src/styles.css:1` |
| `QueryClient` singleton, no options | `src/integrations/tanstack-query/root-provider.tsx:4-8`, `:15` |
| Inline per-field validators; no schema on any client form | `src/routes/participants/new.tsx:156-163` |
| Unhandled `mutateAsync` rejection on create | `src/routes/participants/new.tsx:70-95` |
| Correct submit/pending pattern to copy | `src/routes/participants/new.tsx:124-142` |
| Hand-rolled `inputClass`, duplicated 3× | `participants/new.tsx:33-34`; `sponsors/new.tsx:13-14`; `participants/$id.tsx:484-485` |
| `ui/input` focus-visible + aria-invalid styling, unused | `src/components/ui/input.tsx:11-13` |
| `ui/textarea` aria-invalid styling, unused | `src/components/ui/textarea.tsx:10` |
| `ui/button` size variants max out at 40px | `src/components/ui/button.tsx:23-32` |
| Radix `Label` handles `htmlFor` | `src/components/ui/label.tsx:13` |
| `Disclosure` has `aria-expanded`, lacks `aria-controls`; panel stays tabbable | `src/components/ui/disclosure.tsx:31`, `:50-65` |
| `Badge` renders a `<div>` | `src/components/ui/badge.tsx:27-35` |
| `usePersistedState` uses sessionStorage; initializer reads during render | `src/hooks/use-persisted-state.ts:12`, `:14-22`, `:32` |
| `useCreateSponsor` writes a key nothing reads (DB-3) | `src/hooks/use-sponsors.ts:7`, `:68-72` |
| Broad `["participants"]` invalidation | `src/hooks/use-participants.ts:222-240` |
| Walk-in poll interval | `src/hooks/use-walk-in.ts:55` |
| Sponsors list fails open to a blank region | `src/routes/sponsors.tsx:546`, `:956` |
| Search matches name only while showing email/phone columns | `src/routes/sponsors.tsx:351-355` |
| Sheet close button removed | `src/routes/sponsors.tsx:994`; `src/routes/participants.tsx:1090` |
| `routeId` string comparison drives overlays | `participants.tsx:86-91`; `sponsors.tsx:79-84`; `sessions.tsx:39-44` |
| `validateSearch` precedent | `src/routes/sessions.tsx:28-30` |
| Unlabelled shared `Field` component (14 fields) | `src/routes/settings/index.tsx:2077-2090` |
| Destructive dialogs close in `finally` / on error | `src/routes/settings/index.tsx:570-585`, `:829-841` |
| Hand-rolled modal portalled over an open Sheet | `src/routes/settings/index.tsx:1338` |
| Participant types, labels, track derivation | `src/lib/types.ts:61-65`, `:91-93`, `:95-103` |
| Participants table shape (approval target) | `src/db/schema.ts:136-183` |
| Kiosk walk-in self-classification hints | `src/routes/kiosk/$sessionId.tsx:901-905` |
| Kiosk follow-up copy | `src/routes/kiosk/$sessionId.tsx:1113` |
| Kiosk confirm has no double-submit guard | `src/routes/kiosk/$sessionId.tsx:795-801` |
| Zero tests, no vitest config, no jsdom environment | [INFRASTRUCTURE §8](../../architecture/INFRASTRUCTURE.md), R-07 |
| Zero `isError` reads, zero error boundaries | [BACKLOG UX-1](../../BACKLOG.md); [UX-PATTERNS §4.3](../../design/UX-PATTERNS.md) |
| Nine hand-rolled modals | [BACKLOG A11Y-5](../../BACKLOG.md); UX-PATTERNS §2.2 |
| 62 of 67 labels unassociated | UX-PATTERNS §8.1 A1 |
| Zero 44px design-system variants | UX-PATTERNS §6.1, A10 |
| Zero `aria-live` regions | UX-PATTERNS §8.1 A5 |
| Theme FOUC | [BACKLOG UX-10](../../BACKLOG.md) |
| House conventions for new code | UX-PATTERNS Appendix A |
