import { describe, expect, it } from "vitest"
import { accentTokenFor, resolveLiturgicalColor } from "./liturgical-accent"

/**
 * `resolveLiturgicalColor` replaced a romcal call with hand-rolled computus,
 * because `romcal.calendarFor()` throws under Vite's SSR runner (moment-range's
 * UMD wrapper) and the failure was silent — it fell through to the gold default,
 * so a wrong answer looked exactly like no answer.
 *
 * Hand-rolled calendar arithmetic replacing a library is precisely the code that
 * needs pinning. A drift here does not crash; it just quietly shows a parish the
 * wrong liturgical colour, which is the kind of thing a director notices and
 * nobody else does.
 */
const local = (iso: string) => new Date(`${iso}T12:00:00`)
const minusDays = (iso: string, n: number) => {
    const d = local(iso)
    d.setDate(d.getDate() - n)
    return d
}

// Known Gregorian Easter Sundays.
const EASTER: Array<[number, string]> = [
    [2024, "2024-03-31"],
    [2025, "2025-04-20"],
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2028, "2028-04-16"],
    [2030, "2030-04-21"],
]

describe("computus", () => {
    it.each(EASTER)("Easter %i is white", (_year, iso) => {
        expect(resolveLiturgicalColor(local(iso))).toBe("white")
    })

    it.each(EASTER)("Good Friday before Easter %i is red", (_year, iso) => {
        expect(resolveLiturgicalColor(minusDays(iso, 2))).toBe("red")
    })

    it.each(EASTER)(
        "Ash Wednesday before Easter %i is violet",
        (_year, iso) => {
            // Ash Wednesday is 46 days before Easter.
            expect(resolveLiturgicalColor(minusDays(iso, 46))).toBe("purple")
        },
    )
})

describe("seasons", () => {
    it("Ordinary Time is green", () => {
        expect(resolveLiturgicalColor(local("2026-07-15"))).toBe("green")
        expect(resolveLiturgicalColor(local("2026-09-30"))).toBe("green")
    })

    it("Lent is violet", () => {
        expect(resolveLiturgicalColor(local("2026-03-10"))).toBe("purple")
    })

    it("Advent is violet", () => {
        expect(resolveLiturgicalColor(local("2026-12-10"))).toBe("purple")
    })

    it("Christmas is white", () => {
        expect(resolveLiturgicalColor(local("2026-12-25"))).toBe("white")
    })
})

describe("accentTokenFor", () => {
    it("falls back to the parish gold rather than throwing", () => {
        // The whole point: a liturgical accent is ornament and must never be
        // able to break the one page a stranger reaches.
        expect(accentTokenFor(null)).toBeTruthy()
        expect(accentTokenFor(undefined)).toBeTruthy()
        expect(accentTokenFor("chartreuse")).toBeTruthy()
    })

    it("returns a distinct token per known colour", () => {
        const tokens = ["white", "red", "green", "purple", "rose"].map(
            accentTokenFor,
        )
        expect(new Set(tokens).size).toBe(tokens.length)
    })
})
