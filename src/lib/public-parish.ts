/**
 * Parish facts rendered on the public page.
 *
 * These are build-time constants on purpose. The public route makes ZERO
 * authenticated queries, so it cannot read the `parish` row — and a public
 * surface that degrades its chrome on a read failure is better than one that
 * blocks the task on it. If the parish record ever needs to drive these, it
 * must arrive through a server function that returns only these five fields.
 *
 * TODO(Wave 3): confirm every value below with the director before launch.
 * `content.md` §6 is explicit that a warm sentence which turns out to be false
 * is worse than a plain one — the same goes for a phone number.
 *
 * The phone number is in the 555 range, which is reserved for fiction. It is a
 * PLACEHOLDER and must be replaced before this page is public.
 */
export const PARISH = {
    name: "St. Michael Parish",
    email: "ocia@stmichaelparish.example",
    phoneDisplay: "(508) 555-0134",
    phoneHref: "tel:+15085550134",
    websiteUrl: "https://stmichaelparish.example",
    massTimesUrl: "https://stmichaelparish.example/mass-times",
} as const

/** Canonical origin for `<link rel="canonical">` and Open Graph URLs. */
export const PUBLIC_SITE_URL = "https://ocia.stmichaelparish.example"
