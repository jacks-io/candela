import { createServerFn } from "@tanstack/react-start"
import { todayDateString } from "@/lib/utils"

// romcal is imported LAZILY, inside the guarded handler below.
//
// A top-level `import romcal from "romcal"` throws during SSR — romcal is
// CommonJS and pulls in moment-range, whose named exports Vite cannot resolve
// on the server ("Named export 'extendMoment' not found"). That throw happens
// at MODULE LOAD, before any handler runs, so the try/catch could never catch
// it and the whole public page 500'd on a decorative tint.
//
// A liturgical colour is ornament. It must never be able to take down the one
// page a stranger reaches.

/**
 * Resolve today's liturgical colour on the SERVER.
 *
 * `useLiturgicalDay()` computes romcal's entire liturgical year in the browser
 * on every mount. On the app's only genuinely public page that would mean a
 * full-year calendar computation before first meaningful paint, ~a megabyte of
 * romcal + moment in the entry chunk, and a one-frame flash of the wrong accent
 * while it resolves.
 *
 * Resolving it here instead means the accent is correct on first paint, costs
 * the visitor nothing, and keeps romcal out of the public route's module graph.
 * The client hook is not used on this page at all.
 */

// Precedence for picking the day's principal celebration when several land on
// the same date. Lower sorts first. Mirrors the client hook.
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

const COLOR_MAP: Record<string, string> = {
    WHITE: "white",
    RED: "red",
    GREEN: "green",
    PURPLE: "purple",
    ROSE: "rose",
    GOLD: "gold",
    BLACK: "black",
}

// romcal v1 returns some fields as {key, value} objects instead of strings.
function str(val: unknown): string {
    if (typeof val === "string") return val
    if (val && typeof val === "object" && "key" in val)
        return String((val as { key: unknown }).key)
    return String(val ?? "")
}

async function resolveColor(): Promise<string | null> {
    const romcalModule = await import("romcal")
    const romcal = (romcalModule.default ?? romcalModule) as {
        calendarFor: (opts: { year: number; country: string }) => Array<{
            moment: unknown
            type: unknown
            data?: { meta?: unknown }
        }>
    }

    const today = todayDateString()
    const entries = romcal
        .calendarFor({
            year: new Date().getFullYear(),
            country: "unitedStates",
        })
        // romcal moments are UTC-midnight ISO strings. Take the calendar date
        // from the string rather than through `new Date()`, which shifts to the
        // previous day in any timezone behind UTC.
        .filter((entry) => String(entry.moment).split("T")[0] === today)

    if (entries.length === 0) return null

    entries.sort(
        (a, b) =>
            (RANK_PRIORITY[str(a.type)] ?? 99) -
            (RANK_PRIORITY[str(b.type)] ?? 99),
    )

    const meta = entries[0].data?.meta as
        | { liturgicalColor?: unknown }
        | undefined

    return COLOR_MAP[str(meta?.liturgicalColor)] ?? null
}

export type SeasonAccent = { color: string | null }

/**
 * Never rejects. A thrown romcal call, a shape change, or a country/locale
 * problem all return `{ color: null }`, and the page renders the parish gold —
 * which is the declared default of `--season-accent`, not a fallback bolted on
 * at the call site.
 */
export const getSeasonAccent = createServerFn({ method: "GET" }).handler(
    async (): Promise<SeasonAccent> => {
        try {
            return { color: await resolveColor() }
        } catch (error) {
            // Dev only. This runs on every render of the public page, and the
            // liturgical accent is ornament — a failure here must be quiet in
            // production, not noise in the parish's server logs.
            if (import.meta.env.DEV) {
                console.error("[season-accent] falling back to gold:", error)
            }
            return { color: null }
        }
    },
)
