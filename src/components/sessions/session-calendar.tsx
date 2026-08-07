import {
    addMonths,
    eachDayOfInterval,
    endOfMonth,
    endOfWeek,
    format,
    isSameDay,
    isSameMonth,
    startOfMonth,
    startOfWeek,
    subMonths,
} from "date-fns"
import { ChevronLeft, ChevronRight } from "lucide-react"
import { useMemo, useState } from "react"
import { useLiturgicalCalendar } from "@/hooks/use-liturgical-calendar"
import type { SessionWithRelations } from "@/lib/types"
import { SessionCalendarCell } from "./session-calendar-cell"

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"]

export function SessionCalendar({
    sessions,
    onSessionClick,
    onDateClick,
}: {
    sessions: SessionWithRelations[]
    onSessionClick: (session: SessionWithRelations) => void
    onDateClick: (dateStr: string) => void
}) {
    const [currentMonth, setCurrentMonth] = useState(
        () => startOfMonth(new Date()),
    )
    const today = new Date()

    const year = currentMonth.getFullYear()
    const { data: liturgicalMap } = useLiturgicalCalendar(year)

    // Also fetch adjacent year if month is Jan or Dec
    const month = currentMonth.getMonth()
    const adjacentYear =
        month === 0 ? year - 1 : month === 11 ? year + 1 : null
    const { data: adjacentLiturgicalMap } = useLiturgicalCalendar(
        adjacentYear ?? year,
    )

    // Build the 6x7 grid of days
    const calendarDays = useMemo(() => {
        const monthStart = startOfMonth(currentMonth)
        const monthEnd = endOfMonth(currentMonth)
        const gridStart = startOfWeek(monthStart) // Sunday
        const gridEnd = endOfWeek(monthEnd)
        return eachDayOfInterval({ start: gridStart, end: gridEnd })
    }, [currentMonth])

    // Group sessions by YYYY-MM-DD for O(1) lookup
    const sessionsByDate = useMemo(() => {
        const map = new Map<string, SessionWithRelations[]>()
        for (const s of sessions) {
            const key = s.date // Already YYYY-MM-DD
            const existing = map.get(key)
            if (existing) {
                existing.push(s)
            } else {
                map.set(key, [s])
            }
        }
        return map
    }, [sessions])

    const goToPrevMonth = () => setCurrentMonth((m) => subMonths(m, 1))
    const goToNextMonth = () => setCurrentMonth((m) => addMonths(m, 1))
    const goToToday = () => setCurrentMonth(startOfMonth(new Date()))

    return (
        <div className="card-elevated overflow-hidden">
            {/* Calendar header */}
            <div className="flex items-center justify-between border-b border-border px-4 py-3 sm:px-5">
                <div className="flex items-center gap-3">
                    <h2 className="text-xl font-bold font-heading tracking-tight sm:text-2xl">
                        {format(currentMonth, "MMMM yyyy")}
                    </h2>
                    <button
                        type="button"
                        onClick={goToToday}
                        className="rounded-md border border-border px-2 py-0.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    >
                        Today
                    </button>
                </div>
                <div className="flex items-center gap-1">
                    <button
                        type="button"
                        onClick={goToPrevMonth}
                        className="rounded-lg p-1.5 hover:bg-accent transition-colors"
                        aria-label="Previous month"
                    >
                        <ChevronLeft size={18} />
                    </button>
                    <button
                        type="button"
                        onClick={goToNextMonth}
                        className="rounded-lg p-1.5 hover:bg-accent transition-colors"
                        aria-label="Next month"
                    >
                        <ChevronRight size={18} />
                    </button>
                </div>
            </div>

            {/* Weekday headers */}
            <div className="grid grid-cols-7 border-b border-border bg-muted/30">
                {WEEKDAYS.map((day) => (
                    <div
                        key={day}
                        className="py-2 text-center text-xs font-semibold text-muted-foreground"
                    >
                        {day}
                    </div>
                ))}
            </div>

            {/* Day grid */}
            <div className="grid grid-cols-7">
                {calendarDays.map((day) => {
                    const dateStr = format(day, "yyyy-MM-dd")
                    const daySessions = sessionsByDate.get(dateStr) ?? []

                    // Get liturgical days from the appropriate year map
                    const dayYear = day.getFullYear()
                    const lMap =
                        dayYear === year
                            ? liturgicalMap
                            : dayYear === adjacentYear
                              ? adjacentLiturgicalMap
                              : liturgicalMap
                    const litDays = lMap?.get(dateStr) ?? []

                    return (
                        <SessionCalendarCell
                            key={dateStr}
                            date={day}
                            isCurrentMonth={isSameMonth(day, currentMonth)}
                            isToday={isSameDay(day, today)}
                            sessions={daySessions}
                            liturgicalDays={litDays}
                            onSessionClick={onSessionClick}
                            onDateClick={onDateClick}
                        />
                    )
                })}
            </div>
        </div>
    )
}
