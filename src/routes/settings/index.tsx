import { useQueryClient } from "@tanstack/react-query"
import { createFileRoute } from "@tanstack/react-router"
import {
    AlertTriangle,
    Calendar,
    CheckCircle2,
    Church,
    Eye,
    EyeOff,
    GripVertical,
    Key,
    Layers,
    Loader2,
    Lock,
    Mail,
    Pencil,
    Plus,
    RotateCcw,
    Save,
    Shield,
    Trash2,
    UserPlus,
    Users,
} from "lucide-react"
import type React from "react"
import { cloneElement, isValidElement, useState } from "react"
import { createPortal } from "react-dom"
import { AddressAutocomplete } from "@/components/address-autocomplete"
import PageContainer from "@/components/PageContainer"
import { Badge } from "@/components/ui/badge"
import { FormField } from "@/components/ui/field"
import { QueryState } from "@/components/ui/query-state"
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import {
    useActivateCohort,
    useCohorts,
    useCreateCohort,
    useDeleteCohort,
} from "@/hooks/use-cohorts"
import { useParish, useUpdateParish } from "@/hooks/use-parish"
import { useDeleteParticipant, useParticipants } from "@/hooks/use-participants"
import {
    useRestoreDefaultStages,
    useSaveStages,
    useStageCounts,
    useStages,
} from "@/hooks/use-stages"
import { useTeam } from "@/hooks/use-team"
import { useAuth } from "@/lib/auth"
import { inviteTeamMember } from "@/lib/server/invite-team-member"
import {
    removeTeamMember,
    updateTeamMember,
} from "@/lib/server/manage-team-member"
import { supabase } from "@/lib/supabase"

export const Route = createFileRoute("/settings/")({
    component: SettingsPage,
})

// ─── Types ────────────────────────────────────────────────────────────────────

type SettingsSheet =
    | "parish"
    | "stages"
    | "kiosk"
    | "invite"
    | "editTeamMember"
    | null

const roleLabel: Record<string, string> = {
    director: "Director",
    coordinator: "Coordinator",
    catechist: "Catechist",
    readonly: "Read Only",
}

const roleVariant: Record<string, "default" | "secondary" | "outline"> = {
    director: "default",
    coordinator: "default",
    catechist: "secondary",
    readonly: "outline",
}

const TIMEOUT_OPTIONS = [
    { label: "3 seconds", value: 3000 },
    { label: "5 seconds", value: 5000 },
    { label: "8 seconds", value: 8000 },
    { label: "10 seconds", value: 10000 },
    { label: "15 seconds", value: 15000 },
]

// ─── Main Page ────────────────────────────────────────────────────────────────

