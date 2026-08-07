import Romcal from "romcal"

// ============================================================================
// Types
// ============================================================================

export type LiturgicalDay = {
    key: string
    name: string
    type: string
    season: string
    colorName: string
}

// ============================================================================
// Color mapping — romcal color keys → Tailwind color classes
// ============================================================================

export const LITURGICAL_COLOR_CSS: Record<
    string,
    { border: string; bg: string; text: string }
> = {
    RED: {
        border: "border-rose-500",
        bg: "bg-rose-500",
        text: "text-rose-700 dark:text-rose-400",
    },
    PURPLE: {
        border: "border-violet-500",
        bg: "bg-violet-500",
        text: "text-violet-700 dark:text-violet-400",
    },
    GREEN: {
        border: "border-emerald-500",
        bg: "bg-emerald-500",
        text: "text-emerald-700 dark:text-emerald-400",
    },
    WHITE: {
        border: "border-amber-400",
        bg: "bg-amber-400",
        text: "text-amber-700 dark:text-amber-300",
    },
    ROSE: {
        border: "border-pink-400",
        bg: "bg-pink-400",
        text: "text-pink-700 dark:text-pink-400",
    },
    GOLD: {
        border: "border-amber-500",
        bg: "bg-amber-500",
        text: "text-amber-700 dark:text-amber-400",
    },
}

const DEFAULT_COLOR = {
    border: "border-muted-foreground/30",
    bg: "bg-muted-foreground/30",
    text: "text-muted-foreground",
}

export function getLiturgicalColor(colorName: string) {
    return LITURGICAL_COLOR_CSS[colorName] ?? DEFAULT_COLOR
}

// ============================================================================
// Calendar generation — romcal v1 API (synchronous)
// ============================================================================

export function generateLiturgicalMap(
    year: number,
): Map<string, LiturgicalDay[]> {
    const calendar = Romcal.calendarFor({ year, country: "unitedStates" })
    const map = new Map<string, LiturgicalDay[]>()

    for (const entry of calendar) {
        const dateStr = (entry.moment as string).slice(0, 10) // YYYY-MM-DD
        const day: LiturgicalDay = {
            key: entry.key as string,
            name: entry.name as string,
            type: entry.type as string,
            season: (
                entry.data as {
                    season: { key: string }
                    meta: {
                        liturgicalColor: { key: string }
                    }
                }
            ).season.key,
            colorName: (
                entry.data as {
                    meta: {
                        liturgicalColor: { key: string }
                    }
                }
            ).meta.liturgicalColor.key,
        }

        const existing = map.get(dateStr)
        if (existing) {
            existing.push(day)
        } else {
            map.set(dateStr, [day])
        }
    }

    return map
}

// ============================================================================
// Helpers
// ============================================================================

const SIGNIFICANT_TYPES = new Set([
    "SOLEMNITY",
    "FEAST",
    "SUNDAY",
    "TRIDUUM",
    "HOLY_WEEK",
])

export function isSignificantDay(day: LiturgicalDay): boolean {
    return SIGNIFICANT_TYPES.has(day.type)
}
