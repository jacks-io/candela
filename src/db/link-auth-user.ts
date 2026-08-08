/**
 * Attach a Supabase Auth user to a Candela staff profile.
 *
 *     pnpm tsx src/db/link-auth-user.ts <email> [role] [full name]
 *
 * Run this AFTER creating the auth user in the Supabase dashboard
 * (Authentication → Users → Add user, with "Auto Confirm User" ticked).
 * The password is set there, by a human, and never passes through this script.
 *
 * Two cases, both handled:
 *
 *   1. A profile already exists with that email — its primary key is REPOINTED
 *      to the new auth.users.id via link_profile_to_auth_user(). It is not
 *      duplicated: eight foreign keys reference profiles(id) and carry the
 *      history (who recorded a rite, who took attendance, who created a
 *      participant). Migration 0010 added ON UPDATE CASCADE to all eight so the
 *      repoint carries that history with it.
 *
 *   2. No profile exists — one is created with id = auth.users.id.
 *
 * `src/lib/auth.tsx` fails closed: a session with no matching profile row, or a
 * role it does not recognise, gets no access at all. So this script is the step
 * that turns "can sign in" into "can actually use the app".
 */
import { config } from "dotenv"
import pg from "pg"

config({ path: [".env.local", ".env"] })

const VALID_ROLES = [
    "director",
    "coordinator",
    "catechist",
    "readonly",
] as const
type Role = (typeof VALID_ROLES)[number]

const [, , emailArg, roleArg = "director", ...nameParts] = process.argv
const email = emailArg?.trim().toLowerCase()
const role = roleArg as Role
const fullName = nameParts.join(" ").trim()

if (!email) {
    console.error(
        "usage: pnpm tsx src/db/link-auth-user.ts <email> [role] [full name]",
    )
    console.error(`       role is one of: ${VALID_ROLES.join(", ")}`)
    process.exit(1)
}
if (!VALID_ROLES.includes(role)) {
    console.error(
        `invalid role "${role}" — expected one of ${VALID_ROLES.join(", ")}`,
    )
    process.exit(1)
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL })
const client = await pool.connect()

try {
    const { rows: users } = await client.query<{ id: string; email: string }>(
        "SELECT id, email FROM auth.users WHERE lower(email) = $1",
        [email],
    )

    if (users.length === 0) {
        console.error(`No auth user found for ${email}.`)
        console.error("")
        console.error("Create one first — Supabase dashboard:")
        console.error("  Authentication → Users → Add user")
        console.error("  • Email:    " + email)
        console.error("  • Password: choose your own")
        console.error("  • Tick 'Auto Confirm User', or you cannot sign in")
        process.exit(1)
    }
    if (users.length > 1) {
        console.error(
            `${users.length} auth users share ${email}. Resolve by hand.`,
        )
        process.exit(1)
    }

    const authUser = users[0]

    // Name the parish; do not guess it. Every RLS policy in this database keys
    // on parish_id, so a profile attached to the wrong tenant is a data leak,
    // not a typo. Silently taking the first row would work today, with one
    // parish, and quietly break the moment a second one exists.
    const { rows: parishes } = await client.query<{ id: string; name: string }>(
        "SELECT id, name FROM parishes ORDER BY name",
    )
    if (parishes.length === 0) throw new Error("no parish row exists")
    if (parishes.length > 1 && !process.env.PARISH_ID) {
        console.error(
            `${parishes.length} parishes exist — name the one you mean:`,
        )
        for (const p of parishes)
            console.error(`   PARISH_ID=${p.id}  # ${p.name}`)
        process.exit(1)
    }
    const parish = process.env.PARISH_ID
        ? parishes.find((p) => p.id === process.env.PARISH_ID)
        : parishes[0]
    if (!parish) throw new Error(`no parish with id ${process.env.PARISH_ID}`)
    console.log(`Parish: ${parish.name} (${parish.id})`)

    const { rows: existing } = await client.query<{ id: string; role: string }>(
        "SELECT id, role FROM profiles WHERE lower(email) = $1",
        [email],
    )

    await client.query("BEGIN")

    if (existing.length > 0) {
        if (existing[0].id === authUser.id) {
            console.log(`Already linked: ${email} → ${authUser.id}`)
        } else {
            await client.query("SELECT link_profile_to_auth_user($1)", [email])
            console.log(
                `Relinked existing ${existing[0].role} profile for ${email}`,
            )
            console.log(`  ${existing[0].id} → ${authUser.id}`)
        }
    } else {
        await client.query(
            `INSERT INTO profiles (id, email, full_name, role, parish_id)
             VALUES ($1, $2, $3, $4, $5)`,
            [
                authUser.id,
                authUser.email,
                fullName || email.split("@")[0],
                role,
                parish.id,
            ],
        )
        console.log(`Created ${role} profile for ${email}`)
        console.log(`  id ${authUser.id} · parish ${parish.name}`)
    }

    await client.query("COMMIT")

    const { rows: check } = await client.query(
        `SELECT p.id, p.email, p.full_name, p.role
         FROM profiles p JOIN auth.users u ON u.id = p.id
         WHERE lower(p.email) = $1`,
        [email],
    )
    console.log("")
    console.log(
        check.length === 1
            ? `✅ ${check[0].email} can now sign in as ${check[0].role}.`
            : "⚠️  Profile and auth user are still not linked — check by hand.",
    )
} catch (error) {
    await client.query("ROLLBACK")
    console.error("ROLLED BACK:", (error as Error).message)
    process.exitCode = 1
} finally {
    client.release()
    await pool.end()
}
