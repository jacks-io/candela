import { faker } from "@faker-js/faker"
import { config } from "dotenv"
import { eq, inArray } from "drizzle-orm"
import { drizzle } from "drizzle-orm/node-postgres"
import {
    attendance,
    cohorts,
    participants,
    sacramentsReceived,
    sessions,
    sponsors,
    stages,
    stageTransitions,
} from "./schema"

config({ path: [".env.local", ".env"] })

const db = drizzle(process.env.DATABASE_URL!)

// Seed faker for reproducible data
faker.seed(42)

const PARISH_ID = "58baf6e3-5381-4cf4-a5f8-de4cd122dda9"
const DIRECTOR_ID = "f96c807c-a7b2-4607-a4df-b047663ff920"

const DENOMINATIONS = [
    "Baptist",
    "Methodist",
    "Lutheran",
    "Presbyterian",
    "Episcopal",
    "Non-denominational",
    "Pentecostal",
    "Anglican",
]

const SESSION_TOPICS = [
    "Introduction to the Catholic Faith",
    "The Creed: What Catholics Believe",
    "The Sacraments of Initiation",
    "The Mass: Source and Summit",
    "Prayer and the Spiritual Life",
    "The Moral Life",
    "Catholic Social Teaching",
    "The Liturgical Year",
    "Scripture and Tradition",
    "Mary and the Saints",
    "The Ten Commandments",
    "Conscience and Sin",
]

