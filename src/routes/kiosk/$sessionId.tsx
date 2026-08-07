import { rankItem } from "@tanstack/match-sorter-utils"
import { createFileRoute, useNavigate } from "@tanstack/react-router"
import {
    Check,
    Grid2x2,
    KeyRound,
    List,
    Loader2,
    LogOut,
    Search,
    UserPlus,
    X,
} from "lucide-react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useCohorts } from "@/hooks/use-cohorts"
import { useParish } from "@/hooks/use-parish"
import { useParticipants, useUpdateParticipant } from "@/hooks/use-participants"
import {
    useMarkAttendance,
    useSession,
    useSessionAttendance,
} from "@/hooks/use-sessions"
import { useStages } from "@/hooks/use-stages"
import { useVirtualKeyboard } from "@/hooks/use-virtual-keyboard"
import { useRegisterWalkIn } from "@/hooks/use-walk-in"
import { supabase } from "@/lib/supabase"
import type { Participant } from "@/lib/types"
import { parseLocalDate } from "@/lib/utils"

export const Route = createFileRoute("/kiosk/$sessionId")({
    component: KioskCheckIn,
})

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("")

// ============================================================================
// Kiosk State Machine
// ============================================================================
type KioskScreen =
    | { type: "pin-enter" }
    | { type: "list" }
    | { type: "confirm"; participant: Participant }
    | { type: "success"; participant: Participant }
    | { type: "walk-in" }
    | { type: "walk-in-success"; name: string }
    | { type: "update-info"; participant: Participant }
    | { type: "pin-exit" }

