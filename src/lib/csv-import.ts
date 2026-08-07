import type { Participant, ParticipantInput, Stage } from "./types"
import { toDateString } from "./utils"

// ============================================================================
// Types
// ============================================================================

export type DuplicateMatch = {
    id: string
    name: string
    reason: "Email match" | "Name match"
}

export type ParsedRow = {
    rowNumber: number
    data: ParticipantInput
    errors: string[]
    valid: boolean
    duplicateOf: DuplicateMatch | null
}

export type ParseResult = {
    rows: ParsedRow[]
    headerValid: boolean
    totalValid: number
    totalInvalid: number
}

// ============================================================================
// Template (XLSX with dropdown validations)
// ============================================================================

const TEMPLATE_HEADERS = [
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
]

export async function downloadImportTemplate(stages: Stage[]) {
    const ExcelJS = await import("exceljs")
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet("Participants")

    // Header row
    const headerRow = ws.addRow(TEMPLATE_HEADERS)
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

    // Column widths
    const widths = [16, 16, 14, 24, 12, 24, 16, 24, 16, 8, 10, 14, 22]
    widths.forEach((w, i) => {
        ws.getColumn(i + 1).width = w
    })

    // Date of Birth header comment
    const dobHeader = ws.getCell(1, 12)
    dobHeader.note = "Enter dates as MM/DD/YYYY (e.g. 01/15/1990)"

    // Example row (row 2) — gray italic, will be skipped during import
    const exampleData = [
        "(example)",
        "Jane",
        "Catechumen",
        stages[0]?.displayName ?? "Inquiry",
        "Active",
        "jane@email.com",
        "555-123-4567",
        "123 Main St",
        "Olympia",
        "WA",
        "98501",
        "01/15/1990",
        "Baptist",
    ]
    const exampleRow = ws.addRow(exampleData)
    exampleRow.font = { italic: true, color: { argb: "FF9CA3AF" } }

    const stageNames = stages.map((s) => s.displayName)
    const DATA_ROWS = 200
    const FIRST_DATA_ROW = 3 // row 1 = header, row 2 = example

    // Date of Birth format — column L (index 12)
    for (let r = FIRST_DATA_ROW; r <= DATA_ROWS + 2; r++) {
        ws.getCell(r, 12).numFmt = "MM/DD/YYYY"
    }

    // Type dropdown — column C (index 3)
    for (let r = FIRST_DATA_ROW; r <= DATA_ROWS + 2; r++) {
        ws.getCell(r, 3).dataValidation = {
            type: "list",
            formulae: ['"Catechumen,Candidate,Confirmation"'],
            showErrorMessage: true,
            errorTitle: "Invalid Type",
            error: "Please select Catechumen, Candidate, or Confirmation",
        }
    }

    // Stage dropdown — column D (index 4)
    const stageList = `"${stageNames.join(",")}"`
    for (let r = FIRST_DATA_ROW; r <= DATA_ROWS + 2; r++) {
        ws.getCell(r, 4).dataValidation = {
            type: "list",
            formulae: [stageList],
        }
    }

    // Status dropdown — column E (index 5)
    for (let r = FIRST_DATA_ROW; r <= DATA_ROWS + 2; r++) {
        ws.getCell(r, 5).dataValidation = {
            type: "list",
            formulae: ['"Active,Inactive,Withdrawn,Completed"'],
            showErrorMessage: true,
            errorTitle: "Invalid Status",
            error: "Please select Active, Inactive, Withdrawn, or Completed",
        }
    }

    const buffer = await wb.xlsx.writeBuffer()
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "ocia-import-template.xlsx"
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}

// ============================================================================
// Unified file parser (CSV or XLSX)
// ============================================================================