function SettingsPage() {
    const { user, hasPermission } = useAuth()
    const canEditSettings = hasPermission("settings:edit")
    const canManageUsers = hasPermission("users:manage")
    // `useParish` and `useTeam` are DISABLED until the user (and its parishId)
    // resolves, and a disabled query is `isPending` forever — feed that to
    // QueryState and the section pins to a skeleton that never resolves. So
    // read `isLoading` (pending AND fetching) as the pending flag, which is
    // exactly what the old `parishLoading` / `teamLoading` booleans were.
    const parishQuery = useParish(user?.parishId)
    const parishState = { ...parishQuery, isPending: parishQuery.isLoading }
    const { data: parish } = parishQuery
    const { data: stages } = useStages()
    const cohortsQuery = useCohorts()
    const { data: participants } = useParticipants()
    const teamQuery = useTeam(user?.parishId)
    const teamState = { ...teamQuery, isPending: teamQuery.isLoading }

    const [activeSheet, setActiveSheet] = useState<SettingsSheet>(null)
    const [editingMember, setEditingMember] = useState<{
        id: string
        fullName: string
        email: string
        role: string
    } | null>(null)

    return (
        <PageContainer maxWidth="lg">
            {/* Page header + Account identity */}
            <div className="mb-14 animate-fade-up">
                <h1
                    className="text-3xl font-bold leading-tight tracking-tight md:text-4xl"
                    style={{ fontFamily: "var(--font-heading)" }}
                >
                    Settings
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                    Manage your parish, team, and program settings
                </p>

                {user && (
                    <div className="mt-8">
                        <p
                            className="text-2xl leading-none tracking-tight text-foreground/80 md:text-3xl"
                            style={{ fontFamily: "var(--font-heading)" }}
                        >
                            {user.fullName}{" "}
                            <Badge
                                variant={roleVariant[user.role] ?? "outline"}
                                className="relative -top-0.5 ml-1 text-[10px] uppercase tracking-widest align-middle"
                            >
                                {roleLabel[user.role] ?? user.role}
                            </Badge>
                        </p>
                        <p className="mt-1.5 text-sm text-muted-foreground">
                            {user.email}
                        </p>
                    </div>
                )}
            </div>

            <div className="space-y-10">
                {/* 1. Parish */}
                <section className="animate-fade-up stagger-1">
                    <SectionHeader
                        icon={<Church size={18} />}
                        title="Parish"
                        action={
                            canEditSettings ? (
                                <button
                                    type="button"
                                    onClick={() => setActiveSheet("parish")}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                >
                                    <Pencil size={12} />
                                    Edit
                                </button>
                            ) : null
                        }
                    />
                    {/*
                        "Parish not found" used to be what a failed read looked
                        like too — the same card for "no such parish" and "the
                        database is unreachable" (BACKLOG UX-1). The empty
                        branch below now means only the former.
                    */}
                    <QueryState
                        query={parishState}
                        error="your parish details"
                        pending={<LoadingPulse />}
                        isEmpty={(p) => !p}
                        empty={<EmptyCard message="Parish not found" />}
                    >
                        {(parishRecord) => (
                            <div className="card-elevated p-6">
                                <h3
                                    className="text-2xl font-semibold leading-snug md:text-3xl"
                                    style={{
                                        fontFamily: "var(--font-heading)",
                                    }}
                                >
                                    {parishRecord.name}
                                </h3>
                                <p className="mt-1.5 text-sm text-muted-foreground">
                                    {[
                                        parishRecord.address,
                                        parishRecord.city,
                                        parishRecord.state,
                                        parishRecord.zip,
                                    ]
                                        .filter(Boolean)
                                        .join(", ") || "No address set"}
                                    {parishRecord.phone && (
                                        <>
                                            {" \u00b7 "}
                                            {parishRecord.phone}
                                        </>
                                    )}
                                </p>
                            </div>
                        )}
                    </QueryState>
                </section>

                {/* 2. Stage Tracks — OCIA + Confirmation pipelines */}
                <section className="animate-fade-up stagger-2">
                    <SectionHeader
                        icon={<Layers size={18} />}
                        title="Stage Tracks"
                        action={
                            canEditSettings ? (
                                <button
                                    type="button"
                                    onClick={() => setActiveSheet("stages")}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                >
                                    <Pencil size={12} />
                                    Edit
                                </button>
                            ) : null
                        }
                    />
                    <StagePipelines
                        stages={stages ?? []}
                        locked={!canEditSettings}
                    />
                </section>

                {/* 3. Cohort Years — inline editing */}
                <section className="animate-fade-up stagger-3">
                    <SectionHeader
                        icon={<Calendar size={18} />}
                        title="Cohort Years"
                    />
                    <QueryState
                        query={cohortsQuery}
                        error="your cohort years"
                        pending={<LoadingPulse />}
                    >
                        {(cohorts) => (
                            <CohortSection
                                cohorts={cohorts}
                                participants={participants ?? []}
                                canEdit={canEditSettings}
                            />
                        )}
                    </QueryState>
                </section>

                {/* 4. Team */}
                <section className="animate-fade-up stagger-4">
                    <SectionHeader
                        icon={<Users size={18} />}
                        title="Team"
                        action={
                            canManageUsers ? (
                                <button
                                    type="button"
                                    onClick={() => setActiveSheet("invite")}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                >
                                    <UserPlus size={12} />
                                    Invite
                                </button>
                            ) : null
                        }
                    />
                    {/*
                        No `empty` prop: TeamSection's own "No team members yet"
                        card sits INSIDE its view-only wrapper, and hoisting it
                        up here would drop that wrapper for read-only staff. The
                        `?? []` covers the disabled-query case, where the query
                        is neither pending nor errored and `data` is undefined.
                    */}
                    <QueryState
                        query={teamState}
                        error="the team list"
                        pending={<LoadingPulse />}
                    >
                        {(team) => (
                            <TeamSection
                                team={team ?? []}
                                currentUserId={user?.id}
                                canManage={canManageUsers}
                                onEditMember={(member) => {
                                    setEditingMember(member)
                                    setActiveSheet("editTeamMember")
                                }}
                            />
                        )}
                    </QueryState>
                </section>

                {/* 5. Kiosk */}
                <section className="animate-fade-up stagger-5">
                    <SectionHeader
                        icon={<Key size={18} />}
                        title="Kiosk"
                        action={
                            canEditSettings ? (
                                <button
                                    type="button"
                                    onClick={() => setActiveSheet("kiosk")}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                >
                                    <Pencil size={12} />
                                    Edit
                                </button>
                            ) : null
                        }
                    />
                    {/* Same read as the Parish section; `empty` stays null, as
                        it was, because a parish with no record has no PIN to
                        show. */}
                    <QueryState
                        query={parishState}
                        error="the kiosk settings"
                        pending={<LoadingPulse />}
                        isEmpty={(p) => !p}
                        empty={null}
                    >
                        {(parishRecord) => (
                            <KioskDisplay parish={parishRecord} />
                        )}
                    </QueryState>
                </section>

                {/* 6. Data Management */}
                {canEditSettings && (
                    <section
                        className="animate-fade-up"
                        style={{ animationDelay: "0.3s" }}
                    >
                        <SectionHeader
                            icon={<AlertTriangle size={18} />}
                            title="Data Management"
                        />
                        <DangerZone parishId={user?.parishId} />
                    </section>
                )}
            </div>

            {/* ─── Sheet Drawers ──────────────────────────────────────────── */}
            <Sheet
                open={activeSheet !== null}
                onOpenChange={(open) => {
                    if (!open) setActiveSheet(null)
                }}
            >
                <SheetContent
                    side="right"
                    className="w-[92vw] p-0 sm:max-w-2xl"
                    showCloseButton={false}
                >
                    <SheetTitle className="sr-only">Settings</SheetTitle>
                    {activeSheet === "parish" && parish && (
                        <ParishSheet
                            parish={parish}
                            onClose={() => setActiveSheet(null)}
                        />
                    )}
                    {activeSheet === "stages" && (
                        <StagesSheet
                            stages={stages ?? []}
                            onClose={() => setActiveSheet(null)}
                        />
                    )}
                    {activeSheet === "kiosk" && parish && (
                        <KioskSheet
                            parish={parish}
                            onClose={() => setActiveSheet(null)}
                        />
                    )}
                    {activeSheet === "invite" && (
                        <InviteSheet
                            onClose={() => setActiveSheet(null)}
                            user={user}
                        />
                    )}
                    {activeSheet === "editTeamMember" && editingMember && (
                        <EditTeamMemberSheet
                            member={editingMember}
                            isSelf={editingMember.id === user?.id}
                            onClose={() => {
                                setActiveSheet(null)
                                setEditingMember(null)
                            }}
                        />
                    )}
                </SheetContent>
            </Sheet>
        </PageContainer>
    )
}

// ─── SectionHeader ────────────────────────────────────────────────────────────

function SectionHeader({
    icon,
    title,
    action,
}: {
    icon: React.ReactNode
    title: string
    action?: React.ReactNode
}) {
    return (
        <div className="mb-4 flex items-center gap-3">
            <span className="text-muted-foreground">{icon}</span>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
                {title}
            </h2>
            <div className="h-px flex-1 bg-border" />
            {action}
        </div>
    )
}

// ─── Kiosk Display (read-only with visibility toggle) ─────────────────────────

function KioskDisplay({
    parish,
}: {
    parish: { kioskPin: string; kioskTimeoutMs: number }
}) {
    const [showPin, setShowPin] = useState(false)

    return (
        <div className="card-elevated p-6">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">PIN:</span>
                    <span className="font-mono tracking-widest">
                        {showPin
                            ? parish.kioskPin
                            : parish.kioskPin.replace(/./g, "\u2022")}
                    </span>
                    <button
                        type="button"
                        onClick={() => setShowPin(!showPin)}
                        className="text-muted-foreground hover:text-foreground transition-colors"
                    >
                        {showPin ? <EyeOff size={14} /> : <Eye size={14} />}
                    </button>
                </div>
                <div>
                    <span className="text-muted-foreground">Timeout: </span>
                    <span className="font-medium">
                        {TIMEOUT_OPTIONS.find(
                            (o) => o.value === parish.kioskTimeoutMs,
                        )?.label ?? `${parish.kioskTimeoutMs / 1000}s`}
                    </span>
                </div>
            </div>
        </div>
    )
}

// ─── Stage Pipeline Visualization ─────────────────────────────────────────────

