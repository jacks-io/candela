import { useQuery } from "@tanstack/react-query"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
    AlertTriangle,
    ArrowRight,
    BookOpen,
    CalendarDays,
    Church,
    ClipboardCheck,
    GitBranch,
    Heart,
    Plus,
    UserPlus,
    Users,
} from "lucide-react"
import type React from "react"
import { useMemo } from "react"
import PageContainer from "@/components/PageContainer"
import { QueryState } from "@/components/ui/query-state"
import { useCohorts } from "@/hooks/use-cohorts"
import { useLiturgicalDay } from "@/hooks/use-liturgical-day"
import {
    useParticipants,
    useRecentSacraments,
    useRecentTransitions,
} from "@/hooks/use-participants"
import { useAllAttendance, useSessions } from "@/hooks/use-sessions"
import { useSponsors } from "@/hooks/use-sponsors"
import { usePendingCount } from "@/hooks/use-walk-in"
import { combineQueries } from "@/lib/combine-queries"
import { supabase } from "@/lib/supabase"
import { parseLocalDate, todayDateString } from "@/lib/utils"

export const Route = createFileRoute("/")({
    component: Dashboard,
})

// NOTE: a third liturgical colour map lives in src/lib/liturgical.ts and uses
// UPPERCASE keys with different hues (emerald/rose/violet vs green/red/purple).
// Consolidating them into one token-returning map is BACKLOG UI-1.
const LITURGICAL_DOT_CLASS: Record<string, string> = {
    white: "bg-amber-400",
    red: "bg-red-500",
    green: "bg-green-500",
    purple: "bg-purple-500",
    rose: "bg-pink-400",
    gold: "bg-yellow-400",
    black: "bg-zinc-600",
}

function relativeDate(date: Date): string {
    const now = new Date()
    const localDate = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
    )
    const localNow = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const days = Math.round(
        (localNow.getTime() - localDate.getTime()) / (1000 * 60 * 60 * 24),
    )
    if (days === 0) return "Today"
    if (days === 1) return "Yesterday"
    if (days < 7) return `${days}d ago`
    if (days < 30) return `${Math.floor(days / 7)}w ago`
    return date.toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
    })
}

