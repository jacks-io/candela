import { createFileRoute } from "@tanstack/react-router"
import {
    BarChart3,
    Calendar,
    Download,
    FileSpreadsheet,
    Loader2,
    Mail,
    Phone,
    TrendingDown,
    TrendingUp,
    Users,
    X,
} from "lucide-react"
import type React from "react"
import { useMemo, useState } from "react"
import { createPortal } from "react-dom"
import { AttendanceAreaChart } from "@/components/attendance-area-chart"
import PageContainer from "@/components/PageContainer"
import { Badge } from "@/components/ui/badge"
import { ErrorState } from "@/components/ui/error-state"
import { QueryState } from "@/components/ui/query-state"
import { useCohorts } from "@/hooks/use-cohorts"
import { useParticipants } from "@/hooks/use-participants"
import { useAllAttendance, useSessions } from "@/hooks/use-sessions"
import { useSponsors } from "@/hooks/use-sponsors"
import { useStages } from "@/hooks/use-stages"
import { useAuth } from "@/lib/auth"
import { combineQueries } from "@/lib/combine-queries"
import {
    exportAttendance,
    exportAttendanceSummary,
    exportContactSheet,
    exportFollowUpList,
    exportParticipants,
    exportReadinessReport,
    exportSponsors,
    exportWithoutSponsors,
} from "@/lib/export"
import type { ParticipantWithRelations } from "@/lib/types"
import { todayDateString } from "@/lib/utils"

export const Route = createFileRoute("/reports")({
    component: ReportsPage,
})

const TYPE_PILL_COLORS: Record<string, string> = {
    catechumen: "bg-info/8 text-info",
    candidate: "bg-chart-4/8 text-chart-4",
    confirmation_candidate: "bg-chart-3/8 text-chart-3",
}

