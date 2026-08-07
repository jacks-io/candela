import { Download, Loader2, Save, Users, X } from "lucide-react"
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import { RecordMetadata } from "@/components/record-metadata"
import { Badge } from "@/components/ui/badge"
import { DatePicker } from "@/components/ui/date-picker"
import { useCohorts } from "@/hooks/use-cohorts"
import { useParticipants } from "@/hooks/use-participants"
import {
    useSession,
    useSessionAttendance,
    useUpdateAttendance,
    useUpdateSession,
} from "@/hooks/use-sessions"
import type { Attendance } from "@/lib/types"
import { parseLocalDate, todayDateString } from "@/lib/utils"

// ============================================================================
// Attendance constants
// ============================================================================

type AttendanceStatus = Attendance["status"]

const statusStyles: Record<
    AttendanceStatus,
    { bg: string; text: string; label: string }
> = {
    unmarked: {
        bg: "bg-muted/60 dark:bg-muted/30 border-border",
        text: "text-muted-foreground",
        label: "Unmarked",
    },
    present: {
        bg: "bg-emerald-100 dark:bg-emerald-900/30 border-emerald-300 dark:border-emerald-700",
        text: "text-emerald-800 dark:text-emerald-200",
        label: "Present",
    },
    absent: {
        bg: "bg-red-100 dark:bg-red-900/30 border-red-300 dark:border-red-700",
        text: "text-red-800 dark:text-red-200",
        label: "Absent",
    },
    excused: {
        bg: "bg-amber-100 dark:bg-amber-900/30 border-amber-300 dark:border-amber-700",
        text: "text-amber-800 dark:text-amber-200",
        label: "Excused",
    },
}

const pastCycle: AttendanceStatus[] = ["present", "absent", "excused"]
const currentCycle: AttendanceStatus[] = [
    "unmarked",
    "present",
    "absent",
    "excused",
]

// ============================================================================
// Component
// ============================================================================

