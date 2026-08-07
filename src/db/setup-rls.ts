import { config } from "dotenv"
import pg from "pg"

config({ path: [".env.local", ".env"] })

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
})

async function setupRLS() {
    const client = await pool.connect()
    try {
        // For development, allow full access via anon key
        // TODO: Add proper RLS policies before production
        const tables = [
            "parishes",
            "profiles",
            "stages",
            "participants",
            "sponsors",
            "sacraments_received",
            "sessions",
            "attendance",
            "stage_transitions",
            "cohorts",
        ]

        for (const table of tables) {
            await client.query(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`)
            await client.query(
                `DROP POLICY IF EXISTS "Allow all for dev" ON ${table}`,
            )
            await client.query(
                `CREATE POLICY "Allow all for dev" ON ${table} FOR ALL USING (true) WITH CHECK (true)`,
            )
            console.log(`  RLS enabled with dev policy on: ${table}`)
        }

        console.log("RLS setup complete!")
    } finally {
        client.release()
        await pool.end()
    }
}

setupRLS()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error("RLS setup failed:", err)
        process.exit(1)
    })
