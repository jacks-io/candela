import { config } from "dotenv"
import { eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import { participants, sacramentsReceived } from "./schema"

config({ path: [".env.local", ".env"] })

const db = drizzle(process.env.DATABASE_URL!)

const MARRIAGE_STATUSES = [
    "single",
    "married_catholic",
    "married_civil",
    "divorced",
    "widowed",
    "annulled",
    "convalidation_needed",
] as const

async function seedRequirements() {
    console.log("Seeding marriage status & requirements checklist data...")

    // Fetch all participants
    const allParticipants = await db.select().from(participants)
    console.log(`Found ${allParticipants.length} participants`)

    // Deterministic but varied assignments based on index
    for (let i = 0; i < allParticipants.length; i++) {
        const p = allParticipants[i]

        // Assign marriage status — weighted toward common statuses
        const marriageWeights = [
            "single",            // 0, 7, 14
            "married_catholic",  // 1, 8, 15
            "married_civil",     // 2, 9, 16
            "single",            // 3, 10, 17
            "divorced",          // 4, 11
            "widowed",           // 5, 12
            "convalidation_needed", // 6, 13
        ] as const
        const marriageStatus = marriageWeights[i % marriageWeights.length]

        // Interview: completed for participants further along (stage 2+)
        // Use a mix — roughly 60% have completed interview
        const interviewCompleted = i % 5 !== 0 // 80% true

        // Birth certificate: roughly 50% provided
        const birthCertificateProvided = i % 2 === 0

        await db
            .update(participants)
            .set({
                marriageStatus,
                interviewCompleted,
                birthCertificateProvided,
            })
            .where(eq(participants.id, p.id))

        console.log(
            `  ${p.firstName} ${p.lastName}: ${marriageStatus}, interview=${interviewCompleted}, birthCert=${birthCertificateProvided}`,
        )
    }

    // Update sacrament records — set proof_provided for ~60% of baptism records
    const baptismRecords = await db
        .select()
        .from(sacramentsReceived)
    console.log(`\nFound ${baptismRecords.length} sacrament records`)

    for (let i = 0; i < baptismRecords.length; i++) {
        const s = baptismRecords[i]
        const proofProvided = i % 3 !== 0 // ~67% have proof

        await db
            .update(sacramentsReceived)
            .set({ proofProvided })
            .where(eq(sacramentsReceived.id, s.id))

        console.log(
            `  ${s.sacramentType} (${s.id.slice(0, 8)}...): proof=${proofProvided}`,
        )
    }

    console.log("\nRequirements seed complete!")
}

seedRequirements()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error("Seed requirements failed:", err)
        process.exit(1)
    })
