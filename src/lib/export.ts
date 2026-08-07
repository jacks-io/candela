import type {
    Attendance,
    AttendanceWithParticipant,
    Participant,
    ParticipantWithRelations,
    Session,
    SessionWithRelations,
    Sponsor,
    Stage,
} from "./types"
import { MARRIAGE_STATUS_LABELS, PARTICIPANT_TYPE_SHORT_LABELS } from "./types"

// ============================================================================
// Shared helpers
// ============================================================================

type CellValue = string | number | null | undefined

async function downloadXlsx(
    sheetName: string,
    headers: string[],
    rows: CellValue[][],
    filename: string,
) {
    const ExcelJS = await import("exceljs")
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet(sheetName)

    // Header row
    const headerRow = ws.addRow(headers)
    headerRow.font = { bold: true }
    headerRow.eachCell((cell) => {
        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF3F4F6" },
        }
        cell.border = {
            bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
        }
    })

    // Data rows
    for (const row of rows) {
        ws.addRow(row.map((v) => v ?? ""))
    }

    // Auto-fit column widths (approximate)
    for (let i = 0; i < headers.length; i++) {
        let maxLen = headers[i].length
        for (const row of rows) {
            const val = row[i]
            if (val != null) {
                const len = String(val).length
                if (len > maxLen) maxLen = len
            }
        }
        ws.getColumn(i + 1).width = Math.min(maxLen + 3, 40)
    }

    const buffer = await wb.xlsx.writeBuffer()
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}

// ============================================================================
// Participant Roster Export
// ============================================================================

export async function exportParticipants(
    participants: ParticipantWithRelations[],
    filename = "ocia-participants.xlsx",
) {
    const headers = [
        "Last Name",
        "First Name",
        "Type",
        "Stage",
        "Status",
        "Email",
        "Phone",
        "Address",
        "City",
        "State",
        "ZIP",
        "Date of Birth",
        "Denomination of Origin",
        "Marriage Status",
        "Interview Completed",
        "Birth Certificate Provided",
        "Cohort Year",
        "Sponsor",
    ]

    const rows = participants.map((p) => [
        p.lastName,
        p.firstName,
        p.type,
        p.currentStage.displayName,
        p.status,
        p.email,
        p.phone,
        p.address,
        p.city,
        p.state,
        p.zip,
        p.dateOfBirth,
        p.denominationOfOrigin,
        p.marriageStatus
            ? MARRIAGE_STATUS_LABELS[
                  p.marriageStatus as keyof typeof MARRIAGE_STATUS_LABELS
              ]
            : null,
        p.interviewCompleted ? "Yes" : "No",
        p.birthCertificateProvided ? "Yes" : "No",
        p.cohortYear,
        p.sponsor ? `${p.sponsor.firstName} ${p.sponsor.lastName}` : null,
    ])

    await downloadXlsx("Participants", headers, rows, filename)
}

// ============================================================================
// Sponsor Roster Export
// ============================================================================

export async function exportSponsors(
    sponsors: Sponsor[],
    participants: Participant[],
    filename = "ocia-sponsors.xlsx",
) {
    const headers = [
        "Last Name",
        "First Name",
        "Email",
        "Phone",
        "Parish Member",
        "Assigned Participants",
        "Notes",
    ]

    const rows = sponsors.map((s) => {
        const assigned = participants
            .filter((p) => p.sponsorId === s.id)
            .map((p) => `${p.firstName} ${p.lastName}`)
            .join("; ")
        return [
            s.lastName,
            s.firstName,
            s.email,
            s.phone,
            s.isParishMember ? "Yes" : "No",
            assigned || null,
            s.notes,
        ]
    })

    await downloadXlsx("Sponsors", headers, rows, filename)
}

// ============================================================================
// Attendance Export
// ============================================================================