function StagePipelines({
    stages,
    locked,
}: {
    stages: Array<{
        id: string
        displayName: string
        sortOrder: number
        track: string
    }>
    locked: boolean
}) {
    if (stages.length === 0) {
        return <EmptyCard message="No stages configured" />
    }

    const ociaStages = stages.filter((s) => s.track === "ocia")
    const confirmationStages = stages.filter((s) => s.track === "confirmation")

    return (
        <div className={`space-y-4 ${locked ? "opacity-60" : ""}`}>
            {locked && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock size={12} />
                    <span>View only</span>
                </div>
            )}
            {ociaStages.length > 0 && (
                <div className="card-elevated p-6">
                    <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        OCIA Track
                    </h4>
                    <TrackPipeline stages={ociaStages} />
                </div>
            )}
            {confirmationStages.length > 0 && (
                <div className="card-elevated p-6">
                    <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        Confirmation Track
                    </h4>
                    <TrackPipeline stages={confirmationStages} />
                </div>
            )}
        </div>
    )
}

function TrackPipeline({
    stages,
}: {
    stages: Array<{ id: string; displayName: string; sortOrder: number }>
}) {
    return (
        <div className="flex items-center gap-0">
            {stages.map((stage, idx) => (
                <div
                    key={stage.id}
                    className="flex flex-1 flex-col items-center"
                >
                    <div className="flex w-full items-center">
                        <div
                            className={`h-0.5 flex-1 ${
                                idx === 0 ? "bg-transparent" : "bg-primary"
                            }`}
                        />
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                            {stage.sortOrder}
                        </div>
                        <div
                            className={`h-0.5 flex-1 ${
                                idx === stages.length - 1
                                    ? "bg-transparent"
                                    : "bg-primary"
                            }`}
                        />
                    </div>
                    <span className="mt-2 text-center text-xs leading-tight font-medium text-foreground">
                        {stage.displayName}
                    </span>
                </div>
            ))}
        </div>
    )
}

// ─── Cohort Section (inline editing) ──────────────────────────────────────────

// Pending and error are the caller's QueryState, not this component's job — it
// receives settled rows or is not rendered at all.
function CohortSection({
    cohorts,
    participants,
    canEdit,
}: {
    cohorts: Array<{ id: string; name: string; isActive: boolean }>
    participants: Array<{ cohortYear: string }>
    canEdit: boolean
}) {
    const { user } = useAuth()
    const createCohort = useCreateCohort()
    const activateCohort = useActivateCohort()
    const deleteCohort = useDeleteCohort()
    const deleteParticipant = useDeleteParticipant()
    const allParticipants = useParticipants()

    const [showAddForm, setShowAddForm] = useState(false)
    const [newName, setNewName] = useState("")
    const [confirmDelete, setConfirmDelete] = useState<{
        id: string
        name: string
        count: number
    } | null>(null)
    const [isDeleting, setIsDeleting] = useState(false)

    const getCount = (name: string) =>
        participants.filter((p) => p.cohortYear === name).length

    const suggestNextCohort = () => {
        const now = new Date()
        const year =
            now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1
        return `${year}-${year + 1}`
    }

    const handleAdd = async () => {
        if (!newName.trim() || !user) return
        await createCohort.mutateAsync({
            name: newName.trim(),
            parishId: user.parishId,
            isActive: true,
        })
        setNewName("")
        setShowAddForm(false)
    }

    const handleActivate = async (id: string) => {
        if (!user) return
        await activateCohort.mutateAsync({ id, parishId: user.parishId })
    }

    const handleDeleteConfirmed = async () => {
        if (!confirmDelete) return
        setIsDeleting(true)
        try {
            const cohortParticipants = (allParticipants.data ?? []).filter(
                (p) => p.cohortYear === confirmDelete.name,
            )
            for (const p of cohortParticipants) {
                await deleteParticipant.mutateAsync(p.id)
            }
            await deleteCohort.mutateAsync(confirmDelete.id)
        } finally {
            setIsDeleting(false)
            setConfirmDelete(null)
        }
    }

    const activeCohort = cohorts.find((c) => c.isActive)
    const inactiveCohorts = cohorts.filter((c) => !c.isActive)

    return (
        <>
            <div
                className={`card-elevated p-6 ${!canEdit ? "opacity-60" : ""}`}
            >
                {!canEdit && (
                    <div className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Lock size={12} />
                        <span>View only</span>
                    </div>
                )}

                {activeCohort ? (
                    <div className="mb-4">
                        <div className="flex items-baseline gap-3">
                            <h3
                                className="text-xl font-semibold leading-none md:text-2xl"
                                style={{ fontFamily: "var(--font-heading)" }}
                            >
                                {activeCohort.name}
                            </h3>
                            <Badge
                                variant="success"
                                className="relative top-px text-xs"
                            >
                                Active
                            </Badge>
                        </div>
                        <p className="mt-0.5 text-sm text-muted-foreground">
                            {getCount(activeCohort.name)} participant
                            {getCount(activeCohort.name) !== 1 ? "s" : ""}
                        </p>
                    </div>
                ) : (
                    <p className="mb-4 text-sm text-muted-foreground">
                        No active cohort
                    </p>
                )}

                {inactiveCohorts.length > 0 && (
                    <div className="mb-4 space-y-1.5">
                        {inactiveCohorts.map((c) => (
                            <div
                                key={c.id}
                                className="flex items-center gap-3 text-sm"
                            >
                                <span className="text-muted-foreground">
                                    {c.name}
                                </span>
                                <Badge variant="secondary" className="text-xs">
                                    Inactive
                                </Badge>
                                <span className="text-xs text-muted-foreground">
                                    ({getCount(c.name)})
                                </span>
                                {canEdit && (
                                    <>
                                        <button
                                            type="button"
                                            onClick={() => handleActivate(c.id)}
                                            disabled={activateCohort.isPending}
                                            className="ml-auto rounded-lg border border-border px-2.5 py-1 text-xs hover:bg-accent transition-colors disabled:opacity-50"
                                        >
                                            Set Active
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() =>
                                                setConfirmDelete({
                                                    id: c.id,
                                                    name: c.name,
                                                    count: getCount(c.name),
                                                })
                                            }
                                            className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    </>
                                )}
                            </div>
                        ))}
                    </div>
                )}

                {canEdit && !showAddForm && (
                    <button
                        type="button"
                        onClick={() => {
                            setNewName(suggestNextCohort())
                            setShowAddForm(true)
                        }}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-1.5 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                    >
                        <Plus size={12} />
                        Add Cohort
                    </button>
                )}

                {canEdit && showAddForm && (
                    <div className="mt-2 flex gap-2">
                        <input
                            type="text"
                            value={newName}
                            onChange={(e) => setNewName(e.target.value)}
                            placeholder="e.g. 2026-2027"
                            className="flex-1 rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
                            onKeyDown={(e) => {
                                if (e.key === "Enter") handleAdd()
                                if (e.key === "Escape") setShowAddForm(false)
                            }}
                            autoFocus
                        />
                        <button
                            type="button"
                            onClick={handleAdd}
                            disabled={!newName.trim() || createCohort.isPending}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                        >
                            {createCohort.isPending && (
                                <Loader2 size={12} className="animate-spin" />
                            )}
                            Add
                        </button>
                        <button
                            type="button"
                            onClick={() => setShowAddForm(false)}
                            className="rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-accent transition-colors"
                        >
                            Cancel
                        </button>
                    </div>
                )}

                {cohorts.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                        No cohort years yet.
                    </p>
                )}
            </div>

            {/* Delete confirmation dialog */}
            {confirmDelete &&
                createPortal(
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                        <div className="card-float w-full max-w-md p-6">
                            <div className="mb-4 flex items-center gap-3 text-destructive">
                                <AlertTriangle size={24} />
                                <h3 className="text-xl font-semibold leading-snug">
                                    Delete Cohort Year
                                </h3>
                            </div>
                            <p className="mb-2 text-sm">
                                Are you sure you want to delete{" "}
                                <span className="font-semibold">
                                    {confirmDelete.name}
                                </span>
                                ?
                            </p>
                            {confirmDelete.count > 0 ? (
                                <div className="mb-4 rounded-lg border-2 border-destructive/30 bg-destructive/5 p-3">
                                    <p className="text-sm font-medium text-destructive">
                                        This will permanently delete{" "}
                                        {confirmDelete.count} participant
                                        {confirmDelete.count !== 1 ? "s" : ""}{" "}
                                        and all related records.
                                    </p>
                                    <p className="mt-1 text-xs text-destructive/80">
                                        This action cannot be undone.
                                    </p>
                                </div>
                            ) : (
                                <p className="mb-4 text-sm text-muted-foreground">
                                    No participants are assigned to this cohort.
                                </p>
                            )}
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setConfirmDelete(null)}
                                    disabled={isDeleting}
                                    className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleDeleteConfirmed}
                                    disabled={isDeleting}
                                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50"
                                >
                                    {isDeleting && (
                                        <Loader2
                                            size={14}
                                            className="animate-spin"
                                        />
                                    )}
                                    {confirmDelete.count > 0
                                        ? `Delete ${confirmDelete.count} participant${confirmDelete.count !== 1 ? "s" : ""} & cohort`
                                        : "Delete cohort"}
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}
        </>
    )
}