export async function parseImportFile(
    file: File,
    stages: Stage[],
    activeCohortName: string,
    parishId: string,
): Promise<ParseResult> {
    const ext = file.name.split(".").pop()?.toLowerCase()
    const rawRows =
        ext === "xlsx" || ext === "xls"
            ? await readXlsx(file)
            : await readCsv(file)

    if (rawRows.length === 0) {
        return { rows: [], headerValid: false, totalValid: 0, totalInvalid: 0 }
    }

    const headerFields = rawRows[0]
    const normalizedHeaders = headerFields.map(normalizeHeader)
    const headerValid = EXPECTED_NORMALIZED.every((h) =>
        normalizedHeaders.includes(h),
    )

    // Build column index map
    const colIndex = new Map<string, number>()
    for (let i = 0; i < normalizedHeaders.length; i++) {
        colIndex.set(normalizedHeaders[i], i)
    }

    const get = (fields: string[], header: string): string => {
        const idx = colIndex.get(normalizeHeader(header))
        if (idx === undefined || idx >= fields.length) return ""
        return fields[idx].trim()
    }

    const defaultStage = stages.find((s) => s.isDefault) ?? stages[0]

    const rows: ParsedRow[] = []

    for (let i = 1; i < rawRows.length; i++) {
        const fields = rawRows[i]
        // Skip entirely blank rows
        if (fields.every((f) => !f.trim())) continue

        // Skip example row from template
        const rawLastName = get(fields, "Last Name")
        const rawFirstName = get(fields, "First Name")
        if (
            rawLastName.toLowerCase().includes("(example)") ||
            rawFirstName.toLowerCase().includes("(example)")
        ) {
            continue
        }

        const errors: string[] = []

        const lastName = rawLastName
        const firstName = rawFirstName
        const typeRaw = get(fields, "Type").toLowerCase()
        const stageRaw = get(fields, "Stage")
        const statusRaw = get(fields, "Status").toLowerCase()
        const email = get(fields, "Email") || null
        const phone = get(fields, "Phone") || null
        const address = get(fields, "Address") || null
        const city = get(fields, "City") || null
        const state = get(fields, "State") || null
        const zip = get(fields, "ZIP") || null
        const dobRaw = get(fields, "Date of Birth")
        const denomination = get(fields, "Denomination of Origin") || null

        // Required fields
        if (!firstName) errors.push("First Name is required")
        if (!lastName) errors.push("Last Name is required")

        // Type validation — match exact values, common labels, or fuzzy aliases
        let type: Participant["type"] = "catechumen"
        if (typeRaw) {
            const resolved = resolveType(typeRaw)
            if (resolved) {
                type = resolved
            } else {
                errors.push(`Invalid type "${typeRaw}"`)
            }
        }

        // Status validation
        let status: Participant["status"] = "active"
        if (statusRaw) {
            if (VALID_STATUSES.includes(statusRaw as Participant["status"])) {
                status = statusRaw as Participant["status"]
            } else {
                errors.push(`Invalid status "${statusRaw}"`)
            }
        }

        // Stage lookup
        let currentStageId = defaultStage?.id ?? ""
        if (stageRaw) {
            const match = stages.find(
                (s) =>
                    s.displayName.toLowerCase() === stageRaw.toLowerCase() ||
                    s.name.toLowerCase() === stageRaw.toLowerCase(),
            )
            if (match) {
                currentStageId = match.id
            } else {
                errors.push(`Unknown stage "${stageRaw}"`)
            }
        }

        // Date of birth validation
        let dateOfBirth: string | null = null
        if (dobRaw) {
            const parsed = new Date(dobRaw)
            if (Number.isNaN(parsed.getTime())) {
                errors.push(`Invalid date "${dobRaw}"`)
            } else {
                dateOfBirth = toDateString(parsed)
            }
        }

        const data: ParticipantInput = {
            firstName,
            lastName,
            email,
            phone,
            address,
            city,
            state,
            zip,
            dateOfBirth,
            type,
            currentStageId,
            status,
            denominationOfOrigin: denomination,
            cohortYear: activeCohortName,
            sponsorId: null,
            parishId,
            notes: null,
            marriageStatus: null,
            interviewCompleted: false,
            birthCertificateProvided: false,
            createdBy: null,
        }

        rows.push({
            rowNumber: i + 1,
            data,
            errors,
            valid: errors.length === 0,
            duplicateOf: null,
        })
    }

    return {
        rows,
        headerValid,
        totalValid: rows.filter((r) => r.valid).length,
        totalInvalid: rows.filter((r) => !r.valid).length,
    }
}

// ============================================================================
// Duplicate detection
// ============================================================================

