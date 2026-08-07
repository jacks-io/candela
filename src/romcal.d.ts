declare module "romcal" {
    interface CalendarEntry {
        moment: string
        type: string
        name: string
        key: string
        source: string
        data: {
            season: { key: string; value: string }
            meta: {
                titles: string[]
                psalterWeek: { key: number; value: string }
                liturgicalColor: { key: string; value: string }
                cycle: { key: number; value: string }
            }
            calendar: { weeks: number; week: number; day: number }
            prioritized: boolean
        }
    }

    interface CalendarOptions {
        year: number
        country?: string
        locale?: string
        christmpianyDay?: boolean
        epiphanyOnJan6?: boolean
        christmasOn25thDec?: boolean
        corpusChristiOnSunday?: boolean
        ascensionOnSunday?: boolean
        type?: string
    }

    const Romcal: {
        calendarFor(options: CalendarOptions): CalendarEntry[]
    }

    export default Romcal
}
