import { faker } from "@faker-js/faker"
import type {
    Attendance,
    Participant,
    ParticipantWithRelations,
    Profile,
    SacramentReceived,
    Session,
    SessionWithRelations,
    Sponsor,
    Stage,
    StageTransition,
    StageTransitionWithDetails,
} from "./types"

// Seed faker for consistent mock data
faker.seed(42)

// ============================================================================
// Parish
// ============================================================================

const PARISH_ID = "00000000-0000-0000-0000-000000000001"

// ============================================================================
// Stages
// ============================================================================

export const mockStages: Stage[] = [
    {
        id: "stage-inquiry",
        name: "inquiry",
        displayName: "Inquiry Period",
        sortOrder: 1,
        isDefault: true,
        track: "ocia",
        parishId: PARISH_ID,
        createdAt: new Date("2024-09-01"),
    },
    {
        id: "stage-catechumenate",
        name: "catechumenate",
        displayName: "Catechumenate",
        sortOrder: 2,
        isDefault: true,
        track: "ocia",
        parishId: PARISH_ID,
        createdAt: new Date("2024-09-01"),
    },
    {
        id: "stage-purification",
        name: "purification",
        displayName: "Purification & Enlightenment",
        sortOrder: 3,
        isDefault: true,
        track: "ocia",
        parishId: PARISH_ID,
        createdAt: new Date("2024-09-01"),
    },
    {
        id: "stage-mystagogy",
        name: "mystagogy",
        displayName: "Mystagogy",
        sortOrder: 4,
        isDefault: true,
        track: "ocia",
        parishId: PARISH_ID,
        createdAt: new Date("2024-09-01"),
    },
    {
        id: "stage-completed",
        name: "completed",
        displayName: "Completed",
        sortOrder: 5,
        isDefault: true,
        track: "ocia",
        parishId: PARISH_ID,
        createdAt: new Date("2024-09-01"),
    },
]

// ============================================================================
// Profile (current user)
// ============================================================================

export const mockCurrentUser: Profile = {
    id: "user-director-001",
    email: "director@stmichaels.org",
    fullName: "Sarah Johnson",
    role: "director",
    parishId: PARISH_ID,
    createdAt: new Date("2024-08-01"),
}

// ============================================================================
// Sponsors
// ============================================================================

function generateSponsor(i: number): Sponsor {
    const firstName = faker.person.firstName()
    const lastName = faker.person.lastName()
    return {
        id: `sponsor-${String(i).padStart(3, "0")}`,
        firstName,
        lastName,
        email: faker.internet.email({ firstName, lastName }).toLowerCase(),
        phone: faker.phone.number({ style: "national" }),
        isParishMember: faker.datatype.boolean(0.8),
        parishId: PARISH_ID,
        notes: faker.datatype.boolean(0.3) ? faker.lorem.sentence() : null,
        createdAt: faker.date.past({ years: 1 }),
    }
}

export const mockSponsors: Sponsor[] = Array.from({ length: 12 }, (_, i) =>
    generateSponsor(i + 1),
)

// ============================================================================
// Participants
// ============================================================================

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

function generateParticipant(i: number): Participant {
    const firstName = faker.person.firstName()
    const lastName = faker.person.lastName()
    const type = faker.helpers.arrayElement([
        "catechumen",
        "candidate",
    ] as const)
    const stageIndex = faker.number.int({ min: 0, max: 3 })
    const status = faker.helpers.weightedArrayElement([
        { value: "active" as const, weight: 8 },
        { value: "inactive" as const, weight: 1 },
        { value: "withdrawn" as const, weight: 1 },
    ])

    return {
        id: `participant-${String(i).padStart(3, "0")}`,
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
        currentStageId: mockStages[stageIndex].id,
        status,
        denominationOfOrigin:
            type === "candidate"
                ? faker.helpers.arrayElement(DENOMINATIONS)
                : null,
        cohortYear: "2025-2026",
        sponsorId: faker.datatype.boolean(0.6)
            ? faker.helpers.arrayElement(mockSponsors).id
            : null,
        parishId: PARISH_ID,
        notes: faker.datatype.boolean(0.3) ? faker.lorem.sentences(2) : null,
        createdAt: faker.date.past({ years: 1 }),
        updatedAt: faker.date.recent({ days: 30 }),
    }
}

export const mockParticipants: Participant[] = Array.from(
    { length: 18 },
    (_, i) => generateParticipant(i + 1),
)

