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
