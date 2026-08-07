# Infrastructure & Platform Architecture

**Project:** OCIA Manager — St. Michael's Parish (`st-michael-parish-ocia`)
**Audience:** engineers, AI agents, technically-literate stakeholders
**Method:** every claim below was verified by reading a file in this repository. Citations are `path:line`. Anything not verifiable is called out as unknown rather than guessed.
**Snapshot taken:** working tree as of the current checkout (source files last modified late Feb – early Mar; build artifacts stale).

> **Read this first:** the repository has **zero git commits**. `git log` fails with `fatal: your current branch 'master' does not have any commits yet`, and all 17 top-level entries are untracked (`??`). There is no history, no baseline, and no recovery point for any of the code described in this document. See [Risks & Gaps](#11-risks--gaps) R-01.

---

## 1. Executive Summary

| Dimension | Reality |
|---|---|
| Framework | TanStack Start v1 on Vite 7, React 19 |
| Rendering | SSR shell + client hydration via Nitro; no per-route server data loaders |
| Server layer | Nitro `3.0.1-alpha.2` (pinned exact, **prerelease**) |
| Data | Supabase JS from the browser (PostgREST); Drizzle is schema/migrations/seed only |
| Deploy target | **Ambiguous.** Three competing configurations present; last successful build produced a Nitro `node-server` bundle, not a Netlify or Vercel artifact |
| Tests | Vitest + jsdom + Testing Library installed. **Zero test files exist.** |
| CI | **None.** No `.github/`, no `.gitlab-ci.yml` |
| Version control | **None in practice.** Zero commits |
| Docs accuracy | Substantially stale — see [Documentation Drift](#10-documentation-drift) |

---

## 2. Technology Inventory

Specifiers come from `package.json`; resolved versions come from `pnpm-lock.yaml` (lockfile v9, `pnpm-lock.yaml:1`). Because nearly every dependency uses a caret range and the lockfile was refreshed after the source was written, **resolved versions have drifted far past the declared intent** — most visibly the TanStack Router/Start family, declared `^1.132.0` but resolved to `1.163.2`.

### 2.1 Runtime dependencies

| Package | Specifier | Resolved | Why it is here |
|---|---|---|---|
| `react` / `react-dom` | `^19.2.0` | `19.2.4` | UI runtime (`package.json:48-50`) |
| `@tanstack/react-start` | `^1.132.0` | `1.163.2` | Full-stack framework; supplies the Vite plugin and `createServerFn` (`package.json:35`, used at `src/lib/server/invite-team-member.ts:1`) |
| `@tanstack/react-router` | `^1.132.0` | `1.163.2` | File-based type-safe routing (`src/router.tsx:1`) |
| `@tanstack/router-plugin` | `^1.132.0` | `1.163.2` | Route-tree codegen; pulled in transitively by `tanstackStart()` (`package.json:37`) |
| `@tanstack/react-router-ssr-query` | `^1.131.7` | `1.163.2` | SSR/Query bridge. **Declared but never imported** — no reference anywhere in `src/` |
| `@tanstack/react-query` | `^5.66.5` | `5.90.21` | Server-state cache; every `src/hooks/use-*.ts` is built on it |
| `@tanstack/react-table` | `^8.21.2` | `8.21.3` | Headless tables (participants/sponsors lists) |
| `@tanstack/react-form` | `^1.0.0` | `1.28.3` | Type-safe forms on the `new`/`$id` routes |
| `@tanstack/match-sorter-utils` | `^8.19.4` | `8.19.4` | Fuzzy global filter for tables |
| `@tanstack/react-devtools` + router/query devtools | `^0.7.0` / `^1.132.0` / `^5.84.2` | `0.7.11` / `1.163.2` / `5.91.3` | Devtools panels, mounted unconditionally in `src/routes/__root.tsx:1,11,14`. **Shipped as runtime deps, not devDeps** |
| `nitro` | `3.0.1-alpha.2` (exact) | `3.0.1-alpha.2` | Server/build runtime; registered at `vite.config.ts:10,18`. **Prerelease — see R-03** |
| `@supabase/supabase-js` | `^2.98.0` | `2.98.0` | Both the browser client (`src/lib/supabase.ts:1`) and the service-role admin client (`src/lib/supabase-admin.ts:2`) |
| `drizzle-orm` | `^0.45.0` | `0.45.1` | Schema DSL + type inference (`src/db/schema.ts`, `src/lib/types.ts:13`) |
| `drizzle-kit` | `^0.31.8` | `0.31.9` | Migration generation/push. **Listed as a runtime dependency; it is a build-time tool** (`package.json:41`) |
| `pg` | `^8.16.3` | `8.19.0` | Node Postgres driver used by seed/setup scripts (`src/db/setup-rls.ts:2`) |
| `romcal` | `^1.3.0` | `1.3.0` | Catholic liturgical calendar (`src/lib/liturgical.ts:1`, `src/hooks/use-liturgical-day.ts:2`). CJS, moment-based — the reason for the CommonJS interop config |
| `exceljs` | `^4.4.0` | `4.4.0` | XLSX import/export, dynamically imported (`src/lib/export.ts:25,487`, `src/lib/csv-import.ts:50,386`) |
| `zod` | `^4.1.11` | `4.3.6` | Server-function input validation (`src/lib/server/invite-team-member.ts:2`) |
| `tailwindcss` + `@tailwindcss/vite` | `^4.1.18` | `4.2.1` | Tailwind v4, Vite-plugin mode — no `tailwind.config` file (`components.json:7` sets `"config": ""`) |
| `radix-ui` | `^1.4.3` | `1.4.3` | shadcn/ui primitives (unified package, not per-primitive) |
| `lucide-react` | `^0.561.0` | `0.561.0` | Icons (`components.json:20`) |
| `class-variance-authority`, `clsx`, `tailwind-merge`, `tw-animate-css` | — | `0.7.1`, `2.1.1`, `3.5.0`, `1.4.0` | shadcn/ui class composition (`src/lib/utils.ts`) |
| `date-fns` | `^4.1.0` | `4.1.0` | Date formatting |
| `react-day-picker` | `^9.14.0` | `9.14.0` | Calendar/date inputs |
| `@faker-js/faker` | `^10.0.0` | `10.3.0` | Only consumer is `src/lib/mock-data.ts:1`, which **nothing imports** — dead weight in the runtime dependency tree |

### 2.2 Development dependencies

| Package | Specifier | Resolved | Purpose |
|---|---|---|---|
| `vite` | `^7.1.7` | `7.3.1` | Bundler/dev server |
| `typescript` | `^5.7.2` | `5.9.3` | Types only — `noEmit: true` (`tsconfig.json:19`) |
| `@vitejs/plugin-react` | `^5.0.4` | `5.1.4` | React Fast Refresh / JSX (`vite.config.ts:8,19`) |
| `vite-tsconfig-paths` | `^5.1.4` | `5.1.4` | Resolves `@/*` and `#/*` from tsconfig (`vite.config.ts:3,15`) |
| `@originjs/vite-plugin-commonjs` | `^1.0.3` | `1.0.3` | `esbuildCommonjs` shim for `moment-recur` (`vite.config.ts:4,29`) |
| `@tanstack/devtools-vite` | `^0.3.11` | `0.3.12` | Devtools transport plugin (`vite.config.ts:2,14`) |
| `@biomejs/biome` | `2.2.4` (exact) | `2.2.4` | Lint + format |
| `vitest` | `^3.0.5` | `3.2.4` | Test runner — **no tests, no config file** |
| `jsdom` | `^27.0.0` | `27.4.0` | Intended DOM environment — **never configured** |
| `@testing-library/react` / `dom` | `^16.2.0` / `^10.4.0` | `16.3.2` / `10.4.1` | Intended component testing — **never used** |
| `tsx` | `^4.0.0` | `4.21.0` | Runs the TS DB scripts (`package.json:21`) |
| `dotenv` | `^16.0.0` | `16.6.1` | Loads `.env.local` in Node scripts (`drizzle.config.ts:1,4`) |
| `@types/node`, `@types/pg`, `@types/react`, `@types/react-dom`, `@types/google.maps` | — | `22.19.12`, `8.16.0`, `19.2.14`, `19.2.3`, `3.58.1` | Ambient types; `google.maps` is wired into `tsconfig.json:13` and used at `src/components/address-autocomplete.tsx:37` |

### 2.3 Prerelease / pinning risks

| Package | Concern |
|---|---|
| `nitro@3.0.1-alpha.2` | **Alpha.** Pinned exactly (`package.json:45`), which is the correct mitigation, but the entire server build, the `.output/` format, and all deployment presets depend on an alpha. Nitro 3 is the substrate for TanStack Start's server layer here — a breaking alpha-to-alpha change would break the build with no test suite to catch it. |
| `@tanstack/*` `^1.132.0 → 1.163.2` | 31 minor versions of drift against source last edited in early March. TanStack Router/Start iterate quickly; API shifts (`inputValidator`, `shellComponent`) have occurred in this range. A fresh `pnpm install` without the lockfile could resolve differently again. |
| `zod ^4.1.11 → 4.3.6` | Zod v4 is itself recent; the caret allows further minor drift into validation behavior used by server functions. |
| `drizzle-kit` in `dependencies` | Ships a CLI + esbuild into production dependency closure unnecessarily. |
| `@faker-js/faker` in `dependencies` | Only used by dead code; unnecessary production surface. |

---

## 3. Build & Bundling Pipeline

### 3.1 Vite configuration

The entire build is defined in one file, `vite.config.ts` (37 lines). Plugin order matters and is:

| # | Plugin | Source | Role |
|---|---|---|---|
| 1 | `devtools()` | `vite.config.ts:14` | Injects the TanStack Devtools client/server transport into dev |
| 2 | `tsconfigPaths({ projects: ["./tsconfig.json"] })` | `vite.config.ts:15` | Makes `@/*` and `#/*` resolvable by the bundler |
| 3 | `tailwindcss()` | `vite.config.ts:16` | Tailwind v4 Vite plugin — scans sources, generates CSS. No `tailwind.config.js` exists; configuration lives in `src/styles.css` |
| 4 | `tanstackStart()` | `vite.config.ts:17` | The framework plugin. Runs router codegen, splits client/server graphs, compiles `createServerFn` call sites into RPC stubs, and emits the SSR entry |
| 5 | `nitro()` | `vite.config.ts:18` | Wraps the SSR output in a Nitro server app and emits `.output/` |
| 6 | `viteReact()` | `vite.config.ts:19` | JSX transform + Fast Refresh |

Note there is **no `index.html`** in the repository (verified absent) — the HTML document is produced by `src/routes/__root.tsx`'s `shellComponent` (`src/routes/__root.tsx:48`), which is how TanStack Start replaces a static entry HTML. `biome.json:13` still lists `**/index.html` in its include globs, a leftover from the scaffold.

### 3.2 Route-tree codegen

`src/routeTree.gen.ts` (19,960 bytes) is generated by the router plugin from the files under `src/routes/`. It is:

- imported by `src/router.tsx:2`;
- excluded from Biome (`biome.json:15`);
- marked read-only and excluded from search/watch in the editor (`.vscode/settings.json:2,6,9`);
- **not** in `.gitignore` — so it is intended to be committed.

Consequence for a fresh clone: the file exists on disk here, but if it were ever deleted, typechecking would fail until `pnpm dev` (or a build) regenerates it. `docs/TECH-DECISIONS.md:72` documents this behavior.

### 3.3 Path aliases

Two aliases resolve to the same directory, through **three** independent mechanisms:

| Alias | Declared in | Mechanism |
|---|---|---|
| `@/*` → `./src/*` | `tsconfig.json:9` | TypeScript resolution + `vite-tsconfig-paths` at bundle time |
| `#/*` → `./src/*` | `tsconfig.json:10` | Same |
| `#/*` → `./src/*` | `package.json:5-7` (`imports` field) | Node.js subpath imports — resolves at runtime without a bundler |

`#/*` is the TanStack Start scaffold default and is what `components.json:14-19` tells the shadcn CLI to use; `@/*` was added for convenience (`docs/TECH-DECISIONS.md:65-68`). Actual source overwhelmingly uses `@/*` (e.g. `src/lib/server/invite-team-member.ts:3`, `src/hooks/use-participants.ts:2`), while relative imports are also used in `src/routes/__root.tsx:13-20`. **Three conventions coexist** — a consistency gap, not a correctness one.

### 3.4 CommonJS interop — the `romcal` problem

This is the least obvious part of the build, so the mechanics in full.

`romcal@1.3.0` is a **CommonJS** package (`main: dist/index.js`) whose dependencies are `lodash`, `moment`, `moment-range`, and `moment-recur` (verified from `node_modules/romcal/package.json`). `moment-recur` in particular is legacy UMD/CJS that Vite's dependency scanner cannot pre-bundle cleanly. Three separate settings work together to make it importable:

```ts
build: {
    commonjsOptions: {
        requireReturnsDefault: "auto",
    },
},
optimizeDeps: {
    include: ["romcal", "moment", "moment-recur"],
    esbuildOptions: {
        plugins: [esbuildCommonjs(["moment-recur"])],
    },
},
ssr: {
    noExternal: ["romcal", "moment-recur"],
},
```
*(`vite.config.ts:21-34`)*

| Setting | What it fixes |
|---|---|
| `build.commonjsOptions.requireReturnsDefault: "auto"` (`vite.config.ts:22-24`) | At production build time, `@rollup/plugin-commonjs` decides per-module whether `require(x)` should yield `module.exports` or `module.exports.default`. Without it, `import Romcal from "romcal"` (`src/lib/liturgical.ts:1`) can bind to `undefined` or to a namespace object with no `calendarFor` |
| `optimizeDeps.include` (`vite.config.ts:27`) | Forces esbuild to pre-bundle `romcal` and its moment deps up front in dev, instead of discovering them lazily and triggering mid-session reloads |
| `esbuildCommonjs(["moment-recur"])` (`vite.config.ts:29`) | `@originjs/vite-plugin-commonjs` rewrites `moment-recur`'s CJS to ESM during the esbuild pre-bundle step, which esbuild's built-in interop mishandles |
| `ssr.noExternal` (`vite.config.ts:33`) | Prevents `romcal`/`moment-recur` being left as bare externals in the SSR bundle. They must be inlined so the same interop transforms apply on the server, otherwise SSR would `require` them raw under Nitro's ESM runtime |

Note `moment` and `moment-recur` are **not** in `package.json` — they resolve only as transitive deps of `romcal`. `vite.config.ts:27` references them directly, so the build silently depends on romcal's private dependency tree. A romcal patch release that dropped moment would break this config.

A hand-written ambient module declaration exists at `src/romcal.d.ts:1-38` because romcal v1 ships no types; note the deliberately documented quirk at `src/hooks/use-liturgical-day.ts:58` that romcal returns `{key, value}` objects where strings are expected.

**`exceljs`** is the other CJS package, but it is handled differently — every use site is a dynamic `await import("exceljs")` (`src/lib/export.ts:25`, `src/lib/export.ts:487`, `src/lib/csv-import.ts:50`, `src/lib/csv-import.ts:386`). That keeps the ~1 MB library out of the initial bundle and defers interop to a separate chunk, so it needs no `optimizeDeps` entry.

---

## 4. Rendering & Runtime Model

### 4.1 What runs where

| Layer | Where it runs | Evidence |
|---|---|---|
| Document shell / initial HTML | Server (Nitro, streamed) | `shellComponent: RootDocument` at `src/routes/__root.tsx:48`; `HeadContent`/`Scripts` imported at `src/routes/__root.tsx:5,7` |
| Route components | Server for the first paint, then hydrated and owned by the client | `dist/server/server.js` uses `renderRouterToStream` |
| Auth state | **Client only** | `AuthProvider` is a React context with `useState`/`useEffect` (`src/lib/auth.tsx:1-7`); the guard runs in a `useEffect` (`src/routes/__root.tsx:117`) |
| Data fetching | **Client only** | Every hook calls the browser Supabase client, e.g. `src/hooks/use-participants.ts:2,18`. No route `loader` performs server-side fetching |
| Privileged mutations | Server (RPC) | Three `createServerFn` handlers in `src/lib/server/` |
| Migrations / seeds / RLS setup | Local Node CLI only | `drizzle.config.ts`, `src/db/seed.ts:8`, `src/db/setup-rls.ts:7` |

### 4.2 Router

`src/router.tsx:7-15` builds the router with:

| Option | Value | Effect |
|---|---|---|
| `context` | `getContext()` | Injects the shared `QueryClient` (`src/integrations/tanstack-query/root-provider.tsx:10-22`) |
| `scrollRestoration` | `true` | Restores scroll across navigations |
| `defaultPreload` | `"intent"` | Prefetches route code/data on link hover or focus |
| `defaultPreloadStaleTime` | `0` | Preloaded data is treated as immediately stale, so Query always revalidates |

The `QueryClient` is created behind a **module-level singleton** (`src/integrations/tanstack-query/root-provider.tsx:4-8`). On the client this is correct. On the server this is a **cross-request cache-sharing hazard**: one Node process serving multiple users reuses the same `QueryClient` instance. Today the blast radius is limited because no server-side code populates the cache (all queries run in the browser), but any future `loader`-based prefetch would leak one user's data into another's SSR payload. `@tanstack/react-router-ssr-query` — the package that exists to solve this — is installed (`package.json:34`) but never imported.

### 4.3 Server functions

Three RPCs exist, all in `src/lib/server/`:

| Function | File | Method | Validation |
|---|---|---|---|
| `inviteTeamMember` | `src/lib/server/invite-team-member.ts:13` | POST | Zod `inviteInput` (`:5-11`) |
| `updateTeamMember` | `src/lib/server/manage-team-member.ts:14` | POST | Zod `updateMemberInput` (`:7-12`) |
| `removeTeamMember` | `src/lib/server/manage-team-member.ts:47` | POST | Zod `removeMemberInput` (`:43-45`) |

All three are consumed from a single client route, `src/routes/settings/index.tsx:55,59`.

**Security note — these endpoints are unauthenticated.** Each carries an identical explicit TODO:

```
// TODO: When real auth is added, validate the caller's session here
// and confirm they have the "users:manage" permission server-side.
```
*(`src/lib/server/invite-team-member.ts:18-19`, `src/lib/server/manage-team-member.ts:19-20`, `src/lib/server/manage-team-member.ts:52-53`)*

Because `createServerFn` compiles to a publicly reachable HTTP endpoint, and because these handlers run with the **service-role key** (`src/lib/supabase-admin.ts:6`, which bypasses all RLS), anyone who can reach the deployed site can invite arbitrary users, change any profile's role, and delete users. This is the single highest-severity finding in this document.

### 4.4 Nitro server layer

`nitro()` (`vite.config.ts:18`) is called with **no options**, so no preset is pinned in source. The last build resolved the default:

```json
{ "preset": "node-server", "versions": { "nitro": "3.0.1-alpha.2" },
  "commands": { "preview": "node ./server/index.mjs" } }
```
*(`.output/nitro.json:1-15`, dated `2026-03-04T18:21:33Z`)*

`.output/server/index.mjs` boots `srvx` + `h3` — a standalone long-running Node HTTP server, **not** a serverless function bundle.

---

## 5. Deployment

### 5.1 What is present

| Artifact | Contents | Last written | Implies |
|---|---|---|---|
| `netlify.toml` | `command = "vite build"`, `dir = "dist/client"`, dev proxy on port 8888 | Feb 26 | Netlify, static-first |
| `.cta.json:19-26` | `chosenAddOns` includes `"netlify"` | Feb 26 | Scaffolded for Netlify |
| `.netlify/v1/functions/server.mjs` | Imports `../../../dist/server/server.js`, exports `.fetch`, tagged `@netlify/vite-plugin@2.10.2` | Feb 26 15:10 | A Netlify **Vite plugin** once generated this |
| `dist/client` + `dist/server/server.js` | Client assets + a `fetch`-style SSR handler | Feb 26 era | Output of that Netlify plugin |
| `.vercel/project.json` | `projectId: prj_0udJ…`, `orgId: team_BXfk…`, `projectName: st-michael-parish-ocia` | — | The repo **is linked to a live Vercel project** |
| `.output/` (`nitro.json` + `server/index.mjs` + `public/`) | Nitro `node-server` bundle | Mar 4 10:21 | The **most recent** build; neither Netlify nor Vercel format |

### 5.2 The contradictions, stated plainly

1. **`@netlify/vite-plugin` is not installed.** It is absent from `package.json` and from `pnpm-lock.yaml` (the only `@netlify` strings in the lockfile are `@netlify/blobs` peer ranges at `pnpm-lock.yaml:3984,4016,7327`, pulled in optionally by Nitro's presets — not the Vite plugin). Therefore `.netlify/v1/functions/server.mjs` and the `dist/` tree **cannot be reproduced by the current toolchain**. They are fossils.
2. **`netlify.toml` points at a directory the current build does not produce.** `netlify.toml:3` sets `dir = "dist/client"`, but `vite build` today emits `.output/public` + `.output/server`. A Netlify deploy from this config would publish an outdated `dist/client` if present, or nothing at all.
3. **`netlify.toml` uses the wrong key.** Netlify's build block expects `publish`, not `dir`. `dir` is not a recognized `[build]` key, so even the stale path would not take effect as intended.
4. **Vercel linkage is real but unconfigured.** `.vercel/project.json` proves a `vercel link` was run against a live project, yet there is no `vercel.json`, no Vercel preset on `nitro()`, and no Vercel-shaped output directory.
5. **The actual last build targeted neither host.** `.output/nitro.json:3` says `preset: "node-server"` — a self-hosted Node process, started with `node ./server/index.mjs`.
6. **All of these directories are gitignored** (`.gitignore:3` `dist`, `.gitignore:10` `.output`, `.gitignore:16` `.netlify`, `.gitignore:18` `.vercel`) — verified via `git check-ignore`. So the only deployment intent that would survive a clone is `netlify.toml` + `.cta.json`, i.e. the *most* stale of the three signals.

### 5.3 What a deploy actually requires today

Nothing in the repository is deploy-ready as written. To ship, someone must **choose one target** and make it explicit:

| Target | Required work |
|---|---|
| **Self-hosted Node** (matches last build) | `pnpm build` → run `node .output/server/index.mjs`; provision `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SITE_URL`, `VITE_GOOGLE_PLACES_API_KEY` in the process environment; delete `netlify.toml`, `.vercel/`, `.netlify/`, `dist/` |
| **Netlify** | Set `nitro({ preset: "netlify" })` in `vite.config.ts:18`; rewrite `netlify.toml` to `publish = ".output/public"` (or let the preset own it); remove `.vercel/`; delete the fossil `dist/` and `.netlify/v1/functions/server.mjs` |
| **Vercel** | Set `nitro({ preset: "vercel" })`; add `vercel.json` if needed; remove `netlify.toml` and the `"netlify"` entry from `.cta.json:22`; delete `dist/` and `.netlify/` |

In every case the server-function auth gap in §4.3 must be closed **before** the first public deploy.

---

## 6. Environment Variables

Complete inventory, from `grep -rn "process\.env\|import\.meta\.env"` across `src/`, `vite.config.ts`, and `drizzle.config.ts`. Names read from `.env.local`; **no values are reproduced here**.

| Variable | Read at | Exposure | Purpose | In `.env.local`? |
|---|---|---|---|---|
| `VITE_SUPABASE_URL` | `src/lib/supabase.ts:4` (`import.meta.env`) | **Client** — inlined into the browser bundle | Supabase project URL | Yes |
| `VITE_SUPABASE_ANON_KEY` | `src/lib/supabase.ts:5` (`import.meta.env`) | **Client** | Public anon key. Safe to expose *only if RLS is enforced* — see below | Yes |
| `VITE_GOOGLE_PLACES_API_KEY` | `src/lib/google-places.ts:1` (`import.meta.env`) | **Client** | Google Places autocomplete (`src/components/address-autocomplete.tsx`). Must be domain-restricted in Google Cloud Console | Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | `src/lib/supabase-admin.ts:6` (`process.env`) | **Server only** | Full RLS-bypassing admin key | Yes |
| `VITE_SUPABASE_URL` *(again)* | `src/lib/supabase-admin.ts:5` (`process.env`) | **Server** read of a `VITE_`-prefixed name | Same URL, different access path — see quirk below | Yes |
| `DATABASE_URL` | `drizzle.config.ts:11`, `src/db/index.ts:5`, `src/db/seed.ts:8`, `src/db/seed-data.ts:18`, `src/db/seed-profiles.ts:8`, `src/db/seed-requirements.ts:8`, `src/db/setup-rls.ts:7`, `src/db/setup-functions.ts:7` | **Server / CLI only** | Direct Postgres connection string (contains the DB password) | Yes |
| `SITE_URL` | `src/lib/server/invite-team-member.ts:24` | **Server only** | Base URL for the invite `redirectTo`; falls back to `http://localhost:3000` | **No — undocumented and missing** |

### 6.1 Is the service-role key at risk of client exposure?

**No, not in the current code — the guard is correct.** `src/lib/supabase-admin.ts:1` is:

```ts
import "@tanstack/react-start/server-only"
```

That side-effect import causes the build to fail loudly if the module is ever pulled into a client graph, so the key cannot be silently bundled. Reinforcing this:

- the key is read via `process.env`, not `import.meta.env`, so Vite will not statically inline it (`src/lib/supabase-admin.ts:6`);
- it has no `VITE_` prefix, so Vite's `envPrefix` would not expose it even if it were read from `import.meta.env`;
- the only importers are the two files under `src/lib/server/`, which are themselves compiled to RPC stubs on the client.

**The real exposure is behavioral, not bundling-related.** As covered in §4.3, the three unauthenticated server functions give any anonymous caller the *effect* of the service-role key over the `profiles` table and Supabase Auth admin. The secret stays on the server; its authority does not.

Also note `src/db/setup-rls.ts:12-13` states plainly: *"For development, allow full access via anon key / TODO: Add proper RLS policies before production."* Since `VITE_SUPABASE_ANON_KEY` is shipped to every browser, permissive RLS means the anon key is effectively a full read/write credential for all ten tables.

### 6.2 The `VITE_SUPABASE_URL` naming quirk

`src/lib/supabase-admin.ts:5` reads `process.env.VITE_SUPABASE_URL`. This works under Nitro because the variable is present in the real process environment, but it is fragile and confusing:

- the `VITE_` prefix communicates "client-safe", yet this is a server-side read;
- Vite does not populate `process.env` from `.env.local` for the server bundle in all modes;
- on a host where env vars are set per-scope, a deployer reasonably marks `VITE_*` as build-time-only, and this line then throws on the non-null assertion.

Recommendation: introduce a server-scoped `SUPABASE_URL` and have `supabase-admin.ts` prefer it.

### 6.3 Secret hygiene

`.env.local` is correctly ignored — `git check-ignore -v` resolves it to `.gitignore:5` (`*.local`). Given zero commits, no secret has ever been committed. That is the one upside of R-01.

---

## 7. Local Development Setup

Verified prerequisites: pnpm (declared at `.cta.json:5`), Node ≥ 20 (Vite 7 + `@types/node@22`), a Postgres database (Supabase project).

```bash
# 1. Install
pnpm install

# 2. Create .env.local with these five keys (values from the Supabase dashboard)
#    VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,
#    DATABASE_URL, VITE_GOOGLE_PLACES_API_KEY
#    Optionally SITE_URL (defaults to http://localhost:3000)

# 3. Apply schema — ORDER MATTERS
pnpm db:migrate         # applies drizzle/0000, 0001, 0002 in journal order
pnpm db:seed            # creates the parish + default stages; MUST run before other seeds

# 4. Run the remaining setup scripts (no package.json script exists for these)
pnpm tsx src/db/setup-rls.ts        # enables RLS + permissive dev policies
pnpm tsx src/db/setup-functions.ts  # creates resolve_unmarked_attendance()
pnpm tsx src/db/seed-profiles.ts    # user profiles
pnpm tsx src/db/seed-requirements.ts
pnpm tsx src/db/seed-data.ts        # bulk demo data

# 5. Start
pnpm dev                # http://localhost:3000
```

### 7.1 Ordering constraints and gotchas

| Step | Why the order matters |
|---|---|
| `db:migrate` before any seed | Migrations create the ten tables; seeds insert into them |
| `db:seed` first among seeds | `src/db/seed.ts:14-20` creates the parish row that every other seed's `parishId` foreign key depends on |
| `setup-functions.ts` before app use | Creates `resolve_unmarked_attendance()`, which the app calls at boot via `src/lib/resolve-attendance.ts` (invoked from `src/routes/__root.tsx:17`). Missing function → runtime RPC error |
| `setup-rls.ts` | Enables RLS on all ten tables listed at `src/db/setup-rls.ts:15-26` with **permissive dev policies**. Skipping it leaves tables un-RLS'd; running it does not make them production-safe |
| `pnpm dev` at least once | Regenerates `src/routeTree.gen.ts` if it was deleted (`docs/TECH-DECISIONS.md:72`) |
| Hardcoded parish UUID | `src/lib/auth.tsx:12` pins `PARISH_ID = "58baf6e3-…"`. A freshly seeded database generates a *different* parish UUID, so mock auth will point at a nonexistent parish and the app will appear empty. **This is the most likely first-run failure for a new developer.** |

### 7.2 Undocumented scripts

Five of the eight files in `src/db/` have **no** `package.json` script (`setup-rls.ts`, `setup-functions.ts`, `seed-profiles.ts`, `seed-requirements.ts`, `seed-data.ts`). They must be invoked manually via `tsx`. Nothing in `README.md` or `docs/PLAN.md` mentions them.

---

## 8. Testing

| Question | Answer |
|---|---|
| Test runner installed? | Yes — `vitest@3.2.4` (`package.json:75`) |
| DOM environment installed? | Yes — `jsdom@27.4.0` (`package.json:70`) |
| Component testing library? | Yes — `@testing-library/react@16.3.2`, `@testing-library/dom@10.4.1` (`package.json:61-62`) |
| Test script? | Yes — `"test": "vitest run"` (`package.json:12`) |
| `vitest.config.*`? | **No such file** |
| `test` block in `vite.config.ts`? | **No** — the config has only `plugins`, `build`, `optimizeDeps`, `ssr` (`vite.config.ts:12-35`) |
| Setup file? | **None** |
| Test files? | **Zero.** A repo-wide search for `*.test.*` and `*.spec.*` (excluding `node_modules`) returns nothing |

**Honest assessment: test coverage is 0%.** Four packages are installed to support a test suite that was never started. Additionally, because there is no `environment: "jsdom"` configuration anywhere, the very first component test written would fail with "document is not defined" until a config is added. `README.md:120` advertises `pnpm test # Run tests (Vitest)`; the command runs and exits successfully having found nothing, which is worse than failing — it reads as green.

---

## 9. Code Quality Tooling

### 9.1 Biome

`biome.json` (schema `2.2.4`, matching the exact-pinned `@biomejs/biome@2.2.4`):

| Setting | Value | Line |
|---|---|---|
| VCS integration | **Disabled** (`enabled: false`, `useIgnoreFile: false`) | `biome.json:3-7` |
| Indent style | `space`, width `4` | `biome.json:21-22` |
| Quote style | `double` | `biome.json:33` |
| Semicolons | `asNeeded` (effectively: none) | `biome.json:34` |
| Linter | Enabled, `recommended: true` only — no custom rules | `biome.json:25-30` |
| Import organization | On, as an assist action | `biome.json:24` |
| Included paths | `src/**`, `.vscode/**`, `index.html`, `vite.config.ts` | `biome.json:10-14` |
| Excluded | `src/routeTree.gen.ts`, `src/styles.css` | `biome.json:15-16` |

Two observations:

- **`vcs.enabled: false` + `useIgnoreFile: false`** means Biome does not honor `.gitignore`. Harmless given the narrow `includes`, but it means `biome check` cannot be pointed at the repo root safely.
- **`tsconfig.json`, `drizzle.config.ts`, `package.json`, and `biome.json` itself are not in the include globs** — so they are never formatted or linted. This is directly observable: `drizzle.config.ts` uses **single quotes and 2-space indent** (`drizzle.config.ts:1-13`), violating the project style, precisely because Biome never sees it.

A third inconsistency: several source files use **tabs**, not the configured 4 spaces — `src/lib/supabase-admin.ts:5-7`, `src/lib/server/invite-team-member.ts:6-49`, and `src/lib/server/manage-team-member.ts:8-72`. These files are inside `src/**` and *are* in scope, meaning `pnpm format` was never run over them. Running `biome format --write` would reformat all three.

### 9.2 Commands

| Command | What it does | Note |
|---|---|---|
| `pnpm lint` | `biome lint` — reports lint diagnostics | **Read-only.** Does not fix |
| `pnpm format` | `biome format` — reports formatting diffs | **Read-only.** Does *not* write. Needs `--write` to actually format |
| `pnpm check` | `biome check` — lint + format + import-sort in one pass | Read-only; `--write` applies fixes |

None of the three scripts pass `--write`, so they are all diagnostic-only as configured (`package.json:13-15`).

### 9.3 Editor integration

`.vscode/settings.json` sets Biome as the default formatter for JS, JSX, TS, TSX, JSON, JSONC, and CSS (`:11-31`), and runs `source.organizeImports.biome` on save (`:32-34`). It also marks `routeTree.gen.ts` read-only and excludes it from search and file watching (`:2-10`).

`.cursorrules` contains a single instruction: install shadcn components via `pnpm dlx shadcn@latest add <name>`.

`.claude/settings.local.json` is a Claude Code permission allowlist (`:3-19`) — 15 entries covering `ls`, `grep`, `node`, `npx tsc`, `pnpm install`, `git check-ignore`, and three documentation domains. It contains no secrets and no project configuration. Notably it permits `sed 's/=.*/=<redacted>/' .env.local` (`:15`) — a redacting read, which is the right pattern.

### 9.4 TypeScript strictness

`tsconfig.json` is unusually strict for a project with no CI:

| Flag | Value | Line |
|---|---|---|
| `strict` | `true` | `tsconfig.json:23` |
| `noUnusedLocals` | `true` | `tsconfig.json:24` |
| `noUnusedParameters` | `true` | `tsconfig.json:25` |
| `noFallthroughCasesInSwitch` | `true` | `tsconfig.json:26` |
| `noUncheckedSideEffectImports` | `true` | `tsconfig.json:27` |
| `verbatimModuleSyntax` | `true` | `tsconfig.json:18` |
| `noEmit` | `true` | `tsconfig.json:19` |
| `skipLibCheck` | `true` | `tsconfig.json:22` |

**There is no `typecheck` script.** With `noEmit: true`, `tsc` is purely a checker — and nothing in `package.json:8-22` ever runs it. Type errors are therefore only surfaced in the editor. `docs/TECH-DECISIONS.md:73` already acknowledges pre-existing unused-variable warnings, which `noUnusedLocals` would flag as hard errors.

Also note `tsconfig.json:2` sets `"include": ["**/*.ts", "**/*.tsx"]` with no `exclude` — meaning `tsc` would attempt to check everything not otherwise ignored, including build output under `dist/` and `.output/` if those contain `.ts` files.

---

## 10. Scripts Reference

Every script in `package.json:8-22`:

| Script | Command | What it does | When to run |
|---|---|---|---|
| `dev` | `vite dev --port 3000` | Dev server with HMR; regenerates `routeTree.gen.ts` | Daily development |
| `build` | `vite build` | Full pipeline → `.output/public` + `.output/server` via the Nitro `node-server` preset | Before deploy; to verify the build is healthy |
| `preview` | `vite preview` | Vite's static preview server | Rarely useful here — the app needs the Nitro server. Prefer `node .output/server/index.mjs` (`.output/nitro.json:13`) |
| `test` | `vitest run` | Single-pass test run | **No-op today** — zero test files |
| `format` | `biome format` | Reports formatting violations | Before committing. Add `--write` to fix |
| `lint` | `biome lint` | Reports lint violations | Before committing |
| `check` | `biome check` | Lint + format + import sorting | Best single pre-commit gate. Add `--write` to fix |
| `db:generate` | `drizzle-kit generate` | Diffs `src/db/schema.ts` against `drizzle/meta/` and emits a new SQL migration | After editing the schema |
| `db:migrate` | `drizzle-kit migrate` | Applies pending migrations from `drizzle/` in journal order | On fresh setup and after `db:generate` |
| `db:push` | `drizzle-kit push` | Pushes schema **directly**, skipping migration files | Prototyping only. **Never on shared/production DBs** — it diverges the journal |
| `db:pull` | `drizzle-kit pull` | Introspects the live DB into schema/migration files | Recovering from out-of-band SQL changes |
| `db:studio` | `drizzle-kit studio` | Browser DB explorer | Ad-hoc inspection |
| `db:seed` | `tsx src/db/seed.ts` | Creates the default parish + the five OCIA stages from `src/lib/default-stages.ts` | Once, immediately after `db:migrate` |

Drizzle CLI config: `out: "./drizzle"`, `schema: "./src/db/schema.ts"`, `dialect: "postgresql"`, credentials from `DATABASE_URL` (`drizzle.config.ts:6-13`), with `.env.local` then `.env` loaded via dotenv (`drizzle.config.ts:4`).

Three migrations are on disk: `drizzle/0000_glamorous_naoko.sql`, `drizzle/0001_short_leopardon.sql`, `drizzle/0002_nosy_layla_miller.sql`, journaled at `drizzle/meta/_journal.json`.

**Missing scripts worth adding:** `typecheck` (`tsc --noEmit`), `format:fix` / `check:fix` (`--write`), `start` (`node .output/server/index.mjs`), and named scripts for the five orphan `src/db/*` setup files.

---

## 11. Risks & Gaps

Ordered by severity. "Evidence" cites the file that establishes the finding.

| # | Sev | Issue | Evidence | Recommendation |
|---|---|---|---|---|
| R-01 | **Critical** | **Zero git commits.** `git log` → `fatal: your current branch 'master' does not have any commits yet`. All 17 top-level entries are untracked. Every line of the application — 99 files under `src/`, three migrations, all docs — exists only as unversioned working-tree state on one machine | `git log`, `git status --short` | Commit **today**. `git add -A && git commit`. Verify `.env.local` stays excluded first (it is — `.gitignore:5`). Push to a remote. Nothing else in this table matters if the disk fails |
| R-02 | **Critical** | **Server functions are unauthenticated and run as service-role.** Three publicly reachable RPCs invite users, mutate profile roles, and delete auth users with an RLS-bypassing key, with only a TODO where the authorization check belongs | `src/lib/server/invite-team-member.ts:18-19`, `src/lib/server/manage-team-member.ts:19-20,52-53`, `src/lib/supabase-admin.ts:6` | Validate the caller's Supabase session inside each handler and assert the `users:manage` permission server-side **before** any public deploy |
| R-03 | **High** | **Permissive RLS by design.** `setup-rls.ts` enables RLS and then grants full access via the anon key, which is shipped to every browser. Ten tables of parishioner PII — names, emails, phones, addresses — are effectively world-readable/writable once deployed | `src/db/setup-rls.ts:12-13,15-26`, `src/lib/supabase.ts:5` | Write real per-parish RLS policies keyed on `auth.uid()` and `parish_id` before any public deploy |
| R-04 | **High** | **Auth is mock/localStorage with hardcoded credentials.** Three accounts with the literal password `"password"`, two of them **real staff email addresses**, are hardcoded in client-bundled source and shipped to every browser | `src/lib/auth.tsx:11-40` | Replace with Supabase Auth (the API shape was designed for this — `docs/TECH-DECISIONS.md:15-21`). At minimum remove real email addresses from source immediately |
| R-05 | **High** | **Deployment target is undecided and self-contradictory.** `netlify.toml` targets a `dist/client` the toolchain no longer produces, using an invalid `dir` key; `.vercel/project.json` proves a live Vercel link; the last actual build was a Nitro `node-server` bundle. `@netlify/vite-plugin` — which generated `dist/` and `.netlify/v1/functions/` — is not installed | `netlify.toml:1-3`, `.vercel/project.json`, `.output/nitro.json:3`, absence of `@netlify/vite-plugin` from `package.json` and `pnpm-lock.yaml` | Pick one target, set the preset explicitly on `nitro()` at `vite.config.ts:18`, and delete the artifacts and config of the other two |
| R-06 | **High** | **Nitro pinned to an alpha.** The whole server build, output format, and every deployment preset rest on `3.0.1-alpha.2` | `package.json:45`, `.output/nitro.json:9` | Keep the exact pin (correct), document the upgrade path, and treat any Nitro bump as a release-blocking change requiring a full manual smoke test |
| R-07 | **High** | **Zero automated tests despite full tooling.** Vitest, jsdom, and Testing Library are installed; there is no config, no setup file, and not one `*.test.*`. `pnpm test` exits green having run nothing | `package.json:12,61-62,70,75`; repo-wide search for test files returns nothing | Add a `test` block to `vite.config.ts` with `environment: "jsdom"`, then write first tests against `src/lib/export.ts`, `src/lib/csv-import.ts`, and `src/lib/liturgical.ts` — pure, high-value, no mocking needed |
| R-08 | **High** | **No CI.** No `.github/`, no `.gitlab-ci.yml`. Nothing runs lint, typecheck, or build on change — and with no commits, nothing could trigger it anyway | Directory listing; `package.json:8-22` | Once R-01 is done, add a workflow running `pnpm check`, `tsc --noEmit`, `pnpm build` |
| R-09 | **Medium** | **No typecheck script.** `tsconfig.json` is strict (`noUnusedLocals`, `noUnusedParameters`, `noUncheckedSideEffectImports`) but `tsc` is never invoked by any script; `noEmit: true` means the build does not typecheck either. Known unused-variable issues are already documented | `tsconfig.json:19,23-27`; `package.json:8-22`; `docs/TECH-DECISIONS.md:73` | Add `"typecheck": "tsc --noEmit"` and fix the backlog |
| R-10 | **Medium** | **README documents a build failure that is no longer the real failure mode.** README blames "a known vinxi/rollup issue on Windows" — but **vinxi is not a dependency** of this project; the build runs on Vite 7 + Nitro 3. A dated `.output/` from Mar 4 suggests a build succeeded after that note was written | `README.md:173`, `docs/TECH-DECISIONS.md:71`, `package.json` (no vinxi), `.output/nitro.json:2` | Run `pnpm build` and record the actual current result. Delete or correct the stale claim |
| R-11 | **Medium** | **`SITE_URL` is required but undocumented and unset.** Invite emails silently redirect to `http://localhost:3000/auth/callback` in production if it is missing | `src/lib/server/invite-team-member.ts:24`; absent from `.env.local` | Add to `.env.local` and to a committed `.env.example`; consider failing fast instead of falling back |
| R-12 | **Medium** | **No `.env.example`.** Five required variables are discoverable only by grepping. A new developer cannot start without out-of-band help | Absence of the file; `.gitignore:5` ignores `*.local` | Commit `.env.example` with all six names (five current + `SITE_URL`) and empty values |
| R-13 | **Medium** | **Server-side `QueryClient` is a module singleton.** One instance is shared across every SSR request in a Node process | `src/integrations/tanstack-query/root-provider.tsx:4-8` | Create the client per request, or adopt `@tanstack/react-router-ssr-query` — already installed at `package.json:34` and never imported |
| R-14 | **Medium** | **Hardcoded parish UUID breaks fresh setups.** Mock auth pins a parish ID that will not exist in a newly seeded database, so the app boots empty and the cause is non-obvious | `src/lib/auth.tsx:12` vs. `src/db/seed.ts:14-20` | Derive the parish from the seeded row, or have the seed accept a fixed UUID |
| R-15 | **Medium** | **Dependency drift under caret ranges.** TanStack packages declared `^1.132.0` resolve to `1.163.2` — 31 minors past intent, against source last edited in early March, with no tests to detect behavioral change | `package.json:29-37` vs. `pnpm-lock.yaml:31-56` | Always install with `--frozen-lockfile`. Do one deliberate, verified dependency-bump pass and re-pin |
| R-16 | **Low** | **Build config depends on romcal's private transitive deps.** `optimizeDeps.include` names `moment` and `moment-recur`, neither of which is a declared dependency | `vite.config.ts:27` vs. `package.json:23-56` | Add `moment` and `moment-recur` as explicit dependencies, or replace romcal v1 with a maintained alternative |
| R-17 | **Low** | **Dead code and misplaced dependencies.** `src/lib/mock-data.ts` is imported by nothing, yet `@faker-js/faker` sits in `dependencies`; `drizzle-kit` (a CLI) is also a runtime dependency; three devtools packages ship as runtime deps | `package.json:24,28,31,33,41`; no importer of `mock-data` exists | Delete `src/lib/mock-data.ts`, drop `@faker-js/faker`, move `drizzle-kit` and the devtools packages to `devDependencies` |
| R-18 | **Low** | **Biome does not cover its own config surface.** `drizzle.config.ts` uses single quotes and 2-space indent because it is outside `files.includes`. Three source files use tabs against the configured 4 spaces, meaning `format` was never run over them | `biome.json:10-17`; `drizzle.config.ts:1-13`; `src/lib/supabase-admin.ts:5-7`; `src/lib/server/manage-team-member.ts:8-72` | Widen `files.includes` to root config files and run `biome check --write` once |
| R-19 | **Low** | **Format/lint scripts never write.** All three Biome scripts are diagnostic-only | `package.json:13-15` | Add `format:fix` / `check:fix` variants with `--write` |
| R-20 | **Low** | **PWA manifest is unmodified scaffold.** Advertises `"TanStack App"` / `"Create TanStack App Sample"` on an app pitched for tablet kiosk use | `public/manifest.json:2-3` | Set real name, short name, icons, and theme color — this is user-visible when a kiosk tablet installs the app |
| R-21 | **Low** | **`robots.txt` permits full indexing** of an app serving parishioner PII | `public/robots.txt:3` | Set `Disallow: /` until auth and RLS are real |
| R-22 | **Low** | **Devtools mount unconditionally.** `TanStackDevtools` and both panels are imported and rendered from the root route with no environment guard | `src/routes/__root.tsx:1,11,14` | Gate on `import.meta.env.DEV` to keep them out of the production bundle |
| R-23 | **Low** | **Empty `src/data/` directory** left from the scaffold | Directory listing | Delete |

---

## 12. Documentation Drift

The following statements in the existing docs are **contradicted by the code**. Each was verified.

| Claim | Where | Reality |
|---|---|---|
| "Data — TanStack Query v5 (currently mock data)" | `README.md:60` | **False.** Every hook queries Supabase directly. `src/hooks/use-participants.ts:2,18` imports the Supabase client and calls `.from("participants").select(...)`. Ten files under `src/hooks/`, `src/lib/`, `src/routes/`, and `src/components/` reference Supabase |
| "Database — Drizzle ORM v0.45 + PostgreSQL (schema defined, not connected)" | `README.md:63` | **False.** Three migrations exist and are journaled (`drizzle/meta/_journal.json`), seeds run against a live `DATABASE_URL` (`src/db/seed.ts:8`), and RLS/function setup scripts exist |
| "All data comes from `src/lib/mock-data.ts` (Faker.js…)" | `docs/TECH-DECISIONS.md:9-13` | **False.** `src/lib/mock-data.ts` is imported by **nothing**. It is dead code |
| "Each hook file has `// TODO: Replace mock implementations`" | `docs/TECH-DECISIONS.md:12`, `README.md:175`, `docs/PLAN.md:90` | **False.** The replacement already happened; no such TODOs remain in the hooks |
| "9 tables defined in `src/db/schema.ts`" | `README.md:142`, `docs/PLAN.md:9` | **Wrong count — there are 10.** `cohorts` was added at `src/db/schema.ts:323` and is missing from the README list. `src/db/setup-rls.ts:15-26` correctly lists all ten |
| Demo accounts `director@stmichaels.org` / `catechist@stmichaels.org` | `README.md:16-20` | **Wrong.** The actual seeded accounts are `<real-staff-email-redacted>` and `<real-personal-email-redacted>` (`src/lib/auth.tsx:17,26`) — real people. Only `viewer@stmichaels.org` matches |
| "Production build fails with `path.replace is not a function` — a known vinxi/rollup issue" | `README.md:173`, `docs/TECH-DECISIONS.md:71` | **Stale and misattributed.** `vinxi` is not a dependency; the toolchain is Vite 7 + Nitro 3. `.output/nitro.json:1` is dated 2026-03-04, indicating a build did succeed after this was written |
| "Phase 1b Database — PENDING" | `README.md:136`, `docs/PLAN.md:16-21` | **Largely done.** Supabase is wired, env vars exist, migrations are written and journaled, seeds and RLS setup exist. Only PowerSync remains unstarted |
| "Deployment — Netlify adapter" | `README.md:66` | **Not true of the current build.** The Netlify Vite plugin is uninstalled; `nitro()` has no preset and resolved to `node-server` (`.output/nitro.json:3`). A Vercel project link also exists (`.vercel/project.json`) |
| Project-structure tree | `README.md:70-113` | **Incomplete.** Omits `src/components/sessions/`, `src/integrations/`, `src/lib/server/`, `src/romcal.d.ts`, and roughly half of `src/hooks/` (`use-cohorts`, `use-parish`, `use-team`, `use-walk-in`, `use-liturgical-*`, `use-persisted-state`, `use-virtual-keyboard`). It lists 3 settings routes; 6 exist |
| Scripts list | `README.md:117-125` | **Incomplete.** Omits `db:generate`, `db:migrate`, `db:push`, `db:pull`, `db:studio`, `preview`, and all five orphan `src/db/*` setup scripts |
| Feature list omits liturgical calendar, XLSX import/export, Google Places autocomplete, cohorts, walk-ins | `README.md:22-53` | **Undocumented features.** `src/lib/liturgical.ts`, `src/lib/csv-import.ts` (ExcelJS), `src/components/address-autocomplete.tsx`, `src/hooks/use-cohorts.ts`, `src/hooks/use-walk-in.ts` all exist and are unmentioned |
| "CSV Export: Zero-dependency Implementation… No papaparse/xlsx dependency needed" | `docs/TECH-DECISIONS.md:42-47` | **No longer true.** `exceljs@4.4.0` is a declared dependency and is dynamically imported at four sites (`src/lib/export.ts:25,487`, `src/lib/csv-import.ts:50,386`) |

**Net assessment:** the docs describe a **mock-data prototype**. The code is a **Supabase-backed application with a partially wired real database, real server functions, and a real migration history** — but still with mock authentication. The docs understate progress on data and overstate readiness on deployment and testing. Anyone onboarding from `README.md` alone will form a materially wrong mental model.

---

## 13. Appendix — Verified File Map

| Path | Role |
|---|---|
| `vite.config.ts` | Entire build pipeline (37 lines) |
| `tsconfig.json` | Strict TS, `noEmit`, dual path aliases |
| `biome.json` | 4-space, double-quote, no-semicolon formatting; recommended lint rules |
| `package.json` | Deps, 13 scripts, `#/*` subpath import map |
| `pnpm-lock.yaml` | Lockfile v9 — the authoritative resolved versions |
| `netlify.toml` | Stale Netlify config, invalid `dir` key |
| `.cta.json` | Create-TanStack-App scaffold record: pnpm, file-router, 7 add-ons |
| `drizzle.config.ts` | Drizzle Kit config; dotenv-loaded `DATABASE_URL` |
| `components.json` | shadcn/ui: new-york style, zinc base, `#/` aliases, lucide icons |
| `.gitignore` | 18 lines; correctly ignores `.env.local` via `*.local` and all four build/deploy dirs |
| `.cursorrules` | Single shadcn install instruction |
| `.vscode/settings.json` | Biome as default formatter; `routeTree.gen.ts` read-only |
| `.claude/settings.local.json` | Claude Code permission allowlist (15 entries, no secrets) |
| `src/router.tsx` | Router factory + `Register` module augmentation |
| `src/routes/__root.tsx` | Shell, head metadata, provider stack, client-side auth guard |
| `src/routeTree.gen.ts` | Generated route tree (~20 KB) — do not edit |
| `src/romcal.d.ts` | Hand-written ambient types for untyped romcal v1 |
| `src/integrations/tanstack-query/root-provider.tsx` | Singleton `QueryClient` (see R-13) |
| `src/lib/supabase.ts` | Browser Supabase client (anon key) |
| `src/lib/supabase-admin.ts` | Service-role client, correctly guarded by `server-only` |
| `src/lib/server/*.ts` | Three `createServerFn` RPCs — unauthenticated (see R-02) |
| `src/db/schema.ts` | 10 tables, 388 lines |
| `src/db/setup-rls.ts`, `setup-functions.ts`, `seed*.ts` | Orphan setup scripts with no `package.json` entries |
| `drizzle/000{0,1,2}_*.sql` + `meta/_journal.json` | Three journaled migrations |
| `.output/` | Latest build — Nitro `node-server`, 2026-03-04 |
| `dist/`, `.netlify/` | Fossils from an uninstalled `@netlify/vite-plugin@2.10.2` |
| `.vercel/project.json` | Live Vercel project link, otherwise unconfigured |
