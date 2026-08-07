import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { ArrowLeft, Loader2, Save, Users } from "lucide-react"
import { useState } from "react"
import PageContainer from "@/components/PageContainer"
import { Badge } from "@/components/ui/badge"
import { useCohorts } from "@/hooks/use-cohorts"
import { useParticipants } from "@/hooks/use-participants"
import {
    useSession,
    useSessionAttendance,
    useUpdateAttendance,
} from "@/hooks/use-sessions"
import type { Attendance } from "@/lib/types"
import { parseLocalDate, todayDateString } from "@/lib/utils"

export const Route = createFileRoute("/sessions/$id/attendance")({
    component: TakeAttendance,
})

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

/** For past sessions, cycle without "unmarked". For today/future, start from unmarked. */
const pastCycle: AttendanceStatus[] = ["present", "absent", "excused"]
const currentCycle: AttendanceStatus[] = [
    "unmarked",
    "present",
    "absent",
    "excused",
]

function TakeAttendance() {
    const { id } = Route.useParams()
    const navigate = useNavigate()
    const { data: session, isLoading: loadingSession } = useSession(id)
    const { data: existingAttendance } = useSessionAttendance(id)
    const { data: cohorts } = useCohorts()
    const sessionCohort = cohorts?.find((c) => c.id === session?.cohortId)
    const { data: allParticipants, isLoading: loadingParticipants } =
        useParticipants(sessionCohort?.name)
    const updateAttendance = useUpdateAttendance()

    const activeParticipants = (allParticipants ?? []).filter(
        (p) => p.status === "active",
    )

    const isPast = session ? session.date < todayDateString() : false
    const cycle = isPast ? pastCycle : currentCycle
    const defaultStatus: AttendanceStatus = isPast ? "present" : "unmarked"

    const [records, setRecords] = useState<Record<string, AttendanceStatus>>(
        () => {
            const initial: Record<string, AttendanceStatus> = {}
            for (const p of activeParticipants) {
                const existing = existingAttendance?.find(
                    (a) => a.participantId === p.id,
                )
                initial[p.id] = existing?.status ?? defaultStatus
            }
            return initial
        },
    )

    const toggleStatus = (participantId: string) => {
        setRecords((prev) => {
            const current = prev[participantId] ?? defaultStatus
            const idx = cycle.indexOf(current)
            const next = cycle[(idx + 1) % cycle.length]
            return { ...prev, [participantId]: next }
        })
    }

    const handleSave = () => {
        // For past sessions, resolve any remaining "unmarked" to "absent"
        const attendanceRecords = Object.entries(records).map(
            ([participantId, status]) => ({
                participantId,
                status: isPast && status === "unmarked" ? "absent" : status,
            }),
        )
        updateAttendance.mutate(
            { sessionId: id, records: attendanceRecords },
            {
                onSuccess: () => {
                    navigate({ to: "/sessions/$id", params: { id } })
                },
            },
        )
    }

    if (loadingSession || loadingParticipants) {
        return (
            <main className="flex items-center justify-center py-20">
                <Loader2 className="animate-spin text-muted-foreground" />
            </main>
        )
    }

    if (!session) {
        return (
            <main className="mx-auto max-w-2xl p-4 md:p-6 text-center">
                <p className="text-muted-foreground">Session not found.</p>
            </main>
        )
    }

    const presentCount = Object.values(records).filter(
        (s) => s === "present",
    ).length
    const absentCount = Object.values(records).filter(
        (s) => s === "absent",
    ).length
    const excusedCount = Object.values(records).filter(
        (s) => s === "excused",
    ).length

    return (
        <PageContainer maxWidth="md">
            <Link
                to="/sessions/$id"
                params={{ id }}
                className="animate-fade-up mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground transition-colors"
            >
                <ArrowLeft size={14} /> Back to session
            </Link>

            <div className="animate-fade-up stagger-1 mb-4">
                <h1 className="text-3xl font-bold leading-tight tracking-tight">
                    Take Attendance
                </h1>
                <p className="text-sm text-muted-foreground">
                    {session.topic} ·{" "}
                    {parseLocalDate(session.date).toLocaleDateString()}
                </p>
            </div>

            {/* Summary bar */}
            <div className="animate-fade-up stagger-2 mb-4 flex gap-3 text-sm">
                <span className="text-emerald-600 font-medium">
                    {presentCount} present
                </span>
                <span className="text-red-600 font-medium">
                    {absentCount} absent
                </span>
                <span className="text-amber-600 font-medium">
                    {excusedCount} excused
                </span>
            </div>

            {/* Participant list — tap to toggle */}
            {activeParticipants.length === 0 && (
                <div className="card-inset mb-6 p-12 text-center">
                    <Users
                        size={32}
                        className="mx-auto mb-3 text-muted-foreground/50"
                    />
                    <p className="font-medium text-muted-foreground">
                        No active participants
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground/70">
                        Add participants to the program before taking
                        attendance.
                    </p>
                    <Link
                        to="/participants/new"
                        className="mt-4 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                    >
                        Add Participant
                    </Link>
                </div>
            )}
            <div className="mb-6 space-y-2">
                {activeParticipants.map((p) => {
                    const status = records[p.id] ?? defaultStatus
                    const style = statusStyles[status]
                    return (
                        <button
                            key={p.id}
                            type="button"
                            onClick={() => toggleStatus(p.id)}
                            className={`flex w-full items-center justify-between rounded-xl border p-4 transition-colors ${style.bg}`}
                        >
                            <span className="font-medium">
                                {p.lastName}, {p.firstName}
                            </span>
                            <Badge
                                variant="outline"
                                className={`${style.text} border-current`}
                            >
                                {style.label}
                            </Badge>
                        </button>
                    )
                })}
            </div>

            {/* Save button */}
            {activeParticipants.length > 0 && (
                <div className="sticky bottom-4">
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={updateAttendance.isPending}
                        className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                    >
                        {updateAttendance.isPending ? (
                            <Loader2 size={16} className="animate-spin" />
                        ) : (
                            <Save size={16} />
                        )}
                        Save Attendance
                    </button>
                </div>
            )}
        </PageContainer>
    )
}