export function SessionDetailContent({
    sessionId,
    onClose,
}: {
    sessionId: string
    onClose?: () => void
}) {
    const { data: session, isLoading } = useSession(sessionId)
    const { data: existingAttendance } = useSessionAttendance(sessionId)

    const [activeTab, setActiveTab] = useState<"details" | "attendance">(
        "details",
    )

    // --- Computed attendance counts ---
    const attendance = existingAttendance ?? []
    const presentCount = attendance.filter((a) => a.status === "present").length
    const absentCount = attendance.filter((a) => a.status === "absent").length
    const excusedCount = attendance.filter((a) => a.status === "excused").length

    // --- Save state lifted from tabs ---
    const [detailsSaveState, setDetailsSaveState] = useState<{
        hasChanges: boolean
        onSave: () => Promise<void>
    }>({ hasChanges: false, onSave: async () => {} })

    const [attendanceSaveState, setAttendanceSaveState] = useState<{
        hasChanges: boolean
        onSave: () => Promise<void>
    }>({ hasChanges: false, onSave: async () => {} })

    const currentSave =
        activeTab === "details" ? detailsSaveState : attendanceSaveState

    const [saving, setSaving] = useState(false)
    const handleSave = async () => {
        setSaving(true)
        try {
            await currentSave.onSave()
        } finally {
            setSaving(false)
        }
    }

    const [isScrolled, setIsScrolled] = useState(false)
    const scrollRef = useRef<HTMLDivElement>(null)

    const [exporting, setExporting] = useState(false)
    const handleExport = async () => {
        if (!session || !existingAttendance) return
        setExporting(true)
        try {
            const { exportSessionReport } = await import("@/lib/export")
            await exportSessionReport(session, existingAttendance)
        } finally {
            setExporting(false)
        }
    }

    if (isLoading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="animate-spin text-muted-foreground" />
            </div>
        )
    }

    if (!session) {
        return (
            <div className="py-12 text-center text-muted-foreground">
                Session not found.
            </div>
        )
    }

    return (
        <div className="flex h-full flex-col overflow-hidden transition-[height] duration-300 ease-in-out">
            {/* Fixed header */}
            <div className="shrink-0 px-6 pt-6">
                {/* Top-right actions */}
                <div className="absolute right-4 top-4 z-10 flex items-center gap-2">
                    <button
                        type="button"
                        onClick={handleExport}
                        disabled={exporting || !existingAttendance}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1.5 text-xs font-medium text-muted-foreground/60 hover:text-foreground hover:bg-accent transition-colors disabled:opacity-40"
                    >
                        {exporting ? (
                            <Loader2 size={14} className="animate-spin" />
                        ) : (
                            <Download size={14} />
                        )}
                        Export
                    </button>
                    {onClose && (
                        <button
                            type="button"
                            onClick={onClose}
                            className="rounded-md p-1.5 text-muted-foreground/60 hover:text-foreground hover:bg-accent transition-colors"
                        >
                            <X size={18} />
                        </button>
                    )}
                </div>

                {/* Header: topic, date, catechist */}
                <div className="mb-4 pr-16">
                    <h1
                        className="text-2xl font-bold leading-tight tracking-tight"
                        style={{ fontFamily: "var(--font-heading)" }}
                    >
                        {session.topic}
                    </h1>
                    <p
                        className="mt-1 text-sm text-muted-foreground"
                        style={{ fontFamily: "var(--font-heading)" }}
                    >
                        {parseLocalDate(session.date).toLocaleDateString(
                            undefined,
                            {
                                weekday: "long",
                                year: "numeric",
                                month: "long",
                                day: "numeric",
                            },
                        )}
                        {session.catechist &&
                            ` · ${session.catechist.fullName}`}
                    </p>
                    <div className="mt-2">
                        <RecordMetadata
                            createdAt={session.createdAt}
                            updatedAt={session.updatedAt}
                            createdBy={session.createdByName}
                        />
                    </div>
                </div>

                {/* Attendance metrics (when data exists) */}
                {attendance.length > 0 && (
                    <div className="mb-5 grid grid-cols-3 gap-3">
                        <div className="rounded-xl bg-muted/50 p-3 text-center">
                            <div
                                className="text-xl font-bold text-emerald-600"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {presentCount}
                            </div>
                            <div className="text-xs text-muted-foreground">
                                Present
                            </div>
                        </div>
                        <div className="rounded-xl bg-muted/50 p-3 text-center">
                            <div
                                className="text-xl font-bold text-red-600"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {absentCount}
                            </div>
                            <div className="text-xs text-muted-foreground">
                                Absent
                            </div>
                        </div>
                        <div className="rounded-xl bg-muted/50 p-3 text-center">
                            <div
                                className="text-xl font-bold text-amber-600"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {excusedCount}
                            </div>
                            <div className="text-xs text-muted-foreground">
                                Excused
                            </div>
                        </div>
                    </div>
                )}

                {/* Tab bar */}
                <div className="mb-5 flex gap-1 rounded-lg bg-muted p-1">
                    <button
                        type="button"
                        onClick={() => setActiveTab("details")}
                        className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                            activeTab === "details"
                                ? "bg-background shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                        Details
                    </button>
                    <button
                        type="button"
                        onClick={() => setActiveTab("attendance")}
                        className={`flex-1 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                            activeTab === "attendance"
                                ? "bg-background shadow-sm"
                                : "text-muted-foreground hover:text-foreground"
                        }`}
                    >
                        Attendance
                    </button>
                </div>
            </div>

            {/* Scrollable tab content */}
            <div
                ref={scrollRef}
                className="min-h-0 flex-1 overflow-y-auto"
                onScroll={(e) => setIsScrolled(e.currentTarget.scrollTop > 4)}
            >
                <div
                    className={`pointer-events-none sticky top-0 z-10 -mb-10 h-10 bg-gradient-to-b from-background via-background/50 to-transparent transition-opacity duration-300 ${isScrolled ? "opacity-100" : "opacity-0"}`}
                />
                <div className="px-6 pb-6">
                    {activeTab === "details" && (
                        <DetailsTab
                            sessionId={sessionId}
                            session={session}
                            onSaveStateChange={setDetailsSaveState}
                        />
                    )}

                    {activeTab === "attendance" && (
                        <AttendanceTab
                            sessionId={sessionId}
                            sessionDate={session.date}
                            cohortId={session.cohortId}
                            onSaveStateChange={setAttendanceSaveState}
                        />
                    )}
                </div>
            </div>

            {/* Pinned save bar — outside scroll area */}
            {currentSave.hasChanges && (
                <div className="shrink-0 border-t border-border bg-background px-6 py-3 animate-fade-up">
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={saving}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                    >
                        {saving ? (
                            <Loader2 size={16} className="animate-spin" />
                        ) : (
                            <Save size={16} />
                        )}
                        {activeTab === "details"
                            ? "Save Changes"
                            : "Save Attendance"}
                    </button>
                </div>
            )}
        </div>
    )
}