// ─── Team Section ─────────────────────────────────────────────────────────────

// Pending and error are the caller's QueryState, not this component's job — it
// receives settled rows or is not rendered at all.
function TeamSection({
    team,
    currentUserId,
    canManage,
    onEditMember,
}: {
    team: Array<{ id: string; fullName: string; email: string; role: string }>
    currentUserId: string | undefined
    canManage: boolean
    onEditMember: (member: {
        id: string
        fullName: string
        email: string
        role: string
    }) => void
}) {
    const [confirmRemove, setConfirmRemove] = useState<{
        id: string
        fullName: string
    } | null>(null)
    const [isRemoving, setIsRemoving] = useState(false)
    const queryClient = useQueryClient()

    const handleRemove = async () => {
        if (!confirmRemove) return
        setIsRemoving(true)
        try {
            await removeTeamMember({ data: { memberId: confirmRemove.id } })
        } catch (err) {
            console.error("Failed to remove member:", err)
        } finally {
            setIsRemoving(false)
            setConfirmRemove(null)
            queryClient.invalidateQueries({ queryKey: ["team"] })
        }
    }

    return (
        <div className={!canManage ? "opacity-60" : ""}>
            {!canManage && (
                <div className="mb-3 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock size={12} />
                    <span>View only</span>
                </div>
            )}
            {team.length === 0 ? (
                <EmptyCard message="No team members yet" />
            ) : (
                <div className="card-elevated divide-y divide-border">
                    {team.map((member) => {
                        const isSelf = member.id === currentUserId
                        const canEdit = canManage
                        const canRemove = canManage && !isSelf

                        return (
                            <div
                                key={member.id}
                                className="flex items-center gap-4 px-6 py-4"
                            >
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold">
                                    {member.fullName
                                        .split(" ")
                                        .map((n) => n[0])
                                        .join("")}
                                </div>
                                <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-2">
                                        <span className="font-medium">
                                            {member.fullName}
                                        </span>
                                        <Badge
                                            variant={
                                                roleVariant[member.role] ??
                                                "outline"
                                            }
                                            className="text-xs"
                                        >
                                            {roleLabel[member.role] ??
                                                member.role}
                                        </Badge>
                                        {isSelf && (
                                            <Badge
                                                variant="outline"
                                                className="text-xs"
                                            >
                                                You
                                            </Badge>
                                        )}
                                    </div>
                                    <div className="truncate text-sm text-muted-foreground">
                                        {member.email}
                                    </div>
                                </div>
                                {(canEdit || canRemove) && (
                                    <div className="flex items-center gap-1">
                                        {canEdit && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    onEditMember(member)
                                                }
                                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                                                title="Edit member"
                                            >
                                                <Pencil size={14} />
                                            </button>
                                        )}
                                        {canRemove && (
                                            <button
                                                type="button"
                                                onClick={() =>
                                                    setConfirmRemove(member)
                                                }
                                                className="rounded-lg p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                                                title="Remove member"
                                            >
                                                <Trash2 size={14} />
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        )
                    })}
                </div>
            )}

            {/* Remove member confirmation dialog */}
            {confirmRemove &&
                createPortal(
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                        <div className="card-float w-full max-w-md p-6">
                            <div className="mb-4 flex items-center gap-3 text-destructive">
                                <AlertTriangle size={24} />
                                <h3 className="text-xl font-semibold leading-snug">
                                    Remove Team Member
                                </h3>
                            </div>
                            <p className="mb-2 text-sm">
                                Are you sure you want to remove{" "}
                                <span className="font-semibold">
                                    {confirmRemove.fullName}
                                </span>{" "}
                                from the team?
                            </p>
                            <p className="mb-4 text-sm text-muted-foreground">
                                Their account and profile will be permanently
                                deleted. This action cannot be undone.
                            </p>
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setConfirmRemove(null)}
                                    disabled={isRemoving}
                                    className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleRemove}
                                    disabled={isRemoving}
                                    className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50"
                                >
                                    {isRemoving && (
                                        <Loader2
                                            size={14}
                                            className="animate-spin"
                                        />
                                    )}
                                    Remove
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}

            {/* Role legend */}
            <div className="card-inset mt-4 p-5">
                <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    <Shield size={14} />
                    Role Permissions
                </h3>
                <div className="space-y-1.5 text-xs text-muted-foreground">
                    <div>
                        <span className="font-medium text-foreground">
                            Director
                        </span>
                        {" \u2014 "}Full access: participants, attendance,
                        settings, users, export
                    </div>
                    <div>
                        <span className="font-medium text-foreground">
                            Coordinator
                        </span>
                        {" \u2014 "}Full access: participants, attendance,
                        settings, users, export
                    </div>
                    <div>
                        <span className="font-medium text-foreground">
                            Catechist
                        </span>
                        {" \u2014 "}Participants, attendance, notes, export
                    </div>
                    <div>
                        <span className="font-medium text-foreground">
                            Read Only
                        </span>
                        {" \u2014 "}View-only access, can export data
                    </div>
                </div>
            </div>
        </div>
    )
}

// ─── Sheet: Parish Edit ───────────────────────────────────────────────────────

function ParishSheet({
    parish,
    onClose,
}: {
    parish: {
        id: string
        name: string
        address: string | null
        city: string | null
        state: string | null
        zip: string | null
        phone: string | null
    }
    onClose: () => void
}) {
    const updateParish = useUpdateParish()
    const [name, setName] = useState(parish.name)
    const [address, setAddress] = useState(parish.address ?? "")
    const [city, setCity] = useState(parish.city ?? "")
    const [state, setState] = useState(parish.state ?? "")
    const [zip, setZip] = useState(parish.zip ?? "")
    const [phone, setPhone] = useState(parish.phone ?? "")

    const handleSave = async () => {
        await updateParish.mutateAsync({
            id: parish.id,
            name,
            address: address || null,
            city: city || null,
            state: state || null,
            zip: zip || null,
            phone: phone || null,
        })
        onClose()
    }

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-start justify-between px-6 pt-6 pb-2">
                <div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight">
                        Edit Parish
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Update your parish name, address, and contact info
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={updateParish.isPending || !name.trim()}
                        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                    >
                        {updateParish.isPending ? (
                            <Loader2 size={14} className="animate-spin" />
                        ) : (
                            <Save size={14} />
                        )}
                        Save Changes
                    </button>
                </div>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
                <Field label="Parish Name">
                    <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                </Field>
                <Field label="Address">
                    <AddressAutocomplete
                        value={address}
                        onChange={setAddress}
                        onSelect={(parsed) => {
                            setCity(parsed.city)
                            setState(parsed.state)
                            setZip(parsed.zip)
                        }}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                </Field>
                <div className="grid grid-cols-3 gap-3">
                    <Field label="City">
                        <input
                            type="text"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                    </Field>
                    <Field label="State">
                        <input
                            type="text"
                            value={state}
                            onChange={(e) => setState(e.target.value)}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                    </Field>
                    <Field label="ZIP">
                        <input
                            type="text"
                            value={zip}
                            onChange={(e) => setZip(e.target.value)}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                        />
                    </Field>
                </div>
                <Field label="Phone">
                    <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                    />
                </Field>
            </div>
        </div>
    )
}

