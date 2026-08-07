import { config } from "dotenv"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { parishes, profiles } from "./schema"

config({ path: [".env.local", ".env"] })

const db = drizzle(process.env.DATABASE_URL!)

async function seedProfiles() {
    console.log("Seeding profiles...")

    // Get the parish
    const [parish] = await db.select().from(parishes).limit(1)
    if (!parish) {
        console.error("No parish found. Run db:seed first.")
        process.exit(1)
    }

    console.log(`Using parish: ${parish.name} (${parish.id})`)

    // Create demo profiles (using fixed UUIDs for predictability)
    const demoProfiles = [
        {
            id: "f96c807c-a7b2-4607-a4df-b047663ff920",
            email: "director@example.org",
            fullName: "Demo Director",
            role: "director" as const,
            parishId: parish.id,
        },
        {
            id: "cf2954e6-92e2-4bcf-9948-40a9605d6311",
            email: "catechist@example.org",
            fullName: "Demo Catechist",
            role: "catechist" as const,
            parishId: parish.id,
        },
        {
            id: "a209808e-38d4-4ced-ab27-cd908c68924f",
            email: "viewer@example.org",
            fullName: "Demo Viewer",
            role: "readonly" as const,
            parishId: parish.id,
        },
    ]

    for (const profile of demoProfiles) {
        await db
            .insert(profiles)
            .values(profile)
            .onConflictDoUpdate({
                target: profiles.id,
                set: {
                    email: profile.email,
                    fullName: profile.fullName,
                    role: profile.role,
                },
            })
        console.log(`  Upserted: ${profile.fullName} (${profile.role})`)
    }

    console.log("Profile seeding complete!")
}

seedProfiles()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error("Seed failed:", err)
        process.exit(1)
    })