function ReportsPage() {
    const { hasPermission } = useAuth()
    const canExport = hasPermission("export")
    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)
    const participantsQuery = useParticipants()
    const { data: participants } = participantsQuery
    const sessionsQuery = useSessions(activeCohort?.id)
    const { data: sessions } = sessionsQuery
    const { data: stages } = useStages()
    const { data: sponsors } = useSponsors(activeCohort?.id)
    const { data: allAttendance } = useAllAttendance(activeCohort?.id)

    const attendance = allAttendance ?? []

    // Filter participants by active cohort
    const cohortParticipants = useMemo(() => {
        const all = participants ?? []
        if (!activeCohort) return all
        return all.filter((p) => p.cohortYear === activeCohort.name)
    }, [participants, activeCohort])

    const activeParticipants = useMemo(
        () => cohortParticipants.filter((p) => p.status === "active"),
        [cohortParticipants],
    )

    // Set of participant IDs in the filtered cohort
    const cohortParticipantIds = useMemo(
        () => new Set(cohortParticipants.map((p) => p.id)),
        [cohortParticipants],
    )

    const allSessions = useMemo(
        () =>
            [...(sessions ?? [])].sort(
                (a, b) =>
                    new Date(a.date).getTime() - new Date(b.date).getTime(),
            ),
        [sessions],
    )

    // Attendance stats per session (filtered by cohort)
    const sessionStats = useMemo(() => {
        return allSessions.map((s) => {
            const records = attendance.filter(
                (a) =>
                    a.sessionId === s.id &&
                    cohortParticipantIds.has(a.participantId),
            )
            const present = records.filter((a) => a.status === "present").length
            const absent = records.filter((a) => a.status === "absent").length
            const excused = records.filter((a) => a.status === "excused").length
            const decided = present + absent + excused
            return {
                ...s,
                present,
                absent,
                excused,
                total: decided,
                rate: decided > 0 ? Math.round((present / decided) * 100) : 0,
            }
        })
    }, [allSessions, attendance, cohortParticipantIds])

    // Past sessions only (exclude today and future) for chart
    const pastSessionStats = useMemo(
        () => sessionStats.filter((s) => s.date < todayDateString()),
        [sessionStats],
    )

    // Overall attendance rate (past sessions only)
    const overallRate = useMemo(() => {
        const totalPresent = pastSessionStats.reduce(
            (sum, s) => sum + s.present,
            0,
        )
        const totalRecords = pastSessionStats.reduce(
            (sum, s) => sum + s.total,
            0,
        )
        return totalRecords > 0
            ? Math.round((totalPresent / totalRecords) * 100)
            : 0
    }, [pastSessionStats])

    // Stage distribution
    const stageDistribution = useMemo(() => {
        if (!stages) return []
        return stages.map((stage) => {
            const count = activeParticipants.filter(
                (p) => p.currentStageId === stage.id,
            ).length
            return { ...stage, count }
        })
    }, [stages, activeParticipants])

    // Participant type breakdown
    const typeBreakdown = useMemo(() => {
        const catechumens = activeParticipants.filter(
            (p) => p.type === "catechumen",
        ).length
        const candidates = activeParticipants.filter(
            (p) => p.type === "candidate",
        ).length
        const confirmationCandidates = activeParticipants.filter(
            (p) => p.type === "confirmation_candidate",
        ).length
        return { catechumens, candidates, confirmationCandidates }
    }, [activeParticipants])

    // Status breakdown (filtered by cohort)
    const statusBreakdown = useMemo(() => {
        return {
            active: cohortParticipants.filter((p) => p.status === "active")
                .length,
            inactive: cohortParticipants.filter((p) => p.status === "inactive")
                .length,
            withdrawn: cohortParticipants.filter(
                (p) => p.status === "withdrawn",
            ).length,
            completed: cohortParticipants.filter(
                (p) => p.status === "completed",
            ).length,
        }
    }, [cohortParticipants])

    // Per-participant attendance rates
    const participantAttendanceRates = useMemo(() => {
        return activeParticipants
            .map((p) => {
                const records = attendance.filter(
                    (a) => a.participantId === p.id,
                )
                const decided = records.filter((a) => a.status !== "unmarked")
                const present = records.filter(
                    (a) => a.status === "present",
                ).length
                const rate =
                    decided.length > 0
                        ? Math.round((present / decided.length) * 100)
                        : 0
                return {
                    ...p,
                    attendanceRate: rate,
                    totalSessions: decided.length,
                    presentCount: present,
                }
            })
            .sort((a, b) => a.attendanceRate - b.attendanceRate)
    }, [activeParticipants, attendance])

    // Participants at risk (attendance < 60%)
    const atRisk = participantAttendanceRates.filter(
        (p) => p.attendanceRate < 60 && p.totalSessions > 0,
    )

    // Active participants without a sponsor assigned
    const withoutSponsor = useMemo(
        () => activeParticipants.filter((p) => !p.sponsor),
        [activeParticipants],
    )

    // ── Attendance insights (past sessions only) ────────────────────
    const insights = useMemo(() => {
        if (pastSessionStats.length < 4) return null

        const halfLen = Math.min(3, Math.floor(pastSessionStats.length / 2))
        const recent = pastSessionStats.slice(-halfLen)
        const earlier = pastSessionStats.slice(-halfLen * 2, -halfLen)

        // 1) Momentum — are recent sessions trending up or down?
        const recentAvg = recent.reduce((s, x) => s + x.rate, 0) / recent.length
        const earlierAvg =
            earlier.reduce((s, x) => s + x.rate, 0) / earlier.length
        const momentumDelta = Math.round(recentAvg - earlierAvg)

        // 2) Absence creep — are excused absences rising?
        //    People go excused → absent → withdrawn. Rising excused = early warning.
        const excusedPct = (s: (typeof pastSessionStats)[0]) =>
            s.total > 0 ? (s.excused / s.total) * 100 : 0
        const recentExcused =
            recent.reduce((s, x) => s + excusedPct(x), 0) / recent.length
        const earlierExcused =
            earlier.reduce((s, x) => s + excusedPct(x), 0) / earlier.length
        const excusedDelta = Math.round(recentExcused - earlierExcused)

        // 3) Consistency — how many of last N sessions hit ≥75%?
        const window = pastSessionStats.slice(
            -Math.min(8, pastSessionStats.length),
        )
        const above75 = window.filter((s) => s.rate >= 75).length

        return {
            momentumDelta,
            excusedDelta,
            recentExcused: Math.round(recentExcused),
            above75,
            windowSize: window.length,
            halfLen,
        }
    }, [pastSessionStats])

    // Every number on this page is derived from the roster and the schedule, so
    // there is no partial view worth painting: it is one surface, gated once.
    //
    // Error is checked ahead of pending, which is the whole fix here. Failing,
    // this page used to render "0 sessions · 0% attendance" — indistinguishable
    // from a real, empty program, and a number a director might act on
    // (BACKLOG UX-1). The guard below runs only while pending or errored, so
    // the data branch is unreachable; the page body follows it.
    const reportData = combineQueries([participantsQuery, sessionsQuery])

    if (reportData.isPending || reportData.isError) {
        return (
            <QueryState
                query={reportData}
                // The render form, only so the card sits inside the same
                // centred <main> the spinner uses — PageContainer is itself a
                // <main>, so it cannot wrap this.
                error={({ retry, isRetrying }) => (
                    <main className="mx-auto max-w-2xl px-4 py-20 md:px-8">
                        <ErrorState
                            what="the program reports"
                            onRetry={retry}
                            isRetrying={isRetrying}
                        />
                    </main>
                )}
                pending={
                    <main className="flex items-center justify-center py-20">
                        <Loader2 className="animate-spin text-muted-foreground" />
                    </main>
                }
            >
                {() => null}
            </QueryState>
        )
    }

    return (
        <PageContainer>
            <div className="animate-fade-up mb-8">
                <h1 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                    Reports
                </h1>
                <p className="mt-1 text-muted-foreground">
                    Program analytics, attendance trends, and data exports
                </p>
            </div>

            {/* ═══════════════════════════════════════════
                SESSIONS & ATTENDANCE
               ═══════════════════════════════════════════ */}
            <SectionHeader
                icon={<Calendar size={18} />}
                title="Sessions & Attendance"
                className="animate-fade-up stagger-1"
            />

            <div className="animate-fade-up stagger-2 mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2">
                <span
                    className="text-4xl leading-none tracking-tighter text-foreground md:text-5xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    {allSessions.length}
                </span>
                <span
                    className="text-lg tracking-tight text-muted-foreground md:text-xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    sessions
                </span>
                <span className="hidden h-6 w-px bg-border sm:block" />
                <span
                    className="text-xl tracking-tight text-muted-foreground md:text-2xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    {pastSessionStats.length} completed
                </span>
                <span className="hidden h-6 w-px bg-border sm:block" />
                <span
                    className={`text-4xl leading-none tracking-tighter md:text-5xl ${
                        overallRate >= 75
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-amber-600 dark:text-amber-400"
                    }`}
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    {overallRate}
                    <span className="text-xl opacity-40">%</span>
                </span>
                <span
                    className="text-lg tracking-tight text-muted-foreground md:text-xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    attendance
                </span>
            </div>

            <div className="animate-fade-up stagger-3 card-elevated mb-6 overflow-hidden">
                <div className="px-6 pt-6 pb-3">
                    <h2 className="text-xl font-semibold leading-snug">
                        Attendance Trend
                    </h2>
                    <div className="mt-2 flex gap-5 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
                            Present
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />
                            Excused
                        </span>
                        <span className="flex items-center gap-1.5">
                            <span className="inline-block h-2.5 w-2.5 rounded-full bg-red-400" />
                            Absent
                        </span>
                    </div>
                </div>
                {pastSessionStats.length > 0 ? (
                    <AttendanceAreaChart data={pastSessionStats} />
                ) : (
                    <div className="flex flex-col items-center px-8 py-10 text-center md:py-14">
                        <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-muted/40 text-muted-foreground/40">
                            <BarChart3 size={30} />
                        </div>
                        <p
                            className="mt-5 text-xl font-semibold tracking-tight text-foreground md:text-2xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            No attendance data yet
                        </p>
                        <p className="mt-2 max-w-xs text-sm leading-relaxed text-muted-foreground">
                            Trends will appear here once sessions have been held
                            and attendance recorded.
                        </p>
                    </div>
                )}
            </div>

            {insights && (
                <div className="mb-10 grid grid-cols-1 gap-3 sm:grid-cols-3">
                    {/* Momentum */}
                    <div className="card-elevated flex items-start gap-4 p-5">
                        <div
                            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                                insights.momentumDelta > 2
                                    ? "bg-emerald-100 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
                                    : insights.momentumDelta < -2
                                      ? "bg-red-100 text-red-600 dark:bg-red-950/40 dark:text-red-400"
                                      : "bg-muted text-muted-foreground"
                            }`}
                        >
                            {insights.momentumDelta >= 0 ? (
                                <TrendingUp size={20} />
                            ) : (
                                <TrendingDown size={20} />
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                Momentum
                            </div>
                            <div className="mt-0.5 text-2xl font-bold font-heading leading-none">
                                {insights.momentumDelta > 0 ? "+" : ""}
                                {insights.momentumDelta}%
                            </div>
                            <p className="mt-1.5 text-xs leading-snug text-muted-foreground">
                                {insights.momentumDelta > 2
                                    ? "Engagement is growing — keep the energy up"
                                    : insights.momentumDelta < -2
                                      ? "Attendance slipping vs. earlier sessions"
                                      : "Attendance is holding steady"}
                            </p>
                        </div>
                    </div>

                    {/* Absence Creep */}
                    <div className="card-elevated flex items-start gap-4 p-5">
                        <div
                            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                                insights.excusedDelta > 5
                                    ? "bg-amber-100 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                                    : insights.excusedDelta > 0
                                      ? "bg-amber-50 text-amber-500 dark:bg-amber-950/20 dark:text-amber-400"
                                      : "bg-muted text-muted-foreground"
                            }`}
                        >
                            <svg
                                width={20}
                                height={20}
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth={2}
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <path d="M12 9v4" />
                                <path d="M12 17h.01" />
                                <path d="M3.6 15.4 10.4 4.6a1.85 1.85 0 0 1 3.2 0l6.8 10.8A1.85 1.85 0 0 1 18.8 18H5.2a1.85 1.85 0 0 1-1.6-2.6" />
                            </svg>
                        </div>
                        <div className="min-w-0">
                            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                Absence Creep
                            </div>
                            <div className="mt-0.5 text-2xl font-bold font-heading leading-none">
                                {insights.recentExcused}%
                                {insights.excusedDelta !== 0 && (
                                    <span
                                        className={`ml-1.5 text-sm font-semibold ${
                                            insights.excusedDelta > 0
                                                ? "text-amber-500"
                                                : "text-emerald-500"
                                        }`}
                                    >
                                        {insights.excusedDelta > 0 ? "+" : ""}
                                        {insights.excusedDelta}
                                    </span>
                                )}
                            </div>
                            <p className="mt-1.5 text-xs leading-snug text-muted-foreground">
                                {insights.excusedDelta > 5
                                    ? "Excused absences rising — often precedes dropouts"
                                    : insights.excusedDelta > 0
                                      ? "Slight uptick in excused absences"
                                      : insights.excusedDelta < 0
                                        ? "Excused absences trending down"
                                        : "Excused rate holding steady"}
                            </p>
                        </div>
                    </div>

                    {/* Consistency */}
                    <div className="card-elevated flex items-start gap-4 p-5">
                        <div className="relative mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center">
                            <svg
                                viewBox="0 0 36 36"
                                className="h-10 w-10 -rotate-90"
                            >
                                <circle
                                    cx={18}
                                    cy={18}
                                    r={15}
                                    fill="none"
                                    className="stroke-muted"
                                    strokeWidth={3}
                                />
                                <circle
                                    cx={18}
                                    cy={18}
                                    r={15}
                                    fill="none"
                                    className={
                                        insights.above75 /
                                            insights.windowSize >=
                                        0.75
                                            ? "stroke-emerald-500"
                                            : insights.above75 /
                                                    insights.windowSize >=
                                                0.5
                                              ? "stroke-amber-400"
                                              : "stroke-red-400"
                                    }
                                    strokeWidth={3}
                                    strokeDasharray={`${(insights.above75 / insights.windowSize) * 94.25} 94.25`}
                                    strokeLinecap="round"
                                />
                            </svg>
                        </div>
                        <div className="min-w-0">
                            <div className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                                Consistency
                            </div>
                            <div className="mt-0.5 text-2xl font-bold font-heading leading-none">
                                {insights.above75}
                                <span className="text-base font-semibold text-muted-foreground">
                                    /{insights.windowSize}
                                </span>
                            </div>
                            <p className="mt-1.5 text-xs leading-snug text-muted-foreground">
                                {insights.above75 === insights.windowSize
                                    ? "Every recent session above 75% — excellent"
                                    : insights.above75 / insights.windowSize >=
                                        0.75
                                      ? "Most sessions hitting the 75% benchmark"
                                      : "Too many sessions dipping below 75%"}
                            </p>
                        </div>
                    </div>
                </div>
            )}

            {/* ═══════════════════════════════════════════
                PARTICIPANTS
               ═══════════════════════════════════════════ */}
            <SectionHeader
                icon={<Users size={18} />}
                title="Participants"
                className="animate-fade-up stagger-4"
            />

            <div className="mb-6 flex flex-wrap items-baseline gap-x-4 gap-y-2">
                <span
                    className="text-4xl leading-none tracking-tighter text-foreground md:text-5xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    {activeParticipants.length}
                </span>
                <span
                    className="text-lg tracking-tight text-muted-foreground md:text-xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    active
                </span>
                <span className="hidden h-6 w-px bg-border sm:block" />
                <span
                    className="text-xl tracking-tight text-muted-foreground md:text-2xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    {typeBreakdown.catechumens} catechumens ·{" "}
                    {typeBreakdown.candidates} candidates
                    {typeBreakdown.confirmationCandidates > 0
                        ? ` · ${typeBreakdown.confirmationCandidates} confirmation`
                        : ""}
                </span>
                {atRisk.length > 0 && (
                    <>
                        <span className="hidden h-6 w-px bg-border sm:block" />
                        <span
                            className="text-4xl leading-none tracking-tighter text-amber-600 dark:text-amber-400 md:text-5xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {atRisk.length}
                        </span>
                        <span
                            className="text-lg tracking-tight text-amber-600 dark:text-amber-400 md:text-xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            need follow-up
                        </span>
                    </>
                )}
            </div>

            {/* Status pills */}
            <div className="mb-6 flex flex-wrap gap-2">
                {[
                    {
                        label: "Active",
                        count: statusBreakdown.active,
                        variant: "success" as const,
                    },
                    {
                        label: "Inactive",
                        count: statusBreakdown.inactive,
                        variant: "warning" as const,
                    },
                    {
                        label: "Withdrawn",
                        count: statusBreakdown.withdrawn,
                        variant: "destructive" as const,
                    },
                    {
                        label: "Completed",
                        count: statusBreakdown.completed,
                        variant: "secondary" as const,
                    },
                ].map((s) => (
                    <Badge
                        key={s.label}
                        variant={s.variant}
                        className="px-3 py-1 text-xs"
                    >
                        {s.count} {s.label}
                    </Badge>
                ))}
            </div>

            {/* Stage Distribution */}
            <div className="card-elevated mb-6 p-6">
                <h2 className="mb-4 text-xl font-semibold leading-snug">
                    Stage Distribution
                </h2>
                {(() => {
                    const ociaStages = stageDistribution.filter(
                        (s) => s.track === "ocia",
                    )
                    const confirmationStages = stageDistribution.filter(
                        (s) => s.track === "confirmation",
                    )
                    const ociaGradients = [
                        "linear-gradient(90deg, #6B9F78, #4A8A5A)",
                        "linear-gradient(90deg, #C4A24E, #B8960C)",
                        "linear-gradient(90deg, #8B6DB5, #6B4E94)",
                        "linear-gradient(90deg, #D4797B, #C25A5C)",
                        "linear-gradient(90deg, #D4A94E, #B8960C)",
                    ]
                    const confirmGradients = [
                        "linear-gradient(90deg, #5B8DB8, #3E73A0)",
                        "linear-gradient(90deg, #6BA0C4, #4E87AE)",
                        "linear-gradient(90deg, #7BB3D0, #5E9AB8)",
                        "linear-gradient(90deg, #8BC6DC, #6EADC4)",
                    ]
                    const renderBars = (
                        items: typeof stageDistribution,
                        gradients: string[],
                    ) =>
                        items.map((stage, i) => {
                            const pct =
                                activeParticipants.length > 0
                                    ? Math.round(
                                          (stage.count /
                                              activeParticipants.length) *
                                              100,
                                      )
                                    : 0
                            return (
                                <div key={stage.id}>
                                    <div className="mb-1.5 flex items-center justify-between text-sm">
                                        <span className="font-medium">
                                            {stage.displayName}
                                        </span>
                                        <span className="text-muted-foreground">
                                            {stage.count} ({pct}%)
                                        </span>
                                    </div>
                                    <div className="h-4 overflow-hidden rounded-full bg-muted/60">
                                        <div
                                            className="h-full rounded-full transition-all duration-700 ease-out"
                                            style={{
                                                width: `${pct}%`,
                                                background:
                                                    gradients[
                                                        i % gradients.length
                                                    ],
                                                boxShadow:
                                                    pct > 0
                                                        ? "inset 0 1px 0 rgba(255,255,255,0.25), 0 1px 3px rgba(0,0,0,0.1)"
                                                        : undefined,
                                            }}
                                        />
                                    </div>
                                </div>
                            )
                        })
                    const hasOciaParticipants = ociaStages.some(
                        (s) => s.count > 0,
                    )
                    const hasConfirmationParticipants = confirmationStages.some(
                        (s) => s.count > 0,
                    )
                    return (
                        <div className="space-y-4">
                            {hasOciaParticipants && (
                                <>
                                    <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                                        OCIA Track
                                    </div>
                                    {renderBars(ociaStages, ociaGradients)}
                                </>
                            )}
                            {hasConfirmationParticipants && (
                                <>
                                    <div
                                        className={`text-xs font-semibold uppercase tracking-wider text-muted-foreground ${hasOciaParticipants ? "mt-2" : ""}`}
                                    >
                                        Confirmation Track
                                    </div>
                                    {renderBars(
                                        confirmationStages,
                                        confirmGradients,
                                    )}
                                </>
                            )}
                        </div>
                    )
                })()}
            </div>

            {/* Follow-up lists */}
            <FollowUpCards atRisk={atRisk} withoutSponsor={withoutSponsor} />

            {/* ═══════════════════════════════════════════
                EXPORT
               ═══════════════════════════════════════════ */}
            {canExport && (
                <>
                    <SectionHeader
                        icon={<Download size={18} />}
                        title="Export Data"
                        className="animate-fade-up stagger-5"
                    />

                    <div className="card-elevated p-6">
                        <h2 className="mb-1 text-xl font-semibold leading-snug">
                            Take It With You
                        </h2>
                        <p className="mb-5 text-sm text-muted-foreground">
                            Spreadsheets ready for printing, sharing, or your
                            next team meeting
                        </p>
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <ExportButton
                                label="Participant Roster"
                                description="Full directory with contact info, stages, and status"
                                onClick={() =>
                                    exportParticipants(cohortParticipants)
                                }
                            />
                            <ExportButton
                                label="Sponsor Directory"
                                description="Sponsors with assigned participants"
                                onClick={() =>
                                    exportSponsors(
                                        sponsors ?? [],
                                        cohortParticipants,
                                    )
                                }
                            />
                            <ExportButton
                                label="Attendance Records"
                                description="Every session record with statuses"
                                onClick={() =>
                                    exportAttendance(
                                        allSessions,
                                        attendance.filter((a) =>
                                            cohortParticipantIds.has(
                                                a.participantId,
                                            ),
                                        ),
                                        cohortParticipants,
                                    )
                                }
                            />
                            <ExportButton
                                label="Attendance Grid"
                                description="Participant × session matrix with type, stage, and rates"
                                onClick={() =>
                                    exportAttendanceSummary(
                                        allSessions,
                                        attendance.filter((a) =>
                                            cohortParticipantIds.has(
                                                a.participantId,
                                            ),
                                        ),
                                        cohortParticipants,
                                    )
                                }
                            />
                            <ExportButton
                                label="Readiness Checklist"
                                description="Per-participant checklist: sponsor, interview, documents, attendance"
                                onClick={() =>
                                    exportReadinessReport(
                                        cohortParticipants,
                                        attendance.filter((a) =>
                                            cohortParticipantIds.has(
                                                a.participantId,
                                            ),
                                        ),
                                    )
                                }
                            />
                            <ExportButton
                                label="Contact Sheet"
                                description="Printable phone & email list with sponsor contacts"
                                onClick={() =>
                                    exportContactSheet(
                                        cohortParticipants,
                                        sponsors ?? [],
                                    )
                                }
                            />
                        </div>
                    </div>
                </>
            )}
        </PageContainer>
    )
}