// ─── Sheet: Stages Edit ───────────────────────────────────────────────────────

function StagesSheet({
    stages,
    onClose,
}: {
    stages: Array<{
        id: string
        displayName: string
        isDefault: boolean
        track: string
    }>
    onClose: () => void
}) {
    const { user } = useAuth()
    const saveMutation = useSaveStages()
    const restoreMutation = useRestoreDefaultStages()
    const { data: stageCounts = {} } = useStageCounts()
    const [errorMsg, setErrorMsg] = useState("")
    const [showRestoreConfirm, setShowRestoreConfirm] = useState(false)

    const [localStages, setLocalStages] = useState(
        stages.map((s) => ({
            id: s.id,
            displayName: s.displayName,
            isDefault: s.isDefault,
            track: s.track,
        })),
    )

    const ociaStages = localStages.filter((s) => s.track === "ocia")
    const confirmationStages = localStages.filter(
        (s) => s.track === "confirmation",
    )

    const handleRename = (id: string, newName: string) => {
        setLocalStages((prev) =>
            prev.map((s) => (s.id === id ? { ...s, displayName: newName } : s)),
        )
    }

    const handleAdd = (track: string) => {
        setLocalStages((prev) => [
            ...prev,
            {
                id: `custom-${Date.now()}`,
                displayName: "New Stage",
                isDefault: false,
                track,
            },
        ])
    }

    const handleDelete = (id: string) => {
        setLocalStages((prev) => prev.filter((s) => s.id !== id))
    }

    const handleSave = async () => {
        setErrorMsg("")
        // Validate no empty names
        const emptyName = localStages.find((s) => !s.displayName.trim())
        if (emptyName) {
            setErrorMsg("All stages must have a name.")
            return
        }
        if (!user?.parishId) return
        try {
            await saveMutation.mutateAsync({
                parishId: user.parishId,
                stages: localStages,
            })
            onClose()
        } catch (err) {
            setErrorMsg(
                err instanceof Error ? err.message : "Failed to save stages",
            )
        }
    }

    const handleRestore = async () => {
        if (!user?.parishId) return
        setErrorMsg("")
        try {
            await restoreMutation.mutateAsync({ parishId: user.parishId })
            setShowRestoreConfirm(false)
            onClose()
        } catch (err) {
            setShowRestoreConfirm(false)
            setErrorMsg(
                err instanceof Error
                    ? err.message
                    : "Failed to restore defaults",
            )
        }
    }

    const isBusy = saveMutation.isPending || restoreMutation.isPending

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-start justify-between px-6 pt-6 pb-2">
                <div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight">
                        Customize Stages
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Rename, reorder, or add stages to each track
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isBusy}
                        className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent transition-colors disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={isBusy}
                        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                    >
                        {saveMutation.isPending ? (
                            <Loader2 size={14} className="animate-spin" />
                        ) : (
                            <Save size={14} />
                        )}
                        Save Changes
                    </button>
                </div>
            </div>
            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-4">
                {errorMsg && (
                    <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                        <span>{errorMsg}</span>
                    </div>
                )}
                <TrackStageList
                    label="OCIA Track"
                    description="Stages for catechumens and candidates"
                    stages={ociaStages}
                    stageCounts={stageCounts}
                    onRename={handleRename}
                    onAdd={() => handleAdd("ocia")}
                    onDelete={handleDelete}
                />
                <TrackStageList
                    label="Confirmation Track"
                    description="Stages for baptized Catholics seeking Confirmation"
                    stages={confirmationStages}
                    stageCounts={stageCounts}
                    onRename={handleRename}
                    onAdd={() => handleAdd("confirmation")}
                    onDelete={handleDelete}
                />

                {/* Restore Defaults */}
                <div className="border-t border-border pt-4">
                    <button
                        type="button"
                        onClick={() => setShowRestoreConfirm(true)}
                        disabled={isBusy}
                        className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground transition-colors disabled:opacity-50"
                    >
                        <RotateCcw size={14} />
                        Restore Defaults
                    </button>
                    <p className="mt-1.5 text-xs text-muted-foreground">
                        Reset all stages to their original names and remove
                        custom stages. Participants on custom stages will be
                        reassigned.
                    </p>
                </div>
            </div>

            {/* Restore confirmation dialog */}
            {showRestoreConfirm &&
                createPortal(
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                        <div className="card-float w-full max-w-md p-6">
                            <div className="mb-4 flex items-center gap-3 text-amber-600 dark:text-amber-400">
                                <RotateCcw size={24} />
                                <h3 className="text-xl font-semibold leading-snug">
                                    Restore Default Stages
                                </h3>
                            </div>
                            <p className="mb-2 text-sm">
                                This will reset all stage names to their
                                defaults and remove any custom stages you have
                                added.
                            </p>
                            <p className="mb-4 text-sm text-muted-foreground">
                                Participants assigned to custom stages will be
                                moved to the first stage of their track.
                            </p>
                            <div className="flex justify-end gap-2">
                                <button
                                    type="button"
                                    onClick={() => setShowRestoreConfirm(false)}
                                    disabled={restoreMutation.isPending}
                                    className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="button"
                                    onClick={handleRestore}
                                    disabled={restoreMutation.isPending}
                                    className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                                >
                                    {restoreMutation.isPending && (
                                        <Loader2
                                            size={14}
                                            className="animate-spin"
                                        />
                                    )}
                                    Restore Defaults
                                </button>
                            </div>
                        </div>
                    </div>,
                    document.body,
                )}
        </div>
    )
}

