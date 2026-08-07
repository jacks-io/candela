import { config } from "dotenv"
import pg from "pg"

config({ path: [".env.local", ".env"] })

const pool = new pg.Pool({
    connectionString: process.env.DATABASE_URL,
})

async function setupFunctions() {
    const client = await pool.connect()
    try {
        await client.query(`
            create or replace function resolve_unmarked_attendance()
            returns void
            language sql
            security definer
            as $$
                update attendance
                set status = 'absent'
                from sessions
                where attendance.session_id = sessions.id
                  and attendance.status = 'unmarked'
                  and sessions.date < current_date;
            $$;
        `)
        console.log("Created function: resolve_unmarked_attendance()")

        console.log("Function setup complete!")
    } finally {
        client.release()
        await pool.end()
    }
}

setupFunctions()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error("Function setup failed:", err)
        process.exit(1)
    })
