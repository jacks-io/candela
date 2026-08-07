import { describe, expect, it } from "vitest"
import { parseLocalDate, toDateString, todayDateString } from "./utils"

/**
 * These functions exist because romcal and Postgres both hand us
 * "YYYY-MM-DD" strings, and `new Date("2026-04-04")` parses as UTC midnight —
 * which is the PREVIOUS day in every US timezone. That bug shipped: the Easter
 * Vigil countdown on the dashboard was a day early (BACKLOG DOM-7).
 */
describe("parseLocalDate", () => {
    it("parses a date string as LOCAL midnight, not UTC", () => {
        const d = parseLocalDate("2026-04-04")
        expect(d.getFullYear()).toBe(2026)
        expect(d.getMonth()).toBe(3) // April, zero-indexed
        expect(d.getDate()).toBe(4)
        expect(d.getHours()).toBe(0)
    })

    it("does not shift the calendar day — the DOM-7 regression", () => {
        // The naive `new Date("2026-04-04")` is UTC midnight. Read back in any
        // timezone behind UTC it becomes April 3. parseLocalDate must not.
        expect(parseLocalDate("2026-04-04").getDate()).toBe(4)
        expect(parseLocalDate("2026-01-01").getDate()).toBe(1)
        expect(parseLocalDate("2026-12-31").getDate()).toBe(31)
    })

    it("round-trips with toDateString", () => {
        for (const s of [
            "2026-01-01",
            "2026-04-04",
            "2026-08-07",
            "2026-12-31",
        ]) {
            expect(toDateString(parseLocalDate(s))).toBe(s)
        }
    })
})

describe("toDateString", () => {
    it("zero-pads month and day", () => {
        expect(toDateString(new Date(2026, 0, 5))).toBe("2026-01-05")
        expect(toDateString(new Date(2026, 8, 9))).toBe("2026-09-09")
    })

    it("uses local calendar fields, not UTC", () => {
        // 23:30 local on the 7th is the 8th in UTC for western timezones.
        // The date string must follow the local calendar.
        const d = new Date(2026, 7, 7, 23, 30)
        expect(toDateString(d)).toBe("2026-08-07")
    })
})

describe("todayDateString", () => {
    it("returns a well-formed YYYY-MM-DD", () => {
        expect(todayDateString()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    })

    it("agrees with toDateString(new Date())", () => {
        expect(todayDateString()).toBe(toDateString(new Date()))
    })
})
