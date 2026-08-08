/**
 * Parish facts rendered on the public page.
 *
 * These are build-time constants on purpose. The public route makes ZERO
 * authenticated queries, so it cannot read the `parish` row — and a public
 * surface that degrades its chrome on a read failure is better than one that
 * blocks the task on it. If the parish record ever needs to drive these, it
 * must arrive through a server function that returns only these fields.
 *
 * Confirmed with the parish 2026-08-08.
 */
export const PARISH = {
    name: "St. Michael Parish",
    email: "office@saintmichaelparish.org",
    phoneDisplay: "(360) 754-4667",
    phoneHref: "tel:+13607544667",
    websiteUrl: "https://saintmichaelparish.org",
    massTimesUrl: "https://saintmichaelparish.org/mass-times",
    address: {
        street: "1208 11th Ave. SE",
        city: "Olympia",
        state: "WA",
        zip: "98501",
    },
    /**
     * Office hours, shown wherever we invite someone to phone.
     *
     * "Call us" without hours invites a call into a voicemail box at 7pm on a
     * Saturday, which reads as the parish not answering. content.md is explicit
     * that a warm sentence which turns out to be false is worse than a plain
     * one — the same goes for an unanswered phone.
     */
    officeHours: [
        { days: "Monday–Thursday", hours: "9am–5pm" },
        { days: "Friday", hours: "9am–1pm" },
    ],
    officeHoursShort: "Mon–Thu 9–5, Fri 9–1",
} as const

/**
 * Canonical origin for `<link rel="canonical">` and Open Graph URLs.
 *
 * TODO(pre-launch): set VITE_PUBLIC_SITE_URL to the real deployed origin once
 * the Vercel domain is decided. Getting this wrong means canonical and OG tags
 * point somewhere that does not serve this page, which suppresses the search
 * result the whole "Becoming Catholic" naming decision was made to win.
 */
export const PUBLIC_SITE_URL =
    import.meta.env.VITE_PUBLIC_SITE_URL ?? "https://saintmichaelparish.org"