function Dashboard() {
    const liturgicalDay = useLiturgicalDay()
    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)
    const { data: pendingCount } = usePendingCount(activeCohort?.name)
    // Whole results, not just `data`: each widget below is gated on the queries
    // IT reads, so one failed query darkens one card rather than the dashboard.
    const participantsQuery = useParticipants()
    const { data: participants } = participantsQuery
    const sessionsQuery = useSessions(activeCohort?.id)
    const { data: sessions } = sessionsQuery
    const attendanceQuery = useAllAttendance(activeCohort?.id)
    const { data: allAttendance } = attendanceQuery
    const transitionsQuery = useRecentTransitions(5, activeCohort?.name)
    const { data: recentTransitions } = transitionsQuery
    const sponsorsQuery = useSponsors(activeCohort?.id)
    const { data: sponsors } = sponsorsQuery
    const sacramentsQuery = useRecentSacraments(10)
    const { data: recentSacraments } = sacramentsQuery

    const { data: profilesMap } = useQuery({
        queryKey: ["profiles", "nameMap"],
        queryFn: async () => {
            const { data, error } = await supabase
                .from("profiles")
                .select("id, full_name")
            if (error) throw error
            const map: Record<string, string> = {}
            for (const p of data ?? []) map[p.id] = p.full_name
            return map
        },
        staleTime: 5 * 60 * 1000,
    })

    const allSessions = useMemo(
        () =>
            [...(sessions ?? [])].sort(
                (a, b) =>
                    new Date(a.date).getTime() - new Date(b.date).getTime(),
            ),
        [sessions],
    )

    const today = todayDateString()
    const upcomingSessions = allSessions.filter((s) => s.date >= today)
    const pastSessions = allSessions.filter((s) => s.date < today)

    const attendance = allAttendance ?? []

    const recentAttendanceRates = useMemo(() => {
        const recent = pastSessions.slice(-5)
        return recent.map((s) => {
            const records = attendance.filter((a) => a.sessionId === s.id)
            const present = records.filter((a) => a.status === "present").length
            return {
                date: s.date,
                rate:
                    records.length > 0
                        ? Math.round((present / records.length) * 100)
                        : 0,
            }
        })
    }, [pastSessions, attendance])

    const overallRate = useMemo(() => {
        if (recentAttendanceRates.length === 0) return 0
        return Math.round(
            recentAttendanceRates.reduce((sum, r) => sum + r.rate, 0) /
                recentAttendanceRates.length,
        )
    }, [recentAttendanceRates])

    const nextSession = upcomingSessions[0]
    const daysUntilNext = nextSession
        ? Math.ceil(
              (parseLocalDate(nextSession.date).getTime() - Date.now()) /
                  (1000 * 60 * 60 * 24),
          )
        : null

    const cohortParticipants = useMemo(
        () =>
            (participants ?? []).filter(
                (p) => p.cohortYear === activeCohort?.name,
            ),
        [participants, activeCohort?.name],
    )

    const recentActivity = useMemo(() => {
        type ActivityType =
            | "transition"
            | "session"
            | "participant"
            | "sponsor"
            | "sacrament"
            | "status"
        const activities: Array<{
            id: string
            type: ActivityType
            name: string
            detail: string
            by: string | null
            date: Date
            linkTo: string
            linkParams?: Record<string, string>
            searchParams?: Record<string, string>
            rate?: number
            attendanceLabel?: string
        }> = []

        // Stage transitions
        for (const t of recentTransitions ?? []) {
            const participant = participants?.find(
                (p) => p.id === t.participantId,
            )
            if (participant && t.toStage) {
                const fromLabel = t.fromStage?.displayName ?? "New"
                activities.push({
                    id: t.id,
                    type: "transition",
                    name: `${participant.firstName} ${participant.lastName}`,
                    detail: `${fromLabel} → ${t.toStage.displayName}`,
                    by: t.recordedByProfile?.fullName ?? null,
                    date: parseLocalDate(t.date),
                    linkTo: "/participants/$id",
                    linkParams: { id: participant.id },
                })
            }
        }

        // Sessions (past + upcoming)
        for (const s of allSessions.slice(-10)) {
            const isPast = s.date < today
            const records = attendance.filter((a) => a.sessionId === s.id)
            const present = records.filter((a) => a.status === "present").length
            const total = records.length
            const rate = total > 0 ? Math.round((present / total) * 100) : 0
            activities.push({
                id: s.id,
                type: "session",
                name: s.topic,
                detail: isPast
                    ? `${present} of ${total} attended`
                    : "Scheduled",
                by: s.catechist?.fullName ?? null,
                date: s.createdAt,
                linkTo: "/sessions",
                searchParams: { sessionId: s.id },
                rate: isPast ? rate : undefined,
                attendanceLabel: isPast ? `${rate}%` : undefined,
            })
        }

        // New participants (recent enrollments in this cohort)
        for (const p of cohortParticipants) {
            const createdByName = p.createdBy
                ? (profilesMap?.[p.createdBy] ?? null)
                : null
            if (p.status === "pending") {
                activities.push({
                    id: `walk-in-${p.id}`,
                    type: "status",
                    name: `${p.firstName} ${p.lastName}`,
                    detail: "Walk-in registration",
                    by: createdByName,
                    date: p.createdAt,
                    linkTo: "/participants/$id",
                    linkParams: { id: p.id },
                })
            } else {
                activities.push({
                    id: `new-${p.id}`,
                    type: "participant",
                    name: `${p.firstName} ${p.lastName}`,
                    detail:
                        p.status === "active"
                            ? "Enrolled"
                            : `Status: ${p.status.charAt(0).toUpperCase() + p.status.slice(1)}`,
                    by: createdByName,
                    date: p.createdAt,
                    linkTo: "/participants/$id",
                    linkParams: { id: p.id },
                })
            }
        }

        // New sponsors
        for (const s of sponsors ?? []) {
            activities.push({
                id: `sponsor-${s.id}`,
                type: "sponsor",
                name: `${s.firstName} ${s.lastName}`,
                detail: "Sponsor added",
                by: s.createdBy ? (profilesMap?.[s.createdBy] ?? null) : null,
                date: s.createdAt,
                linkTo: "/sponsors",
            })
        }

        // Sacraments received (filtered to active cohort)
        for (const sac of recentSacraments ?? []) {
            if (activeCohort?.name && sac.cohortYear !== activeCohort.name)
                continue
            const label =
                sac.sacramentType.charAt(0).toUpperCase() +
                sac.sacramentType.slice(1)
            activities.push({
                id: `sac-${sac.id}`,
                type: "sacrament",
                name: sac.participantName,
                detail: `Received ${label}`,
                by: sac.createdByName ?? null,
                date: sac.createdAt,
                linkTo: "/participants/$id",
                linkParams: { id: sac.participantId },
            })
        }

        return activities
            .sort((a, b) => b.date.getTime() - a.date.getTime())
            .slice(0, 10)
    }, [
        participants,
        cohortParticipants,
        allSessions,
        today,
        recentTransitions,
        attendance,
        sponsors,
        recentSacraments,
        activeCohort?.name,
        profilesMap,
    ])

    // Gated per WIDGET, not per page. The dashboard is six independent reads,
    // and a failed sponsor fetch has no business blanking the session
    // billboard — so each card names only the queries it actually renders from.
    // The liturgical banner, walk-in alert and Quick Actions read no query that
    // can fail visibly (a missing pending count simply hides the alert), so
    // they are left alone.
    const nextSessionCard = combineQueries([sessionsQuery, attendanceQuery])
    const activityFeed = combineQueries([
        participantsQuery,
        sessionsQuery,
        attendanceQuery,
        transitionsQuery,
        sponsorsQuery,
        sacramentsQuery,
    ])

    return (
        <PageContainer>
            {/* Header + Liturgical */}
            <div className="animate-fade-up mb-10">
                <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-4">
                        <h1 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                            OCIA Manager
                        </h1>
                        {activeCohort && (
                            <Link
                                to="/settings"
                                className="group relative isolate flex items-center gap-2 overflow-hidden rounded-full border border-gold/25 bg-gradient-to-r from-gold/[0.08] to-gold/[0.03] px-4 py-1.5 transition-all duration-300 hover:border-gold/50 hover:shadow-[0_0_16px_rgba(184,150,12,0.12)] dark:border-gold/15 dark:from-gold/[0.06] dark:to-transparent dark:hover:border-gold/35"
                            >
                                <span className="absolute inset-0 -z-10 bg-gradient-to-r from-gold/[0.06] to-transparent opacity-0 transition-opacity duration-300 group-hover:opacity-100" />
                                <span className="h-1.5 w-1.5 rounded-full bg-gold shadow-[0_0_6px_rgba(184,150,12,0.5)]" />
                                <span
                                    className="text-sm font-semibold tracking-wide text-gold"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    {activeCohort.name}
                                </span>
                            </Link>
                        )}
                    </div>

                    {upcomingSessions.length > 0 && (
                        <Link
                            to="/kiosk/$sessionId"
                            params={{ sessionId: upcomingSessions[0].id }}
                            className="group flex items-center gap-4"
                        >
                            <div className="flex flex-col items-end text-right">
                                <span
                                    className="text-2xl leading-tight tracking-tight text-gold transition-colors group-hover:text-gold-hover md:text-3xl"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    Start Check-In
                                </span>
                                <span className="mt-0.5 text-xs text-muted-foreground/60">
                                    {upcomingSessions[0].topic}
                                </span>
                            </div>
                            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gold text-white transition-all duration-300 group-hover:shadow-[0_0_24px_rgba(184,150,12,0.3)] group-hover:scale-110">
                                <ArrowRight
                                    size={22}
                                    className="transition-transform duration-300 group-hover:translate-x-0.5"
                                />
                            </div>
                        </Link>
                    )}
                </div>

                {liturgicalDay && (
                    <div className="mt-8">
                        {/* Season + rank label */}
                        <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-widest text-muted-foreground">
                            <span
                                className={`inline-block h-2 w-2 rounded-full ${LITURGICAL_DOT_CLASS[liturgicalDay.color] ?? LITURGICAL_DOT_CLASS.green}`}
                            />
                            {liturgicalDay.season}
                            {liturgicalDay.rank !== "Weekday" && (
                                <span className="text-muted-foreground/60">
                                    &middot; {liturgicalDay.rank}
                                </span>
                            )}
                        </div>

                        {/* Celebration name */}
                        <p
                            className="mt-1 text-2xl leading-snug tracking-tight text-foreground/80 md:text-3xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {liturgicalDay.name}
                        </p>
                        {liturgicalDay.celebrations.length > 1 &&
                            liturgicalDay.celebrations.slice(1).map((c) => (
                                <p
                                    key={c.name}
                                    className="mt-0.5 flex items-center gap-2 text-base italic text-muted-foreground"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    <span
                                        className={`inline-block h-1.5 w-1.5 rounded-full ${LITURGICAL_DOT_CLASS[c.color] ?? LITURGICAL_DOT_CLASS.green}`}
                                    />
                                    {c.name}
                                </p>
                            ))}

                        {/* Easter Vigil countdown — inline below */}
                        {liturgicalDay.daysUntilEasterVigil != null &&
                            liturgicalDay.daysUntilEasterVigil > 0 && (
                                <p
                                    className="flex items-baseline gap-2 text-xl leading-snug tracking-tight text-foreground/80 md:text-2xl"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    <span className="text-3xl tracking-tighter text-gold md:text-4xl">
                                        {liturgicalDay.daysUntilEasterVigil}
                                    </span>
                                    <span className="text-muted-foreground">
                                        {liturgicalDay.daysUntilEasterVigil ===
                                        1
                                            ? "day until Easter Vigil"
                                            : "days until Easter Vigil"}
                                    </span>
                                </p>
                            )}
                        {liturgicalDay.daysUntilEasterVigil === 0 && (
                            <p
                                className="mt-3 text-xl italic text-gold md:text-2xl"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                Easter Vigil is tonight
                            </p>
                        )}
                    </div>
                )}
            </div>

            {/* ── Pending Walk-Ins Alert ── */}
            {(pendingCount ?? 0) > 0 && (
                <Link
                    to="/participants"
                    className="animate-fade-up stagger-1 mb-6 flex items-center gap-4 rounded-xl border border-warning/30 bg-warning/5 px-5 py-4 transition-colors hover:bg-warning/10"
                >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-warning/15 text-warning">
                        <AlertTriangle size={20} />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-warning">
                            {pendingCount} new walk-in
                            {pendingCount === 1 ? "" : "s"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                            Tap to review
                        </p>
                    </div>
                    <ArrowRight
                        size={18}
                        className="shrink-0 text-warning/50"
                    />
                </Link>
            )}

            {/* ── Quick Actions ── */}
            <div className="animate-fade-up stagger-1 mb-10">
                <SectionHeader
                    icon={<Plus size={18} />}
                    title="Quick Actions"
                />
                <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
                    {[
                        {
                            to: "/participants/new",
                            icon: Plus,
                            label: "Add Participant",
                            desc: "New catechumen or candidate",
                            ring: "border-success/40 text-success",
                            hover: "group-hover:border-success group-hover:bg-success/10 group-hover:text-success",
                        },
                        {
                            to: "/sessions/new",
                            icon: CalendarDays,
                            label: "New Session",
                            desc: "Schedule a class",
                            ring: "border-info/40 text-info",
                            hover: "group-hover:border-info group-hover:bg-info/10 group-hover:text-info",
                        },
                        {
                            to: "/sessions",
                            icon: ClipboardCheck,
                            label: "Take Attendance",
                            desc: "Record who showed up",
                            ring: "border-gold/40 text-gold",
                            hover: "group-hover:border-gold group-hover:bg-gold-light group-hover:text-gold",
                        },
                        {
                            to: "/participants",
                            icon: Users,
                            label: "View Roster",
                            desc: "Browse all participants",
                            ring: "border-chart-4/40 text-chart-4",
                            hover: "group-hover:border-chart-4 group-hover:bg-chart-4/10 group-hover:text-chart-4",
                        },
                    ].map((action) => (
                        <Link
                            key={action.to}
                            to={action.to}
                            className="card-elevated group flex items-center gap-3.5 px-5 py-4 transition-transform duration-200 hover:-translate-y-0.5"
                        >
                            <div
                                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-200 ${action.ring} ${action.hover}`}
                            >
                                <action.icon size={18} />
                            </div>
                            <div className="min-w-0 flex-1">
                                <span
                                    className="text-sm font-semibold leading-tight tracking-tight text-foreground md:text-base"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    {action.label}
                                </span>
                                <p className="text-xs leading-tight text-muted-foreground">
                                    {action.desc}
                                </p>
                            </div>
                        </Link>
                    ))}
                </div>
            </div>

            {/* ── Next Session + Attendance ── */}
            <div
                className="animate-fade-up stagger-1 mb-10"
                style={{ animationDelay: "120ms" }}
            >
                <SectionHeader
                    icon={<CalendarDays size={18} />}
                    title="Next Session & Attendance"
                />

                <QueryState query={nextSessionCard} error="the next session">
                    {() =>
                        allSessions.length === 0 ? (
                            /* Empty state — no sessions in this cohort yet */
                            <Link
                                to="/sessions"
                                className="group relative block overflow-hidden rounded-[var(--radius-card)] border-2 border-dashed border-gold/30 transition-all duration-300 hover:border-gold/60 hover:shadow-lg dark:border-gold/20 dark:hover:border-gold/40"
                            >
                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-gold/[0.04] via-transparent to-gold/[0.02] transition-opacity duration-300 group-hover:from-gold/[0.08] group-hover:to-gold/[0.04]" />
                                <div className="relative flex flex-col items-center px-8 py-14 text-center md:py-16">
                                    <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gold/[0.08] text-gold/60 transition-all duration-300 group-hover:scale-110 group-hover:bg-gold/[0.14] group-hover:text-gold">
                                        <CalendarDays size={30} />
                                    </div>
                                    <p
                                        className="mt-5 text-xl font-semibold tracking-tight text-foreground md:text-2xl"
                                        style={{
                                            fontFamily: "var(--font-heading)",
                                        }}
                                    >
                                        Schedule your first session
                                    </p>
                                    <p className="mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">
                                        Create a session to start tracking
                                        attendance and keeping your OCIA journey
                                        on schedule.
                                    </p>
                                    <div className="mt-6 flex items-center gap-2 rounded-full border border-gold/30 bg-gold/[0.06] px-5 py-2.5 text-sm font-medium text-gold transition-all duration-300 group-hover:border-gold/50 group-hover:bg-gold group-hover:text-white">
                                        <Plus size={16} />
                                        Create Session
                                    </div>
                                </div>
                            </Link>
                        ) : (
                            <div
                                className="overflow-hidden rounded-[var(--radius-card)] border border-gold/20 dark:border-border/30"
                                style={{ boxShadow: "var(--shadow-md)" }}
                            >
                                <div className="grid grid-cols-1 md:grid-cols-[3fr_2fr]">
                                    {/* Left: Session billboard */}
                                    {nextSession ? (
                                        <Link
                                            to="/sessions/$id"
                                            params={{ id: nextSession.id }}
                                            className="group relative flex flex-col justify-center overflow-hidden bg-gradient-to-br from-gold-light/50 via-surface-1 to-surface-1 px-7 py-7 transition-colors duration-300 hover:from-gold-light/70 dark:from-gold/[0.06] dark:via-surface-1 dark:to-surface-1 dark:hover:from-gold/[0.1] md:px-8 md:py-8"
                                        >
                                            <div className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-gold/[0.04] transition-opacity duration-500 opacity-0 group-hover:opacity-100" />

                                            <div className="relative flex items-center gap-5 md:gap-7">
                                                <div className="shrink-0 text-center">
                                                    <p
                                                        className="text-6xl leading-none tracking-tighter text-gold md:text-7xl"
                                                        style={{
                                                            fontFamily:
                                                                "var(--font-heading)",
                                                        }}
                                                    >
                                                        {daysUntilNext === 0
                                                            ? "Now"
                                                            : daysUntilNext}
                                                    </p>
                                                    <p className="mt-1.5 text-[11px] font-medium uppercase tracking-widest text-gold/50">
                                                        {daysUntilNext === 0
                                                            ? "today"
                                                            : daysUntilNext ===
                                                                1
                                                              ? "day away"
                                                              : "days away"}
                                                    </p>
                                                </div>

                                                <div className="hidden h-18 w-px bg-gold/15 sm:block" />

                                                <div className="min-w-0 flex-1">
                                                    <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground/60">
                                                        Next Session
                                                    </p>
                                                    <p
                                                        className="mt-1.5 truncate text-2xl font-semibold leading-snug tracking-tight text-foreground md:text-3xl"
                                                        style={{
                                                            fontFamily:
                                                                "var(--font-heading)",
                                                        }}
                                                    >
                                                        {nextSession.topic}
                                                    </p>
                                                    <p
                                                        className="mt-1 text-sm text-muted-foreground md:text-base"
                                                        style={{
                                                            fontFamily:
                                                                "var(--font-heading)",
                                                        }}
                                                    >
                                                        {parseLocalDate(
                                                            nextSession.date,
                                                        ).toLocaleDateString(
                                                            undefined,
                                                            {
                                                                weekday: "long",
                                                                month: "long",
                                                                day: "numeric",
                                                            },
                                                        )}
                                                    </p>
                                                </div>

                                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-gold/25 text-gold/40 transition-all duration-300 group-hover:border-gold group-hover:bg-gold group-hover:text-white">
                                                    <ArrowRight
                                                        size={20}
                                                        className="transition-transform duration-300 group-hover:translate-x-0.5"
                                                    />
                                                </div>
                                            </div>
                                        </Link>
                                    ) : (
                                        <div className="flex items-center justify-center bg-surface-1 px-8 py-10">
                                            <p className="text-sm italic text-muted-foreground">
                                                No upcoming sessions scheduled
                                            </p>
                                        </div>
                                    )}

                                    {/* Right: Attendance */}
                                    <div className="flex flex-col border-t border-gold/10 px-7 py-7 dark:border-border/20 md:border-l md:border-t-0 md:px-8 md:py-8">
                                        <div className="flex items-baseline justify-between">
                                            <p className="text-[11px] font-medium uppercase tracking-widest text-muted-foreground/60">
                                                Attendance
                                            </p>
                                            <div className="flex items-baseline gap-0.5">
                                                <p
                                                    className="text-4xl leading-none tracking-tighter text-foreground md:text-5xl"
                                                    style={{
                                                        fontFamily:
                                                            "var(--font-heading)",
                                                    }}
                                                >
                                                    {overallRate}
                                                </p>
                                                <span
                                                    className="text-lg text-muted-foreground/40 md:text-xl"
                                                    style={{
                                                        fontFamily:
                                                            "var(--font-heading)",
                                                    }}
                                                >
                                                    %
                                                </span>
                                            </div>
                                        </div>

                                        {/* Session bar chart */}
                                        <div className="mt-auto flex items-end gap-2 pt-5">
                                            {recentAttendanceRates.map((r) => (
                                                <div
                                                    key={r.date}
                                                    className="flex flex-1 flex-col items-center gap-1"
                                                >
                                                    <span className="text-[10px] font-medium tabular-nums text-muted-foreground/70">
                                                        {r.rate}%
                                                    </span>
                                                    <div
                                                        className="relative w-full overflow-hidden rounded bg-border/20"
                                                        style={{
                                                            height: "56px",
                                                        }}
                                                    >
                                                        <div
                                                            className={`absolute bottom-0 w-full rounded transition-all duration-500 ${
                                                                r.rate >= 75
                                                                    ? "bg-success/60"
                                                                    : r.rate >=
                                                                        50
                                                                      ? "bg-warning/60"
                                                                      : "bg-destructive/60"
                                                            }`}
                                                            style={{
                                                                height: `${Math.max(2, r.rate * 0.56)}px`,
                                                            }}
                                                        />
                                                    </div>
                                                    <span className="text-[10px] text-muted-foreground/50">
                                                        {parseLocalDate(
                                                            r.date,
                                                        ).toLocaleDateString(
                                                            undefined,
                                                            {
                                                                month: "short",
                                                                day: "numeric",
                                                            },
                                                        )}
                                                    </span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            </div>
                        )
                    }
                </QueryState>
            </div>

            {/* ── Recent Activity ── */}
            <div className="animate-fade-up stagger-2">
                <SectionHeader
                    icon={<BookOpen size={18} />}
                    title="Recent Activity"
                />

                <QueryState query={activityFeed} error="recent activity">
                    {() =>
                        recentActivity.length === 0 ? (
                            <div className="flex flex-col items-center rounded-[var(--radius-card)] border-2 border-dashed border-border/40 px-8 py-12 text-center">
                                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/40 text-muted-foreground/50">
                                    <BookOpen size={26} />
                                </div>
                                <p
                                    className="mt-4 text-lg font-semibold tracking-tight text-foreground"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    No activity yet
                                </p>
                                <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                                    Stage transitions and session attendance
                                    will show up here as your cohort gets going.
                                </p>
                            </div>
                        ) : (
                            <div className="overflow-hidden rounded-[var(--radius-card)] border border-border/40 bg-surface-1/50">
                                <table className="w-full border-collapse text-left">
                                    <thead>
                                        <tr className="border-b border-border/40 bg-surface-2/40">
                                            <th className="w-0 py-2.5 pl-3 pr-5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 md:pl-5 md:pr-6">
                                                Type
                                            </th>
                                            <th className="py-2.5 pl-0 pr-3 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 md:pr-5">
                                                Activity
                                            </th>
                                            <th className="px-3 py-2.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 md:px-5">
                                                By
                                            </th>
                                            <th className="px-3 py-2.5 text-right text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 md:px-5">
                                                When
                                            </th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {recentActivity.map((activity, i) => {
                                            const meta = {
                                                transition: {
                                                    icon: (
                                                        <GitBranch size={12} />
                                                    ),
                                                    label: "Stage",
                                                    colors: "bg-chart-4/10 text-chart-4",
                                                },
                                                session: {
                                                    icon: (
                                                        <BookOpen size={12} />
                                                    ),
                                                    label: "Session",
                                                    colors: "bg-info/10 text-info",
                                                },
                                                participant: {
                                                    icon: (
                                                        <UserPlus size={12} />
                                                    ),
                                                    label: "Enrolled",
                                                    colors: "bg-success/10 text-success",
                                                },
                                                sponsor: {
                                                    icon: <Heart size={12} />,
                                                    label: "Sponsor",
                                                    colors: "bg-pink-500/10 text-pink-500",
                                                },
                                                sacrament: {
                                                    icon: <Church size={12} />,
                                                    label: "Sacrament",
                                                    colors: "bg-gold/10 text-gold",
                                                },
                                                status: {
                                                    icon: (
                                                        <AlertTriangle
                                                            size={12}
                                                        />
                                                    ),
                                                    label: "Walk-in",
                                                    colors: "bg-warning/10 text-warning",
                                                },
                                            }[activity.type]

                                            const linkProps =
                                                activity.searchParams
                                                    ? {
                                                          to: activity.linkTo as "/sessions",
                                                          search: activity.searchParams,
                                                      }
                                                    : {
                                                          to: activity.linkTo as
                                                              | "/participants/$id"
                                                              | "/sponsors",
                                                          params: activity.linkParams as {
                                                              id: string
                                                          },
                                                      }

                                            return (
                                                <tr
                                                    key={activity.id}
                                                    className={`group transition-colors duration-150 hover:bg-surface-2/30 ${
                                                        i <
                                                        recentActivity.length -
                                                            1
                                                            ? "border-b border-border/20"
                                                            : ""
                                                    }`}
                                                >
                                                    {/* Type — icon + label */}
                                                    <td className="w-0 whitespace-nowrap py-3 pl-3 pr-5 md:pl-5 md:pr-6">
                                                        <Link
                                                            {...linkProps}
                                                            className="flex items-center gap-2"
                                                        >
                                                            <div
                                                                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${meta.colors}`}
                                                            >
                                                                {meta.icon}
                                                            </div>
                                                            <span
                                                                className={`text-[11px] font-semibold uppercase tracking-wide ${meta.colors.split(" ").pop()}`}
                                                            >
                                                                {meta.label}
                                                            </span>
                                                        </Link>
                                                    </td>

                                                    {/* Activity — name + detail + rate */}
                                                    <td className="max-w-0 py-3 pl-0 pr-3 md:pr-5">
                                                        <Link {...linkProps}>
                                                            <p
                                                                className="truncate text-sm font-medium text-foreground group-hover:text-gold"
                                                                style={{
                                                                    fontFamily:
                                                                        "var(--font-heading)",
                                                                }}
                                                            >
                                                                {activity.name}
                                                            </p>
                                                            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                                                                <span className="truncate">
                                                                    {
                                                                        activity.detail
                                                                    }
                                                                </span>
                                                                {activity.rate !=
                                                                    null && (
                                                                    <span
                                                                        className={`shrink-0 font-semibold tabular-nums ${
                                                                            activity.rate >=
                                                                            75
                                                                                ? "text-success"
                                                                                : activity.rate >=
                                                                                    50
                                                                                  ? "text-warning"
                                                                                  : "text-destructive"
                                                                        }`}
                                                                    >
                                                                        {
                                                                            activity.attendanceLabel
                                                                        }
                                                                    </span>
                                                                )}
                                                            </p>
                                                        </Link>
                                                    </td>

                                                    {/* By */}
                                                    <td className="whitespace-nowrap px-3 py-3 md:px-5">
                                                        <span className="text-xs text-muted-foreground/60">
                                                            {activity.by ?? "—"}
                                                        </span>
                                                    </td>

                                                    {/* When */}
                                                    <td className="whitespace-nowrap px-3 py-3 text-right md:px-5">
                                                        <span className="text-xs tabular-nums text-muted-foreground/50">
                                                            {relativeDate(
                                                                activity.date,
                                                            )}
                                                        </span>
                                                        <p className="text-[10px] text-muted-foreground/35">
                                                            {activity.date.toLocaleDateString(
                                                                undefined,
                                                                {
                                                                    month: "short",
                                                                    day: "numeric",
                                                                },
                                                            )}
                                                        </p>
                                                    </td>
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )
                    }
                </QueryState>
            </div>
        </PageContainer>
    )
}

function SectionHeader({
    icon,
    title,
}: {
    icon: React.ReactNode
    title: string
}) {
    return (
        <div className="mb-5 flex items-center gap-3">
            <span className="text-muted-foreground">{icon}</span>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {title}
            </h2>
            <div className="h-px flex-1 bg-border" />
        </div>
    )
}
