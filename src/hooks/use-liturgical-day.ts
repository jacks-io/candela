import { useMemo } from "react"
import romcal from "romcal"
import { parseLocalDate, todayDateString } from "@/lib/utils"

// romcal moments are UTC-midnight ISO strings. Take the calendar date from the
// string rather than through `new Date()`, which shifts to the previous day in
// any timezone behind UTC.
function dateStringOf(moment: unknown): string {
    return String(moment).split("T")[0]
}

type Celebration = {
    name: string
    color: string
    rank: string
}

type LiturgicalDayInfo = {
    name: string
    color: string
    rank: string
    season: string
    celebrations: Celebration[]
    easterVigil: Date | null
    daysUntilEasterVigil: number | null
}

const COLOR_MAP: Record<string, string> = {
    WHITE: "white",
    RED: "red",
    GREEN: "green",
    PURPLE: "purple",
    ROSE: "rose",
    GOLD: "gold",
    BLACK: "black",
}

// The keys below are romcal v1's ACTUAL output, verified against the installed
// package (romcal 1.3.0, calendarFor({ year: 2026, country: "unitedStates" })).
// `entry.type` is a plain uppercase string; `entry.data.season` is {key, value}
// whose key is human-readable title case — NOT the SCREAMING_CASE previously
// assumed here, which is why every season fell through to the raw key and the
// dashboard rendered "Later Ordinary Time". (BACKLOG DOM-5, DOM-6)
const RANK_MAP: Record<string, string> = {
    TRIDUUM: "Triduum",
    SOLEMNITY: "Solemnity",
    HOLY_WEEK: "Holy Week",
    SUNDAY: "Sunday",
    FEAST: "Feast",
    MEMORIAL: "Memorial",
    OPT_MEMORIAL: "Optional Memorial",
    COMMEMORATION: "Commemoration",
    FERIA: "Weekday",
}

const SEASON_MAP: Record<string, string> = {
    Advent: "Advent",
    Christmastide: "Christmastide",
    Lent: "Lent",
    "Holy Week": "Holy Week",
    Easter: "Easter",
    // romcal splits Ordinary Time either side of Lent/Easter; both display the same.
    "Early Ordinary Time": "Ordinary Time",
    "Later Ordinary Time": "Ordinary Time",
}

// Precedence for picking the day's principal celebration when several land on
// the same date. Lower sorts first.
const RANK_PRIORITY: Record<string, number> = {
    TRIDUUM: 0,
    SOLEMNITY: 1,
    HOLY_WEEK: 2,
    SUNDAY: 3,
    FEAST: 4,
    MEMORIAL: 5,
    OPT_MEMORIAL: 6,
    COMMEMORATION: 7,
    FERIA: 8,
}

// romcal v1 returns some fields as {key, value} objects instead of strings
function str(val: unknown): string {
    if (typeof val === "string") return val
    if (val && typeof val === "object" && "key" in val)
        return String((val as { key: unknown }).key)
    if (val && typeof val === "object" && "value" in val)
        return String((val as { value: unknown }).value)
    return String(val ?? "")
}

export function useLiturgicalDay(): LiturgicalDayInfo | null {
    return useMemo(() => {
        try {
            const now = new Date()
            const year = now.getFullYear()
            const calendar = romcal.calendarFor({
                year,
                country: "unitedStates",
            })

            const todayStr = todayDateString()

            // Collect ALL entries for today
            const todayEntries: (typeof calendar)[number][] = []
            let vigilDateStr: string | null = null

            for (const entry of calendar) {
                const entryDate = dateStringOf(entry.moment)

                if (entryDate === todayStr) {
                    todayEntries.push(entry)
                }
                // romcal emits Holy Saturday directly — that IS the Easter
                // Vigil. Previously this took Easter Sunday's UTC-midnight
                // moment through `new Date()`, which lands on the previous day
                // in any US timezone, then subtracted another day. (DOM-7)
                if (entry.key === "holySaturday") {
                    vigilDateStr = entryDate
                }
            }

            if (todayEntries.length === 0) return null

            // Sort by rank priority (highest rank first)
            todayEntries.sort(
                (a, b) =>
                    (RANK_PRIORITY[str(a.type)] ?? 99) -
                    (RANK_PRIORITY[str(b.type)] ?? 99),
            )

            const todayEntry = todayEntries[0]

            const colorKey = str(
                todayEntry.data?.meta?.liturgicalColor?.key ??
                    todayEntry.data?.meta?.liturgicalColor,
            )
            const color = COLOR_MAP[colorKey] ?? "green"
            const typeKey = str(todayEntry.type)
            const rank = RANK_MAP[typeKey] ?? typeKey
            const seasonKey = str(todayEntry.data?.season)
            const season = SEASON_MAP[seasonKey] ?? seasonKey

            // Build celebrations list
            const celebrations: Celebration[] = todayEntries.map((entry) => {
                const entryColorKey = str(
                    entry.data?.meta?.liturgicalColor?.key ??
                        entry.data?.meta?.liturgicalColor,
                )
                const entryTypeKey = str(entry.type)
                return {
                    name: String(entry.name ?? ""),
                    color: COLOR_MAP[entryColorKey] ?? "green",
                    rank: RANK_MAP[entryTypeKey] ?? entryTypeKey,
                }
            })

            // Easter Vigil == Holy Saturday. If this year's has passed, roll to
            // next year's so the countdown always points forward.
            const today = parseLocalDate(todayStr)

            if (vigilDateStr && parseLocalDate(vigilDateStr) < today) {
                vigilDateStr = null
                for (const entry of romcal.calendarFor({
                    year: year + 1,
                    country: "unitedStates",
                })) {
                    if (entry.key === "holySaturday") {
                        vigilDateStr = dateStringOf(entry.moment)
                        break
                    }
                }
            }

            let easterVigil: Date | null = null
            let daysUntilEasterVigil: number | null = null

            if (vigilDateStr) {
                easterVigil = parseLocalDate(vigilDateStr)
                daysUntilEasterVigil = Math.round(
                    (easterVigil.getTime() - today.getTime()) /
                        (1000 * 60 * 60 * 24),
                )
            }

            return {
                name: String(todayEntry.name ?? ""),
                color,
                rank,
                season,
                celebrations,
                easterVigil,
                daysUntilEasterVigil,
            }
        } catch {
            return null
        }
    }, [])
}
