# OCIA Manager — St. Michael's Parish

A web application for managing the Order of Christian Initiation of Adults (OCIA) program. Built for parish directors and catechists to track participants, sponsors, sessions, attendance, and stage progression through the initiation process.

## Quick Start

```bash
pnpm install
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000)

### Demo Accounts

| Email | Password | Role |
|---|---|---|
| director@stmichaels.org | password | Director (full access) |
| catechist@stmichaels.org | password | Catechist (read/write) |
| viewer@stmichaels.org | password | Read Only (view + export) |

## Features

### Core CRUD
- **Participants** — Full roster with search, sort, filter by stage/type/status. TanStack Table with responsive mobile cards.
- **Sponsors** — Sponsor directory with assigned participant tracking
- **Sessions** — Session scheduling with topic management
- **Attendance** — Tap-to-toggle attendance taking (present/absent/excused) optimized for tablets

### Kiosk Self-Service Check-In
- Full-screen touch-optimized check-in mode at `/kiosk/:sessionId`
- Alphabet scrubber with touch-drag scrolling
- Animated success screen with countdown auto-reset
- PIN-protected exit (default: `1234`)
- Entry points on Dashboard ("Start Check-In") and Session Detail ("Start Kiosk")

### Reports & Export
- KPI dashboard with attendance trends, stage distribution, at-risk participants
- CSV exports: Participant Roster, Attendance Records, Attendance Grid, Stage Summary
- Export buttons on Reports page and Participants list

### Dashboard
- Quick action cards including kiosk launch
- Attendance rate sparkline (last 5 sessions)
- Next session countdown
- Stage pipeline visualization
- Recent activity feed (transitions + sessions)

### Auth & Permissions
- Role-based access: Director, Catechist, Read Only
- Permission-gated UI (settings, exports, editing)
- Route guards with redirect to login

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | TanStack Start v1 (React 19, Vite 7) |
| Routing | TanStack Router (file-based, type-safe) |
| Data | TanStack Query v5 (currently mock data) |
| Tables | TanStack Table v8 |
| Forms | TanStack Form v1 |
| Database | Drizzle ORM v0.45 + PostgreSQL (schema defined, not connected) |
| Styling | Tailwind CSS v4 + shadcn/ui (new-york, zinc) |
| Lint/Format | Biome (4 spaces, no semicolons, double quotes) |
| Deployment | Netlify adapter |

## Project Structure

```
src/
  components/
    ui/              # shadcn/ui components (badge, etc.)
    Header.tsx       # App navigation (desktop nav + mobile sidebar)
  db/
    schema.ts        # Drizzle schema (9 tables + relations)
    seed.ts          # Default OCIA stages seeder
  hooks/
    use-participants.ts   # Query hooks for participants CRUD
    use-sponsors.ts       # Query hooks for sponsors CRUD
    use-sessions.ts       # Query hooks for sessions + attendance
    use-stages.ts         # Query hooks for stages + counts
  lib/
    auth.tsx         # Auth provider, useAuth hook, permissions
    export.ts        # CSV export utilities
    mock-data.ts     # Faker-generated development data
    types.ts         # Drizzle-inferred TypeScript types
  routes/
    __root.tsx       # Root layout, auth guard, providers
    index.tsx        # Dashboard
    login.tsx        # Login page with demo account helpers
    reports.tsx      # Reports & Export page
    participants/
      index.tsx      # Participants list (TanStack Table)
      $id.tsx        # Participant detail (5 tabs)
      new.tsx        # Create participant form
    sponsors/
      index.tsx      # Sponsors list
      $id.tsx        # Sponsor detail
      new.tsx        # Create sponsor form
    sessions/
      index.tsx      # Sessions list (upcoming/past)
      $id.tsx        # Session detail
      $id.attendance.tsx  # Attendance taking UI
      new.tsx        # Create session form
    kiosk/
      $sessionId.tsx # Self-service check-in kiosk
    settings/
      index.tsx      # Settings hub + parish info
      stages.tsx     # Stage management
      users.tsx      # User management
  styles.css         # Global styles + kiosk animations
```

## Scripts

```bash
pnpm dev          # Start dev server on port 3000
pnpm build        # Production build
pnpm test         # Run tests (Vitest)
pnpm lint         # Lint with Biome
pnpm format       # Format with Biome
pnpm check        # Lint + format check
pnpm db:seed      # Seed default OCIA stages
```

## Implementation Status

| Phase | Status | Description |
|---|---|---|
| 1. Project Setup | Done | Scaffold, schema, routes, layout |
| 2. Auth | Done | Mock auth provider, login, permissions, route guards |
| 3. Core CRUD | Done | All pages wired with TanStack Table/Form/Query + mock data |
| 4b. Kiosk | Done | Self-service check-in with animations, PIN exit |
| 5. Reports | Done | Analytics dashboard, CSV exports |
| 1b. Database | Pending | Supabase setup, PowerSync config, migrations |
| 6. Offline | Pending | PowerSync (SQLite) ↔ Supabase sync |
| 7. Native | Pending | Capacitor wrapper for iOS/Android |

## Database Schema

9 tables defined in `src/db/schema.ts`:

- **parishes** — Multi-tenant parish records
- **profiles** — User accounts with roles
- **stages** — Customizable OCIA stages (default 5)
- **participants** — Catechumens and candidates
- **sponsors** — Parish member sponsors
- **sacraments_received** — Sacrament records per participant
- **sessions** — Weekly meeting sessions
- **attendance** — Per-participant session attendance
- **stage_transitions** — Rite progression history

## Default OCIA Stages

1. Inquiry Period
2. Catechumenate
3. Purification & Enlightenment
4. Mystagogy
5. Completed

## Conventions

- **Indentation**: 4 spaces (not tabs)
- **Semicolons**: None (Biome `asNeeded`)
- **Quotes**: Double quotes
- **Import aliases**: `@/*` and `#/*` both resolve to `./src/*`
- **Package manager**: pnpm
- **Components**: shadcn/ui new-york style, zinc base color

## Known Issues

- Production build (`pnpm build`) fails with `path.replace is not a function` — a known vinxi/rollup issue on Windows. Dev server works fine.
- Auth is mock-only (localStorage). Replace with Supabase Auth before production.
- All data is Faker-generated mock data. Hooks have `// TODO` comments for real API integration.