// ============================================================================
// Follow-up cards with 3-item cap + "View All" modal
// ============================================================================

const PREVIEW_LIMIT = 3

type FollowUpParticipant = ParticipantWithRelations & {
    attendanceRate: number
    presentCount: number
    totalSessions: number
}

function FollowUpCards({
    atRisk,
    withoutSponsor,
}: {
    atRisk: FollowUpParticipant[]
    withoutSponsor: ParticipantWithRelations[]
}) {
    const [modal, setModal] = useState<"followUp" | "sponsors" | null>(null)

    if (atRisk.length === 0 && withoutSponsor.length === 0) return null

    const cardCount =
        (atRisk.length > 0 ? 1 : 0) + (withoutSponsor.length > 0 ? 1 : 0)

    return (
        <>
            <div
                className={`mb-10 grid gap-5 ${cardCount === 2 ? "lg:grid-cols-2" : ""}`}
            >
                {atRisk.length > 0 && (
                    <div className="rounded-xl border-2 border-amber-200 bg-amber-50 p-6 shadow-sm dark:border-amber-800 dark:bg-amber-950/20">
                        <div className="mb-4 flex items-start justify-between">
                            <div>
                                <h3 className="mb-1 text-xl font-semibold leading-snug text-amber-900 dark:text-amber-200">
                                    Needing Follow-Up
                                </h3>
                                <p className="text-sm text-amber-700 dark:text-amber-400">
                                    Below 60% attendance — may need a check-in
                                    call
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => exportFollowUpList(atRisk)}
                                className="flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-100/80 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-200 transition-colors dark:border-amber-700 dark:bg-amber-900/40 dark:text-amber-300 dark:hover:bg-amber-900/60"
                                title="Export follow-up list"
                            >
                                <Download size={13} />
                                Export
                            </button>
                        </div>
                        <div className="space-y-2">
                            {atRisk.slice(0, PREVIEW_LIMIT).map((p) => (
                                <FollowUpRow
                                    key={p.id}
                                    participant={p}
                                    inCard
                                />
                            ))}
                        </div>
                        {atRisk.length > PREVIEW_LIMIT && (
                            <button
                                type="button"
                                onClick={() => setModal("followUp")}
                                className="mt-3 w-full rounded-lg bg-amber-100 px-4 py-2 text-sm font-medium text-amber-800 hover:bg-amber-200 transition-colors dark:bg-amber-900/30 dark:text-amber-300 dark:hover:bg-amber-900/50"
                            >
                                View all {atRisk.length} participants
                            </button>
                        )}
                    </div>
                )}

                {withoutSponsor.length > 0 && (
                    <div className="rounded-xl border-2 border-blue-200 bg-blue-50 p-6 shadow-sm dark:border-blue-800 dark:bg-blue-950/20">
                        <div className="mb-4 flex items-start justify-between">
                            <div>
                                <h3 className="mb-1 text-xl font-semibold leading-snug text-blue-900 dark:text-blue-200">
                                    Without Sponsors
                                </h3>
                                <p className="text-sm text-blue-700 dark:text-blue-400">
                                    No sponsor assigned — pair before next rite
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() =>
                                    exportWithoutSponsors(withoutSponsor)
                                }
                                className="flex items-center gap-1.5 rounded-lg border border-blue-300 bg-blue-100/80 px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-200 transition-colors dark:border-blue-700 dark:bg-blue-900/40 dark:text-blue-300 dark:hover:bg-blue-900/60"
                                title="Export without sponsors list"
                            >
                                <Download size={13} />
                                Export
                            </button>
                        </div>
                        <div className="space-y-2">
                            {withoutSponsor.slice(0, PREVIEW_LIMIT).map((p) => (
                                <SponsorRow key={p.id} participant={p} inCard />
                            ))}
                        </div>
                        {withoutSponsor.length > PREVIEW_LIMIT && (
                            <button
                                type="button"
                                onClick={() => setModal("sponsors")}
                                className="mt-3 w-full rounded-lg bg-blue-100 px-4 py-2 text-sm font-medium text-blue-800 hover:bg-blue-200 transition-colors dark:bg-blue-900/30 dark:text-blue-300 dark:hover:bg-blue-900/50"
                            >
                                View all {withoutSponsor.length} participants
                            </button>
                        )}
                    </div>
                )}
            </div>

            {/* Follow-up modal */}
            {modal === "followUp" &&
                createPortal(
                    <ListModal
                        title="Needing Follow-Up"
                        subtitle={`${atRisk.length} participant${atRisk.length !== 1 ? "s" : ""} below 60% attendance`}
                        onClose={() => setModal(null)}
                        onExport={() => exportFollowUpList(atRisk)}
                    >
                        {atRisk.map((p) => (
                            <FollowUpRow key={p.id} participant={p} />
                        ))}
                    </ListModal>,
                    document.body,
                )}

            {/* Without sponsors modal */}
            {modal === "sponsors" &&
                createPortal(
                    <ListModal
                        title="Without Sponsors"
                        subtitle={`${withoutSponsor.length} participant${withoutSponsor.length !== 1 ? "s" : ""} need a sponsor assigned`}
                        onClose={() => setModal(null)}
                        onExport={() => exportWithoutSponsors(withoutSponsor)}
                    >
                        {withoutSponsor.map((p) => (
                            <SponsorRow key={p.id} participant={p} />
                        ))}
                    </ListModal>,
                    document.body,
                )}
        </>
    )
}