// ============================================================================
// Details Tab — editable form
// ============================================================================

function DetailsTab({
    sessionId,
    session,
    onSaveStateChange,
}: {
    sessionId: string
    session: NonNullable<ReturnType<typeof useSession>["data"]>
    onSaveStateChange: (state: {
        hasChanges: boolean
        onSave: () => Promise<void>
    }) => void
}) {
    const updateSession = useUpdateSession()

    // Label association ids (BACKLOG A11Y-2)
    const fid = useId()

    const [topic, setTopic] = useState(session.topic)
    const [date, setDate] = useState(session.date)
    const [notes, setNotes] = useState(session.notes ?? "")

    const originalTopic = useRef(session.topic)
    const originalDate = useRef(session.date)
    const originalNotes = useRef(session.notes ?? "")

    // Reset when session changes (e.g. after save refetch)
    useEffect(() => {
        setTopic(session.topic)
        setDate(session.date)
        setNotes(session.notes ?? "")
        originalTopic.current = session.topic
        originalDate.current = session.date
        originalNotes.current = session.notes ?? ""
    }, [session.topic, session.date, session.notes])

    const hasChanges =
        topic !== originalTopic.current ||
        date !== originalDate.current ||
        notes !== originalNotes.current

    const handleSave = useCallback(async () => {
        await updateSession.mutateAsync({
            id: sessionId,
            topic,
            date,
            notes: notes || null,
        })
    }, [sessionId, topic, date, notes, updateSession])

    // Report save state to parent
    useEffect(() => {
        onSaveStateChange({ hasChanges, onSave: handleSave })
    }, [hasChanges, handleSave, onSaveStateChange])

    return (
        <div className="space-y-4">
            <div>
                <label
                    htmlFor={`${fid}-topic`}
                    className="mb-1 block text-sm font-medium"
                >
                    Topic
                </label>
                <input
                    id={`${fid}-topic`}
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:border-gold/50 focus:outline-none focus:ring-1 focus:ring-gold/30 transition-colors"
                />
            </div>
            <div>
                <label
                    htmlFor={`${fid}-date`}
                    className="mb-1 block text-sm font-medium"
                >
                    Date
                </label>
                <DatePicker
                    id={`${fid}-date`}
                    value={date}
                    onChange={setDate}
                />
            </div>
            <div>
                <label
                    htmlFor={`${fid}-notes`}
                    className="mb-1 block text-sm font-medium"
                >
                    Notes
                </label>
                <textarea
                    id={`${fid}-notes`}
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Add session notes..."
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground/40 focus:border-gold/50 focus:outline-none focus:ring-1 focus:ring-gold/30 transition-colors"
                />
            </div>
        </div>
    )
}

// ============================================================================
// Attendance Tab — inline status cycling
// ============================================================================

