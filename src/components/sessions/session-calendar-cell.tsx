import { format } from "date-fns"
import { Church } from "lucide-react"
import type { LiturgicalDay } from "@/lib/liturgical"
import { getLiturgicalColor, isSignificantDay } from "@/lib/liturgical"
import type { SessionWithRelations } from "@/lib/types"

const MAX_VISIBLE = 2

export function SessionCalendarCell({
    date,
    isCurrentMonth,
    isToday,
    sessions,
    liturgicalDays,
    onSessionClick,
    onDateClick,
}: {
    date: Date
    isCurrentMonth: boolean
    isToday: boolean
    sessions: SessionWithRelations[]
    liturgicalDays: LiturgicalDay[]
    onSessionClick: (session: SessionWithRelations) => void
    onDateClick: (dateStr: string) => void
}) {
    const dayNum = date.getDate()
    const dateStr = format(date, "yyyy-MM-dd")

    // Find the most significant liturgical day for this date
    const significantDay = liturgicalDays.find(isSignificantDay)
    const primaryDay = significantDay ?? liturgicalDays[0]
    const colorClasses = primaryDay
        ? getLiturgicalColor(primaryDay.colorName)
        : null

    const isEasterVigil = liturgicalDays.some((d) => d.key === "holySaturday")

    const handleCellClick = () => {
        if (sessions.length > 0) {
            // Day has sessions — open the first one
            onSessionClick(sessions[0])
        } else {
            // Empty day — create a new session with this date
            onDateClick(dateStr)
        }
    }

    return (
        <button
            type="button"
            onClick={handleCellClick}
            className={`
                relative flex flex-col items-start
                aspect-4/3 p-1 sm:p-1.5
                border-b border-r border-border/50
                text-left transition-colors
                hover:bg-accent/40
                ${!isCurrentMonth ? "opacity-35" : ""}
                ${isToday ? "bg-gold-light/40 dark:bg-amber-900/15" : ""}
            `}
        >
            {/* Liturgical color stripe — left edge */}
            {colorClasses && significantDay && (
                <div
                    className={`absolute inset-y-0 left-0 w-[3px] ${colorClasses.bg} rounded-l-sm`}
                />
            )}

            {/* Day number */}
            <span
                className={`
                    text-xs font-semibold leading-none mb-0.5
                    ${isToday ? "flex h-5 w-5 items-center justify-center rounded-full bg-ring text-background text-[11px]" : ""}
                    ${!isCurrentMonth ? "text-muted-foreground/60" : "text-foreground"}
                `}
            >
                {dayNum}
            </span>

            {/* Liturgical day name — significant days only */}
            {significantDay && isCurrentMonth && (
                <span
                    className={`hidden sm:block text-[10px] leading-tight truncate w-full ${colorClasses?.text ?? "text-muted-foreground"}`}
                    title={significantDay.name}
                >
                    {significantDay.name}
                </span>
            )}

            {/* Easter Vigil — OCIA milestone */}
            {isEasterVigil && isCurrentMonth && (
                <div
                    className="mt-auto flex w-full items-center gap-1 pt-0.5"
                    title="Easter Vigil — Baptism &amp; Reception into the Church"
                >
                    <Church size={12} className="shrink-0 text-amber-500" />
                    <span className="hidden sm:block truncate text-[10px] font-semibold leading-none text-amber-600 dark:text-amber-400">
                        OCIA Rites
                    </span>
                </div>
            )}

            {/* Session info — enriched with topic text */}
            {sessions.length > 0 && isCurrentMonth && (
                <div className="mt-auto flex w-full flex-col gap-0.5 pt-0.5">
                    {sessions.slice(0, MAX_VISIBLE).map((s) => (
                        <div
                            key={s.id}
                            className="flex items-center gap-1 min-w-0"
                        >
                            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-ring" />
                            <span
                                className="hidden sm:block truncate text-[10px] leading-tight text-foreground/80"
                                title={s.topic}
                            >
                                {s.topic}
                            </span>
                        </div>
                    ))}
                    {sessions.length > MAX_VISIBLE && (
                        <span className="text-[9px] leading-none text-muted-foreground font-medium pl-2.5">
                            +{sessions.length - MAX_VISIBLE} more
                        </span>
                    )}
                    {/* Mobile: just show dot count when topic text is hidden */}
                    <div className="flex gap-0.5 sm:hidden">
                        {sessions.slice(0, 3).map((s) => (
                            <span
                                key={s.id}
                                className="h-2 w-2 rounded-full bg-ring"
                            />
                        ))}
                        {sessions.length > 3 && (
                            <span className="text-[9px] leading-none text-muted-foreground font-medium">
                                +{sessions.length - 3}
                            </span>
                        )}
                    </div>
                </div>
            )}

            {/* Outside-month sessions — just dots */}
            {sessions.length > 0 && !isCurrentMonth && (
                <div className="mt-auto flex gap-0.5 pt-0.5">
                    {sessions.slice(0, 3).map((s) => (
                        <span
                            key={s.id}
                            className="h-1.5 w-1.5 rounded-full bg-ring/50"
                        />
                    ))}
                </div>
            )}
        </button>
    )
}