function TrackStageList({
    label,
    description,
    stages,
    stageCounts,
    onRename,
    onAdd,
    onDelete,
}: {
    label: string
    description: string
    stages: Array<{ id: string; displayName: string; isDefault: boolean }>
    stageCounts: Record<string, number>
    onRename: (id: string, name: string) => void
    onAdd: () => void
    onDelete: (id: string) => void
}) {
    return (
        <div>
            <h3 className="text-sm font-semibold">{label}</h3>
            <p className="mb-3 text-xs text-muted-foreground">{description}</p>
            <div className="space-y-2">
                {stages.map((stage, index) => {
                    const count = stageCounts[stage.id] ?? 0
                    const hasParticipants = count > 0
                    return (
                        <div
                            key={stage.id}
                            className="flex items-center gap-3 rounded-lg border border-border bg-background p-3"
                        >
                            <span className="text-muted-foreground">
                                <GripVertical size={18} />
                            </span>
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
                                {index + 1}
                            </span>
                            <input
                                type="text"
                                value={stage.displayName}
                                onChange={(e) =>
                                    onRename(stage.id, e.target.value)
                                }
                                className="flex-1 rounded-lg border border-input bg-background px-3 py-1.5 text-sm"
                            />
                            {stage.isDefault ? (
                                <Badge variant="secondary" className="text-xs">
                                    Default
                                </Badge>
                            ) : hasParticipants ? (
                                <Badge
                                    variant="outline"
                                    className="text-xs text-muted-foreground"
                                    title={`${count} active participant${count !== 1 ? "s" : ""} — cannot delete`}
                                >
                                    {count} assigned
                                </Badge>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => onDelete(stage.id)}
                                    className="text-muted-foreground hover:text-destructive transition-colors"
                                >
                                    <Trash2 size={16} />
                                </button>
                            )}
                        </div>
                    )
                })}
                <button
                    type="button"
                    onClick={onAdd}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border py-2.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
                >
                    <Plus size={14} />
                    Add Stage
                </button>
            </div>
        </div>
    )
}

// ─── Sheet: Kiosk Edit ────────────────────────────────────────────────────────