function KioskCheckIn() {
    const { sessionId } = Route.useParams()
    const navigate = useNavigate()
    const { data: session, isLoading: loadingSession } = useSession(sessionId)
    const { data: parish, isLoading: loadingParish } = useParish(
        session?.parishId,
    )
    const { data: cohorts, isLoading: loadingCohorts } = useCohorts()
    const sessionCohort = cohorts?.find((c) => c.id === session?.cohortId)

    // FAIL CLOSED. If this session has no resolvable cohort we fetch nothing
    // and render an error, rather than falling through to an unfiltered query
    // that would put every participant in the parish on a public tablet.
    // (BACKLOG PRIV-1)
    const cohortResolved = Boolean(sessionCohort)
    const cohortMissing = !loadingSession && !loadingCohorts && !cohortResolved
    const { data: participants, isLoading: loadingParticipants } =
        useParticipants(sessionCohort?.name, { enabled: cohortResolved })
    const { data: existingAttendance } = useSessionAttendance(sessionId)
    const markAttendance = useMarkAttendance()
    const { data: stages } = useStages()
    const registerWalkIn = useRegisterWalkIn()
    const updateParticipant = useUpdateParticipant()

    const inquiryStage = stages?.find((s) => s.sortOrder === 1)
    const activeCohort = sessionCohort ?? cohorts?.find((c) => c.isActive)

    const kioskPin = parish?.kioskPin ?? "1234"
    const autoResetMs = parish?.kioskTimeoutMs ?? 5000

    const [screen, setScreen] = useState<KioskScreen>({ type: "pin-enter" })
    const [search, setSearch] = useState("")
    const [sortBy, setSortBy] = useState<"first" | "last">("last")
    const [viewMode, setViewMode] = useState<"grid" | "list">("grid")
    const [checkedIn, setCheckedIn] = useState<Set<string>>(new Set())
    const [isScrolled, setIsScrolled] = useState(false)
    const searchRef = useRef<HTMLInputElement>(null)
    const listRef = useRef<HTMLDivElement>(null)
    const { keyboardHeight } = useVirtualKeyboard()

    // Initialize checked-in state from existing attendance
    useEffect(() => {
        if (existingAttendance) {
            const alreadyPresent = existingAttendance
                .filter((a) => a.status === "present")
                .map((a) => a.participantId)
            if (alreadyPresent.length > 0) {
                setCheckedIn(new Set(alreadyPresent))
            }
        }
    }, [existingAttendance])

    const activeParticipants = useMemo(
        () =>
            (participants ?? []).filter(
                (p) =>
                    p.status === "active" ||
                    (p.status === "pending" && checkedIn.has(p.id)),
            ),
        [participants, checkedIn],
    )

    // Sort participants
    const sorted = [...activeParticipants].sort((a, b) => {
        if (sortBy === "last") {
            return a.lastName.localeCompare(b.lastName)
        }
        return a.firstName.localeCompare(b.firstName)
    })

    // Filter by search
    const filtered = sorted.filter((p) => {
        if (!search) return true
        const name = `${p.firstName} ${p.lastName}`
        return rankItem(name, search).passed
    })

    // Group by first letter
    const grouped = new Map<string, Participant[]>()
    for (const p of filtered) {
        const letter = (
            sortBy === "last" ? p.lastName : p.firstName
        )[0].toUpperCase()
        if (!grouped.has(letter)) grouped.set(letter, [])
        grouped.get(letter)?.push(p)
    }

    // Scroll to letter — if the target is in the first visible row, scroll to top
    const scrollToLetter = useCallback((letter: string) => {
        const el = document.getElementById(`kiosk-letter-${letter}`)
        const container = listRef.current
        if (!el || !container) return
        const elTop = el.offsetTop - container.offsetTop
        // If the card is within the first row height, just scroll to top
        if (elTop < 200) {
            container.scrollTo({ top: 0, behavior: "smooth" })
        } else {
            el.scrollIntoView({ behavior: "smooth", block: "start" })
        }
    }, [])

    // Handle check-in — persist to Supabase
    const handleCheckIn = useCallback(
        (participant: Participant) => {
            const newCheckedIn = new Set(checkedIn).add(participant.id)
            setCheckedIn(newCheckedIn)
            setScreen({ type: "success", participant })

            // Mark ONLY this person present.
            //
            // This used to rebuild the whole roster and write "unmarked" for
            // everyone not in `checkedIn` — which is seeded from `present` rows
            // only. So every tap reset every absent/excused mark a catechist had
            // entered for the session, and deleted pending walk-ins (they are
            // not `status === "active"`, so the rebuild excluded them entirely).
            // Deterministic, not a race. (BACKLOG DATA-1, DATA-5)
            markAttendance.mutate({
                sessionId,
                participantId: participant.id,
                status: "present",
            })
        },
        [checkedIn, sessionId, markAttendance],
    )

    // Auto-reset from success screens
    useEffect(() => {
        if (screen.type !== "success" && screen.type !== "walk-in-success")
            return
        const timer = setTimeout(() => {
            setScreen({ type: "list" })
            setSearch("")
        }, autoResetMs)
        return () => clearTimeout(timer)
    }, [screen, autoResetMs])

    // Clear search when returning to list (but don't auto-focus to avoid tablet keyboard)
    useEffect(() => {
        if (screen.type === "list") {
            searchRef.current?.blur()
        }
    }, [screen.type])

    // Track scroll position for fade
    useEffect(() => {
        const el = listRef.current
        if (!el) return
        const onScroll = () => setIsScrolled(el.scrollTop > 8)
        el.addEventListener("scroll", onScroll, { passive: true })
        return () => el.removeEventListener("scroll", onScroll)
    }, [screen.type])

    // PIN exit handler
    const handlePinSuccess = useCallback(() => {
        navigate({ to: "/sessions" })
    }, [navigate])

    // ========================================================================
    // Loading State
    // ========================================================================
    if (loadingSession || loadingParish || loadingParticipants) {
        return (
            <div className="flex h-dvh items-center justify-center bg-background">
                <Loader2 className="h-12 w-12 animate-spin text-muted-foreground" />
            </div>
        )
    }

    // ========================================================================
    // Cohort could not be resolved — refuse to show a roster (BACKLOG PRIV-1)
    // ========================================================================
    if (cohortMissing) {
        return (
            <div className="flex h-dvh flex-col items-center justify-center gap-4 bg-background px-8 text-center">
                <h1 className="text-2xl font-semibold">
                    This session isn't ready for check-in
                </h1>
                <p className="max-w-md text-muted-foreground">
                    It isn't linked to a group yet. Please ask a catechist to
                    set the group for this session, then start the kiosk again.
                </p>
                <button
                    type="button"
                    onClick={() => navigate({ to: "/sessions" })}
                    className="mt-2 h-11 rounded-lg bg-primary px-6 text-sm font-medium text-primary-foreground"
                >
                    Back to sessions
                </button>
            </div>
        )
    }

    // ========================================================================
    // PIN Entry Gate
    // ========================================================================
    const isDemo = sessionCohort?.name?.toLowerCase() === "demo"

    if (screen.type === "pin-enter") {
        return (
            <PinOverlay
                correctPin={kioskPin}
                title="Start Kiosk Mode"
                description="Enter PIN to begin check-in"
                showDemoHint={isDemo}
                onSuccess={() => setScreen({ type: "list" })}
                onCancel={() => navigate({ to: "/sessions" })}
            />
        )
    }

    // ========================================================================
    // PIN Exit Overlay
    // ========================================================================
    if (screen.type === "pin-exit") {
        return (
            <PinOverlay
                correctPin={kioskPin}
                title="Exit Kiosk Mode"
                description="Enter PIN to exit"
                showDemoHint={isDemo}
                onSuccess={handlePinSuccess}
                onCancel={() => setScreen({ type: "list" })}
            />
        )
    }

    // ========================================================================
    // Success Screen
    // ========================================================================
    if (screen.type === "success") {
        return (
            <SuccessScreen
                participant={screen.participant}
                autoResetMs={autoResetMs}
                onDone={() => {
                    setScreen({ type: "list" })
                    setSearch("")
                }}
            />
        )
    }

    // ========================================================================
    // Walk-In Registration Screen
    // ========================================================================
    if (screen.type === "walk-in") {
        return (
            <WalkInScreen
                onRegister={async (firstName, lastName, email, type) => {
                    if (!session?.parishId || !inquiryStage || !activeCohort)
                        return
                    const newParticipant = await registerWalkIn.mutateAsync({
                        firstName,
                        lastName,
                        email: email || undefined,
                        type,
                        parishId: session.parishId,
                        currentStageId: inquiryStage.id,
                        cohortYear: activeCohort.name,
                    })
                    // Also check them in to this session
                    await supabase.from("attendance").insert({
                        session_id: sessionId,
                        participant_id: newParticipant.id,
                        status: "present",
                    })
                    setCheckedIn((prev) => new Set(prev).add(newParticipant.id))
                    setScreen({ type: "walk-in-success", name: firstName })
                }}
                isSubmitting={registerWalkIn.isPending}
                onCancel={() => setScreen({ type: "list" })}
            />
        )
    }

    // ========================================================================
    // Walk-In Success Screen
    // ========================================================================
    if (screen.type === "walk-in-success") {
        return (
            <WalkInSuccessScreen
                name={screen.name}
                autoResetMs={autoResetMs}
                onDone={() => {
                    setScreen({ type: "list" })
                    setSearch("")
                }}
            />
        )
    }

    // ========================================================================
    // Update Info Screen — a quick touchpoint for the participant to review
    // and correct their own contact details before checking in.
    //
    // Contact details ONLY. The participant-type picker is hidden: `catechumen`
    // means UNBAPTIZED, which is a canonical determination made from evidence
    // by the director, never self-selected at a tablet (BACKLOG DOM-3).
    //
    // This screen previously collected edits and discarded every one of them
    // while its button read "Save & Check In" (BACKLOG UX-4). It now persists
    // before checking in, and surfaces a failure instead of claiming success.
    // ========================================================================
    if (screen.type === "update-info") {
        const participant = screen.participant
        return (
            <WalkInScreen
                title="Your details"
                subtitle="Check these are right — we'll use them to stay in touch"
                submitLabel="Save & Check In"
                showType={false}
                initialValues={{
                    firstName: participant.firstName,
                    lastName: participant.lastName,
                    email: participant.email ?? "",
                }}
                isSubmitting={updateParticipant.isPending}
                onRegister={async (firstName, lastName, email) => {
                    // Throws on failure — WalkInScreen catches and shows the
                    // error, and we never reach check-in.
                    await updateParticipant.mutateAsync({
                        id: participant.id,
                        firstName,
                        lastName,
                        email: email.trim() ? email.trim() : null,
                    })
                    handleCheckIn({
                        ...participant,
                        firstName,
                        lastName,
                        email: email.trim() ? email.trim() : null,
                    })
                }}
                onCancel={() => setScreen({ type: "confirm", participant })}
            />
        )
    }

    // ========================================================================
    // Confirm Screen
    // ========================================================================
    if (screen.type === "confirm") {
        return (
            <ConfirmScreen
                participant={screen.participant}
                onConfirm={() => handleCheckIn(screen.participant)}
                onUpdateInfo={() =>
                    setScreen({
                        type: "update-info",
                        participant: screen.participant,
                    })
                }
                onCancel={() => setScreen({ type: "list" })}
            />
        )
    }

    // ========================================================================
    // Main List Screen
    // ========================================================================
    return (
        <div
            className="flex flex-col overflow-hidden bg-background select-none transition-[height] duration-200"
            style={{
                height:
                    keyboardHeight > 0
                        ? `calc(100dvh - ${keyboardHeight}px)`
                        : "100dvh",
            }}
        >
            {/* Session Masthead */}
            <div className="flex shrink-0 items-center justify-between border-b border-border/30 px-5 pb-4 pt-5 md:px-8">
                {/* Left: count + session info */}
                <div className="flex items-end gap-4">
                    {/* Check-in count */}
                    <div className="rounded-2xl bg-success/8 px-5 py-3 text-center">
                        <p className="flex items-baseline justify-center gap-2">
                            <span
                                className="text-4xl leading-none tracking-tighter text-success md:text-5xl"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {checkedIn.size}
                            </span>
                            <span
                                className="text-lg text-success/40 md:text-xl"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                / {activeParticipants.length}
                            </span>
                        </p>
                        <p className="mt-0.5 text-[10px] font-semibold uppercase tracking-widest text-success/60">
                            Checked In
                        </p>
                    </div>
                    {/* Session info */}
                    <div>
                        <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60">
                            Session Check-In
                        </p>
                        <p
                            className="mt-1 text-2xl leading-snug tracking-tight text-foreground md:text-3xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {session?.topic ?? "Check-In"}
                        </p>
                        <p
                            className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground md:text-base"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {session
                                ? parseLocalDate(
                                      session.date,
                                  ).toLocaleDateString(undefined, {
                                      weekday: "long",
                                      month: "long",
                                      day: "numeric",
                                  })
                                : ""}
                            <button
                                type="button"
                                onClick={() => setScreen({ type: "pin-exit" })}
                                className="ml-1 inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs text-muted-foreground/25 transition-colors hover:bg-muted/50 hover:text-muted-foreground"
                            >
                                <LogOut size={12} />
                                Exit
                            </button>
                        </p>
                    </div>
                </div>

                {/* Right: Walk-In CTA */}
                <button
                    type="button"
                    onClick={() => setScreen({ type: "walk-in" })}
                    className="group flex items-center gap-4"
                >
                    <div className="flex flex-col items-end text-right">
                        <span
                            className="text-2xl leading-tight tracking-tight text-gold transition-colors group-hover:text-gold-hover md:text-3xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            Walk-In
                        </span>
                        <span className="mt-0.5 text-xs text-muted-foreground/60">
                            Not on the list? Tap here
                        </span>
                    </div>
                    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gold text-white transition-all duration-300 group-hover:scale-110 group-hover:shadow-[0_0_24px_rgba(184,150,12,0.3)]">
                        <UserPlus
                            size={22}
                            className="transition-transform duration-300 group-hover:scale-110"
                        />
                    </div>
                </button>
            </div>

            {/* Search + Sort */}
            <div className="flex shrink-0 items-stretch gap-3 px-5 py-3 md:px-8">
                <div className="relative flex-1">
                    <Search
                        size={22}
                        className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground"
                    />
                    <input
                        ref={searchRef}
                        type="text"
                        placeholder="Search by name..."
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        className="h-14 w-full rounded-2xl border border-input bg-background pl-12 pr-12 text-lg"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => setSearch("")}
                            className="absolute right-4 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:text-foreground transition-colors"
                        >
                            <X size={20} />
                        </button>
                    )}
                </div>
                <button
                    type="button"
                    onClick={() =>
                        setSortBy((s) => (s === "first" ? "last" : "first"))
                    }
                    className="shrink-0 rounded-2xl border border-input bg-background px-5 h-14 text-base font-medium hover:bg-accent transition-colors"
                >
                    {sortBy === "first" ? "First Name" : "Last Name"}
                </button>
                <div className="flex shrink-0 overflow-hidden rounded-2xl border border-input h-14">
                    <button
                        type="button"
                        onClick={() => setViewMode("grid")}
                        className={`flex items-center justify-center px-5 transition-colors ${viewMode === "grid" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-accent"}`}
                    >
                        <Grid2x2 size={22} />
                    </button>
                    <button
                        type="button"
                        onClick={() => setViewMode("list")}
                        className={`flex items-center justify-center px-5 transition-colors ${viewMode === "list" ? "bg-primary text-primary-foreground" : "bg-background text-muted-foreground hover:bg-accent"}`}
                    >
                        <List size={22} />
                    </button>
                </div>
            </div>

            {/* Main Content Area */}
            <div className="relative flex min-h-0 flex-1 overflow-hidden">
                {/* Top fade overlay — only on scroll, only over cards */}
                <div
                    className={`pointer-events-none absolute left-0 right-10 top-0 z-10 h-16 bg-gradient-to-b from-background via-background/60 to-transparent transition-opacity duration-300 md:right-12 ${isScrolled ? "opacity-100" : "opacity-0"}`}
                />

                {/* Participants */}
                <div
                    ref={listRef}
                    className="flex-1 overflow-y-auto scroll-smooth px-4 pt-4 pb-3 md:px-6"
                >
                    {(() => {
                        const noResults =
                            filtered.length === 0 && search.length > 0

                        if (noResults) {
                            return (
                                <div className="card-inset mx-auto mt-8 max-w-md p-12 text-center">
                                    <UserPlus
                                        size={36}
                                        className="mx-auto mb-3 text-muted-foreground/50"
                                    />
                                    <p className="text-lg font-medium text-muted-foreground">
                                        Can't find your name?
                                    </p>
                                    <p className="mt-1 text-sm text-muted-foreground/70">
                                        No results for "{search}". You can
                                        register as a walk-in below.
                                    </p>
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setScreen({ type: "walk-in" })
                                        }
                                        className="mt-5 inline-flex items-center gap-2 rounded-2xl border-2 border-dashed border-gold/40 bg-gold/[0.06] px-8 py-4 text-lg font-semibold text-gold transition-all hover:border-gold/70 hover:bg-gold/[0.1] hover:shadow-md active:scale-[0.97]"
                                    >
                                        <UserPlus size={22} />
                                        Walk-In Registration
                                    </button>
                                </div>
                            )
                        }

                        if (viewMode === "list") {
                            return (
                                <div className="space-y-6">
                                    {[...grouped.entries()].map(
                                        ([letter, participants]) => (
                                            <div
                                                key={letter}
                                                id={`kiosk-letter-${letter}`}
                                                className="scroll-mt-20"
                                            >
                                                <div className="mb-3 flex items-center gap-3">
                                                    <span className="text-sm font-semibold uppercase tracking-wider text-muted-foreground font-heading">
                                                        {letter}
                                                    </span>
                                                    <div className="h-px flex-1 bg-border" />
                                                </div>
                                                <div className="space-y-2.5">
                                                    {participants.map((p) => {
                                                        const isChecked =
                                                            checkedIn.has(p.id)
                                                        return (
                                                            <button
                                                                key={p.id}
                                                                type="button"
                                                                disabled={
                                                                    isChecked
                                                                }
                                                                onClick={() =>
                                                                    setScreen({
                                                                        type: "confirm",
                                                                        participant:
                                                                            p,
                                                                    })
                                                                }
                                                                className={`group flex w-full items-center gap-4 rounded-xl border-2 px-4 py-3 transition-all active:scale-[0.99] ${
                                                                    isChecked
                                                                        ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30"
                                                                        : "border-border/80 bg-card shadow-sm hover:border-gold/40 hover:bg-gold/[0.04] hover:shadow-md hover:shadow-gold/10"
                                                                }`}
                                                            >
                                                                <div
                                                                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-base font-bold font-heading ring-2 transition-all ${
                                                                        isChecked
                                                                            ? "bg-gradient-to-br from-emerald-400 to-emerald-600 text-white ring-emerald-300 dark:ring-emerald-700"
                                                                            : "bg-gradient-to-br from-zinc-200 to-zinc-300 text-zinc-600 ring-zinc-300/50 group-hover:from-gold/25 group-hover:to-gold/15 group-hover:text-gold group-hover:ring-gold/30 dark:from-zinc-700 dark:to-zinc-800 dark:text-zinc-300 dark:ring-zinc-600/50"
                                                                    }`}
                                                                >
                                                                    {isChecked ? (
                                                                        <Check
                                                                            size={
                                                                                20
                                                                            }
                                                                        />
                                                                    ) : (
                                                                        `${p.firstName[0]}${p.lastName[0]}`
                                                                    )}
                                                                </div>
                                                                <span
                                                                    className={`text-lg font-semibold ${isChecked ? "text-emerald-700 dark:text-emerald-300" : "text-foreground"}`}
                                                                >
                                                                    {sortBy ===
                                                                    "last"
                                                                        ? `${p.lastName}, ${p.firstName}`
                                                                        : `${p.firstName} ${p.lastName}`}
                                                                </span>
                                                                {isChecked && (
                                                                    <span className="ml-auto text-sm text-emerald-600 dark:text-emerald-400">
                                                                        Checked
                                                                        in
                                                                    </span>
                                                                )}
                                                            </button>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        ),
                                    )}

                                    {/* Walk-in CTA at end of list */}
                                    <button
                                        type="button"
                                        onClick={() =>
                                            setScreen({ type: "walk-in" })
                                        }
                                        className="flex w-full items-center gap-4 rounded-xl border-2 border-dashed border-gold/30 bg-gold/[0.04] px-4 py-3 transition-all hover:border-gold/60 hover:bg-gold/[0.08] hover:shadow-md active:scale-[0.99]"
                                    >
                                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-gold/15 text-gold">
                                            <UserPlus size={20} />
                                        </div>
                                        <span className="text-lg font-semibold text-gold">
                                            Not on the list? Walk-In
                                        </span>
                                    </button>
                                </div>
                            )
                        }

                        // Grid view
                        const firstInGroup = new Set<string>()
                        const letterForId = new Map<string, string>()
                        for (const [
                            letter,
                            participants,
                        ] of grouped.entries()) {
                            if (participants.length > 0) {
                                firstInGroup.add(participants[0].id)
                                letterForId.set(participants[0].id, letter)
                            }
                        }

                        return (
                            <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
                                {filtered.map((p) => {
                                    const isChecked = checkedIn.has(p.id)
                                    const isFirst = firstInGroup.has(p.id)
                                    const letter = letterForId.get(p.id)
                                    return (
                                        <button
                                            key={p.id}
                                            id={
                                                isFirst
                                                    ? `kiosk-letter-${letter}`
                                                    : undefined
                                            }
                                            type="button"
                                            disabled={isChecked}
                                            onClick={() =>
                                                setScreen({
                                                    type: "confirm",
                                                    participant: p,
                                                })
                                            }
                                            className={`group relative flex h-44 flex-col items-center justify-start gap-3 rounded-2xl border-2 px-5 pt-6 pb-5 text-center transition-all active:scale-[0.97] ${isFirst ? "scroll-mt-20" : ""} ${
                                                isChecked
                                                    ? "border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/30"
                                                    : "border-border/80 bg-card shadow-sm hover:border-gold/40 hover:bg-gold/[0.04] hover:shadow-md hover:shadow-gold/10"
                                            }`}
                                        >
                                            {/* Letter badge */}
                                            {isFirst && (
                                                <span className="absolute -top-1 -left-1 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                                                    {letter}
                                                </span>
                                            )}

                                            {/* Avatar */}
                                            <div
                                                className={`flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-full text-2xl font-bold font-heading ring-2 transition-all ${
                                                    isChecked
                                                        ? "bg-gradient-to-br from-emerald-400 to-emerald-600 text-white ring-emerald-300 dark:ring-emerald-700"
                                                        : "bg-gradient-to-br from-zinc-200 to-zinc-300 text-zinc-600 ring-zinc-300/50 group-hover:from-gold/25 group-hover:to-gold/15 group-hover:text-gold group-hover:ring-gold/30 dark:from-zinc-700 dark:to-zinc-800 dark:text-zinc-300 dark:ring-zinc-600/50"
                                                }`}
                                            >
                                                {isChecked ? (
                                                    <Check size={28} />
                                                ) : (
                                                    `${p.firstName[0]}${p.lastName[0]}`
                                                )}
                                            </div>

                                            {/* Name */}
                                            <div className="min-w-0">
                                                <div
                                                    className={`text-base font-semibold leading-tight ${isChecked ? "text-emerald-700 dark:text-emerald-300" : "text-foreground"}`}
                                                >
                                                    {sortBy === "last"
                                                        ? `${p.lastName}, ${p.firstName}`
                                                        : `${p.firstName} ${p.lastName}`}
                                                </div>
                                                <div
                                                    className={`mt-0.5 text-xs ${isChecked ? "text-emerald-600 dark:text-emerald-400" : "text-transparent"}`}
                                                >
                                                    {isChecked
                                                        ? "Checked in"
                                                        : "\u00A0"}
                                                </div>
                                            </div>
                                        </button>
                                    )
                                })}

                                {/* Walk-In card — always last */}
                                <button
                                    type="button"
                                    onClick={() =>
                                        setScreen({ type: "walk-in" })
                                    }
                                    className="relative flex h-44 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-gold/40 bg-gold/[0.06] p-5 text-center transition-all active:scale-[0.97] hover:border-gold/70 hover:bg-gold/[0.1] hover:shadow-md"
                                >
                                    <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gold/15 text-gold">
                                        <UserPlus size={28} />
                                    </div>
                                    <div className="min-w-0">
                                        <div className="text-base font-semibold leading-tight text-gold">
                                            Walk-In
                                        </div>
                                        <div className="mt-0.5 text-xs text-gold/60">
                                            Not on the list? Tap here
                                        </div>
                                    </div>
                                </button>
                            </div>
                        )
                    })()}
                </div>

                {/* Alphabet Scrubber — vertically centered dial */}
                <div
                    className="flex w-10 shrink-0 flex-col items-center py-2 md:w-12"
                    onPointerDown={(e) => {
                        e.preventDefault()
                        const el = document.elementFromPoint(
                            e.clientX,
                            e.clientY,
                        )
                        const letter = el?.getAttribute("data-letter")
                        if (letter) scrollToLetter(letter)
                    }}
                    onPointerMove={(e) => {
                        if (e.buttons === 0) return
                        const el = document.elementFromPoint(
                            e.clientX,
                            e.clientY,
                        )
                        const letter = el?.getAttribute("data-letter")
                        if (letter) scrollToLetter(letter)
                    }}
                >
                    {/* Letters — flex-1 with evenly distributed spacing */}
                    <div className="flex min-h-0 flex-1 flex-col items-center justify-evenly">
                        {(() => {
                            const items: Array<
                                | { type: "letter"; letter: string }
                                | { type: "dot"; key: string }
                            > = []
                            let gapOpen = false
                            for (const letter of ALPHABET) {
                                if (grouped.has(letter)) {
                                    if (gapOpen) {
                                        items.push({
                                            type: "dot",
                                            key: `dot-${letter}`,
                                        })
                                        gapOpen = false
                                    }
                                    items.push({ type: "letter", letter })
                                } else {
                                    gapOpen = true
                                }
                            }
                            return items.map((item) =>
                                item.type === "letter" ? (
                                    <button
                                        key={item.letter}
                                        type="button"
                                        data-letter={item.letter}
                                        onClick={() =>
                                            scrollToLetter(item.letter)
                                        }
                                        className="flex w-full items-center justify-center text-xs font-bold text-muted-foreground transition-colors hover:text-foreground active:scale-110 active:text-gold md:text-sm"
                                    >
                                        {item.letter}
                                    </button>
                                ) : (
                                    <div
                                        key={item.key}
                                        className="flex w-full items-center justify-center"
                                    >
                                        <div className="h-1 w-1 rounded-full bg-muted-foreground/25" />
                                    </div>
                                ),
                            )
                        })()}
                    </div>
                </div>
            </div>
        </div>
    )
}

// ============================================================================
// Confirm Screen
// ============================================================================
function ConfirmScreen({
    participant,
    onConfirm,
    onUpdateInfo,
    onCancel,
}: {
    participant: Participant
    onConfirm: () => void
    onUpdateInfo: () => void
    onCancel: () => void
}) {
    return (
        <div className="flex h-dvh flex-col items-center justify-center bg-gradient-to-b from-gold/5 via-gold/[0.02] to-background p-6 select-none">
            {/* Card */}
            <div className="kiosk-fade-in w-full max-w-sm rounded-3xl border-2 border-gold/30 bg-card p-8 text-center shadow-xl">
                {/* Avatar — large, matches grid card style */}
                <div className="mx-auto mb-5 flex h-28 w-28 items-center justify-center rounded-full bg-gold/15 text-5xl font-bold font-heading text-gold ring-2 ring-gold/20">
                    {participant.firstName[0]}
                    {participant.lastName[0]}
                </div>

                <h1
                    className="mb-1 text-3xl font-bold leading-tight"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    {participant.firstName} {participant.lastName}
                </h1>
                <p className="mb-8 text-base text-muted-foreground">
                    Is this you?
                </p>

                {/* Primary action */}
                <button
                    type="button"
                    onClick={onConfirm}
                    className="w-full rounded-2xl bg-gold px-4 py-4 text-lg font-semibold text-white shadow-lg shadow-gold/20 hover:bg-gold-hover active:scale-[0.97] transition-all"
                >
                    Check Me In
                </button>

                {/*
                    "Update Info" was removed here. It opened a form, collected
                    edits, and discarded every one of them while the button read
                    "Save & Check In" (BACKLOG UX-4).

                    It should not simply be wired up: this is an unauthenticated
                    tablet in a public lobby, and letting it write directly to
                    participant records is the same mistake the moderated intake
                    design exists to avoid. Re-add it as a change REQUEST that a
                    director reviews, alongside the inquiries queue.
                */}
                <div className="mt-3 flex gap-3">
                    <button
                        type="button"
                        onClick={onCancel}
                        className="flex-1 rounded-2xl border-2 border-border px-4 py-4 text-lg font-medium text-muted-foreground hover:bg-accent active:scale-[0.97] transition-all"
                    >
                        Not Me
                    </button>
                    <button
                        type="button"
                        onClick={onUpdateInfo}
                        className="flex-1 rounded-2xl border-2 border-border px-4 py-4 text-lg font-medium text-muted-foreground hover:bg-accent active:scale-[0.97] transition-all"
                    >
                        Update Info
                    </button>
                </div>
            </div>
        </div>
    )
}

// ============================================================================
// Success Screen — the moment of delight
// ============================================================================
function SuccessScreen({
    participant,
    autoResetMs,
    onDone,
}: {
    participant: Participant
    autoResetMs: number
    onDone: () => void
}) {
    return (
        <button
            type="button"
            className="flex h-dvh w-full flex-col items-center justify-center bg-gradient-to-b from-emerald-500/20 via-emerald-500/8 to-background p-6 select-none"
            onClick={onDone}
        >
            {/* Card */}
            <div className="kiosk-fade-in w-full max-w-sm rounded-3xl border-2 border-emerald-300 bg-emerald-50 p-8 text-center shadow-xl dark:border-emerald-800 dark:bg-emerald-950/30">
                {/* Animated checkmark */}
                <div className="relative mx-auto mb-6 h-28 w-28">
                    {/* Pulse rings */}
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div className="kiosk-pulse-ring h-28 w-28 rounded-full border-4 border-emerald-400" />
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div
                            className="kiosk-pulse-ring h-28 w-28 rounded-full border-4 border-emerald-400"
                            style={{ animationDelay: "0.5s" }}
                        />
                    </div>

                    {/* Check circle */}
                    <div className="kiosk-check-in relative flex h-28 w-28 items-center justify-center rounded-full bg-emerald-500 shadow-lg shadow-emerald-500/30">
                        <Check
                            size={56}
                            className="text-white"
                            strokeWidth={3}
                        />
                    </div>
                </div>

                {/* Welcome text */}
                <div
                    className="kiosk-fade-in"
                    style={{ animationDelay: "0.3s", opacity: 0 }}
                >
                    <p className="mb-1 font-heading text-4xl font-bold text-emerald-800 dark:text-emerald-200">
                        Welcome, {participant.firstName}!
                    </p>
                    <p className="text-base text-emerald-600 dark:text-emerald-400">
                        You're all checked in
                    </p>
                </div>

                {/* Countdown bar */}
                <div className="mt-8">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-emerald-200 dark:bg-emerald-800">
                        <div
                            className="kiosk-countdown h-full rounded-full bg-emerald-500"
                            style={{
                                animationDuration: `${autoResetMs}ms`,
                            }}
                        />
                    </div>
                    <p className="mt-3 text-sm text-emerald-500">
                        Tap anywhere to continue
                    </p>
                </div>
            </div>
        </button>
    )
}

// ============================================================================
// Walk-In Registration Screen
// ============================================================================
type ParticipantType = "catechumen" | "candidate" | "confirmation_candidate"

const TYPE_PILLS: Array<{
    value: ParticipantType
    label: string
    hint: string
}> = [
    { value: "catechumen", label: "Catechumen", hint: "Not yet\nbaptized" },
    { value: "candidate", label: "Candidate", hint: "Baptized\nnon-Catholic" },
    {
        value: "confirmation_candidate",
        label: "Confirmation",
        hint: "Baptized\nCatholic",
    },
]

function WalkInScreen({
    onRegister,
    isSubmitting,
    onCancel,
    initialValues,
    title = "Welcome!",
    subtitle = "Tell us a little about yourself",
    submitLabel = "Register",
    showType = true,
}: {
    onRegister: (
        firstName: string,
        lastName: string,
        email: string,
        type: ParticipantType,
    ) => Promise<void>
    isSubmitting: boolean
    onCancel: () => void
    initialValues?: {
        firstName?: string
        lastName?: string
        email?: string
        type?: ParticipantType
    }
    title?: string
    subtitle?: string
    submitLabel?: string
    /** Show the participant-type picker. False when reviewing an existing record. */
    showType?: boolean
}) {
    const [firstName, setFirstName] = useState(initialValues?.firstName ?? "")
    const [lastName, setLastName] = useState(initialValues?.lastName ?? "")
    const [email, setEmail] = useState(initialValues?.email ?? "")
    const [type, setType] = useState<ParticipantType>(
        initialValues?.type ?? "catechumen",
    )
    const [error, setError] = useState("")
    const { keyboardHeight } = useVirtualKeyboard()

    const handleSubmit = async () => {
        if (!firstName.trim() || !lastName.trim()) {
            setError("First and last name are required")
            return
        }
        setError("")
        try {
            await onRegister(
                firstName.trim(),
                lastName.trim(),
                email.trim(),
                type,
            )
        } catch {
            setError("Something went wrong. Please try again.")
        }
    }

    const cardRef = useRef<HTMLDivElement>(null)
    const [translateY, setTranslateY] = useState(0)

    useEffect(() => {
        if (keyboardHeight <= 0 || !cardRef.current) {
            setTranslateY(0)
            return
        }
        const cardRect = cardRef.current.getBoundingClientRect()
        const keyboardTop = window.innerHeight - keyboardHeight
        const overlap = cardRect.bottom - keyboardTop + 24 // 24px breathing room
        setTranslateY(overlap > 0 ? overlap : 0)
    }, [keyboardHeight])

    return (
        <div className="h-dvh overflow-hidden bg-gradient-to-b from-gold/5 via-gold/[0.02] to-background select-none">
            <div
                className="flex h-full flex-col items-center overflow-y-auto p-6 transition-transform duration-300 ease-out"
                style={{
                    transform:
                        translateY > 0
                            ? `translateY(-${translateY}px)`
                            : "translateY(0)",
                }}
            >
                <div
                    ref={cardRef}
                    className="kiosk-fade-in my-auto w-full max-w-md rounded-3xl border-2 border-gold/30 bg-card p-8 shadow-xl"
                >
                    {/* Header */}
                    <div className="mb-8 text-center">
                        <div className="mx-auto mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-gold/15 text-gold">
                            <UserPlus size={36} />
                        </div>
                        <h1
                            className="text-3xl font-bold leading-tight text-gold"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {title}
                        </h1>
                        <p className="mt-1 text-base text-muted-foreground">
                            {subtitle}
                        </p>
                    </div>

                    {/* Form */}
                    <div className="space-y-5">
                        <input
                            type="text"
                            placeholder="First Name *"
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            className="w-full rounded-2xl border-2 border-input bg-background px-5 py-4 text-lg placeholder:text-muted-foreground/50 focus:border-gold focus:outline-none"
                        />
                        <input
                            type="text"
                            placeholder="Last Name *"
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            className="w-full rounded-2xl border-2 border-input bg-background px-5 py-4 text-lg placeholder:text-muted-foreground/50 focus:border-gold focus:outline-none"
                        />
                        <input
                            type="email"
                            placeholder="Email (optional)"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full rounded-2xl border-2 border-input bg-background px-5 py-4 text-lg placeholder:text-muted-foreground/50 focus:border-gold focus:outline-none"
                        />

                        {/*
                            Registration type pills.
                            Hidden when the participant is reviewing their own
                            record: `catechumen` means UNBAPTIZED, a canonical
                            determination made from evidence by the director —
                            never self-selected at a tablet. Letting someone
                            re-pick it here would be BACKLOG DOM-3 in a new
                            place.
                        */}
                        {showType && (
                            <div>
                                <p className="mb-2 text-base font-medium text-muted-foreground">
                                    I am a...
                                </p>
                                <div className="grid grid-cols-3 gap-2">
                                    {TYPE_PILLS.map((pill) => {
                                        const selected = type === pill.value
                                        return (
                                            <button
                                                key={pill.value}
                                                type="button"
                                                onClick={() =>
                                                    setType(pill.value)
                                                }
                                                className={`flex flex-col justify-start rounded-2xl border-2 px-3 py-3 text-center transition-all active:scale-[0.97] ${
                                                    selected
                                                        ? "border-gold bg-gold/10 text-gold shadow-md shadow-gold/15"
                                                        : "border-border bg-background text-muted-foreground hover:border-gold/30 hover:shadow-md"
                                                }`}
                                            >
                                                <span className="text-base font-semibold leading-tight">
                                                    {pill.label}
                                                </span>
                                                <span className="mt-0.5 whitespace-pre-line text-[11px] leading-tight opacity-60">
                                                    {pill.hint}
                                                </span>
                                            </button>
                                        )
                                    })}
                                </div>
                            </div>
                        )}
                    </div>

                    {error && (
                        <p className="mt-4 text-center text-sm text-destructive">
                            {error}
                        </p>
                    )}

                    {/* Actions */}
                    <div className="mt-8 flex gap-3">
                        <button
                            type="button"
                            onClick={onCancel}
                            className="flex-1 rounded-2xl border-2 border-border px-4 py-4 text-lg font-medium text-muted-foreground hover:bg-accent active:scale-[0.97] transition-all"
                        >
                            Back
                        </button>
                        <button
                            type="button"
                            onClick={handleSubmit}
                            disabled={isSubmitting}
                            className="flex-1 rounded-2xl bg-gold px-4 py-4 text-lg font-semibold text-white shadow-lg shadow-gold/20 hover:bg-gold-hover active:scale-[0.97] transition-all disabled:opacity-60"
                        >
                            {isSubmitting ? (
                                <Loader2 className="mx-auto h-6 w-6 animate-spin" />
                            ) : (
                                submitLabel
                            )}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    )
}

// ============================================================================
// Walk-In Success Screen
// ============================================================================
function WalkInSuccessScreen({
    name,
    autoResetMs,
    onDone,
}: {
    name: string
    autoResetMs: number
    onDone: () => void
}) {
    return (
        <button
            type="button"
            className="flex h-dvh w-full flex-col items-center justify-center bg-gradient-to-b from-emerald-500/20 via-emerald-500/8 to-background p-6 select-none"
            onClick={onDone}
        >
            <div className="kiosk-fade-in w-full max-w-sm rounded-3xl border-2 border-gold/40 bg-amber-50 p-8 text-center shadow-xl dark:border-gold/30 dark:bg-amber-950/20">
                {/* Animated icon */}
                <div className="relative mx-auto mb-6 h-28 w-28">
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div className="kiosk-pulse-ring h-28 w-28 rounded-full border-4 border-gold/60" />
                    </div>
                    <div className="absolute inset-0 flex items-center justify-center">
                        <div
                            className="kiosk-pulse-ring h-28 w-28 rounded-full border-4 border-gold/60"
                            style={{ animationDelay: "0.5s" }}
                        />
                    </div>
                    <div className="kiosk-check-in relative flex h-28 w-28 items-center justify-center rounded-full bg-gold shadow-lg shadow-gold/30">
                        <UserPlus size={48} className="text-white" />
                    </div>
                </div>

                {/* Welcome text */}
                <div
                    className="kiosk-fade-in"
                    style={{ animationDelay: "0.3s", opacity: 0 }}
                >
                    <p className="mb-1 font-heading text-4xl font-bold text-amber-800 dark:text-amber-200">
                        Welcome, {name}!
                    </p>
                    <p className="text-base text-amber-600 dark:text-amber-400">
                        A team member will follow up with you
                    </p>
                </div>

                {/* Countdown bar */}
                <div className="mt-8">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-amber-200 dark:bg-amber-800">
                        <div
                            className="kiosk-countdown h-full rounded-full bg-gold"
                            style={{ animationDuration: `${autoResetMs}ms` }}
                        />
                    </div>
                    <p className="mt-3 text-sm text-gold">
                        Tap anywhere to continue
                    </p>
                </div>
            </div>
        </button>
    )
}

// ============================================================================
// PIN Overlay
// ============================================================================
function PinOverlay({
    correctPin,
    title,
    description,
    showDemoHint,
    onSuccess,
    onCancel,
}: {
    correctPin: string
    title: string
    description: string
    showDemoHint?: boolean
    onSuccess: () => void
    onCancel: () => void
}) {
    const [pin, setPin] = useState("")
    const [error, setError] = useState(false)
    const pinLength = correctPin.length

    const handleDigit = (digit: string) => {
        const next = pin + digit
        setError(false)
        if (next.length === pinLength) {
            if (next === correctPin) {
                onSuccess()
            } else {
                setError(true)
                setPin("")
            }
        } else {
            setPin(next)
        }
    }

    const handleDelete = () => {
        setPin((prev) => prev.slice(0, -1))
        setError(false)
    }

    return (
        <div className="flex h-dvh flex-col items-center justify-center bg-gradient-to-b from-gold/5 via-gold/[0.02] to-background p-8 select-none">
            <div className="kiosk-fade-in w-full max-w-sm rounded-3xl border-2 border-gold/30 bg-card p-8 text-center shadow-xl">
                <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-gold/15 text-gold">
                    <KeyRound size={32} />
                </div>
                <h2
                    className="mb-2 text-2xl font-bold"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    {title}
                </h2>
                <p className="mb-8 text-base text-muted-foreground">
                    {description}
                </p>

                {/* PIN Dots */}
                <div className="mb-8 flex justify-center gap-3">
                    {Array.from({ length: pinLength }, (_, i) => (
                        <div
                            key={i}
                            className={`h-5 w-5 rounded-full transition-all ${
                                error
                                    ? "bg-destructive animate-shake"
                                    : i < pin.length
                                      ? "bg-gold scale-110"
                                      : "bg-muted-foreground/20"
                            }`}
                        />
                    ))}
                </div>

                {error && (
                    <p className="mb-4 text-sm text-destructive">
                        Incorrect PIN. Try again.
                    </p>
                )}

                {/* Number Pad */}
                <div className="grid grid-cols-3 gap-3">
                    {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map(
                        (digit) => (
                            <button
                                key={digit}
                                type="button"
                                onClick={() => handleDigit(digit)}
                                className="flex h-16 w-full items-center justify-center rounded-2xl bg-muted text-2xl font-bold hover:bg-accent active:scale-95 transition-all"
                            >
                                {digit}
                            </button>
                        ),
                    )}
                    <button
                        type="button"
                        onClick={onCancel}
                        className="flex h-16 w-full items-center justify-center rounded-2xl text-sm font-medium text-muted-foreground hover:bg-accent transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={() => handleDigit("0")}
                        className="flex h-16 w-full items-center justify-center rounded-2xl bg-muted text-2xl font-bold hover:bg-accent active:scale-95 transition-all"
                    >
                        0
                    </button>
                    <button
                        type="button"
                        onClick={handleDelete}
                        className="flex h-16 w-full items-center justify-center rounded-2xl text-muted-foreground hover:bg-accent transition-colors"
                    >
                        <X size={24} />
                    </button>
                </div>

                {/* Dev helper — only shown for Demo cohort */}
                {showDemoHint && (
                    <div className="mt-6 rounded-xl border border-dashed border-border bg-muted/50 p-4">
                        <p className="text-xs font-medium text-muted-foreground">
                            Demo PIN: "{correctPin}"
                        </p>
                    </div>
                )}
            </div>
        </div>
    )
}
