import {
    createFileRoute,
    Outlet,
    useMatches,
    useNavigate,
} from "@tanstack/react-router"
import { CalendarDays, LayoutGrid, Loader2, Plus } from "lucide-react"
import { useEffect, useMemo, useState } from "react"
import PageContainer from "@/components/PageContainer"
import { CreateSessionModal } from "@/components/sessions/create-session-modal"
import { SessionCalendar } from "@/components/sessions/session-calendar"
import { SessionCard } from "@/components/sessions/session-card"
import { SessionDetailModal } from "@/components/sessions/session-detail-modal"
import { UpcomingSessionBanner } from "@/components/sessions/upcoming-session-banner"
import { QueryState } from "@/components/ui/query-state"
import { useCohorts } from "@/hooks/use-cohorts"
import { usePersistedState } from "@/hooks/use-persisted-state"
import { useAllAttendance, useSessions } from "@/hooks/use-sessions"
import type { SessionWithRelations } from "@/lib/types"
import { parseLocalDate, todayDateString } from "@/lib/utils"

export const Route = createFileRoute("/sessions")({
    component: SessionsLayout,
    // The return type must mark sessionId OPTIONAL, not "present but possibly
    // undefined". Otherwise the router requires a `search` prop on every Link
    // and navigate() targeting /sessions or its children.
    validateSearch: (
        search: Record<string, unknown>,
    ): { sessionId?: string } => ({
        sessionId: (search.sessionId as string) || undefined,
    }),
})

function SessionsLayout() {
    const navigate = useNavigate()
    const matches = useMatches()
    const { sessionId: searchSessionId } = Route.useSearch()

    // Detect child routes
    const isNewRoute = matches.some((m) => m.routeId === "/sessions/new")
    const isChildPage = matches.some(
        (m) =>
            m.routeId === "/sessions/$id" ||
            m.routeId === "/sessions/$id/attendance",
    )

    // Full-page child routes bypass the layout
    if (isChildPage) {
        return <Outlet />
    }

    return (
        <SessionsList
            isNewRoute={isNewRoute}
            onCloseNew={() => navigate({ to: "/sessions" })}
            openSessionId={searchSessionId}
        />
    )
}

