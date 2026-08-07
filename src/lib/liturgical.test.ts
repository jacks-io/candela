import { describe, expect, it } from "vitest"
import {
    generateLiturgicalMap,
    getLiturgicalColor,
    isSignificantDay,
    LITURGICAL_COLOR_CSS,
} from "./liturgical"

/**
 * Regression tests for BACKLOG DOM-5 / DOM-6.
 *
 * The dashboard shipped rendering "LATER ORDINARY TIME" to users because the
 * season map was keyed on SCREAMING_CASE while romcal v1 emits title case, so
 * every season fell through to the raw key. Nothing caught it because nothing
 * asserted romcal's actual output shape.
 *
 * These tests pin that shape. If a romcal upgrade changes the keys, they fail
 * here rather than in front of a parish.
 */
const YEAR = 2026

describe("romcal output shape", () => {
    const map = generateLiturgicalMap(YEAR)

    it("produces a date-keyed map for the year", () => {
        expect(map.size).toBeGreaterThan(300)
        for (const key of map.keys()) {
            expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        }
    })

    it("emits season keys in TITLE CASE, not SCREAMING_CASE (DOM-5)", () => {
        const seasons = new Set<string>()
        for (const days of map.values()) {
            for (const d of days) seasons.add(d.season)
        }
        // The exact set romcal 1.x emits. If this changes, use-liturgical-day's
        // SEASON_MAP must change with it.
        expect([...seasons].sort()).toEqual([
            "Advent",
            "Christmastide",
            "Early Ordinary Time",
            "Easter",
            "Holy Week",
            "Later Ordinary Time",
            "Lent",
        ])
        // The old, wrong assumption.
        expect(seasons.has("ORDINARY_TIME")).toBe(false)
        expect(seasons.has("EASTERTIDE")).toBe(false)
    })

    it("emits FERIA, not WEEKDAY, for ordinary weekdays (DOM-6)", () => {
        const types = new Set<string>()
        for (const days of map.values()) {
            for (const d of days) types.add(d.type)
        }
        expect(types.has("FERIA")).toBe(true)
        expect(types.has("WEEKDAY")).toBe(false)
    })

    it("emits uppercase liturgical colour keys", () => {
        const colors = new Set<string>()
        for (const days of map.values()) {
            for (const d of days) colors.add(d.colorName)
        }
        for (const c of colors) {
            expect(c).toBe(c.toUpperCase())
            expect(LITURGICAL_COLOR_CSS[c]).toBeDefined()
        }
    })
})

describe("Easter Vigil (DOM-7)", () => {
    const map = generateLiturgicalMap(YEAR)

    it("places Holy Saturday the day before Easter Sunday", () => {
        let holySaturday: string | null = null
        let easter: string | null = null
        for (const [date, days] of map) {
            for (const d of days) {
                if (d.key === "holySaturday") holySaturday = date
                if (d.key === "easter" || d.key === "easterSunday")
                    easter = date
            }
        }
        expect(holySaturday).toBe("2026-04-04")
        expect(easter).toBe("2026-04-05")
    })
})

describe("getLiturgicalColor", () => {
    it("maps known colour keys", () => {
        expect(getLiturgicalColor("GREEN").bg).toContain("emerald")
        expect(getLiturgicalColor("RED").bg).toContain("rose")
    })

    it("falls back rather than throwing on an unknown key", () => {
        expect(getLiturgicalColor("CHARTREUSE")).toBeDefined()
        expect(getLiturgicalColor("").bg).toContain("muted")
    })
})

describe("isSignificantDay", () => {
    const day = (type: string) => ({
        key: "k",
        name: "n",
        type,
        season: "Lent",
        colorName: "PURPLE",
    })

    it("treats solemnities, feasts, Sundays and Holy Week as significant", () => {
        for (const t of [
            "SOLEMNITY",
            "FEAST",
            "SUNDAY",
            "TRIDUUM",
            "HOLY_WEEK",
        ]) {
            expect(isSignificantDay(day(t))).toBe(true)
        }
    })

    it("does not treat ordinary weekdays or memorials as significant", () => {
        for (const t of [
            "FERIA",
            "MEMORIAL",
            "OPT_MEMORIAL",
            "COMMEMORATION",
        ]) {
            expect(isSignificantDay(day(t))).toBe(false)
        }
    })
})