function ListModal({
    title,
    subtitle,
    onClose,
    onExport,
    children,
}: {
    title: string
    subtitle: string
    onClose: () => void
    onExport?: () => void
    children: React.ReactNode
}) {
    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
            role="dialog"
            onClick={(e) => {
                if (e.target === e.currentTarget) onClose()
            }}
            onKeyDown={(e) => {
                if (e.key === "Escape") onClose()
            }}
        >
            <div
                className="card-float flex w-full max-w-lg flex-col overflow-hidden"
                style={{ maxHeight: "80vh" }}
            >
                <div className="px-6 pt-6 pb-4">
                    <div className="flex items-start justify-between">
                        <h3 className="text-xl font-semibold leading-snug">
                            {title}
                        </h3>
                        <div className="flex items-center gap-1.5">
                            {onExport && (
                                <button
                                    type="button"
                                    onClick={onExport}
                                    className="flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                    title="Export list"
                                >
                                    <Download size={13} />
                                    Export
                                </button>
                            )}
                            <button
                                type="button"
                                onClick={onClose}
                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                            >
                                <X size={18} />
                            </button>
                        </div>
                    </div>
                    <p className="mt-1 text-sm text-muted-foreground">
                        {subtitle}
                    </p>
                </div>
                <div className="flex-1 space-y-2 overflow-y-auto px-6 pb-6">
                    {children}
                </div>
            </div>
        </div>
    )
}

