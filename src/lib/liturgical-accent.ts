/**
 * The season tints the page. It never repaints it.
 *
 * Gold is the parish's colour; the season is the Church's clock. If the season
 * recoloured the buttons, the page's identity would change six times a year —
 * and a Lenten violet call-to-action is both ugly and semantically wrong. So
 * `--season-accent` binds to exactly four things: the clerestory band, the top
 * of the margin rule, the 3px ribbon, and the confirmation seal. Everything
 * else stays `--color-gold`, always.
 *
 * ── Why this is keyed on COLOUR and not SEASON ──────────────────────────────
 *
 * `useLiturgicalDay()` exposes both. The colour path is the one the session
 * calendar already uses successfully, and romcal emits WHITE/RED/GREEN/PURPLE/
 * ROSE/GOLD/BLACK reliably. The season path has a history of falling through to
 * a raw romcal key and printing "Early Ordinary Time" at a user. Deriving from
 * colour keeps this page correct even if the season mapping drifts again.
 *
 * Everything here is defensive: an unknown colour, a null lookup, or a thrown
 * romcal call all land on gold, and nobody notices.
 */

/** Lowercase colour names as `useLiturgicalDay()` reports them. */
export type LiturgicalColor =
    | "white"
    | "red"
    | "green"
    | "purple"
    | "rose"
    | "gold"
    | "black"

/**
 * Token names, not class strings.
 *
 * The two existing liturgical maps in this codebase both return Tailwind class
 * strings, and that shape is *why* the map got copied twice: a dot needs a
 * different string from a stripe, which needs a different string from a chip,
 * so every new context grew its own copy. A map returning token names cannot
 * diverge, because there is nowhere to put the second copy.
 */
const ACCENT_TOKEN: Record<string, string> = {
    // White and Gold are both rendered with the parish gold.
    white: "var(--color-gold)",
    gold: "var(--color-gold)",
    green: "var(--color-success)",
    purple: "var(--color-lit-violet)",
    red: "var(--color-lit-red)",
    rose: "var(--color-lit-rose)",
    // Black is not applicable to a sign-up page.
    black: "var(--color-gold)",
}

export const DEFAULT_ACCENT_TOKEN = "var(--color-gold)"

/** Never throws, never returns undefined, always a usable CSS value. */
export function accentTokenFor(color: string | null | undefined): string {
    if (!color) return DEFAULT_ACCENT_TOKEN
    return ACCENT_TOKEN[color.toLowerCase()] ?? DEFAULT_ACCENT_TOKEN
}

/**
 * One line beneath the hero subhead, drawn from the liturgical calendar.
 * Nobody else's sign-up page can do this.
 *
 * ⚠️ Deliberately sparse. Copy is authoritative in `content.md` §5.1 and its
 * lines are keyed on *season*, not colour — and one colour covers several
 * seasons. Violet is both Advent and Lent; white is both Christmas and Easter
 * and any number of feasts; red is Palm Sunday, Good Friday, Pentecost and
 * every martyr's memorial. Naming the wrong one is worse than naming none:
 * "a charming detail that is wrong is worse than no detail."
 *
 * Green is unambiguous — Ordinary Time is the only green season — so it is the
 * only colour that carries a line today, verbatim from `content.md` §5.1. It is
 * also the line `content.md` names as the fallback for a failed lookup, so this
 * degrades to silence rather than to something untrue.
 *
 * TODO(Wave 3): once `content.md` §5.1's 🟡 lines have director and pastor
 * sign-off, add season-scoped copy behind a verified season lookup.
 */
const ACCENT_LINE: Record<string, string> = {
    green: "The group forms in the fall, so this is a good moment to write.",
}

export function seasonalLineFor(
    color: string | null | undefined,
): string | null {
    if (!color) return null
    return ACCENT_LINE[color.toLowerCase()] ?? null
}

/* ────────────────────────────────────────────────────────────────────────────
   Resolving the colour — arithmetic, not romcal.

   The obvious implementation is a server-side `romcal.calendarFor()` call. It
   does not survive contact with this page, for two independent reasons:

   1. romcal is CommonJS and reaches moment through two UMD-wrapped helpers.
      Called during SSR it throws "Cannot read properties of undefined (reading
      'moment')" out of `moment-range`'s UMD wrapper, which Vite's SSR module
      runner cannot satisfy even with the package inlined via `ssr.noExternal`.
      The failure is silent — it lands in a try/catch and the page renders gold,
      which is the correct fallback and a terrible way to find out.
   2. romcal plus moment is roughly a megabyte, on the critical path of the one
      page reached by a stranger on parish-basement wifi.

   So this page computes the colour itself. Everything below is pure arithmetic
   over a date: no dependency, no I/O, deterministic, and safe to run in a route
   loader — which means the value is serialised from the server render and
   cannot produce a hydration mismatch.

   The trade-off, stated plainly: this resolves the colour of the SEASON and of
   the handful of days that outrank it, not the full sanctoral cycle. A Tuesday
   memorial of a virgin martyr reads green here where romcal would say white.
   For a page-wide atmospheric tint that is arguably the better answer — an
   optional memorial should not repaint the parish's public page — but it is a
   deliberate simplification, not an oversight.
   ──────────────────────────────────────────────────────────────────────────── */

