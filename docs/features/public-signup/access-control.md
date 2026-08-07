# Public OCIA Sign-Up — Access Control Design

> **Status:** design only. No `src/` code and no SQL has been executed. Every claim is cited to
> `file:line` against `master` as of 2026-08-07.
>
> **Scope:** the access-control half of the public sign-up feature — who may write an inquiry, who
> may read it, and what stops an anonymous writer from becoming an anonymous reader.
>
> **Decisions taken as given:** (1) moderated review queue; (2) a new `inquiries` table, not a
> `participants` row with `status='pending'`; (3) the director derives the canonical participant
> `type` at review time, not the inquirer at submission time.

---

## 0. Verdict up front

**This feature must not ship before [SEC-3](../../BACKLOG.md#p0--blockers) (real Supabase Auth).**
Not "should not" — *cannot*, in the literal sense that the feature's defining requirement is
unimplementable without it.

The requirement is *"only authenticated parish staff may read or triage them."* Today there is no
such thing as an authenticated parish staff member. `src/lib/auth.tsx` is a localStorage shim over a
hardcoded array (`src/lib/auth.tsx:14-42`, `125-136`); it never calls `supabase.auth` — the only four
`supabase.auth` call sites in the entire repository are in the invite-acceptance flow
(`src/routes/auth/callback.tsx:32,84,96,105`), and that flow calls `signOut()` at the end
(`callback.tsx:105`). Every request the app makes to PostgREST therefore carries the bare anon key
and no JWT `sub` claim, so `auth.uid()` is `NULL`. There is no predicate that distinguishes "parish
director" from "anonymous internet visitor" available to the database.

Two consequences follow, and it is worth separating them because they have different remedies:

| Half of the feature | Depends on `auth.uid()`? | Buildable today? |
|---|---|---|
| **Write path** — anonymous visitor submits an inquiry | **No.** An anonymous writer has no identity to assert; the policy is about *roles and grants*, not `auth.uid()` | **Yes** — the design in §2 works unchanged before and after SEC-3 |
| **Read/triage path** — staff read, contact, admit, decline | **Yes, entirely.** Every predicate is `auth_parish_id()` / `auth_role()`, both of which resolve through `auth.uid()` | **No.** Correct policies deny everyone; the only policy that admits staff today also admits `anon` |

So the write path is genuinely SEC-3-independent, and that is a useful fact — but it does not rescue
the ship date, for four reasons:

1. **A write-only inbox nobody can read is not a feature.** If staff read the queue today, they read
   it through the anon key under `USING (true)`, which means `anon` reads it too. The one security
   property the feature exists to provide is the one that cannot be provided.
2. **A public sign-up page actively worsens the SEC-1 exposure.** The anon key ships in the client
   bundle by design (`src/lib/supabase.ts:3-6`). Today the bundle is served to whoever finds the
   staff app. This feature's entire purpose is to *advertise a URL to the parish and the public* —
   deliberately maximising distribution of a key that currently grants full CRUD on ten tables of
   PII (`docs/architecture/DATABASE.md:664-673`). `public/robots.txt:3` still reads `Disallow:` with
   an empty value, so the page would also be indexed ([SEC-8](../../BACKLOG.md#p0--blockers)).
3. **The data collected is the most sensitive class in the schema.** An inquiry form asks about
   baptism and religious background — GDPR Art. 9 special-category data, the same category as
   `participants.denomination_of_origin` (`src/db/schema.ts:157`). Inviting the public to submit it
   into a database where `anon` holds `FOR ALL USING (true) WITH CHECK (true)` is not a risk to be
   accepted; it is a harm to be avoided.
4. **The triage path writes to `participants`.** Admission creates a real participant row. If
   `participants` remains anon-writable, the moderation queue is theatre — an attacker skips the
   queue and inserts directly (`docs/architecture/DATABASE.md:667`).

### Recommendation

**Gate the feature on `SEC-1 → SEC-2 → SEC-3 → SEC-4`, and specifically require SEC-4 to be complete
across all ten existing tables, not just `inquiries`.** Add SEC-8 (`robots.txt`) as a hard
prerequisite too, since this feature creates the first page that *wants* to be public.

What can proceed in parallel, before SEC-3 lands:

- The `inquiries` table migration and its RLS/grant DDL (§3) — the anon half is final and will not
  change when SEC-3 lands.
- The public form UI, validated against a throwaway local Supabase project.
- The server function and its abuse controls (§2, §6).
- The staff policies (§4) — written now, committed now, *verified* only after SEC-3.

One sequencing note: **do not run `pnpm db:generate` for `inquiries` until DB-2 is reconciled.**
Six columns in `src/db/schema.ts` exist in no migration (`docs/architecture/DATABASE.md:798-806`), so
the generated migration would silently bundle unrelated `ADD COLUMN` statements with the new table.

---

## 1. The core problem with the current posture

### 1.1 `USING (true)` with no `TO` clause

`src/db/setup-rls.ts:28-37` loops over ten tables and installs, on each:

```sql
ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow all for dev" ON <t>;
CREATE POLICY "Allow all for dev" ON <t> FOR ALL USING (true) WITH CHECK (true);
```

`CREATE POLICY` with no `TO` clause defaults to `TO PUBLIC`, and in Supabase `PUBLIC` includes
`anon`. The table list is at `setup-rls.ts:15-26`. The file's own comment concedes the point
(`setup-rls.ts:13-14`: *"For development, allow full access via anon key / TODO: Add proper RLS
policies before production"*).

This is worse than RLS disabled, because Supabase's dashboard and linter both report these tables as
protected (`docs/architecture/DATABASE.md:681`).

### 1.2 Why this specifically endangers *this* feature — permissive policies are OR-ed

This is the failure mode most likely to actually bite, so it gets its own heading.

PostgreSQL combines multiple **permissive** policies for the same command with `OR`. Every policy in
this database is permissive (none use `AS RESTRICTIVE`). Therefore:

> If `"inquiries"` is ever added to the array at `src/db/setup-rls.ts:15-26`, the resulting
> `FOR ALL USING (true)` policy is OR-ed with every carefully-scoped policy in §3 and §4, and the
> inquiry queue becomes world-readable **with no error, no warning, and no failing test.**

That array is a hand-maintained duplicate of `src/db/schema.ts` with nothing guarding it
(`docs/architecture/DATABASE.md:677`). The inverse foot-gun is equally live: a table added to
`schema.ts` but *omitted* from the array gets no `ENABLE ROW LEVEL SECURITY` at all — Drizzle does
not enable RLS on `pgTable`, confirmed by `"isRLSEnabled": false` on every table in
`drizzle/meta/0002_snapshot.json` — and is then fully exposed through PostgREST.

**Mitigations, both required:**

1. **`inquiries` must never appear in `src/db/setup-rls.ts`.** Better: delete that script entirely as
   part of SEC-4 and move all policy DDL into numbered migrations (§5, step 8).
2. Add the CI assertions in §7.5, which fail the build on *any* policy granted to `PUBLIC` and on
   *any* public-schema table without RLS.

### 1.3 `auth.uid()` is `NULL`

Covered in §0. The operational consequence for policy authoring: **every predicate in §4 evaluates
to `NULL` today, and `NULL` in a policy is treated as false, so those policies deny all staff.** That
is the correct behaviour — it fails closed — but it means §4 cannot be verified until SEC-3. §7
marks which checks are runnable now and which are blocked.

### 1.4 The grant layer is doing nothing, and should be

An easily-missed point that the rest of this design leans on heavily: **RLS is not the only gate, and
for this feature it should not be the primary one.**

Supabase's default privileges grant table permissions in the `public` schema to `anon` and
`authenticated` as tables are created. RLS then filters rows *within* what the grant permits. But
grants are checked *first* — a role with no `SELECT` grant gets `42501 permission denied for table`
before any policy is consulted, and column-level grants can forbid a role from even *naming* a column
in an `INSERT`.

Nothing in this repository ever issues a `REVOKE`. Neither `src/db/setup-rls.ts` nor
`src/db/setup-functions.ts` touches privileges — indeed `resolve_unmarked_attendance()` is created
`SECURITY DEFINER` at `src/db/setup-functions.ts:14-25` with no `SET search_path` and no `REVOKE`, so
its `EXECUTE` defaults to `PUBLIC` and any anon client can invoke a global, unscoped `UPDATE`
across all parishes (`docs/architecture/DATABASE.md:698`).

This design uses the grant layer deliberately, as an independent second control. Where §3 says "anon
cannot read this row", the guarantee comes from `REVOKE SELECT ... FROM anon` first and the absence
of a `SELECT` policy second. Two mechanisms, either of which alone suffices.

---

## 2. Two candidate architectures

### 2.1 Candidate (a) — anonymous client-side INSERT via the anon key

The browser calls `supabase.from("inquiries").insert(...)` with the anon key already in the bundle
(`src/lib/supabase.ts:3-6`). An `INSERT`-only policy `TO anon` permits the write; no `SELECT`,
`UPDATE`, or `DELETE` policy exists for `anon`.

### 2.2 Candidate (b) — a server-side submission endpoint

The browser posts to a TanStack `createServerFn` endpoint. The server validates, applies abuse
controls, constructs the row itself, and writes it. `inquiries` is closed to `anon` entirely — zero
grants, zero policies.

Two sub-flavours, and the distinction between them turns out to be the whole argument:

- **(b1)** the server function writes using the service-role client (`src/lib/supabase-admin.ts:4-8`,
  guarded by `import "@tanstack/react-start/server-only"` at `supabase-admin.ts:1`).
- **(b2)** a `SECURITY DEFINER` RPC `submit_inquiry(...)` in Postgres with `GRANT EXECUTE TO anon`,
  called from the browser with the anon key.

### 2.3 Comparison

| Axis | (a) anon INSERT policy | (b2) SECURITY DEFINER RPC, `EXECUTE TO anon` | (b1) server function |
|---|---|---|---|
| **Network path** | browser → `*.supabase.co` | browser → `*.supabase.co` | browser → **your edge** → `*.supabase.co` |
| **Rate limiting** | **Impossible.** The request never touches infrastructure you control. Supabase's Data API has no per-table rate limiting on the standard plan, and you cannot put a WAF in front of someone else's hostname | **Impossible** — same reason. The RPC is a PostgREST endpoint like any other | **Available.** IP/fingerprint throttle, Turnstile or hCaptcha verified server-side, honeypot, minimum time-on-form |
| **Abuse surface** | `POST /rest/v1/inquiries` is a public unauthenticated write endpoint, discoverable from the bundle. Unbounded row insertion | `POST /rest/v1/rpc/submit_inquiry` — identical exposure, narrower payload | One endpoint you own, that you can turn off, meter, and log |
| **Validation trust** | **Zero.** Client-side Zod is cosmetic. Only `CHECK` constraints and column grants bind — and this database has **zero `CHECK` constraints** today (`docs/architecture/DATABASE.md:463`) | Good — the function body validates in-database and constructs the row | **Highest.** Server constructs the row from a validated DTO; `status`, `parish_id`, `source`, timestamps are never client-supplied |
| **Enumeration risk** | Real and multi-channel — see §3.5. `Prefer: return=representation`, unique-violation errors, FK-violation errors, and policy-subquery timing are all oracles | Low — the function returns a fixed value and swallows conflicts | **Lowest.** A constant `200 { ok: true }` on every path, including validation failure and duplicate submission |
| **Secret exposure** | None new (anon key is already public) | None new | **Service-role key in the request path** — the highest-value secret in the system. This is the design's one real cost, and §6 is entirely about containing it |
| **Complexity** | Lowest — one policy | Moderate — a function, its grants, and its migration | Highest — server fn, captcha integration, rate-limit store, plus a deployment dependency (below) |
| **Deployment dependency** | None | None | **Requires [ENG-2](../../BACKLOG.md#p3--consistency-cleanup--capability) resolved.** `netlify.toml:3` publishes `dir = "dist/client"` — a static directory. Under that config, server functions do not exist and the endpoint 404s |

### 2.4 Pick: **(b1), a server function — with the service-role blast radius contained per §6**

The deciding axis is **rate limiting**, and it eliminates (a) and (b2) together.

A public sign-up form is, by construction, an unauthenticated write endpoint advertised to the
internet. The only durable defences against a public write endpoint are throttling, proof-of-work or
captcha, and cheap rejection. **All three require the request to pass through infrastructure you
control.** In both (a) and (b2), the browser talks to `*.supabase.co` directly; your Vercel/Netlify
edge is not in the path and cannot be put there. You would be shipping a permanently open,
unmeterable insert endpoint into the same database that holds every parishioner's home address and
marital status.

(b2) is worth dwelling on because it is the option the standing rules nominally favour — *"prefer a
`SECURITY DEFINER` function over widening a policy."* That preference is exactly right about
**shape**: a definer function is a far better write surface than a widened policy. But
`GRANT EXECUTE TO anon` re-opens the same unmeterable public endpoint under a different URL. The
right synthesis is to keep the definer-function shape and **withhold the anon grant** — which is
precisely (b1) plus §3.4.

Secondary reasons, in descending weight:

1. **Validation is the whole point of a moderated queue.** The queue exists so a human sees the
   submission before it becomes a participant. If the row itself is attacker-shaped — `status`
   pre-set to `admitted`, a `parish_id` from another tenant, a 4 MB `notes` blob — the moderation
   step is inspecting attacker-controlled data. A server-constructed row means the director is
   triaging content, not payloads.
2. **Enumeration collapses to a non-issue.** §3.5 shows that (a) can be made non-enumerable, but only
   by getting four separate things right simultaneously and never regressing any of them. (b1)
   achieves it with one rule: *return a constant.*
3. **It composes with the rest of SEC-4.** The kiosk faces the identical problem (§5.6) and will need
   the same pattern. Solving it once here creates the template.

**Rejected alternative worth recording:** minting a short-lived custom JWT server-side with a
dedicated `role: inquiry_writer` claim, so the write uses a narrow Postgres role instead of
service-role. This is a legitimate Supabase pattern and strictly better on blast radius. It is
rejected because it requires handling the project JWT secret — a secret whose compromise is
*equivalent* to service-role compromise, since it can mint any role — in exchange for a benefit that
§6's containment rules already deliver. Revisit if the server function ever grows a second statement.

---

## 3. The `inquiries` table and its exact policies

### 3.1 Shape

Drizzle definition goes in `src/db/schema.ts`; policies and grants go in a **hand-written** migration
(`drizzle/0004_inquiries_rls.sql`), because drizzle-kit will not generate them.

```sql
create table inquiries (
    id                  uuid primary key default gen_random_uuid(),
    parish_id           uuid not null references parishes (id),

    -- Contact. Collected because staff must be able to reply.
    first_name          text not null,
    last_name           text not null,
    email               text,
    phone               text,
    preferred_contact   text not null default 'email',

    -- Self-reported background. Deliberately NOT the canonical `type`.
    baptized            text,          -- 'yes' | 'no' | 'unsure'
    baptized_tradition  text,          -- free text, only if baptized = 'yes'
    message             text,          -- "tell us a little about yourself"

    -- Consent. GDPR Art. 9 lawful basis for the religious-background fields.
    consent_at          timestamptz not null,

    -- Triage state. Server- or staff-controlled only; never client-supplied.
    status              text not null default 'new',
    derived_type        text,          -- director-set at review
    participant_id      uuid references participants (id),
    reviewed_by         uuid references profiles (id),
    reviewed_at         timestamptz,
    review_notes        text,

    -- Provenance / abuse forensics.
    source              text not null default 'public_form',
    submitted_ip_hash   text,          -- salted hash, not the address; 90-day retention
    created_at          timestamptz not null default now(),

    constraint inquiries_status_chk check (
        status in ('new', 'contacted', 'admitted', 'declined', 'spam')),
    constraint inquiries_derived_type_chk check (
        derived_type is null or derived_type in
            ('catechumen', 'candidate', 'confirmation_candidate')),
    constraint inquiries_baptized_chk check (
        baptized is null or baptized in ('yes', 'no', 'unsure')),
    constraint inquiries_contact_chk check (
        email is not null or phone is not null),
    constraint inquiries_len_chk check (
        char_length(first_name) between 1 and 100
        and char_length(last_name) between 1 and 100
        and char_length(coalesce(email, '')) <= 254
        and char_length(coalesce(phone, '')) <= 40
        and char_length(coalesce(baptized_tradition, '')) <= 200
        and char_length(coalesce(message, '')) <= 4000)
);
```

Four deliberate design choices, each load-bearing:

**No `UNIQUE` constraint on `email`, and no unique index on `(parish_id, email)`.** A unique
constraint is an enumeration oracle: a duplicate submission returns `23505` where a novel one returns
success, which answers *"is this address already known to the parish?"* for any address an attacker
cares to try. In a parish context that question is genuinely sensitive — it reveals that a named
person is enquiring about conversion. Deduplication happens at review, by the director, against a
suggested-matches view. This is a case where a constraint that would be correct for data hygiene is
wrong for privacy.

**No `marriage_status`, no `date_of_birth`, no address.** `participants` carries all three
(`src/db/schema.ts:142-146`, `164-172`), and they are the most sensitive fields in the schema. None
of them are needed to decide whether to invite someone to an information night. They are collected
after admission, by a human, in a context where the person can ask why. Minimising the public form
also minimises what a breach of it yields. (Note this leaves [PRIV-2](../../BACKLOG.md#p0--blockers)
— minor-participant consent — unresolved for the intake path; an inquiry from a 15-year-old
confirmation candidate looks identical to any other. Handle it in the form copy and at review, and
track it under PRIV-2 rather than by collecting a birthdate here.)

**`baptized` is a self-report, not a `type`.** The public form must never ask *"are you a catechumen
or a candidate?"* — inquirers do not know the words, and a wrong answer of `catechumen` asserts that
someone was never baptized. That is the exact failure already logged as
[DOM-3](../../BACKLOG.md#p1--correctness--integrity) for the CSV import default
(`src/lib/csv-import.ts:229`) and the kiosk walk-in default (`src/hooks/use-walk-in.ts:22`). The
`'unsure'` option exists because it is the honest answer for many adult inquirers, and `derived_type`
stays `NULL` until a director resolves it. This is the decided architecture, and the schema enforces
it: nothing on the public form can write `derived_type`.

**`status` defaults to `'new'` and is never accepted from the client.** Likewise `parish_id`,
`source`, `created_at`, and `reviewed_*`.

### 3.2 Grants — the primary gate

```sql
alter table inquiries enable row level security;
alter table inquiries force  row level security;   -- see caveat below

-- anon gets nothing at all. This is the whole anonymous-read defence.
revoke all on table inquiries from public;
revoke all on table inquiries from anon;

-- Staff reach the table only through the `authenticated` role.
grant select, insert, update on table inquiries to authenticated;
-- Note the deliberate omission of DELETE. See §4.4.
```

> **`FORCE ROW LEVEL SECURITY` caveat.** `FORCE` subjects the table *owner* to RLS. It does **not**
> affect roles holding the `BYPASSRLS` attribute, so `service_role` — and therefore the §6 server
> function — is unaffected. But the Drizzle connection used by migrations and seed scripts
> (`DATABASE_URL`, `src/db/index.ts`, `drizzle.config.ts:4`) connects as a different role, and if
> that role lacks `BYPASSRLS` then `FORCE` will break seeding. Verify before applying —
> §7.5 includes the query.

### 3.3 Policy matrix

| # | Command | Role | Policy | Permits | Forbids |
|---|---|---|---|---|---|
| — | `SELECT` | `anon` | **none — intentionally** | nothing | all reads. Denied at the grant layer (`42501`) before RLS is consulted |
| — | `INSERT` | `anon` | **none — intentionally** | nothing | all writes. The public form reaches the table only via §6 |
| — | `UPDATE` / `DELETE` | `anon` | **none — intentionally** | nothing | everything |
| 1 | `SELECT` | `authenticated` | `inquiries_select_staff` | director + coordinator read rows in **their own parish only** | catechist and readonly see zero rows; nobody sees another parish |
| 2 | `INSERT` | `authenticated` | `inquiries_insert_staff` | director + coordinator log a phone/walk-in enquiry **into their own parish**, `status='new'` | inserting into another parish; pre-setting `derived_type`, `participant_id`, or `reviewed_*` |
| 3 | `UPDATE` | `authenticated` | `inquiries_update_triage` | director + coordinator triage rows in their own parish | moving a row to another parish (`WITH CHECK`); catechist/readonly edits; changing `derived_type` (blocked by trigger, §4.3) |
| — | `DELETE` | `authenticated` | **none — intentionally** | nothing | all deletion, by every role. §4.4 |

**The absence of a policy is the policy.** With RLS enabled, a command with no applicable permissive
policy is denied. Every "none — intentionally" row above is an active security control, and each is
asserted in §7.

### 3.4 Why `anon` has no policy *and* no grant

Redundancy is the point. Either mechanism alone would suffice; both together mean a single mistaken
`GRANT` or a single stray `CREATE POLICY` does not open the table.

It also means the `submit_inquiry` RPC — if you keep the definer-function shape inside the server
function, which §6 recommends — must have its default `EXECUTE` grant revoked:

```sql
revoke execute on function submit_inquiry(jsonb) from public;
revoke execute on function submit_inquiry(jsonb) from anon;
revoke execute on function submit_inquiry(jsonb) from authenticated;
grant   execute on function submit_inquiry(jsonb) to service_role;
```

Without those `REVOKE`s, `EXECUTE` defaults to `PUBLIC` — the same defect
`resolve_unmarked_attendance()` has today (`src/db/setup-functions.ts:14-25`) — and an attacker calls
`POST /rest/v1/rpc/submit_inquiry` directly with the anon key, **routing around the entire rate
limiter**. This is the single most important grant in the design.

### 3.5 Verification of the two hard properties

#### Property 1 — an anonymous writer cannot read back *any* row, including its own

Under the chosen architecture this is trivially true: `anon` has no `SELECT` grant and no `SELECT`
policy, so `GET /rest/v1/inquiries` returns `42501`. And since `anon` has no `INSERT` grant either,
there is no anonymous write to read back from.

The property is worth proving anyway, because it is the one that would matter under the fallback
(§3.6) and because read-back is the classic way a write-only surface leaks:

- **`INSERT ... RETURNING`.** PostgREST returns the inserted row when the request carries
  `Prefer: return=representation`. `supabase-js` `.insert()` without `.select()` sends
  `return=minimal`, but **the header is client-controlled** — an attacker simply sets it. Under RLS,
  `RETURNING` is subject to the table's `SELECT` rules. The robust guarantee is at the grant layer:
  with **no `SELECT` grant**, `INSERT ... RETURNING` fails outright with
  `42501 permission denied for table inquiries`. Relying on the *absence of a `SELECT` policy* alone
  is weaker and its exact error surface varies; do not rely on it. §7.1 asserts the grant-layer
  behaviour empirically rather than trusting this paragraph.
- **`UPSERT` / `ON CONFLICT`.** An upsert against a table with a unique constraint can reveal whether
  a conflict occurred. Removing the unique constraint on `email` (§3.1) removes the conflict target.
- **Foreign-key error text.** A `23503` on `parish_id` distinguishes a valid parish UUID from an
  invalid one. Minor — parish IDs are not secret and one is hardcoded at `src/lib/auth.tsx:12`
  anyway — but under (b1) the client never supplies `parish_id`, so the channel does not exist.

#### Property 2 — an anonymous writer cannot infer whether an email already exists

Four channels, all closed:

| Channel | Closed by |
|---|---|
| Unique-violation error (`23505`) | No unique constraint on `email` (§3.1) |
| Differential HTTP status or error body | The server function returns a **constant** `200 { ok: true }` for success, duplicate, validation failure, and rate-limit rejection alike (§6.3) |
| Policy subquery as a timing oracle | **Rule: the anon `WITH CHECK` predicate must be row-local.** It may reference `NEW.*` and constants only — never a subquery against `inquiries` or any other table. A predicate like `NOT EXISTS (SELECT 1 FROM inquiries WHERE email = ...)` would make failure content-dependent and directly answer the question. Under (b1) there is no anon policy at all, so this is a rule for the fallback and for future edits |
| Response-latency difference | The server function performs the same work regardless of outcome, and the DB write is unconditional (duplicates are stored and merged at review, not rejected). If a future change adds a pre-write lookup, it must run on every path |

> **Rule to carry forward:** the dedupe question — *"have we heard from this person before?"* — is a
> **review-time** question answered by a staff-only query, never a **submit-time** question answered
> by a constraint or a policy. Any future change that moves it earlier reintroduces the oracle.

### 3.6 Contingency: the exact policy if candidate (a) is chosen anyway

Recorded for completeness, and because ENG-2 could plausibly block (b1) on a deadline. **This is not
the recommendation.** If adopted, it should carry an explicit expiry and a follow-up backlog item.

```sql
alter table inquiries enable row level security;

revoke all on table inquiries from public, anon;

-- Column-level INSERT grant: anon cannot even NAME the columns it must not set.
grant insert (first_name, last_name, email, phone, preferred_contact,
              baptized, baptized_tradition, message, consent_at, parish_id)
    on table inquiries to anon;
-- No SELECT grant  ⇒ INSERT ... RETURNING fails ⇒ no read-back.
-- No UPDATE grant  ⇒ no tampering.
-- No DELETE grant  ⇒ no destruction.

create policy inquiries_anon_insert on inquiries
    for insert to anon
    with check (
        -- Row-local only. NO subqueries — see §3.5, Property 2.
            status         = 'new'
        and source         = 'public_form'
        and derived_type   is null
        and participant_id is null
        and reviewed_by    is null
        and reviewed_at    is null
        and review_notes   is null
        and consent_at     >= now() - interval '1 hour'
        and consent_at     <= now() + interval '1 minute'
    );
-- Deliberately NO select/update/delete policy for anon.
```

The column grant carries most of the weight: `status`, `source`, `derived_type`, `participant_id`,
`reviewed_by`, `reviewed_at`, `review_notes`, `submitted_ip_hash` and `created_at` are all absent from
the grant list, so `anon` cannot name them and their `DEFAULT`s apply. The `WITH CHECK` clause is
belt-and-braces for the columns that do have defaults.

Accepted residual risk if you ship this: **unbounded, unmeterable, uncaptchable public inserts.** The
only available mitigation is reactive — monitor row rate and be prepared to `REVOKE INSERT` — which
means the "off switch" is a manual DDL statement against production.

---

## 4. Staff read and triage policies

Written to be correct the moment SEC-3 lands. They deny everyone until then, which is the desired
failure mode.

### 4.1 Helper functions

These are the ones already specified in `docs/architecture/DATABASE.md:583-602`. They must be
`SECURITY DEFINER` — they read `profiles`, and an invoker-rights function would recurse through
`profiles`' own RLS policies. `SET search_path` is mandatory (the omission in
`resolve_unmarked_attendance()` at `src/db/setup-functions.ts:14-25` is the textbook definer
escalation vector).

```sql
create or replace function auth_parish_id() returns uuid
    language sql stable security definer set search_path = public
as $$ select parish_id from profiles where id = auth.uid() $$;

create or replace function auth_role() returns text
    language sql stable security definer set search_path = public
as $$ select role from profiles where id = auth.uid() $$;

revoke execute on function auth_parish_id() from public, anon;
revoke execute on function auth_role()      from public, anon;
grant  execute on function auth_parish_id() to authenticated;
grant  execute on function auth_role()      to authenticated;
```

> **These two functions are the root of trust for the entire feature.** They read `profiles`. If
> `profiles` stays anon-writable — and today anyone with the anon key can run
> `UPDATE profiles SET role='director'` (`docs/architecture/DATABASE.md:665`) — then an attacker
> promotes themselves and reads the inquiry queue *through the correct policy*. **The inquiry read
> policy is exactly as strong as the `profiles` write policy, and no stronger.** This is why §5
> orders `profiles` first.

### 4.2 The policies

```sql
-- 1. READ ─ director and coordinator only, own parish only.
create policy inquiries_select_staff on inquiries
    for select to authenticated
    using (
        parish_id = auth_parish_id()
        and auth_role() in ('director', 'coordinator')
    );

-- 2. INSERT ─ staff logging a phone or in-person enquiry.
create policy inquiries_insert_staff on inquiries
    for insert to authenticated
    with check (
        parish_id = auth_parish_id()
        and auth_role() in ('director', 'coordinator')
        and status         = 'new'
        and source         = 'staff_entry'
        and derived_type   is null
        and participant_id is null
    );

-- 3. UPDATE ─ triage. USING gates the OLD row, WITH CHECK gates the NEW row.
create policy inquiries_update_triage on inquiries
    for update to authenticated
    using (
        parish_id = auth_parish_id()
        and auth_role() in ('director', 'coordinator')
    )
    with check (
        parish_id = auth_parish_id()          -- cannot move a row to another parish
        and auth_role() in ('director', 'coordinator')
    );

-- 4. DELETE ─ no policy. See §4.4.
```

**Both `USING` and `WITH CHECK` are required on the `UPDATE` policy.** `USING` alone would let a
coordinator rewrite `parish_id` and hand the row — with its PII — to another tenant. A `WITH CHECK`
that omitted `parish_id` would do the same. This pairing is the most commonly-botched part of an RLS
`UPDATE` policy.

### 4.3 Who may do what

| Role | Read PII | Contact / mark spam | Decline | **Admit** (set `derived_type`, create participant) | Delete |
|---|---|---|---|---|---|
| `director` | Yes | Yes | Yes | **Yes — only role** | No |
| `coordinator` | Yes | Yes | Yes | No | No |
| `catechist` | **No** | No | No | No | No |
| `readonly` | **No** | No | No | No | No |

**Catechists and readonly users are excluded from the queue entirely**, which is a deliberate
narrowing relative to `participants`. An inquiry is pre-enrolment pastoral correspondence: someone
disclosing that they are unbaptized, or unsure, or asking about a previous marriage, before they have
agreed to join anything. The catechist's job begins at the classroom. Today the distinction is moot
because `ROLE_PERMISSIONS` gives `catechist` the same `participants:write` as everyone else
(`src/lib/auth.tsx:80-85`) — but the database should encode the correct boundary regardless of what
the client-side matrix currently says, and [PERM-1](../../BACKLOG.md#p1--correctness--integrity)
already records that the matrix is inverted.

**Only the director may admit**, per the stated decision. This is the first place `director` and
`coordinator` diverge — today they hold byte-identical permission sets
(`src/lib/auth.tsx:64-79`; `docs/architecture/DATABASE.md:468` calls them indistinguishable). The
justification is canonical, not organisational: setting `derived_type = 'catechumen'` is a formal
assertion that a person was **never baptized**, which determines every rite they will be offered.
That is a director-level judgement, and it is the same class of error as DOM-3.

**Enforcing this is not possible with an RLS policy alone**, and the reason is worth stating plainly:
an `UPDATE` policy's `USING` clause sees only the OLD row and its `WITH CHECK` clause sees only the
NEW row. Neither can express *"this column did not change."* Column-level `UPDATE` grants cannot help
either, because `director` and `coordinator` are both the same Postgres role, `authenticated`. Two
mechanisms are therefore required:

```sql
create or replace function inquiries_guard_review() returns trigger
    language plpgsql security invoker set search_path = public
as $$
begin
    if new.id is distinct from old.id
       or new.parish_id  is distinct from old.parish_id
       or new.created_at is distinct from old.created_at then
        raise exception 'inquiries: id, parish_id and created_at are immutable'
            using errcode = '42501';
    end if;

    if (new.derived_type   is distinct from old.derived_type
        or new.participant_id is distinct from old.participant_id)
       and coalesce(auth_role(), '') <> 'director' then
        raise exception 'only a director may set derived_type or link a participant'
            using errcode = '42501';
    end if;

    -- Server-derived provenance. Never trusted from the client (SEC-7).
    if new.status is distinct from old.status
       or new.derived_type is distinct from old.derived_type then
        new.reviewed_by := auth.uid();
        new.reviewed_at := now();
    end if;

    return new;
end;
$$;

create trigger inquiries_guard_review
    before update on inquiries
    for each row execute function inquiries_guard_review();
```

The trigger also sets `reviewed_by` from `auth.uid()` rather than accepting it from the client, which
is [SEC-7](../../BACKLOG.md#p0--blockers) applied to this table from the start rather than retrofitted.

**Admission itself is an RPC, not an `UPDATE`.** It spans two tables and must be atomic — and this
codebase has a documented history of non-transactional multi-statement writes corrupting data
(`src/hooks/use-sessions.ts:173-190`, logged as [DATA-2](../../BACKLOG.md#p0--blockers)).

```sql
create or replace function admit_inquiry(
    p_inquiry_id  uuid,
    p_type        text,
    p_stage_id    uuid,
    p_cohort_year text
) returns uuid
    language plpgsql security definer set search_path = public
as $$
declare
    v_inq inquiries%rowtype;
    v_participant_id uuid;
begin
    if coalesce(auth_role(), '') <> 'director' then
        raise exception 'only a director may admit an inquiry' using errcode = '42501';
    end if;
    if p_type not in ('catechumen', 'candidate', 'confirmation_candidate') then
        raise exception 'invalid participant type' using errcode = '22023';
    end if;

    select * into v_inq from inquiries
        where id = p_inquiry_id and parish_id = auth_parish_id()
        for update;
    if not found then
        raise exception 'inquiry not found' using errcode = '42501';  -- same error as wrong-parish
    end if;

    if v_inq.participant_id is not null then
        return v_inq.participant_id;                                  -- idempotent
    end if;

    -- The stage must belong to the same parish AND the track implied by p_type.
    if not exists (
        select 1 from stages s
        where s.id = p_stage_id
          and s.parish_id = v_inq.parish_id
          and s.track = case when p_type = 'confirmation_candidate'
                             then 'confirmation' else 'ocia' end
    ) then
        raise exception 'stage does not belong to this parish or track'
            using errcode = '22023';
    end if;

    insert into participants (first_name, last_name, email, phone, type,
                              current_stage_id, status, cohort_year,
                              parish_id, created_by)
    values (v_inq.first_name, v_inq.last_name, v_inq.email, v_inq.phone,
            p_type, p_stage_id, 'active', p_cohort_year,
            v_inq.parish_id, auth.uid())
    returning id into v_participant_id;

    update inquiries
       set status = 'admitted', derived_type = p_type,
           participant_id = v_participant_id
     where id = p_inquiry_id;

    return v_participant_id;
end;
$$;

revoke execute on function admit_inquiry(uuid, text, uuid, text) from public, anon;
grant  execute on function admit_inquiry(uuid, text, uuid, text) to authenticated;
```

Three details: the cross-parish stage check closes the gap flagged at
`docs/architecture/DATABASE.md:352` (nothing today prevents a participant pointing at another
parish's stage); the track check prevents the DOM-1 class of error; and "not found" and "wrong
parish" raise the *same* error, so the RPC is not a cross-tenant existence oracle.

Note this is `SECURITY DEFINER` and therefore bypasses RLS on `participants` — acceptable because the
function gates on `director` and `auth_parish_id()` itself, but it means the function body is
security-critical and belongs on the review checklist for any change.

### 4.4 No `DELETE` policy for anyone

Not an omission. An inquiry is an intake record: a person contacted the parish and the parish
responded, or did not. Spam is marked `status='spam'`, not destroyed. `stage_transitions` has the
same append-only intent and *lacks* the protection — `useDeleteParticipant` hard-deletes the audit
trail at `src/hooks/use-participants.ts:249-252` (`docs/architecture/DATABASE.md:457`). Do not repeat
it.

Retention is a scheduled service-role job, not a user-facing button: purge `submitted_ip_hash` after
90 days; purge `declined` and `spam` rows after 24 months. Document the retention period in the
form's consent copy, since `consent_at` is the GDPR Art. 9 lawful basis for `baptized_tradition`.

---

## 5. Making this not a lone island

A correctly-locked `inquiries` table next to ten wide-open ones buys very little. Worse, it buys a
*false* sense of progress. Dependency order:

| Step | Work | Why here |
|---|---|---|
| 0 | **REL-1** (`git init`), **SEC-1** (take down / protect the public deploy, rotate anon + service-role keys), **SEC-2** (strip staff emails and `"password"` from `src/lib/auth.tsx:14-42` and `src/routes/login.tsx:113-130`), **SEC-8** (`public/robots.txt:3`) | Nothing is recoverable or trustworthy before this. SEC-8 becomes urgent the moment a *public* page exists |
| 1 | **SEC-3** — real Supabase Auth | `auth.uid()` must be non-`NULL` or every policy below denies everyone |
| 2 | **`profiles` first**, plus `auth_parish_id()` / `auth_role()` (§4.1) | The root of trust. While `UPDATE profiles SET role='director'` is open to `anon`, every role predicate downstream is decorative. `role` and `parish_id` must become non-self-writable — mutable only by a director-gated RPC, which is also the fix for **SEC-6** (`src/lib/server/manage-team-member.ts:11` permits assigning `director` where the invite path forbids it) |
| 3 | `parishes` | Holds `kiosk_pin` in plaintext (`src/db/schema.ts:24`). Anon can currently read *and rewrite* it (`docs/architecture/DATABASE.md:664`), which defeats the kiosk exit PIN entirely |
| 4 | `stages`, `cohorts` | The admit RPC (§4.3) reads both. Lock them before the write path that depends on them |
| 5 | **`inquiries`** — this feature | Technically insertable after step 1; its *value* requires steps 2–4 |
| 6 | `participants`, `sponsors` | The bulk of the PII. Depends on step 2's helpers |
| 7 | Leaf tables — `attendance`, `sacraments_received`, `stage_transitions` | No `parish_id`; each needs a correlated subquery through `participants` (`docs/architecture/DATABASE.md:532-540`). **Add the indexes from DB-5 first** or the policies will dominate query time — there are currently zero non-PK indexes in the database. `stage_transitions` gets INSERT-only, no UPDATE/DELETE |
| 8 | **Retire `src/db/setup-rls.ts`** | Delete the file. Move all policy DDL into numbered migrations. As long as that script exists, anyone running `pnpm tsx src/db/setup-rls.ts` re-opens all ten tables in one command — and §1.2 explains why adding `inquiries` to its array would silently expose the queue |
| 9 | Add the CI guards from §7.5 | Makes the property permanent instead of point-in-time |
| 10 | **Kiosk remediation** — see below | Otherwise step 6 breaks the kiosk and SEC-4 gets rolled back |
| 11 | **SEC-5** — caller auth on the three existing service-role functions | Independent of this feature, but §6 sets the pattern they should adopt |

### 5.6 The kiosk will break, and that is the real risk to this plan

The kiosk (`src/routes/kiosk/$sessionId.tsx`) is an unattended lobby tablet that reads the
participant roster with the anon key and no login. It works *today only because of*
`USING (true)`. The moment step 6 scopes `participants` `TO authenticated`, **the kiosk goes blank.**

This is the most likely way SEC-4 gets reverted. Someone will find the kiosk broken in production,
and the fastest fix will be to re-add a permissive policy — putting the database back exactly where
it started, with the inquiry queue now exposed too.

Plan for it explicitly: the kiosk is the *same problem as this feature, mirrored* — an anonymous
surface that needs a narrow read instead of a narrow write. It should get the same treatment: a
`SECURITY DEFINER` RPC returning only the roster for one session id, with `EXECUTE` granted to a
kiosk-device role rather than `anon`. Fixing PRIV-1 (`src/routes/kiosk/$sessionId.tsx:47-49`, where a
null cohort renders every participant in the database) is a prerequisite, since that RPC must take a
non-optional scope argument.

---

## 6. Service-role handling

The chosen architecture uses the service-role key, so this section is mandatory rather than
theoretical.

### 6.1 How the caller is authenticated: it isn't — and that is the design

Stated plainly, because it is the single most important sentence here:

> **The caller of `submitInquiry` is an anonymous member of the public. There is no identity to
> authenticate, and any design that pretends otherwise is lying to itself.**

This is categorically different from the three existing service-role functions, and the difference is
what makes it acceptable:

| | Existing functions | `submitInquiry` |
|---|---|---|
| Sites | `src/lib/server/manage-team-member.ts:19-20` (`updateTeamMember`), `:52-53` (`removeTeamMember`), `src/lib/server/invite-team-member.ts:18-19` (`inviteTeamMember`) | new |
| Action | **Privileged** — mutate roles, delete `auth.users`, send invitations | **Unprivileged and additive** — insert one row into one table |
| Claimed identity | A caller **claims** to be staff with `users:manage`; nothing verifies it. `updateTeamMember` accepts an arbitrary `memberId` and `role` (`manage-team-member.ts:7-12`) | None claimed, none needed |
| Worst case | **Total compromise.** Self-invite then self-promote to `director` — [SEC-6](../../BACKLOG.md#p0--blockers) | Spam rows in a moderation queue |
| Correct fix | **Authenticate the caller** (SEC-5) | **Constrain the call** (§6.2) |

So the failure at `manage-team-member.ts:19-20,52-53` is *missing authorization on a privileged
action*. `submitInquiry` has no privileged action to authorize. Substituting identity checks for the
constraints below would be cargo-culting; the controls have to match the actual threat, which is
volume and content, not privilege.

### 6.2 Containment rules for the service-role client

Non-negotiable, and each should be a review-checklist item:

1. **One statement, one table.** The function performs exactly one `INSERT` into `inquiries` — ideally
   by calling the `submit_inquiry()` definer RPC (§3.4) rather than a raw `.from().insert()`, so the
   row is assembled in-database. It must never call `.update()`, `.delete()`, or any
   `supabaseAdmin.auth.admin.*` method. That last prohibition matters: `supabaseAdmin.auth.admin` is
   already reachable from server code (`invite-team-member.ts:22`,
   `manage-team-member.ts:32,66`), so the capability is one import away.
2. **No client value reaches a privileged column.** `parish_id` is resolved server-side from the
   route slug against an allow-list. `status`, `source`, `created_at`, `derived_type`,
   `participant_id`, `reviewed_by`, `reviewed_at` are server-set or defaulted. The handler takes a
   Zod-validated DTO of *only* the public form fields and constructs the row literal itself — it never
   spreads a client object into the insert.
3. **The service-role client stays in a module that takes no identity parameter.**
   `src/lib/supabase-admin.ts:1` already enforces server-only via
   `import "@tanstack/react-start/server-only"`; keep `submitInquiry` in its own file
   (`src/lib/server/submit-inquiry.ts`) that imports nothing identity-shaped. Proposed standing rule:
   *any module importing `supabaseAdmin` either authenticates its caller (SEC-5) or performs a single
   additive write with zero client-controlled privileged fields — and states which, in a comment at
   the top.*
4. **Abuse controls run before the database is touched**, in this order: honeypot field → minimum
   time-on-form → Turnstile/hCaptcha server-side verification → per-IP and per-fingerprint rate limit
   → payload size cap → Zod validation → insert.
5. **Log every submission** with the salted IP hash, timestamp, and outcome — to application logs, not
   to `inquiries`. Rate-limit trips must be observable; a silent limiter is indistinguishable from a
   broken form.
6. **Never log the payload.** It contains Art. 9 data.

### 6.3 Response shape

The handler returns a constant `200 { ok: true }` on **every** path — success, duplicate, validation
failure, captcha failure, rate-limit rejection. No field-level errors, no counts, no ids. Client-side
validation carries the UX; the server carries the security, and it says nothing.

This single rule closes the enumeration channels in §3.5 Property 2 that (a) and (b2) must each close
separately and keep closed forever.

---

## 7. Verification checklist

Run every item. Mark ✅ only on observed output — several claims in this document are about
PostgreSQL behaviour that varies by version and configuration, and the point of a checklist is to
stop trusting the prose.

**Runnable today:** §7.1, §7.2, §7.5.
**Blocked on SEC-3:** §7.3, §7.4 — no JWT can be minted for a real staff user until then.

### 7.1 As `anon`, over HTTP (the real attack surface)

Use `curl` against PostgREST with the anon key. Do **not** test only through `supabase-js`, which
sets safe defaults the attacker will not.

```bash
export URL="https://<project>.supabase.co"
export ANON="<anon key>"

# 1. Read the queue.                                    EXPECT: 401/403, code 42501
curl -s -o /dev/null -w '%{http_code}\n' \
  "$URL/rest/v1/inquiries?select=*" -H "apikey: $ANON" -H "Authorization: Bearer $ANON"

# 2. Insert directly, bypassing the server function.    EXPECT: 401/403, code 42501
curl -s "$URL/rest/v1/inquiries" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "Content-Type: application/json" \
  -d '{"first_name":"A","last_name":"B","email":"a@b.test","parish_id":"<parish>","consent_at":"now()"}'

# 3. Insert with forced read-back.                      EXPECT: error, EMPTY BODY.
#    This is the single most important assertion in this document.
curl -s "$URL/rest/v1/inquiries" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "Prefer: return=representation" -H "Content-Type: application/json" \
  -d '{"first_name":"A","last_name":"B"}'

# 4. Call the RPC directly, routing around the rate limiter.  EXPECT: 404 or 42501
curl -s "$URL/rest/v1/rpc/submit_inquiry" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "Content-Type: application/json" -d '{"payload":{}}'

# 5. Call the admit RPC as anon.                        EXPECT: 404 or 42501
curl -s "$URL/rest/v1/rpc/admit_inquiry" -H "apikey: $ANON" -H "Authorization: Bearer $ANON" \
  -H "Content-Type: application/json" -d '{"p_inquiry_id":"<uuid>","p_type":"catechumen"}'

# 6. UPDATE and DELETE.                                 EXPECT: 42501 on both
curl -s -X PATCH "$URL/rest/v1/inquiries?id=eq.<uuid>" -H "apikey: $ANON" \
  -H "Authorization: Bearer $ANON" -H "Content-Type: application/json" -d '{"status":"admitted"}'
curl -s -X DELETE "$URL/rest/v1/inquiries?id=eq.<uuid>" -H "apikey: $ANON" \
  -H "Authorization: Bearer $ANON"
```

### 7.2 Enumeration probes (as an anonymous member of the public)

```bash
# 7. Filtered read on a KNOWN vs UNKNOWN email — responses must be byte-identical.
for e in known@example.org nobody-$RANDOM@example.org; do
  curl -s -w ' | %{http_code} | %{time_total}s\n' \
    "$URL/rest/v1/inquiries?select=id&email=eq.$e" -H "apikey: $ANON" -H "Authorization: Bearer $ANON"
done
```

- [ ] **8.** Submit the same email through the public form twice. Both responses are byte-identical
      (`200 {"ok":true}`) and latencies are within noise. `select count(*) from inquiries where
      email = '...'` shows **2** rows — duplicates are stored, not rejected.
- [ ] **9.** Submit with `status`, `parish_id`, `derived_type`, and `reviewed_by` injected into the
      JSON body. Response unchanged; the stored row has `status='new'`, `derived_type IS NULL`,
      `reviewed_by IS NULL`, and the `parish_id` derived from the route — not the injected one.
- [ ] **10.** Submit with a 10 MB `message`. Rejected at the size cap, with the same constant `200`.
- [ ] **11.** Submit 100 times in 60 seconds from one IP. Rate limiter trips; responses stay a
      constant `200`; the trip is visible in application logs.
- [ ] **12.** `select conname from pg_constraint where conrelid = 'inquiries'::regclass and
      contype = 'u';` → **zero rows** (no unique constraint to serve as an oracle).
- [ ] **13.** Read every `WITH CHECK` expression on `inquiries` and confirm none contains `SELECT`:
      `select policyname, with_check from pg_policies where tablename = 'inquiries';`

### 7.3 As staff — blocked on SEC-3

In `psql`, impersonate a JWT. `auth.uid()` reads `request.jwt.claims ->> 'sub'`.

```sql
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"<DIRECTOR_PROFILE_UUID>","role":"authenticated"}';
select auth.uid(), auth_role(), auth_parish_id();     -- must all be non-null
select count(*) from inquiries;                        -- own parish only
rollback;
```

- [ ] **14.** Director: `select count(*) from inquiries` equals the count of own-parish rows.
- [ ] **15.** Seed a second parish with one inquiry. Director's `select *` **excludes** it.
- [ ] **16.** Coordinator: same reads as director.
- [ ] **17.** **Catechist: `select count(*) from inquiries` → `0`.**
- [ ] **18.** **Readonly: `select count(*) from inquiries` → `0`.**
- [ ] **19.** Coordinator `update inquiries set status='contacted' where id=<own>` → **1 row**;
      `reviewed_by` and `reviewed_at` are populated by the trigger, not by the statement.
- [ ] **20.** Coordinator `update inquiries set derived_type='catechumen'` → **raises `42501`**
      (trigger, §4.3).
- [ ] **21.** Director `update inquiries set derived_type='catechumen'` → succeeds.
- [ ] **22.** Director `update inquiries set parish_id='<other parish>'` → **raises `42501`**
      (trigger immutability check; the policy `WITH CHECK` is the second line of defence).
- [ ] **23.** Director `update inquiries ... where id = <other parish's row>` → **0 rows**.
- [ ] **24.** Every role: `delete from inquiries` → `42501` or 0 rows. **No role can delete.**
- [ ] **25.** Catechist calls `admit_inquiry(...)` → `42501`.
- [ ] **26.** Coordinator calls `admit_inquiry(...)` → `42501`.
- [ ] **27.** Director calls `admit_inquiry(...)` on another parish's inquiry → `42501`, and the
      error is **identical** to the nonexistent-id error (no cross-tenant oracle).
- [ ] **28.** Director calls `admit_inquiry(...)` twice on the same inquiry → same `participant_id`
      both times, exactly **one** `participants` row created (idempotence).
- [ ] **29.** Director calls `admit_inquiry` with `p_type='confirmation_candidate'` and an `ocia`
      stage → `22023`.

### 7.4 Grant-layer assertions — blocked on SEC-3 only for the `authenticated` rows

```sql
select has_table_privilege('anon', 'inquiries', 'SELECT') as anon_select,  -- false
       has_table_privilege('anon', 'inquiries', 'INSERT') as anon_insert,  -- false
       has_table_privilege('anon', 'inquiries', 'UPDATE') as anon_update,  -- false
       has_table_privilege('anon', 'inquiries', 'DELETE') as anon_delete,  -- false
       has_table_privilege('authenticated', 'inquiries', 'DELETE') as auth_delete;  -- false

select has_function_privilege('anon', 'submit_inquiry(jsonb)', 'EXECUTE');           -- false
select has_function_privilege('anon', 'admit_inquiry(uuid,text,uuid,text)', 'EXECUTE'); -- false
select has_function_privilege('anon', 'auth_role()', 'EXECUTE');                     -- false
```

### 7.5 Standing CI assertions — runnable today, and the reason this stays fixed

Add as a test that fails the build. These are the guards that stop §1.2 from happening again.

```sql
-- A. No policy anywhere may be granted to PUBLIC.   EXPECT: 0 rows
select schemaname, tablename, policyname, roles
from pg_policies
where schemaname = 'public' and 'public' = any(roles);
-- Today this returns TEN rows, one per table (src/db/setup-rls.ts:33-35).
-- It must return zero before this feature ships.

-- B. Every public-schema table has RLS enabled.     EXPECT: 0 rows
select c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;

-- C. Every RLS-enabled table has at least one policy (else it is deny-all by accident).
select c.relname
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
  and not exists (select 1 from pg_policy p where p.polrelid = c.oid);

-- D. Every SECURITY DEFINER function pins search_path.  EXPECT: 0 rows
select p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and (p.proconfig is null or not (p.proconfig @> array['search_path=public']));
-- Today this returns resolve_unmarked_attendance (src/db/setup-functions.ts:14-25).

-- E. `inquiries` must never appear in the dev-RLS script.
--    Shell assertion, not SQL:
--        ! grep -q 'inquiries' src/db/setup-rls.ts
--    Better: delete src/db/setup-rls.ts entirely (§5, step 8).

-- F. Does the migration/seed role bypass RLS? Determines whether FORCE RLS (§3.2) is safe.
select rolname, rolbypassrls from pg_roles
where rolname in ('postgres', 'service_role', 'authenticator', 'anon', 'authenticated');
```

---

## 8. Summary of decisions

| # | Decision | Rationale |
|---|---|---|
| 1 | **Ship after SEC-3, not before** | "Only authenticated staff may read" is unimplementable when no staff member is authenticated |
| 2 | **Server function (b1), not anon INSERT (a) or anon RPC (b2)** | Only (b1) puts your own edge in the request path, and therefore only (b1) can rate-limit, captcha, or switch off a public write endpoint |
| 3 | **`anon` gets zero grants and zero policies on `inquiries`** | Two independent gates; the grant layer denies before RLS is consulted |
| 4 | **`REVOKE EXECUTE ... FROM anon` on `submit_inquiry`** | Otherwise the RPC is a second public endpoint that routes around the rate limiter |
| 5 | **No `UNIQUE` on `email`** | A unique constraint is an existence oracle for "is this person enquiring about conversion" |
| 6 | **Constant `200` response on every path** | Closes every remaining enumeration channel with one rule |
| 7 | **No `DELETE` policy for any role** | Intake records are append-only; spam is marked, not destroyed |
| 8 | **Director-only admission, enforced by trigger + RPC** | An RLS `UPDATE` policy cannot express "this column did not change"; and `derived_type='catechumen'` asserts someone was never baptized |
| 9 | **No marital status, birthdate, or address on the public form** | Minimise what a breach of a public endpoint yields |
| 10 | **`profiles` is locked before `inquiries` is trusted** | `auth_role()` reads `profiles`; the read policy is only as strong as the `profiles` write policy |
| 11 | **Plan kiosk remediation alongside SEC-4** | Otherwise SEC-4 breaks the kiosk and gets rolled back, taking this feature's guarantees with it |