export async function exportAttendance(
    sessions: Session[],
    attendance: Attendance[],
    participants: Participant[],
    filename = "ocia-attendance.xlsx",
) {
    const participantMap = new Map(participants.map((p) => [p.id, p]))

    const headers = [
        "Session Date",
        "Session Topic",
        "Participant Last Name",
        "Participant First Name",
        "Status",
    ]

    const rows: (string | null)[][] = []
    for (const session of sessions) {
        const sessionRecords = attendance.filter(
            (a) => a.sessionId === session.id,
        )
        for (const record of sessionRecords) {
            const p = participantMap.get(record.participantId)
            rows.push([
                session.date,
                session.topic,
                p?.lastName ?? "Unknown",
                p?.firstName ?? "Unknown",
                record.status,
            ])
        }
    }

    await downloadXlsx("Attendance", headers, rows, filename)
}

// ============================================================================
// Attendance Summary Export (one row per participant, columns per session)
// ============================================================================

export async function exportAttendanceSummary(
    sessions: Session[],
    attendance: Attendance[],
    participants: ParticipantWithRelations[],
    filename = "ocia-attendance-grid.xlsx",
) {
    const activeParticipants = [...participants]
        .filter((p) => p.status === "active")
        .sort((a, b) => a.lastName.localeCompare(b.lastName))

    const sortedSessions = [...sessions].sort(
        (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    )

    const headers = [
        "Last Name",
        "First Name",
        "Type",
        "Stage",
        "Sponsor",
        ...sortedSessions.map((s) => s.date),
        "Present",
        "Excused",
        "Absent",
        "Rate",
    ]

    const rows = activeParticipants.map((p) => {
        let presentCount = 0
        let excusedCount = 0
        let absentCount = 0
        const sessionStatuses = sortedSessions.map((s) => {
            const record = attendance.find(
                (a) => a.sessionId === s.id && a.participantId === p.id,
            )
            if (record?.status === "present") presentCount++
            else if (record?.status === "excused") excusedCount++
            else if (record?.status === "absent") absentCount++
            // Show "unmarked" as "—" in the grid
            return record?.status === "unmarked" ? "—" : (record?.status ?? "—")
        })
        const total = presentCount + excusedCount + absentCount
        const rate =
            total > 0 ? `${Math.round((presentCount / total) * 100)}%` : "—"
        return [
            p.lastName,
            p.firstName,
            PARTICIPANT_TYPE_SHORT_LABELS[p.type],
            p.currentStage.displayName,
            p.sponsor ? `${p.sponsor.firstName} ${p.sponsor.lastName}` : "—",
            ...sessionStatuses,
            presentCount,
            excusedCount,
            absentCount,
            rate,
        ]
    })

    await downloadXlsx("Attendance Grid", headers, rows, filename)
}

// ============================================================================
// Stage Summary Export
// ============================================================================

export async function exportStageSummary(
    stages: Stage[],
    participants: Participant[],
    filename = "ocia-stage-summary.xlsx",
) {
    const headers = ["Stage", "Active Count", "Total Count", "Percentage"]
    const active = participants.filter((p) => p.status === "active")
    const total = active.length

    const rows = stages.map((stage) => {
        const count = active.filter((p) => p.currentStageId === stage.id).length
        const pct = total > 0 ? `${Math.round((count / total) * 100)}%` : "0%"
        return [
            stage.displayName,
            count,
            participants.filter((p) => p.currentStageId === stage.id).length,
            pct,
        ]
    })

    await downloadXlsx("Stage Summary", headers, rows, filename)
}

// ============================================================================
// Readiness Checklist Export
// ============================================================================

export async function exportReadinessReport(
    participants: ParticipantWithRelations[],
    attendance: Attendance[],
    filename = "ocia-readiness-checklist.xlsx",
) {
    const active = [...participants]
        .filter((p) => p.status === "active")
        .sort((a, b) => a.lastName.localeCompare(b.lastName))

    const headers = [
        "Last Name",
        "First Name",
        "Type",
        "Stage",
        "Sponsor",
        "Interview",
        "Birth Certificate",
        "Marriage Status",
        "Attendance Rate",
        "Sessions Attended",
        "Readiness",
    ]

    const rows = active.map((p) => {
        const records = attendance.filter((a) => a.participantId === p.id)
        const decided = records.filter((a) => a.status !== "unmarked")
        const present = records.filter((a) => a.status === "present").length
        const rate =
            decided.length > 0
                ? Math.round((present / decided.length) * 100)
                : 0

        const checks = [
            !!p.sponsor,
            p.interviewCompleted,
            p.birthCertificateProvided,
            !!p.marriageStatus,
            rate >= 75,
        ]
        const passed = checks.filter(Boolean).length
        const readiness =
            passed === 5 ? "Ready" : passed >= 3 ? "Partial" : "Needs Attention"

        return [
            p.lastName,
            p.firstName,
            PARTICIPANT_TYPE_SHORT_LABELS[p.type],
            p.currentStage.displayName,
            p.sponsor ? `${p.sponsor.firstName} ${p.sponsor.lastName}` : "NONE",
            p.interviewCompleted ? "Yes" : "No",
            p.birthCertificateProvided ? "Yes" : "No",
            p.marriageStatus
                ? MARRIAGE_STATUS_LABELS[
                      p.marriageStatus as keyof typeof MARRIAGE_STATUS_LABELS
                  ]
                : "Not provided",
            `${rate}%`,
            `${present}/${decided.length}`,
            readiness,
        ]
    })

    await downloadXlsx("Readiness Checklist", headers, rows, filename)
}

// ============================================================================
// Contact Sheet Export
// ============================================================================

export async function exportContactSheet(
    participants: ParticipantWithRelations[],
    sponsors: Sponsor[],
    filename = "ocia-contact-sheet.xlsx",
) {
    const active = [...participants]
        .filter((p) => p.status === "active")
        .sort((a, b) => a.lastName.localeCompare(b.lastName))

    const headers = [
        "Participant",
        "Email",
        "Phone",
        "Sponsor",
        "Sponsor Email",
        "Sponsor Phone",
    ]

    const sponsorMap = new Map(sponsors.map((s) => [s.id, s]))

    const rows = active.map((p) => {
        const s = p.sponsorId ? sponsorMap.get(p.sponsorId) : null
        return [
            `${p.lastName}, ${p.firstName}`,
            p.email,
            p.phone,
            s ? `${s.lastName}, ${s.firstName}` : "—",
            s?.email ?? "—",
            s?.phone ?? "—",
        ]
    })

    await downloadXlsx("Contact Sheet", headers, rows, filename)
}

// ============================================================================
// Follow-Up List Export
// ============================================================================

export async function exportFollowUpList(
    participants: Array<
        ParticipantWithRelations & {
            attendanceRate: number
            presentCount: number
            totalSessions: number
        }
    >,
    filename = "ocia-follow-up-list.xlsx",
) {
    const headers = [
        "Participant",
        "Type",
        "Stage",
        "Attendance %",
        "Present",
        "Total Sessions",
        "Email",
        "Phone",
    ]

    const rows = participants.map((p) => [
        `${p.lastName}, ${p.firstName}`,
        PARTICIPANT_TYPE_SHORT_LABELS[p.type] ?? p.type,
        p.currentStage?.displayName ?? "—",
        p.attendanceRate,
        p.presentCount,
        p.totalSessions,
        p.email,
        p.phone,
    ])

    await downloadXlsx("Follow-Up List", headers, rows, filename)
}

// ============================================================================
// Without Sponsors List Export
// ============================================================================

export async function exportWithoutSponsors(
    participants: ParticipantWithRelations[],
    filename = "ocia-without-sponsors.xlsx",
) {
    const headers = [
        "Participant",
        "Type",
        "Stage",
        "Status",
        "Email",
        "Phone",
    ]

    const rows = participants.map((p) => [
        `${p.lastName}, ${p.firstName}`,
        PARTICIPANT_TYPE_SHORT_LABELS[p.type] ?? p.type,
        p.currentStage?.displayName ?? "—",
        p.status.charAt(0).toUpperCase() + p.status.slice(1),
        p.email,
        p.phone,
    ])

    await downloadXlsx("Without Sponsors", headers, rows, filename)
}

// ============================================================================
// Session Report Export (multi-sheet)
// ============================================================================

export async function exportSessionReport(
    session: SessionWithRelations,
    attendance: AttendanceWithParticipant[],
    filename?: string,
) {
    const ExcelJS = await import("exceljs")
    const wb = new ExcelJS.Workbook()

    const present = attendance.filter((a) => a.status === "present")
    const absent = attendance.filter((a) => a.status === "absent")
    const excused = attendance.filter((a) => a.status === "excused")
    const decided = present.length + absent.length + excused.length
    const rate = decided > 0 ? Math.round((present.length / decided) * 100) : 0

    // ── Sheet 1: Summary ──
    const summary = wb.addWorksheet("Summary")

    const titleRow = summary.addRow([session.topic])
    titleRow.font = { bold: true, size: 16 }
    summary.mergeCells("A1:B1")
    summary.addRow([])

    const addField = (label: string, value: string | number | null) => {
        const row = summary.addRow([label, value ?? ""])
        row.getCell(1).font = { bold: true, color: { argb: "FF6B7280" } }
    }

    addField("Date", session.date)
    addField(
        "Day",
        new Date(session.date + "T00:00:00").toLocaleDateString(undefined, {
            weekday: "long",
        }),
    )
    addField("Catechist", session.catechist?.fullName ?? "—")
    addField("Notes", session.notes ?? "—")

    summary.addRow([])
    const metricsHeader = summary.addRow(["Attendance Metrics"])
    metricsHeader.font = { bold: true, size: 12 }
    summary.addRow([])

    addField("Total Participants", decided)
    addField("Present", present.length)
    addField("Absent", absent.length)
    addField("Excused", excused.length)
    addField("Attendance Rate", `${rate}%`)

    summary.getColumn(1).width = 22
    summary.getColumn(2).width = 40

    // ── Sheet 2: Attendance Roster ──
    const roster = wb.addWorksheet("Attendance")

    const rosterHeaders = ["Last Name", "First Name", "Status"]
    const headerRow = roster.addRow(rosterHeaders)
    headerRow.font = { bold: true }
    headerRow.eachCell((cell) => {
        cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: "FFF3F4F6" },
        }
        cell.border = {
            bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
        }
    })

    const statusColor: Record<string, string> = {
        unmarked: "FF9CA3AF",
        present: "FF059669",
        absent: "FFDC2626",
        excused: "FFD97706",
    }

    const sorted = [...attendance].sort((a, b) =>
        a.participant.lastName.localeCompare(b.participant.lastName),
    )
    for (const record of sorted) {
        const row = roster.addRow([
            record.participant.lastName,
            record.participant.firstName,
            record.status.charAt(0).toUpperCase() + record.status.slice(1),
        ])
        const statusCell = row.getCell(3)
        statusCell.font = {
            color: { argb: statusColor[record.status] ?? "FF000000" },
            bold: true,
        }
    }

    roster.getColumn(1).width = 20
    roster.getColumn(2).width = 20
    roster.getColumn(3).width = 14

    // ── Download ──
    const safeTopic = session.topic
        .replace(/[^a-zA-Z0-9 ]/g, "")
        .replace(/\s+/g, "-")
        .slice(0, 30)
    const defaultFilename = `session-${session.date}-${safeTopic}.xlsx`

    const buffer = await wb.xlsx.writeBuffer()
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = filename ?? defaultFilename
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}
