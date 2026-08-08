/**
 * BACKLOG SEC-4 — this script is retired. It no longer does anything.
 *
 * It used to loop over the ten original tables and run, on each:
 *
 *     ALTER TABLE <t> ENABLE ROW LEVEL SECURITY;
 *     CREATE POLICY "Allow all for dev" ON <t> FOR ALL USING (true) WITH CHECK (true);
 *
 * with no `TO` clause — so the policy was granted to PUBLIC, which on Supabase
 * includes `anon`, and the anon key ships in the browser bundle.
 *
 * Running it today would be worse than useless: permissive policies are OR-ed,
 * so a single `FOR ALL USING (true)` would sit alongside every policy in
 * drizzle/0011_rls_all_tables.sql and re-open all ten tables to the public
 * internet. No error, no failing test, no visible change in the app.
 *
 * RLS now lives in journalled migrations, where it can be reviewed in a diff
 * and cannot be re-applied by accident:
 *
 *     drizzle/0006_inquiries_rls.sql          inquiries + auth_parish_id/auth_role
 *     drizzle/0007_revoke_excess_inquiries_grants.sql
 *     drizzle/0011_rls_all_tables.sql         the other ten tables
 *
 * Apply them with `pnpm db:migrate`. Never `pnpm db:push`.
 *
 * The file is kept rather than deleted so that anyone following an older
 * runbook step ("Step 8 — Apply RLS") lands on this explanation instead of a
 * "module not found" they might work around.
 */

console.error(
    [
        "src/db/setup-rls.ts is retired and does nothing.",
        "",
        'It created "Allow all for dev" policies with no TO clause, granting full',
        "CRUD on all ten tables to `anon`. Running it now would OR that policy",
        "with the real ones and re-open the database to anyone holding the anon",
        "key — which is every visitor.",
        "",
        "RLS is applied by migration. Run:  pnpm db:migrate",
        "See drizzle/0011_rls_all_tables.sql.",
    ].join("\n"),
)

process.exit(1)