function KioskSheet({
    parish,
    onClose,
}: {
    parish: { id: string; kioskPin: string; kioskTimeoutMs: number }
    onClose: () => void
}) {
    const updateParish = useUpdateParish()
    const [pin, setPin] = useState(parish.kioskPin)
    const [pinConfirm, setPinConfirm] = useState(parish.kioskPin)
    const [timeoutMs, setTimeoutMs] = useState(parish.kioskTimeoutMs)
    const [pinError, setPinError] = useState("")
    const [showPin, setShowPin] = useState(false)
    const [showPinConfirm, setShowPinConfirm] = useState(false)

    const handleSave = async () => {
        setPinError("")
        if (pin.length < 4 || pin.length > 8) {
            setPinError("PIN must be between 4 and 8 digits.")
            return
        }
        if (!/^\d+$/.test(pin)) {
            setPinError("PIN must contain only numbers.")
            return
        }
        if (pin !== pinConfirm) {
            setPinError("PINs do not match.")
            return
        }
        await updateParish.mutateAsync({
            id: parish.id,
            kioskPin: pin,
            kioskTimeoutMs: timeoutMs,
        })
        onClose()
    }

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-start justify-between px-6 pt-6 pb-2">
                <div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight">
                        Kiosk Settings
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Configure the check-in kiosk PIN and timeout
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent transition-colors"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={updateParish.isPending}
                        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                    >
                        {updateParish.isPending ? (
                            <Loader2 size={14} className="animate-spin" />
                        ) : (
                            <Save size={14} />
                        )}
                        Save Changes
                    </button>
                </div>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
                <Field label="Kiosk PIN">
                    <div className="relative">
                        <input
                            type={showPin ? "text" : "password"}
                            inputMode="numeric"
                            value={pin}
                            onChange={(e) => {
                                setPin(e.target.value)
                                setPinError("")
                            }}
                            placeholder="Enter PIN (4-8 digits)"
                            maxLength={8}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 pr-10 text-sm font-mono tracking-widest"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPin(!showPin)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        >
                            {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
                        </button>
                    </div>
                </Field>
                <Field label="Confirm PIN">
                    <div className="relative">
                        <input
                            type={showPinConfirm ? "text" : "password"}
                            inputMode="numeric"
                            value={pinConfirm}
                            onChange={(e) => {
                                setPinConfirm(e.target.value)
                                setPinError("")
                            }}
                            placeholder="Re-enter PIN"
                            maxLength={8}
                            className="w-full rounded-lg border border-input bg-background px-3 py-2 pr-10 text-sm font-mono tracking-widest"
                        />
                        <button
                            type="button"
                            onClick={() => setShowPinConfirm(!showPinConfirm)}
                            className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                        >
                            {showPinConfirm ? (
                                <EyeOff size={16} />
                            ) : (
                                <Eye size={16} />
                            )}
                        </button>
                    </div>
                    {pinError && (
                        <p className="mt-1 text-sm text-destructive">
                            {pinError}
                        </p>
                    )}
                </Field>
                <Field label="Auto-Reset Timeout">
                    <p className="mb-2 text-xs text-muted-foreground">
                        How long the success screen shows before returning to
                        check-in.
                    </p>
                    <Select
                        value={String(timeoutMs)}
                        onValueChange={(v) => setTimeoutMs(Number(v))}
                    >
                        <SelectTrigger className="w-full rounded-lg">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {TIMEOUT_OPTIONS.map((o) => (
                                <SelectItem
                                    key={o.value}
                                    value={String(o.value)}
                                >
                                    {o.label}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
            </div>
        </div>
    )
}

// ─── Sheet: Invite Team Member ────────────────────────────────────────────────

function InviteSheet({
    onClose,
    user,
}: {
    onClose: () => void
    user: ReturnType<typeof useAuth>["user"]
}) {
    const [fullName, setFullName] = useState("")
    const [email, setEmail] = useState("")
    const [role, setRole] = useState<"coordinator" | "catechist" | "readonly">(
        "catechist",
    )
    const [status, setStatus] = useState<
        "idle" | "loading" | "success" | "error"
    >("idle")
    const [errorMsg, setErrorMsg] = useState("")
    const [sentEmail, setSentEmail] = useState("")
    const [sentRole, setSentRole] = useState("")

    const handleSendInvite = async () => {
        if (!fullName.trim() || !email || !user?.parishId) return
        setStatus("loading")
        setErrorMsg("")

        try {
            await inviteTeamMember({
                data: {
                    fullName: fullName.trim(),
                    email,
                    role,
                    parishId: user.parishId,
                    invitedByName: user.fullName,
                },
            })
            setSentEmail(email)
            setSentRole(role)
            setStatus("success")
        } catch (err) {
            setErrorMsg(
                err instanceof Error
                    ? err.message
                    : "Failed to send invitation",
            )
            setStatus("error")
        }
    }

    if (status === "success") {
        return (
            <div className="flex h-full flex-col items-center justify-center gap-4 px-6 text-center">
                <div className="flex size-14 items-center justify-center rounded-full bg-emerald-500/10">
                    <CheckCircle2 size={28} className="text-emerald-500" />
                </div>
                <div>
                    <h2 className="text-xl font-bold tracking-tight">
                        Invitation Sent
                    </h2>
                    <p className="mt-1.5 text-sm text-muted-foreground">
                        An invite email has been sent to{" "}
                        <span className="font-medium text-foreground">
                            {sentEmail}
                        </span>{" "}
                        with the{" "}
                        <span className="font-medium text-foreground">
                            {roleLabel[sentRole] ?? sentRole}
                        </span>{" "}
                        role.
                    </p>
                </div>
                <button
                    type="button"
                    onClick={onClose}
                    className="mt-2 rounded-lg bg-primary px-6 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                >
                    Done
                </button>
            </div>
        )
    }

    const isLoading = status === "loading"

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-start justify-between px-6 pt-6 pb-2">
                <div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight">
                        Invite Team Member
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Send an invitation to join your parish team
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isLoading}
                        className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent transition-colors disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSendInvite}
                        disabled={isLoading || !fullName.trim() || !email}
                        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                    >
                        {isLoading ? (
                            <Loader2 size={14} className="animate-spin" />
                        ) : (
                            <Mail size={14} />
                        )}
                        {isLoading ? "Sending\u2026" : "Send Invite"}
                    </button>
                </div>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
                {status === "error" && (
                    <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                        <span>{errorMsg}</span>
                    </div>
                )}
                <Field label="Full Name">
                    <input
                        type="text"
                        placeholder="First and last name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        disabled={isLoading}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                    />
                </Field>
                <Field label="Email Address">
                    <div className="relative">
                        <Mail
                            size={16}
                            className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                        />
                        <input
                            type="email"
                            placeholder="email@parish.org"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            disabled={isLoading}
                            className="w-full rounded-lg border border-input bg-background py-2 pl-9 pr-3 text-sm disabled:opacity-50"
                        />
                    </div>
                </Field>
                <Field label="Role">
                    <Select
                        value={role}
                        onValueChange={(v) =>
                            setRole(
                                v as "coordinator" | "catechist" | "readonly",
                            )
                        }
                        disabled={isLoading}
                    >
                        <SelectTrigger className="w-full rounded-lg">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            <SelectItem value="coordinator">
                                Coordinator
                            </SelectItem>
                            <SelectItem value="catechist">Catechist</SelectItem>
                            <SelectItem value="readonly">Read Only</SelectItem>
                        </SelectContent>
                    </Select>
                </Field>
            </div>
        </div>
    )
}

// ─── Sheet: Edit Team Member ──────────────────────────────────────────────────

function EditTeamMemberSheet({
    member,
    isSelf,
    onClose,
}: {
    member: { id: string; fullName: string; email: string; role: string }
    isSelf: boolean
    onClose: () => void
}) {
    const queryClient = useQueryClient()
    const [fullName, setFullName] = useState(member.fullName)
    const [email, setEmail] = useState(member.email)
    const [role, setRole] = useState<
        "director" | "coordinator" | "catechist" | "readonly"
    >(member.role as "director" | "coordinator" | "catechist" | "readonly")
    const [status, setStatus] = useState<"idle" | "loading" | "error">("idle")
    const [errorMsg, setErrorMsg] = useState("")

    const handleSave = async () => {
        setStatus("loading")
        setErrorMsg("")
        try {
            await updateTeamMember({
                data: { memberId: member.id, fullName, email, role },
            })
            queryClient.invalidateQueries({ queryKey: ["team"] })
            onClose()
        } catch (err) {
            setErrorMsg(
                err instanceof Error ? err.message : "Failed to update member",
            )
            setStatus("error")
        }
    }

    const isLoading = status === "loading"
    const canSave = fullName.trim() && email.trim()
    const roleIsLocked = isSelf || member.role === "director"

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-start justify-between px-6 pt-6 pb-2">
                <div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight">
                        Edit Team Member
                    </h1>
                    <p className="text-sm text-muted-foreground">
                        Update name, email, or role
                    </p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={onClose}
                        disabled={isLoading}
                        className="rounded-lg border border-border px-4 py-2 text-sm hover:bg-accent transition-colors disabled:opacity-50"
                    >
                        Cancel
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        disabled={isLoading || !canSave}
                        className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                    >
                        {isLoading ? (
                            <Loader2 size={14} className="animate-spin" />
                        ) : (
                            <Save size={14} />
                        )}
                        Save Changes
                    </button>
                </div>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-6 py-4">
                {status === "error" && (
                    <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
                        <AlertTriangle size={16} className="mt-0.5 shrink-0" />
                        <span>{errorMsg}</span>
                    </div>
                )}
                <Field label="Full Name">
                    <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        disabled={isLoading}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                    />
                </Field>
                <Field label="Email">
                    <input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        disabled={isLoading}
                        className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm disabled:opacity-50"
                    />
                </Field>
                <Field label="Role">
                    <Select
                        value={role}
                        onValueChange={(v) =>
                            setRole(
                                v as
                                    | "director"
                                    | "coordinator"
                                    | "catechist"
                                    | "readonly",
                            )
                        }
                        disabled={isLoading || roleIsLocked}
                    >
                        <SelectTrigger className="w-full rounded-lg">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {member.role === "director" && (
                                <SelectItem value="director">
                                    Director
                                </SelectItem>
                            )}
                            <SelectItem value="coordinator">
                                Coordinator
                            </SelectItem>
                            <SelectItem value="catechist">Catechist</SelectItem>
                            <SelectItem value="readonly">Read Only</SelectItem>
                        </SelectContent>
                    </Select>
                    {roleIsLocked && (
                        <p className="mt-1 text-xs text-muted-foreground">
                            {member.role === "director"
                                ? "The director role cannot be changed."
                                : "You cannot change your own role."}
                        </p>
                    )}
                </Field>
            </div>
        </div>
    )
}

