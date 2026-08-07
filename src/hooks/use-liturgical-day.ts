import { useMemo } from "react"
import romcal from "romcal"
import { todayDateString } from "@/lib/utils"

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

const RANK_MAP: Record<string, string> = {
    SOLEMNITY: "Solemnity",
    SUNDAY: "Sunday",
    FEAST: "Feast",
    MEMORIAL: "Memorial",
    OPT_MEMORIAL: "Optional Memorial",
    WEEKDAY: "Weekday",
}

const SEASON_MAP: Record<string, string> = {
    ADVENT: "Advent",
    CHRISTMASTIDE: "Christmastide",
    LENT: "Lent",
    EASTER_TRIDUUM: "Easter Triduum",
    EASTERTIDE: "Eastertide",
    ORDINARY_TIME: "Ordinary Time",
}

const RANK_PRIORITY: Record<string, number> = {
    SOLEMNITY: 0,
    SUNDAY: 1,
    FEAST: 2,
    MEMORIAL: 3,
    OPT_MEMORIAL: 4,
    WEEKDAY: 5,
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
            let easterEntry: (typeof calendar)[number] | null = null

            for (const entry of calendar) {
                const entryDate = String(entry.moment).split("T")[0]

                if (entryDate === todayStr) {
                    todayEntries.push(entry)
                }
                if (entry.key === "easterSunday" || entry.key === "easter") {
                    easterEntry = entry
                }
            }

            console.log(
                "[romcal] today entries:",
                JSON.stringify(todayEntries, null, 2),
            )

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

            // Easter Vigil is the day before Easter Sunday
            let easterVigil: Date | null = null
            let daysUntilEasterVigil: number | null = null

            if (easterEntry) {
                const easterDate = new Date(
                    typeof easterEntry.moment === "string"
                        ? easterEntry.moment
                        : easterEntry.moment,
                )
                easterVigil = new Date(easterDate)
                easterVigil.setDate(easterVigil.getDate() - 1)

                const today = new Date(
                    now.getFullYear(),
                    now.getMonth(),
                    now.getDate(),
                )
                const vigil = new Date(
                    easterVigil.getFullYear(),
                    easterVigil.getMonth(),
                    easterVigil.getDate(),
                )
                const diff = Math.ceil(
                    (vigil.getTime() - today.getTime()) / (1000 * 60 * 60 * 24),
                )
                daysUntilEasterVigil = diff >= 0 ? diff : null

                // If Easter Vigil has passed this year, check next year
                if (daysUntilEasterVigil === null) {
                    const nextYearCalendar = romcal.calendarFor({
                        year: year + 1,
                        country: "unitedStates",
                    })
                    for (const entry of nextYearCalendar) {
                        if (
                            entry.key === "easterSunday" ||
                            entry.key === "easter"
                        ) {
                            const nextEasterDate = new Date(
                                typeof entry.moment === "string"
                                    ? entry.moment
                                    : entry.moment,
                            )
                            easterVigil = new Date(nextEasterDate)
                            easterVigil.setDate(easterVigil.getDate() - 1)
                            const nextVigil = new Date(
                                easterVigil.getFullYear(),
                                easterVigil.getMonth(),
                                easterVigil.getDate(),
                            )
                            daysUntilEasterVigil = Math.ceil(
                                (nextVigil.getTime() - today.getTime()) /
                                    (1000 * 60 * 60 * 24),
                            )
                            break
                        }
                    }
                }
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
