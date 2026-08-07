import { config } from "dotenv"
import { drizzle } from "drizzle-orm/node-postgres"
import { DEFAULT_STAGES } from "../lib/default-stages"
import { parishes, stages } from "./schema"

config({ path: [".env.local", ".env"] })

const db = drizzle(process.env.DATABASE_URL!)

async function seed() {
    console.log("Seeding database...")

    // Create a default parish
    const [parish] = await db
        .insert(parishes)
        .values({
            name: "St. Michael's Catholic Church",
        })
        .returning()

    console.log(`Created parish: ${parish.name} (${parish.id})`)

    // Seed default stages for the parish
    const seededStages = await db
        .insert(stages)
        .values(
            DEFAULT_STAGES.map((stage) => ({
                ...stage,
                parishId: parish.id,
            })),
        )
        .returning()

    console.log(`Seeded ${seededStages.length} default stages`)

    console.log("Seeding complete!")
}

seed()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error("Seed failed:", err)
        process.exit(1)
    })