export function detectDuplicates(
    rows: ParsedRow[],
    existing: Array<{
        id: string
        firstName: string
        lastName: string
        email: string | null
    }>,
): ParsedRow[] {
    const emailMap = new Map<string, { id: string; name: string }>()
    const nameMap = new Map<string, { id: string; name: string }>()

    for (const p of existing) {
        const fullName = `${p.firstName} ${p.lastName}`
        if (p.email) {
            emailMap.set(p.email.toLowerCase().trim(), {
                id: p.id,
                name: fullName,
            })
        }
        const nameKey = `${p.firstName.toLowerCase().trim()}|${p.lastName.toLowerCase().trim()}`
        nameMap.set(nameKey, { id: p.id, name: fullName })
    }

    for (const row of rows) {
        // Email match (strongest signal)
        if (row.data.email) {
            const match = emailMap.get(row.data.email.toLowerCase().trim())
            if (match) {
                row.duplicateOf = {
                    id: match.id,
                    name: match.name,
                    reason: "Email match",
                }
                continue
            }
        }

        // Name match (secondary signal)
        if (row.data.firstName && row.data.lastName) {
            const nameKey = `${row.data.firstName.toLowerCase().trim()}|${row.data.lastName.toLowerCase().trim()}`
            const match = nameMap.get(nameKey)
            if (match) {
                row.duplicateOf = {
                    id: match.id,
                    name: match.name,
                    reason: "Name match",
                }
            }
        }
    }

    return rows
}

// ============================================================================
// File readers
// ============================================================================

async function readCsv(file: File): Promise<string[][]> {
    const text = await file.text()
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
    return lines.map(parseCsvLine)
}

async function readXlsx(file: File): Promise<string[][]> {
    const ExcelJS = await import("exceljs")
    const buffer = await file.arrayBuffer()
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(buffer)

    const ws = wb.worksheets[0]
    if (!ws) return []

    const rows: string[][] = []
    ws.eachRow((row) => {
        const cells: string[] = []
        for (let c = 1; c <= row.cellCount; c++) {
            const cell = row.getCell(c)
            cells.push(cell.text ?? "")
        }
        rows.push(cells)
    })
    return rows
}

// ============================================================================
// CSV line parser
// ============================================================================

function parseCsvLine(line: string): string[] {
    const fields: string[] = []
    let current = ""
    let inQuotes = false

    for (let i = 0; i < line.length; i++) {
        const ch = line[i]
        if (inQuotes) {
            if (ch === '"') {
                if (i + 1 < line.length && line[i + 1] === '"') {
                    current += '"'
                    i++
                } else {
                    inQuotes = false
                }
            } else {
                current += ch
            }
        } else {
            if (ch === '"') {
                inQuotes = true
            } else if (ch === ",") {
                fields.push(current.trim())
                current = ""
            } else {
                current += ch
            }
        }
    }
    fields.push(current.trim())
    return fields
}

// ============================================================================
// Helpers
// ============================================================================

function normalizeHeader(h: string): string {
    return h.toLowerCase().replace(/[^a-z0-9]/g, "")
}

const EXPECTED_NORMALIZED = TEMPLATE_HEADERS.map(normalizeHeader)

const VALID_TYPES: Participant["type"][] = [
    "catechumen",
    "candidate",
    "confirmation_candidate",
]

const TYPE_ALIASES: Record<string, Participant["type"]> = {
    catechumen: "catechumen",
    candidate: "candidate",
    confirmation_candidate: "confirmation_candidate",
    "confirmation candidate": "confirmation_candidate",
    confirmation: "confirmation_candidate",
    "catechumen (unbaptized)": "catechumen",
    "candidate (baptized non-catholic)": "candidate",
    "confirmation candidate (baptized catholic)": "confirmation_candidate",
    unbaptized: "catechumen",
    "baptized non-catholic": "candidate",
    "baptized catholic": "confirmation_candidate",
    "non-catholic": "candidate",
}

function resolveType(raw: string): Participant["type"] | null {
    const normalized = raw.toLowerCase().trim().replace(/_/g, " ")
    // Direct match (with underscores)
    if (VALID_TYPES.includes(raw as Participant["type"]))
        return raw as Participant["type"]
    // Alias lookup (spaces, labels, etc.)
    return TYPE_ALIASES[normalized] ?? null
}

const VALID_STATUSES: Participant["status"][] = [
    "active",
    "inactive",
    "withdrawn",
    "completed",
]
