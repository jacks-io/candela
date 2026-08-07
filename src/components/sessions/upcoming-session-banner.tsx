import { Link } from "@tanstack/react-router"
import { ArrowRight, ClipboardCheck } from "lucide-react"
import { useMemo } from "react"
import type { SessionWithRelations } from "@/lib/types"
import { parseLocalDate } from "@/lib/utils"

type AttendanceRecord = { sessionId: string; status: string }

export function UpcomingSessionBanner({
    session,
    attendance,
    daysUntil,
    onSelect,
}: {
    session: SessionWithRelations
    attendance: AttendanceRecord[]
    daysUntil: number
    onSelect: (session: SessionWithRelations) => void
}) {
    const records = useMemo(
        () => attendance.filter((a) => a.sessionId === session.id),
        [attendance, session.id],
    )
    const present = records.filter((a) => a.status === "present").length
    const absent = records.filter((a) => a.status === "absent").length
    const excused = records.filter((a) => a.status === "excused").length
    const attendanceRate =
        records.length > 0
            ? Math.round((present / records.length) * 100)
            : null
    const isToday = daysUntil === 0

    return (
        <div
            className="overflow-hidden rounded-[var(--radius-card)] border border-gold/20 dark:border-border/30"
            style={{ boxShadow: "var(--shadow-md)" }}
        >
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto]">
                {/* Left: session billboard */}
                <button
                    type="button"
                    onClick={() => onSelect(session)}
                    className="group relative flex items-center overflow-hidden bg-gradient-to-br from-gold-light/50 via-surface-1 to-surface-1 px-5 py-5 text-left transition-colors duration-300 hover:from-gold-light/70 dark:from-gold/[0.06] dark:via-surface-1 dark:to-surface-1 dark:hover:from-gold/[0.1] sm:px-6 sm:py-5"
                >
                    {/* Hover glow */}
                    <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-gold/[0.04] opacity-0 transition-opacity duration-500 group-hover:opacity-100" />

                    <div className="relative flex items-center gap-4 sm:gap-5">
                        {/* Countdown */}
                        <div className="shrink-0 text-center">
                            <p
                                className="text-4xl leading-none tracking-tighter text-gold sm:text-5xl"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {isToday ? "Now" : daysUntil}
                            </p>
                            <p className="mt-1 text-[10px] font-medium uppercase tracking-widest text-gold/50">
                                {isToday
                                    ? "today"
                                    : daysUntil === 1
                                      ? "day away"
                                      : "days away"}
                            </p>
                        </div>

                        {/* Divider */}
                        <div className="hidden h-14 w-px bg-gold/15 sm:block" />

                        {/* Session info + metrics */}
                        <div className="min-w-0 flex-1">
                            <p
                                className="truncate text-lg font-semibold leading-snug tracking-tight text-foreground sm:text-xl"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {session.topic}
                            </p>
                            <p
                                className="mt-0.5 text-sm text-muted-foreground"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {parseLocalDate(session.date).toLocaleDateString(
                                    undefined,
                                    {
                                        weekday: "long",
                                        month: "long",
                                        day: "numeric",
                                    },
                                )}
                                {session.catechist &&
                                    ` · ${session.catechist.fullName}`}
                            </p>

                            {/* Attendance metrics */}
                            {records.length > 0 ? (
                                <div className="mt-2.5 flex items-center gap-3">
                                    <div className="flex items-baseline gap-0.5">
                                        <span
                                            className="text-xl leading-none tracking-tighter text-foreground"
                                            style={{
                                                fontFamily:
                                                    "var(--font-heading)",
                                            }}
                                        >
                                            {attendanceRate}
                                        </span>
                                        <span className="text-xs text-muted-foreground/40">
                                            %
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-2.5 text-[11px]">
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
                                    <Link
                                        to="/sessions/$id/attendance"
                                        params={{ id: session.id }}
                                        onClick={(e) => e.stopPropagation()}
                                        className="inline-flex items-center gap-1.5 rounded-md border border-gold/25 px-2.5 py-1 text-[11px] font-medium text-gold transition-colors hover:border-gold hover:bg-gold/10 hover:text-gold-hover"
                                    >
                                        <ClipboardCheck size={12} />
                                        Edit
                                    </Link>
                                </div>
                            ) : (
                                <Link
                                    to="/sessions/$id/attendance"
                                    params={{ id: session.id }}
                                    onClick={(e) => e.stopPropagation()}
                                    className="mt-2 inline-flex items-center gap-1.5 text-[11px] font-medium text-gold hover:text-gold-hover transition-colors"
                                >
                                    <ClipboardCheck size={12} />
                                    Take Attendance
                                </Link>
                            )}
                        </div>
                    </div>
                </button>

                {/* Right: kiosk CTA */}
                <Link
                    to="/kiosk/$sessionId"
                    params={{ sessionId: session.id }}
                    className="group flex items-center gap-3 border-t border-gold/10 px-5 py-5 transition-colors hover:bg-gold/[0.04] dark:border-border/20 sm:border-l sm:border-t-0 sm:px-6"
                >
                    <div className="flex flex-col text-right flex-1">
                        <span
                            className="text-xl leading-tight tracking-tight text-gold transition-colors group-hover:text-gold-hover sm:text-2xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {isToday ? "Start Check-In" : "Open Kiosk"}
                        </span>
                        <span className="mt-0.5 text-[11px] text-muted-foreground/50">
                            Self-service mode
                        </span>
                    </div>
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold text-white transition-all duration-300 group-hover:scale-110 group-hover:shadow-[0_0_20px_rgba(184,150,12,0.3)]">
                        <ArrowRight
                            size={18}
                            className="transition-transform duration-300 group-hover:translate-x-0.5"
                        />
                    </div>
                </Link>
            </div>
        </div>
    )
}
