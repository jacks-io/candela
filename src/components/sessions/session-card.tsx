import { Link } from "@tanstack/react-router"
import {
    ChevronRight,
    ClipboardCheck,
    Monitor,
} from "lucide-react"
import { Badge } from "@/components/ui/badge"
import type { SessionWithRelations } from "@/lib/types"
import { parseLocalDate } from "@/lib/utils"

type AttendanceRecord = { sessionId: string; status: string }

// ============================================================================
// TodayCard — hero-sized card for today's session(s)
// ============================================================================

export function TodayCard({
    session,
    attendance,
    onSelect,
}: {
    session: SessionWithRelations
    attendance: AttendanceRecord[]
    onSelect?: (session: SessionWithRelations) => void
}) {
    const records = attendance.filter((a) => a.sessionId === session.id)
    const present = records.filter((a) => a.status === "present").length
    const absent = records.filter((a) => a.status === "absent").length
    const excused = records.filter((a) => a.status === "excused").length

    const handleTitleClick = () => {
        if (onSelect) onSelect(session)
    }

    return (
        <div className="overflow-hidden rounded-xl border-2 border-primary/30 bg-primary/5 shadow-sm">
            <div className="p-5">
                <div className="mb-3 flex items-start justify-between gap-3">
                    <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                            <Badge className="bg-primary text-primary-foreground">
                                Today
                            </Badge>
                            {session.catechist && (
                                <span className="text-sm text-muted-foreground">
                                    {session.catechist.fullName}
                                </span>
                            )}
                        </div>
                        {onSelect ? (
                            <button
                                type="button"
                                onClick={handleTitleClick}
                                className="mt-2 block text-left text-xl font-bold hover:underline"
                            >
                                {session.topic}
                            </button>
                        ) : (
                            <Link
                                to="/sessions/$id"
                                params={{ id: session.id }}
                                className="mt-2 block text-xl font-bold hover:underline"
                            >
                                {session.topic}
                            </Link>
                        )}
                        <div className="mt-1 text-sm text-muted-foreground">
                            {parseLocalDate(session.date).toLocaleDateString(
                                undefined,
                                {
                                    weekday: "long",
                                    month: "long",
                                    day: "numeric",
                                    year: "numeric",
                                },
                            )}
                        </div>
                    </div>
                </div>

                {records.length > 0 && (
                    <div className="mb-4 flex gap-4 text-sm">
                        <span className="flex items-center gap-1.5">
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                            {present} present
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-400" />
                            {absent} absent
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />
                            {excused} excused
                        </span>
                    </div>
                )}

                <div className="flex flex-wrap gap-2">
                    <Link
                        to="/kiosk/$sessionId"
                        params={{ sessionId: session.id }}
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors"
                    >
                        <Monitor size={16} />
                        Start Kiosk
                    </Link>
                    <Link
                        to="/sessions/$id/attendance"
                        params={{ id: session.id }}
                        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        <ClipboardCheck size={16} />
                        Take Attendance
                    </Link>
                    {onSelect ? (
                        <button
                            type="button"
                            onClick={handleTitleClick}
                            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                        >
                            View Details
                        </button>
                    ) : (
                        <Link
                            to="/sessions/$id"
                            params={{ id: session.id }}
                            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                        >
                            View Details
                        </Link>
                    )}
                </div>
            </div>
        </div>
    )
}

// ============================================================================
// SessionCard — compact row for upcoming/past sessions
// ============================================================================

export function SessionCard({
    session,
    variant,
    attendance,
    onSelect,
}: {
    session: SessionWithRelations
    variant: "upcoming" | "past"
    attendance: AttendanceRecord[]
    onSelect?: (session: SessionWithRelations) => void
}) {
    const records = attendance.filter((a) => a.sessionId === session.id)
    const present = records.filter((a) => a.status === "present").length
    const absent = records.filter((a) => a.status === "absent").length
    const excused = records.filter((a) => a.status === "excused").length
    const rate =
        records.length > 0 ? Math.round((present / records.length) * 100) : null

    const isPast = variant === "past"

    const inner = (
        <div className="min-w-0 flex-1">
            <p
                className={`truncate text-base font-semibold leading-snug tracking-tight sm:text-lg ${isPast ? "text-muted-foreground" : "text-foreground"}`}
                style={{ fontFamily: "var(--font-heading)" }}
            >
                {session.topic}
                {variant === "upcoming" && (
                    <Badge variant="success" className="ml-2 text-[10px] align-middle">
                        Upcoming
                    </Badge>
                )}
            </p>
            <p
                className="mt-0.5 text-sm text-muted-foreground"
                style={{ fontFamily: "var(--font-heading)" }}
            >
                {parseLocalDate(session.date).toLocaleDateString(
                    undefined,
                    {
                        weekday: "short",
                        month: "short",
                        day: "numeric",
                    },
                )}
                {session.catechist && ` · ${session.catechist.fullName}`}
            </p>

            {/* Attendance metrics */}
            {records.length > 0 && (
                <div className="mt-1.5 flex items-center gap-2.5">
                    <div className="flex items-baseline gap-0.5">
                        <span
                            className="text-base leading-none tracking-tighter text-foreground"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {rate}
                        </span>
                        <span className="text-[10px] text-muted-foreground/40">
                            %
                        </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px]">
                        <span className="flex items-center gap-1">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            <span className="text-muted-foreground">
                                {present}
                            </span>
                        </span>
                        <span className="flex items-center gap-1">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-red-400" />
                            <span className="text-muted-foreground">
                                {absent}
                            </span>
                        </span>
                        <span className="flex items-center gap-1">
                            <span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
                            <span className="text-muted-foreground">
                                {excused}
                            </span>
                        </span>
                    </div>
                </div>
            )}
        </div>
    )

    return (
        <div className="group/card overflow-hidden rounded-[var(--radius-card)] border border-border/50 bg-surface-1 transition-all duration-200 hover:border-border hover:shadow-[0_2px_8px_rgba(0,0,0,0.04)] hover:bg-gradient-to-r hover:from-gold-light/20 hover:to-transparent dark:hover:from-gold/[0.03] dark:hover:shadow-[0_2px_8px_rgba(0,0,0,0.15)]">
            {onSelect ? (
                <button
                    type="button"
                    onClick={() => onSelect(session)}
                    className="flex w-full items-center gap-3 px-4 py-3 text-left sm:px-5"
                >
                    {inner}
                    <ChevronRight
                        size={16}
                        className="shrink-0 text-muted-foreground/40 transition-all group-hover/card:text-muted-foreground group-hover/card:translate-x-0.5"
                    />
                </button>
            ) : (
                <Link
                    to="/sessions/$id"
                    params={{ id: session.id }}
                    className="flex items-center gap-3 px-4 py-3 sm:px-5"
                >
                    {inner}
                    <ChevronRight
                        size={16}
                        className="shrink-0 text-muted-foreground/40 transition-all group-hover/card:text-muted-foreground group-hover/card:translate-x-0.5"
                    />
                </Link>
            )}
        </div>
    )
}