export const mockParticipantsWithRelations: ParticipantWithRelations[] =
    mockParticipants.map((p) => ({
        ...p,
        currentStage: mockStages.find((s) => s.id === p.currentStageId)!,
        sponsor: p.sponsorId
            ? (mockSponsors.find((s) => s.id === p.sponsorId) ?? null)
            : null,
    }))

// ============================================================================
// Sessions
// ============================================================================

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

function generateSession(i: number, weeksAgo: number): Session {
    const date = new Date()
    date.setDate(date.getDate() - weeksAgo * 7)
    return {
        id: `session-${String(i).padStart(3, "0")}`,
        date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`,
        topic: SESSION_TOPICS[i % SESSION_TOPICS.length],
        catechistId: mockCurrentUser.id,
        parishId: PARISH_ID,
        notes: faker.datatype.boolean(0.4) ? faker.lorem.sentence() : null,
        createdAt: date,
    }
}

export const mockSessions: Session[] = Array.from({ length: 10 }, (_, i) =>
    generateSession(i + 1, 10 - i),
)

export const mockSessionsWithRelations: SessionWithRelations[] =
    mockSessions.map((s) => ({
        ...s,
        catechist: mockCurrentUser,
        attendanceCount: faker.number.int({
            min: 10,
            max: mockParticipants.length,
        }),
    }))

// ============================================================================
// Attendance (for most recent sessions)
// ============================================================================

export const mockAttendance: Attendance[] = mockSessions.flatMap((session) =>
    mockParticipants
        .filter((p) => p.status === "active")
        .map((p) => ({
            id: `att-${session.id}-${p.id}`,
            sessionId: session.id,
            participantId: p.id,
            status: faker.helpers.weightedArrayElement([
                { value: "present" as const, weight: 7 },
                { value: "absent" as const, weight: 2 },
                { value: "excused" as const, weight: 1 },
            ]),
            notes: null,
            createdAt: new Date(session.date),
        })),
)

// ============================================================================
// Stage Transitions
// ============================================================================

export const mockStageTransitions: StageTransitionWithDetails[] =
    mockParticipants
        .filter((p) => {
            const idx = mockStages.findIndex((s) => s.id === p.currentStageId)
            return idx > 0
        })
        .map((p) => {
            const currentIdx = mockStages.findIndex(
                (s) => s.id === p.currentStageId,
            )
            const fromStage = currentIdx > 0 ? mockStages[currentIdx - 1] : null
            const toStage = mockStages[currentIdx]
            return {
                id: `transition-${p.id}`,
                participantId: p.id,
                fromStageId: fromStage?.id ?? null,
                toStageId: toStage.id,
                date: faker.date
                    .recent({ days: 90 })
                    .toISOString()
                    .split("T")[0],
                riteName:
                    currentIdx === 1
                        ? "Rite of Acceptance"
                        : currentIdx === 2
                          ? "Rite of Election"
                          : null,
                recordedBy: mockCurrentUser.id,
                notes: null,
                createdAt: faker.date.recent({ days: 90 }),
                fromStage,
                toStage,
                recordedByProfile: mockCurrentUser,
            }
        })

// ============================================================================
// Sacraments
// ============================================================================

export const mockSacraments: SacramentReceived[] = mockParticipants
    .filter(
        (p) =>
            p.type === "candidate" ||
            mockStages.findIndex((s) => s.id === p.currentStageId) >= 3,
    )
    .flatMap((p) => {
        const sacraments: SacramentReceived[] = []
        if (p.type === "candidate") {
            sacraments.push({
                id: `sac-${p.id}-baptism`,
                participantId: p.id,
                sacramentType: "baptism",
                dateReceived: faker.date
                    .past({ years: 10 })
                    .toISOString()
                    .split("T")[0],
                location: faker.helpers.arrayElement([
                    "First Baptist Church",
                    "Grace Methodist",
                    "St. Paul Lutheran",
                ]),
                minister: `Rev. ${faker.person.lastName()}`,
                notes: "Prior to entering OCIA",
                createdAt: faker.date.past({ years: 1 }),
            })
        }
        return sacraments
    })

// ============================================================================
// Helpers
// ============================================================================

export function getStageById(id: string): Stage | undefined {
    return mockStages.find((s) => s.id === id)
}

export function getParticipantsByStage(stageId: string): Participant[] {
    return mockParticipants.filter((p) => p.currentStageId === stageId)
}

export function getStageCounts(): Record<string, number> {
    const counts: Record<string, number> = {}
    for (const stage of mockStages) {
        counts[stage.id] = mockParticipants.filter(
            (p) => p.currentStageId === stage.id && p.status === "active",
        ).length
    }
    return counts
}
