# The Standing Agent Team

A reusable, specialized team for building features on St. Michael Parish OCIA Manager.

Agent definitions live in [`.claude/agents/`](../.claude/agents/) — one Markdown file per agent,
each carrying that role's standing instructions, the project conventions it must follow, and the
specific known debts it must not repeat. They are versioned with the code, so as the codebase
changes the team's briefing changes with it.

> **Invocation note.** Claude Code loads the agent registry at session start. After adding or
> renaming an agent file, **restart the session** before invoking it by name. In an already-running
> session you can get the same behavior by launching a `general-purpose` agent whose prompt begins:
> *"First read `.claude/agents/<name>.md` and adopt that role definition completely."*

---

## Why a standing team

Three problems this solves, all of them observed on this project:

1. **Context loss.** A general agent rediscovers the codebase every time. A standing agent is told
   up front that `ui/input` has zero importers, that `db:push` caused the migration drift, and that
   `auth.uid()` is always `NULL` — so it stops re-learning and starts designing.
2. **Repeated mistakes.** Each definition encodes the specific failure it must not repeat, citing
   the backlog ID. The frontend agent is told never to hand-roll a modal *because* nine already
   exist without focus traps.
3. **Blind spots.** A single generalist under-weights whatever it is weakest at. On this codebase
   that was consistently accessibility, canonical correctness, and error handling — which is exactly
   why those have dedicated agents.

---

## The roster

### Tier 1 — Core (use on nearly every feature)

| Agent | Owns | Consult when |
|---|---|---|
| `product-strategist` | Scope, user stories, acceptance criteria, the cut line | Starting any feature; arbitrating scope disputes |
| `ux-architect` | IA, flows, interaction, the four data states | Designing how anything behaves |
| `frontend-engineer` | React 19, TanStack Start/Router/Query/Form, shadcn wiring | Any client-side work |
| `data-architect` | Schema, Drizzle models, migrations, indexes, constraints | Any data-model change |
| `reviewer-integrator` | Reconciling conflicting agent output; verification | **Always last**, on any multi-agent effort |

### Tier 2 — Domain & platform (most features)

| Agent | Owns | Consult when |
|---|---|---|
| `ocia-domain-expert` | Catholic canonical correctness + OCIA program operations | **Mandatory** for sacraments, rites, participant type/status, stages, sponsors, liturgical calendar, or any religious terminology |
| `supabase-engineer` | Auth, RLS, storage, realtime, PostgREST | **Mandatory** for RLS, auth, or any anonymous database access |
| `backend-engineer` | Server functions, validation, business logic, side effects | Server-side behavior beyond schema |
| `ui-designer` | Tokens, typography, color, spacing, motion, appearance | Adding or changing any visual surface |
| `content-designer` | Microcopy, tone, errors, empty states, help text | Any user-facing words — **mandatory** for public or pastorally sensitive surfaces |
| `security-privacy-engineer` | Threat modeling, authz, PII, consent, abuse prevention | **Mandatory** for public surfaces, new PII fields, auth or permission changes |

### Tier 3 — Specialist (on demand)

| Agent | Owns | Consult when |
|---|---|---|
| `accessibility-specialist` | WCAG 2.2 AA, keyboard, screen readers, focus, reduced motion | New UI surfaces; auditing existing ones |
| `qa-test-engineer` | Test strategy and authoring | Defining how a feature is proven correct |
| `infrastructure-engineer` | Build, bundling, deploy, env vars, CI | Anything touching how the app ships |
| `analytics-engineer` | Funnels, conversion, operational metrics | A feature whose success needs measuring |
| `tech-writer` | The `docs/` set; parish-staff guidance | After any feature lands; when docs drift |

---

## Standard workflow

Four phases. The integrator runs last in every one of them that fans out.

```mermaid
flowchart TD
    A["<b>0. Decide</b><br/>Lead agent settles the<br/>forking decisions first"] --> B
    B["<b>1. Design</b> — parallel<br/>domain · data · security · UX<br/>UI · content · frontend · backend"] --> C
    C["<b>2. Integrate</b><br/>reviewer-integrator<br/>reconcile · verify · sequence"] --> D
    D["<b>3. Plan</b><br/>dependency-ordered<br/>implementation plan"] --> E
    E["<b>4. Build</b> — waved<br/>schema → server → client → polish"] --> F
    F["<b>5. Verify</b><br/>QA · accessibility · reviewer<br/>then tech-writer updates docs"]
```