/** Comparable YYYYMMDD integer, so nothing depends on time of day or offset. */
function key(date: Date): number {
    return (
        date.getFullYear() * 10000 +
        (date.getMonth() + 1) * 100 +
        date.getDate()
    )
}

function addDays(date: Date, days: number): Date {
    const next = new Date(date.getFullYear(), date.getMonth(), date.getDate())
    next.setDate(next.getDate() + days)
    return next
}

/** Anonymous Gregorian computus (Meeus/Jones/Butcher). */
function easterSunday(year: number): Date {
    const a = year % 19
    const b = Math.floor(year / 100)
    const c = year % 100
    const d = Math.floor(b / 4)
    const e = b % 4
    const f = Math.floor((b + 8) / 25)
    const g = Math.floor((b - f + 1) / 3)
    const h = (19 * a + b - d - g + 15) % 30
    const i = Math.floor(c / 4)
    const k = c % 4
    const l = (32 + 2 * e + 2 * i - h - k) % 7
    const m = Math.floor((a + 11 * h + 22 * l) / 451)
    const month = Math.floor((h + l - 7 * m + 114) / 31)
    const day = ((h + l - 7 * m + 114) % 31) + 1
    return new Date(year, month - 1, day)
}

/** The First Sunday of Advent — the Sunday on or before 24 December, less 21. */
function adventStart(year: number): Date {
    const christmasEve = new Date(year, 11, 24)
    const fourthSunday = addDays(christmasEve, -christmasEve.getDay())
    return addDays(fourthSunday, -21)
}

/**
 * The Baptism of the Lord, which closes Christmastide. In the United States
 * Epiphany is transferred to the Sunday between 2 and 8 January and the Baptism
 * follows a week later — or the very next day when Epiphany falls as late as
 * the 7th or 8th.
 */
function baptismOfTheLord(year: number): Date {
    const jan2 = new Date(year, 0, 2)
    const epiphany = addDays(jan2, (7 - jan2.getDay()) % 7)
    return addDays(epiphany, epiphany.getDate() >= 7 ? 1 : 7)
}

/**
 * Today's liturgical colour. Never throws; anything unexpected lands on green,
 * and `accentTokenFor` turns an unrecognised value into gold regardless.
 */
export function resolveLiturgicalColor(
    today: Date = new Date(),
): LiturgicalColor {
    const year = today.getFullYear()
    const d = key(today)

    const easter = easterSunday(year)
    const ashWednesday = key(addDays(easter, -46))
    const laetare = key(addDays(easter, -21))
    const palmSunday = key(addDays(easter, -7))
    const holyThursday = key(addDays(easter, -3))
    const goodFriday = key(addDays(easter, -2))
    const holySaturday = key(addDays(easter, -1))
    const pentecost = key(addDays(easter, 49))

    const advent = key(adventStart(year))
    const gaudete = key(addDays(adventStart(year), 14))

    const christmasDay = year * 10000 + 1225

    // Christmastide runs from 25 December into the new calendar year, so the
    // January half belongs to the season that began the previous December.
    if (d <= key(baptismOfTheLord(year))) return "white"

    // Rose outranks the violet season it interrupts: Laetare and Gaudete are
    // the two Sundays the Church lightens the colour on purpose.
    if (d === laetare || d === gaudete) return "rose"

    // The Passion read aloud, and the Spirit.
    if (d === palmSunday || d === goodFriday || d === pentecost) return "red"

    // Triduum. Holy Thursday and the Vigil are white; Good Friday is above.
    if (d === holyThursday || d === holySaturday) return "white"

    if (d >= ashWednesday && d < holyThursday) return "purple"
    if (d > holySaturday && d < pentecost) return "white"

    // The parish's own feast: Michael, Gabriel and Raphael.
    if (d === year * 10000 + 929) return "white"

    if (d >= advent && d < christmasDay) return "purple"
    if (d >= christmasDay) return "white"

    return "green"
}
