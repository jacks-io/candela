import type { SponsorInput } from "./types"

// ============================================================================
// Types
// ============================================================================

export type SponsorDuplicateMatch = {
    id: string
    name: string
    reason: "Email match" | "Name match"
}

export type ParsedSponsorRow = {
    rowNumber: number
    data: SponsorInput
    errors: string[]
    valid: boolean
    duplicateOf: SponsorDuplicateMatch | null
}

export type SponsorParseResult = {
    rows: ParsedSponsorRow[]
    headerValid: boolean
    totalValid: number
    totalInvalid: number
}

// ============================================================================
// Template (XLSX)
// ============================================================================

const TEMPLATE_HEADERS = [
    "Last Name",
    "First Name",
    "Email",
    "Phone",
    "Parish Member",
    "Notes",
]

export async function downloadSponsorsImportTemplate() {
    const ExcelJS = await import("exceljs")
    const wb = new ExcelJS.Workbook()
    const ws = wb.addWorksheet("Sponsors")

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
    const widths = [16, 16, 24, 16, 14, 30]
    widths.forEach((w, i) => {
        ws.getColumn(i + 1).width = w
    })

    // Example row
    const exampleData = [
        "(example)",
        "John",
        "john@email.com",
        "555-123-4567",
        "Yes",
        "Available weekends",
    ]
    const exRow = ws.addRow(exampleData)
    exRow.font = { italic: true, color: { argb: "FF999999" } }

    // Parish Member validation on data rows (rows 3+)
    for (let r = 3; r <= 500; r++) {
        ws.getCell(r, 5).dataValidation = {
            type: "list",
            allowBlank: true,
            formulae: ['"Yes,No"'],
        }
    }

    const buffer = await wb.xlsx.writeBuffer()
    const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = "ocia-sponsors-import-template.xlsx"
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
}

// ============================================================================
// Parser
// ============================================================================

const EXPECTED_HEADERS = new Set(
    TEMPLATE_HEADERS.map((h) => h.toLowerCase().trim()),
)

function normalizeHeader(raw: string): string {
    return raw
        .toLowerCase()
        .trim()
        .replace(/[_\s]+/g, " ")
}

async function readFileRows(
    file: File,
): Promise<{ headers: string[]; rows: string[][] }> {
    const ext = file.name.split(".").pop()?.toLowerCase()

    if (ext === "csv") {
        const text = await file.text()
        const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
        if (lines.length === 0) return { headers: [], rows: [] }
        const parse = (line: string) =>
            line.split(",").map((c) => c.trim().replace(/^"|"$/g, ""))
        return {
            headers: parse(lines[0]),
            rows: lines.slice(1).map(parse),
        }
    }

    // Excel
    const ExcelJS = await import("exceljs")
    const wb = new ExcelJS.Workbook()
    const arrayBuffer = await file.arrayBuffer()
    await wb.xlsx.load(arrayBuffer)
    const ws = wb.worksheets[0]
    if (!ws) return { headers: [], rows: [] }

    const rawRows: string[][] = []
    ws.eachRow((row) => {
        const vals = (row.values as (string | number | null)[])
            .slice(1)
            .map((v) => (v != null ? String(v).trim() : ""))
        rawRows.push(vals)
    })
    if (rawRows.length === 0) return { headers: [], rows: [] }
    return { headers: rawRows[0], rows: rawRows.slice(1) }
}

export async function parseSponsorsFile(
    file: File,
    parishId: string,
): Promise<SponsorParseResult> {
    const { headers, rows: rawRows } = await readFileRows(file)

    const normalizedHeaders = headers.map(normalizeHeader)
    const headerValid =
        EXPECTED_HEADERS.size <=
        normalizedHeaders.filter((h) => EXPECTED_HEADERS.has(h)).length

    const col = (name: string): number => {
        const idx = normalizedHeaders.indexOf(name)
        return idx
    }

    const iLastName = col("last name")
    const iFirstName = col("first name")
    const iEmail = col("email")
    const iPhone = col("phone")
    const iParishMember = col("parish member")
    const iNotes = col("notes")

    const parsed: ParsedSponsorRow[] = []

    for (let i = 0; i < rawRows.length; i++) {
        const raw = rawRows[i]
        const errors: string[] = []

        // Skip example rows
        const firstCell = raw[0]?.toLowerCase() ?? ""
        if (firstCell.includes("(example)") || firstCell.includes("example")) {
            continue
        }

        // Skip empty rows
        if (raw.every((c) => !c)) continue

        const lastName = iLastName >= 0 ? (raw[iLastName] ?? "") : ""
        const firstName = iFirstName >= 0 ? (raw[iFirstName] ?? "") : ""
        const email = iEmail >= 0 ? (raw[iEmail] ?? "") : ""
        const phone = iPhone >= 0 ? (raw[iPhone] ?? "") : ""
        const parishMemberRaw =
            iParishMember >= 0 ? (raw[iParishMember] ?? "").toLowerCase() : ""
        const notes = iNotes >= 0 ? (raw[iNotes] ?? "") : ""

        if (!lastName) errors.push("Last name is required")
        if (!firstName) errors.push("First name is required")

        const isParishMember = parishMemberRaw === "no" ? false : true

        const data: SponsorInput = {
            firstName,
            lastName,
            email: email || null,
            phone: phone || null,
            isParishMember,
            parishId,
            cohortId: null,
            notes: notes || null,
            createdBy: null,
        }

        parsed.push({
            rowNumber: i + 2, // +1 header, +1 for 1-based
            data,
            errors,
            valid: errors.length === 0,
            duplicateOf: null,
        })
    }

    return {
        rows: parsed,
        headerValid,
        totalValid: parsed.filter((r) => r.valid).length,
        totalInvalid: parsed.filter((r) => !r.valid).length,
    }
}

// ============================================================================
// Duplicate detection
// ============================================================================

export function detectSponsorDuplicates(
    rows: ParsedSponsorRow[],
    existing: Array<{
        id: string
        firstName: string
        lastName: string
        email: string | null
    }>,
): ParsedSponsorRow[] {
    const emailMap = new Map<string, { id: string; name: string }>()
    const nameMap = new Map<string, { id: string; name: string }>()

    for (const s of existing) {
        const fullName = `${s.firstName} ${s.lastName}`
        if (s.email) {
            emailMap.set(s.email.toLowerCase().trim(), {
                id: s.id,
                name: fullName,
            })
        }
        const nameKey = `${s.firstName.toLowerCase().trim()}|${s.lastName.toLowerCase().trim()}`
        nameMap.set(nameKey, { id: s.id, name: fullName })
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