### Phase 0 — Decide before you fan out

**This is the step most likely to be skipped, and skipping it is the most expensive mistake.**
Settle the forking decisions *before* dispatching, and state them in every agent's prompt. Nine
agents given an unresolved product question will return nine mutually incompatible designs, and the
integration cost exceeds the parallelism saved.

On the public sign-up feature the three settled up front were: moderated review queue (not
auto-admit), a separate `inquiries` table, and no canonical-type self-selection. Every agent was
told all three, and invited to object rather than silently diverge.

### Phase 1 — Design in parallel

Give each agent a **non-overlapping remit** and say who owns the adjacent territory ("a peer owns
visual design — focus on behavior"). Have each write its section to
`docs/features/<feature>/<role>.md` and return a summary under 400 words. Detail lands on disk;
only conclusions occupy the orchestrator's context.

### Phase 2 — Integrate

`reviewer-integrator` reconciles. Its job is to surface contradictions rather than silently pick a
side, deduplicate overlapping recommendations, verify claims against the code, and order by
dependency rather than severity.

### Phase 3–5 — Plan, build, verify

Build in dependency waves, not by agent. Finish with `qa-test-engineer` and
`accessibility-specialist`, then `tech-writer` updates `docs/` in the same change.

---

## Rules that bind every agent

1. **Cite `file:line`.** An uncited claim about the code is a hypothesis.
2. **Verify before asserting.** Several review findings were overstated until checked against a
   running build; one claimed three duplicate color maps where one was dead code.
3. **Design tasks do not touch `src/`.** Say so explicitly in the prompt.
4. **Style:** 4-space indent, no semicolons, double quotes. pnpm only.
   `src/routeTree.gen.ts` is generated — never hand-edit.
5. **Never `db:push`.** Always `db:generate` + `db:migrate`. `db:push` caused the live migration
   drift in BACKLOG DB-2.
6. **Read the relevant `docs/` before starting.** Each definition names its required reading.
7. **Object rather than diverge.** An agent that thinks a settled decision is wrong should say so in
   its summary and design within it anyway.
8. **Name what you dropped.** Silent truncation reads as full coverage.

---

## Standing prohibitions

Encoded across the agent definitions, from the 2026-08-07 review:

| Never | Because | Backlog |
|---|---|---|
| Hand-roll an input, label, button, or modal | `ui/input`/`label`/`textarea` have **zero** importers, which is why the app has no focus styles and 62 unassociated labels | A11Y-1, A11Y-5 |
| Ship a query surface without an error state | Zero `isError` reads app-wide; failures render the *empty* state | UX-1 |
| Add a server function without caller auth | Three already run service-role with only a `// TODO` | SEC-5 |
| Write an RLS policy without a `TO` clause | The current policies grant to `PUBLIC`, including `anon` | SEC-4 |
| Join on a string where a FK belongs | `participants.cohort_year` is `text`; it causes the kiosk privacy leak | DB-1, PRIV-1 |
| Use delete-then-insert as an upsert | It deterministically destroys attendance | DATA-1, DATA-2 |
| Let a user self-declare a canonical status | Baptismal state is determined from evidence, not asserted on a form | DOM-1, DOM-3 |
| Add raw palette utilities or inline `fontFamily` | ~370 and 61 instances already bypass the design system | UI-2, UI-3 |

---

## Composing a team for a feature

| Feature shape | Team |
|---|---|
| Public-facing surface | product · **security-privacy** · **content** · ux · ui · **accessibility** · frontend · backend · data · supabase · integrator |
| Internal CRUD screen | product · ux · ui · frontend · data · integrator |
| Anything sacramental or canonical | **ocia-domain-expert** (mandatory) · data · frontend · content · integrator |
| Schema or migration work | data · supabase · backend · qa · integrator |
| Security or permissions work | **security-privacy** · supabase · backend · qa · integrator |
| Performance or build work | infrastructure · frontend · qa |
| Bug fix | Usually none — fix it directly, add a regression test naming the backlog ID |

**Do not convene the whole team by default.** Agents cost tokens and time, and a five-agent team
with clear remits beats an eleven-agent team with overlapping ones. The rule of thumb: add an agent
when it owns a decision nobody else on the team is qualified to make.