function FollowUpRow({
    participant: p,
    inCard,
}: {
    participant: FollowUpParticipant
    inCard?: boolean
}) {
    const typeLabel =
        p.type === "catechumen"
            ? "Catechumen"
            : p.type === "confirmation_candidate"
              ? "Confirmation"
              : "Candidate"
    return (
        <div
            className={`rounded-lg px-4 py-3 transition-all duration-150 hover:translate-x-0.5 hover:shadow-sm ${inCard ? "bg-white/60 hover:bg-white/80 dark:bg-black/20 dark:hover:bg-black/30" : "bg-muted/50 hover:bg-muted/80"}`}
        >
            <div className="flex items-center justify-between">
                <span className="font-medium">
                    {p.lastName}, {p.firstName}
                </span>
                <Badge
                    variant={p.attendanceRate < 40 ? "destructive" : "warning"}
                >
                    {p.attendanceRate}%
                </Badge>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                <span>
                    {p.presentCount}/{p.totalSessions} sessions
                </span>
                <span className="text-muted-foreground/40">&middot;</span>
                <span
                    className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium ${TYPE_PILL_COLORS[p.type] ?? ""}`}
                >
                    {typeLabel}
                </span>
                {p.currentStage && (
                    <>
                        <span className="text-muted-foreground/40">
                            &middot;
                        </span>
                        <span>{p.currentStage.displayName}</span>
                    </>
                )}
            </div>
            {(p.email || p.phone) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground/70">
                    {p.email && (
                        <span className="flex items-center gap-1">
                            <Mail size={10} className="shrink-0" />
                            {p.email}
                        </span>
                    )}
                    {p.phone && (
                        <span className="flex items-center gap-1">
                            <Phone size={10} className="shrink-0" />
                            {p.phone}
                        </span>
                    )}
                </div>
            )}
        </div>
    )
}

function SponsorRow({
    participant: p,
    inCard,
}: {
    participant: ParticipantWithRelations
    inCard?: boolean
}) {
    const typeLabel =
        p.type === "catechumen"
            ? "Catechumen"
            : p.type === "confirmation_candidate"
              ? "Confirmation"
              : "Candidate"
    return (
        <div
            className={`rounded-lg px-4 py-3 transition-all duration-150 hover:translate-x-0.5 hover:shadow-sm ${inCard ? "bg-white/60 hover:bg-white/80 dark:bg-black/20 dark:hover:bg-black/30" : "bg-muted/50 hover:bg-muted/80"}`}
        >
            <div className="flex items-center justify-between">
                <span className="font-medium">
                    {p.lastName}, {p.firstName}
                </span>
                <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_PILL_COLORS[p.type] ?? ""}`}
                >
                    {typeLabel}
                </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                {p.currentStage && <span>{p.currentStage.displayName}</span>}
                {p.status !== "active" && (
                    <>
                        <span className="text-muted-foreground/40">
                            &middot;
                        </span>
                        <span className="capitalize">{p.status}</span>
                    </>
                )}
            </div>
            {(p.email || p.phone) && (
                <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground/70">
                    {p.email && (
                        <span className="flex items-center gap-1">
                            <Mail size={10} className="shrink-0" />
                            {p.email}
                        </span>
                    )}
                    {p.phone && (
                        <span className="flex items-center gap-1">
                            <Phone size={10} className="shrink-0" />
                            {p.phone}
                        </span>
                    )}
                </div>
            )}
        </div>
    )
}

// ============================================================================
// Sub-components
// ============================================================================

function SectionHeader({
    icon,
    title,
    className = "",
}: {
    icon: React.ReactNode
    title: string
    className?: string
}) {
    return (
        <div className={`mb-5 flex items-center gap-3 ${className}`}>
            <span className="text-muted-foreground">{icon}</span>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {title}
            </h2>
            <div className="h-px flex-1 bg-border" />
        </div>
    )
}

function ExportButton({
    label,
    description,
    onClick,
}: {
    label: string
    description: string
    onClick: () => void
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex items-start gap-3 rounded-xl border border-border p-4 text-left hover:bg-accent active:scale-[0.98] transition-all"
        >
            <FileSpreadsheet
                size={20}
                className="mt-0.5 shrink-0 text-emerald-600"
            />
            <div>
                <div className="font-medium">{label}</div>
                <div className="text-xs text-muted-foreground">
                    {description}
                </div>
            </div>
        </button>
    )
}