// ─── Danger Zone ──────────────────────────────────────────────────────────────

function DangerZone({ parishId }: { parishId: string | undefined }) {
    const [step, setStep] = useState<0 | 1 | 2>(0)
    const [isClearing, setIsClearing] = useState(false)
    const [clearError, setClearError] = useState<string | null>(null)
    const queryClient = useQueryClient()

    const handleClearData = async () => {
        if (!parishId) return
        setIsClearing(true)
        setClearError(null)
        try {
            // Every delete is scoped to THIS parish.
            //
            // These previously used `.neq("id", "")`, which matches every row —
            // so "Clear Data" wiped every parish in the database, despite
            // receiving and guarding on parishId. attendance,
            // sacraments_received and stage_transitions carry no parish_id, so
            // they are scoped through their participants. (BACKLOG DATA-3)
            const { data: parishParticipants, error: pErr } = await supabase
                .from("participants")
                .select("id")
                .eq("parish_id", parishId)
            if (pErr) throw pErr

            const participantIds = (parishParticipants ?? []).map((p) => p.id)

            if (participantIds.length > 0) {
                for (const table of [
                    "attendance",
                    "sacraments_received",
                    "stage_transitions",
                ] as const) {
                    const { error } = await supabase
                        .from(table)
                        .delete()
                        .in("participant_id", participantIds)
                    if (error) throw error
                }
            }

            for (const table of [
                "sponsors",
                "participants",
                "sessions",
            ] as const) {
                const { error } = await supabase
                    .from(table)
                    .delete()
                    .eq("parish_id", parishId)
                if (error) throw error
            }

            const { error: cohortErr } = await supabase
                .from("cohorts")
                .delete()
                .eq("parish_id", parishId)
            if (cohortErr) throw cohortErr

            queryClient.invalidateQueries()
            setStep(0)
        } catch (err) {
            // Previously this closed and reported success in `finally`
            // regardless of whether anything failed. (BACKLOG UX-9)
            setClearError(
                err instanceof Error
                    ? err.message
                    : "Could not clear data. Nothing may have been removed.",
            )
        } finally {
            setIsClearing(false)
        }
    }

    return (
        <div className="rounded-lg border-2 border-dashed border-destructive/20 p-6">
            <h3 className="mb-1 text-sm font-semibold text-destructive">
                Danger Zone
            </h3>
            <p className="mb-4 text-xs text-muted-foreground">
                Permanently delete all participant, session, and cohort data.
                Parish settings and user accounts are preserved.
            </p>

            {clearError && (
                <p
                    role="alert"
                    className="mb-3 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                    {clearError}
                </p>
            )}

            {step === 0 && (
                <button
                    type="button"
                    onClick={() => setStep(1)}
                    className="inline-flex items-center gap-2 rounded-lg border border-destructive/30 px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/5 transition-colors"
                >
                    <Trash2 size={14} />
                    Clear All Data
                </button>
            )}

            {step >= 1 &&
                createPortal(
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                        {step === 1 && (
                            <div className="card-float w-full max-w-md p-6">
                                <div className="mb-4 flex items-center gap-3 text-destructive">
                                    <AlertTriangle size={24} />
                                    <h3 className="text-xl font-semibold leading-snug">
                                        Are you sure?
                                    </h3>
                                </div>
                                <p className="mb-4 text-sm text-muted-foreground">
                                    This will delete all participants, sponsors,
                                    sessions, attendance records, sacraments,
                                    stage transitions, and cohort years.
                                </p>
                                <div className="flex justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setStep(0)}
                                        className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setStep(2)}
                                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors"
                                    >
                                        Yes, I want to delete everything
                                    </button>
                                </div>
                            </div>
                        )}
                        {step === 2 && (
                            <div className="card-float w-full max-w-md border-2 border-destructive/30 p-6">
                                <div className="mb-4 flex items-center gap-3 text-destructive">
                                    <AlertTriangle size={24} />
                                    <h3 className="text-xl font-bold leading-snug">
                                        Final confirmation
                                    </h3>
                                </div>
                                <p className="mb-4 text-sm font-medium text-destructive">
                                    This action cannot be undone. All program
                                    data will be permanently deleted.
                                </p>
                                <div className="flex justify-end gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setStep(0)}
                                        disabled={isClearing}
                                        className="rounded-lg border border-border px-4 py-2 text-sm font-medium hover:bg-accent transition-colors disabled:opacity-50"
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="button"
                                        onClick={handleClearData}
                                        disabled={isClearing}
                                        className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50"
                                    >
                                        {isClearing && (
                                            <Loader2
                                                size={14}
                                                className="animate-spin"
                                            />
                                        )}
                                        Permanently delete all data
                                    </button>
                                </div>
                            </div>
                        )}
                    </div>,
                    document.body,
                )}
        </div>
    )
}

// ─── Shared UI ────────────────────────────────────────────────────────────────

/**
 * Thin wrapper over FormField that keeps this file's existing `<Field label>`
 * call sites working. The single child is cloned with the generated id so the
 * label is actually bound to its control — previously this rendered a bare
 * <label> with no htmlFor, which alone accounted for 15 of the 62 unassociated
 * labels in BACKLOG A11Y-2.
 *
 * New code should use FormField directly and spread the control props, which
 * also wires up hint, error and required.
 */
function Field({
    label,
    children,
}: {
    label: string
    children: React.ReactNode
}) {
    return (
        <FormField label={label}>
            {({ id }) =>
                isValidElement<{ id?: string }>(children)
                    ? cloneElement(children, { id })
                    : children
            }
        </FormField>
    )
}

function LoadingPulse() {
    return (
        <div className="card-elevated animate-pulse p-6">
            <div className="h-4 w-2/3 rounded bg-muted" />
            <div className="mt-2 h-3 w-1/3 rounded bg-muted" />
        </div>
    )
}

function EmptyCard({ message }: { message: string }) {
    return (
        <div className="card-inset p-8 text-center">
            <p className="text-sm text-muted-foreground">{message}</p>
        </div>
    )
}