async function seedData() {
    console.log("Seeding realistic data...")

    // ── Cleanup: remove old demo data for THIS PARISH ONLY ──
    //
    // These six deletes previously ran with no WHERE clause at all, so
    // `pnpm db:seed` destroyed every parish's participants, sponsors, sessions,
    // attendance, sacramental records and stage transitions — from a script
    // whose name gives no hint of it. attendance, sacraments_received and
    // stage_transitions carry no parish_id, so they are scoped through their
    // participants. (BACKLOG DATA-4)
    console.log(`Cleaning up old data for parish ${PARISH_ID}...`)

    const parishParticipants = await db
        .select({ id: participants.id })
        .from(participants)
        .where(eq(participants.parishId, PARISH_ID))
    const participantIds = parishParticipants.map((p) => p.id)

    if (participantIds.length > 0) {
        await db
            .delete(attendance)
            .where(inArray(attendance.participantId, participantIds))
        await db
            .delete(stageTransitions)
            .where(inArray(stageTransitions.participantId, participantIds))
        await db
            .delete(sacramentsReceived)
            .where(inArray(sacramentsReceived.participantId, participantIds))
    }

    await db.delete(sessions).where(eq(sessions.parishId, PARISH_ID))
    await db.delete(participants).where(eq(participants.parishId, PARISH_ID))
    await db.delete(sponsors).where(eq(sponsors.parishId, PARISH_ID))
    await db.delete(cohorts).where(eq(cohorts.parishId, PARISH_ID))
    console.log("Cleanup complete")

    // 1. Fetch existing stages (ordered by sort_order)
    const existingStages = await db
        .select()
        .from(stages)
        .orderBy(stages.sortOrder)
    if (existingStages.length === 0) {
        throw new Error("No stages found. Run seed.ts first.")
    }
    console.log(`Found ${existingStages.length} stages`)

    // 1b. Seed cohorts
    const createdCohorts = await db
        .insert(cohorts)
        .values([
            { name: "2024-2025", isActive: false, parishId: PARISH_ID },
            { name: "2025-2026", isActive: true, parishId: PARISH_ID },
        ])
        .returning()
    const activeCohort = createdCohorts.find((c) => c.isActive)!
    console.log(
        `Created ${createdCohorts.length} cohorts (active: ${activeCohort.name})`,
    )

    // 2. Create 12 sponsors
    const sponsorData = Array.from({ length: 12 }, () => {
        const firstName = faker.person.firstName()
        const lastName = faker.person.lastName()
        return {
            firstName,
            lastName,
            email: faker.internet.email({ firstName, lastName }).toLowerCase(),
            phone: faker.phone.number({ style: "national" }),
            isParishMember: faker.datatype.boolean(0.8),
            parishId: PARISH_ID,
            cohortId: activeCohort.id,
            notes: faker.datatype.boolean(0.3) ? faker.lorem.sentence() : null,
        }
    })

    const createdSponsors = await db
        .insert(sponsors)
        .values(sponsorData)
        .returning()
    console.log(`Created ${createdSponsors.length} sponsors`)

    // Separate stages by track
    const ociaStages = existingStages.filter(
        (s) => (s.track ?? "ocia") === "ocia",
    )
    const confirmationStages = existingStages.filter(
        (s) => s.track === "confirmation",
    )

    // 3. Create 18 participants
    const participantData = Array.from({ length: 18 }, () => {
        const firstName = faker.person.firstName()
        const lastName = faker.person.lastName()
        const type = faker.helpers.weightedArrayElement([
            { value: "catechumen" as const, weight: 5 },
            { value: "candidate" as const, weight: 4 },
            { value: "confirmation_candidate" as const, weight: 2 },
        ])
        const trackStages =
            type === "confirmation_candidate" ? confirmationStages : ociaStages
        const stageIndex = faker.number.int({
            min: 0,
            max: Math.max(0, trackStages.length - 2),
        }) // skip last stage (completed/confirmed)
        const status = faker.helpers.weightedArrayElement([
            { value: "active" as const, weight: 8 },
            { value: "inactive" as const, weight: 1 },
            { value: "withdrawn" as const, weight: 1 },
        ])

        return {
            firstName,
            lastName,
            email: faker.datatype.boolean(0.8)
                ? faker.internet.email({ firstName, lastName }).toLowerCase()
                : null,
            phone: faker.datatype.boolean(0.7)
                ? faker.phone.number({ style: "national" })
                : null,
            address: faker.datatype.boolean(0.6)
                ? faker.location.streetAddress()
                : null,
            city: faker.datatype.boolean(0.6) ? faker.location.city() : null,
            state: faker.datatype.boolean(0.6)
                ? faker.location.state({ abbreviated: true })
                : null,
            zip: faker.datatype.boolean(0.6) ? faker.location.zipCode() : null,
            dateOfBirth: faker.datatype.boolean(0.5)
                ? faker.date
                      .birthdate({ min: 18, max: 70, mode: "age" })
                      .toISOString()
                      .split("T")[0]
                : null,
            type,
            currentStageId: trackStages[stageIndex].id,
            status,
            denominationOfOrigin:
                type === "candidate"
                    ? faker.helpers.arrayElement(DENOMINATIONS)
                    : type === "confirmation_candidate"
                      ? "Catholic"
                      : null,
            cohortYear: "2025-2026",
            sponsorId: faker.datatype.boolean(0.6)
                ? faker.helpers.arrayElement(createdSponsors).id
                : null,
            parishId: PARISH_ID,
            notes: faker.datatype.boolean(0.3)
                ? faker.lorem.sentences(2)
                : null,
        }
    })

    const createdParticipants = await db
        .insert(participants)
        .values(participantData)
        .returning()
    console.log(`Created ${createdParticipants.length} participants`)

    // 4. Create 10 sessions (weekly over past 10 weeks, with 2 upcoming)
    const sessionData = Array.from({ length: 10 }, (_, i) => {
        const date = new Date()
        // Sessions 1-8 are in the past, 9-10 are upcoming
        const weeksOffset = 8 - i // 8 weeks ago → 2 weeks ahead
        date.setDate(date.getDate() - weeksOffset * 7)
        return {
            date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
            topic: SESSION_TOPICS[i % SESSION_TOPICS.length],
            catechistId: DIRECTOR_ID,
            parishId: PARISH_ID,
            cohortId: activeCohort.id,
            notes: faker.datatype.boolean(0.4) ? faker.lorem.sentence() : null,
        }
    })

    const createdSessions = await db
        .insert(sessions)
        .values(sessionData)
        .returning()
    console.log(`Created ${createdSessions.length} sessions`)

    // 5. Create attendance records (for past sessions only)
    const activeParticipants = createdParticipants.filter(
        (p) => p.status === "active",
    )
    const pastSessions = createdSessions.filter(
        (s) =>
            s.date <
            `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}`,
    )

    const attendanceData = pastSessions.flatMap((session) =>
        activeParticipants.map((p) => ({
            sessionId: session.id,
            participantId: p.id,
            status: faker.helpers.weightedArrayElement([
                { value: "present" as const, weight: 7 },
                { value: "absent" as const, weight: 2 },
                { value: "excused" as const, weight: 1 },
            ]),
        })),
    )

    if (attendanceData.length > 0) {
        await db.insert(attendance).values(attendanceData)
        console.log(`Created ${attendanceData.length} attendance records`)
    }

    // 6. Create stage transitions (for participants past the first stage)
    const transitionData = createdParticipants
        .filter((p) => {
            const pStages =
                (p.type as string) === "confirmation_candidate"
                    ? confirmationStages
                    : ociaStages
            const idx = pStages.findIndex((s) => s.id === p.currentStageId)
            return idx > 0 // has progressed past first stage
        })
        .map((p) => {
            const pStages =
                (p.type as string) === "confirmation_candidate"
                    ? confirmationStages
                    : ociaStages
            const currentIdx = pStages.findIndex(
                (s) => s.id === p.currentStageId,
            )
            const fromStage = currentIdx > 0 ? pStages[currentIdx - 1] : null
            const toStage = pStages[currentIdx]
            return {
                participantId: p.id,
                fromStageId: fromStage?.id ?? null,
                toStageId: toStage.id,
                date: (() => {
                    const d = faker.date.recent({ days: 90 })
                    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
                })(),
                riteName:
                    (p.type as string) === "confirmation_candidate"
                        ? currentIdx === 1
                            ? "Enrollment for Confirmation"
                            : null
                        : currentIdx === 1
                          ? "Rite of Acceptance"
                          : currentIdx === 2
                            ? "Rite of Election"
                            : null,
                recordedBy: DIRECTOR_ID,
                notes: null,
            }
        })

    if (transitionData.length > 0) {
        await db.insert(stageTransitions).values(transitionData)
        console.log(`Created ${transitionData.length} stage transitions`)
    }

    // 7. Create sacraments received (baptism records for candidates & confirmation candidates)
    const sacramentData = createdParticipants
        .filter(
            (p) =>
                p.type === "candidate" || p.type === "confirmation_candidate",
        )
        .map((p) => ({
            participantId: p.id,
            sacramentType: "baptism" as const,
            dateReceived: (() => {
                const d = faker.date.past({ years: 10 })
                return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
            })(),
            location:
                p.type === "confirmation_candidate"
                    ? faker.helpers.arrayElement([
                          "St. Michael's Catholic Church",
                          "Our Lady of Guadalupe",
                          "Sacred Heart Catholic Church",
                      ])
                    : faker.helpers.arrayElement([
                          "First Baptist Church",
                          "Grace Methodist",
                          "St. Paul Lutheran",
                          "Community Bible Church",
                      ]),
            minister:
                p.type === "confirmation_candidate"
                    ? `Fr. ${faker.person.lastName()}`
                    : `Rev. ${faker.person.lastName()}`,
            notes:
                p.type === "confirmation_candidate"
                    ? "Baptized Catholic, seeking Confirmation"
                    : "Prior to entering OCIA",
        }))

    if (sacramentData.length > 0) {
        await db.insert(sacramentsReceived).values(sacramentData)
        console.log(`Created ${sacramentData.length} sacrament records`)
    }

    console.log("\nSeed data complete!")
    console.log(
        `  ${createdSponsors.length} sponsors, ${createdParticipants.length} participants`,
    )
    console.log(
        `  ${createdSessions.length} sessions, ${attendanceData.length} attendance records`,
    )
    console.log(
        `  ${transitionData.length} transitions, ${sacramentData.length} sacraments`,
    )
}

seedData()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error("Seed data failed:", err)
        process.exit(1)
    })