function AttendanceTab({
    sessionId,
    sessionDate,
    cohortId,
    onSaveStateChange,
}: {
    sessionId: string
    sessionDate: string
    cohortId: string | null
    onSaveStateChange: (state: {
        hasChanges: boolean
        onSave: () => Promise<void>
    }) => void
}) {
    const { data: existingAttendance } = useSessionAttendance(sessionId)
    const { data: cohorts } = useCohorts()
    const sessionCohort = cohorts?.find((c) => c.id === cohortId)
    const { data: allParticipants, isLoading: loadingParticipants } =
        useParticipants(sessionCohort?.name)
    const updateAttendance = useUpdateAttendance()

    const isPast = sessionDate < todayDateString()
    const cycle = isPast ? pastCycle : currentCycle
    const defaultStatus: AttendanceStatus = isPast ? "present" : "unmarked"

    const activeParticipants = useMemo(
        () => (allParticipants ?? []).filter((p) => p.status === "active"),
        [allParticipants],
    )

    const [records, setRecords] = useState<Record<string, AttendanceStatus>>({})
    const [initialized, setInitialized] = useState(false)
    const originalRecords = useRef<Record<string, AttendanceStatus>>({})

    useEffect(() => {
        if (loadingParticipants || initialized) return
        if (activeParticipants.length === 0) return
        const initial: Record<string, AttendanceStatus> = {}
        for (const p of activeParticipants) {
            const existing = existingAttendance?.find(
                (a) => a.participantId === p.id,
            )
            initial[p.id] = existing?.status ?? defaultStatus
        }
        setRecords(initial)
        originalRecords.current = { ...initial }
        setInitialized(true)
    }, [
        activeParticipants,
        existingAttendance,
        loadingParticipants,
        initialized,
        defaultStatus,
    ])

    const toggleStatus = (participantId: string) => {
        setRecords((prev) => {
            const current = prev[participantId] ?? defaultStatus
            const idx = cycle.indexOf(current)
            const next = cycle[(idx + 1) % cycle.length]
            return { ...prev, [participantId]: next }
        })
    }

    const hasChanges = useMemo(() => {
        if (!initialized) return false
        const orig = originalRecords.current
        return Object.keys(records).some((id) => records[id] !== orig[id])
    }, [records, initialized])

    const handleSave = useCallback(async () => {
        // For past sessions, resolve any remaining "unmarked" to "absent"
        const resolved = Object.fromEntries(
            Object.entries(records).map(([id, status]) => [
                id,
                isPast && status === "unmarked" ? "absent" : status,
            ]),
        ) as Record<string, AttendanceStatus>
        await updateAttendance.mutateAsync({
            sessionId,
            records: Object.entries(resolved).map(
                ([participantId, status]) => ({ participantId, status }),
            ),
        })
        setRecords(resolved)
        originalRecords.current = { ...resolved }
    }, [records, sessionId, updateAttendance, isPast])

    // Report save state to parent
    useEffect(() => {
        onSaveStateChange({ hasChanges, onSave: handleSave })
    }, [hasChanges, handleSave, onSaveStateChange])

    if (loadingParticipants) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="animate-spin text-muted-foreground" />
            </div>
        )
    }

    if (activeParticipants.length === 0) {
        return (
            <div className="rounded-xl bg-muted/50 py-8 text-center">
                <Users
                    size={28}
                    className="mx-auto mb-2 text-muted-foreground/50"
                />
                <p className="text-sm font-medium text-muted-foreground">
                    No active participants
                </p>
            </div>
        )
    }

    return (
        <div className="space-y-1.5">
            {activeParticipants.map((p) => {
                const status = records[p.id] ?? defaultStatus
                const style = statusStyles[status]
                const changed =
                    initialized &&
                    records[p.id] !== originalRecords.current[p.id]
                return (
                    <button
                        key={p.id}
                        type="button"
                        onClick={() => toggleStatus(p.id)}
                        className={`flex w-full items-center justify-between rounded-lg border px-4 py-2.5 transition-colors ${style.bg}`}
                    >
                        <span className="text-sm font-medium">
                            {p.lastName}, {p.firstName}
                        </span>
                        <Badge
                            variant="outline"
                            className={`${style.text} border-current text-[11px] ${changed ? "ring-2 ring-gold/40 ring-offset-1" : ""}`}
                        >
                            {style.label}
                        </Badge>
                    </button>
                )
            })}
        </div>
    )
}