function SessionsList({
    isNewRoute,
    onCloseNew,
    openSessionId,
}: {
    isNewRoute: boolean
    onCloseNew: () => void
    openSessionId?: string
}) {
    const navigate = useNavigate()
    const { data: cohorts } = useCohorts()
    const activeCohort = cohorts?.find((c) => c.isActive)
    // The whole result, not just `data` — the calendar below reads its error
    // and pending flags through QueryState.
    const sessionsQuery = useSessions(activeCohort?.id)
    const { data: sessions } = sessionsQuery
    const { data: allAttendance } = useAllAttendance(activeCohort?.id)

    const attendance = allAttendance ?? []

    // View toggle — persisted across navigations
    const [viewMode, setViewMode] = usePersistedState<"cards" | "calendar">(
        "sessions:viewMode",
        "calendar",
    )

    // Modal state
    const [selectedSessionId, setSelectedSessionId] = useState<string | null>(
        null,
    )
    const [showDetail, setShowDetail] = useState(false)

    // Auto-open modal from search param (e.g. ?sessionId=xxx)
    useEffect(() => {
        if (openSessionId) {
            setSelectedSessionId(openSessionId)
            setShowDetail(true)
            // Clear the search param so closing the modal doesn't re-trigger
            navigate({ to: "/sessions", search: {}, replace: true })
        }
    }, [openSessionId, navigate])
    const [showCreate, setShowCreate] = useState(false)
    const [createDefaultDate, setCreateDefaultDate] = useState<
        string | undefined
    >()

    const handleSessionSelect = (session: SessionWithRelations) => {
        setSelectedSessionId(session.id)
        setShowDetail(true)
    }

    const handleDateClick = (dateStr: string) => {
        setCreateDefaultDate(dateStr)
        setShowCreate(true)
    }

    const handleNewSession = () => {
        setCreateDefaultDate(undefined)
        setShowCreate(true)
    }

    const todayStr = todayDateString()

    const { upcoming, past, nextSession, daysUntilNext } = useMemo(() => {
        const all = sessions ?? []
        const sortedUpcoming = all
            .filter((s) => s.date >= todayStr)
            .sort((a, b) => a.date.localeCompare(b.date))
        const sortedPast = all
            .filter((s) => s.date < todayStr)
            .sort((a, b) => b.date.localeCompare(a.date))

        const next = sortedUpcoming[0] ?? null
        const days = next
            ? Math.ceil(
                  (parseLocalDate(next.date).getTime() - Date.now()) /
                      (1000 * 60 * 60 * 24),
              )
            : null

        return {
            upcoming: sortedUpcoming,
            past: sortedPast,
            nextSession: next,
            daysUntilNext: days,
        }
    }, [sessions, todayStr])

    // Remaining upcoming after the first (shown in banner)
    const remainingUpcoming = upcoming.slice(1)

    // Create modal is open via route (/sessions/new) or local state (calendar click)
    const createOpen = isNewRoute || showCreate

    return (
        <PageContainer>
            {/* Header */}
            <div className="animate-fade-up mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                    <h1 className="text-3xl font-bold leading-tight tracking-tight md:text-4xl">
                        Sessions
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        {sessions?.length ?? 0} total sessions
                    </p>
                </div>
                <button
                    type="button"
                    onClick={handleNewSession}
                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                >
                    <Plus size={16} />
                    New Session
                </button>
            </div>

            {/*
                Loading · error · data. Deliberately no `empty` prop: a cohort
                with no sessions is not an exclusive state here — the "Schedule
                your first session" card renders ABOVE a calendar and view
                toggle that stay put. That treatment therefore stays inside the
                data branch, exactly where it was. What changes is that a failed
                fetch now says so instead of rendering the same first-run
                invitation as a genuinely empty schedule (BACKLOG UX-1).
            */}
            <QueryState
                query={sessionsQuery}
                error="the session schedule"
                pending={
                    <div className="flex items-center justify-center py-12">
                        <Loader2 className="animate-spin text-muted-foreground" />
                    </div>
                }
            >
                {() => (
                    <>
                        {/* Empty cohort — encourage first session */}
                        {sessions && sessions.length === 0 && (
                            <button
                                type="button"
                                onClick={handleNewSession}
                                className="group relative mb-8 block w-full overflow-hidden rounded-[var(--radius-card)] border-2 border-dashed border-gold/30 text-left transition-all duration-300 hover:border-gold/60 hover:shadow-lg dark:border-gold/20 dark:hover:border-gold/40"
                            >
                                <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-gold/[0.04] via-transparent to-gold/[0.02] transition-opacity duration-300 group-hover:from-gold/[0.08] group-hover:to-gold/[0.04]" />
                                <div className="relative flex flex-col items-center px-8 py-8 text-center md:py-10">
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
                                    <span className="mt-6 inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/[0.06] px-5 py-2.5 text-sm font-medium text-gold transition-all duration-300 group-hover:border-gold/50 group-hover:bg-gold group-hover:text-white">
                                        <Plus size={16} />
                                        Create Session
                                    </span>
                                </div>
                            </button>
                        )}

                        {/* Next Session banner */}
                        {nextSession && daysUntilNext !== null && (
                            <div className="mb-6 animate-fade-up stagger-1">
                                <h2 className="mb-3 text-xl font-semibold leading-snug">
                                    {nextSession.date === todayStr
                                        ? "Today's Session"
                                        : "Next Session"}
                                </h2>
                                <UpcomingSessionBanner
                                    session={nextSession}
                                    attendance={attendance}
                                    daysUntil={Math.max(0, daysUntilNext)}
                                    onSelect={handleSessionSelect}
                                />
                            </div>
                        )}

                        {/* Section title + view toggle */}
                        <div className="animate-fade-up stagger-2 mb-4 flex items-center justify-between">
                            <h2 className="text-xl font-semibold leading-snug text-muted-foreground">
                                {viewMode === "calendar"
                                    ? "Calendar"
                                    : "Past Sessions"}
                            </h2>
                            <div className="flex rounded-lg border border-border p-0.5">
                                <button
                                    type="button"
                                    onClick={() => setViewMode("calendar")}
                                    className={`rounded-md p-1.5 transition-colors ${
                                        viewMode === "calendar"
                                            ? "bg-accent text-foreground"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                    title="Calendar view"
                                >
                                    <CalendarDays size={16} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setViewMode("cards")}
                                    className={`rounded-md p-1.5 transition-colors ${
                                        viewMode === "cards"
                                            ? "bg-accent text-foreground"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                    title="Card view"
                                >
                                    <LayoutGrid size={16} />
                                </button>
                            </div>
                        </div>

                        {/* Calendar view */}
                        {viewMode === "calendar" && (
                            <SessionCalendar
                                sessions={sessions ?? []}
                                onSessionClick={handleSessionSelect}
                                onDateClick={handleDateClick}
                            />
                        )}

                        {/* Cards view */}
                        {viewMode === "cards" && (
                            <>
                                {/* Remaining upcoming (skip the first — it's in the banner) */}
                                {remainingUpcoming.length > 0 && (
                                    <div className="mb-8">
                                        <h2 className="mb-3 text-lg font-semibold leading-snug">
                                            Upcoming
                                        </h2>
                                        <div className="space-y-2">
                                            {remainingUpcoming.map(
                                                (session) => (
                                                    <SessionCard
                                                        key={session.id}
                                                        session={session}
                                                        variant="upcoming"
                                                        attendance={attendance}
                                                        onSelect={
                                                            handleSessionSelect
                                                        }
                                                    />
                                                ),
                                            )}
                                        </div>
                                    </div>
                                )}

                                {/* Past */}
                                {past.length > 0 ? (
                                    <div className="space-y-2">
                                        {past.map((session) => (
                                            <SessionCard
                                                key={session.id}
                                                session={session}
                                                variant="past"
                                                attendance={attendance}
                                                onSelect={handleSessionSelect}
                                            />
                                        ))}
                                    </div>
                                ) : (
                                    <div className="flex flex-col items-center rounded-[var(--radius-card)] border-2 border-dashed border-border/40 px-8 py-12 text-center">
                                        <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted/40 text-muted-foreground/50">
                                            <CalendarDays size={26} />
                                        </div>
                                        <p
                                            className="mt-4 text-lg font-semibold tracking-tight text-foreground"
                                            style={{
                                                fontFamily:
                                                    "var(--font-heading)",
                                            }}
                                        >
                                            No past sessions yet
                                        </p>
                                        <p className="mt-1.5 max-w-xs text-sm leading-relaxed text-muted-foreground">
                                            Completed sessions and their
                                            attendance records will appear here.
                                        </p>
                                    </div>
                                )}
                            </>
                        )}
                    </>
                )}
            </QueryState>

            {/* Modals */}
            <SessionDetailModal
                sessionId={selectedSessionId}
                open={showDetail}
                onOpenChange={setShowDetail}
            />
            <CreateSessionModal
                open={createOpen}
                onOpenChange={(open) => {
                    if (!open) {
                        setShowCreate(false)
                        setCreateDefaultDate(undefined)
                        if (isNewRoute) onCloseNew()
                    }
                }}
                defaultDate={createDefaultDate}
            />
        </PageContainer>
    )
}
